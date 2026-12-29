// Derived financial helpers for invoices, payments and cashback.
import type { Payment, CashbackTxn, SalesOrder, Offer, Product, InvoiceLine } from "./types";
import { isCartonProduct, linePieces, pcsPerCarton, piecePrice } from "./stock";

export type InvoiceStatus = "Paid" | "Partial" | "Due";

export function statusForAmount(amount: number, paid: number): InvoiceStatus {
  if (paid >= amount) return "Paid";
  if (paid > 0) return "Partial";
  return "Due";
}

export type InvoiceLike = {
  id: string;
  amount: number;
  paid?: number;
  status?: string;
};

/**
 * Paid / due / status for an invoice, derived from its payment log.
 * Falls back to the invoice's own paid/status for records created before the
 * payment log existed (so seed and legacy invoices still display correctly).
 */
export function invoicePaidInfo(
  inv: InvoiceLike,
  payments: Payment[],
): { paid: number; due: number; status: InvoiceStatus } {
  const amount = inv.amount || 0;
  const rows = payments.filter((p) => p.invoiceId === inv.id);
  const rawPaid = rows.length
    ? rows.reduce((s, p) => s + (p.amount || 0), 0)
    : inv.paid ??
      (inv.status === "Paid" ? amount : inv.status === "Partial" ? Math.round(amount / 2) : 0);
  const paid = Math.min(Math.max(rawPaid, 0), amount);
  const due = Math.max(amount - rawPaid, 0);
  return { paid, due, status: statusForAmount(amount, rawPaid) };
}

/**
 * The single source of truth for a shop's outstanding due: the sum of the unpaid balances
 * of its invoices (derived from the payment log). Use this everywhere instead of any cached
 * `shop.due` so the figure is identical on every page.
 */
export function shopOutstanding(shopName: string, sales: SalesOrder[], payments: Payment[]): number {
  return sales
    .filter((s) => s.shop === shopName && s.stage !== "Cancelled")
    .reduce((sum, inv) => sum + invoicePaidInfo(inv, payments).due, 0);
}

/** Earned, redeemed and remaining cashback for a shop (by name). */
export function cashbackBalance(
  txns: CashbackTxn[],
  shopName: string,
): { earned: number; redeemed: number; balance: number } {
  let earned = 0;
  let redeemed = 0;
  for (const t of txns) {
    if (t.shop !== shopName) continue;
    if (t.type === "Earned") earned += t.amount || 0;
    else redeemed += t.amount || 0;
  }
  return { earned, redeemed, balance: Math.max(earned - redeemed, 0) };
}

/** Cashback earned on a sale that applies an offer (percentage of subtotal). */
export const CASHBACK_EARN_RATE = 0.02;

export function earnedCashbackFor(subtotal: number, hasOffer: boolean): number {
  return hasOffer ? Math.round(subtotal * CASHBACK_EARN_RATE) : 0;
}

// ---------------------------------------------------------------------------
// Offer auto-calculation
// ---------------------------------------------------------------------------
export type OfferOutcome = {
  qualifies: boolean;
  reason: string; // why it does / doesn't qualify (shown in the UI)
  gross: number; // value of the paid cart lines
  discount: number; // monetary discount (or retail value of free goods)
  net: number; // amount actually charged (gross − monetary discount)
  freeLines: InvoiceLine[]; // Buy X Get Y freebies to append (price 0)
};

/** True when `line` counts toward `offer` (no product list = every product). */
export function offerCoversLine(offer: Offer, line: InvoiceLine): boolean {
  if (!offer.products || offer.products.length === 0) return true;
  return offer.products.some((n) => n.toLowerCase() === String(line.name).toLowerCase());
}

/**
 * Given a selected offer and the current cart, work out whether the order
 * qualifies and what the Gross / Discount / Net figures are — plus any free
 * items to add automatically for a Buy X Get Y offer.
 *
 * `lines` are the paid cart lines. Only lines whose product name is in the
 * offer's `products` list count toward qualification (empty list = all products).
 */
