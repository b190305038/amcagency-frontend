// QR code generator — byte mode, ECC levels L/M/Q/H, versions 1-40.
//
// Why this exists instead of a CDN script: the invoice QR is the *only* code on
// the printed page now, so it has to render every time. The previous
// implementation pulled qrcodejs from cdnjs inside the print iframe, which meant
// a warehouse with flaky wifi printed invoices with a blank square where the QR
// should be. This is self-contained, synchronous, and returns an SVG string that
// drops straight into the print document or a React node.
//
// Implements ISO/IEC 18004. Structure follows the well-known reference
// algorithm: encode → error-correct → interleave → place → mask.

export type EccLevel = "L" | "M" | "Q" | "H";

/** Error-correction codewords per block, indexed [level][version]. */
const ECC_CODEWORDS_PER_BLOCK: Record<EccLevel, number[]> = {
  L: [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  M: [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
  Q: [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  H: [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
};

/** Number of error-correction blocks, indexed [level][version]. */
const NUM_ECC_BLOCKS: Record<EccLevel, number[]> = {
  L: [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  M: [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  Q: [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
  H: [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
};

const FORMAT_BITS: Record<EccLevel, number> = { L: 1, M: 0, Q: 3, H: 2 };

const PENALTY_N1 = 3;
const PENALTY_N2 = 3;
const PENALTY_N3 = 40;
const PENALTY_N4 = 10;

/* -------------------------------------------------------------------------- */
/*  Capacity maths                                                            */
/* -------------------------------------------------------------------------- */

/** Total data + ECC bits available in a version, before function patterns. */
function rawDataModules(version: number): number {
  let result = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const alignCount = Math.floor(version / 7) + 2;
    result -= (25 * alignCount - 10) * alignCount - 55;
    if (version >= 7) result -= 36; // version information blocks
  }
  return result;
}

function dataCodewords(version: number, ecc: EccLevel): number {
  return (
    Math.floor(rawDataModules(version) / 8) -
    ECC_CODEWORDS_PER_BLOCK[ecc][version] * NUM_ECC_BLOCKS[ecc][version]
  );
}

/** Centre coordinates of the alignment patterns for a version. */
function alignmentPositions(version: number): number[] {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2;
  const size = version * 4 + 17;
  const step = version === 32 ? 26 : Math.ceil((version * 4 + 4) / (count * 2 - 2)) * 2;
  const result = [6];
  for (let pos = size - 7; result.length < count; pos -= step) result.splice(1, 0, pos);
  return result;
}

/* -------------------------------------------------------------------------- */
/*  Reed-Solomon over GF(256)                                                 */
/* -------------------------------------------------------------------------- */

function gfMultiply(x: number, y: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d); // reduce by the QR generator polynomial
    z ^= ((y >>> i) & 1) * x;
  }
  return z & 0xff;
}

/** Coefficients of the generator polynomial of the given degree. */
function eccDivisor(degree: number): Uint8Array {
  const result = new Uint8Array(degree);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      result[j] = gfMultiply(result[j], root);
      if (j + 1 < degree) result[j] ^= result[j + 1];
    }
    root = gfMultiply(root, 0x02);
  }
  return result;
}

function eccRemainder(data: Uint8Array, divisor: Uint8Array): Uint8Array {
  const result = new Uint8Array(divisor.length);
  for (const byte of data) {
    const factor = byte ^ result[0];
    result.copyWithin(0, 1);
    result[result.length - 1] = 0;
    for (let i = 0; i < result.length; i++) result[i] ^= gfMultiply(divisor[i], factor);
  }
  return result;
}

/* -------------------------------------------------------------------------- */
/*  Bit buffer + segment encoding (byte mode only — it covers any URL)         */
/* -------------------------------------------------------------------------- */

class BitBuffer {
  bits: number[] = [];
  append(value: number, length: number) {
    for (let i = length - 1; i >= 0; i--) this.bits.push((value >>> i) & 1);
  }
}

/** UTF-8 bytes for a string, without depending on TextEncoder in old runtimes. */
function utf8Bytes(text: string): number[] {
  if (typeof TextEncoder !== "undefined") return Array.from(new TextEncoder().encode(text));
  return Array.from(unescape(encodeURIComponent(text))).map((c) => c.charCodeAt(0));
}

/* -------------------------------------------------------------------------- */
/*  Matrix construction                                                       */
/* -------------------------------------------------------------------------- */

class QrMatrix {
  size: number;
  modules: boolean[][];
  /** Function patterns can't be masked or written over by data. */
  reserved: boolean[][];

  constructor(public version: number, public ecc: EccLevel) {
    this.size = version * 4 + 17;
    this.modules = Array.from({ length: this.size }, () => new Array(this.size).fill(false));
    this.reserved = Array.from({ length: this.size }, () => new Array(this.size).fill(false));
  }

  private set(x: number, y: number, dark: boolean, reserve = true) {
    if (x < 0 || y < 0 || x >= this.size || y >= this.size) return;
    this.modules[y][x] = dark;
    if (reserve) this.reserved[y][x] = true;
  }

  drawFunctionPatterns() {
    // Timing patterns
    for (let i = 0; i < this.size; i++) {
      this.set(6, i, i % 2 === 0);
      this.set(i, 6, i % 2 === 0);
    }

    // Three finders, with their separators and the format-info reservation.
    this.drawFinder(3, 3);
    this.drawFinder(this.size - 4, 3);
    this.drawFinder(3, this.size - 4);

    // Alignment patterns — skipped where they'd collide with a finder.
    const positions = alignmentPositions(this.version);
    const last = positions.length - 1;
    for (let i = 0; i <= last; i++) {
      for (let j = 0; j <= last; j++) {
        const corner = (i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0);
        if (!corner) this.drawAlignment(positions[i], positions[j]);
      }
    }

    // Reserve the format-info strips; real bits are written after masking.
    this.reserveFormatArea();
    if (this.version >= 7) this.drawVersion();
  }

  private drawFinder(cx: number, cy: number) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        const x = cx + dx;
        const y = cy + dy;
        if (x >= 0 && x < this.size && y >= 0 && y < this.size) {
          this.set(x, y, dist !== 2 && dist !== 4);
        }
      }
    }
  }

  private drawAlignment(cx: number, cy: number) {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        this.set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    }
  }

  private reserveFormatArea() {
    // Top-left copy: 9 modules down column 8 and 9 across row 8 (they share the
    // corner, and two of them are timing modules already reserved).
    for (let i = 0; i <= 8; i++) {
      this.reserved[i][8] = true;
      this.reserved[8][i] = true;
    }
    // The two split copies are 8 modules each — not 9. Reserving one extra
    // shifts every subsequent data module and produces a code that scans as
    // nothing at all, so the bounds here matter.
    for (let i = 0; i <= 7; i++) {
      this.reserved[this.size - 1 - i][8] = true; // bottom-left, up column 8
      this.reserved[8][this.size - 1 - i] = true; // top-right, along row 8
    }
    // The dark module, always set, always reserved.
    this.set(8, this.size - 8, true);
  }

  drawFormat(mask: number) {
    const data = (FORMAT_BITS[this.ecc] << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412; // spec-mandated XOR mask
    const bit = (i: number) => ((bits >>> i) & 1) === 1;

    for (let i = 0; i <= 5; i++) this.set(8, i, bit(i));
    this.set(8, 7, bit(6));
    this.set(8, 8, bit(7));
    this.set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) this.set(14 - i, 8, bit(i));

    for (let i = 0; i < 8; i++) this.set(this.size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) this.set(8, this.size - 15 + i, bit(i));
    this.set(8, this.size - 8, true);
  }

  private drawVersion() {
    let rem = this.version;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const bits = (this.version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) === 1;
      const a = this.size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      this.set(a, b, dark);
      this.set(b, a, dark);
    }
  }

  /** Zig-zag the codeword bits into every module the function patterns left free. */
  drawCodewords(data: Uint8Array) {
    let i = 0;
    for (let right = this.size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5; // the vertical timing column is skipped entirely
      for (let vert = 0; vert < this.size; vert++) {
        for (let j = 0; j < 2; j++) {
          const x = right - j;
          const upward = ((right + 1) & 2) === 0;
          const y = upward ? this.size - 1 - vert : vert;
          if (this.reserved[y][x]) continue;
          if (i < data.length * 8) {
            this.modules[y][x] = ((data[i >>> 3] >>> (7 - (i & 7))) & 1) === 1;
            i++;
          }
          // Remaining modules stay light, as the spec requires.
        }
      }
    }
  }

  applyMask(mask: number) {
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        if (this.reserved[y][x]) continue;
        let invert = false;
        switch (mask) {
          case 0: invert = (x + y) % 2 === 0; break;
          case 1: invert = y % 2 === 0; break;
          case 2: invert = x % 3 === 0; break;
          case 3: invert = (x + y) % 3 === 0; break;
          case 4: invert = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; break;
          case 5: invert = ((x * y) % 2) + ((x * y) % 3) === 0; break;
          case 6: invert = (((x * y) % 2) + ((x * y) % 3)) % 2 === 0; break;
          default: invert = (((x + y) % 2) + ((x * y) % 3)) % 2 === 0; break;
        }
        if (invert) this.modules[y][x] = !this.modules[y][x];
      }
    }
  }

  /** Lower is better — the spec's four readability heuristics. */
  penalty(): number {
    let score = 0;
    const n = this.size;

    // N1: runs of five or more same-coloured modules in a row or column.
    for (let y = 0; y < n; y++) {
      let runColor = this.modules[y][0];
      let runLength = 1;
      for (let x = 1; x < n; x++) {
        if (this.modules[y][x] === runColor) {
          runLength++;
          if (runLength === 5) score += PENALTY_N1;
          else if (runLength > 5) score++;
        } else {
          runColor = this.modules[y][x];
          runLength = 1;
        }
      }
    }
    for (let x = 0; x < n; x++) {
      let runColor = this.modules[0][x];
      let runLength = 1;
      for (let y = 1; y < n; y++) {
        if (this.modules[y][x] === runColor) {
          runLength++;
          if (runLength === 5) score += PENALTY_N1;
          else if (runLength > 5) score++;
        } else {
          runColor = this.modules[y][x];
          runLength = 1;
        }
      }
    }

    // N2: solid 2x2 blocks.
    for (let y = 0; y < n - 1; y++) {
      for (let x = 0; x < n - 1; x++) {
        const c = this.modules[y][x];
        if (c === this.modules[y][x + 1] && c === this.modules[y + 1][x] && c === this.modules[y + 1][x + 1]) {
          score += PENALTY_N2;
        }
      }
    }

    // N3: finder-like 1:1:3:1:1 patterns, which confuse scanners.
    const hasFinderPattern = (line: boolean[], at: number) => {
      const p = [true, false, true, true, true, false, true];
      for (let k = 0; k < 7; k++) if (line[at + k] !== p[k]) return false;
      const before = line.slice(Math.max(0, at - 4), at);
      const after = line.slice(at + 7, at + 11);
      const quietBefore = before.length === 4 && before.every((v) => !v);
      const quietAfter = after.length === 4 && after.every((v) => !v);
      return quietBefore || quietAfter;
    };
    for (let y = 0; y < n; y++) {
      const row = this.modules[y];
      for (let x = 0; x + 7 <= n; x++) if (hasFinderPattern(row, x)) score += PENALTY_N3;
    }
    for (let x = 0; x < n; x++) {
      const col = this.modules.map((r) => r[x]);
      for (let y = 0; y + 7 <= n; y++) if (hasFinderPattern(col, y)) score += PENALTY_N3;
    }

    // N4: imbalance between dark and light modules.
    let dark = 0;
    for (const row of this.modules) for (const cell of row) if (cell) dark++;
    const total = n * n;
    const deviation = Math.floor((Math.abs(dark * 20 - total * 10) * 10) / total);
    score += deviation * PENALTY_N4;

    return score;
  }

  clone(): QrMatrix {
    const copy = new QrMatrix(this.version, this.ecc);
    copy.modules = this.modules.map((r) => r.slice());
    copy.reserved = this.reserved.map((r) => r.slice());
    return copy;
  }
}

