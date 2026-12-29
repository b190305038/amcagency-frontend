// Stock arithmetic shared by the Products page.
//
// A carton-based product carries its stock in two buckets — whole `cartons`
// plus loose `extra_pcs` — while `stock` is the flat number the rest of the app
// (sales, dashboards, reports) reads. Any change to on-hand quantity therefore
// has to go through pieces: convert both buckets to a single piece count, apply
// the delta, then split the result back into cartons + loose pieces so that
// writing off 5 pieces against "3 cartons of 12, 0 loose" correctly leaves
// 2 cartons and 7 loose pieces rather than a negative extras count.
import type { Product } from "./types";

export type StockUnit = "Carton" | "PCS";

/** Pieces in one carton of this product; never 0, so it is safe to divide by. */
export function pcsPerCarton(p: Partial<Product> | undefined): number {
  return Math.max(1, Number(p?.pcs_per_carton) || 1);
}

/** True when the product is tracked in cartons rather than loose pieces. */
export function isCartonProduct(p: Partial<Product> | undefined): boolean {
  return (p?.unit_type || "PCS") === "Carton";
}

/** A field that may never have been written, falling back to the flat `stock`
 *  mirror — older rows (and the mock seed) carry only `stock`. */
function bucket(value: unknown, fallback: unknown): number {
  if (value === undefined || value === null || value === "") return Number(fallback) || 0;
  return Number(value) || 0;
}

/** Whole cartons on hand for a carton-tracked product. */
export function cartonsOnHand(p: Partial<Product> | undefined): number {
  return bucket(p?.cartons, p?.stock);
}

/** Total pieces currently on hand, whichever way the product is tracked. */
export function stockPieces(p: Partial<Product> | undefined): number {
  if (!p) return 0;
  if (isCartonProduct(p)) {
    return cartonsOnHand(p) * pcsPerCarton(p) + (Number(p.extra_pcs) || 0);
  }
  return bucket(p.pieces, p.stock);
}

/** How many pieces a quantity typed in `unit` represents for this product. */
export function unitToPieces(p: Partial<Product> | undefined, qty: number, unit: StockUnit): number {
  const n = Math.max(0, Math.floor(Number(qty) || 0));
  return unit === "Carton" && isCartonProduct(p) ? n * pcsPerCarton(p) : n;
}

/** Pieces an invoice line represents, honouring the line's own unit — a free
 *  line can be in pieces even when the product is carton-tracked. */
export function linePieces(p: Partial<Product> | undefined, qty: number, lineUnit?: string): number {
  const unit: StockUnit = lineUnit === "PCS" ? "PCS" : lineUnit === "Carton" ? "Carton" : isCartonProduct(p) ? "Carton" : "PCS";
  return unitToPieces(p, qty, unit);
}

/** Split a piece count into whole cartons + loose pieces. */
export function splitPieces(p: Partial<Product> | undefined, totalPcs: number) {
  const per = pcsPerCarton(p);
  const total = Math.max(0, Math.floor(Number(totalPcs) || 0));
  return { cartons: Math.floor(total / per), extraPcs: total % per, totalPcs: total };
}

/** Per-piece value used to price a write-off. */
export function piecePrice(p: Partial<Product> | undefined): number {
  if (!p) return 0;
  if (isCartonProduct(p)) return (Number(p.cartonPrice) || 0) / pcsPerCarton(p);
  return Number(p.piecePrice) || Number(p.price) || 0;
}

/**
 * Return a copy of `product` with `deltaPcs` pieces added (negative to remove),
 * with `cartons`, `extra_pcs`, `pieces`, `total_pcs` and the flat `stock`
 * mirror all kept consistent. Stock never goes below zero.
 */
export function applyPieceDelta<T extends Partial<Product>>(product: T, deltaPcs: number): T {
  const next = Math.max(0, stockPieces(product) + Math.round(Number(deltaPcs) || 0));
  if (isCartonProduct(product)) {
    const { cartons, extraPcs } = splitPieces(product, next);
    return { ...product, cartons, extra_pcs: extraPcs, total_pcs: next, stock: cartons };
  }
  return { ...product, pieces: next, total_pcs: next, stock: next };
}

/** Just the fields that change for a `deltaPcs` stock adjustment — for a
 *  partial PATCH (e.g. store.ts's patchFields), which must send only the
 *  touched columns rather than applyPieceDelta's full product shape. */
export function pieceDeltaPatch(
  product: Partial<Product>,
  deltaPcs: number,
): Partial<Product> {
  const updated = applyPieceDelta(product, deltaPcs);
  return isCartonProduct(product)
    ? { cartons: updated.cartons, extra_pcs: updated.extra_pcs, stock: updated.stock }
    : { pieces: updated.pieces, stock: updated.stock };
}

/** Stock read back in BOTH units wherever both apply — never decimal
 *  cartons: "100 Cartons + 5 PCS | 1,205 PCS", "100 Cartons | 1,200 PCS";
 *  a PCS-only product is just "50 PCS". Used by every stock display. */
export function formatPieces(p: Partial<Product> | undefined, totalPcs: number): string {
  const total = Math.max(0, Math.floor(Number(totalPcs) || 0));
  if (!isCartonProduct(p)) return `${total.toLocaleString()} PCS`;
  const { cartons, extraPcs } = splitPieces(p, total);
  const head = `${cartons.toLocaleString()} Carton${cartons === 1 ? "" : "s"}${extraPcs ? ` + ${extraPcs.toLocaleString()} PCS` : ""}`;
  return `${head} | ${total.toLocaleString()} PCS`;
}

/** formatPieces of a product's current on-hand stock. */
export function formatStock(p: Partial<Product> | undefined): string {
  return formatPieces(p, stockPieces(p));
}

/** An invoice line's quantity in both units ("10 Cartons | 120 PCS"). */
export function formatLineQty(p: Partial<Product> | undefined, qty: number, lineUnit?: string): string {
  if (!p) return `${Number(qty) || 0} ${lineUnit === "Carton" ? "Carton(s)" : "PCS"}`;
  return formatPieces(p, linePieces(p, qty, lineUnit));
}
