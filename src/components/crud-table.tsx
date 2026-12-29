import { useMemo, useState, useRef, useEffect, type ReactNode } from "react";
import {
  Plus,
  Pencil,
  Trash2,
  Search,
  Download,
  ImagePlus,
  X,
  Upload,
  FileSpreadsheet,
  ChevronDown,
  Loader2,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import { GlassModal, ConfirmModal } from "./glass-modal";
import { Pagination, pageBounds } from "./pagination";
import { ProductImage } from "./product-image";
import { SearchableSelect } from "./searchable-select";
import { fileToDataURL } from "@/lib/image";
import { useAuth } from "@/lib/auth";
import { apiDownload, apiUpload, type ImportResult } from "@/lib/api";
import { toast } from "sonner";
import { localISO } from "@/lib/utils";

/** An option may be a plain string (value === label) or a {value,label} pair,
 *  so a dropdown can store one thing (e.g. a SKU) while showing another
 *  (e.g. "SKU — Product Name"). */
export type FieldOption = string | { value: string; label: string };

export type FieldDef = {
  key: string;
  label: string;
  type?: "text" | "number" | "date" | "select" | "search-select" | "textarea" | "multiselect" | "image" | "email" | "password";
  /** Static list, or a function of the row being edited so one dropdown can
   *  depend on another (Territory is filtered by the chosen Area). */
  options?: FieldOption[] | ((draft: Record<string, any>) => FieldOption[]);
  required?: boolean;
  placeholder?: string;
  step?: string;
  hint?: string; // small helper text under the field (used for multiselect)
  hidden?: boolean; // hidden in table (still in form)
  auto?: boolean; // auto-generated: shown in table, never editable in the form
  /** When present, the field is only rendered (and validated) in the form if
   *  this returns true for the current draft — lets the form change with the
   *  selected Offer Type, etc. `isEditing` is false while creating a new row,
   *  true while editing an existing one (e.g. to hide a field like "password"
   *  from everyone but the role allowed to change it after creation). */
  showInForm?: (draft: Record<string, any>, isEditing: boolean) => boolean;
  render?: (value: any, row: any) => ReactNode;
};

const optValue = (o: FieldOption) => (typeof o === "string" ? o : o.value);
const optLabel = (o: FieldOption) => (typeof o === "string" ? o : o.label);

type Props<T extends Record<string, any>> = {
  module: string; // for permission key
  rows: T[];
  fields: FieldDef[];
  formFields?: FieldDef[]; // optional override for create/edit form
  /** Omit for a read-only-create table (e.g. a computed summary view) — the
   *  "+ New" button auto-hides when this isn't provided. */
  onCreate?: (row: T) => void;
  onUpdate: (idx: number, row: T) => void;
  onDelete: (idx: number) => void;
  searchKeys?: string[];
  initialQuery?: string;
  newRowDefaults?: Partial<T>;
  // Produces auto-generated fields (e.g. ids/codes) at create time, based on current rows.
  generateAuto?: (rows: T[]) => Partial<T>;
  /** Derive extra draft values whenever a field changes (e.g. auto-fill a price
   *  from a selected product). Receives the draft *after* the change and returns
   *  a patch that is merged into it. */
  deriveDraft?: (draft: Record<string, any>, key: string, value: any) => Record<string, any>;
  rowIcon?: (row: T) => ReactNode;
  /** Extra action button(s) rendered before Edit/Delete in each row. */
  rowActions?: (row: T, index: number) => ReactNode;
  /** Per-row override for whether Edit is shown, beyond the module-level write
   *  permission — e.g. a derived/aggregate row that isn't a single editable
   *  entity. Defaults to true (no change) when omitted. */
  canEditRow?: (row: T, index: number) => boolean;
  /** Per-row override for whether Delete is shown, same idea as canEditRow. */
  canDeleteRow?: (row: T, index: number) => boolean;
  emptyHint?: string;
  hideNew?: boolean;
  /**
   * Enables server-backed Excel/CSV import & export for this collection.
   * `endpoint` is the REST collection name (e.g. "shops"), which must expose
   * /template/, /export/ and /import/. Without this the table keeps the old
   * client-side CSV export and shows no Import button.
   */
  importExport?: {
    endpoint: string;
    /** Called after a successful import so the page can refresh its data. */
    onImported?: (result: ImportResult) => void;
  };
  /**
   * Max height of the scrolling table body. Anything taller scrolls inside the
   * card instead of pushing the pagination controls off-screen.
   */
  maxBodyHeight?: string;
};

/** Resolve a field's dropdown options, which may depend on the current draft. */
function resolveOptions(f: FieldDef, draft: Record<string, any>): FieldOption[] {
  if (typeof f.options === "function") return f.options(draft) ?? [];
  return f.options ?? [];
}

function toCSV<T extends Record<string, any>>(rows: T[], fields: FieldDef[]) {
  const headers = fields.filter((f) => !f.hidden).map((f) => f.label);
  const keys = fields.filter((f) => !f.hidden).map((f) => f.key);
  const esc = (v: any) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers.map(esc).join(","), ...rows.map((r) => keys.map((k) => esc(r[k])).join(","))].join("\n");
}

