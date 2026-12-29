import { useMemo, useState } from "react";
import { GlassModal } from "./glass-modal";
import { readCollection, COLLECTIONS } from "@/lib/store";
import { invoicePaidInfo, cashbackBalance } from "@/lib/finance";
import { recordPayment } from "@/lib/payments";
import type { Payment, CashbackTxn } from "@/lib/types";
import { toast } from "sonner";

export type PayableInvoice = { id: string; shop: string; amount: number };

export function PaymentModal({
  open,
  onClose,
  invoice,
  onRecorded,
}: {
  open: boolean;
  onClose: () => void;
  invoice: PayableInvoice | null;
  onRecorded?: () => void;
}) {
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("Cash");
  const [txn, setTxn] = useState("");
  const [note, setNote] = useState("");
  const [discount, setDiscount] = useState("");

  const payments = readCollection<Payment>(COLLECTIONS.payments.key, COLLECTIONS.payments.seed);
  const cashbackTxns = readCollection<CashbackTxn>(COLLECTIONS.cashbackTxns.key, COLLECTIONS.cashbackTxns.seed);

  const info = useMemo(
    () => (invoice ? invoicePaidInfo(invoice, payments) : { paid: 0, due: 0, status: "Due" as const }),
    [invoice, payments],
  );
  const cashback = useMemo(
    () => (invoice ? cashbackBalance(cashbackTxns, invoice.shop) : { earned: 0, redeemed: 0, balance: 0 }),
    [invoice, cashbackTxns],
  );

  if (!invoice) return null;

  const due = info.due;
  const discountAmt = Math.max(Number(discount) || 0, 0);
  const dueAfterDiscount = Math.max(due - discountAmt, 0);
  const maxForMethod = method === "Cashback" ? Math.min(dueAfterDiscount, cashback.balance) : dueAfterDiscount;

  const reset = () => {
    setAmount("");
    setMethod("Cash");
    setTxn("");
    setNote("");
    setDiscount("");
  };

  const close = () => {
    reset();
    onClose();
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(amount) || 0;
    if (amt <= 0 && discountAmt <= 0) return toast.error("Enter an amount or a discount");
    if (discountAmt < 0) return toast.error("Discount can't be negative");
    if (discountAmt > due) return toast.error(`Discount can't exceed the due of ৳ ${due.toLocaleString()}`);
    if (amt + discountAmt > due)
      return toast.error(`Amount + discount can't exceed the due of ৳ ${due.toLocaleString()}`);
    if (amt > 0 && method === "Cashback" && amt > cashback.balance)
      return toast.error(`Only ৳ ${cashback.balance.toLocaleString()} cashback available`);
    if (amt > 0 && method === "bKash" && !txn.trim()) return toast.error("Enter the bKash transaction ID");

    let runningDue = due;
    if (discountAmt > 0) {
      const res = recordPayment({
        invoiceId: invoice.id,
        shop: invoice.shop,
        total: invoice.amount,
        currentDue: runningDue,
        amount: discountAmt,
        method: "Discount",
        note: note || "Discount given",
      });
      runningDue = res.newDue;
    }
    if (amt > 0) {
      recordPayment({
        invoiceId: invoice.id,
        shop: invoice.shop,
        total: invoice.amount,
        currentDue: runningDue,
        amount: amt,
        method,
        txn,
        note,
      });
    }

    const parts = [
      amt > 0 ? `৳ ${amt.toLocaleString()} collected` : null,
      discountAmt > 0 ? `৳ ${discountAmt.toLocaleString()} discount` : null,
    ].filter(Boolean);
    toast.success(`${parts.join(" · ")} against ${invoice.id}`);
    onRecorded?.();
    close();
  };

  return (
    <GlassModal
      open={open}
      onClose={close}
      title={`Record payment — ${invoice.id}`}
      description={`${invoice.shop} · due ৳ ${due.toLocaleString()} of ৳ ${invoice.amount.toLocaleString()}`}
      size="md"
      footer={
        <>
          <button type="button" onClick={close} className="rounded-md border border-input bg-white/70 px-3 py-1.5 text-sm hover:bg-white">
            Cancel
          </button>
          <button type="submit" form="payment-form" className="rounded-lg bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90">
            Record payment
          </button>
        </>
      }
    >
      {due <= 0 ? (
        <p className="text-sm text-muted-foreground">This invoice is fully paid.</p>
      ) : (
        <form id="payment-form" onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium">Amount</span>
              <input
                type="number"
                min={0}
                max={maxForMethod || undefined}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder={`Up to ৳ ${maxForMethod.toLocaleString()}`}
                className="h-9 rounded-md border border-input bg-white/80 px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
              />
              <button
                type="button"
                onClick={() => setAmount(String(maxForMethod))}
                className="self-start text-[11px] text-primary hover:underline"
              >
                Pay full {method === "Cashback" ? "available" : "due"}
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
                <span className="text-[11px] text-muted-foreground">
                  Cashback available: ৳ {cashback.balance.toLocaleString()}
                </span>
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
            <span className="text-xs font-medium">Note</span>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional"
              className="h-9 rounded-md border border-input bg-white/80 px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
            />
          </label>

          <div className="rounded-md border border-border bg-muted/30 p-3 text-xs">
            <div className="flex justify-between"><span className="text-muted-foreground">Already paid</span><span>৳ {info.paid.toLocaleString()}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Current due</span><span className="font-medium text-destructive">৳ {due.toLocaleString()}</span></div>
            {discountAmt > 0 && (
              <div className="flex justify-between"><span className="text-muted-foreground">Discount</span><span>− ৳ {discountAmt.toLocaleString()}</span></div>
            )}
            <div className="mt-1 flex justify-between border-t border-border pt-1">
              <span className="text-muted-foreground">Due after this payment</span>
              <span className="font-medium">৳ {Math.max(due - (Number(amount) || 0) - discountAmt, 0).toLocaleString()}</span>
            </div>
          </div>
        </form>
      )}
    </GlassModal>
  );
}
