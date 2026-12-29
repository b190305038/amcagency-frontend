import { Package, Wallet, PackageX, PackagePlus, BadgeDollarSign, TriangleAlert } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { usePageTitle } from "@/lib/use-page-title";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { AppShell, StatCard, Pill } from "@/components/app-shell";
import { CrudTable, type FieldDef, type FieldOption } from "@/components/crud-table";
import { DateRangeFilter, inDateRange } from "@/components/date-range-filter";
import { useAnalyticsDetail, AnalyticsDetailModal } from "@/components/analytics-detail";
import { ProductImage } from "@/components/product-image";
import { useCollection, COLLECTIONS, mutateCollection } from "@/lib/store";
import { useAuth } from "@/lib/auth";
import { useBrands, useProductCategories, useProductSegments } from "@/lib/settings";
import { distinct, nextNumericId, localISO } from "@/lib/utils";
import {
  applyPieceDelta,
  formatPieces,
  isCartonProduct,
  pcsPerCarton,
  piecePrice,
  splitPieces,
  stockPieces,
  unitToPieces,
  type StockUnit,
} from "@/lib/stock";
import type { Product, DamageRecord, StockEntry } from "@/lib/types";
import { ImportExportBar } from "@/components/import-export-bar";

const DAMAGE_REASONS = ["Damaged", "Expired", "Broken in Transit", "Quality Issue", "Other"];
const STOCK_SOURCES = ["Purchase", "Return", "Transfer In", "Correction", "Other"];

