import { Target as TargetIcon, TrendingUp, Gift, Filter, X, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { usePageTitle } from "@/lib/use-page-title";
import { AppShell, StatCard } from "@/components/app-shell";
import { CrudTable, type FieldDef } from "@/components/crud-table";
import { useAnalyticsDetail, AnalyticsDetailModal } from "@/components/analytics-detail";
import { useCollection, COLLECTIONS, rehydrate } from "@/lib/store";
import { useAreas, useTerritoriesByArea } from "@/lib/settings";
import { roleLabel } from "@/lib/auth";
import { nextNumericId } from "@/lib/utils";

export default function TargetsPage() {
  usePageTitle("Targets & Incentives — A.M.C. Agency");
  const { data, add, update, remove } = useCollection(COLLECTIONS.targets.key, COLLECTIONS.targets.seed);
  const salesmen = useCollection(COLLECTIONS.salesmen.key, COLLECTIONS.salesmen.seed);
  const employees = useCollection<any>(COLLECTIONS.employees.key, COLLECTIONS.employees.seed);
  const shops = useCollection<any>(COLLECTIONS.shops.key, COLLECTIONS.shops.seed);
  const areas = useAreas();
  const territoriesByArea = useTerritoriesByArea();
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [nameFilter, setNameFilter] = useState<string>("");
  const nameOptions = useMemo(() => Array.from(new Set(data.map((t) => t.name).filter(Boolean))).sort(), [data]);

  const filteredData = useMemo(() => {
    return data.filter((t) => {
      if (statusFilter && t.status !== statusFilter) return false;
      if (nameFilter && t.name !== nameFilter) return false;
      return true;
    });
  }, [data, statusFilter, nameFilter]);

  const activeCount = data.filter((t) => t.status === "Active").length;
  const inactiveTargets = data.filter((t) => t.status === "Inactive");
  const inactiveCount = inactiveTargets.length;
  const totalTargetValue = data.reduce((s, t) => s + (Number(t.target_value) || 0), 0);
  const activeTargets = data.filter((t) => t.status === "Active");

  // CrudTable's row-update/delete callbacks pass an index into `filteredData`;
  // map back to the real index in `data` before calling update/remove.
  const indexMap = useMemo(() => filteredData.map((row) => data.indexOf(row)), [filteredData, data]);

  // Employee roster (Salesman collection) — Employee ID, target/achieved/commission
  // live here since this page already tracks per-employee targets & incentives.
  const allTerritories = useMemo(
    () => Array.from(new Set(Object.values(territoriesByArea).flat())).sort(),
    [territoriesByArea],
  );
  const territoriesFor = useMemo(
    () => (draft: Record<string, any>) => {
      const scoped = territoriesByArea[draft.area];
      return scoped && scoped.length > 0 ? scoped : allTerritories;
    },
    [territoriesByArea, allTerritories],
  );
  const employeeFields: FieldDef[] = useMemo(
    () => [
      { key: "id", label: "Employee ID", auto: true },
      { key: "name", label: "Name", required: true },
      { key: "area", label: "Area", type: "select", options: areas, hint: "Optional." },
      { key: "territory", label: "Territory", type: "select", options: territoriesFor, hint: "Optional." },
      { key: "target", label: "Target (৳)", type: "number", step: "0.01", render: (v: any) => `৳ ${Number(v || 0).toLocaleString()}` },
      { key: "achieved", label: "Achieved (৳)", type: "number", step: "0.01", render: (v: any) => `৳ ${Number(v || 0).toLocaleString()}` },
      { key: "shops", label: "Dealers Assigned", type: "number" },
      { key: "commission", label: "Commission (৳)", type: "number", step: "0.01", render: (v: any) => `৳ ${Number(v || 0).toLocaleString()}` },
    ],
    [areas, territoriesFor],
  );

  // Target.employee is an Employee FK (any HR designation — DSM/ASM/ASE/FSE,
  // not just the separate, usually-empty Salesman table below), keyed off
  // Employee.id_no — same pattern as the Shops page's person picker.
  const employeeOptions = useMemo(
    () =>
      employees.data
        .filter((e: any) => e.status !== "Pending")
        .map((e: any) => ({ value: e.id_no, label: `${e.name} (${roleLabel(e.designation)})` })),
    [employees.data],
  );
  const employeeName = (idNo: string) => employees.data.find((e: any) => e.id_no === idNo)?.name ?? idNo ?? "";
  const shopOptions = useMemo(
    () => shops.data.map((s: any) => ({ value: s.code, label: `${s.name} (${s.code})` })),
    [shops.data],
  );
  const shopName = (code: string) => shops.data.find((s: any) => s.code === code)?.name ?? "";

  const analytics = useAnalyticsDetail();
  const targetColumns = [
    { key: "name", label: "Target Name" },
    { key: "employee", label: "Employee", render: (r: any) => employeeName(r.employee) || "—" },
    { key: "shop", label: "Dealer", render: (r: any) => shopName(r.shop) || "— (whole territory)" },
    { key: "target_value", label: "Target Value (৳)", align: "right" as const, render: (r: any) => `৳ ${Number(r.target_value || 0).toLocaleString()}` },
    { key: "honorarium_type", label: "Honorarium Type" },
    { key: "start_date", label: "Start Date" },
    { key: "end_date", label: "End Date" },
    { key: "status", label: "Status" },
  ];

  const fields: FieldDef[] = useMemo(
    () => [
      { key: "name", label: "Target Name", required: true },
      {
        key: "employee",
        label: "Assigned Employee",
        type: "select",
        options: employeeOptions,
        required: true,
        hint: "Which employee this target applies to",
        render: (v: any) => employeeName(v) || "—",
      },
      {
        key: "shop",
        label: "Dealer (optional)",
        type: "select",
        options: shopOptions,
        hint: "Leave blank for a territory-wide target on the employee above. Set an dealer to scope this specific target to one shop.",
        render: (v: any) => shopName(v) || "— (whole territory)",
      },
      { key: "description", label: "Description", type: "textarea" },
      { key: "target_value", label: "Target Value (৳)", type: "number", required: true, step: "0.01" },
      {
        key: "honorarium_type",
        label: "Honorarium Type",
        type: "select",
        options: ["Amount", "Gift"],
        required: true,
      },
      {
        key: "honorarium_value",
        label: "Honorarium Value",
        type: "text",
        required: true,
        hint: "Enter amount in ৳ or gift name depending on type",
      },
      { key: "start_date", label: "Start Date", type: "date", required: true },
      { key: "end_date", label: "End Date", type: "date", required: true },
      {
        key: "status",
        label: "Status",
        type: "select",
        options: ["Active", "Inactive"],
        required: true,
      },
      {
        key: "eligibility",
        label: "Eligibility",
        auto: true,
        render: (_v, row) => {
          return (
            <div className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">
                Value: ৳ {Number(row.target_value).toLocaleString()}
              </span>
              <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                row.status === "Active"
                  ? "bg-[color-mix(in_oklab,var(--success)_12%,transparent)] text-[var(--success)]"
                  : "bg-muted text-muted-foreground"
              }`}>
                {row.status === "Active" ? "Eligible when value target met" : "Not eligible (inactive)"}
              </span>
            </div>
          );
        },
      },
      {
        key: "honorarium_display",
        label: "Reward",
        auto: true,
        render: (_v, row) => (
          <div className="flex flex-col gap-1">
            <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
              row.honorarium_type === "Amount"
                ? "bg-[color-mix(in_oklab,var(--success)_12%,transparent)] text-[var(--success)]"
                : "bg-[color-mix(in_oklab,var(--info)_12%,transparent)] text-[var(--info)]"
            }`}>
              {row.honorarium_type === "Amount" ? (
                <><TrendingUp className="mr-1 h-3 w-3" /> Amount</>
              ) : (
                <><Gift className="mr-1 h-3 w-3" /> Gift</>
              )}
            </span>
            <span className="text-xs font-medium">
              {row.honorarium_type === "Amount"
                ? `৳ ${Number(row.honorarium_value).toLocaleString()}`
                : row.honorarium_value}
            </span>
          </div>
        ),
      },
    ],
    [employeeOptions, shopOptions],
  );

  return (
    <AppShell
      title="Targets & Incentives"
      subtitle={`${data.length} targets · ${activeCount} active · ৳ ${totalTargetValue.toLocaleString()} total value`}
    >
      <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard
          icon={<TargetIcon className="size-5" />}
          label="Total Targets"
          value={data.length}
          hint="Tap for details"
          onClick={() => analytics.open({ title: "Total Targets", description: `${data.length} target(s)`, columns: targetColumns, rows: data, filename: "targets-total" })}
        />
        <StatCard
          icon={<TrendingUp className="size-5" />}
          label="Active"
          value={activeCount}
          tone="success"
          hint="Tap for details"
          onClick={() => analytics.open({ title: "Active Targets", description: `${activeCount} active target(s)`, columns: targetColumns, rows: activeTargets, filename: "targets-active", emptyHint: "No active targets." })}
        />
        <StatCard
          icon={<Gift className="size-5" />}
          label="Inactive"
          value={inactiveCount}
          tone="danger"
          hint="Tap for details"
          onClick={() => analytics.open({ title: "Inactive Targets", description: `${inactiveCount} inactive target(s)`, columns: targetColumns, rows: inactiveTargets, filename: "targets-inactive", emptyHint: "No inactive targets." })}
        />
        <StatCard
          icon={<TargetIcon className="size-5" />}
          label="Total Value"
          value={`৳ ${totalTargetValue.toLocaleString()}`}
          hint="Tap for details"
          onClick={() => analytics.open({ title: "Total Value", description: `৳ ${totalTargetValue.toLocaleString()} across ${data.length} target(s)`, columns: targetColumns, rows: data, filename: "targets-total-value" })}
        />
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <Filter className="size-3.5" /> Filter
        </span>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
        >
          <option value="">All statuses</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
        </select>
        <select
          value={nameFilter}
          onChange={(e) => setNameFilter(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
        >
          <option value="">All names</option>
          {nameOptions.map((n) => (
            <option key={n} value={n}>{n}</option>
          ))}
        </select>
        {(statusFilter || nameFilter) && (
          <button
            onClick={() => { setStatusFilter(""); setNameFilter(""); }}
            className="inline-flex items-center gap-1 rounded-md border border-input bg-background px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="size-3.5" /> Clear
          </button>
        )}
        <span className="ml-auto text-xs text-muted-foreground">
          {filteredData.length} of {data.length} shown
        </span>
      </div>
      <CrudTable
        module="targets"
        rows={filteredData}
        fields={fields}
        onCreate={add}
        onUpdate={(localIdx, row) => update(indexMap[localIdx], row)}
        onDelete={(localIdx) => remove(indexMap[localIdx])}
        generateAuto={() => ({})}
        searchKeys={["name", "description", "status", "honorarium_type"]}
        emptyHint="No targets yet. Click New to create one."
      />

      <div className="mt-8">
        <div className="mb-2 flex items-center gap-2">
          <Users className="size-4 text-muted-foreground" />
          <h2 className="text-sm font-semibold">Sales Team / Employees</h2>
          <span className="text-xs text-muted-foreground">{salesmen.data.length} on record</span>
        </div>
        <CrudTable
          module="targets"
          rows={salesmen.data}
          fields={employeeFields}
          onCreate={salesmen.add}
          onUpdate={salesmen.update}
          onDelete={salesmen.remove}
          generateAuto={() => ({ id: nextNumericId(salesmen.data, "id", "SR-", 2) })}
          searchKeys={["id", "name", "area", "territory"]}
          importExport={{
            endpoint: "salesmen",
            onImported: () => void rehydrate(COLLECTIONS.salesmen.key),
          }}
          emptyHint="No employees yet. Click New to add one, or Import a spreadsheet."
        />
      </div>

      <AnalyticsDetailModal detail={analytics.detail} onClose={analytics.close} />
    </AppShell>
  );
}
