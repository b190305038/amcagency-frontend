// Approve (Confirm) a Pending invoice: Super Admin / Admin / Manager pick the
// signature to print and the server deducts stock exactly once (paid + free
// lines). After this the order becomes visible to the Warehouse.
import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { GlassModal } from "./glass-modal";
import { useCollection, COLLECTIONS } from "@/lib/store";
import { transitionOrder, errorText } from "@/lib/workflow";
import { formatLineQty, formatStock } from "@/lib/stock";
import type { DigitalSignature, InvoiceLine, Product } from "@/lib/types";

export type ApprovableOrder = { id: string; shop: string; amount: number; lines: InvoiceLine[] };

export function ApproveOrderModal({
  order,
  onClose,
  onDone,
}: {
  order: ApprovableOrder | null;
  onClose: () => void;
  onDone?: () => void;
}) {
  const signatures = useCollection<DigitalSignature>(COLLECTIONS.signatures.key, []).data.filter((s) => s.active);
  const products = useCollection<Product>(COLLECTIONS.products.key, COLLECTIONS.products.seed).data;
  const productBySku = useMemo(() => Object.fromEntries(products.map((p) => [p.sku, p])), [products]);
  const [signature, setSignature] = useState<string>("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!order) return;
    const def = signatures.find((s) => s.is_default) ?? signatures[0];
    setSignature(def?.id != null ? String(def.id) : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order?.id]);

  if (!order) return null;

  const approve = async () => {
    setBusy(true);
    try {
      await transitionOrder(order.id, "Confirmed", { signature: signature ? Number(signature) : null });
      toast.success(`${order.id} approved — stock deducted, now with the Warehouse`);
      onDone?.();
      onClose();
    } catch (err) {
      toast.error(errorText(err, "Couldn't approve the order"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <GlassModal
      open
      onClose={onClose}
      title={`Approve order — ${order.id}`}
      description={`${order.shop} · ৳ ${Number(order.amount || 0).toLocaleString()}`}
      size="md"
      footer={
        <>
          <button type="button" onClick={onClose} className="rounded-md border border-input bg-white/70 px-3 py-1.5 text-sm hover:bg-white">Cancel</button>
          <button type="button" disabled={busy} onClick={approve} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Approve
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="rounded-md border border-border bg-white/50 p-3">
          <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Stock to be deducted</div>
          <table className="w-full text-xs">
            <thead className="text-left text-muted-foreground">
              <tr><th className="pb-1">Product</th><th className="pb-1 text-right">Quantity</th><th className="pb-1 text-right">On hand</th></tr>
            </thead>
            <tbody>
              {order.lines.map((l, i) => (
                <tr key={i} className="border-t border-border/60">
                  <td className="py-1 pr-2">{l.name}{Number(l.price) === 0 && <span className="ml-1 rounded bg-emerald-100 px-1 text-[10px] font-semibold text-emerald-700">FREE</span>}</td>
                  <td className="whitespace-nowrap py-1 text-right">{formatLineQty(productBySku[l.sku], l.qty, l.unit_type)}</td>
                  <td className="whitespace-nowrap py-1 pl-2 text-right text-muted-foreground">{productBySku[l.sku] ? formatStock(productBySku[l.sku]) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium">Signature on invoice</span>
          <select value={signature} onChange={(e) => setSignature(e.target.value)} className="h-9 rounded-md border border-input bg-white/80 px-3 text-sm outline-none focus:ring-2 focus:ring-ring">
            <option value="">— No signature —</option>
            {signatures.map((s) => (
              <option key={s.id} value={String(s.id)}>
                {s.name}{s.designation ? ` — ${s.designation}` : ""}{s.is_default ? " (default)" : ""}
              </option>
            ))}
          </select>
          {signatures.length === 0 && (
            <span className="text-[11px] text-muted-foreground">No signatures yet — a Super Admin can add them in Settings → Digital Signatures.</span>
          )}
        </label>
      </div>
    </GlassModal>
  );
}