/* -------------------------------------------------------------------------- */
/*  Public entry points                                                       */
/* -------------------------------------------------------------------------- */

/** Encode `text` and return the module grid (true = dark), without a quiet zone. */
export function qrModules(text: string, ecc: EccLevel = "M"): boolean[][] {
  const bytes = utf8Bytes(text);

  // Smallest version that fits. Byte mode needs an 8-bit length below v10 and
  // 16 bits from v10 up, so the check has to happen per version, not once.
  let version = 0;
  let capacity = 0;
  for (let v = 1; v <= 40; v++) {
    const lengthBits = v < 10 ? 8 : 16;
    const needed = 4 + lengthBits + bytes.length * 8;
    const available = dataCodewords(v, ecc) * 8;
    if (needed <= available) {
      version = v;
      capacity = dataCodewords(v, ecc);
      break;
    }
  }
  if (version === 0) throw new Error("Too much data for a single QR code");

  // --- Bit stream: mode indicator, length, payload, terminator, padding ----
  const buffer = new BitBuffer();
  buffer.append(0b0100, 4); // byte mode
  buffer.append(bytes.length, version < 10 ? 8 : 16);
  for (const byte of bytes) buffer.append(byte, 8);
  buffer.append(0, Math.min(4, capacity * 8 - buffer.bits.length));
  buffer.append(0, (8 - (buffer.bits.length % 8)) % 8);
  for (let pad = 0xec; buffer.bits.length < capacity * 8; pad ^= 0xec ^ 0x11) {
    buffer.append(pad, 8);
  }

  const dataBytes = new Uint8Array(capacity);
  buffer.bits.forEach((bit, i) => {
    if (bit) dataBytes[i >>> 3] |= 1 << (7 - (i & 7));
  });

  // --- Split into blocks, add ECC, interleave -----------------------------
  const blockCount = NUM_ECC_BLOCKS[ecc][version];
  const eccLength = ECC_CODEWORDS_PER_BLOCK[ecc][version];
  const totalCodewords = Math.floor(rawDataModules(version) / 8);
  const shortBlockLength = Math.floor(totalCodewords / blockCount) - eccLength;
  const shortBlockCount = blockCount - (totalCodewords % blockCount);

  const divisor = eccDivisor(eccLength);
  const dataBlocks: Uint8Array[] = [];
  const eccBlocks: Uint8Array[] = [];
  let offset = 0;
  for (let i = 0; i < blockCount; i++) {
    const length = shortBlockLength + (i < shortBlockCount ? 0 : 1);
    const block = dataBytes.slice(offset, offset + length);
    offset += length;
    dataBlocks.push(block);
    eccBlocks.push(eccRemainder(block, divisor));
  }

  const interleaved = new Uint8Array(totalCodewords);
  let at = 0;
  const longest = shortBlockLength + 1;
  for (let i = 0; i < longest; i++) {
    for (let b = 0; b < blockCount; b++) {
      if (i < dataBlocks[b].length) interleaved[at++] = dataBlocks[b][i];
    }
  }
  for (let i = 0; i < eccLength; i++) {
    for (let b = 0; b < blockCount; b++) interleaved[at++] = eccBlocks[b][i];
  }

  // --- Place, then pick the mask that scans best --------------------------
  const base = new QrMatrix(version, ecc);
  base.drawFunctionPatterns();
  base.drawCodewords(interleaved);

  let best: QrMatrix | null = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const candidate = base.clone();
    candidate.applyMask(mask);
    candidate.drawFormat(mask);
    const score = candidate.penalty();
    if (score < bestScore) {
      bestScore = score;
      best = candidate;
    }
  }

  return best!.modules;
}

