// Shared "record a payment against an invoice" side-effect, used by the payment modal and the
// invoice view so the behaviour stays identical everywhere.
import { readCollection, appendToCollection, patchFields, COLLECTIONS } from "./store";
import { nextNumericId, localISO } from "./utils";
import { statusForAmount, invoicePaidInfo } from "./finance";
import type { Payment, CashbackTxn, SalesOrder, Shop, LedgerEntry } from "./types";

export type RecordPaymentArgs = {
  invoiceId: string;
  shop: string;
  total: number; // invoice grand total
  currentDue: number; // due before this payment
  amount: number;
  method: string; // Cash | bKash | Mobile | Cashback | Discount
  txn?: string;
  note?: string;
};

/**
 * Appends a payment to the log and applies every downstream effect:
 *  - updates the invoice's cached paid/due/status
 *  - reduces the shop's outstanding dues
 *  - posts a balanced ledger entry (cash/wallet, or offer-reimbursement for cashback)
 *  - records a cashback redemption when paid from cashback
 */
export function recordPayment(args: RecordPaymentArgs): { paymentId: string; newPaid: number; newDue: number } {
  const { invoiceId, shop, total, currentDue, amount, method, txn, note } = args;
  const date = localISO();

  const payments = readCollection<Payment>(COLLECTIONS.payments.key, COLLECTIONS.payments.seed);
  const paymentId = nextNumericId(payments, "id", "PMT-", 5, 50000);
  appendToCollection<Payment>(COLLECTIONS.payments.key, COLLECTIONS.payments.seed, [
    { id: paymentId, invoiceId, shop, date, amount, method, txn: method === "bKash" ? txn?.trim() || "" : "", note: note?.trim() || "" },
  ]);

  const newDue = Math.max(currentDue - amount, 0);
  const newPaid = total - newDue;
  // Same field-limit concern as the shop write below: Accountant/
  // Administrative only have DERIVED "sales" access (via the "accounting"
  // module), restricted to patching {paid, due, status} — a full-row
  // mutateCollection PATCH 403s for them. patchFields sends only those three.
  patchFields<SalesOrder>(COLLECTIONS.sales.key, invoiceId, {
    paid: newPaid,
    due: newDue,
    status: statusForAmount(total, newPaid),
  });

  // A full-row PATCH 403s for a role whose "shops" write is only a derived
  // side effect of "sales"/"payments" (ASE/FSE) — the backend's field-limit
  // check there rejects any body touching a column outside {due, sales30d,
  // credit}, which a full row almost always does. patchFields sends only the
  // one field that actually changed.
  const shops = readCollection<Shop>(COLLECTIONS.shops.key, COLLECTIONS.shops.seed);
  const shopRow = shops.find((s) => s.name === shop);
  if (shopRow) {
    patchFields<Shop>(COLLECTIONS.shops.key, shopRow.code, { due: Math.max((shopRow.due || 0) - amount, 0) });
  }

  const cashAccount =
    method === "Cashback"
      ? "Offer Reimbursement"
      : method === "Discount"
      ? "Discount Given"
      : method === "bKash"
      ? "bKash Wallet"
      : method === "Mobile"
      ? "Mobile Wallet"
      : "Cash in Hand";
  appendToCollection<LedgerEntry>(COLLECTIONS.ledger.key, COLLECTIONS.ledger.seed, [
    { date, account: cashAccount, debit: amount, credit: 0, type: method === "Cashback" || method === "Discount" ? "Expense" : "Asset", ref: invoiceId },
    { date, account: "Accounts Receivable", debit: 0, credit: amount, type: "Asset", ref: invoiceId },
  ]);

  if (method === "Cashback") {
    const cashbackTxns = readCollection<CashbackTxn>(COLLECTIONS.cashbackTxns.key, COLLECTIONS.cashbackTxns.seed);
    const cid = nextNumericId(cashbackTxns, "id", "CBK-", 5, 70000);
    appendToCollection<CashbackTxn>(COLLECTIONS.cashbackTxns.key, COLLECTIONS.cashbackTxns.seed, [
      { id: cid, shop, date, type: "Redeemed", amount, invoiceId, note: `Applied to ${invoiceId}` },
    ]);
  }

  return { paymentId, newPaid, newDue };
}

