import { ArrowDownLeft, ArrowUpRight, Scale, Wallet } from "lucide-react";
import { usePageTitle } from "@/lib/use-page-title";
import { useMemo, useState } from "react";
import { AppShell, StatCard } from "@/components/app-shell";
import { CrudTable, type FieldDef } from "@/components/crud-table";
import { DateRangeFilter, inDateRange } from "@/components/date-range-filter";
import { useAnalyticsDetail, AnalyticsDetailModal } from "@/components/analytics-detail";
import { useCollection, COLLECTIONS } from "@/lib/store";
import { localISO } from "@/lib/utils";

// Fallbacks used until the master lists (Settings) have loaded from the API.
const ACCOUNT_HEADS = ["Income", "Expense", "Asset", "Liability", "Equity"];

const EXPENSE_ACCOUNTS = [
  "Raw material import cost",
  "Custom duty & vat",
  "Freight & forwarding",
  "Packing cost",
  "Salaries & wages",
  "Bonus (Festival)",
  "Sales Incentive & commission",
  "Recruitment expenses",
  "Wholesaler & retailer incentive",
  "Utility (Electricity, Water, Gas etc)",
  "Telephone & Internet",
  "Mobile allowance",
  "Office stationery",
  "Cleaning & housekeeping",
  "LC charges",
  "Bank & loan interest",
  "Travel & conveyance allowance",
  "Fixed asset purchase & maintenance",
  "Computer & IT related expenses",
  "Miscellaneous expenses (donation, entertainment, gift etc)",
];

const names = (rows: { name: string; active?: boolean }[]) =>
  rows.filter((r) => r.active !== false).map((r) => r.name);

