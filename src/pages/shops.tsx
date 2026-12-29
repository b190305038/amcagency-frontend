import { Store, Crown, AlertTriangle } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { usePageTitle } from "@/lib/use-page-title";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { AppShell, StatCard } from "@/components/app-shell";
import { CrudTable, type FieldDef } from "@/components/crud-table";
import { inDateRange } from "@/components/date-range-filter";
import { PageFilterBox, FilterDimension } from "@/components/page-filter-box";
import { ImportExportBar } from "@/components/import-export-bar";
import { useAnalyticsDetail, AnalyticsDetailModal } from "@/components/analytics-detail";
import { ShopDetails } from "@/components/shop-details";
import { useCollection, COLLECTIONS, rehydrate } from "@/lib/store";
import { apiFetch } from "@/lib/api";
import { useAuth, roleLabel } from "@/lib/auth";
import { cashbackBalance, shopOutstanding } from "@/lib/finance";
import type { CashbackTxn, SalesOrder, Payment, Dealer } from "@/lib/types";
import { distinct, nextNumericId } from "@/lib/utils";
import { useAreas, useShopCategories, useTerritoriesByArea } from "@/lib/settings";

export default function ShopsPage() {
  usePageTitle("Dealers — A.M.C. Agency");
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedCode = searchParams.get("shop") || undefined;
  const { data, remove } = useCollection<Dealer>(COLLECTIONS.shops.key, COLLECTIONS.shops.seed);
  const employeesAll = useCollection<any>(COLLECTIONS.employees.key, COLLECTIONS.employees.seed).data;
  const cashbackTxns = useCollection<CashbackTxn>(COLLECTIONS.cashbackTxns.key, COLLECTIONS.cashbackTxns.seed).data;
  const sales = useCollection<SalesOrder>(COLLECTIONS.sales.key, COLLECTIONS.sales.seed).data;
  const payments = useCollection<Payment>(COLLECTIONS.payments.key, COLLECTIONS.payments.seed).data;

  const isSR = user?.role === "FSE";

  // Dropdown options come from Settings, unioned with values already on record
  // so an existing dealer never loses its category/area when an entry is retired.
  const settingsCategories = useShopCategories();
  const settingsAreas = useAreas();
  const territoriesByArea = useTerritoriesByArea();

  const categories = useMemo(
    () => Array.from(new Set([...settingsCategories, ...distinct(data, "category")])).sort(),
    [settingsCategories, data],
  );
  const areas = useMemo(
    () => Array.from(new Set([...settingsAreas, ...distinct(data, "area")])).sort(),
    [settingsAreas, data],
  );
  const allTerritories = useMemo(
    () =>
      Array.from(
        new Set([...Object.values(territoriesByArea).flat(), ...distinct(data, "territory")]),
      ).sort(),
    [territoriesByArea, data],
  );

  /** Territories for the area currently chosen in the form; all of them if the
   *  area is unset or has none configured, so the field is never a dead end. */
  const territoriesFor = useMemo(
    () => (draft: Record<string, any>) => {
      const scoped = territoriesByArea[draft.area];
      return scoped && scoped.length > 0 ? scoped : allTerritories;
    },
    [territoriesByArea, allTerritories],
  );

  // Assigning a dealer to "a person" means any HR employee — DSM, ASM,
  // ASE, FSE, whoever — picking one sets both srEmail (what hierarchy-based
  // visibility/sales scoping elsewhere in the app keys off of) and ase
  // (the Employee FK used by the Region->Area->Territory->ASE->Dealer report).
  const srOptions = useMemo(
    () =>
      employeesAll
        .filter((e: any) => e.status !== "Pending")
        .map((e: any) => ({ value: e.name, label: `${e.name} (${roleLabel(e.designation)})`, email: e.email, idNo: e.id_no })),
    [employeesAll],
  );
  const emailByName = useMemo(() => {
    const map: Record<string, string> = {};
    for (const o of srOptions) if (!map[o.value]) map[o.value] = o.email;
    return map;
  }, [srOptions]);
  const idNoByName = useMemo(() => {
    const map: Record<string, string> = {};
    for (const o of srOptions) if (!map[o.value]) map[o.value] = o.idNo;
    return map;
  }, [srOptions]);
  const nameByIdNo = useMemo(() => {
    const map: Record<string, string> = {};
    for (const o of srOptions) map[o.idNo] = o.value;
    return map;
  }, [srOptions]);

  const openShop = (code: string) => setSearchParams({ shop: code });

  // srName is a form-only convenience field (the employee's display name) —
  // derived here so existing rows pre-fill it even though only ase/srEmail
  // actually get written back to the server.
  const designationByIdNo = useMemo(() => {
    const map: Record<string, string> = {};
    for (const e of employeesAll as any[]) if (e?.id_no) map[e.id_no] = roleLabel(e.designation);
    return map;
  }, [employeesAll]);
  const mergedRows = useMemo(
    () =>
      data.map((d) => ({
        ...d,
        srName: d.ase_name || nameByIdNo[d.ase || ""] || "",
        aseDesignation: designationByIdNo[d.ase || ""] || "",
      })),
    [data, nameByIdNo, designationByIdNo],
  );

  const baseFields: FieldDef[] = useMemo(
    () => [
      {
        key: "code",
        label: "Dealer Code",
        required: true,
        hint: "Auto-suggested — overwrite it if you want your own code. Fixed once created.",
        // Changing the code of an EXISTING dealer isn't supported (it's the
        // row's identity) — shown in the table always, but only present in
        // the form while creating, never while editing.
        showInForm: (_d, isEditing) => !isEditing,
      },
      {
        key: "name",
        label: "Dealer Name",
        required: true,
        render: (v, row) => (
          <button onClick={() => openShop(row.code)} className="font-medium text-primary hover:underline">
            {v}
          </button>
        ),
      },
      { key: "category", label: "Category", type: "select", options: categories, required: true },
      { key: "area", label: "Area", type: "select", options: areas, required: true },
      {
        key: "territory",
        label: "Territory",
        type: "select",
        options: territoriesFor,
        required: true,
        hint: "Filtered by the selected area",
      },
      {
        key: "ase",
        label: "ASE Code",
        auto: true, // the assigned employee's ID — set by picking the person below
        render: (v) => (v ? <span className="font-mono text-xs">{v}</span> : "—"),
      },
      {
        key: "srName",
        label: "ASE Name (Assigned)",
        type: "select",
        options: srOptions,
        hint: "Any employee from HR — DSM, ASM, ASE, FSE, etc. Their code is filled in automatically.",
        render: (v, row) => (v ? `${v}${row.aseDesignation ? ` (${row.aseDesignation})` : ""}` : "—"),
      },
      { key: "owner", label: "Owner", required: true },
      {
        key: "createdAt",
        label: "Onboarded",
        auto: true, // set once by the server when the dealer is created
        render: (v) => String(v || "").slice(0, 10) || "—",
      },
      { key: "contact_number", label: "Contact Number", type: "text", placeholder: "01XXXXXXXXX", hint: "Owner's contact number." },
      { key: "address", label: "Address" },
      { key: "credit", label: "Credit Limit", type: "number" },
      {
        key: "due",
        label: "Due Amount",
        auto: true, // derived from unpaid invoices — single source of truth
        render: (_v, row) => `৳ ${shopOutstanding(row.name, sales, payments).toLocaleString()}`,
      },
      {
        key: "cashback",
        label: "Cashback",
        auto: true, // derived balance — shown in table, not an editable field
        render: (_v, row) => `৳ ${cashbackBalance(cashbackTxns, row.name).balance.toLocaleString()}`,
      },
    ],
    [categories, areas, territoriesFor, srOptions, cashbackTxns, sales, payments],
  );

  /** Keep srEmail in step with whichever person is picked. */
  const deriveDraft = (draft: Record<string, any>, key: string) => {
    if (key !== "srName") return {};
    return { srEmail: emailByName[draft.srName] || "" };
  };

  // Salesman-only form: name, category, area, territory, owner. No person
  // assignment — code auto-generated, SR auto-assigned to self.
  const srFormFields: FieldDef[] = useMemo(
    () => [
      { key: "name", label: "Dealer Name", required: true },
      { key: "category", label: "Category", type: "select", options: categories, required: true },
      { key: "area", label: "Area", type: "select", options: areas, required: true },
      {
        key: "territory",
        label: "Territory",
        type: "select",
        options: territoriesFor,
        required: true,
        hint: "Filtered by the selected area",
      },
      { key: "owner", label: "Owner Name", required: true },
      { key: "contact_number", label: "Contact Number", type: "text", placeholder: "01XXXXXXXXX" },
    ],
    [categories, areas, territoriesFor],
  );

  // Salesman only sees dealers assigned to their account.
  const scopedShops = useMemo(
    () => (isSR ? mergedRows.filter((s) => s.srEmail === user?.email) : mergedRows),
    [mergedRows, isSR, user?.email],
  );

  // Full-page comprehensive filtering — scopes all analytics and table data:
  const [filterCategory, setFilterCategory] = useState("");
  const [filterArea, setFilterArea] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [maxDue, setMaxDue] = useState(""); // Filter by due ≤ amount
  const [filterAse, setFilterAse] = useState(""); // assigned ASE code

  const visible = useMemo(
    () =>
      scopedShops.filter((s) => {
        if (filterCategory && s.category !== filterCategory) return false;
        if (filterArea && s.area !== filterArea) return false;
        if (filterAse && (s.ase || "") !== filterAse) return false;
        if (!inDateRange(s.createdAt, dateFrom, dateTo)) return false;
        const outstanding = shopOutstanding(s.name, sales, payments);
        if (maxDue && outstanding > Number(maxDue)) return false;
        return true;
      }),
    [scopedShops, filterCategory, filterArea, filterAse, dateFrom, dateTo, maxDue, sales, payments],
  );

  const hasFilter = Boolean(filterCategory || filterArea || filterAse || dateFrom || dateTo || maxDue);
  // "EMP-007 — Karim" options for the ASE filter, only people actually assigned.
  const aseFilterOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const s of scopedShops) if (s.ase) seen.set(s.ase, `${s.ase} — ${s.srName || ""}`);
    return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1])).map(([value, label]) => ({ value, label }));
  }, [scopedShops]);

  // Index map so CrudTable update/delete still target the right global index.
  const indexMap = useMemo(
    () => visible.map((row) => data.findIndex((s) => s.code === row.code)),
    [visible, data],
  );

  const totalDue = visible.reduce((s, r) => s + shopOutstanding(r.name, sales, payments), 0);
  const premiumShops = visible.filter((s) => /Premium|Distributor/.test(s.category || ""));
  const dueShops = visible.filter((r) => shopOutstanding(r.name, sales, payments) > 0);

  const analytics = useAnalyticsDetail();
  const shopColumns = [
    { key: "code", label: "Code" },
    { key: "name", label: "Dealer Name" },
    { key: "category", label: "Category" },
    { key: "area", label: "Area" },
    { key: "territory", label: "Territory" },
    { key: "ase", label: "ASE Code", render: (r: any) => r.ase || "—" },
    { key: "srName", label: "ASE Name", render: (r: any) => r.srName || "—" },
    { key: "createdAt", label: "Onboarded", render: (r: any) => String(r.createdAt || "").slice(0, 10) || "—" },
    { key: "due", label: "Due (৳)", align: "right" as const, render: (r: any) => `৳ ${shopOutstanding(r.name, sales, payments).toLocaleString()}` },
  ];

  const handleCreate = async (draft: Record<string, any>) => {
    try {
      const code = (draft.code || "").trim() || nextNumericId(data, "code", "SH-", 4, 5000);
      const payload: Record<string, any> = {
        code,
        name: draft.name,
        category: draft.category,
        area: draft.area,
        territory: draft.territory,
        owner: draft.owner,
        contact_number: draft.contact_number || "",
        address: draft.address || "",
        ase: idNoByName[draft.srName] || null,
        srEmail: draft.srEmail || emailByName[draft.srName] || "",
        credit: Number(draft.credit) || 0,
      };
      if (isSR) {
        payload.srEmail = user!.email;
        payload.ase = user!.id_number || null;
        payload.credit = 0;
        payload.due = 0;
      }
      await apiFetch("/shops/", { method: "POST", body: payload });
      toast.success("Dealer created");
    } catch (err: any) {
      toast.error(err?.message || "Could not create dealer");
    } finally {
      await rehydrate(COLLECTIONS.shops.key);
    }
  };

  const handleUpdate = async (localIdx: number, draft: Record<string, any>) => {
    const original = visible[localIdx];
    if (!original) return;
    try {
      const payload: Record<string, any> = {
        name: draft.name,
        category: draft.category,
        area: draft.area,
        territory: draft.territory,
        owner: draft.owner,
        contact_number: draft.contact_number || "",
        address: draft.address || "",
        ase: idNoByName[draft.srName] || null,
        srEmail: draft.srEmail || emailByName[draft.srName] || "",
        credit: Number(draft.credit) || 0,
      };
      await apiFetch(`/shops/${encodeURIComponent(original.code)}/`, { method: "PATCH", body: payload });
      toast.success("Dealer updated");
    } catch (err: any) {
      toast.error(err?.message || "Could not update dealer");
    } finally {
      await rehydrate(COLLECTIONS.shops.key);
    }
  };

  const handleDelete = (localIdx: number) => remove(indexMap[localIdx]);

  // Dedicated full-page dealer details view (driven by the ?shop=CODE search param).
  if (selectedCode) {
    return <ShopDetails code={selectedCode} onBack={() => setSearchParams({})} />;
  }

  return (
    <AppShell
      title="Dealers"
      subtitle={
        isSR
          ? `${visible.length} dealers assigned to you`
          : `${visible.length} dealers · ৳ ${totalDue.toLocaleString()} total due`
      }
    >
      <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-3">
        <StatCard
          icon={<Store className="size-5" />}
          label="Total Dealers"
          value={visible.length}
          hint="Tap for details"
          onClick={() => analytics.open({ title: "Total Dealers", description: `${visible.length} dealer(s)`, columns: shopColumns, rows: visible, filename: "dealers-total" })}
        />
        <StatCard
          icon={<Crown className="size-5" />}
          label="Premium / Distributor"
          value={premiumShops.length}
          hint="Tap for details"
          onClick={() => analytics.open({ title: "Premium / Distributor", description: `${premiumShops.length} dealer(s)`, columns: shopColumns, rows: premiumShops, filename: "dealers-premium", emptyHint: "No Premium/Distributor dealers in view." })}
        />
        <StatCard
          icon={<AlertTriangle className="size-5" />}
          label="Total Due"
          value={`৳ ${totalDue.toLocaleString()}`}
          tone="danger"
          hint="Tap for details"
          onClick={() => analytics.open({ title: "Total Due", description: `৳ ${totalDue.toLocaleString()} across ${dueShops.length} dealer(s)`, columns: shopColumns, rows: dueShops, filename: "dealers-due", emptyHint: "No outstanding dues." })}
        />
      </div>
      {/* Full-page comprehensive filter box — scopes KPI cards and table */}
      <PageFilterBox
        title="Filter Page Data"
        hasFilter={hasFilter}
        onClear={() => {
          setFilterCategory("");
          setFilterArea("");
          setFilterAse("");
          setDateFrom("");
          setDateTo("");
          setMaxDue("");
        }}
        resultSummary={`${visible.length} of ${scopedShops.length} dealers shown · ৳ ${totalDue.toLocaleString()} total due`}
      >
        <FilterDimension
          label="Category"
          value={filterCategory}
          onChange={setFilterCategory}
          options={categories}
          placeholder="All categories"
        />
        <FilterDimension
          label="Area"
          value={filterArea}
          onChange={setFilterArea}
          options={areas}
          placeholder="All areas"
        />
        <FilterDimension
          label="Assigned ASE (Code — Name)"
          value={filterAse}
          onChange={setFilterAse}
          options={aseFilterOptions}
          placeholder="All ASEs"
        />
        <FilterDimension
          label="Onboarded From"
          value={dateFrom}
          onChange={setDateFrom}
          type="date"
        />
        <FilterDimension
          label="Onboarded To"
          value={dateTo}
          onChange={setDateTo}
          type="date"
        />
        <FilterDimension
          label="Max Due (৳)"
          value={maxDue}
          onChange={setMaxDue}
          type="text"
          placeholder="No limit"
        />
      </PageFilterBox>
      <ImportExportBar module="shops" label="Dealers" />
      <CrudTable
        module="shops"
        rows={visible}
        fields={baseFields}
        formFields={isSR ? srFormFields : baseFields}
        onCreate={handleCreate}
        onUpdate={handleUpdate}
        onDelete={handleDelete}
        deriveDraft={deriveDraft}
        generateAuto={() => ({ code: nextNumericId(data, "code", "SH-", 4, 5000) })}
        searchKeys={["code", "name", "category", "area", "territory", "owner", "ase", "srName"]}
        importExport={{
          endpoint: "shops",
          // A bulk import writes rows the client never saw, so pull the whole
          // collection fresh rather than trying to merge the response in.
          onImported: () => void rehydrate(COLLECTIONS.shops.key),
        }}
      />
      <AnalyticsDetailModal detail={analytics.detail} onClose={analytics.close} />
    </AppShell>
  );
}
