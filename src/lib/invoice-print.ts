// Helpers for the A4 printable invoice (see invoice-view.tsx).
//
// Everything here is dependency-free and works offline so a printed / exported
// invoice never relies on a network round-trip for its core content.

import { APP_URL } from "./api";

/* -------------------------------------------------------------------------- */
/*  Public invoice link (the target encoded in the QR code)                   */
/* -------------------------------------------------------------------------- */

/**
 * Absolute URL that a scanned invoice QR opens.
 *
 * The token is what makes this link safe to print. Invoice ids are sequential,
 * so without it anyone who scanned a single invoice could walk the entire
 * ledger by incrementing the number. An invoice with no token yet (raised
 * before the backend started minting them, or not yet synced back) falls back
 * to the bare link, which the API deliberately refuses — a clear "ask for a
 * fresh copy" beats a QR that quietly opens the wrong order.
 */
export function invoicePublicUrl(invoiceId: string, publicToken?: string): string {
  const base = `${APP_URL}/invoice/${encodeURIComponent(invoiceId)}`;
  return publicToken ? `${base}?t=${encodeURIComponent(publicToken)}` : base;
}

/* -------------------------------------------------------------------------- */
/*  Amount in words (international system: thousand / million / billion)        */
/* -------------------------------------------------------------------------- */

const ONES = [
  "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
  "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function threeDigitWords(n: number): string {
  const parts: string[] = [];
  if (n >= 100) {
    parts.push(ONES[Math.floor(n / 100)], "Hundred");
    n %= 100;
  }
  if (n >= 20) {
    parts.push(TENS[Math.floor(n / 10)]);
    n %= 10;
    if (n) parts.push(ONES[n]);
  } else if (n > 0) {
    parts.push(ONES[n]);
  }
  return parts.join(" ");
}

/**
 * "41940" -> "Forty One Thousand Nine Hundred Forty". Decimals are rendered as
 * "and NN/100" when present. Prefix defaults to the BDT currency.
 */
export function amountInWords(value: number, currency = "BDT"): string {
  const rounded = Math.round((Number(value) || 0) * 100) / 100;
  let whole = Math.floor(rounded);
  const paisa = Math.round((rounded - whole) * 100);

  if (whole === 0 && paisa === 0) return `${currency} Zero only`;

  const groups = ["", "Thousand", "Million", "Billion", "Trillion"];
  const chunks: string[] = [];
  let g = 0;
  if (whole === 0) chunks.push("Zero");
  while (whole > 0) {
    const chunk = whole % 1000;
    if (chunk) chunks.unshift(`${threeDigitWords(chunk)}${groups[g] ? " " + groups[g] : ""}`);
    whole = Math.floor(whole / 1000);
    g++;
  }

  let words = `${currency} ${chunks.join(" ")}`;
  if (paisa > 0) words += ` and ${paisa}/100`;
  return `${words} only`;
}