const money = (n: number) =>
  `৳ ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const todayISO = () => localISO();

/** Pieces a damage record took out of good stock. Falls back to recomputing
 *  from the typed quantity for rows written before `damaged_pcs` existed. */
function recordPieces(rec: Partial<DamageRecord> | undefined, product?: Product): number {
  const snapshot = Number(rec?.damaged_pcs) || 0;
  if (snapshot > 0) return snapshot;
  const qty = Math.max(0, Math.floor(Number(rec?.quantity) || 0));
  if (rec?.unit_type !== "Carton") return qty;
  const per = Number(rec?.pcs_per_carton) || pcsPerCarton(product);
  return qty * Math.max(1, per);
}

/** Pieces a restock entry added to good stock. Mirror of recordPieces above. */
function entryPieces(rec: Partial<StockEntry> | undefined, product?: Product): number {
  const snapshot = Number(rec?.added_pcs) || 0;
  if (snapshot > 0) return snapshot;
  const qty = Math.max(0, Math.floor(Number(rec?.quantity) || 0));
  if (rec?.unit_type !== "Carton") return qty;
  const per = Number(rec?.pcs_per_carton) || pcsPerCarton(product);
  return qty * Math.max(1, per);
}

export default function ProductsPage() {
  usePageTitle("Products & Stock — A.M.C. Agency");
  const [searchParams] = useSearchParams();
  const focus = searchParams.get("focus") || undefined;
  const { data, add, update, remove } = useCollection<Product>(
    COLLECTIONS.products.key,
    COLLECTIONS.products.seed,
  );
  const { user } = useAuth();
  const damageRecords = useCollection<DamageRecord>(
    COLLECTIONS.damageRecords.key,
    COLLECTIONS.damageRecords.seed,
  );
  const stockEntries = useCollection<StockEntry>(
    COLLECTIONS.stockEntries.key,
    COLLECTIONS.stockEntries.seed,
  );
  const settingsBrands = useBrands();
  const settingsCategories = useProductCategories();
  const settingsSegments = useProductSegments();
  const [unitTypeFilter, setUnitTypeFilter] = useState<string>("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const hasFilter = Boolean(unitTypeFilter || dateFrom || dateTo);
  const clearFilters = () => {
    setUnitTypeFilter("");
    setDateFrom("");
    setDateTo("");
  };

  const sortedData = useMemo(
    () =>
      [...data].sort((a, b) => {
        const at = a.createdAt ? new Date(a.createdAt).getTime() : -Infinity;
        const bt = b.createdAt ? new Date(b.createdAt).getTime() : -Infinity;
        return bt - at;
      }),
    [data],
  );

  const filteredData = useMemo(
    () =>
      sortedData.filter((p) => {
        if (unitTypeFilter && (p.unit_type || "PCS") !== unitTypeFilter) return false;
        if (!inDateRange(p.createdAt, dateFrom, dateTo)) return false;
        return true;
      }),
    [sortedData, unitTypeFilter, dateFrom, dateTo],
  );

  /** SKU → product, so a damage row can price and unpack itself. */
  const productBySku = useMemo(() => {
    const map: Record<string, Product> = {};
    for (const p of data) map[p.sku] = p;
    return map;
  }, [data]);

  const outOfStock = filteredData.filter((p) => stockPieces(p) <= 0).length;
  const totalCartons = filteredData.reduce((s, p) => s + (Number(p.cartons) || 0), 0);
  const totalValue = filteredData.reduce((s, p) => {
    const cartonPrice = Number(p.cartonPrice) || 0;
    const cartons = Number(p.cartons) || 0;
    const pcsPerCtn = Number(p.pcs_per_carton) || 1;
    const pricePerPcs = cartonPrice / pcsPerCtn;
    const extraPcs = Number(p.extra_pcs) || 0;
    const total = cartons * cartonPrice + extraPcs * pricePerPcs;
    return s + total;
  }, 0);

  // ---------------------------------------------------------------------
  // Damage / write-off
  // ---------------------------------------------------------------------

  /** Damage rows in scope for the page's date filter, newest first. */
  const damageRows = useMemo(
    () =>
      damageRecords.data
        .filter((d) => inDateRange(d.date, dateFrom, dateTo))
        .map((d) => {
          const product = productBySku[d.sku];
          return {
            ...d,
            productName: d.productName || product?.name || d.sku,
            damaged_pcs: recordPieces(d, product),
          };
        })
        .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.id).localeCompare(String(a.id))),
    [damageRecords.data, productBySku, dateFrom, dateTo],
  );

  /** Position of each visible damage row in the unfiltered collection, so the
   *  table's local index can be translated before writing. */
  const damageIndexMap = useMemo(
    () => damageRows.map((row) => damageRecords.data.findIndex((d) => d.id === row.id)),
    [damageRows, damageRecords.data],
  );

  const damagedBySku = useMemo(() => {
    const map: Record<string, { pcs: number; lossValue: number; entries: number }> = {};
    for (const d of damageRows) {
      const cur = map[d.sku] || { pcs: 0, lossValue: 0, entries: 0 };
      cur.pcs += Number(d.damaged_pcs) || 0;
      cur.lossValue += Number(d.loss_value) || 0;
      cur.entries += 1;
      map[d.sku] = cur;
    }
    return map;
  }, [damageRows]);

  const damageLoss = damageRows.reduce((s, d) => s + (Number(d.loss_value) || 0), 0);

  /** Add (or, with a negative delta, remove) pieces on one product and keep
   *  cartons / extra_pcs / stock in step. */
  const adjustStock = (sku: string, deltaPcs: number) => {
    if (!deltaPcs) return;
    mutateCollection<Product>(COLLECTIONS.products.key, COLLECTIONS.products.seed, (rows) =>
      rows.map((p) => (p.sku === sku ? applyPieceDelta(p, deltaPcs) : p)),
    );
  };

  /** Build the persisted record from a form draft, or explain why it can't be
   *  saved. `allowancePcs` is stock this same record already holds (an edit
   *  gives its old quantity back before re-checking availability). */
  const buildDamage = (
    row: Record<string, any>,
    allowancePcs = 0,
  ): { record: DamageRecord; pcs: number } | null => {
    const product = productBySku[row.sku];
    if (!product) {
      toast.error("Choose a product to write off.");
      return null;
    }
    const unit: StockUnit = isCartonProduct(product) && row.unit_type === "Carton" ? "Carton" : "PCS";
    const quantity = Math.max(0, Math.floor(Number(row.quantity) || 0));
    const pcs = unitToPieces(product, quantity, unit);
    if (pcs <= 0) {
      toast.error("Damaged quantity must be at least 1.");
      return null;
    }
    const available = stockPieces(product) + allowancePcs;
    if (pcs > available) {
      toast.error(`Only ${formatPieces(product, available)} of ${product.name} in good stock.`);
      return null;
    }
    const record: DamageRecord = {
      id: row.id || nextNumericId(damageRecords.data, "id", "DMG-", 5),
      date: row.date || todayISO(),
      sku: product.sku,
      productName: product.name,
      quantity,
      unit_type: unit,
      pcs_per_carton: pcsPerCarton(product),
      damaged_pcs: pcs,
      reason: (row.reason || "Damaged") as DamageRecord["reason"],
      loss_value: round2(pcs * piecePrice(product)),
      note: row.note || "",
      reportedBy: row.reportedBy || user?.name || "",
    };
    return { record, pcs };
  };

  const handleDamageCreate = (row: any) => {
    const built = buildDamage(row);
    if (!built) return;
    damageRecords.add(built.record);
    adjustStock(built.record.sku, -built.pcs);
    toast.success(
      `${formatPieces(productBySku[built.record.sku], built.pcs)} written off — good stock updated.`,
    );
  };

  const handleDamageUpdate = (localIdx: number, row: any) => {
    const idx = damageIndexMap[localIdx];
    const prev = damageRecords.data[idx];
    if (!prev) return;
    const prevPcs = recordPieces(prev, productBySku[prev.sku]);
    const sameSku = prev.sku === row.sku;
    const built = buildDamage({ ...row, id: prev.id }, sameSku ? prevPcs : 0);
    if (!built) return;
    damageRecords.update(idx, built.record);
    if (sameSku) {
      // One net move, so the product is patched once instead of twice.
      adjustStock(prev.sku, prevPcs - built.pcs);
    } else {
      adjustStock(prev.sku, prevPcs); // put the old product's stock back
      adjustStock(built.record.sku, -built.pcs);
    }
  };

  const handleDamageDelete = (localIdx: number) => {
    const idx = damageIndexMap[localIdx];
    const rec = damageRecords.data[idx];
    if (!rec) return;
    const pcs = recordPieces(rec, productBySku[rec.sku]);
    damageRecords.remove(idx);
    adjustStock(rec.sku, pcs); // reversing a write-off returns the goods
    toast.success(`${formatPieces(productBySku[rec.sku], pcs)} returned to good stock.`);
  };

  // ---------------------------------------------------------------------
  // Restock — add cartons or pieces to a product's good stock
  // ---------------------------------------------------------------------

  /** Restock rows in scope for the page's date filter, newest first. */
  const stockEntryRows = useMemo(
    () =>
      stockEntries.data
        .filter((e) => inDateRange(e.date, dateFrom, dateTo))
        .map((e) => {
          const product = productBySku[e.sku];
          return {
            ...e,
            productName: e.productName || product?.name || e.sku,
            added_pcs: entryPieces(e, product),
          };
        })
        .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.id).localeCompare(String(a.id))),
    [stockEntries.data, productBySku, dateFrom, dateTo],
  );

  /** Position of each visible restock row in the unfiltered collection, so the
   *  table's local index can be translated before writing. */
  const stockEntryIndexMap = useMemo(
    () => stockEntryRows.map((row) => stockEntries.data.findIndex((e) => e.id === row.id)),
    [stockEntryRows, stockEntries.data],
  );

  const stockAdded = stockEntryRows.reduce((s, e) => s + (Number(e.added_pcs) || 0), 0);

  /** Build the persisted record from a form draft, or explain why it can't be
   *  saved. `allowancePcs` is stock this same record already added (an edit
   *  reverses its old quantity before re-applying the new one). */
  const buildStockEntry = (
    row: Record<string, any>,
  ): { record: StockEntry; pcs: number } | null => {
    const product = productBySku[row.sku];
    if (!product) {
      toast.error("Choose a product to restock.");
      return null;
    }
    const unit: StockUnit = isCartonProduct(product) && row.unit_type === "Carton" ? "Carton" : "PCS";
    const quantity = Math.max(0, Math.floor(Number(row.quantity) || 0));
    const pcs = unitToPieces(product, quantity, unit);
    if (pcs <= 0) {
      toast.error("Restock quantity must be at least 1.");
      return null;
    }
    const record: StockEntry = {
      id: row.id || nextNumericId(stockEntries.data, "id", "STK-", 5),
      date: row.date || todayISO(),
      sku: product.sku,
      productName: product.name,
      quantity,
      unit_type: unit,
      pcs_per_carton: pcsPerCarton(product),
      added_pcs: pcs,
      source: (row.source || "Purchase") as StockEntry["source"],
      note: row.note || "",
      addedBy: row.addedBy || user?.name || "",
    };
    return { record, pcs };
  };

  const handleStockEntryCreate = (row: any) => {
    const built = buildStockEntry(row);
    if (!built) return;
    stockEntries.add(built.record);
    adjustStock(built.record.sku, built.pcs);
    toast.success(
      `${formatPieces(productBySku[built.record.sku], built.pcs)} added to ${built.record.productName} — good stock updated.`,
    );
  };

  const handleStockEntryUpdate = (localIdx: number, row: any) => {
    const idx = stockEntryIndexMap[localIdx];
    const prev = stockEntries.data[idx];
    if (!prev) return;
    const prevPcs = entryPieces(prev, productBySku[prev.sku]);
    const sameSku = prev.sku === row.sku;
    const built = buildStockEntry({ ...row, id: prev.id });
    if (!built) return;
    stockEntries.update(idx, built.record);
    if (sameSku) {
      // One net move, so the product is patched once instead of twice.
      adjustStock(prev.sku, built.pcs - prevPcs);
    } else {
      adjustStock(prev.sku, -prevPcs); // take back the old product's addition
      adjustStock(built.record.sku, built.pcs);
    }
  };

  const handleStockEntryDelete = (localIdx: number) => {
    const idx = stockEntryIndexMap[localIdx];
    const rec = stockEntries.data[idx];
    if (!rec) return;
    const pcs = entryPieces(rec, productBySku[rec.sku]);
    stockEntries.remove(idx);
    adjustStock(rec.sku, -pcs); // reversing a restock takes the goods back out
    toast.success(`${formatPieces(productBySku[rec.sku], pcs)} removed from good stock.`);
  };

  /** "PRD-001 — Mango Juice · 3 ctn + 4 pcs in stock" */
  const productOptions: FieldOption[] = useMemo(
    () =>
      [...data]
        .sort((a, b) => a.sku.localeCompare(b.sku))
        .map((p) => ({
          value: p.sku,
          label: `${p.sku} — ${p.name} · ${formatPieces(p, stockPieces(p))} in stock`,
        })),
    [data],
  );

  const damageFields: FieldDef[] = useMemo(
    () => [
      { key: "id", label: "Ref", auto: true },
      { key: "date", label: "Date", type: "date", required: true },
      {
        key: "sku",
        label: "Product",
        type: "select",
        options: productOptions,
        required: true,
        hint: "Pick the damaged product — its good stock is reduced automatically.",
        render: (v, row) => (
          <span className="inline-flex flex-col">
            <span className="font-medium">{row.productName || v}</span>
            <span className="text-[11px] text-muted-foreground">{v}</span>
          </span>
        ),
      },
      {
        key: "unit_type",
        label: "Unit",
        type: "select",
        options: ["Carton", "PCS"],
        required: true,
        showInForm: (d) => isCartonProduct(productBySku[d.sku]),
        hint: "Whole cartons, or loose pieces.",
      },
      {
        key: "quantity",
        label: "Damaged Qty",
        type: "number",
        required: true,
        hint: "How much of it is damaged.",
        render: (v, row) => (
          <span className="font-semibold text-destructive">
            {Number(v || 0).toLocaleString()} {row.unit_type === "Carton" ? "Carton(s)" : "PCS"}
          </span>
        ),
      },
      {
        key: "damaged_pcs",
        label: "Off Stock",
        auto: true,
        render: (_v, row) => formatPieces(productBySku[row.sku], recordPieces(row, productBySku[row.sku])),
      },
      { key: "reason", label: "Reason", type: "select", options: DAMAGE_REASONS, required: true },
      {
        key: "loss_value",
        label: "Loss Value (৳)",
        auto: true,
        render: (v) => <span className="font-semibold text-destructive">{money(Number(v || 0))}</span>,
      },
      { key: "reportedBy", label: "Reported By", auto: true, render: (v) => v || "—" },
      { key: "note", label: "Note", type: "textarea", render: (v) => v || "—" },
    ],
    [productOptions, productBySku],
  );

  /** Keep the unit and the live loss estimate in step with the chosen product. */
  const deriveDamageDraft = (draft: Record<string, any>, key: string) => {
    const patch: Record<string, any> = {};
    const product = productBySku[draft.sku];
    if (key === "sku") {
      patch.productName = product?.name || "";
      patch.unit_type = isCartonProduct(product) ? "Carton" : "PCS";
    }
    const unit: StockUnit =
      isCartonProduct(product) && (patch.unit_type ?? draft.unit_type) === "Carton" ? "Carton" : "PCS";
    const pcs = unitToPieces(product, draft.quantity, unit);
    patch.pcs_per_carton = pcsPerCarton(product);
    patch.damaged_pcs = pcs;
    patch.loss_value = round2(pcs * piecePrice(product));
    return patch;
  };

  const stockEntryFields: FieldDef[] = useMemo(
    () => [
      { key: "id", label: "Ref", auto: true },
      { key: "date", label: "Date", type: "date", required: true },
      {
        key: "sku",
        label: "Product",
        type: "search-select",
        options: productOptions,
        required: true,
        placeholder: "Search by SKU or name…",
        hint: "Find the product by its SKU (code) or name — its good stock is increased automatically.",
        render: (v, row) => (
          <span className="inline-flex flex-col">
            <span className="font-medium">{row.productName || v}</span>
            <span className="text-[11px] text-muted-foreground">{v}</span>
          </span>
        ),
      },
      {
        key: "unit_type",
        label: "Unit",
        type: "select",
        options: ["Carton", "PCS"],
        required: true,
        showInForm: (d) => isCartonProduct(productBySku[d.sku]),
        hint: "Whole cartons, or loose pieces.",
      },
      {
        key: "quantity",
        label: "Restock Qty",
        type: "number",
        required: true,
        hint: "How much is being added.",
        render: (v, row) => (
          <span className="font-semibold text-[var(--success)]">
            +{Number(v || 0).toLocaleString()} {row.unit_type === "Carton" ? "Carton(s)" : "PCS"}
          </span>
        ),
      },
      {
        key: "added_pcs",
        label: "Added to Stock",
        auto: true,
        render: (_v, row) => formatPieces(productBySku[row.sku], entryPieces(row, productBySku[row.sku])),
      },
      { key: "source", label: "Source", type: "select", options: STOCK_SOURCES, required: true },
      { key: "addedBy", label: "Added By", auto: true, render: (v) => v || "—" },
      { key: "note", label: "Note", type: "textarea", render: (v) => v || "—" },
    ],
    [productOptions, productBySku],
  );

  /** Keep the unit and the live added-pieces estimate in step with the chosen product. */
  const deriveStockEntryDraft = (draft: Record<string, any>, key: string) => {
    const patch: Record<string, any> = {};
    const product = productBySku[draft.sku];
    if (key === "sku") {
      patch.productName = product?.name || "";
      patch.unit_type = isCartonProduct(product) ? "Carton" : "PCS";
    }
    const unit: StockUnit =
      isCartonProduct(product) && (patch.unit_type ?? draft.unit_type) === "Carton" ? "Carton" : "PCS";
    const pcs = unitToPieces(product, draft.quantity, unit);
    patch.pcs_per_carton = pcsPerCarton(product);
    patch.added_pcs = pcs;
    return patch;
  };

  const stockRows = useMemo(() => {
    const rows: Array<Record<string, any>> = [];
    for (const p of filteredData) {
      rows.push({ ...p, rowType: "Good", quantity: stockPieces(p) });
      const dmg = damagedBySku[p.sku];
      if (dmg && dmg.pcs > 0) {
        // Show the write-off in the same carton + loose-piece shape as the row above it.
        const { cartons, extraPcs } = splitPieces(p, dmg.pcs);
        rows.push({
          ...p,
          rowType: "Damaged",
          cartons,
          extra_pcs: extraPcs,
          quantity: dmg.pcs,
          lossValue: dmg.lossValue,
        });
      }
    }
    return rows;
  }, [filteredData, damagedBySku]);

  const stockIndexMap = useMemo(
    () => stockRows.map((row) => data.findIndex((p) => p.sku === row.sku)),
    [stockRows, data],
  );

  // Display-only fields for the stock table
  const stockFields: FieldDef[] = useMemo(
    () => [
      {
        key: "name",
        label: "Product",
        render: (v, row) => (
          <span className="inline-flex items-center gap-2">
            <span className="font-medium">{v}</span>
            <Pill tone={row.rowType === "Damaged" ? "danger" : "success"}>{row.rowType}</Pill>
          </span>
        ),
      },
      { key: "sku", label: "SKU" },
      { key: "category", label: "Category" },
      { key: "brand", label: "Brand" },
      {
        key: "cartons",
        label: "Stock (Carton)",
        render: (v, row) => {
          const n = Number(v || 0);
          return row.rowType === "Damaged" ? (
            <span className="font-semibold text-destructive">{n}</span>
          ) : (
            <span className="font-semibold">{n}</span>
          );
        },
      },
      {
        key: "extra_pcs",
        label: "Extra PCS",
        render: (v, row) => {
          const n = Number(v || 0);
          return row.rowType === "Damaged" ? (
            <span className="font-semibold text-destructive">{n}</span>
          ) : (
            n
          );
        },
      },
      {
        key: "cartonPrice",
        label: "Carton Price (৳)",
        render: (v) => `৳ ${Number(v || 0).toLocaleString()}`,
      },
      {
        key: "pcs_per_carton",
        label: "PCS/Carton",
        render: (v) => Number(v || 0),
      },
      {
        key: "totalPrice",
        label: "Total Price (৳)",
        render: (_v, row) => {
          if (row.rowType === "Damaged") {
            return <span className="font-semibold text-destructive">− {money(Number(row.lossValue || 0))}</span>;
          }
          const cartonPrice = Number(row.cartonPrice) || 0;
          const cartons = Number(row.cartons) || 0;
          const pcsPerCtn = Number(row.pcs_per_carton) || 1;
          const pricePerPcs = cartonPrice / pcsPerCtn;
          const extraPcs = Number(row.extra_pcs) || 0;
          const total = cartons * cartonPrice + extraPcs * pricePerPcs;
          return <span className="font-semibold">৳ {total.toLocaleString()}</span>;
        },
      },
      { key: "expiry", label: "Expiry", render: (v, row) => (row.rowType === "Damaged" ? "—" : v || "—") },
    ],
    [],
  );

  const handleUpdateStockRow = (localIdx: number, row: Record<string, any>) => {
    const { rowType, quantity, lossValue, ...clean } = row;
    update(stockIndexMap[localIdx], clean as any);
  };
  const handleDeleteStockRow = (localIdx: number) => remove(stockIndexMap[localIdx]);

  const analytics = useAnalyticsDetail();
  const productColumns = [
    { key: "sku", label: "SKU" },
    { key: "name", label: "Product Name" },
    { key: "segment", label: "Segment", render: (r: any) => r.segment || "—" },
    { key: "category", label: "Category" },
    { key: "brand", label: "Brand" },
    { key: "cartons", label: "Cartons", align: "right" as const },
    { key: "cartonPrice", label: "Carton Price (৳)", align: "right" as const, render: (r: any) => `৳ ${Number(r.cartonPrice || 0).toLocaleString()}` },
    { key: "expiry", label: "Expiry", render: (r: any) => r.expiry || "—" },
  ];
  const damageColumns = [
    { key: "id", label: "Ref" },
    { key: "date", label: "Date" },
    { key: "sku", label: "SKU" },
    { key: "productName", label: "Product" },
    { key: "quantity", label: "Qty", align: "right" as const, render: (r: any) => `${Number(r.quantity || 0).toLocaleString()} ${r.unit_type === "Carton" ? "ctn" : "pcs"}` },
    { key: "damaged_pcs", label: "Off Stock", align: "right" as const, render: (r: any) => formatPieces(productBySku[r.sku], recordPieces(r, productBySku[r.sku])) },
    { key: "reason", label: "Reason" },
    { key: "loss_value", label: "Loss (৳)", align: "right" as const, render: (r: any) => money(Number(r.loss_value || 0)) },
  ];
  const stockEntryColumns = [
    { key: "id", label: "Ref" },
    { key: "date", label: "Date" },
    { key: "sku", label: "SKU" },
    { key: "productName", label: "Product" },
    { key: "quantity", label: "Qty", align: "right" as const, render: (r: any) => `${Number(r.quantity || 0).toLocaleString()} ${r.unit_type === "Carton" ? "ctn" : "pcs"}` },
    { key: "added_pcs", label: "Added to Stock", align: "right" as const, render: (r: any) => formatPieces(productBySku[r.sku], entryPieces(r, productBySku[r.sku])) },
    { key: "source", label: "Source" },
  ];

  // Form fields for CRUD operations - CARTON BASED
  const fields: FieldDef[] = useMemo(() => {
    const brands = Array.from(new Set([...settingsBrands, ...distinct(data, "brand")])).sort();
    const categories = Array.from(
      new Set([...settingsCategories, ...distinct(data, "category")]),
    ).sort();
    const segments = Array.from(
      new Set([...settingsSegments, ...distinct(data, "segment")]),
    ).sort();
    return [
      {
        key: "sku",
        label: "SKU",
        hint: "Auto-suggested — type your own if you prefer. If this SKU or the product name matches an existing product, the quantity you enter is added to its stock instead of creating a duplicate.",
        // Changing an EXISTING product's SKU isn't supported (it's the row's
        // identity, referenced by sales/stock/damage records) — shown in the
        // table always, but only editable while creating. Same pattern as
        // Dealer Code on the Shops page.
        showInForm: (_draft, isEditing) => !isEditing,
      },
      {
        key: "image",
        label: "Image",
        type: "image",
        render: (v, row) => <ProductImage image={v} name={row.name} className="size-10" />,
      },
      { key: "name", label: "Product Name", required: true },
      { key: "segment", label: "Segment", type: "select", options: segments },
      { key: "category", label: "Category", type: "select", options: categories, required: true },
      { key: "brand", label: "Brand", type: "select", options: brands, required: true },
      { key: "unit_type", label: "Unit Type", type: "select", options: ["PCS", "Carton"], required: true },

      // CARTON-BASED FIELDS - Main Stock Management
      {
        key: "cartons",
        label: "Stock (Carton)",
        type: "number",
        required: true,
        showInForm: (d) => d.unit_type === "Carton",
        hint: "Number of cartons in stock",
      },
      {
        key: "pcs_per_carton",
        label: "PCS per Carton",
        type: "number",
        required: true,
        showInForm: (d) => d.unit_type === "Carton",
        hint: "Pieces contained in each carton",
      },
      {
        key: "extra_pcs",
        label: "Extra PCS",
        type: "number",
        showInForm: (d) => d.unit_type === "Carton",
        hint: "Additional loose pieces outside cartons",
      },
      {
        key: "cartonPrice",
        label: "Carton Price (৳)",
        type: "number",
        required: true,
        step: "0.01",
        showInForm: (d) => d.unit_type === "Carton",
        hint: "Price per carton",
      },

      // FOR PCS UNIT TYPE — typed directly only for a PCS product (there's no
      // carton to derive them from there). But the table column shows every
      // row, Carton products included, where the raw `pieces`/`price` fields
      // are simply unset (0) — so the column renders the *computed* value via
      // stockPieces()/piecePrice() instead of the raw field, same numbers
      // Damage Entry and Restock Entry already use. The form input (shown
      // only for PCS products) is unaffected — it still edits the raw field.
      {
        key: "pieces",
        label: "Stock (Pieces)",
        type: "number",
        required: true,
        showInForm: (d) => d.unit_type !== "Carton",
        hint: "Number of individual pieces in stock.",
        render: (_v, row) => formatPieces(row, stockPieces(row)),
      },
      {
        key: "price",
        label: "Price per Piece (৳)",
        type: "number",
        required: true,
        step: "0.01",
        showInForm: (d) => d.unit_type !== "Carton",
        hint: "Selling price for one piece. There's no carton for this product, so this is entered directly rather than calculated.",
        render: (_v, row) => `৳ ${piecePrice(row).toLocaleString(undefined, { maximumFractionDigits: 2 })}`,
      },

      // AUTO-CALCULATED FIELDS
      {
        key: "total_pcs",
        label: "Stock (Carton | PCS)",
        auto: true,
        // Both units together, never decimal cartons — see formatPieces.
        render: (_v, row) => {
          if (row.unit_type === "Carton") {
            const tp = (Number(row.cartons) || 0) * (Number(row.pcs_per_carton) || 1) + (Number(row.extra_pcs) || 0);
            return <span className="font-semibold whitespace-nowrap">{formatPieces(row, tp)}</span>;
          }
          return <span className="whitespace-nowrap">{formatPieces(row, Number(row.pieces) || 0)}</span>;
        },
      },

      {
        key: "totalPrice",
        label: "Total Price (৳)",
        auto: true,
        render: (_v, row) => {
          if (row.unit_type === "Carton") {
            const cartonPrice = Number(row.cartonPrice) || 0;
            const cartons = Number(row.cartons) || 0;
            const pcsPerCtn = Number(row.pcs_per_carton) || 1;
            const pricePerPcs = cartonPrice / pcsPerCtn;
            const extraPcs = Number(row.extra_pcs) || 0;
            const total = cartons * cartonPrice + extraPcs * pricePerPcs;
            return <span className="font-semibold">৳ {total.toLocaleString()}</span>;
          }
          return `৳ ${((Number(row.price) || 0) * (Number(row.pieces) || 0)).toLocaleString()}`;
        },
      },

      { key: "expiry", label: "Expiry", type: "date" },
      { key: "status", label: "Status", type: "select", options: ["OK", "Out"], required: true },
    ];
  }, [settingsBrands, settingsCategories, settingsSegments, data]);

  const handleCreate = async (row: any) => {
    const typedSku = String(row.sku || "").trim();
    const typedName = String(row.name || "").trim().toLowerCase();
    // "Add" with a SKU or name that already matches an existing product is
    // treated as a restock, not a new product — the entered quantity is
    // added onto the existing row's stock instead of creating a duplicate
    // listing for the same item.
    const existingIdx = data.findIndex(
      (p: any) => (typedSku && p.sku === typedSku) || (typedName && String(p.name).trim().toLowerCase() === typedName),
    );
    if (existingIdx !== -1) {
      const existing: any = data[existingIdx];
      const merged = {
        ...existing,
        cartons: (Number(existing.cartons) || 0) + (Number(row.cartons) || 0),
        pieces: (Number(existing.pieces) || 0) + (Number(row.pieces) || 0),
        extra_pcs: (Number(existing.extra_pcs) || 0) + (Number(row.extra_pcs) || 0),
      };
      merged.stock = merged.unit_type === "Carton" ? merged.cartons : merged.pieces;
      toast.success(`Matched existing product "${existing.name}" (${existing.sku}) — added to its stock instead of creating a duplicate.`);
      return update(existingIdx, merged);
    }
    const newRow = {
      ...row,
      sku: typedSku || nextNumericId(data, "sku", "PRD-", 3),
      stock: row.unit_type === "Carton" ? (Number(row.cartons) || 0) : (Number(row.pieces) || 0),
    };
    return add(newRow);
  };

  const handleUpdate = (idx: number, row: any) => {
    const updatedRow = {
      ...row,
      stock: row.unit_type === "Carton" ? (Number(row.cartons) || 0) : (Number(row.pieces) || 0),
    };
    return update(idx, updatedRow);
  };

  return (
    <AppShell
      title="Products & Stock"
      subtitle={`${filteredData.length} products · ${totalCartons.toLocaleString()} cartons · Total Value: ৳ ${totalValue.toLocaleString()}`}
      actions={<ImportExportBar module="products" />}
    >
      {/* Filters and Stats */}
      <div className="mb-6 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-4">
          <StatCard
            label="Total Products"
            value={filteredData.length}
            tone="default"
            icon={<Package className="size-5" />}
            onClick={() =>
              analytics.open({ title: "Total Products", description: `${filteredData.length} product(s)`, columns: productColumns, rows: filteredData, filename: "products-total" })
            }
          />
          <StatCard
            label="Stock in Cartons"
            value={totalCartons.toLocaleString()}
            tone="success"
            icon={<Wallet className="size-5" />}
            onClick={() =>
              analytics.open({ title: "Stock in Cartons", description: `${totalCartons.toLocaleString()} carton(s) across ${filteredData.length} product(s)`, columns: productColumns, rows: filteredData, filename: "products-stock-cartons" })
            }
          />
          <StatCard
            label="Total Value"
            value={`৳ ${totalValue.toLocaleString()}`}
            tone="info"
            icon={<BadgeDollarSign className="size-5" />}
            onClick={() =>
              analytics.open({ title: "Total Value", description: `৳ ${totalValue.toLocaleString()} across ${filteredData.length} product(s)`, columns: productColumns, rows: filteredData, filename: "products-total-value" })
            }
          />
          <StatCard
            label="Out of Stock"
            value={outOfStock}
            tone={outOfStock > 0 ? "danger" : "success"}
            icon={<PackageX className="size-5" />}
            onClick={() =>
              analytics.open({ title: "Out of Stock", description: `${outOfStock} product(s)`, columns: productColumns, rows: filteredData.filter((p) => stockPieces(p) <= 0), filename: "products-out-of-stock", emptyHint: "No products are out of stock." })
            }
          />
          <StatCard
            label="Damage Loss"
            value={money(damageLoss)}
            tone={damageLoss > 0 ? "danger" : "success"}
            icon={<TriangleAlert className="size-5" />}
            onClick={() =>
              analytics.open({ title: "Damage & Write-offs", description: `${damageRows.length} entr${damageRows.length === 1 ? "y" : "ies"} · ${money(damageLoss)} written off`, columns: damageColumns, rows: damageRows, filename: "products-damage", emptyHint: "No damage has been recorded." })
            }
          />
          <StatCard
            label="Stock Added"
            value={formatPieces(undefined, stockAdded)}
            tone="success"
            icon={<PackagePlus className="size-5" />}
            onClick={() =>
              analytics.open({ title: "Restock Entries", description: `${stockEntryRows.length} entr${stockEntryRows.length === 1 ? "y" : "ies"} · ${formatPieces(undefined, stockAdded)} added`, columns: stockEntryColumns, rows: stockEntryRows, filename: "products-restock", emptyHint: "No restocks have been recorded." })
            }
          />
        </div>

        <DateRangeFilter
          dateFrom={dateFrom}
          dateTo={dateTo}
          onDateFromChange={setDateFrom}
          onDateToChange={setDateTo}
          onClear={clearFilters}
          hasFilter={hasFilter}
        />
      </div>

      {/* Products CRUD Table */}
      <div className="mb-8">
        <h2 className="mb-4 text-lg font-semibold">Products Inventory</h2>
        <CrudTable
          module="products"
          rows={filteredData}
          fields={fields}
          onCreate={handleCreate}
          onUpdate={handleUpdate}
          onDelete={remove}
          generateAuto={() => ({ sku: nextNumericId(data, "sku", "PRD-", 3) })}
          searchKeys={["sku", "name", "category", "brand"]}
          initialQuery={focus}
          newRowDefaults={{
            unit_type: "Carton",
            pcs_per_carton: 12,
            cartons: 0,
            extra_pcs: 0,
            cartonPrice: 0,
            status: "OK",
          } as any}
        />
      </div>

      {/* Restock entry — each row credits the product's good stock. */}
      <div className="mb-8">
        <h2 className="text-lg font-semibold">Restock Entry</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Pick the product, choose Carton or PCS, and how many. Saving it adds that amount to good
          stock straight away, converting cartons to pieces automatically; editing or deleting an
          entry reverses the difference.
        </p>
        <CrudTable
          module="products"
          rows={stockEntryRows}
          fields={stockEntryFields}
          onCreate={handleStockEntryCreate}
          onUpdate={handleStockEntryUpdate}
          onDelete={handleStockEntryDelete}
          deriveDraft={deriveStockEntryDraft}
          searchKeys={["id", "sku", "productName", "source", "note", "addedBy"]}
          emptyHint="No restocks recorded yet. Use “New” to add cartons or pieces to a product."
          newRowDefaults={{
            date: todayISO(),
            unit_type: "Carton",
            quantity: 1,
            source: "Purchase",
            note: "",
          } as any}
        />
      </div>

      {/* Damage / write-off entry — each row debits the product's good stock. */}
      <div className="mb-8">
        <h2 className="text-lg font-semibold">Damage Entry</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Pick the damaged product and the quantity. Saving it takes that amount out of good
          stock straight away; editing or deleting an entry puts the difference back.
        </p>
        <CrudTable
          module="products"
          rows={damageRows}
          fields={damageFields}
          onCreate={handleDamageCreate}
          onUpdate={handleDamageUpdate}
          onDelete={handleDamageDelete}
          deriveDraft={deriveDamageDraft}
          searchKeys={["id", "sku", "productName", "reason", "note", "reportedBy"]}
          emptyHint="No damage recorded yet. Use “New” to write off damaged stock."
          newRowDefaults={{
            date: todayISO(),
            unit_type: "Carton",
            quantity: 1,
            reason: "Damaged",
            note: "",
          } as any}
        />
      </div>

      {/* Stock Summary Table (Read-only) */}
      <div>
        <h2 className="mb-4 text-lg font-semibold">Stock Summary</h2>
        <CrudTable
          module="products-stock"
          rows={stockRows}
          fields={stockFields}
          onUpdate={handleUpdateStockRow}
          onDelete={handleDeleteStockRow}
          searchKeys={["sku", "name", "category", "brand"]}
          canEditRow={(row) => row.rowType === "Good"}
          canDeleteRow={(row) => row.rowType === "Good"}
        />
      </div>

      <AnalyticsDetailModal detail={analytics.detail} onClose={analytics.close} />
    </AppShell>
  );
}
