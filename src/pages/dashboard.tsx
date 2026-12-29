import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { usePageTitle } from "@/lib/use-page-title";
import { AppShell, Card, StatCard, StatBadge, Pill, statusTone } from "@/components/app-shell";
import { GlassModal } from "@/components/glass-modal";
import { useCollection, COLLECTIONS } from "@/lib/store";
import { shopOutstanding } from "@/lib/finance";
import { stockPieces, formatStock } from "@/lib/stock";
import { useAuth, isApprover } from "@/lib/auth";
import { isLiveOrder, stageOf } from "@/lib/workflow";
import { TeamSalesDrilldown } from "@/components/team-sales-drilldown";
import { mtdSum, localISO } from "@/lib/utils";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
} from "recharts";
import { ArrowUpRight, ArrowDownRight, Download, Plus, TrendingUp, Wallet, Users, AlertTriangle, Gift, Package, UserCheck, Clock, UserX, LogOut as EarlyOutIcon } from "lucide-react";

export default function Dashboard() {
  usePageTitle("Dashboard — A.M.C. Agency Sales Monitoring");
  const { user } = useAuth();
  // Warehouse never sees sales figures — it gets a stock + packing/delivery view.
  if (user?.role === "Warehouse") return <WarehouseDashboard />;
  return <SalesDashboard />;
}

function SalesDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  // Cancelled invoices are not sales.
  const sales = useCollection(COLLECTIONS.sales.key, COLLECTIONS.sales.seed).data.filter(isLiveOrder);
  const shops = useCollection(COLLECTIONS.shops.key, COLLECTIONS.shops.seed).data;
  // Field sales staff from the HR directory (the legacy Salesman roster is
  // no longer filled in): active ASE / FSE logins.
  const employees = useCollection<any>(COLLECTIONS.employees.key, COLLECTIONS.employees.seed).data;
  // Approvers count the whole company; anyone else only their own downline
  // (followed through Reports To), matching what the rest of the page shows.
  const activeField = useMemo(() => {
    let pool = employees;
    if (!isApprover(user?.role)) {
      const me = employees.find((e) => e.email === user?.email);
      const team = new Set<string>();
      const queue = me ? [me.id_no] : [];
      while (queue.length) {
        const boss = queue.shift()!;
        for (const e of employees) {
          if (e.reports_to === boss && !team.has(e.id_no)) {
            team.add(e.id_no);
            queue.push(e.id_no);
          }
        }
      }
      pool = employees.filter((e) => team.has(e.id_no));
    }
    return pool.filter((e) => (e.designation === "ASE" || e.designation === "FSE") && e.status === "Active");
  }, [employees, user?.role, user?.email]);
  const accruals = useCollection(COLLECTIONS.offerAccruals.key, COLLECTIONS.offerAccruals.seed).data;
  const products = useCollection(COLLECTIONS.products.key, COLLECTIONS.products.seed).data;
  const payments = useCollection(COLLECTIONS.payments.key, COLLECTIONS.payments.seed).data;
  const attendance = useCollection(COLLECTIONS.attendance.key, COLLECTIONS.attendance.seed).data;
  // Today's attendance summary — Present / Late Present / Early Out / Absent, each drillable.
  const todayStr = localISO();
  const todaysAttendance = attendance.filter((a) => (a.date || "") === todayStr);
  const latePresentToday = todaysAttendance.filter((a) => a.status === "Late Present");
  const attnGroups: Record<"Present" | "Late Present" | "Early Out" | "Absent", any[]> = {
    // Total Present = Present + Late Present — arriving late still counts as
    // present for the day; "Late Present" below still breaks it out on its own.
    Present: [...todaysAttendance.filter((a) => a.status === "Present"), ...latePresentToday],
    "Late Present": latePresentToday,
    "Early Out": todaysAttendance.filter((a) => a.status === "Early Out"),
    Absent: todaysAttendance.filter((a) => a.status === "Absent"),
  };
  const [attnModal, setAttnModal] = useState<"Present" | "Late Present" | "Early Out" | "Absent" | null>(null);

  const mtdSales = mtdSum(sales, (r) => r.date, (r) => r.amount);
  const todaySales = sales
    .filter((s) => s.date === localISO())
    .reduce((s, r) => s + r.amount, 0);
  const shopDues = shops.map((s) => shopOutstanding(s.name, sales, payments));
  const pendingDues = shopDues.reduce((s, d) => s + d, 0);
  const offerLiability = accruals.filter((a) => a.status !== "Paid").reduce((s, a) => s + a.accrued, 0);

  // Live "Sales by Area": map each invoice's shop to its area and sum amounts.
  const shopArea = new Map(shops.map((s) => [s.name, s.area]));
  const salesByArea = Object.values(
    sales.reduce<Record<string, { name: string; value: number }>>((acc, s) => {
      const area = shopArea.get(s.shop) || "Other";
      (acc[area] ??= { name: area, value: 0 }).value += s.amount || 0;
      return acc;
    }, {}),
  ).sort((a, b) => b.value - a.value);

  // Live monthly sales derived from invoice dates.
  const salesByMonth = Object.entries(
    sales.reduce<Record<string, number>>((acc, s) => {
      const key = String(s.date || "").slice(0, 7); // YYYY-MM
      if (key) acc[key] = (acc[key] || 0) + (s.amount || 0);
      return acc;
    }, {}),
  )
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => ({
      month: new Date(`${k}-01T00:00:00`).toLocaleDateString(undefined, { month: "short", year: "2-digit" }),
      sales: v,
    }));

  const pendingPayouts = accruals.filter((a) => a.status !== "Paid");

  const kpis = [
    { label: "Today's Sales", value: `৳ ${todaySales.toLocaleString()}`, delta: "live", trend: "up" as const, icon: TrendingUp, grad: "gradient-primary", to: "/sales", info: "Net value of all orders dated today." },
    { label: "Month to Date (MTD)", value: `৳ ${mtdSales.toLocaleString()}`, delta: `${sales.length} inv`, trend: "up" as const, icon: Wallet, grad: "gradient-info", to: "/reports", info: "Net value of orders placed so far this calendar month." },
    { label: "Active ASE/SE", value: String(activeField.length), delta: "live", trend: "up" as const, icon: Users, grad: "gradient-success", to: "/team", info: "Active ASE / FSE employees in Human Resources." },
    { label: "Pending Dues", value: `৳ ${pendingDues.toLocaleString()}`, delta: `${shopDues.filter((d) => d > 0).length} dealers`, trend: "down" as const, icon: AlertTriangle, grad: "gradient-danger", to: "/shops", info: "Total unpaid invoice balances across all dealers, derived from the payment log." },
    { label: "Offer Liability", value: `৳ ${offerLiability.toLocaleString()}`, delta: `${accruals.filter((a) => a.status === "Pending Payout").length} pending`, trend: "up" as const, icon: Gift, grad: "gradient-warning", to: "/offers", info: "Total cashback/reward accrued to shops that hasn't been paid out yet — the sum of all offer accruals not marked Paid (Accruing + Pending Payout). It's your outstanding promotional payout obligation." },
    { label: "Stock (PCS)", value: products.reduce((s, p) => s + stockPieces(p), 0).toLocaleString(), delta: `${products.length} SKU`, trend: "down" as const, icon: Package, grad: "gradient-info", to: "/products", info: "Total sellable pieces in stock across all SKUs (cartons converted to pieces). See Products & Stock for Carton | PCS per product." },
  ];

  const recent = sales.slice(0, 7);

  return (
    <AppShell
      title="Dashboard"
      subtitle={`Live overview · ${new Date().toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "long", year: "numeric" })}`}
      actions={
        <>
          <button onClick={() => navigate("/reports")} className="inline-flex items-center gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm hover:bg-accent">
            <Download className="h-4 w-4" /> Reports
          </button>
          <button onClick={() => navigate("/sales?new=1")} className="inline-flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground shadow-[var(--shadow-elegant)] hover:opacity-90">
            <Plus className="h-4 w-4" /> New Sale
          </button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <button
              key={k.label}
              onClick={() => navigate(k.to)}
              title={k.info}
              className="group relative overflow-hidden rounded-2xl border bg-card p-4 text-left shadow-soft transition-all hover:-translate-y-0.5 hover:shadow-md"
            >
              <div className={`pointer-events-none absolute -top-6 -right-6 size-20 rounded-full opacity-20 ${k.grad}`} />
              <div className="relative flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs text-muted-foreground">{k.label}</div>
                  <div className="mt-1 text-xl font-semibold text-foreground">{k.value}</div>
                  <div className="mt-2">
                    <StatBadge tone={k.trend}>
                      {k.trend === "up" ? <ArrowUpRight className="mr-1 h-3 w-3" /> : <ArrowDownRight className="mr-1 h-3 w-3" />}
                      {k.delta}
                    </StatBadge>
                  </div>
                </div>
                <div className={`size-9 shrink-0 rounded-xl ${k.grad} grid place-items-center text-primary-foreground shadow-soft transition-transform group-hover:scale-110`}>
                  <Icon className="size-4" />
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Manager / Admin / Super Admin: company-wide DSM -> ASM -> ASE -> FSE drill-down */}
      {isApprover(user?.role) && (
        <div className="mt-6">
          <TeamSalesDrilldown title="Sales by Hierarchy" />
        </div>
      )}

      {/* Today's attendance — Present / Late Present / Early Out / Absent, each tap-through to details */}
      <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatCard
          icon={<UserCheck className="size-5" />}
          label="Total Present"
          value={attnGroups.Present.length}
          tone="success"
          hint="Present + Late Present · tap for details"
          onClick={() => setAttnModal("Present")}
        />
        <StatCard
          icon={<Clock className="size-5" />}
          label="Late Present"
          value={attnGroups["Late Present"].length}
          tone="warning"
          hint="Today · tap for details"
          onClick={() => setAttnModal("Late Present")}
        />
        <StatCard
          icon={<EarlyOutIcon className="size-5" />}
          label="Early Out"
          value={attnGroups["Early Out"].length}
          tone="warning"
          hint="Today · tap for details"
          onClick={() => setAttnModal("Early Out")}
        />
        <StatCard
          icon={<UserX className="size-5" />}
          label="Absent"
          value={attnGroups.Absent.length}
          tone="danger"
          hint="Today · tap for details"
          onClick={() => setAttnModal("Absent")}
        />
      </div>

      <GlassModal
        open={attnModal !== null}
        onClose={() => setAttnModal(null)}
        title={`${attnModal === "Present" ? "Total Present" : attnModal ?? ""} — Today`}
        description={`${attnModal ? attnGroups[attnModal].length : 0} employee(s) · ${todayStr}${attnModal === "Present" ? " · includes Late Present" : ""}`}
        size="lg"
      >
        {attnModal && attnGroups[attnModal].length === 0 ? (
          <div className="py-8 text-center text-sm text-muted-foreground">
            No {attnModal.toLowerCase()} records for today.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr className="border-b border-border">
                  <th className="py-2 pr-3">Name</th>
                  <th className="py-2 pr-3">Employee ID</th>
                  <th className="py-2 pr-3">In</th>
                  <th className="py-2 pr-3">Out</th>
                  <th className="py-2">Location</th>
                </tr>
              </thead>
              <tbody>
                {attnModal &&
                  attnGroups[attnModal].map((a, i) => (
                    <tr key={i} className="border-b border-border/60">
                      <td className="py-2.5 pr-3 font-medium text-foreground">{a.name}</td>
                      <td className="py-2.5 pr-3 font-mono text-xs text-muted-foreground">{a.id}</td>
                      <td className="py-2.5 pr-3">{a.in || "—"}</td>
                      <td className="py-2.5 pr-3">{a.out || "—"}</td>
                      <td className="py-2.5 text-xs text-muted-foreground">{a.inLoc || "—"}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </GlassModal>

      <div className="mt-6 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card title="Monthly Sales (live)" className="xl:col-span-2">
          <div className="h-72 w-full">
            {salesByMonth.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">No sales yet.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={salesByMonth} margin={{ left: -10, right: 8, top: 8 }}>
                  <defs>
                    <linearGradient id="salesG" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="oklch(0.55 0.18 260)" stopOpacity={0.45} />
                      <stop offset="100%" stopColor="oklch(0.55 0.18 260)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="oklch(0.9 0.01 250)" strokeDasharray="3 3" />
                  <XAxis dataKey="month" stroke="oklch(0.5 0.03 260)" fontSize={12} />
                  <YAxis stroke="oklch(0.5 0.03 260)" fontSize={12} />
                  <Tooltip contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }} formatter={(v: number) => `৳ ${v.toLocaleString()}`} />
                  <Area type="monotone" dataKey="sales" stroke="oklch(0.34 0.15 265)" strokeWidth={2.5} fill="url(#salesG)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>

        <Card title="Sales by Area (live)">
          <div className="h-72 w-full">
            {salesByArea.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">No sales yet.</div>
            ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={salesByArea} layout="vertical" margin={{ left: 8, right: 12 }}>
                <CartesianGrid stroke="oklch(0.9 0.01 250)" strokeDasharray="3 3" />
                <XAxis type="number" stroke="oklch(0.5 0.03 260)" fontSize={12} />
                <YAxis type="category" dataKey="name" stroke="oklch(0.5 0.03 260)" fontSize={12} width={90} />
                <Tooltip contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }} />
                <Bar dataKey="value" fill="oklch(0.55 0.18 260)" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
            )}
          </div>
        </Card>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card title="Recent Sales Orders (live)" className="xl:col-span-2">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr className="border-b border-border">
                  <th className="py-2 pr-3">Invoice</th>
                  <th className="py-2 pr-3">Dealer</th>
                  <th className="py-2 pr-3">SR</th>
                  <th className="py-2 pr-3">Items</th>
                  <th className="py-2 pr-3 text-right">Amount</th>
                  <th className="py-2 pr-3">Payment</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((o) => (
                  <tr key={o.id} onClick={() => navigate("/sales")} className="cursor-pointer border-b border-border/60 transition-colors hover:bg-muted/40">
                    <td className="py-3 pr-3 font-mono text-xs text-foreground">{o.id}</td>
                    <td className="py-3 pr-3 text-foreground">{o.shop}</td>
                    <td className="py-3 pr-3 text-muted-foreground">{o.sr}</td>
                    <td className="py-3 pr-3 text-muted-foreground">{o.items}</td>
                    <td className="py-3 pr-3 text-right font-medium">৳ {o.amount.toLocaleString()}</td>
                    <td className="py-3 pr-3"><Pill tone={o.payment === "Cash" ? "info" : "warning"}>{o.payment}</Pill></td>
                    <td className="py-3"><Pill tone={statusTone(o.status)}>{o.status}</Pill></td>
                  </tr>
                ))}
                {recent.length === 0 && (
                  <tr><td colSpan={7} className="py-8 text-center text-sm text-muted-foreground">No sales yet — add one from the Sales page.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>

        <Card title="Offer Accrual — Pending Payouts">
          <ul className="space-y-3">
            {pendingPayouts.length === 0 && (
              <li className="py-4 text-center text-sm text-muted-foreground">No pending payouts.</li>
            )}
            {pendingPayouts.slice(0, 5).map((a, i) => (
              <li key={i} className="flex items-start justify-between gap-3 border-b border-border/60 pb-3 last:border-0 last:pb-0">
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-foreground">{a.shop}</div>
                  <div className="truncate text-xs text-muted-foreground">{a.offer}</div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-semibold text-foreground">৳ {a.accrued.toLocaleString()}</div>
                  <Pill tone={statusTone(a.status)}>{a.status}</Pill>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </AppShell>
  );
}

/** Warehouse home: stock in Carton | PCS plus the packing / delivery queue — no sales,
 *  dues, offers or any other sales information. */
function WarehouseDashboard() {
  const navigate = useNavigate();
  const products = useCollection<any>(COLLECTIONS.products.key, COLLECTIONS.products.seed).data;
  const orders = useCollection<any>(COLLECTIONS.sales.key, COLLECTIONS.sales.seed).data;
  const toPack = orders.filter((o) => stageOf(o) === "Confirmed");
  const packed = orders.filter((o) => stageOf(o) === "Packed");
  const outOfStock = products.filter((p) => stockPieces(p) <= 0);
  const sorted = [...products].sort((a, b) => stockPieces(a) - stockPieces(b));
  return (
    <AppShell title="Warehouse" subtitle="Stock on hand and approved orders to pack and deliver">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard icon={<Package className="size-5" />} label="SKUs" value={products.length} onClick={() => navigate("/products")} hint="Products & Stock" />
        <StatCard icon={<AlertTriangle className="size-5" />} label="Out of Stock" value={outOfStock.length} tone="danger" onClick={() => navigate("/products")} hint="Needs restock" />
        <StatCard icon={<ArrowUpRight className="size-5" />} label="To Pack" value={toPack.length} tone="warning" onClick={() => navigate("/warehouse")} hint="Approved orders" />
        <StatCard icon={<ArrowDownRight className="size-5" />} label="Packing Completed" value={packed.length} tone="success" onClick={() => navigate("/warehouse")} hint="Awaiting delivery" />
      </div>
      <div className="mt-6">
        <Card title="Stock on Hand (Carton | PCS)">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr className="border-b border-border">
                  <th className="py-2 pr-3">SKU</th>
                  <th className="py-2 pr-3">Product</th>
                  <th className="py-2 pr-3">Unit</th>
                  <th className="py-2 text-right">Stock</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((p) => (
                  <tr key={p.sku} className="border-b border-border/60">
                    <td className="py-2 pr-3 font-mono text-xs">{p.sku}</td>
                    <td className="py-2 pr-3">{p.name}</td>
                    <td className="py-2 pr-3 text-muted-foreground">{p.unit_type === "Carton" ? `Carton (${p.pcs_per_carton || 1} pcs)` : "PCS"}</td>
                    <td className={`py-2 text-right font-medium ${stockPieces(p) <= 0 ? "text-destructive" : ""}`}>{formatStock(p)}</td>
                  </tr>
                ))}
                {products.length === 0 && (
                  <tr><td colSpan={4} className="py-8 text-center text-muted-foreground">No products yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
