import { useMemo, useState } from "react";
import {
  Building2,
  Image as ImageIcon,
  Layers,
  Map,
  Package,
  PenLine,
  Ruler,
  Save,
  Store,
  Tags,
  X,
} from "lucide-react";
import { usePageTitle } from "@/lib/use-page-title";
import { AppShell } from "@/components/app-shell";
import { CrudTable, type FieldDef } from "@/components/crud-table";
import { useCollection, COLLECTIONS } from "@/lib/store";
import { useCompanyEditor, useRegions } from "@/lib/settings";
import { useAuth } from "@/lib/auth";
import { fileToDataURL } from "@/lib/image";
import type { Area, CompanySettings, DigitalSignature, MasterListEntry, Territory } from "@/lib/types";
import { toast } from "sonner";

type TabKey =
  | "company"
  | "brands"
  | "units"
  | "productCategories"
  | "productSegments"
  | "shopCategories"
  | "regions"
  | "areas"
  | "territories"
  | "signatures";

const TABS: Array<{ key: TabKey; label: string; icon: typeof Tags; group: string }> = [
  { key: "company", label: "Company", icon: Building2, group: "General" },
  { key: "brands", label: "Brands", icon: Tags, group: "Products" },
  { key: "units", label: "Units", icon: Ruler, group: "Products" },
  { key: "productSegments", label: "Product Segments", icon: Layers, group: "Products" },
  { key: "productCategories", label: "Product Categories", icon: Package, group: "Products" },
  { key: "shopCategories", label: "Dealer Categories", icon: Store, group: "Dealers" },
  { key: "regions", label: "Regions", icon: Map, group: "Dealers" },
  { key: "areas", label: "Areas", icon: Map, group: "Dealers" },
  { key: "territories", label: "Territories", icon: Layers, group: "Dealers" },
  { key: "signatures", label: "Digital Signatures", icon: PenLine, group: "Invoices" },
];

// Module-level so MasterListTab's memoised field list stays stable.
const REGION_EXTRA_FIELDS: FieldDef[] = [
  { key: "code", label: "Region Code", placeholder: "e.g. R-01", hint: "Used by the Dealer Excel import/export (Region Code column)." },
];

/** The API stores `active` as a boolean; the select edits it as a string. */
function toRow<T extends { active?: boolean }>(row: T) {
  return { ...row, active: String(row.active !== false) };
}
function fromRow(row: Record<string, any>) {
  return { ...row, active: row.active === "true" || row.active === true };
}

/** CRUD for one of the simple name-only lists. */
function MasterListTab({
  collectionKey,
  singular,
  extraFields = [],
  searchKeys = ["name"],
}: {
  collectionKey: string;
  singular: string;
  extraFields?: FieldDef[];
  searchKeys?: string[];
}) {
  const { data, add, update, remove } = useCollection<MasterListEntry>(collectionKey, []);
  const rows = useMemo(() => data.map(toRow), [data]);
  const fields: FieldDef[] = useMemo(
    () => [
      { key: "name", label: "Name", required: true, placeholder: `e.g. new ${singular.toLowerCase()}` },
      ...extraFields,
      {
        key: "active",
        label: "Active",
        type: "select",
        options: ["true", "false"],
        render: (v) =>
          v === "true" || v === true ? (
            <span className="text-[var(--success)]">Active</span>
          ) : (
            <span className="text-muted-foreground">Inactive</span>
          ),
      },
    ],
    [singular, extraFields],
  );

  return (
    <CrudTable
      module="settings"
      rows={rows}
      fields={fields}
      onCreate={(row) => add(fromRow(row) as MasterListEntry)}
      onUpdate={(idx, row) => update(idx, fromRow(row) as MasterListEntry)}
      onDelete={remove}
      searchKeys={searchKeys}
      newRowDefaults={{ active: "true" } as any}
      emptyHint={`No ${singular.toLowerCase()} entries yet. Click New to add one.`}
    />
  );
}

/** Digital signatures printed on invoices. Super Admin only may create,
 *  edit or delete (module "signatures" — see accounts/permissions.py);
 *  everyone else sees the list read-only. */