/** Manually record a cashback movement for a shop (grant = Earned, deduct/adjust = Redeemed). */
export function addCashbackTxn(args: {
  shop: string;
  type: "Earned" | "Redeemed";
  amount: number;
  note?: string;
}): string {
  const date = localISO();
  const txns = readCollection<CashbackTxn>(COLLECTIONS.cashbackTxns.key, COLLECTIONS.cashbackTxns.seed);
  const id = nextNumericId(txns, "id", "CBK-", 5, 70000);
  appendToCollection<CashbackTxn>(COLLECTIONS.cashbackTxns.key, COLLECTIONS.cashbackTxns.seed, [
    {
      id,
      shop: args.shop,
      date,
      type: args.type,
      amount: args.amount,
      note: args.note || (args.type === "Earned" ? "Manual credit" : "Manual adjustment"),
    },
  ]);
  return id;
}

/** A shop's unpaid invoices with their current due, oldest first (FIFO order). */
export function shopUnpaidInvoices(shopName: string): Array<{ inv: SalesOrder; due: number }> {
  const sales = readCollection<SalesOrder>(COLLECTIONS.sales.key, COLLECTIONS.sales.seed);
  const payments = readCollection<Payment>(COLLECTIONS.payments.key, COLLECTIONS.payments.seed);
  return sales
    .filter((s) => s.shop === shopName)
    .map((inv) => ({ inv, due: invoicePaidInfo(inv, payments).due }))
    .filter((x) => x.due > 0)
    .sort((a, b) =>
      a.inv.date < b.inv.date ? -1 : a.inv.date > b.inv.date ? 1 : a.inv.id < b.inv.id ? -1 : 1,
    );
}

export type AllocationRow = { invoiceId: string; date: string; due: number; pay: number; fully: boolean };

/**
 * Pure preview of how `amount` would be spread across a shop's unpaid invoices, oldest first.
 * No writes — used to show the customer the allocation before confirming.
 */
export function previewShopAllocation(
  shopName: string,
  amount: number,
): { rows: AllocationRow[]; totalDue: number; allocated: number; unallocated: number } {
  let remaining = Math.max(amount, 0);
  const unpaid = shopUnpaidInvoices(shopName);
  const totalDue = unpaid.reduce((s, x) => s + x.due, 0);
  const rows = unpaid.map(({ inv, due }) => {
    const pay = Math.min(remaining, due);
    remaining -= pay;
    return { invoiceId: inv.id, date: inv.date, due, pay, fully: pay >= due };
  });
  return { rows, totalDue, allocated: Math.max(amount, 0) - remaining, unallocated: Math.max(remaining, 0) };
}

/**
 * Apply a single shop payment across its unpaid invoices using FIFO (oldest first).
 * Each affected invoice gets its own payment row and updated paid/due/status.
 */
export function allocateShopPayment(args: {
  shop: string;
  amount: number;
  method: string;
  txn?: string;
  note?: string;
}): { allocations: Array<{ invoiceId: string; amount: number }>; allocated: number; remaining: number } {
  let remaining = Math.max(args.amount, 0);
  const allocations: Array<{ invoiceId: string; amount: number }> = [];
  // Snapshot the FIFO order up front; each invoice's due is independent so the snapshot stays valid.
  for (const { inv, due } of shopUnpaidInvoices(args.shop)) {
    if (remaining <= 0) break;
    const pay = Math.min(remaining, due);
    if (pay <= 0) continue;
    recordPayment({
      invoiceId: inv.id,
      shop: args.shop,
      total: inv.amount,
      currentDue: due,
      amount: pay,
      method: args.method,
      txn: args.txn,
      note: args.note || "Auto-allocated (FIFO)",
    });
    allocations.push({ invoiceId: inv.id, amount: pay });
    remaining -= pay;
  }
  return { allocations, allocated: Math.max(args.amount, 0) - remaining, remaining };
}
