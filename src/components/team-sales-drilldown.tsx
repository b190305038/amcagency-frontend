// Hierarchical sales drill-down: Manager -> DSM -> ASM -> ASE -> FSE ->
// invoices. Every figure comes from GET /sales/hierarchy/ which sums the
// real (non-cancelled) invoices server-side for the chosen date range and
// only ever returns the caller's authorised branch of the tree.
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronRight, Loader2, Users, Receipt, TrendingUp, Home } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { roleLabel } from "@/lib/auth";
import { Pill } from "@/components/app-shell";
import { stageTone, STAGE_LABEL } from "@/lib/workflow";
import type { OrderStage } from "@/lib/types";
import { localISO } from "@/lib/utils";

type Node = {
  id_no: string;
  name: string;
  email: string;
  designation: string;
  own_sales: number | string;
  own_count: number;
  team_sales: number | string;
  team_count: number;
  child_count: number;
  child_designations: Record<string, number>;
  /** Sales that sit under no DSM (blank "Reports To", or reporting to Admin). */
  no_dsm?: boolean;
  /** The pseudo row for invoices whose salesperson matches no employee. */
  unassigned?: boolean;
};

type Invoice = { id: string; date: string; shop: string; items: number; amount: number | string; stage: OrderStage; sr?: string };

type HierarchyResponse = {
  root: Node | null;
  children: Node[];
  invoices: Invoice[];
  path: { id_no: string; name: string; designation: string }[];
  full: boolean;
  /** Top level only (Super Admin / Admin / Manager): every invoice in range. */
  company_total?: number | string;
  company_count?: number;
};

const UNASSIGNED = "__unassigned__";

const money = (v: number | string) => `৳ ${Math.round(Number(v) || 0).toLocaleString()}`;
const iso = (d: Date) => localISO(d);

function monthStart() {
  const d = new Date();
  return iso(new Date(d.getFullYear(), d.getMonth(), 1));
}

/** "3 ASM · 1 ASE" */
function childSummary(n: Node) {
  const parts = Object.entries(n.child_designations || {}).map(([d, c]) => `${c} ${roleLabel(d)}`);
  return parts.length ? parts.join(" · ") : "—";
}

