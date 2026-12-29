import { TrendingUp, AlertTriangle, Receipt } from "lucide-react";
import { usePageTitle } from "@/lib/use-page-title";
import { useMemo, useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { Plus, FileText, Trash2, Wallet, CheckCircle2, XCircle, PackageCheck } from "lucide-react";
import { AppShell, StatCard, Pill, statusTone } from "@/components/app-shell";
import { DateRangeFilter, inDateRange } from "@/components/date-range-filter";
import { useAnalyticsDetail, AnalyticsDetailModal } from "@/components/analytics-detail";
import { useCollection, COLLECTIONS, appendToCollection, patchFields, readCollection, rehydrate, isHydrated } from "@/lib/store";
import type { Shop, Payment, CashbackTxn, OrderStage } from "@/lib/types";
import { useAuth, roleLabel, isApprover } from "@/lib/auth";
import { apiFetch } from "@/lib/api";
import { stageOf, stageTone, transitionOrder, errorText, STAGE_LABEL } from "@/lib/workflow";
import { ApproveOrderModal, type ApprovableOrder } from "@/components/approve-order-modal";
import { SalesEntryModal, type NewSalePayload } from "@/components/sales-entry-modal";
import { InvoiceView, type InvoiceData } from "@/components/invoice-view";
import { PaymentModal, type PayableInvoice } from "@/components/payment-modal";
import { ConfirmDeliveryModal, type ConfirmableOrder } from "@/components/confirm-delivery-modal";
import { ConfirmModal } from "@/components/glass-modal";
import { Pagination, pageBounds } from "@/components/pagination";
import { invoicePaidInfo, earnedCashbackFor } from "@/lib/finance";
import { nextNumericId } from "@/lib/utils";
import { toast } from "sonner";

type StageTab = OrderStage | "all";

const STAGE_TABS: { key: StageTab; label: string }[] = [
  { key: "Pending", label: "Pending" },
  { key: "Confirmed", label: "Confirmed" },
  { key: "Packed", label: "Packing Completed" },
  { key: "Delivered", label: "Delivered" },
  { key: "Cancelled", label: "Cancelled" },
  { key: "all", label: "All" },
];

export default function SalesPage() {
  usePageTitle("Sales & Invoicing — A.M.C. Agency");
  const { user, can } = useAuth();
  const { data, remove } = useCollection<any>(COLLECTIONS.sales.key, COLLECTIONS.sales.seed);
  const payments = useCollection<Payment>(COLLECTIONS.payments.key, COLLECTIONS.payments.seed).data;
  const cashbackTxns = useCollection<CashbackTxn>(COLLECTIONS.cashbackTxns.key, COLLECTIONS.cashbackTxns.seed).data;
  const employeesAll = useCollection<any>(COLLECTIONS.employees.key, COLLECTIONS.employees.seed).data;
  // "Designation" column: `sr` is a free-text name snapshot, not an Employee
  // FK — look the person up to show their designation (DSM/ASM/ASE/...),
  // with the name underneath. Legacy rows matching no Employee show "—".
  const designationOf = (name: string) => {
    const e = employeesAll.find((x: any) => x.name === name);
    return e ? roleLabel(e.designation) : "—";
  };
  const srDisplay = (name: string) => `${designationOf(name)} · ${name}`;
  const SrCell = ({ name }: { name: string }) => (
    <div className="leading-tight">
      <div className="font-medium">{designationOf(name)}</div>
      <div className="text-[11px] text-muted-foreground">{name}</div>
    </div>
  );
  const approver = isApprover(user?.role) && can("write", "sales");

  const isSR = user?.role === "FSE";
  const [tab, setTab] = useState<StageTab>("Pending");
  // Date-range filter (ISO YYYY-MM-DD strings compare lexicographically).
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  // Salesman only sees their own invoices; then filter by the selected stage tab.
  const scoped = useMemo(
    () => (isSR ? data.filter((r) => r.srEmail === user?.email) : data),
    [data, isSR, user?.email],
  );
  const stageCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const r of scoped) c[stageOf(r)] = (c[stageOf(r)] || 0) + 1;
    return c;
  }, [scoped]);
  const visible = useMemo(() => {
    const byTab = tab === "all" ? scoped : scoped.filter((r) => stageOf(r) === tab);
    if (!dateFrom && !dateTo) return byTab;
    return byTab.filter((r) => inDateRange(r.date, dateFrom, dateTo));
  }, [scoped, tab, dateFrom, dateTo]);
  const indexMap = useMemo(() => visible.map((row) => data.indexOf(row)), [visible, data]);

  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState<InvoiceData | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);
  const [paying, setPaying] = useState<PayableInvoice | null>(null);
  const [confirming, setConfirming] = useState<ConfirmableOrder | null>(null);
  const [approving, setApproving] = useState<ApprovableOrder | null>(null);
  const [cancelling, setCancelling] = useState<any | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  // Paginated slice; `idx` stays the index within `visible` so delete/indexMap keep working.
  const { start, end } = pageBounds(visible.length, page, pageSize);
  const pagedVisible = visible.slice(start, end).map((row, k) => ({ row, idx: start + k }));

  // Paid / due derived from the payment log (falls back to cached fields for legacy rows).
  const dueOf = (r: any) => invoicePaidInfo(r, payments).due;
  const paidOf = (r: any) => invoicePaidInfo(r, payments).paid;
  const statusOf = (r: any) => invoicePaidInfo(r, payments).status;

  const toInvoiceData = (r: any): InvoiceData => ({
    id: r.id,
    date: r.date,
    shop: r.shop,
    sr: r.sr,
    amount: r.amount,
    paid: paidOf(r),
    due: dueOf(r),
    items: r.items,
    payment: r.payment,
    status: statusOf(r),
    bkashTxn: r.bkashTxn,
    offer: r.offer,
    lines: r.lines,
    gross: r.gross,
    discount: r.discount,
    vatPercent: r.vatPercent,
    vat: r.vat,
    // Carries the QR capability token through to the printed invoice. Dropping
    // it here silently produces a QR that scans to a dead link.
    publicToken: r.publicToken,
    stage: stageOf(r),
    extraDiscountType: r.extraDiscountType,
    extraDiscountValue: r.extraDiscountValue,
    signatureInfo: r.signatureInfo,
  });

  const toConfirmable = (r: any): ConfirmableOrder => ({
    id: r.id,
    shop: r.shop,
    amount: r.amount,
    lines: r.lines || [],
    gross: r.gross ?? r.amount,
    discount: r.discount || 0,
    vatPercent: r.vatPercent || 0,
  });

  // Deep-link: /sales?invoice=INV-ID opens that invoice (e.g. from the command palette).
  useEffect(() => {
    const id = searchParams.get("invoice");
    if (!id) return;
    const row = data.find((r) => r.id === id);
    // On a fresh page load the list is still empty: keep the param and try
    // again when the data arrives, instead of dropping the link unopened.
    if (!row && !isHydrated(COLLECTIONS.sales.key)) return;
    if (row) setViewing(toInvoiceData(row));
    searchParams.delete("invoice");
    setSearchParams(searchParams, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, data]);

  // Deep-link: /sales?new=1 opens the New Order modal directly — the
  // Dashboard's "+ New Sale" button navigates here with this set, since
  // landing on the page with the modal still closed meant that shortcut
  // just dropped you on /sales with nothing actually open.
  useEffect(() => {
    if (!searchParams.get("new")) return;
    setCreating(true);
    searchParams.delete("new");
    setSearchParams(searchParams, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);
  // Cancelled invoices never count as sales or dues.
  const liveVisible = visible.filter((r) => stageOf(r) !== "Cancelled");
  const total = liveVisible.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const due = liveVisible.reduce((s, r) => s + dueOf(r), 0);

  // Analytics popup — same columns as the table below, filtered per stat card.
  const analytics = useAnalyticsDetail();
  const invoiceColumns = [
    { key: "id", label: "Invoice #" },
    { key: "date", label: "Date" },
    { key: "shop", label: "Dealer" },
    { key: "sr", label: "Designation", render: (r: any) => srDisplay(r.sr) },
    { key: "gross", label: "Gross (৳)", align: "right" as const, render: (r: any) => `৳ ${Number(r.gross ?? r.amount ?? 0).toLocaleString()}` },
    { key: "discount", label: "Discount (৳)", align: "right" as const, render: (r: any) => `৳ ${Number(r.discount || 0).toLocaleString()}` },
    { key: "amount", label: "Amount (৳)", align: "right" as const, render: (r: any) => `৳ ${Number(r.amount || 0).toLocaleString()}` },
    { key: "paid", label: "Paid (৳)", align: "right" as const, render: (r: any) => `৳ ${paidOf(r).toLocaleString()}` },
    { key: "due", label: "Due (৳)", align: "right" as const, render: (r: any) => `৳ ${dueOf(r).toLocaleString()}` },
    { key: "payment", label: "Payment" },
    { key: "status", label: "Status", render: (r: any) => statusOf(r) },
  ];
  // Robust next-invoice id: one past the highest existing INV number (survives deletions).
  const maxInv = data.reduce((m, r) => {
    const n = Number(String(r.id || "").replace(/\D/g, ""));
    return Number.isFinite(n) && n > m ? n : m;
  }, 24000);
  const next = `INV-${(maxInv + 1).toString().padStart(5, "0")}`;

  const handleCreate = async (payload: NewSalePayload) => {
    // An order enters as Pending, fully unpaid — payment is collected on
    // delivery. amount is the grand total (gross - discount + VAT). Stock is
    // only RESERVED now: the server refuses an order that doesn't fit in
    // on-hand stock minus other pending orders, and deducts it exactly once
    // when an approver confirms. So the order is created FIRST and the
    // side effects below only run once the server accepted it.
    try {
      await apiFetch("/sales/", {
        method: "POST",
        body: {
          id: payload.id,
          date: payload.date,
          shop: payload.shop,
          sr: payload.sr,
          srEmail: payload.srEmail,
          items: payload.items,
          amount: payload.amount,
          gross: payload.gross,
          discount: payload.discount,
          vatPercent: payload.vatPercent,
          vat: payload.vat,
          extraDiscountType: payload.extraDiscountType,
          extraDiscountValue: payload.extraDiscountValue,
          paid: 0,
          due: payload.amount,
          payment: "Credit",
          status: "Due",
          bkashTxn: "",
          offer: payload.offer,
          lines: payload.lines,
        },
      });
    } catch (err) {
      toast.error(errorText(err, "Couldn't place the order"));
      return false;
    }
    void rehydrate(COLLECTIONS.sales.key);

    // Cashback earned when a qualifying offer is used (earned at order time).
    const earned = earnedCashbackFor(payload.gross, Boolean(payload.offer));
    if (earned > 0) {
      const cbBase = Number(nextNumericId(cashbackTxns, "id", "", 0, 70000)) || 70001;
      appendToCollection<CashbackTxn>(COLLECTIONS.cashbackTxns.key, COLLECTIONS.cashbackTxns.seed, [
        { id: `CBK-${String(cbBase).padStart(5, "0")}`, shop: payload.shop, date: payload.date, type: "Earned", amount: earned, offer: payload.offer, invoiceId: payload.id, note: `Earned on ${payload.id}` },
      ]);
    }

    // Auto-post into Accounts ledger: revenue in full, matched by a receivable
    // for the whole net (the order is unpaid until delivery collection).
    // Cancelling the order later posts the reversing pair server-side.
    appendToCollection(COLLECTIONS.ledger.key, COLLECTIONS.ledger.seed as any, [
      { date: payload.date, account: "Sales Revenue", debit: 0, credit: payload.amount, type: "Income", ref: payload.id },
      { date: payload.date, account: "Accounts Receivable", debit: payload.amount, credit: 0, type: "Asset", ref: payload.id },
    ]);

    // Update the dealer balance: grow 30-day sales, and add the full net to
    // dues. patchFields sends only these fields — an ASE/FSE has DERIVED
    // (field-limited) write access to dealers as a side effect of selling.
    {
      const shops = readCollection<Shop>(COLLECTIONS.shops.key, COLLECTIONS.shops.seed);
      const s = shops.find((x) => x.name === payload.shop);
      if (s) {
        patchFields(COLLECTIONS.shops.key, s.code, {
          sales30d: (s.sales30d || 0) + payload.amount,
          due: (s.due || 0) + payload.amount,
        });
      }
    }

    toast.success(`Order ${payload.id} placed — Pending approval (stock reserved)`);
    setCreating(false);
    setTab("Pending");
    return true;
  };

  const doCancel = async () => {
    const r = cancelling;
    if (!r) return;
    try {
      await transitionOrder(r.id, "Cancelled");
      toast.success(`${r.id} cancelled — stock released`);
    } catch (err) {
      toast.error(errorText(err, "Couldn't cancel the order"));
    }
  };

  const toApprovable = (r: any): ApprovableOrder => ({ id: r.id, shop: r.shop, amount: r.amount, lines: r.lines || [] });

  /** Stage-specific action buttons, shared by the mobile cards and the table. */
  const StageActions = ({ r, compact }: { r: any; compact?: boolean }) => {
    const st = stageOf(r);
    const cls = compact
      ? "rounded-md p-1.5 text-muted-foreground hover:bg-accent"
      : "inline-flex items-center gap-1 rounded-md border border-input bg-background px-2.5 py-1.5 text-xs hover:bg-accent";
    return (
      <>
        {approver && st === "Pending" && (
          <button onClick={() => setApproving(toApprovable(r))} className={`${cls} hover:text-[var(--success)]`} title="Approve (confirm) order" aria-label="Approve order">
            <CheckCircle2 className="h-3.5 w-3.5" />{!compact && " Approve"}
          </button>
        )}
        {approver && st === "Packed" && (
          <button onClick={() => setConfirming(toConfirmable(r))} className={`${cls} hover:text-[var(--success)]`} title="Confirm delivery" aria-label="Confirm delivery">
            <PackageCheck className="h-3.5 w-3.5" />{!compact && " Deliver"}
          </button>
        )}
        {approver && (st === "Pending" || st === "Confirmed" || st === "Packed") && (
          <button onClick={() => setCancelling(r)} className={`${cls} hover:text-destructive`} title="Cancel order" aria-label="Cancel order">
            <XCircle className="h-3.5 w-3.5" />{!compact && " Cancel"}
          </button>
        )}
      </>
    );
  };

  return (
    <AppShell
      title="Sales & Invoicing"
      subtitle={`${visible.length} invoice(s) · ৳ ${total.toLocaleString()} total${isSR ? " — your sales" : ""}`}
    >
      <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard
          icon={<FileText className="size-5" />}
          label="Invoices"
          value={visible.length}
          hint="Tap for details"
          onClick={() =>
            analytics.open({
              title: "Invoices",
              description: `${visible.length} invoice(s) in the current view`,
              columns: invoiceColumns,
              rows: visible,
              filename: "sales-invoices",
            })
          }
        />
        <StatCard
          icon={<TrendingUp className="size-5" />}
          label="Total Sales"
          value={`৳ ${total.toLocaleString()}`}
          hint="Tap for details"
          onClick={() =>
            analytics.open({
              title: "Total Sales",
              description: `৳ ${total.toLocaleString()} across ${visible.length} invoice(s)`,
              columns: invoiceColumns,
              rows: visible,
              filename: "sales-total",
            })
          }
        />
        <StatCard
          icon={<AlertTriangle className="size-5" />}
          label="Outstanding"
          value={`৳ ${due.toLocaleString()}`}
          tone="danger"
          hint="Tap for details"
          onClick={() =>
            analytics.open({
              title: "Outstanding",
              description: `৳ ${due.toLocaleString()} still due across ${visible.filter((r) => dueOf(r) > 0).length} invoice(s)`,
              columns: invoiceColumns,
              rows: visible.filter((r) => dueOf(r) > 0),
              filename: "sales-outstanding",
              emptyHint: "No outstanding dues in the current view.",
            })
          }
        />
        <StatCard
          icon={<Receipt className="size-5" />}
          label="Avg Invoice"
          value={`৳ ${visible.length ? Math.round(total / visible.length).toLocaleString() : 0}`}
          hint="Tap for details"
          onClick={() =>
            analytics.open({
              title: "Avg Invoice",
              description: `Average of ৳ ${visible.length ? Math.round(total / visible.length).toLocaleString() : 0} across ${visible.length} invoice(s)`,
              columns: invoiceColumns,
              rows: visible,
              filename: "sales-avg-invoice",
            })
          }
        />
      </div>

      <div className="rounded-2xl border bg-card p-5 shadow-soft">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-sm">
            {STAGE_TABS.map((t) => ({ ...t, badge: t.key === "Pending" ? stageCounts.Pending || 0 : t.key === "Confirmed" ? stageCounts.Confirmed || 0 : 0 })).map((t) => (
              <button
                key={t.key}
                onClick={() => { setTab(t.key); setPage(1); }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition ${
                  tab === t.key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {t.label}
                {t.badge > 0 && (
                  <span className="grid min-w-4 place-items-center rounded-full bg-[var(--warning,oklch(0.75_0.15_75))] px-1 text-[10px] font-bold text-white">
                    {t.badge}
                  </span>
                )}
              </button>
            ))}
          </div>
          {can("write", "sales") && (
            <button
              onClick={() => setCreating(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground shadow-[var(--shadow-elegant)] hover:opacity-90"
            >
              <Plus className="h-4 w-4" /> New Order
            </button>
          )}
        </div>

        {/* Date-range filter — applies to the stat cards above and the table below */}
        <DateRangeFilter
          dateFrom={dateFrom}
          dateTo={dateTo}
          onDateFromChange={(v) => { setDateFrom(v); setPage(1); }}
          onDateToChange={(v) => { setDateTo(v); setPage(1); }}
          hasFilter={Boolean(dateFrom || dateTo)}
          onClear={() => { setDateFrom(""); setDateTo(""); setPage(1); }}
        />

        {/* Mobile card list — replaces the wide table on phones */}
        <div className="space-y-3 md:hidden">
          {visible.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              No invoices yet. Tap <span className="font-medium">New Sale</span> to create one.
            </div>
          ) : (
            pagedVisible.map(({ row: r, idx: i }) => (
              <div key={r.id + i} className="rounded-xl border bg-card p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-mono text-xs text-muted-foreground">{r.id}</div>
                    <div className="mt-0.5 truncate text-sm font-semibold">{r.shop}</div>
                    <div className="truncate text-xs text-muted-foreground">{r.date} · {srDisplay(r.sr)}</div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <Pill tone={stageTone(stageOf(r))}>{STAGE_LABEL[stageOf(r)]}</Pill>
                    <Pill tone={statusTone(statusOf(r))}>{statusOf(r)}</Pill>
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  <div>
                    <div className="text-[10px] uppercase text-muted-foreground">Gross</div>
                    <div className="text-sm">৳ {Number(r.gross ?? r.amount ?? 0).toLocaleString()}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-muted-foreground">Discount</div>
                    <div className="text-sm">৳ {Number(r.discount || 0).toLocaleString()}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-muted-foreground">Amount</div>
                    <div className="text-sm font-medium">৳ {Number(r.amount).toLocaleString()}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-muted-foreground">Paid</div>
                    <div className="text-sm text-[var(--success)]">৳ {paidOf(r).toLocaleString()}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-muted-foreground">Due</div>
                    <div className={`text-sm ${dueOf(r) > 0 ? "text-destructive" : "text-muted-foreground"}`}>৳ {dueOf(r).toLocaleString()}</div>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/60 pt-3">
                  <div className="min-w-0 truncate text-xs text-muted-foreground">
                    {r.payment}
                    {r.payment === "bKash" && r.bkashTxn ? ` · ${r.bkashTxn}` : ""}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      onClick={() => setViewing(toInvoiceData(r))}
                      className="inline-flex items-center gap-1 rounded-md border border-input bg-background px-2.5 py-1.5 text-xs hover:bg-accent"
                      aria-label="View invoice"
                    >
                      <FileText className="h-3.5 w-3.5" /> View
                    </button>
                    {/* Approve / Deliver / Cancel — Super Admin, Admin, Manager only. */}
                    <StageActions r={r} />
                    {can("write", "payments") && stageOf(r) === "Delivered" && dueOf(r) > 0 && (
                      <button
                        onClick={() => setPaying({ id: r.id, shop: r.shop, amount: r.amount })}
                        className="inline-flex items-center gap-1 rounded-md border border-input bg-background px-2.5 py-1.5 text-xs hover:bg-accent hover:text-[var(--success)]"
                        aria-label="Record payment"
                      >
                        <Wallet className="h-3.5 w-3.5" /> Pay
                      </button>
                    )}
                    {can("delete", "sales") && (
                      <button
                        onClick={() => setDeleting(i)}
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        aria-label="Delete"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr className="border-b border-border">
                <th className="py-2 pr-3">Invoice #</th>
                <th className="py-2 pr-3">Date</th>
                <th className="py-2 pr-3">Dealer</th>
                <th className="py-2 pr-3">Designation</th>
                <th className="py-2 pr-3 text-right">Items</th>
                <th className="py-2 pr-3 text-right">Gross</th>
                <th className="py-2 pr-3 text-right">Discount</th>
                <th className="py-2 pr-3 text-right">Amount</th>
                <th className="py-2 pr-3 text-right">Paid</th>
                <th className="py-2 pr-3 text-right">Due</th>
                <th className="py-2 pr-3">Payment</th>
                <th className="py-2 pr-3">Stage</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {visible.length === 0 ? (
                <tr>
                  <td colSpan={14} className="py-10 text-center text-sm text-muted-foreground">
                    {tab === "Pending"
                      ? "No pending orders. Click New Order to place one."
                      : tab === "all"
                      ? "No orders yet. Click New Order to create one."
                      : `No ${tab.toLowerCase()} orders.`}
                  </td>
                </tr>
              ) : (
                pagedVisible.map(({ row: r, idx: i }) => (
                  <tr key={r.id + i} className="border-b border-border/60 hover:bg-muted/40">
                    <td className="py-3 pr-3 font-mono text-xs">{r.id}</td>
                    <td className="py-3 pr-3">{r.date}</td>
                    <td className="py-3 pr-3">{r.shop}</td>
                    <td className="py-3 pr-3"><SrCell name={r.sr} /></td>
                    <td className="py-3 pr-3 text-right">{r.items}</td>
                    <td className="py-3 pr-3 text-right text-muted-foreground">৳ {Number(r.gross ?? r.amount ?? 0).toLocaleString()}</td>
                    <td className="py-3 pr-3 text-right text-muted-foreground">৳ {Number(r.discount || 0).toLocaleString()}</td>
                    <td className="py-3 pr-3 text-right font-medium">৳ {Number(r.amount).toLocaleString()}</td>
                    <td className="py-3 pr-3 text-right text-[var(--success)]">৳ {paidOf(r).toLocaleString()}</td>
                    <td className={`py-3 pr-3 text-right ${dueOf(r) > 0 ? "text-destructive" : "text-muted-foreground"}`}>৳ {dueOf(r).toLocaleString()}</td>
                    <td className="py-3 pr-3">
                      {r.payment}
                      {r.payment === "bKash" && r.bkashTxn && (
                        <span className="ml-1 font-mono text-[10px] text-muted-foreground">· {r.bkashTxn}</span>
                      )}
                    </td>
                    <td className="py-3 pr-3">
                      <Pill tone={stageTone(stageOf(r))}>{STAGE_LABEL[stageOf(r)]}</Pill>
                    </td>
                    <td className="py-3 pr-3">
                      <Pill tone={statusTone(statusOf(r))}>{statusOf(r)}</Pill>
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => setViewing(toInvoiceData(r))}
                          className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                          title="View invoice"
                          aria-label="View invoice"
                        >
                          <FileText className="h-3.5 w-3.5" />
                        </button>
                        <StageActions r={r} compact />
                        {can("write", "payments") && stageOf(r) === "Delivered" && dueOf(r) > 0 && (
                          <button
                            onClick={() => setPaying({ id: r.id, shop: r.shop, amount: r.amount })}
                            className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-[var(--success)]"
                            title="Record payment"
                            aria-label="Record payment"
                          >
                            <Wallet className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {can("delete", "sales") && (
                          <button
                            onClick={() => setDeleting(i)}
                            className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                            aria-label="Delete"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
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

        <Pagination total={visible.length} page={page} pageSize={pageSize} onPage={setPage} onPageSize={setPageSize} />
      </div>

      <SalesEntryModal
        open={creating}
        onClose={() => setCreating(false)}
        onSubmit={handleCreate}
        nextInvoiceId={next}
      />
      <InvoiceView open={viewing !== null} onClose={() => setViewing(null)} invoice={viewing} />
      <PaymentModal open={paying !== null} onClose={() => setPaying(null)} invoice={paying} />
      <ConfirmDeliveryModal
        open={confirming !== null}
        onClose={() => setConfirming(null)}
        order={confirming}
        onConfirmed={() => setTab("Delivered")}
      />
      <ApproveOrderModal order={approving} onClose={() => setApproving(null)} onDone={() => setTab("Confirmed")} />
      <ConfirmModal
        open={cancelling !== null}
        onClose={() => setCancelling(null)}
        onConfirm={doCancel}
        title={`Cancel ${cancelling?.id ?? ""}?`}
        description="The order is cancelled: reserved stock is released (or deducted stock put back), the dealer's due and the ledger are reversed, and cashback earned on it is removed. Delivered orders can't be cancelled."
        confirmLabel="Cancel order"
      />
      <ConfirmModal
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting !== null) {
            remove(indexMap[deleting]);
            toast.success("Invoice removed");
          }
        }}
        title="Delete this invoice?"
        description="The invoice will be removed from this device. Linked ledger entries remain in Account & Finance."
      />
      <AnalyticsDetailModal detail={analytics.detail} onClose={analytics.close} />
    </AppShell>
  );
}