function SignaturesTab() {
  const { realUser } = useAuth();
  const { data, add, update, remove } = useCollection<DigitalSignature>(COLLECTIONS.signatures.key, []);
  const rows = useMemo(
    () => data.map((r) => ({ ...r, active: String(r.active !== false), is_default: String(Boolean(r.is_default)) })),
    [data],
  );
  const toApi = (row: Record<string, any>) =>
    ({
      ...row,
      active: row.active === "true" || row.active === true,
      is_default: row.is_default === "true" || row.is_default === true,
    }) as DigitalSignature;
  const fields: FieldDef[] = [
    {
      key: "image",
      label: "Signature (PNG/JPG)",
      type: "image",
      required: true,
      render: (v) =>
        v ? <img src={String(v)} alt="signature" className="h-10 max-w-[140px] rounded border bg-white object-contain p-0.5" /> : "—",
    },
    { key: "name", label: "Signer Name", required: true, placeholder: "e.g. Md. Abdur Rahman" },
    { key: "designation", label: "Designation", placeholder: "e.g. Managing Director" },
    {
      key: "is_default",
      label: "Default",
      type: "select",
      options: ["false", "true"],
      hint: "The default signature is pre-selected when an invoice is approved. Only one can be default.",
      render: (v) => (v === "true" ? <span className="font-medium text-[var(--success)]">Default</span> : "—"),
    },
    {
      key: "active",
      label: "Active",
      type: "select",
      options: ["true", "false"],
      render: (v) => (v === "true" ? <span className="text-[var(--success)]">Active</span> : <span className="text-muted-foreground">Inactive</span>),
    },
  ];
  return (
    <div className="space-y-3">
      {realUser?.role !== "Manager" && (
        <div className="rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          Only a Super Admin can add, change or delete signatures.
        </div>
      )}
      <CrudTable
        module="signatures"
        rows={rows}
        fields={fields}
        onCreate={(row) => add(toApi(row))}
        onUpdate={(idx, row) => update(idx, toApi(row))}
        onDelete={remove}
        searchKeys={["name", "designation"]}
        newRowDefaults={{ active: "true", is_default: "false" } as any}
        emptyHint="No signatures yet. Click New to upload one (PNG with a transparent background looks best)."
      />
    </div>
  );
}

/** Territories, each belonging to an area. */
function TerritoriesTab() {
  const { data, add, update, remove } = useCollection<Territory>(
    COLLECTIONS.territories.key,
    COLLECTIONS.territories.seed,
  );
  const areas = useCollection<Area>(COLLECTIONS.areas.key, COLLECTIONS.areas.seed).data;
  const areaNames = useMemo(
    () => areas.filter((a) => a.active !== false).map((a) => a.name).sort(),
    [areas],
  );
  const rows = useMemo(() => data.map(toRow), [data]);

  const fields: FieldDef[] = useMemo(
    () => [
      { key: "name", label: "Territory", required: true, placeholder: "e.g. Uttara" },
      { key: "code", label: "Territory Code", placeholder: "e.g. T-001" },
      { key: "area", label: "Area", type: "select", options: areaNames, required: true },
      {
        key: "active",
        label: "Active",
        type: "select",
        options: ["true", "false"],
        render: (v) =>
          v === "true" || v === true ? (
            <span className="text-[var(--success)]">Active</span>
          ) : (
            <span className="text-muted-foreground">Inactive</span>
          ),
      },
    ],
    [areaNames],
  );

  return (
    <>
      {areaNames.length === 0 && (
        <div className="mb-3 rounded-lg border border-[var(--warning)]/40 bg-[var(--warning)]/10 px-4 py-3 text-sm">
          Add an Area first — every territory belongs to one.
        </div>
      )}
      <CrudTable
        module="settings"
        rows={rows}
        fields={fields}
        onCreate={(row) => add(fromRow(row) as Territory)}
        onUpdate={(idx, row) => update(idx, fromRow(row) as Territory)}
        onDelete={remove}
        searchKeys={["name", "area", "code"]}
        newRowDefaults={{ active: "true" } as any}
        emptyHint="No territories yet. Click New to add one."
      />
    </>
  );
}

