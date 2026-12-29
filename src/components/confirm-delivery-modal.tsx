import { useEffect, useMemo, useState } from "react";
import { GlassModal } from "./glass-modal";
import { readCollection, mutateCollection, patchFields, COLLECTIONS } from "@/lib/store";
import { invoicePaidInfo, cashbackBalance } from "@/lib/finance";
import { recordPayment } from "@/lib/payments";
import { pieceDeltaPatch, linePieces } from "@/lib/stock";
import type { Payment, CashbackTxn, SalesOrder, Product, InvoiceLine, Shop } from "@/lib/types";
import { toast } from "sonner";
import { transitionOrder, errorText } from "@/lib/workflow";

export type ConfirmableOrder = {
  id: string;
  shop: string;
  amount: number;
  lines: InvoiceLine[];
  gross: number;
  discount: number;
  vatPercent: number;
};

/**
 * Record delivery of a Packed order (Pending -> Confirmed -> Packed ->
 * Delivered) together with payment — the approver's path. Warehouse can also
 * mark a Packed order Delivered, without payment, from the Warehouse page. Stock was already deducted once at Confirmed, so a quantity
 * edit here only moves stock by the per-line DELTA. Captures
 * the collected amount / cash received and posts it against the invoice, then
 * marks the order Delivered (server-side transition).
 *
 * The actual delivered quantity often differs from what was originally
 * ordered (short supply, a last-minute add, a substitution) — so this also
 * lets each line's quantity be adjusted here, at the point the real delivered
 * amount is known, rather than forcing a separate edit on the order first.
 */
