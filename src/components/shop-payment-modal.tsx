import { useMemo, useState } from "react";
import { GlassModal } from "./glass-modal";
import { useCollection, COLLECTIONS } from "@/lib/store";
import { cashbackBalance } from "@/lib/finance";
import { previewShopAllocation, allocateShopPayment } from "@/lib/payments";
import type { CashbackTxn } from "@/lib/types";
import { toast } from "sonner";

export function ShopPaymentModal({
  open,
  onClose,
  shop,
}: {
  open: boolean;
  onClose: () => void;
  shop: string | null;
}) {
  // Subscriptions keep the preview/total in sync with the store.
  const payments = useCollection(COLLECTIONS.payments.key, COLLECTIONS.payments.seed).data;
  const sales = useCollection(COLLECTIONS.sales.key, COLLECTIONS.sales.seed).data;
  const cashbackTxns = useCollection<CashbackTxn>(COLLECTIONS.cashbackTxns.key, COLLECTIONS.cashbackTxns.seed).data;

  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("Cash");
  const [txn, setTxn] = useState("");
  const [note, setNote] = useState("");

  const cashback = useMemo(
    () => (shop ? cashbackBalance(cashbackTxns, shop) : { earned: 0, redeemed: 0, balance: 0 }),
    [shop, cashbackTxns],
  );

  // previewShopAllocation reads the store; depend on amount + store snapshots so it recomputes.
  const preview = useMemo(
    () => (shop ? previewShopAllocation(shop, Number(amount) || 0) : { rows: [], totalDue: 0, allocated: 0, unallocated: 0 }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shop, amount, payments, sales],
  );

  if (!shop) return null;

  const totalDue = preview.totalDue;
  const maxForMethod = method === "Cashback" ? Math.min(totalDue, cashback.balance) : totalDue;

  const reset = () => {
    setAmount("");
    setMethod("Cash");
    setTxn("");
    setNote("");
  };
  const close = () => {
    reset();
    onClose();
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(amount) || 0;
    if (amt <= 0) return toast.error("Enter an amount");
    if (amt > totalDue) return toast.error(`Amount can't exceed total due of ৳ ${totalDue.toLocaleString()}`);
    if (method === "Cashback" && amt > cashback.balance)
      return toast.error(`Only ৳ ${cashback.balance.toLocaleString()} cashback available`);
    if (method === "bKash" && !txn.trim()) return toast.error("Enter the bKash transaction ID");

    const res = allocateShopPayment({ shop, amount: amt, method, txn, note });
    toast.success(`৳ ${res.allocated.toLocaleString()} allocated across ${res.allocations.length} invoice(s)`);
    close();
  };

  return (
    <GlassModal
      open={open}
      onClose={close}
      title="Receive payment"
      description={`${shop} · total due ৳ ${totalDue.toLocaleString()}`}
      size="lg"
      footer={
        <>
          <button type="button" onClick={close} className="rounded-md border border-input bg-white/70 px-3 py-1.5 text-sm hover:bg-white">
            Cancel
          </button>
          <button type="submit" form="shop-payment-form" className="rounded-lg bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90">
            Allocate &amp; record
          </button>
        </>
      }
    >
      {totalDue <= 0 ? (
        <p className="text-sm text-muted-foreground">This shop has no outstanding dues.</p>
      ) : (
        <form id="shop-payment-form" onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium">Amount <span className="text-destructive">*</span></span>
              <input
                type="number"
                min={1}
                max={maxForMethod || undefined}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder={`Up to ৳ ${maxForMethod.toLocaleString()}`}
                className="h-9 rounded-md border border-input bg-white/80 px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
              />
              <button type="button" onClick={() => setAmount(String(maxForMethod))} className="self-start text-[11px] text-primary hover:underline">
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
                <span className="text-[11px] text-muted-foreground">Cashback: ৳ {cashback.balance.toLocaleString()}</span>
              )}
            </label>
            {method === "bKash" ? (
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium">bKash Txn ID <span className="text-destructive">*</span></span>
                <input
                  value={txn}
                  onChange={(e) => setTxn(e.target.value)}
                  placeholder="e.g. BKS9F2QX10"
                  className="h-9 rounded-md border border-input bg-white/80 px-3 text-sm font-mono uppercase outline-none focus:ring-2 focus:ring-ring"
                />
              </label>
            ) : (
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium">Note</span>
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Optional"
                  className="h-9 rounded-md border border-input bg-white/80 px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
                />
              </label>
            )}
          </div>

          {/* Live FIFO allocation preview */}
          <div>
            <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Allocation (oldest invoices first)
            </div>
            <div className="overflow-hidden rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead className="bg-muted/60 text-left text-xs uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">Invoice</th>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2 text-right">Due</th>
                    <th className="px-3 py-2 text-right">Pays</th>
                    <th className="px-3 py-2 text-right">Remaining</th>
                    <th className="px-3 py-2">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.map((r) => (
                    <tr key={r.invoiceId} className={`border-t border-border ${r.pay > 0 ? "" : "opacity-60"}`}>
                      <td className="px-3 py-2 font-mono text-xs">{r.invoiceId}</td>
                      <td className="px-3 py-2">{r.date}</td>
                      <td className="px-3 py-2 text-right">৳ {r.due.toLocaleString()}</td>
                      <td className="px-3 py-2 text-right font-medium text-[var(--success)]">৳ {r.pay.toLocaleString()}</td>
                      <td className="px-3 py-2 text-right">৳ {(r.due - r.pay).toLocaleString()}</td>
                      <td className="px-3 py-2">
                        {r.pay <= 0 ? (
                          <span className="text-muted-foreground">—</span>
                        ) : r.fully ? (
                          <span className="text-[var(--success)]">Fully paid</span>
                        ) : (
                          <span className="text-[oklch(0.55_0.18_60)]">Partial</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-2 flex justify-between text-xs text-muted-foreground">
              <span>Allocating ৳ {preview.allocated.toLocaleString()} of ৳ {(Number(amount) || 0).toLocaleString()}</span>
              {preview.unallocated > 0 && <span className="text-[oklch(0.55_0.18_60)]">৳ {preview.unallocated.toLocaleString()} exceeds total due</span>}
            </div>
          </div>
        </form>
      )}
    </GlassModal>
  );
}