/** Company identity — a single record, so a plain form rather than a table. */
function CompanyTab() {
  const { company, save } = useCompanyEditor();
  const { can } = useAuth();
  const canWrite = can("write", "settings");
  const [draft, setDraft] = useState<CompanySettings | null>(null);
  const [uploading, setUploading] = useState<keyof CompanySettings | null>(null);
  const value = draft ?? company;
  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(company);

  const set = (key: keyof CompanySettings, v: string) =>
    setDraft({ ...(draft ?? company), [key]: v });

  /** Read an image file, downscale it and store it on the given field. */
  const pickImage = async (key: keyof CompanySettings, file?: File, maxDim = 480) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast.error("Please choose an image file");
    setUploading(key);
    try {
      set(key, await fileToDataURL(file, maxDim));
    } catch {
      toast.error("Could not read that image");
    } finally {
      setUploading(null);
    }
  };

  /** Upload / replace / remove control for one image field. */
  const imageField = (key: keyof CompanySettings, label: string, hint: string) => {
    const src = (value[key] as string) ?? "";
    return (
      <div className="flex flex-col gap-2">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        <div className="grid aspect-[4/3] w-full place-items-center overflow-hidden rounded-xl border bg-white/70">
          {src ? (
            <img src={src} alt={label} className="size-full object-cover" />
          ) : (
            <ImageIcon className="size-7 text-muted-foreground" />
          )}
        </div>
        {canWrite && (
          <div className="flex flex-col gap-1.5">
            <label className="inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-md border border-input bg-white/80 px-3 py-1.5 text-xs hover:bg-accent">
              <ImageIcon className="h-3.5 w-3.5" />
              {uploading === key ? "Processing…" : src ? "Replace image" : "Upload image"}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => pickImage(key, e.target.files?.[0], 900)}
              />
            </label>
            {src && (
              <button
                type="button"
                onClick={() => set(key, "")}
                className="inline-flex w-fit items-center gap-1 text-[11px] text-muted-foreground hover:text-destructive"
              >
                <X className="h-3 w-3" /> Remove image
              </button>
            )}
            <span className="text-[11px] text-muted-foreground">{hint}</span>
          </div>
        )}
      </div>
    );
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!value.name.trim()) return toast.error("Company name is required");
    save(value);
    setDraft(null);
    toast.success("Company details saved");
  };

  const text = (
    key: keyof CompanySettings,
    label: string,
    opts: { placeholder?: string; type?: string; required?: boolean } = {},
  ) => (
    <label className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-muted-foreground">
        {label} {opts.required && <span className="text-destructive">*</span>}
      </span>
      <input
        type={opts.type ?? "text"}
        value={(value[key] as string) ?? ""}
        onChange={(e) => set(key, e.target.value)}
        placeholder={opts.placeholder}
        disabled={!canWrite}
        className="h-9 rounded-md border border-input bg-white/80 px-3 text-sm outline-none focus:ring-2 focus:ring-ring disabled:opacity-60"
      />
    </label>
  );

  return (
    <form onSubmit={submit} className="rounded-2xl border bg-card p-5">
      <div className="mb-5 flex flex-wrap items-center gap-4">
        <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-xl border bg-white/70">
          {value.logo ? (
            <img src={value.logo} alt="Company logo" className="size-full object-contain" />
          ) : (
            <ImageIcon className="size-7 text-muted-foreground" />
          )}
        </div>
        {canWrite && (
          <div className="flex flex-col gap-1.5">
            <label className="inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-md border border-input bg-white/80 px-3 py-1.5 text-xs hover:bg-accent">
              <ImageIcon className="h-3.5 w-3.5" />
              {uploading === "logo" ? "Processing…" : value.logo ? "Replace logo" : "Upload logo"}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => pickImage("logo", e.target.files?.[0])}
              />
            </label>
            {value.logo && (
              <button
                type="button"
                onClick={() => set("logo", "")}
                className="inline-flex w-fit items-center gap-1 text-[11px] text-muted-foreground hover:text-destructive"
              >
                <X className="h-3 w-3" /> Remove logo
              </button>
            )}
            <span className="text-[11px] text-muted-foreground">
              Shown in the sidebar, on the login screen and on invoices.
            </span>
          </div>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {text("name", "Company Name", { required: true, placeholder: "A.M.C. Agency" })}
        {text("tagline", "Tagline", { placeholder: "Sales Monitoring System" })}
        {text("phone", "Number", { placeholder: "+880 1700-000000" })}
        {text("email", "Email", { type: "email", placeholder: "info@amc.com" })}
        {text("website", "Website", { placeholder: "www.amc.com" })}
        {text("vatBin", "VAT / BIN", { placeholder: "0001234567890" })}
        {text("currency", "Currency Symbol", { placeholder: "৳" })}
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">Address</span>
          <textarea
            value={value.address ?? ""}
            onChange={(e) => set("address", e.target.value)}
            rows={2}
            disabled={!canWrite}
            placeholder="House 12, Road 5, Uttara, Dhaka 1230"
            className="rounded-md border border-input bg-white/80 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring disabled:opacity-60"
          />
        </label>
        <label className="flex flex-col gap-1.5 md:col-span-2">
          <span className="text-xs font-medium text-muted-foreground">Invoice Footer Note</span>
          <input
            value={value.invoiceFooter ?? ""}
            onChange={(e) => set("invoiceFooter", e.target.value)}
            disabled={!canWrite}
            placeholder="Thank you for your business."
            className="h-9 rounded-md border border-input bg-white/80 px-3 text-sm outline-none focus:ring-2 focus:ring-ring disabled:opacity-60"
          />
        </label>
      </div>

      {/* Login page showcase images */}
      <div className="mt-6 border-t pt-5">
        <div className="mb-3">
          <h3 className="text-sm font-semibold">Login Page Images</h3>
          <p className="text-xs text-muted-foreground">
            Two images shown side by side on the sign-in screen. Leave blank to hide them.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 max-w-xl">
          {imageField("loginImage1", "Image 1", "Left showcase image on the login screen.")}
          {imageField("loginImage2", "Image 2", "Right showcase image on the login screen.")}
        </div>
      </div>

      {canWrite && (
        <div className="mt-5 flex items-center gap-3">
          <button
            type="submit"
            disabled={!dirty}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-[var(--shadow-elegant)] hover:opacity-90 disabled:opacity-50"
          >
            <Save className="h-4 w-4" /> Save changes
          </button>
          {dirty && (
            <button
              type="button"
              onClick={() => setDraft(null)}
              className="text-sm text-muted-foreground hover:text-foreground"
            >
              Discard
            </button>
          )}
        </div>
      )}
    </form>
  );
}