/** Image picker used by fields of type "image": upload → downscaled data URL, with preview. */
function ImageField({ value, onChange, name }: { value?: string; onChange: (v: string) => void; name: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const pick = async (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast.error("Please choose an image file");
    setBusy(true);
    try {
      onChange(await fileToDataURL(file));
    } catch {
      toast.error("Could not read that image");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex items-center gap-3">
      <ProductImage image={value} name={name || "Product"} className="size-16 shrink-0 border" />
      <div className="flex flex-col gap-1.5">
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => pick(e.target.files?.[0])}
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-md border border-input bg-white/80 px-3 py-1.5 text-xs hover:bg-accent disabled:opacity-60"
        >
          <ImagePlus className="h-3.5 w-3.5" /> {busy ? "Processing…" : value ? "Replace image" : "Upload image"}
        </button>
        {value && (
          <button
            type="button"
            onClick={() => onChange("")}
            className="inline-flex items-center gap-1 self-start text-[11px] text-muted-foreground hover:text-destructive"
          >
            <X className="h-3 w-3" /> Remove
          </button>
        )}
      </div>
    </div>
  );
}

/** Small dropdown of file actions: template, export, import. */
function DataMenu({
  endpoint,
  canWrite,
  onExportCSVLocal,
  onImported,
}: {
  endpoint?: string;
  canWrite: boolean;
  onExportCSVLocal: () => void;
  onImported?: (result: ImportResult) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [report, setReport] = useState<ImportResult | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  // Close on outside click / Escape, so the menu never gets stuck open.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const download = async (kind: "template" | "export", format: "xlsx" | "csv") => {
    if (!endpoint) return;
    setBusy(`${kind}-${format}`);
    setOpen(false);
    try {
      await apiDownload(
        // `ext`, not `format` — DRF reserves `format` for renderer selection.
        `/${endpoint}/${kind}/?ext=${format}`,
        `${endpoint}-${kind}.${format}`,
      );
      toast.success(kind === "template" ? "Template downloaded" : "Export downloaded");
    } catch (err: any) {
      toast.error(err?.message || "Download failed");
    } finally {
      setBusy(null);
    }
  };

  const upload = async (file?: File) => {
    if (!file || !endpoint) return;
    setBusy("import");
    setOpen(false);
    try {
      const result = await apiUpload(`/${endpoint}/import/`, file);
      setReport(result);
      const { created, updated, skipped } = result;
      if (skipped > 0) {
        toast.warning(`Imported ${created + updated}, skipped ${skipped}. See the report.`);
      } else {
        toast.success(`Imported ${created} new and ${updated} updated record(s).`);
      }
      onImported?.(result);
    } catch (err: any) {
      toast.error(err?.message || "Import failed");
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = ""; // allow re-picking the same file
    }
  };

  // No server endpoint configured: keep the original client-side CSV export.
  if (!endpoint) {
    return (
      <button
        onClick={onExportCSVLocal}
        className="inline-flex items-center gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm hover:bg-accent"
      >
        <Download className="h-4 w-4" /> Export
      </button>
    );
  }

  const item = "flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-accent";

  return (
    <div ref={wrapRef} className="relative">
      <input
        ref={fileRef}
        type="file"
        accept=".xlsx,.xlsm,.csv"
        className="hidden"
        onChange={(e) => upload(e.target.files?.[0])}
      />
      <button
        onClick={() => setOpen((v) => !v)}
        disabled={busy !== null}
        className="inline-flex items-center gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm hover:bg-accent disabled:opacity-60"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
        {busy === "import" ? "Importing…" : busy ? "Preparing…" : "Excel"}
        <ChevronDown className="h-3.5 w-3.5 opacity-60" />
      </button>

      {open && (
        <div className="absolute right-0 z-30 mt-1 w-60 overflow-hidden rounded-lg border border-border bg-popover shadow-lg">
          <div className="border-b border-border/60 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            Download
          </div>
          <button className={item} onClick={() => download("template", "xlsx")}>
            <FileSpreadsheet className="h-4 w-4 text-muted-foreground" /> Blank template (.xlsx)
          </button>
          <button className={item} onClick={() => download("template", "csv")}>
            <FileSpreadsheet className="h-4 w-4 text-muted-foreground" /> Blank template (.csv)
          </button>
          <button className={item} onClick={() => download("export", "xlsx")}>
            <Download className="h-4 w-4 text-muted-foreground" /> Export all data (.xlsx)
          </button>
          <button className={item} onClick={() => download("export", "csv")}>
            <Download className="h-4 w-4 text-muted-foreground" /> Export all data (.csv)
          </button>
          {canWrite && (
            <>
              <div className="border-y border-border/60 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                Upload
              </div>
              <button className={item} onClick={() => fileRef.current?.click()}>
                <Upload className="h-4 w-4 text-muted-foreground" /> Import from file…
              </button>
              <div className="px-3 pb-2 pt-1 text-[11px] leading-snug text-muted-foreground">
                Rows with an existing code are updated; blank codes create new records.
              </div>
            </>
          )}
        </div>
      )}

      {/* Import report — only worth a modal when something needs attention. */}
      <GlassModal
        open={report !== null}
        onClose={() => setReport(null)}
        title="Import summary"
        description={report?.detail || ""}
        size="lg"
        footer={
          <button
            onClick={() => setReport(null)}
            className="rounded-lg bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            Done
          </button>
        }
      >
        <div className="grid grid-cols-3 gap-3">
          {[
            { label: "Created", value: report?.created ?? 0, tone: "text-[var(--success)]" },
            { label: "Updated", value: report?.updated ?? 0, tone: "text-foreground" },
            { label: "Skipped", value: report?.skipped ?? 0, tone: "text-destructive" },
          ].map((s) => (
            <div key={s.label} className="rounded-lg border border-border bg-muted/30 p-3 text-center">
              <div className={`text-2xl font-semibold ${s.tone}`}>{s.value}</div>
              <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{s.label}</div>
            </div>
          ))}
        </div>

        {report?.errors && report.errors.length > 0 ? (
          <div className="mt-4">
            <div className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-destructive">
              <AlertTriangle className="h-3.5 w-3.5" /> Rows that could not be imported
            </div>
            <div className="max-h-64 overflow-y-auto rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-muted/80 text-left text-xs uppercase tracking-wide text-muted-foreground backdrop-blur">
                  <tr>
                    <th className="px-3 py-2 w-20">Row</th>
                    <th className="px-3 py-2">Problem</th>
                  </tr>
                </thead>
                <tbody>
                  {report.errors.map((e, i) => (
                    <tr key={i} className="border-t border-border/60">
                      <td className="px-3 py-2 font-mono text-xs text-muted-foreground">{e.row}</td>
                      <td className="px-3 py-2">{e.errors.join("; ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">
              Fix these rows in your file and import it again — the records that already went
              through won't be duplicated.
            </p>
          </div>
        ) : (
          <div className="mt-4 inline-flex items-center gap-2 rounded-lg border border-[var(--success)]/40 bg-[color-mix(in_oklab,var(--success)_12%,transparent)] px-3 py-2 text-sm font-medium text-[var(--success)]">
            <CheckCircle2 className="h-4 w-4" /> Every row imported cleanly.
          </div>
        )}
      </GlassModal>
    </div>
  );
}

export function CrudTable<T extends Record<string, any>>({
  module,
  rows,
  fields,
  formFields,
  onCreate,
  onUpdate,
  onDelete,
  searchKeys,
  initialQuery,
  newRowDefaults = {},
  generateAuto,
  deriveDraft,
  rowActions,
  canEditRow,
  canDeleteRow,
  emptyHint,
  hideNew,
  importExport,
  maxBodyHeight = "60vh",
}: Props<T>) {
  const { can } = useAuth();
  const canWrite = can("write", module);
  const canDelete = can("delete", module);
  const activeFormFields = formFields ?? fields;
  // Fields actually rendered in the form (auto fields are generated, not entered).
  const editableFormFields = activeFormFields.filter((f) => !f.auto);
  const [query, setQuery] = useState(initialQuery ?? "");
  const [editIdx, setEditIdx] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<number | null>(null);
  const [draft, setDraft] = useState<Record<string, any>>({});

  const visibleFields = fields.filter((f) => !f.hidden);
  const filtered = useMemo(() => {
    if (!query.trim()) return rows.map((r, i) => ({ r, i }));
    const q = query.toLowerCase();
    const keys = searchKeys ?? visibleFields.map((f) => f.key);
    return rows
      .map((r, i) => ({ r, i }))
      .filter(({ r }) => keys.some((k) => String(r[k] ?? "").toLowerCase().includes(q)));
  }, [rows, query, searchKeys, visibleFields]);

  // Pagination (applies to both the mobile card list and the desktop table).
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  useEffect(() => {
    setPage(1);
  }, [query, pageSize]);
  const { start, end } = pageBounds(filtered.length, page, pageSize);
  const paged = filtered.slice(start, end);

  const startCreate = () => {
    const d: Record<string, any> = { ...newRowDefaults, ...(generateAuto ? generateAuto(rows) : {}) };
    editableFormFields.forEach((f) => {
      if (!(f.key in d)) d[f.key] = f.type === "number" ? 0 : f.type === "multiselect" ? [] : "";
    });
    setDraft(d);
    setCreating(true);
  };

  const startEdit = (idx: number) => {
    setDraft({ ...rows[idx] });
    setEditIdx(idx);
  };

  /** Update one field, then apply any derived values (auto-fill, computed). */
  const setField = (key: string, value: any) => {
    setDraft((prev) => {
      const next = { ...prev, [key]: value };
      return deriveDraft ? { ...next, ...deriveDraft(next, key, value) } : next;
    });
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const shownFields = editableFormFields.filter((f) => !f.showInForm || f.showInForm(draft, editIdx !== null));
    for (const f of shownFields) {
      const val = draft[f.key];
      const empty = val === "" || val == null || (Array.isArray(val) && val.length === 0);
      if (f.required && empty) {
        toast.error(`${f.label} is required`);
        return;
      }
    }
    const normalized = { ...draft };
    editableFormFields.forEach((f) => {
      if (f.type === "number") normalized[f.key] = Number(normalized[f.key]) || 0;
      // An optional date field left blank defaults to "" (see startCreate above).
      // Some backend date fields are a real nullable DateField (rejects ""
      // outright — only CharField treats blank specially) while OTHERS (e.g.
      // Product.expiry) are a plain non-nullable CharField that stores the
      // date as text (rejects explicit `null` just as hard as "" would be
      // accepted fine). Sending neither — omitting the key — is the one
      // choice safe for both: DRF then just leaves the model's own default
      // (None for the nullable ones, "" for the CharFields) rather than us
      // having to know which kind of field we're talking to here.
      else if (f.type === "date" && normalized[f.key] === "") delete normalized[f.key];
    });
    if (creating) {
      if (!onCreate) return;
      onCreate(normalized as T);
      toast.success("Created");
      setCreating(false);
    } else if (editIdx !== null) {
      onUpdate(editIdx, normalized as T);
      toast.success("Updated");
      setEditIdx(null);
    }
    setDraft({});
  };


  const exportCSV = () => {
    const csv = toCSV(rows, fields);
    // UTF-8 BOM so Excel doesn't garble ৳/Bangla text and make row 1 look broken.
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${module}-${localISO()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Exported CSV");
  };

  return (
    <div className="rounded-2xl border bg-card p-5 shadow-soft">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-auto">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search…"
            className="h-10 w-full rounded-md border border-input bg-background pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-ring sm:h-9 sm:w-64"
          />
        </div>
        <div className="flex items-center gap-2">
          <DataMenu
            endpoint={importExport?.endpoint}
            canWrite={canWrite}
            onExportCSVLocal={exportCSV}
            onImported={importExport?.onImported}
          />
          {canWrite && !hideNew && onCreate && (
            <button
              onClick={startCreate}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground shadow-[var(--shadow-elegant)] hover:opacity-90"
            >
              <Plus className="h-4 w-4" /> New
            </button>
          )}
        </div>
      </div>

      {/* Mobile card list — replaces the horizontally-scrolling table on phones.
          Scrolls vertically inside the card so the pagination stays reachable. */}
      <div
        className="crud-scroll space-y-3 overflow-y-auto md:hidden"
        style={{ maxHeight: maxBodyHeight }}
      >
        {filtered.length === 0 ? (
          <div className="py-10 text-center text-sm text-muted-foreground">
            {emptyHint ?? "No records yet."}
          </div>
        ) : (
          paged.map(({ r, i }) => {
            const [first, ...rest] = visibleFields;
            const rowEditable = canWrite && (!canEditRow || canEditRow(r, i));
            const rowDeletable = canDelete && (!canDeleteRow || canDeleteRow(r, i));
            return (
              <div key={i} className="rounded-xl border bg-card p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 text-sm font-semibold text-foreground">
                    {first?.render
                      ? first.render((r as any)[first.key], r)
                      : String((r as any)[first?.key] ?? "—")}
                  </div>
                  {(rowEditable || rowDeletable || rowActions) && (
                    <div className="flex shrink-0 items-center gap-1">
                      {rowActions?.(r, i)}
                      {rowEditable && (
                        <button
                          onClick={() => startEdit(i)}
                          className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-foreground"
                          aria-label="Edit"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                      )}
                      {rowDeletable && (
                        <button
                          onClick={() => setDeleting(i)}
                          className="rounded-md p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          aria-label="Delete"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2">
                  {rest.map((f) => (
                    <div key={f.key} className="min-w-0">
                      <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">{f.label}</dt>
                      <dd className="truncate text-sm text-foreground">
                        {f.render ? f.render((r as any)[f.key], r) : String((r as any)[f.key] ?? "—")}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            );
          })
        )}
      </div>

      {/*
        Desktop table.

        The wrapper scrolls on BOTH axes: sideways when there are more columns
        than fit the page, and vertically when there are more rows than fit the
        viewport. Previously only overflow-x was set, so a wide table pushed its
        own columns out of reach and a tall one pushed the pagination controls
        off the bottom of the page.

        The header row and the Actions column are sticky, so you never lose
        track of which column you're reading or how to edit the row you scrolled
        to. Sticky cells need an opaque background — without it the scrolling
        content shows straight through them.
      */}
      <div
        className="crud-scroll hidden overflow-auto rounded-lg border border-border/60 md:block"
        style={{ maxHeight: maxBodyHeight }}
      >
        <table className="w-full min-w-max text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              {visibleFields.map((f) => (
                <th
                  key={f.key}
                  className="sticky top-0 z-20 whitespace-nowrap border-b border-border bg-card px-3 py-2.5"
                >
                  {f.label}
                </th>
              ))}
              <th className="sticky right-0 top-0 z-30 border-b border-l border-border bg-card px-3 py-2.5 text-right">
                Actions
              </th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={visibleFields.length + 1} className="py-10 text-center text-sm text-muted-foreground">
                  {emptyHint ?? "No records yet."}
                </td>
              </tr>
            ) : (
              paged.map(({ r, i }) => {
                const rowEditable = canWrite && (!canEditRow || canEditRow(r, i));
                const rowDeletable = canDelete && (!canDeleteRow || canDeleteRow(r, i));
                return (
                <tr key={i} className="group border-b border-border/60 hover:bg-muted/40">
                  {visibleFields.map((f) => (
                    <td key={f.key} className="px-3 py-3 align-middle text-foreground">
                      {f.render ? f.render((r as any)[f.key], r) : String((r as any)[f.key] ?? "—")}
                    </td>
                  ))}
                  <td className="sticky right-0 z-10 border-l border-border/60 bg-card px-3 py-3 text-right group-hover:bg-muted">
                    <div className="inline-flex items-center gap-1">
                      {rowActions?.(r, i)}
                      {rowEditable && (
                        <button
                          onClick={() => startEdit(i)}
                          className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                          aria-label="Edit"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {rowDeletable && (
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
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <Pagination total={filtered.length} page={page} pageSize={pageSize} onPage={setPage} onPageSize={setPageSize} />

      <GlassModal
        open={creating || editIdx !== null}
        onClose={() => {
          setCreating(false);
          setEditIdx(null);
          setDraft({});
        }}
        title={creating ? "Create record" : "Edit record"}
        description={creating ? "Add a new entry" : "Update the selected entry"}
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setCreating(false);
                setEditIdx(null);
                setDraft({});
              }}
              className="rounded-md border border-input bg-white/70 px-3 py-1.5 text-sm hover:bg-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="crud-form"
              className="rounded-lg bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90"
            >
              {creating ? "Create" : "Save"}
            </button>
          </>
        }
      >
        <form id="crud-form" onSubmit={submit} className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {editableFormFields
            .filter((f) => !f.showInForm || f.showInForm(draft, editIdx !== null))
            .map((f) => (
            <label key={f.key} className={"flex flex-col gap-1.5 " + (f.type === "textarea" || f.type === "multiselect" || f.type === "image" ? "md:col-span-2" : "")}>
              <span className="text-xs font-medium text-foreground">
                {f.label} {f.required && <span className="text-destructive">*</span>}
              </span>
              {f.type === "image" ? (
                <ImageField
                  value={draft[f.key]}
                  onChange={(v) => setField(f.key, v)}
                  name={draft["name"] || ""}
                />
              ) : f.type === "multiselect" ? (
                <div className="space-y-1.5">
                  {(() => {
                    const allOpts = resolveOptions(f, draft);
                    const allValues = allOpts.map(optValue);
                    const arr: string[] = Array.isArray(draft[f.key]) ? draft[f.key] : [];
                    const allSelected = allValues.length > 0 && allValues.every((v) => arr.includes(v));
                    return (
                      <div className="flex items-center gap-3 text-xs">
                        <button
                          type="button"
                          onClick={() => setField(f.key, allValues)}
                          disabled={allSelected}
                          className="font-medium text-primary hover:underline disabled:cursor-default disabled:text-muted-foreground disabled:no-underline"
                        >
                          Select all
                        </button>
                        <button
                          type="button"
                          onClick={() => setField(f.key, [])}
                          disabled={arr.length === 0}
                          className="font-medium text-muted-foreground hover:underline disabled:cursor-default disabled:opacity-50 disabled:no-underline"
                        >
                          Clear all
                        </button>
                        <span className="ml-auto text-muted-foreground">{arr.length} of {allValues.length} selected</span>
                      </div>
                    );
                  })()}
                  <div className="max-h-44 space-y-1 overflow-y-auto rounded-md border border-input bg-white/80 p-2">
                    {resolveOptions(f, draft).map((o) => {
                      const val = optValue(o);
                      const lbl = optLabel(o);
                      const arr: string[] = Array.isArray(draft[f.key]) ? draft[f.key] : [];
                      const checked = arr.includes(val);
                      return (
                        <label key={val} className="flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setField(f.key, e.target.checked ? [...arr, val] : arr.filter((x) => x !== val))
                            }
                          />
                          {lbl}
                        </label>
                      );
                    })}
                  </div>
                  {f.hint && <div className="text-[11px] text-muted-foreground">{f.hint}</div>}
                </div>
              ) : f.type === "select" ? (
                <select
                  value={draft[f.key] ?? ""}
                  onChange={(e) => setField(f.key, e.target.value)}
                  className="h-9 rounded-md border border-input bg-white/80 px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
                  required={f.required}
                >
                  <option value="">Select…</option>
                  {resolveOptions(f, draft).map((o) => (
                    <option key={optValue(o)} value={optValue(o)}>
                      {optLabel(o)}
                    </option>
                  ))}
                </select>
              ) : f.type === "search-select" ? (
                // Type-to-filter, for a list too long to scan as a plain
                // <select> — same component the New Order outlet picker uses.
                <SearchableSelect
                  options={resolveOptions(f, draft).map((o) => ({ value: optValue(o), label: optLabel(o) }))}
                  value={draft[f.key] ?? ""}
                  onChange={(v) => setField(f.key, v)}
                  placeholder={f.placeholder ?? "Search…"}
                  required={f.required}
                  ariaLabel={f.label}
                />
              ) : f.type === "textarea" ? (
                <textarea
                  value={draft[f.key] ?? ""}
                  onChange={(e) => setField(f.key, e.target.value)}
                  rows={3}
                  placeholder={f.placeholder}
                  className="rounded-md border border-input bg-white/80 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
                  required={f.required}
                />
              ) : (
                <input
                  type={f.type ?? "text"}
                  step={f.step}
                  value={draft[f.key] ?? ""}
                  onChange={(e) => setField(f.key, e.target.value)}
                  placeholder={f.placeholder}
                  className="h-9 rounded-md border border-input bg-white/80 px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
                  required={f.required}
                />
              )}
            </label>
          ))}
        </form>
      </GlassModal>

      <ConfirmModal
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting !== null) {
            onDelete(deleting);
            toast.success("Deleted");
          }
        }}
        title="Delete this record?"
        description="The entry will be permanently removed from this device."
      />
    </div>
  );
}