export function TeamSalesDrilldown({ title = "Team Sales Hierarchy" }: { title?: string }) {
  const navigate = useNavigate();
  const [root, setRoot] = useState<string | null>(null);
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(iso(new Date()));
  const [data, setData] = useState<HierarchyResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    const qs = new URLSearchParams();
    if (root) qs.set("root", root);
    if (from) qs.set("from", from);
    if (to) qs.set("to", to);
    apiFetch<HierarchyResponse>(`/sales/hierarchy/?${qs.toString()}`)
      .then((res) => !cancelled && setData(res))
      .catch((err) => !cancelled && setError(err?.message || "Couldn't load team sales."))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [root, from, to]);

  const node = data?.root ?? null;
  const children = data?.children ?? [];
  const childLabel = useMemo(() => {
    if (!node) return "DSM";
    const kinds = Object.keys(node.child_designations || {});
    return kinds.length === 1 ? roleLabel(kinds[0]) : "Team Member";
  }, [node]);
  const childrenTotal = children.reduce((s, c) => s + (Number(c.team_sales) || 0), 0);

  return (
    <div className="rounded-2xl border bg-card p-5 shadow-soft">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold">{title}</h3>
          <p className="text-xs text-muted-foreground">
            DSM → ASM → ASE → FSE → Invoices · live from invoices (cancelled excluded)
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2 text-xs">
          <label className="flex flex-col gap-1">
            <span className="text-muted-foreground">From</span>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-8 rounded-md border border-input bg-background px-2" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-muted-foreground">To</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-8 rounded-md border border-input bg-background px-2" />
          </label>
          <button
            onClick={() => { setFrom(""); setTo(""); }}
            className="h-8 rounded-md border border-input bg-background px-2 hover:bg-accent"
          >
            All time
          </button>
        </div>
      </div>

      {/* Breadcrumb */}
      <div className="mb-3 flex flex-wrap items-center gap-1 text-sm">
        {data?.full && (
          <button onClick={() => setRoot(null)} className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-accent ${!root ? "font-semibold" : "text-primary"}`}>
            <Home className="h-3.5 w-3.5" /> All DSMs
          </button>
        )}
        {(data?.path ?? []).map((p, i, arr) => (
          <span key={p.id_no} className="inline-flex items-center gap-1">
            {(data?.full || i > 0) && <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />}
            <button
              onClick={() => setRoot(p.id_no)}
              className={`rounded px-1.5 py-0.5 hover:bg-accent ${i === arr.length - 1 ? "font-semibold" : "text-primary"}`}
            >
              {p.name} {p.designation && <span className="text-[10px] text-muted-foreground">({roleLabel(p.designation)})</span>}
            </button>
          </span>
        ))}
        {loading && <Loader2 className="ml-2 h-4 w-4 animate-spin text-muted-foreground" />}
      </div>

      {error && <div className="mb-3 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}

      {/* Top level: company total, so the rows below can be cross-checked */}
      {!node && data?.company_total !== undefined && (
        <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3">
          <Summary icon={<TrendingUp className="h-4 w-4" />} label="Company total sales" value={money(data.company_total)} hint={`${data.company_count ?? 0} invoice(s) in this period`} strong />
          <Summary icon={<Users className="h-4 w-4" />} label="DSMs" value={String(children.filter((c) => c.designation === "DSM").length)} hint="Click a row to drill down" />
          {children.some((c) => c.no_dsm || c.unassigned) && (
            <Summary icon={<Receipt className="h-4 w-4" />} label="Outside DSM teams" value={money(children.filter((c) => c.no_dsm || c.unassigned).reduce((s, c) => s + (Number(c.team_sales) || 0), 0))} hint="Fix “Reports To” in Human Resources" />
          )}
        </div>
      )}

      {/* Selected person summary */}
      {node && (
        <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Summary icon={<TrendingUp className="h-4 w-4" />} label={`${node.name} — direct sales`} value={money(node.own_sales)} hint={`${node.own_count} invoice(s)`} />
          <Summary icon={<Users className="h-4 w-4" />} label={node.child_count ? `Team sales (${childSummary(node)})` : "Team sales"} value={money(childrenTotal)} hint={`${children.length} member(s) under ${node.name}`} />
          <Summary icon={<TrendingUp className="h-4 w-4" />} label="Combined total" value={money(node.team_sales)} hint={`${node.team_count} invoice(s) incl. whole downline`} strong />
          <Summary icon={<Receipt className="h-4 w-4" />} label="Designation" value={node.designation ? roleLabel(node.designation) : "—"} hint={node.id_no === UNASSIGNED ? "Salesperson not found in HR" : node.id_no} />
        </div>
      )}

      {/* Children table */}
      {(children.length > 0 || !node) && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr className="border-b border-border">
                <th className="py-2 pr-3">{node ? childLabel : "DSM"}</th>
                <th className="py-2 pr-3">Designation</th>
                <th className="py-2 pr-3">Team Under</th>
                <th className="py-2 pr-3 text-right">Direct Sales</th>
                <th className="py-2 pr-3 text-right">Total Sales (incl. team)</th>
                <th className="py-2 pr-3 text-right">Invoices</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {children.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-sm text-muted-foreground">
                    {loading ? "Loading…" : "No DSM found. Set designations and “Reports To” in Human Resources."}
                  </td>
                </tr>
              ) : (
                children.map((c) => (
                  <tr key={c.id_no} onClick={() => setRoot(c.id_no)} className="cursor-pointer border-b border-border/60 hover:bg-muted/40">
                    <td className="py-2.5 pr-3 font-medium">
                      {c.name}
                      {c.no_dsm && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800" title="Not under any DSM — set “Reports To” in Human Resources">No DSM</span>}
                      {c.unassigned && <span className="ml-2 text-[11px] font-normal text-muted-foreground">salesperson not found in HR</span>}
                    </td>
                    <td className="py-2.5 pr-3">{c.designation ? roleLabel(c.designation) : "—"}</td>
                    <td className="py-2.5 pr-3 text-xs text-muted-foreground">{childSummary(c)}</td>
                    <td className="py-2.5 pr-3 text-right">{money(c.own_sales)}</td>
                    <td className="py-2.5 pr-3 text-right font-semibold">{money(c.team_sales)}</td>
                    <td className="py-2.5 pr-3 text-right">{c.team_count}</td>
                    <td className="py-2.5 text-right"><ChevronRight className="inline h-4 w-4 text-muted-foreground" /></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Root's own invoices */}
      {node && (
        <div className="mt-5">
          <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {node.name}'s invoices ({data?.invoices.length ?? 0})
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr className="border-b border-border">
                  <th className="py-2 pr-3">Invoice #</th>
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Dealer</th>
                  {node.id_no === UNASSIGNED && <th className="py-2 pr-3">Sold by</th>}
                  <th className="py-2 pr-3 text-right">Items</th>
                  <th className="py-2 pr-3 text-right">Amount</th>
                  <th className="py-2">Stage</th>
                </tr>
              </thead>
              <tbody>
                {(data?.invoices ?? []).length === 0 ? (
                  <tr><td colSpan={node.id_no === UNASSIGNED ? 7 : 6} className="py-6 text-center text-sm text-muted-foreground">No invoices in this period.</td></tr>
                ) : (
                  data!.invoices.map((inv) => (
                    <tr key={inv.id} onClick={() => navigate(`/sales?invoice=${encodeURIComponent(inv.id)}`)} className="cursor-pointer border-b border-border/60 hover:bg-muted/40">
                      <td className="py-2 pr-3 font-mono text-xs">{inv.id}</td>
                      <td className="py-2 pr-3">{inv.date}</td>
                      <td className="py-2 pr-3">{inv.shop}</td>
                      {node.id_no === UNASSIGNED && <td className="py-2 pr-3">{inv.sr || "—"}</td>}
                      <td className="py-2 pr-3 text-right">{inv.items}</td>
                      <td className="py-2 pr-3 text-right font-medium">{money(inv.amount)}</td>
                      <td className="py-2"><Pill tone={stageTone(inv.stage)}>{STAGE_LABEL[inv.stage] ?? inv.stage}</Pill></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function Summary({ icon, label, value, hint, strong }: { icon: React.ReactNode; label: string; value: string; hint?: string; strong?: boolean }) {
  return (
    <div className={`rounded-xl border p-3 ${strong ? "border-primary/40 bg-primary/5" : "bg-background"}`}>
      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">{icon}<span className="truncate">{label}</span></div>
      <div className={`mt-1 text-lg ${strong ? "font-bold" : "font-semibold"}`}>{value}</div>
      {hint && <div className="text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  );
}