export default function AccountingPage() {
  usePageTitle("Account & Finance — A.M.C. Agency");
  const { data, add, update, remove } = useCollection<any>(COLLECTIONS.ledger.key, COLLECTIONS.ledger.seed);
  const accountHeads = useCollection<any>(COLLECTIONS.accountHeads.key, COLLECTIONS.accountHeads.seed).data;
  const expenseHeads = useCollection<any>(COLLECTIONS.expenseHeads.key, COLLECTIONS.expenseHeads.seed).data;

  // Filters — date range, Account Head (type) and Account — all apply together
  // to both the stat cards above and the table below.
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [headFilter, setHeadFilter] = useState("");
  const [accountFilter, setAccountFilter] = useState("");

  // Settings master lists win once loaded; the constants above are only the
  // fallback for an empty/unloaded list.
  const headList = useMemo(() => {
    const n = names(accountHeads);
    return n.length ? n : ACCOUNT_HEADS;
  }, [accountHeads]);
  const expenseList = useMemo(() => {
    const n = names(expenseHeads);
    return n.length ? n : EXPENSE_ACCOUNTS;
  }, [expenseHeads]);

  const headOptions = useMemo(
    () => Array.from(new Set([...headList, ...data.map((r) => r.type)])).filter(Boolean).sort(),
    [data, headList],
  );
  const accountOptions = useMemo(
    () => Array.from(new Set([...expenseList, ...data.map((r) => r.account)])).filter(Boolean).sort(),
    [data, expenseList],
  );

  const filtered = useMemo(() => {
    return data.filter((r) => {
      if (!inDateRange(r.date, dateFrom, dateTo)) return false;
      if (headFilter && r.type !== headFilter) return false;
      if (accountFilter && r.account !== accountFilter) return false;
      return true;
    });
  }, [data, dateFrom, dateTo, headFilter, accountFilter]);
  const hasFilter = Boolean(dateFrom || dateTo || headFilter || accountFilter);
  // Map each filtered row back to its index in the full ledger for update/delete.
  const indexMap = useMemo(() => filtered.map((row) => data.indexOf(row)), [filtered, data]);

  const debit = filtered.reduce((s, r) => s + (r.debit || 0), 0);
  const credit = filtered.reduce((s, r) => s + (r.credit || 0), 0);

  const analytics = useAnalyticsDetail();
  const ledgerColumns = [
    { key: "date", label: "Date" },
    { key: "type", label: "Account Head" },
    { key: "account", label: "Account" },
    { key: "debit", label: "Debit (৳)", align: "right" as const, render: (r: any) => `৳ ${Number(r.debit || 0).toLocaleString()}` },
    { key: "credit", label: "Credit (৳)", align: "right" as const, render: (r: any) => `৳ ${Number(r.credit || 0).toLocaleString()}` },
  ];

  const fields: FieldDef[] = useMemo(() => {
    return [
      { key: "date", label: "Date", type: "date", required: true },
      { key: "type", label: "Account Head", type: "select", options: headList, required: true },
      {
        key: "account",
        label: "Account",
        type: "select",
        options: expenseList,
        required: true,
      },
      { key: "debit", label: "Debit (৳)", type: "number" },
      { key: "credit", label: "Credit (৳)", type: "number" },
    ];
  }, [headList, expenseList]);

  return (
    <AppShell title="Account & Finance" subtitle={`${filtered.length} ledger entries${hasFilter ? " (filtered)" : ""}`}>
      <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard
          icon={<ArrowDownLeft className="size-5" />}
          label="Total Debit"
          value={`৳ ${debit.toLocaleString()}`}
          hint="Tap for details"
          onClick={() =>
            analytics.open({
              title: "Total Debit",
              description: `৳ ${debit.toLocaleString()} across ${filtered.filter((r) => r.debit).length} entries`,
              columns: ledgerColumns,
              rows: filtered.filter((r) => r.debit),
              filename: "ledger-total-debit",
            })
          }
        />
        <StatCard
          icon={<ArrowUpRight className="size-5" />}
          label="Total Credit"
          value={`৳ ${credit.toLocaleString()}`}
          hint="Tap for details"
          onClick={() =>
            analytics.open({
              title: "Total Credit",
              description: `৳ ${credit.toLocaleString()} across ${filtered.filter((r) => r.credit).length} entries`,
              columns: ledgerColumns,
              rows: filtered.filter((r) => r.credit),
              filename: "ledger-total-credit",
            })
          }
        />
        <StatCard
          icon={<Scale className="size-5" />}
          label="Net"
          value={`৳ ${(credit - debit).toLocaleString()}`}
          tone={credit - debit >= 0 ? "success" : "danger"}
          hint="Tap for details"
          onClick={() =>
            analytics.open({
              title: "Net",
              description: `৳ ${(credit - debit).toLocaleString()} net across ${filtered.length} entries`,
              columns: ledgerColumns,
              rows: filtered,
              filename: "ledger-net",
            })
          }
        />
        <StatCard
          icon={<Wallet className="size-5" />}
          label="Accounts"
          value={new Set(filtered.map((r) => r.account)).size}
          hint="Tap for details"
          onClick={() =>
            analytics.open({
              title: "Accounts",
              description: `${new Set(filtered.map((r) => r.account)).size} distinct account(s) across ${filtered.length} entries`,
              columns: ledgerColumns,
              rows: filtered,
              filename: "ledger-accounts",
            })
          }
        />
      </div>

      {/* Filters — date range, Account Head and Account. All three apply to the
          stat cards above as well as the table below. */}
      <DateRangeFilter
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFromChange={setDateFrom}
        onDateToChange={setDateTo}
        hasFilter={hasFilter}
        onClear={() => {
          setDateFrom("");
          setDateTo("");
          setHeadFilter("");
          setAccountFilter("");
        }}
        trailing={`${filtered.length} of ${data.length} shown`}
      >
        <select
          value={headFilter}
          onChange={(e) => setHeadFilter(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
          aria-label="Account head"
        >
          <option value="">All account heads</option>
          {headOptions.map((h) => (
            <option key={h} value={h}>{h}</option>
          ))}
        </select>
        <select
          value={accountFilter}
          onChange={(e) => setAccountFilter(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
          aria-label="Account"
        >
          <option value="">All accounts</option>
          {accountOptions.map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </select>
      </DateRangeFilter>

      <CrudTable
        module="accounting"
        rows={filtered}
        fields={fields}
        onCreate={add}
        onUpdate={(localIdx, row) => update(indexMap[localIdx], row)}
        onDelete={(localIdx) => remove(indexMap[localIdx])}
        searchKeys={["account", "type"]}
        newRowDefaults={{ date: localISO(), debit: 0, credit: 0 } as any}
      />
      <AnalyticsDetailModal detail={analytics.detail} onClose={analytics.close} />
    </AppShell>
  );
}
