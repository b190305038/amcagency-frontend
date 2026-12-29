import { Wallet, Clock, CheckCircle2, AlertTriangle } from "lucide-react";
import { usePageTitle } from "@/lib/use-page-title";
import { useMemo, useState } from "react";
import { AppShell, StatCard, Pill } from "@/components/app-shell";
import { CrudTable, type FieldDef } from "@/components/crud-table";
import { DateRangeFilter, inDateRange } from "@/components/date-range-filter";
import { useAnalyticsDetail, AnalyticsDetailModal } from "@/components/analytics-detail";
import { useCollection, COLLECTIONS } from "@/lib/store";
import type { CashbackTxn, Payout } from "@/lib/types";
import { nextNumericId, localISO } from "@/lib/utils";
import { toast } from "sonner";

const PAYOUT_TONE: Record<string, "success" | "warning" | "danger" | "neutral"> = {
  Paid: "success",
  Pending: "warning",
  Overdue: "danger",
};

export default function CashbackLedgerPage() {
  usePageTitle("Cashback Ledger — A.M.C. Agency");
  const cashbackTxns = useCollection<CashbackTxn>(COLLECTIONS.cashbackTxns.key, COLLECTIONS.cashbackTxns.seed);
  const payouts = useCollection<Payout>(COLLECTIONS.payouts.key, COLLECTIONS.payouts.seed);
  const shops = useCollection(COLLECTIONS.shops.key, COLLECTIONS.shops.seed).data;
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [shopFilter, setShopFilter] = useState<string>("");
  // Date range — applies to the underlying transactions/payouts before they're
  // aggregated per outlet, so the stat cards and table stay in sync.
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  // Compute shop-wise cashback summary
  const shopSummary = useMemo(() => {
    const byShop: Record<string, { earned: number; redeemed: number; paid: number; pending: number; lastPayout: string; status: string; deadline: string }> = {};

    for (const t of cashbackTxns.data) {
      if (!inDateRange(t.date, dateFrom, dateTo)) continue;
      if (!byShop[t.shop]) byShop[t.shop] = { earned: 0, redeemed: 0, paid: 0, pending: 0, lastPayout: "", status: "", deadline: "" };
      if (t.type === "Earned") byShop[t.shop].earned += Number(t.amount) || 0;
      if (t.type === "Redeemed") byShop[t.shop].redeemed += Number(t.amount) || 0;
      if (t.payout_status === "Paid") byShop[t.shop].paid += Number(t.amount) || 0;
      if (t.payout_status === "Pending" || t.payout_status === "Overdue") byShop[t.shop].pending += Number(t.amount) || 0;
      if (t.payout_last_date && t.payout_last_date > byShop[t.shop].lastPayout) byShop[t.shop].lastPayout = t.payout_last_date;
      if (t.payout_status && !byShop[t.shop].status) byShop[t.shop].status = t.payout_status;
      if (t.payout_deadline && !byShop[t.shop].deadline) byShop[t.shop].deadline = t.payout_deadline;
    }

    // Aggregate payout amounts per shop
    for (const p of payouts.data) {
      if (!inDateRange(p.date, dateFrom, dateTo)) continue;
      if (!byShop[p.shop]) byShop[p.shop] = { earned: 0, redeemed: 0, paid: 0, pending: 0, lastPayout: "", status: "", deadline: "" };
      byShop[p.shop].paid += Number(p.amount) || 0;
      if (p.payout_last_date && p.payout_last_date > byShop[p.shop].lastPayout) byShop[p.shop].lastPayout = p.payout_last_date;
    }

    return Object.entries(byShop)
      .map(([shop, data]) => ({
        shop,
        earned: data.earned,
        redeemed: data.redeemed,
        balance: data.earned - data.redeemed,
        paid: data.paid,
        pending: data.pending,
        lastPayout: data.lastPayout,
        status: data.status || "Pending",
        deadline: data.deadline,
      }))
      .sort((a, b) => b.pending - a.pending);
  }, [cashbackTxns.data, payouts.data, dateFrom, dateTo]);

  const filteredSummary = useMemo(() => {
    return shopSummary.filter((s) => {
      if (statusFilter && s.status !== statusFilter) return false;
      if (shopFilter && s.shop !== shopFilter) return false;
      return true;
    });
  }, [shopSummary, statusFilter, shopFilter]);
  const hasFilter = Boolean(statusFilter || shopFilter || dateFrom || dateTo);

  const totalEarned = shopSummary.reduce((s, r) => s + r.earned, 0);
  const totalRedeemed = shopSummary.reduce((s, r) => s + r.redeemed, 0);
  const totalPending = shopSummary.reduce((s, r) => s + r.pending, 0);
  const overdueShops = shopSummary.filter((s) => s.status === "Overdue");
  const overdueCount = overdueShops.length;

  const analytics = useAnalyticsDetail();
  const summaryColumns = [
    { key: "shop", label: "Dealer" },
    { key: "earned", label: "Earned (৳)", align: "right" as const, render: (r: any) => `৳ ${Number(r.earned || 0).toLocaleString()}` },
    { key: "redeemed", label: "Redeemed (৳)", align: "right" as const, render: (r: any) => `৳ ${Number(r.redeemed || 0).toLocaleString()}` },
    { key: "pending", label: "Pending (৳)", align: "right" as const, render: (r: any) => `৳ ${Number(r.pending || 0).toLocaleString()}` },
    { key: "status", label: "Payout Status" },
  ];

  const shopOptions = useMemo(() => Array.from(new Set(cashbackTxns.data.map((t) => t.shop))).sort(), [cashbackTxns.data]);
  const outletNameOptions = useMemo(() => shops.map((s: any) => s.name).filter(Boolean).sort(), [shops]);

  // "+ New" records a single real CashbackTxn — its own field set (shop/date/
  // type/amount/...), not the per-dealer ROLLUP shape `fields` below describes
  // (earned/redeemed/balance/paid/pending/...). Same split as the other pages
  // "+ New" vs its per-dealer rollup table.
  const cashbackFormFields: FieldDef[] = useMemo(
    () => [
      { key: "shop", label: "Dealer", type: "select", options: outletNameOptions, required: true },
      { key: "date", label: "Date", type: "date", required: true },
      { key: "type", label: "Type", type: "select", options: ["Earned", "Redeemed"], required: true },
      { key: "amount", label: "Amount (৳)", type: "number", required: true },
      { key: "offer", label: "Offer (optional)" },
      { key: "invoiceId", label: "Invoice ID (optional)" },
      { key: "note", label: "Note", type: "textarea" },
      { key: "payout_status", label: "Payout Status", type: "select", options: ["Pending", "Paid", "Overdue"] },
      { key: "payout_deadline", label: "Payout Deadline", type: "date" },
    ],
    [outletNameOptions],
  );

  const fields: FieldDef[] = useMemo(
    () => [
      { key: "shop", label: "Dealer", required: true },
      {
        key: "earned",
        label: "Earned (৳)",
        render: (v) => `৳ ${Number(v || 0).toLocaleString()}`,
      },
      {
        key: "redeemed",
        label: "Redeemed (৳)",
        render: (v) => `৳ ${Number(v || 0).toLocaleString()}`,
      },
      {
        key: "balance",
        label: "Balance (৳)",
        render: (v, row) => (
          <span className={`font-semibold ${row.balance > 0 ? "text-[var(--success)]" : "text-muted-foreground"}`}>
            ৳ {Number(v || 0).toLocaleString()}
          </span>
        ),
      },
      {
        key: "paid",
        label: "Paid Out (৳)",
        render: (v) => `৳ ${Number(v || 0).toLocaleString()}`,
      },
      {
        key: "pending",
        label: "Pending (৳)",
        render: (v, row) => (
          <span className={`font-semibold ${row.pending > 0 ? "text-warning" : "text-muted-foreground"}`}>
            ৳ {Number(v || 0).toLocaleString()}
          </span>
        ),
      },
      {
        key: "lastPayout",
        label: "Payout Last Date",
        render: (v) => v || "—",
      },
      {
        key: "deadline",
        label: "Payout Deadline",
        render: (v) => v || "—",
      },
      {
        key: "status",
        label: "Payout Status",
        render: (v) => {
          const tone = PAYOUT_TONE[v] || "muted";
          return <Pill tone={tone}>{v || "Pending"}</Pill>;
        },
      },
    ],
    [],
  );

  return (
    <AppShell
      title="Cashback Ledger"
      subtitle={`${shopSummary.length} shops · ৳ ${totalEarned.toLocaleString()} earned · ৳ ${totalPending.toLocaleString()} pending`}
    >
      <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard
          icon={<Wallet className="size-5" />}
          label="Total Earned"
          value={`৳ ${totalEarned.toLocaleString()}`}
          tone="success"
          hint="Tap for details"
          onClick={() => analytics.open({ title: "Total Earned", description: `৳ ${totalEarned.toLocaleString()} earned across ${shopSummary.length} dealer(s)`, columns: summaryColumns, rows: shopSummary, filename: "cashback-total-earned" })}
        />
        <StatCard
          icon={<CheckCircle2 className="size-5" />}
          label="Total Redeemed"
          value={`৳ ${totalRedeemed.toLocaleString()}`}
          hint="Tap for details"
          onClick={() => analytics.open({ title: "Total Redeemed", description: `৳ ${totalRedeemed.toLocaleString()} redeemed across ${shopSummary.length} dealer(s)`, columns: summaryColumns, rows: shopSummary, filename: "cashback-total-redeemed" })}
        />
        <StatCard
          icon={<Clock className="size-5" />}
          label="Pending Payout"
          value={`৳ ${totalPending.toLocaleString()}`}
          tone="warning"
          hint="Tap for details"
          onClick={() => analytics.open({ title: "Pending Payout", description: `৳ ${totalPending.toLocaleString()} pending across ${shopSummary.filter((s) => s.pending > 0).length} dealer(s)`, columns: summaryColumns, rows: shopSummary.filter((s) => s.pending > 0), filename: "cashback-pending-payout", emptyHint: "Nothing pending." })}
        />
        <StatCard
          icon={<AlertTriangle className="size-5" />}
          label="Overdue"
          value={overdueCount}
          tone="danger"
          hint="Tap for details"
          onClick={() => analytics.open({ title: "Overdue", description: `${overdueCount} dealer(s) overdue on payout`, columns: summaryColumns, rows: overdueShops, filename: "cashback-overdue", emptyHint: "Nothing overdue." })}
        />
      </div>

      <DateRangeFilter
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFromChange={setDateFrom}
        onDateToChange={setDateTo}
        hasFilter={hasFilter}
        onClear={() => {
          setStatusFilter("");
          setShopFilter("");
          setDateFrom("");
          setDateTo("");
        }}
        trailing={`${filteredSummary.length} of ${shopSummary.length} shown`}
      >
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
        >
          <option value="">All statuses</option>
          <option value="Paid">Paid</option>
          <option value="Pending">Pending</option>
          <option value="Overdue">Overdue</option>
        </select>
        <select
          value={shopFilter}
          onChange={(e) => setShopFilter(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
        >
          <option value="">All dealers</option>
          {shopOptions.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </DateRangeFilter>

      <CrudTable
        module="cashback"
        rows={filteredSummary as any}
        fields={fields}
        formFields={cashbackFormFields}
        onCreate={cashbackTxns.add}
        // Rows here are per-dealer rollups across many cashback transactions, not
        // single records — editing/deleting used to be wired straight to the raw
        // collection's index-based functions, which would silently corrupt an
        // unrelated transaction. There's no single record for a rollup row to
        // target, so edit/delete are disabled here.
        onUpdate={() => toast.error("This row is a summary across all cashback transactions for this dealer — it can't be edited directly.")}
        onDelete={() => toast.error("This row is a summary across all cashback transactions for this dealer — it can't be deleted directly.")}
        generateAuto={() => ({ id: nextNumericId(cashbackTxns.data, "id", "CBK-", 5) })}
        newRowDefaults={{ date: localISO() } as any}
        searchKeys={["shop", "status"]}
        emptyHint="No cashback records yet."
      />
      <AnalyticsDetailModal detail={analytics.detail} onClose={analytics.close} />
    </AppShell>
  );
}
