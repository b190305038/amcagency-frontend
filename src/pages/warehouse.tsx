// Warehouse: approved (Confirmed) invoices only — never Pending. Shows
// where/what/how many (no prices, salesperson or any other sales information),
// prints a Picking List or Delivery Challan, and the warehouse closes each
// order itself: "Packing Completed" then "Delivery Completed".
import { useMemo, useState } from "react";
import { PackageCheck, Truck, Printer, ClipboardList, Eye, Search } from "lucide-react";
import { toast } from "sonner";
import { usePageTitle } from "@/lib/use-page-title";
import { AppShell, Pill } from "@/components/app-shell";
import { GlassModal } from "@/components/glass-modal";
import { ConfirmModal } from "@/components/glass-modal";
import { Pagination, pageBounds } from "@/components/pagination";
import { useCollection, COLLECTIONS } from "@/lib/store";
import { useAuth, isApprover } from "@/lib/auth";
import { stageOf, stageTone, transitionOrder, errorText, STAGE_LABEL } from "@/lib/workflow";
import { formatLineQty, linePieces } from "@/lib/stock";
import { printHtml, escapeHtml } from "@/lib/print-doc";
import { useCompany } from "@/lib/settings";
import type { Product } from "@/lib/types";

type Tab = "Confirmed" | "Packed" | "Delivered";

type WhLine = { sku: string; name: string; qty: number; unit_type?: string; price?: number; free?: boolean };
type WhOrder = {
  id: string;
  date: string;
  shop: string;
  items: number;
  stage?: string;
  lines?: WhLine[];
  address?: string;
  contact?: string;
  confirmedDate?: string;
  confirmedBy?: string;
  packedDate?: string;
  packedBy?: string;
  deliveredDate?: string;
  deliveredBy?: string;
};