export function computeOfferOutcome(
  offer: Offer | undefined,
  lines: InvoiceLine[],
  products: Product[],
): OfferOutcome {
  const gross = lines.reduce((s, l) => s + l.qty * l.price, 0);
  const base: OfferOutcome = {
    qualifies: false,
    reason: "",
    gross,
    discount: 0,
    net: gross,
    freeLines: [],
  };
  if (!offer) return base;

  // Restrict to the offer's applicable products (by name), when specified.
  const scoped = offer.products && offer.products.length > 0;
  const nameSet = new Set((offer.products ?? []).map((n) => n.toLowerCase()));
  const eligibleLines = scoped
    ? lines.filter((l) => nameSet.has(String(l.name).toLowerCase()))
    : lines;
  const eligibleValue = eligibleLines.reduce((s, l) => s + l.qty * l.price, 0);
  // Counted in the offer's own Quantity Unit — cart lines can be in cartons
  // or pieces, so "≥ 100 Pieces" must not be compared against a carton count
  // (that never qualified). No unit set = raw line quantities, as before.
  const unitOfOffer = offer.qtyUnit || "";
  const eligibleQty = eligibleLines.reduce((s, l) => {
    if (!unitOfOffer) return s + l.qty;
    const p = products.find((x) => x.sku === l.sku);
    const pcs = linePieces(p, l.qty, l.unit_type);
    return s + (unitOfOffer === "Pieces" ? pcs : isCartonProduct(p) ? pcs / pcsPerCarton(p) : l.qty);
  }, 0);

  const type = offer.discountType ?? "None";
  const value = Number(offer.discountValue) || 0;
  const minQty = Number(offer.minQty) || 0; // quantity threshold (in qtyUnit)
  const minValue = Number(offer.minValue) || 0; // value threshold (৳)
  const qtyUnit = offer.qtyUnit || "units";

  if (type === "None") {
    return { ...base, reason: "No automatic discount on this offer." };
  }

  // Independent qualification gates: a quantity threshold and/or a value
  // threshold. Whichever are set (> 0) must all be met.
  if (minQty > 0 && eligibleQty < minQty) {
    return { ...base, reason: `Needs ${minQty} ${qtyUnit} of eligible products (have ${+eligibleQty.toFixed(2)}).` };
  }
  if (minValue > 0 && eligibleValue < minValue) {
    return { ...base, reason: `Needs ৳ ${minValue.toLocaleString()} of eligible products (have ৳ ${eligibleValue.toLocaleString()}).` };
  }

  if (type === "Percentage" || type === "Flat") {
    const raw = type === "Percentage" ? (eligibleValue * value) / 100 : value;
    const discount = Math.min(Math.round(raw), gross);
    return {
      qualifies: discount > 0,
      reason:
        type === "Percentage"
          ? `${value}% off ৳ ${eligibleValue.toLocaleString()} eligible.`
          : `৳ ${value.toLocaleString()} flat discount.`,
      gross,
      discount,
      net: Math.max(gross - discount, 0),
      freeLines: [],
    };
  }

  // Buy X Get Y
  const buy = Number(offer.buyQty) || 0;
  const get = Number(offer.getQty) || 0;
  if (buy <= 0 || get <= 0) {
    return { ...base, reason: "Buy X Get Y needs Buy Qty and Get Free set on the offer." };
  }
  const bundles = Math.floor(eligibleQty / buy);
  const freeUnits = bundles * get;
  if (freeUnits <= 0) {
    return { ...base, reason: `Buy ${buy} to get ${get} free (have ${+eligibleQty.toFixed(2)}).` };
  }
  // Free SKU: explicit freeSku, else the highest-qty eligible line (same product).
  const freeSku =
    offer.freeSku ||
    eligibleLines.slice().sort((a, b) => b.qty - a.qty)[0]?.sku ||
    "";
  const p = products.find((x) => x.sku === freeSku);
  // Carton-tracked products price by the carton (cartonPrice), not the
  // generic `price` field — that one's only ever set for PCS products (see
  // the Products form), so it's 0/stale for a Carton item and badly
  // undercounts the freebie's retail value.
  // Free quantity can be given in pieces even for a carton-tracked product
  // (e.g. a few loose pieces on a bulk order) — freeUnit says which.
  const freeInPieces = !isCartonProduct(p) || offer.freeUnit === "Pieces";
  const freePrice = freeInPieces ? piecePrice(p) : Number(p?.cartonPrice) || 0;
  const freeName = p?.name ?? freeSku;
  const freeLines: InvoiceLine[] = freeSku
    ? [{ sku: freeSku, name: `${freeName} (free)`, qty: freeUnits, price: 0, unit_type: freeInPieces ? "PCS" : "Carton" }]
    : [];
  return {
    qualifies: freeLines.length > 0,
    reason: `Buy ${buy} get ${get} → ${freeUnits} ${freeInPieces ? "pcs" : "ctn"} free ${freeName}.`,
    gross,
    discount: Math.round(freeUnits * freePrice), // retail value of the freebies
    net: gross, // free items are added at ৳0, so the charge is unchanged
    freeLines,
  };
}