export type QrOptions = {
  /** Pixel size of the whole square, including the quiet zone. Default 160. */
  size?: number;
  /** Quiet-zone width in modules. The spec asks for 4; don't go below it. */
  margin?: number;
  ecc?: EccLevel;
  dark?: string;
  light?: string;
};

/**
 * Encode `text` as a self-contained SVG string.
 *
 * The whole code is emitted as a single `<path>` so it stays crisp at any print
 * size and survives being inlined into an isolated print document.
 */
export function qrSVG(text: string, options: QrOptions = {}): string {
  const { size = 160, margin = 4, ecc = "M", dark = "#000000", light = "#ffffff" } = options;
  const modules = qrModules(text, ecc);
  const count = modules.length;
  const total = count + margin * 2;

  // Merge each row's horizontally-adjacent dark modules into one rectangle
  // instead of emitting a separate M..z subpath per cell. Fewer, simpler
  // subpaths render more reliably across print/PDF engines (some choke on
  // paths with thousands of tiny back-to-back subpaths) and the result is
  // both smaller and unambiguous — every command is space-separated.
  let path = "";
  for (let y = 0; y < count; y++) {
    let x = 0;
    while (x < count) {
      if (!modules[y][x]) {
        x++;
        continue;
      }
      let runEnd = x + 1;
      while (runEnd < count && modules[y][runEnd]) runEnd++;
      const runLength = runEnd - x;
      path += `M ${x + margin} ${y + margin} h ${runLength} v 1 h ${-runLength} z `;
      x = runEnd;
    }
  }

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" ` +
    `viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges" role="img" aria-label="QR code">` +
    `<rect width="${total}" height="${total}" fill="${light}"/>` +
    `<path d="${path}" fill="${dark}"/>` +
    `</svg>`
  );
}

/** Same code as a data URL, for an <img src> where inline SVG is awkward. */
export function qrDataURL(text: string, options: QrOptions = {}): string {
  return `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(qrSVG(text, options))))}`;
}
