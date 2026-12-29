import { useMemo, useState } from "react";
import { GlassModal } from "./glass-modal";
import { Pill } from "./app-shell";
import { useCollection, COLLECTIONS } from "@/lib/store";
import { cashbackBalance } from "@/lib/finance";
import { addCashbackTxn } from "@/lib/payments";
import type { CashbackTxn } from "@/lib/types";
import { toast } from "sonner";

export function CashbackModal({
  open,
  onClose,
  shop,
}: {
  open: boolean;
  onClose: () => void;
  shop: string | null;
}) {
  const txns = useCollection<CashbackTxn>(COLLECTIONS.cashbackTxns.key, COLLECTIONS.cashbackTxns.seed).data;
  const [type, setType] = useState<"Earned" | "Redeemed">("Earned");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");

  const cb = useMemo(
    () => (shop ? cashbackBalance(txns, shop) : { earned: 0, redeemed: 0, balance: 0 }),
    [txns, shop],
  );
  const history = useMemo(
    () => (shop ? txns.filter((t) => t.shop === shop).slice().reverse() : []),
    [txns, shop],
  );

  if (!shop) return null;

  const reset = () => {
    setType("Earned");
    setAmount("");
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
    if (type === "Redeemed" && amt > cb.balance)
      return toast.error(`Only ৳ ${cb.balance.toLocaleString()} cashback available`);
    addCashbackTxn({ shop, type, amount: amt, note });
    toast.success(`Cashback ${type === "Earned" ? "credited" : "adjusted"}: ৳ ${amt.toLocaleString()}`);
    setAmount("");
    setNote("");
  };

  return (
    <GlassModal
      open={open}
      onClose={close}
      title="Process cashback"
      description={`${shop} · balance ৳ ${cb.balance.toLocaleString()}`}
      size="lg"
      footer={
        <button type="button" onClick={close} className="rounded-md border border-input bg-white/70 px-3 py-1.5 text-sm hover:bg-white">
          Close
        </button>
      }
    >
      <div className="grid grid-cols-3 gap-3">
        <Mini label="Earned" value={`৳ ${cb.earned.toLocaleString()}`} tone="text-[var(--success)]" />
        <Mini label="Used / Adjusted" value={`৳ ${cb.redeemed.toLocaleString()}`} tone="text-[oklch(0.45_0.18_260)]" />
        <Mini label="Balance" value={`৳ ${cb.balance.toLocaleString()}`} tone="text-foreground" />
      </div>

      <form onSubmit={submit} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium">Action</span>
          <select
            value={type}
            onChange={(e) => setType(e.target.value as "Earned" | "Redeemed")}
            className="h-9 rounded-md border border-input bg-white/80 px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="Earned">Add (credit)</option>
            <option value="Redeemed">Deduct / adjust</option>
          </select>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium">Amount <span className="text-destructive">*</span></span>
          <input
            type="number"
            min={1}
            max={type === "Redeemed" ? cb.balance || undefined : undefined}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="h-9 rounded-md border border-input bg-white/80 px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
          />
        </label>
        <label className="flex flex-col gap-1.5 sm:col-span-2">
          <span className="text-xs font-medium">Note</span>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional reason"
            className="h-9 rounded-md border border-input bg-white/80 px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
          />
        </label>
        <div className="sm:col-span-4 flex justify-end">
          <button type="submit" className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90">
            Record cashback
          </button>
        </div>
      </form>

      {/* History */}
      <div className="mt-5">
        <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Cashback history ({history.length})
        </div>
        <div className="max-h-60 overflow-y-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-card text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr className="border-b border-border">
                <th className="px-3 py-2">Date</th>
                <th className="px-3 py-2">Type</th>
                <th className="px-3 py-2">Reference / Note</th>
                <th className="px-3 py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {history.length === 0 ? (
                <tr><td colSpan={4} className="px-3 py-6 text-center text-muted-foreground">No cashback activity yet.</td></tr>
              ) : (
                history.map((t) => (
                  <tr key={t.id} className="border-t border-border">
                    <td className="px-3 py-2">{t.date}</td>
                    <td className="px-3 py-2"><Pill tone={t.type === "Earned" ? "success" : "info"}>{t.type}</Pill></td>
                    <td className="px-3 py-2 text-muted-foreground">{t.offer || t.invoiceId || t.note || "—"}</td>
                    <td className={`px-3 py-2 text-right font-medium ${t.type === "Earned" ? "text-[var(--success)]" : "text-[oklch(0.45_0.18_260)]"}`}>
                      {t.type === "Earned" ? "+" : "−"}৳ {(t.amount || 0).toLocaleString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </GlassModal>
  );
}

function Mini({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="rounded-lg border border-border bg-muted/30 p-3">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className={`mt-0.5 text-lg font-semibold ${tone}`}>{value}</div>
    </div>
  );
}