export default function WarehousePage() {
  usePageTitle("Warehouse — A.M.C. Agency");
  const { user, readOnly } = useAuth();
  const company = useCompany();
  const orders = useCollection<WhOrder>(COLLECTIONS.sales.key, COLLECTIONS.sales.seed as any).data;
  const products = useCollection<Product>(COLLECTIONS.products.key, COLLECTIONS.products.seed).data;
  // Approvers' rows don't carry address/contact (Warehouse's serializer adds
  // them) — fall back to the dealer list, which approvers can read.
  const dealers = useCollection<any>(COLLECTIONS.shops.key, COLLECTIONS.shops.seed).data;
  const productBySku = useMemo(() => Object.fromEntries(products.map((p) => [p.sku, p])), [products]);

  const [tab, setTab] = useState<Tab>("Confirmed");
  const [q, setQ] = useState("");
  const [viewing, setViewing] = useState<WhOrder | null>(null);
  // The order + the step being completed on it.
  const [completing, setCompleting] = useState<{ order: WhOrder; to: "Packed" | "Delivered" } | null>(null);
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const canComplete = !readOnly && (user?.role === "Warehouse" || isApprover(user?.role));

  const counts = useMemo(() => {
    const c: Record<Tab, number> = { Confirmed: 0, Packed: 0, Delivered: 0 };
    for (const o of orders) {
      const s = stageOf(o as any) as Tab;
      if (s in c) c[s] += 1;
    }
    return c;
  }, [orders]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return orders
      .filter((o) => stageOf(o as any) === tab)
      .filter((o) => !needle || `${o.id} ${o.shop}`.toLowerCase().includes(needle))
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.id < b.id ? 1 : -1));
  }, [orders, tab, q]);
  const { start, end } = pageBounds(rows.length, page, pageSize);

  const dealerOf = (o: WhOrder) => dealers.find((d: any) => d.name === o.shop);
  const addressOf = (o: WhOrder) => o.address || dealerOf(o)?.address || "";
  const contactOf = (o: WhOrder) => o.contact || dealerOf(o)?.contact_number || "";
  const isFree = (l: WhLine) => l.free ?? Number(l.price) === 0;
  const qtyText = (l: WhLine) => formatLineQty(productBySku[l.sku], l.qty, l.unit_type);

  const printDoc = (o: WhOrder, kind: "picking" | "challan") => {
    const lines = o.lines ?? [];
    const title = kind === "picking" ? "Picking List" : "Delivery Challan";
    // Picking list groups by SKU (one shelf pick per product, paid + free together).
    const body =
      kind === "picking"
        ? Object.values(
            lines.reduce<Record<string, { sku: string; name: string; pcs: number }>>((acc, l) => {
              const p = productBySku[l.sku];
              const cur = (acc[l.sku] ??= { sku: l.sku, name: p?.name || l.name, pcs: 0 });
              cur.pcs += linePieces(p, l.qty, l.unit_type);
              return acc;
            }, {}),
          )
            .map(
              (r, i) =>
                `<tr><td>${i + 1}</td><td>${escapeHtml(r.sku)}</td><td>${escapeHtml(r.name)}</td><td class="r">${escapeHtml(
                  formatLineQty(productBySku[r.sku], r.pcs, "PCS"),
                )}</td><td class="box"></td></tr>`,
            )
            .join("")
        : lines
            .map(
              (l, i) =>
                `<tr><td>${i + 1}</td><td>${escapeHtml(l.sku)}</td><td>${escapeHtml(l.name)}${isFree(l) ? ' <b>(FREE)</b>' : ""}</td><td class="r">${escapeHtml(
                  qtyText(l),
                )}</td><td class="box"></td></tr>`,
            )
            .join("");
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title} ${escapeHtml(o.id)}</title>
<style>
@page { size: A4; margin: 14mm; }
* { box-sizing: border-box; font-family: "Segoe UI", Arial, sans-serif; }
body { color: #111; font-size: 12px; margin: 0; }
h1 { font-size: 20px; margin: 0 0 2px; letter-spacing: .5px; }
.head { display: flex; justify-content: space-between; border-bottom: 2px solid #111; padding-bottom: 8px; margin-bottom: 12px; }
.meta { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 24px; margin-bottom: 14px; }
.meta b { display: inline-block; min-width: 92px; color: #444; font-weight: 600; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; }
th, td { border: 1px solid #999; padding: 6px 8px; vertical-align: top; word-wrap: break-word; }
th { background: #f1f1f1; text-align: left; font-size: 11px; text-transform: uppercase; }
th:nth-child(1), td:nth-child(1) { width: 34px; text-align: center; }
th:nth-child(2), td:nth-child(2) { width: 90px; }
th:nth-child(4), td:nth-child(4) { width: 190px; }
th:nth-child(5), td:nth-child(5) { width: 60px; }
.r { text-align: right; white-space: nowrap; }
tr { page-break-inside: avoid; }
.sign { display: grid; grid-template-columns: repeat(3, 1fr); gap: 30px; margin-top: 60px; text-align: center; }
.sign div { border-top: 1px solid #111; padding-top: 4px; }
</style></head><body>
<div class="head"><div><h1>${title}</h1><div>${escapeHtml(company.name)}${company.address ? " · " + escapeHtml(company.address) : ""}</div></div>
<div style="text-align:right"><div><b>${escapeHtml(o.id)}</b></div><div>Order date: ${escapeHtml(o.date)}</div><div>Printed: ${new Date().toLocaleDateString()}</div></div></div>
<div class="meta">
<div><b>Dealer</b> ${escapeHtml(o.shop)}</div><div><b>Contact</b> ${escapeHtml(contactOf(o)) || "—"}</div>
<div><b>Address</b> ${escapeHtml(addressOf(o)) || "—"}</div><div><b>Approved</b> ${escapeHtml(o.confirmedDate || "—")} ${o.confirmedBy ? "by " + escapeHtml(o.confirmedBy) : ""}</div>
<div><b>Packing Completed</b> ${escapeHtml(o.packedDate || "—")}</div><div><b>Delivery Completed</b> ${escapeHtml(o.deliveredDate || "—")}</div>
</div>
<table><thead><tr><th>#</th><th>SKU</th><th>Product</th><th class="r">Quantity (Carton | PCS)</th><th>${kind === "picking" ? "Picked" : "Recv."}</th></tr></thead><tbody>${body}</tbody></table>
<div class="sign">${kind === "picking" ? "<div>Picked by</div><div>Checked by</div><div>Store in-charge</div>" : "<div>Prepared by</div><div>Delivered by</div><div>Received by (Dealer)</div>"}</div>
</body></html>`;
    if (!printHtml(html)) toast.error("Could not open the print view");
  };

  const doComplete = async () => {
    if (!completing) return;
    const { order, to } = completing;
    const label = to === "Packed" ? "Packing Completed" : "Delivery Completed";
    setBusy(true);
    try {
      await transitionOrder(order.id, to);
      toast.success(`${order.id} — ${label}`);
      setCompleting(null);
    } catch (err) {
      toast.error(errorText(err, `Couldn't mark ${label}`));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell title="Warehouse" subtitle="Approved orders only · pack, print challan, deliver">
      <div className="rounded-2xl border bg-card p-5 shadow-soft">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-sm">
            {([
              ["Confirmed", "To Pack"],
              ["Packed", "Packing Completed"],
              ["Delivered", "Delivery Completed"],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                onClick={() => { setTab(key); setPage(1); }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition ${tab === key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
              >
                {label}
                {counts[key] > 0 && <span className="rounded-full bg-muted px-1.5 text-[10px] font-bold">{counts[key]}</span>}
              </button>
            ))}
          </div>
          <label className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <input
              value={q}
              onChange={(e) => { setQ(e.target.value); setPage(1); }}
              placeholder="Search invoice / dealer"
              className="h-9 w-64 rounded-md border border-input bg-background pl-8 pr-3 text-sm outline-none focus:ring-2 focus:ring-ring"
            />
          </label>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr className="border-b border-border">
                <th className="py-2 pr-3">Invoice #</th>
                <th className="py-2 pr-3">Order Date</th>
                <th className="py-2 pr-3">Dealer</th>
                <th className="py-2 pr-3">Address</th>
                <th className="py-2 pr-3 text-right">Lines</th>
                <th className="py-2 pr-3">{tab === "Confirmed" ? "Approved" : tab === "Packed" ? "Packed" : "Delivered"}</th>
                <th className="py-2 pr-3">Stage</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-muted-foreground">
                    {tab === "Confirmed" ? "No approved orders waiting to be packed." : tab === "Packed" ? "No packed orders waiting for delivery." : "No delivered orders."}
                  </td>
                </tr>
              ) : (
                rows.slice(start, end).map((o) => (
                  <tr key={o.id} className="border-b border-border/60 hover:bg-muted/40">
                    <td className="py-2.5 pr-3 font-mono text-xs">{o.id}</td>
                    <td className="py-2.5 pr-3">{o.date}</td>
                    <td className="py-2.5 pr-3 font-medium">{o.shop}</td>
                    <td className="max-w-[220px] truncate py-2.5 pr-3 text-xs text-muted-foreground" title={addressOf(o)}>{addressOf(o) || "—"}</td>
                    <td className="py-2.5 pr-3 text-right">{(o.lines ?? []).length}</td>
                    <td className="py-2.5 pr-3 text-xs">
                      {tab === "Confirmed"
                        ? `${o.confirmedDate || "—"}${o.confirmedBy ? ` · ${o.confirmedBy}` : ""}`
                        : tab === "Packed"
                        ? `${o.packedDate || "—"}${o.packedBy ? ` · ${o.packedBy}` : ""}`
                        : `${o.deliveredDate || "—"}${o.deliveredBy ? ` · ${o.deliveredBy}` : ""}`}
                    </td>
                    <td className="py-2.5 pr-3"><Pill tone={stageTone(stageOf(o as any))}>{STAGE_LABEL[stageOf(o as any)]}</Pill></td>
                    <td className="py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button onClick={() => setViewing(o)} title="View items" className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"><Eye className="h-4 w-4" /></button>
                        <button onClick={() => printDoc(o, "picking")} title="Print picking list" className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"><ClipboardList className="h-4 w-4" /></button>
                        <button onClick={() => printDoc(o, "challan")} title="Print delivery challan" className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"><Printer className="h-4 w-4" /></button>
                        {canComplete && tab === "Confirmed" && (
                          <button onClick={() => setCompleting({ order: o, to: "Packed" })} className="ml-1 inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90">
                            <PackageCheck className="h-3.5 w-3.5" /> Packing Completed
                          </button>
                        )}
                        {canComplete && tab === "Packed" && (
                          <button onClick={() => setCompleting({ order: o, to: "Delivered" })} className="ml-1 inline-flex items-center gap-1 rounded-md bg-[var(--success)] px-2.5 py-1.5 text-xs font-medium text-white hover:opacity-90">
                            <Truck className="h-3.5 w-3.5" /> Delivery Completed
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pagination total={rows.length} page={page} pageSize={pageSize} onPage={setPage} onPageSize={setPageSize} />
      </div>

      <GlassModal open={viewing !== null} onClose={() => setViewing(null)} title={`Items — ${viewing?.id ?? ""}`} description={viewing ? `${viewing.shop} · ${viewing.date}` : ""} size="md">
        {viewing && (
          <div className="space-y-3">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase text-muted-foreground">
                <tr className="border-b border-border"><th className="py-2 pr-3">Product</th><th className="py-2 text-right">Quantity</th></tr>
              </thead>
              <tbody>
                {(viewing.lines ?? []).map((l, i) => (
                  <tr key={i} className="border-b border-border/60">
                    <td className="py-2 pr-3">{l.name}{isFree(l) && <span className="ml-1.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">FREE</span>}</td>
                    <td className="whitespace-nowrap py-2 text-right font-medium">{qtyText(l)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex justify-end gap-2">
              <button onClick={() => printDoc(viewing, "picking")} className="inline-flex items-center gap-1.5 rounded-md border border-input px-3 py-1.5 text-sm hover:bg-accent"><ClipboardList className="h-4 w-4" /> Picking List</button>
              <button onClick={() => printDoc(viewing, "challan")} className="inline-flex items-center gap-1.5 rounded-md border border-input px-3 py-1.5 text-sm hover:bg-accent"><Printer className="h-4 w-4" /> Delivery Challan</button>
            </div>
          </div>
        )}
      </GlassModal>

      <ConfirmModal
        open={completing !== null}
        onClose={() => setCompleting(null)}
        onConfirm={doComplete}
        confirmLabel={busy ? "Saving…" : completing?.to === "Packed" ? "Packing Completed" : "Delivery Completed"}
        destructive={false}
        title={completing?.to === "Packed" ? `Packing completed for ${completing.order.id}?` : `Delivery completed for ${completing?.order.id ?? ""}?`}
        description={
          completing?.to === "Packed"
            ? "Confirms every item on this order has been picked and packed. Next step: Delivery Completed."
            : "Confirms the goods have been handed over to the dealer. This closes the order for the warehouse."
        }
      />
    </AppShell>
  );
}