export default function SettingsPage() {
  usePageTitle("Settings — A.M.C. Agency");
  const [tab, setTab] = useState<TabKey>("company");
  const regions = useRegions();
  const groups = useMemo(() => {
    const out: Record<string, typeof TABS> = {};
    for (const t of TABS) (out[t.group] ??= []).push(t);
    return out;
  }, []);

  const body = () => {
    switch (tab) {
      case "company":
        return <CompanyTab />;
      case "brands":
        return <MasterListTab collectionKey={COLLECTIONS.brands.key} singular="Brand" />;
      case "units":
        return <MasterListTab collectionKey={COLLECTIONS.units.key} singular="Unit" />;
      case "productSegments":
        return (
          <MasterListTab
            collectionKey={COLLECTIONS.productSegments.key}
            singular="Product Segment"
          />
        );
      case "productCategories":
        return (
          <MasterListTab
            collectionKey={COLLECTIONS.productCategories.key}
            singular="Product Category"
          />
        );
      case "shopCategories":
        return (
          <MasterListTab collectionKey={COLLECTIONS.shopCategories.key} singular="Dealer Category" />
        );
      case "regions":
        return (
          <MasterListTab
            collectionKey={COLLECTIONS.regions.key}
            singular="Region"
            searchKeys={["name", "code"]}
            extraFields={REGION_EXTRA_FIELDS}
          />
        );
      case "areas":
        return (
          <MasterListTab
            collectionKey={COLLECTIONS.areas.key}
            singular="Area"
            searchKeys={["name", "zone", "code"]}
            extraFields={[
              { key: "code", label: "Area Code", placeholder: "e.g. A-01" },
              { key: "region", label: "Region", type: "select", options: regions },
              { key: "zone", label: "Zone", placeholder: "e.g. Dhaka" },
            ]}
          />
        );
      case "territories":
        return <TerritoriesTab />;
      case "signatures":
        return <SignaturesTab />;
    }
  };

  const active = TABS.find((t) => t.key === tab)!;

  return (
    <AppShell
      title="Settings"
      subtitle="Master data used across Products, Dealers and invoices"
    >
      <div className="grid gap-5 lg:grid-cols-[220px_1fr]">
        <nav className="space-y-4">
          {Object.entries(groups).map(([group, items]) => (
            <div key={group}>
              <div className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                {group}
              </div>
              <ul className="space-y-0.5">
                {items.map((t) => {
                  const Icon = t.icon;
                  const on = t.key === tab;
                  return (
                    <li key={t.key}>
                      <button
                        onClick={() => setTab(t.key)}
                        className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors ${
                          on
                            ? "bg-primary text-primary-foreground shadow-soft"
                            : "text-muted-foreground hover:bg-accent hover:text-foreground"
                        }`}
                      >
                        <Icon className="size-4 shrink-0" />
                        <span className="truncate">{t.label}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <section>
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <active.icon className="size-4" /> {active.label}
          </h2>
          {body()}
        </section>
      </div>
    </AppShell>
  );
}