export function ConfirmDeliveryModal({
  open,
  onClose,
  order,
  onConfirmed,
}: {
  open: boolean;
  onClose: () => void;
  order: ConfirmableOrder | null;
  onConfirmed?: () => void;
}) {
  const [collected, setCollected] = useState("");
  const [method, setMethod] = useState("Cash");
  const [txn, setTxn] = useState("");
  const [note, setNote] = useState("");
  const [discount, setDiscount] = useState("");
  const [saving, setSaving] = useState(false);
  // Editable delivered quantity per line, keyed by line index (a sku can
  // legitimately appear twice — a paid line and a Buy-X-Get-Y free line).
  const [qtyByIndex, setQtyByIndex] = useState<Record<number, number>>({});

  const payments = readCollection<Payment>(COLLECTIONS.payments.key, COLLECTIONS.payments.seed);
  const cashbackTxns = readCollection<CashbackTxn>(COLLECTIONS.cashbackTxns.key, COLLECTIONS.cashbackTxns.seed);

  // Reset the editable quantities whenever a different order is opened.
  useEffect(() => {
    if (!order) return;
    setQtyByIndex(Object.fromEntries((order.lines ?? []).map((l, i) => [i, l.qty])));
  }, [order?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const editedLines = useMemo(
    () => (order?.lines ?? []).map((l, i) => ({ ...l, qty: Math.max(0, qtyByIndex[i] ?? l.qty) })),
    [order?.lines, qtyByIndex],
  );
  const qtyChanged = useMemo(
    () => (order?.lines ?? []).some((l, i) => (qtyByIndex[i] ?? l.qty) !== l.qty),
    [order?.lines, qtyByIndex],
  );
  // Recompute the invoice total from the edited quantities: new gross from
  // the edited lines, the SAME discount (capped so it can't exceed the new,
  // possibly-smaller gross) and the same VAT RATE re-applied to the new net —
  // the rate is a policy, not a quantity, so it carries over unchanged.
  const newGross = useMemo(() => editedLines.reduce((s, l) => s + l.qty * l.price, 0), [editedLines]);
  const cappedDiscount = order ? Math.min(order.discount || 0, newGross) : 0;
  const newNet = Math.max(0, newGross - cappedDiscount);
  const newVat = order ? Math.round((newNet * (order.vatPercent || 0)) / 100) : 0;
  // Recomputing from scratch and the order's own already-stored amount
  // SHOULD agree whenever nothing was edited, but a legacy order computed
  // under an earlier rounding rule could drift by a cent — so only switch to
  // the recomputed figure once an edit actually happened, keeping an
  // untouched confirm-delivery byte-for-byte identical to before this
  // feature existed.
  const newAmount = qtyChanged ? newNet + newVat : order?.amount ?? 0;

  // What this order would look like for paid/due purposes if the quantity
  // edits above were applied — drives every number shown in this modal.
  const orderForInfo = order ? { ...order, amount: newAmount } : null;
  const info = useMemo(
    () => (orderForInfo ? invoicePaidInfo(orderForInfo, payments) : { paid: 0, due: 0, status: "Due" as const }),
    [orderForInfo, payments],
  );
  const cashback = useMemo(
    () => (order ? cashbackBalance(cashbackTxns, order.shop) : { earned: 0, redeemed: 0, balance: 0 }),
    [order, cashbackTxns],
  );

  if (!order) return null;

  const due = info.due;
  const discountAmt = Math.max(Number(discount) || 0, 0);
  const dueAfterDiscount = Math.max(due - discountAmt, 0);
  const maxForMethod = method === "Cashback" ? Math.min(dueAfterDiscount, cashback.balance) : dueAfterDiscount;

  const reset = () => {
    setCollected("");
    setMethod("Cash");
    setTxn("");
    setNote("");
    setDiscount("");
  };
  const close = () => {
    reset();
    onClose();
  };

  /** Apply the quantity edits: update the order's lines/items/gross/discount/
   *  vat/amount, credit or debit Product stock by the per-line delta, and
   *  shift the shop's running balance by the change in invoice value — all
   *  BEFORE any payment is recorded against the (now correct) total. */
  const applyQuantityEdits = () => {
    mutateCollection<SalesOrder>(COLLECTIONS.sales.key, COLLECTIONS.sales.seed, (rows) =>
      rows.map((r) =>
        r.id === order.id
          ? {
              ...r,
              lines: editedLines,
              items: editedLines.reduce((s, l) => s + l.qty, 0),
              gross: newGross,
              discount: cappedDiscount,
              vat: newVat,
              amount: newAmount,
              // Keep the cached paid/due/status snapshot in step with the
              // new amount too — recordPayment() below does the same thing
              // whenever a payment is logged, so a quantity edit with no
              // payment attached (fully on credit) can't leave this stale.
              paid: info.paid,
              due: info.due,
              status: info.status,
            }
          : r,
      ),
    );

    // Product stock and the shop's running balance are both fields an
    // ASE/FSE only has DERIVED write access to (a side effect of the "sales"
    // action their role directly controls) — a role with only derived access
    // is restricted to patching exactly the allowed fields, nothing else.
    // patchFields sends just those fields, unlike mutateCollection below
    // (used for the order itself, which every confirming role has DIRECT
    // "sales" write access to, so a full-row PATCH there is fine).
    //
    // pieceDeltaPatch (not a raw `stock -= delta`) matters here the same way
    // it does in sales.tsx: `stock` is only a flat mirror — the Products &
    // Stock page reads cartons/pieces/extra_pcs, which a plain `stock` patch
    // never touched, letting the two pages drift apart after every delivery.
    // Summed in PIECES, each line converted by its own unit (see sales.tsx).
    const products = readCollection<Product>(COLLECTIONS.products.key, COLLECTIONS.products.seed);
    const deltaBySku = new Map<string, number>();
    (order.lines ?? []).forEach((l, i) => {
      const delta = editedLines[i].qty - l.qty; // +ve = more delivered than ordered
      if (delta === 0) return;
      const p = products.find((x) => x.sku === l.sku);
      const pcs = linePieces(p, Math.abs(delta), l.unit_type) * Math.sign(delta);
      deltaBySku.set(l.sku, (deltaBySku.get(l.sku) || 0) + pcs);
    });
    for (const [sku, deltaPcs] of deltaBySku) {
      const p = products.find((x) => x.sku === sku);
      if (!p || deltaPcs === 0) continue;
      patchFields<Product>(COLLECTIONS.products.key, sku, pieceDeltaPatch(p, -deltaPcs));
    }

    const amountDelta = newAmount - order.amount;
    if (amountDelta !== 0) {
      const shops = readCollection<Shop>(COLLECTIONS.shops.key, COLLECTIONS.shops.seed);
      const s = shops.find((x) => x.name === order.shop);
      if (s) {
        patchFields(COLLECTIONS.shops.key, s.code, {
          sales30d: (s.sales30d || 0) + amountDelta,
          due: Math.max((s.due || 0) + amountDelta, 0),
        });
      }
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(collected) || 0;
    if (amt < 0) return toast.error("Collected amount can't be negative");
    if (discountAmt < 0) return toast.error("Discount can't be negative");
    if (discountAmt > due) return toast.error(`Discount can't exceed the due of ৳ ${due.toLocaleString()}`);
    if (amt + discountAmt > due)
      return toast.error(`Collected + discount can't exceed the due of ৳ ${due.toLocaleString()}`);
    if (amt > 0 && method === "Cashback" && amt > cashback.balance)
      return toast.error(`Only ৳ ${cashback.balance.toLocaleString()} cashback available`);
    if (amt > 0 && method === "bKash" && !txn.trim())
      return toast.error("Enter the bKash transaction ID");

    // The server moves the stage first (role + "must be Packed" checks);
    // only once it accepts do quantity edits and payments get recorded.
    setSaving(true);
    try {
      await transitionOrder(order.id, "Delivered", { payment: method });
    } catch (err) {
      setSaving(false);
      return toast.error(errorText(err, "Couldn't confirm delivery"));
    }
    setSaving(false);

    if (qtyChanged) applyQuantityEdits();

    let runningDue = due;
    if (discountAmt > 0) {
      const res = recordPayment({
        invoiceId: order.id,
        shop: order.shop,
        total: newAmount,
        currentDue: runningDue,
        amount: discountAmt,
        method: "Discount",
        note: note || "Discount given on delivery",
      });
      runningDue = res.newDue;
    }
    if (amt > 0) {
      recordPayment({
        invoiceId: order.id,
        shop: order.shop,
        total: newAmount,
        currentDue: runningDue,
        amount: amt,
        method,
        txn,
        note: note || "Collected on delivery",
      });
    }
    const parts = [
      amt > 0 ? `৳ ${amt.toLocaleString()} collected` : null,
      discountAmt > 0 ? `৳ ${discountAmt.toLocaleString()} discount` : null,
      qtyChanged ? `quantities updated · new total ৳ ${newAmount.toLocaleString()}` : null,
    ].filter(Boolean);
    toast.success(`${order.id} delivered${parts.length ? ` · ${parts.join(" · ")}` : " · delivered on credit"}`);
    onConfirmed?.();
    close();
  };

  return (
    <GlassModal
      open={open}
      onClose={close}
      title={`Confirm delivery — ${order.id}`}
      description={`${order.shop} · net ৳ ${newAmount.toLocaleString()} · due ৳ ${due.toLocaleString()}`}
      size="md"
      footer={
        <>
          <button type="button" onClick={close} className="rounded-md border border-input bg-white/70 px-3 py-1.5 text-sm hover:bg-white">
            Cancel
          </button>
          <button type="submit" disabled={saving} form="confirm-delivery-form" className="rounded-lg bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60">
            {saving ? "Saving…" : "Confirm delivery"}
          </button>
        </>
      }
    >
      <form id="confirm-delivery-form" onSubmit={submit} className="space-y-4">
        {editedLines.length > 0 && (
          <div className="rounded-md border border-border bg-white/50 p-3">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Delivered Quantity
            </div>
            <div className="space-y-1.5">
              {editedLines.map((l, i) => {
                const original = order.lines[i];
                const lineChanged = l.qty !== original.qty;
                return (
                  <div key={i} className="flex items-center gap-2 text-xs">
                    <span className="min-w-0 flex-1 truncate">{l.name}</span>
                    <input
                      type="number"
                      min={0}
                      value={qtyByIndex[i] ?? original.qty}
                      onChange={(e) =>
                        setQtyByIndex((prev) => ({ ...prev, [i]: Math.max(0, Number(e.target.value) || 0) }))
                      }
                      className={`h-8 w-16 rounded-md border px-2 text-center text-xs outline-none focus:ring-2 focus:ring-ring ${
                        lineChanged ? "border-amber-400 bg-amber-50" : "border-input bg-white/80"
                      }`}
                    />
                    {lineChanged && (
                      <span className="shrink-0 text-[10px] text-muted-foreground">(ordered {original.qty})</span>
                    )}
                    <span className="w-16 shrink-0 text-right font-medium">
                      ৳ {Math.round(l.qty * l.price).toLocaleString()}
                    </span>
                  </div>
                );
              })}
            </div>
            {qtyChanged && (
              <div className="mt-2 flex justify-between border-t border-border pt-2 text-xs font-semibold">
                <span>New invoice total</span>
                <span>৳ {newAmount.toLocaleString()}</span>
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium">Cash Received / Collected</span>
            <input
              type="number"
              min={0}
              max={maxForMethod || undefined}
              value={collected}
              onChange={(e) => setCollected(e.target.value)}
              placeholder={`Up to ৳ ${maxForMethod.toLocaleString()} (blank = on credit)`}
              className="h-9 rounded-md border border-input bg-white/80 px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
            />
            <button
              type="button"
              onClick={() => setCollected(String(maxForMethod))}
              className="self-start text-[11px] text-primary hover:underline"
            >
              Collect full {method === "Cashback" ? "available" : "due"} (৳ {maxForMethod.toLocaleString()})
            </button>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium">Method</span>
            <select
              value={method}
              onChange={(e) => {
                setMethod(e.target.value);
                if (e.target.value !== "bKash") setTxn("");
              }}
              className="h-9 rounded-md border border-input bg-white/80 px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
            >
              <option>Cash</option>
              <option>Bank</option>
              <option>bKash</option>
              {cashback.balance > 0 && <option>Cashback</option>}
            </select>
            {cashback.balance > 0 && (
              <span className="text-[11px] text-muted-foreground">Cashback available: ৳ {cashback.balance.toLocaleString()}</span>
            )}
          </label>
        </div>

        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium">Discount</span>
          <input
            type="number"
            min={0}
            max={due || undefined}
            value={discount}
            onChange={(e) => setDiscount(e.target.value)}
            placeholder="৳ 0 (optional — waived off the due)"
            className="h-9 rounded-md border border-input bg-white/80 px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
          />
          <span className="text-[11px] text-muted-foreground">Money waived off this invoice's due — not collected as cash.</span>
        </label>

        {method === "bKash" && (
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium">bKash Transaction ID <span className="text-destructive">*</span></span>
            <input
              value={txn}
              onChange={(e) => setTxn(e.target.value)}
              placeholder="e.g. BKS9F2QX10"
              className="h-9 rounded-md border border-input bg-white/80 px-3 text-sm font-mono uppercase outline-none focus:ring-2 focus:ring-ring"
            />
          </label>
        )}

        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium">Delivery / Payment Note</span>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional — e.g. delivered by, remarks"
            className="h-9 rounded-md border border-input bg-white/80 px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
          />
        </label>

        <div className="rounded-md border border-border bg-muted/30 p-3 text-xs">
          <div className="flex justify-between"><span className="text-muted-foreground">Order net</span><span>৳ {newAmount.toLocaleString()}</span></div>
          <div className="flex justify-between"><span className="text-muted-foreground">Already paid</span><span>৳ {info.paid.toLocaleString()}</span></div>
          <div className="flex justify-between"><span className="text-muted-foreground">Current due</span><span className="font-medium text-destructive">৳ {due.toLocaleString()}</span></div>
          {discountAmt > 0 && (
            <div className="flex justify-between"><span className="text-muted-foreground">Discount</span><span>− ৳ {discountAmt.toLocaleString()}</span></div>
          )}
          <div className="mt-1 flex justify-between border-t border-border pt-1">
            <span className="text-muted-foreground">Due after confirmation</span>
            <span className="font-medium">৳ {Math.max(due - (Number(collected) || 0) - discountAmt, 0).toLocaleString()}</span>
          </div>
        </div>
      </form>
    </GlassModal>
  );
}
