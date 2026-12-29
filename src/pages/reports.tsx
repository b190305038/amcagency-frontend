import { useMemo, useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { Download, Search, ChevronLeft, ChevronRight, FileSpreadsheet } from "lucide-react";
import { usePageTitle } from "@/lib/use-page-title";
import { AppShell, StatCard, Pill, statusTone } from "@/components/app-shell";
import { useCollection, COLLECTIONS } from "@/lib/store";
import { useAuth, roleLabel, isApprover } from "@/lib/auth";
import { invoicePaidInfo, shopOutstanding } from "@/lib/finance";
import { stockStatus } from "@/lib/utils";
import { stockPieces, piecePrice, formatPieces } from "@/lib/stock";
import {
  ReportFilters,
  defaultFilterValue,
  rangeOf,
  type ReportFilterValue,
  type ExtraFilter,
} from "@/components/report-filters";
import {
  shopGeoIndex,
  geoMatches,
  inRange,
  ageDays,
  ageBucket,
  money,
  num,
  pct,
  exportRowsCSV,
  type ColumnDef,
  type DateRange,
  type GeoFilter,
  type Geo,
} from "@/lib/reporting";
import type {
  SalesOrder,
  Shop,
  Product,
  Payment,
  LedgerEntry,
  Offer,
  OfferAccrual,
  AttendanceRow,
  Salesman,
} from "@/lib/types";

type Ctx = {
  sales: SalesOrder[];
  shops: Shop[];
  products: Product[];
  payments: Payment[];
  ledger: LedgerEntry[];
  offers: Offer[];
  accruals: OfferAccrual[];
  attendance: AttendanceRow[];
  salesmen: Salesman[];
  geoIndex: Map<string, Geo>;
  employeesAll: any[];
};

type F = { range: DateRange; geo: GeoFilter; extra: Record<string, string> };
type Kpi = { label: string; value: string; tone?: "default" | "success" | "danger" | "warning" };

type Report = {
  id: string;
  group: string;
  name: string;
  desc: string;
  date: boolean;
  geo: boolean;
  extras?: (ctx: Ctx) => ExtraFilter[];
  columns: ColumnDef<any>[];
  build: (ctx: Ctx, f: F) => any[];
  kpis?: (rows: any[], ctx: Ctx) => Kpi[];
};

const distinctVals = (arr: (string | undefined)[]) =>
  Array.from(new Set(arr.map((x) => String(x ?? "").trim()).filter(Boolean))).sort();

// Shared column builders
const col = (key: string, label: string, value: (r: any) => any): ColumnDef<any> => ({
  key,
  label,
  value,
  csv: (r) => value(r) as string | number,
});
const moneyCol = (key: string, label: string, value: (r: any) => number): ColumnDef<any> => ({
  key,
  label,
  align: "right",
  render: (r) => money(value(r)),
  value: (r) => value(r),
  csv: (r) => Math.round(value(r)),
});
const numCol = (key: string, label: string, value: (r: any) => number): ColumnDef<any> => ({
  key,
  label,
  align: "right",
  render: (r) => num(value(r)),
  value: (r) => value(r),
  csv: (r) => value(r),
});
// Stock in both units ("100 Cartons + 5 PCS | 1,205 PCS"); sorts/exports by pieces.
const stockCol = (key: string, label: string): ColumnDef<any> => ({
  key,
  label,
  align: "right",
  render: (r) => formatPieces(r, r[key]),
  value: (r) => r[key],
  csv: (r) => formatPieces(r, r[key]),
});
const statusCol = (key: string, label: string, value: (r: any) => string): ColumnDef<any> => ({
  key,
  label,
  render: (r) => <Pill tone={statusTone(value(r))}>{value(r)}</Pill>,
  value,
  csv: value,
});

// Filter secondary-sales invoices by date + geography + extras.
function filterSales(ctx: Ctx, f: F) {
  return ctx.sales.filter((s) => {
    if (!inRange(s.date, f.range)) return false;
    if (!geoMatches(ctx.geoIndex.get(s.shop), f.geo)) return false;
    if (f.extra.sr && s.sr !== f.extra.sr) return false;
    if (f.extra.status && invoicePaidInfo(s, ctx.payments).status !== f.extra.status) return false;
    return true;
  });
}

const REPORTS: Report[] = [
  // ---------------- Sales & Dealer ----------------
  {
    id: "secondary-register",
    group: "Sales & Dealer",
    name: "Secondary Sales Register",
    desc: "Every invoice (distributor→retailer) with paid/due/status. Filter by date, zone, officer, status.",
    date: true,
    geo: true,
    extras: (ctx) => [
      { key: "sr", label: "Officer", options: distinctVals(ctx.sales.map((s) => s.sr)) },
      { key: "status", label: "Status", options: ["Paid", "Partial", "Due"] },
    ],
    columns: [
      col("date", "Date", (r) => r.date),
      col("id", "Invoice #", (r) => r.id),
      col("shop", "Dealer", (r) => r.shop),
      col("zone", "Zone", (r) => r.zone),
      col("district", "District", (r) => r.district),
      col("sr", "Officer", (r) => r.sr),
      numCol("items", "Items", (r) => r.items),
      moneyCol("amount", "Amount", (r) => r.amount),
      moneyCol("paid", "Paid", (r) => r.paid),
      moneyCol("due", "Due", (r) => r.due),
      statusCol("status", "Status", (r) => r.status),
    ],
    build: (ctx, f) =>
      filterSales(ctx, f).map((s) => {
        const g = ctx.geoIndex.get(s.shop);
        const info = invoicePaidInfo(s, ctx.payments);
        return { ...s, zone: g?.zone ?? "—", district: g?.district ?? "—", paid: info.paid, due: info.due, status: info.status };
      }),
    kpis: (rows) => [
      { label: "Invoices", value: num(rows.length) },
      { label: "Sales Value", value: money(rows.reduce((s, r) => s + r.amount, 0)) },
      { label: "Outstanding", value: money(rows.reduce((s, r) => s + r.due, 0)), tone: "danger" },
    ],
  },
  {
    id: "sales-by-officer",
    group: "Sales & Dealer",
    name: "Sales by Sales Officer",
    desc: "Value, invoices and average order value per field officer.",
    date: true,
    geo: true,
    columns: [
      col("designation", "Designation", (r) => r.designation),
      col("sr", "Sales Officer", (r) => r.sr),
      numCol("invoices", "Invoices", (r) => r.invoices),
      numCol("items", "Items", (r) => r.items),
      moneyCol("value", "Value", (r) => r.value),
      moneyCol("aov", "Avg Order", (r) => r.aov),
    ],
    build: (ctx, f) => {
      const acc: Record<string, any> = {};
      for (const s of filterSales(ctx, f)) {
        (acc[s.sr] ??= { sr: s.sr, invoices: 0, items: 0, value: 0 });
        acc[s.sr].invoices += 1;
        acc[s.sr].items += s.items || 0;
        acc[s.sr].value += s.amount || 0;
      }
      // Append the designation so it's clear which role this row is — `sr`
      // is a free-text name snapshot, not an Employee FK.
      return Object.values(acc)
        .map((r: any) => {
          const emp = ctx.employeesAll.find((e: any) => e.name === r.sr);
          return { ...r, designation: emp ? roleLabel(emp.designation) : "—", aov: r.invoices ? r.value / r.invoices : 0 };
        })
        .sort((a: any, b: any) => b.value - a.value);
    },
    kpis: (rows) => [
      { label: "Officers", value: num(rows.length) },
      { label: "Total Value", value: money(rows.reduce((s, r) => s + r.value, 0)) },
    ],
  },
  {
    id: "sales-by-outlet",
    group: "Sales & Dealer",
    name: "Sales by Dealer",
    desc: "Sales value and current due per dealer in the selected period and zone.",
    date: true,
    geo: true,
    columns: [
      col("shop", "Dealer", (r) => r.shop),
      col("zone", "Zone", (r) => r.zone),
      col("district", "District", (r) => r.district),
      numCol("invoices", "Invoices", (r) => r.invoices),
      moneyCol("value", "Value", (r) => r.value),
      moneyCol("due", "Period Due", (r) => r.due),
    ],
    build: (ctx, f) => {
      const acc: Record<string, any> = {};
      for (const s of filterSales(ctx, f)) {
        const g = ctx.geoIndex.get(s.shop);
        (acc[s.shop] ??= { shop: s.shop, zone: g?.zone ?? "—", district: g?.district ?? "—", invoices: 0, value: 0, due: 0 });
        acc[s.shop].invoices += 1;
        acc[s.shop].value += s.amount || 0;
        acc[s.shop].due += invoicePaidInfo(s, ctx.payments).due;
      }
      return Object.values(acc).sort((a: any, b: any) => b.value - a.value);
    },
    kpis: (rows) => [
      { label: "Dealers Billed", value: num(rows.length) },
      { label: "Value", value: money(rows.reduce((s, r) => s + r.value, 0)) },
      { label: "Period Due", value: money(rows.reduce((s, r) => s + r.due, 0)), tone: "danger" },
    ],
  },
  {
    id: "sales-by-geo",
    group: "Sales & Dealer",
    name: "Sales by Zone / District",
    desc: "Geography roll-up of secondary sales.",
    date: true,
    geo: true,
    columns: [
      col("zone", "Zone", (r) => r.zone),
      col("district", "District", (r) => r.district),
      numCol("invoices", "Invoices", (r) => r.invoices),
      moneyCol("value", "Value", (r) => r.value),
    ],
    build: (ctx, f) => {
      const acc: Record<string, any> = {};
      for (const s of filterSales(ctx, f)) {
        const g = ctx.geoIndex.get(s.shop);
        const key = `${g?.zone ?? "—"}|${g?.district ?? "—"}`;
        (acc[key] ??= { zone: g?.zone ?? "—", district: g?.district ?? "—", invoices: 0, value: 0 });
        acc[key].invoices += 1;
        acc[key].value += s.amount || 0;
      }
      return Object.values(acc).sort((a: any, b: any) => b.value - a.value);
    },
    kpis: (rows) => [
      { label: "Segments", value: num(rows.length) },
      { label: "Value", value: money(rows.reduce((s, r) => s + r.value, 0)) },
    ],
  },
  {
    id: "outlet-productivity",
    group: "Sales & Dealer",
    name: "Dealer Productivity & Status",
    desc: "Active vs dormant dealers — billed (active) or not billed (dormant) in the selected period.",
    date: true,
    geo: true,
    columns: [
      col("shop", "Dealer", (r) => r.shop),
      col("zone", "Zone", (r) => r.zone),
      col("category", "Category", (r) => r.category),
      numCol("invoices", "Invoices", (r) => r.invoices),
      moneyCol("value", "Value", (r) => r.value),
      moneyCol("due", "Total Due", (r) => r.due),
      col("lastBill", "Last Bill", (r) => r.lastBill || "—"),
      statusCol("status", "Status", (r) => r.status),
    ],
    build: (ctx, f) =>
      ctx.shops
        .filter((sh) => geoMatches(ctx.geoIndex.get(sh.name), f.geo))
        .map((sh) => {
          const inv = ctx.sales.filter((s) => s.shop === sh.name && inRange(s.date, f.range));
          const value = inv.reduce((s, r) => s + (r.amount || 0), 0);
          const dates = inv.map((r) => r.date).sort();
          const lastBill = dates.length ? dates[dates.length - 1] : "";
          const g = ctx.geoIndex.get(sh.name);
          return {
            shop: sh.name,
            zone: g?.zone ?? "—",
            category: sh.category,
            invoices: inv.length,
            value,
            due: shopOutstanding(sh.name, ctx.sales, ctx.payments),
            lastBill,
            status: inv.length ? "Active" : "Dormant",
          };
        })
        .sort((a, b) => b.value - a.value),
    kpis: (rows) => [
      { label: "Dealers", value: num(rows.length) },
      { label: "Active", value: num(rows.filter((r) => r.status === "Active").length), tone: "success" },
      { label: "Dormant", value: num(rows.filter((r) => r.status === "Dormant").length), tone: "warning" },
    ],
  },

  // ---------------- Collection & Finance ----------------
  {
    id: "collection-register",
    group: "Collection & Finance",
    name: "Collection Register",
    desc: "Payments received by date, mode and dealer.",
    date: true,
    geo: true,
    extras: (ctx) => [{ key: "method", label: "Method", options: distinctVals(ctx.payments.map((p) => p.method)) }],
    columns: [
      col("date", "Date", (r) => r.date),
      col("id", "Receipt #", (r) => r.id),
      col("shop", "Dealer", (r) => r.shop),
      col("zone", "Zone", (r) => r.zone),
      col("method", "Method", (r) => r.method),
      col("txn", "Txn/Ref", (r) => r.txn || "—"),
      moneyCol("amount", "Amount", (r) => r.amount),
    ],
    build: (ctx, f) =>
      ctx.payments
        .filter(
          (p) =>
            inRange(p.date, f.range) &&
            geoMatches(ctx.geoIndex.get(p.shop), f.geo) &&
            (!f.extra.method || p.method === f.extra.method),
        )
        .map((p) => ({ ...p, zone: ctx.geoIndex.get(p.shop)?.zone ?? "—" }))
        .sort((a, b) => (a.date < b.date ? 1 : -1)),
    kpis: (rows) => [
      { label: "Receipts", value: num(rows.length) },
      { label: "Collected", value: money(rows.reduce((s, r) => s + r.amount, 0)), tone: "success" },
    ],
  },
  {
    id: "outstanding-ageing",
    group: "Collection & Finance",
    name: "Due Summary",
    desc: "Unpaid invoice balances bucketed 0–30 / 31–60 / 61–90 / 90+ days.",
    date: false,
    geo: true,
    extras: () => [{ key: "bucket", label: "Bucket", options: ["0-30", "31-60", "61-90", "90+"] }],
    columns: [
      col("id", "Invoice #", (r) => r.id),
      col("shop", "Dealer", (r) => r.shop),
      col("zone", "Zone", (r) => r.zone),
      col("invDate", "Inv Date", (r) => r.invDate),
      moneyCol("amount", "Amount", (r) => r.amount),
      moneyCol("paid", "Paid", (r) => r.paid),
      moneyCol("due", "Due", (r) => r.due),
      numCol("age", "Age (d)", (r) => r.age),
      statusCol("bucket", "Bucket", (r) => r.bucket),
    ],
    build: (ctx, f) =>
      ctx.sales
        .filter((s) => geoMatches(ctx.geoIndex.get(s.shop), f.geo))
        .map((s) => {
          const info = invoicePaidInfo(s, ctx.payments);
          const age = ageDays(s.date);
          return {
            id: s.id,
            shop: s.shop,
            zone: ctx.geoIndex.get(s.shop)?.zone ?? "—",
            invDate: s.date,
            amount: s.amount,
            paid: info.paid,
            due: info.due,
            age,
            bucket: ageBucket(age),
          };
        })
        .filter((r) => r.due > 0 && (!f.extra.bucket || r.bucket === f.extra.bucket))
        .sort((a, b) => b.due - a.due),
    kpis: (rows) => {
      const sum = (b: string) => rows.filter((r) => r.bucket === b).reduce((s, r) => s + r.due, 0);
      return [
        { label: "Total Due", value: money(rows.reduce((s, r) => s + r.due, 0)), tone: "danger" },
        { label: "0–30", value: money(sum("0-30")) },
        { label: "31–60", value: money(sum("31-60")), tone: "warning" },
        { label: "90+", value: money(sum("90+")), tone: "danger" },
      ];
    },
  },
  {
    id: "ledger-daybook",
    group: "Collection & Finance",
    name: "Ledger / Day-book",
    desc: "Account & Finance entries by date and account type.",
    date: true,
    geo: false,
    extras: (ctx) => [{ key: "type", label: "Type", options: distinctVals(ctx.ledger.map((l) => l.type)) }],
    columns: [
      col("date", "Date", (r) => r.date),
      col("account", "Account", (r) => r.account),
      col("type", "Type", (r) => r.type),
      moneyCol("debit", "Debit", (r) => r.debit),
      moneyCol("credit", "Credit", (r) => r.credit),
    ],
    build: (ctx, f) =>
      ctx.ledger
        .filter((l) => inRange(l.date, f.range) && (!f.extra.type || l.type === f.extra.type))
        .sort((a, b) => (a.date < b.date ? 1 : -1)),
    kpis: (rows) => [
      { label: "Entries", value: num(rows.length) },
      { label: "Total Debit", value: money(rows.reduce((s, r) => s + r.debit, 0)) },
      { label: "Total Credit", value: money(rows.reduce((s, r) => s + r.credit, 0)) },
    ],
  },

  // ---------------- Inventory & Product ----------------
  {
    id: "stock-on-hand",
    group: "Inventory & Product",
    name: "Floor Stock",
    desc: "Current inventory snapshot with stock value and status.",
    date: false,
    geo: false,
    extras: (ctx) => [{ key: "category", label: "Category", options: distinctVals(ctx.products.map((p) => p.category)) }],
    columns: [
      col("sku", "SKU", (r) => r.sku),
      col("name", "Product", (r) => r.name),
      col("category", "Category", (r) => r.category),
      col("brand", "Brand", (r) => r.brand),
      stockCol("stock", "Stock (Carton | PCS)"),
      statusCol("status", "Status", (r) => r.status),
      moneyCol("value", "Stock Value", (r) => r.value),
    ],
    build: (ctx, f) =>
      ctx.products
        .filter((p) => !f.extra.category || p.category === f.extra.category)
        .map((p) => {
          const stock = stockPieces(p);
          // Carton-tracked products price by the carton (cartonPrice), not
          // the generic `price` field — that one's only ever set for PCS
          // items, so it's 0/stale here and silently zeroed out the value
          // of every carton product's stock. piecePrice() resolves either
          // kind to a real per-piece figure.
          return { ...p, stock, status: stockStatus(stock), value: piecePrice(p) * stock };
        })
        .sort((a, b) => b.value - a.value),
    kpis: (rows) => [
      { label: "SKUs", value: num(rows.length) },
      { label: "Units", value: num(rows.reduce((s, r) => s + r.stock, 0)) },
      { label: "Stock Value", value: money(rows.reduce((s, r) => s + r.value, 0)) },
    ],
  },
  {
    id: "stock-out",
    group: "Inventory & Product",
    name: "Out of Stock",
    desc: "SKUs with no floor stock.",
    date: false,
    geo: false,
    columns: [
      col("sku", "SKU", (r) => r.sku),
      col("name", "Product", (r) => r.name),
      col("category", "Category", (r) => r.category),
      col("brand", "Brand", (r) => r.brand),
      stockCol("stock", "Stock (Carton | PCS)"),
      statusCol("status", "Status", (r) => r.status),
    ],
    build: (ctx) =>
      ctx.products
        .map((p) => ({ ...p, stock: stockPieces(p) }))
        .filter((p) => p.stock <= 0)
        .map((p) => ({ ...p, status: stockStatus(p.stock) }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    kpis: (rows) => [
      { label: "Out of Stock", value: num(rows.length), tone: "danger" },
    ],
  },
  {
    id: "near-expiry",
    group: "Inventory & Product",
    name: "Damage",
    desc: "SKUs expiring within 90 days, with value at risk.",
    date: false,
    geo: false,
    columns: [
      col("sku", "SKU", (r) => r.sku),
      col("name", "Product", (r) => r.name),
      col("expiry", "Expiry", (r) => r.expiry),
      numCol("days", "Days Left", (r) => r.days),
      stockCol("stock", "Stock (Carton | PCS)"),
      moneyCol("value", "Value at Risk", (r) => r.value),
    ],
    build: (ctx) => {
      const now = Date.now();
      return ctx.products
        .filter((p) => Boolean(p.expiry))
        .map((p) => {
          const stock = stockPieces(p);
          return { ...p, stock, days: Math.ceil((new Date(p.expiry!).getTime() - now) / 86400000), value: piecePrice(p) * stock };
        })
        .filter((p) => p.days <= 90)
        .sort((a, b) => a.days - b.days);
    },
    kpis: (rows) => [
      { label: "Damage SKUs", value: num(rows.length), tone: "warning" },
      { label: "Value at Risk", value: money(rows.reduce((s, r) => s + r.value, 0)), tone: "danger" },
    ],
  },
  {
    id: "sku-velocity",
    group: "Inventory & Product",
    name: "SKU Velocity",
    desc: "Quantity and value sold per SKU (from itemised invoices in the selected period/zone).",
    date: true,
    geo: true,
    columns: [
      col("sku", "SKU", (r) => r.sku),
      col("name", "Product", (r) => r.name),
      numCol("qty", "Qty Sold", (r) => r.qty),
      moneyCol("value", "Value Sold", (r) => r.value),
    ],
    build: (ctx, f) => {
      const acc: Record<string, any> = {};
      for (const s of filterSales(ctx, f)) {
        for (const l of s.lines ?? []) {
          (acc[l.sku] ??= { sku: l.sku, name: l.name, qty: 0, value: 0 });
          acc[l.sku].qty += l.qty || 0;
          acc[l.sku].value += (l.qty || 0) * (l.price || 0);
        }
      }
      return Object.values(acc).sort((a: any, b: any) => b.value - a.value);
    },
    kpis: (rows) => [
      { label: "SKUs Sold", value: num(rows.length) },
      { label: "Total Qty", value: num(rows.reduce((s, r) => s + r.qty, 0)) },
    ],
  },

  // ---------------- Field Force ----------------
  {
    id: "attendance",
    group: "Field Force",
    name: "Attendance Register",
    desc: "Daily attendance with check-in/out.",
    date: false,
    geo: false,
    extras: (ctx) => [{ key: "status", label: "Status", options: distinctVals(ctx.attendance.map((a) => a.status)) }],
    columns: [
      col("id", "Employee ID", (r) => r.id),
      col("name", "Name", (r) => r.name),
      col("in", "Check-in", (r) => r.in),
      col("out", "Check-out", (r) => r.out),
      statusCol("status", "Status", (r) => r.status),
    ],
    build: (ctx, f) => ctx.attendance.filter((a) => !f.extra.status || a.status === f.extra.status),
    kpis: (rows) => [
      { label: "Roster", value: num(rows.length) },
      { label: "Present", value: num(rows.filter((r) => r.status === "Present").length), tone: "success" },
      { label: "Absent", value: num(rows.filter((r) => r.status === "Absent").length), tone: "danger" },
    ],
  },

  // ---------------- Scheme & Target ----------------
  {
    id: "scheme-catalog",
    group: "Scheme & Target",
    name: "Scheme Catalog & Utilization",
    desc: "All trade offers with type, window, status and accrued spend.",
    date: false,
    geo: false,
    extras: (ctx) => [
      { key: "status", label: "Status", options: distinctVals(ctx.offers.map((o) => o.status)) },
      { key: "type", label: "Type", options: distinctVals(ctx.offers.map((o) => o.type)) },
    ],
    columns: [
      col("id", "Offer ID", (r) => r.id),
      col("name", "Scheme", (r) => r.name),
      col("type", "Type", (r) => r.type),
      col("start", "Start", (r) => r.start),
      col("end", "End", (r) => r.end),
      statusCol("status", "Status", (r) => r.status),
      moneyCol("accrued", "Accrued", (r) => r.accrued),
    ],
    build: (ctx, f) =>
      ctx.offers.filter(
        (o) => (!f.extra.status || o.status === f.extra.status) && (!f.extra.type || o.type === f.extra.type),
      ),
    kpis: (rows) => [
      { label: "Schemes", value: num(rows.length) },
      { label: "Active", value: num(rows.filter((r) => r.status === "Active").length), tone: "success" },
      { label: "Accrued", value: money(rows.reduce((s, r) => s + r.accrued, 0)), tone: "warning" },
    ],
  },
  {
    id: "offer-accrual",
    group: "Scheme & Target",
    name: "Offer Accrual Ledger (Liability)",
    desc: "Per-dealer scheme accrual and payout status.",
    date: false,
    geo: true,
    extras: () => [{ key: "status", label: "Status", options: ["Accruing", "Pending Payout", "Paid"] }],
    columns: [
      col("shop", "Dealer", (r) => r.shop),
      col("zone", "Zone", (r) => r.zone),
      col("offer", "Scheme", (r) => r.offer),
      moneyCol("purchases", "Purchases", (r) => r.purchases),
      moneyCol("accrued", "Accrued", (r) => r.accrued),
      statusCol("status", "Status", (r) => r.status),
    ],
    build: (ctx, f) =>
      ctx.accruals
        .filter((a) => geoMatches(ctx.geoIndex.get(a.shop), f.geo) && (!f.extra.status || a.status === f.extra.status))
        .map((a) => ({ ...a, zone: ctx.geoIndex.get(a.shop)?.zone ?? "—" }))
        .sort((a, b) => b.accrued - a.accrued),
    kpis: (rows) => [
      { label: "Accruals", value: num(rows.length) },
      { label: "Accrued", value: money(rows.reduce((s, r) => s + r.accrued, 0)) },
      {
        label: "Unpaid Liability",
        value: money(rows.filter((r) => r.status !== "Paid").reduce((s, r) => s + r.accrued, 0)),
        tone: "warning",
      },
    ],
  },
  {
    id: "target-achievement",
    group: "Scheme & Target",
    name: "Target vs Achievement",
    desc: "Officer target, achievement %, and commission payable.",
    date: false,
    geo: false,
    extras: (ctx) => [{ key: "area", label: "Area", options: distinctVals(ctx.salesmen.map((s) => s.area)) }],
    columns: [
      col("id", "Employee ID", (r) => r.id),
      col("name", "Name", (r) => r.name),
      col("area", "Area", (r) => r.area),
      moneyCol("target", "Target", (r) => r.target),
      moneyCol("achieved", "Achieved", (r) => r.achieved),
      {
        key: "ach",
        label: "Achievement",
        align: "right",
        render: (r) => <Pill tone={r.ach >= 100 ? "success" : r.ach >= 75 ? "warning" : "danger"}>{pct(r.ach)}</Pill>,
        value: (r) => r.ach,
        csv: (r) => Math.round(r.ach),
      },
      moneyCol("commission", "Commission", (r) => r.commission),
    ],
    build: (ctx, f) =>
      ctx.salesmen
        .filter((s) => !f.extra.area || s.area === f.extra.area)
        .map((s) => ({ ...s, ach: s.target ? (s.achieved / s.target) * 100 : 0 }))
        .sort((a, b) => b.ach - a.ach),
    kpis: (rows) => {
      const t = rows.reduce((s, r) => s + r.target, 0);
      const a = rows.reduce((s, r) => s + r.achieved, 0);
      return [
        { label: "Total Target", value: money(t) },
        { label: "Achieved", value: money(a), tone: "success" },
        { label: "Achievement", value: pct(t ? (a / t) * 100 : 0) },
      ];
    },
  },
  {
    id: "margin-report",
    group: "Scheme & Target",
    name: "Margin Report (Margin vs Achievement)",
    desc: "Per officer: target, achievement % and the margin (achieved − target) over target, with percentages.",
    date: false,
    geo: false,
    extras: (ctx) => [{ key: "area", label: "Area", options: distinctVals(ctx.salesmen.map((s) => s.area)) }],
    columns: [
      col("id", "Employee ID", (r) => r.id),
      col("name", "Name", (r) => r.name),
      col("area", "Area", (r) => r.area),
      moneyCol("target", "Target", (r) => r.target),
      moneyCol("achieved", "Achieved", (r) => r.achieved),
      {
        key: "ach",
        label: "Achievement %",
        align: "right",
        render: (r) => <Pill tone={r.ach >= 100 ? "success" : r.ach >= 75 ? "warning" : "danger"}>{pct(r.ach)}</Pill>,
        value: (r) => r.ach,
        csv: (r) => Math.round(r.ach),
      },
      moneyCol("margin", "Margin", (r) => r.margin),
      {
        key: "marginPct",
        label: "Margin %",
        align: "right",
        render: (r) => <Pill tone={r.margin >= 0 ? "success" : "danger"}>{pct(r.marginPct)}</Pill>,
        value: (r) => r.marginPct,
        csv: (r) => Math.round(r.marginPct),
      },
    ],
    build: (ctx, f) =>
      ctx.salesmen
        .filter((s) => !f.extra.area || s.area === f.extra.area)
        .map((s) => {
          const target = Number(s.target) || 0;
          const achieved = Number(s.achieved) || 0;
          const margin = achieved - target;
          return {
            ...s,
            target,
            achieved,
            margin,
            ach: target ? (achieved / target) * 100 : 0,
            marginPct: target ? (margin / target) * 100 : 0,
          };
        })
        .sort((a, b) => b.margin - a.margin),
    kpis: (rows) => {
      const t = rows.reduce((s, r) => s + r.target, 0);
      const a = rows.reduce((s, r) => s + r.achieved, 0);
      const m = a - t;
      return [
        { label: "Total Target", value: money(t) },
        { label: "Total Achieved", value: money(a), tone: "success" },
        { label: "Achievement", value: pct(t ? (a / t) * 100 : 0) },
        { label: "Total Margin", value: money(m), tone: m >= 0 ? "success" : "danger" },
      ];
    },
  },
];

// 4-digit report codes, grouped by category: 1xxx Sales, 2xxx Collection/Finance,
// 3xxx Inventory, 4xxx Field Force, 5xxx Scheme/Target.
const CATEGORY_BASE: Record<string, number> = {
  "Sales & Dealer": 1000,
  "Collection & Finance": 2000,
  "Inventory & Product": 3000,
  "Field Force": 4000,
  "Scheme & Target": 5000,
};

type CodedReport = Report & { code: string };
const CODED: CodedReport[] = (() => {
  const counters: Record<string, number> = {};
  return REPORTS.map((r) => {
    counters[r.group] = (counters[r.group] || 0) + 1;
    const base = CATEGORY_BASE[r.group] ?? 9000;
    return { ...r, code: String(base + counters[r.group]) };
  });
})();

const GROUPS = Array.from(new Set(CODED.map((r) => r.group)));

// Roles that only get part of the Reports page; every other role sees all of it.
const ROLE_REPORT_GROUPS: Partial<Record<string, string[]>> = {
  Warehouse: ["Inventory & Product"],
  HR: ["Field Force"],
};

export default function ReportsPage() {
  usePageTitle("Reports — A.M.C. Agency");
  // Cancelled invoices are not sales — excluded from every report.
  const allSalesRaw = useCollection<SalesOrder>(COLLECTIONS.sales.key, COLLECTIONS.sales.seed).data;
  const allSales = useMemo(() => allSalesRaw.filter((s) => s.stage !== "Cancelled"), [allSalesRaw]);
  const shops = useCollection<Shop>(COLLECTIONS.shops.key, COLLECTIONS.shops.seed).data;
  const products = useCollection<Product>(COLLECTIONS.products.key, COLLECTIONS.products.seed).data;
  const payments = useCollection<Payment>(COLLECTIONS.payments.key, COLLECTIONS.payments.seed).data;
  const ledger = useCollection<LedgerEntry>(COLLECTIONS.ledger.key, COLLECTIONS.ledger.seed).data;
  const offers = useCollection<Offer>(COLLECTIONS.offers.key, COLLECTIONS.offers.seed).data;
  const accruals = useCollection<OfferAccrual>(COLLECTIONS.offerAccruals.key, COLLECTIONS.offerAccruals.seed).data;
  const attendance = useCollection<AttendanceRow>(COLLECTIONS.attendance.key, COLLECTIONS.attendance.seed).data;
  const salesmen = useCollection<Salesman>(COLLECTIONS.salesmen.key, COLLECTIONS.salesmen.seed).data;
  const employeesAll = useCollection<any>(COLLECTIONS.employees.key, COLLECTIONS.employees.seed).data;

  // Reports are scoped to the viewer's own hierarchy: Manager sees the whole
  // company; anyone else sees their own sales plus their downline's (DSM's
  // report shows everything under them, an ASM's shows only their own
  // branch — not siblings under the same DSM, not the DSM's other branches).
  // A sale whose srEmail isn't a known Employee login (legacy Salesman-only
  // entries with no linked account) isn't attributable to anyone's
  // hierarchy, so it passes through — same grace rule as sales creation.
  const { user, myTeam } = useAuth();
  const sales = useMemo(() => {
    // Accountant isn't part of the sales hierarchy (no downline) but needs
    // every sale for financial reports — matches the backend's
    // full_roles={"Manager", "Accountant"} on SalesOrderViewSet, so
    // `allSales` here is already the whole company for them; re-filtering
    // by downline would otherwise collapse it to nothing.
    if (!user || isApprover(user.role) || user.role === "Accountant") return allSales;
    const inScope = new Set([user.email, ...myTeam.map((t) => t.email)]);
    const knownEmails = new Set(employeesAll.map((e: any) => e.email).filter(Boolean));
    return allSales.filter((s: any) => inScope.has(s.srEmail) || !knownEmails.has(s.srEmail));
  }, [allSales, user, myTeam, employeesAll]);

  const ctx: Ctx = useMemo(
    () => ({ sales, shops, products, payments, ledger, offers, accruals, attendance, salesmen, geoIndex: shopGeoIndex(shops), employeesAll }),
    [sales, shops, products, payments, ledger, offers, accruals, attendance, salesmen, employeesAll],
  );

  const allowedReports = useMemo(() => {
    const groups = user ? ROLE_REPORT_GROUPS[user.role] : undefined;
    return groups ? CODED.filter((r) => groups.includes(r.group)) : CODED;
  }, [user]);
  const [reportId, setReportId] = useState(allowedReports[0].id);
  const [filters, setFilters] = useState<ReportFilterValue>(() => defaultFilterValue());
  const [pickerQuery, setPickerQuery] = useState("");
  const report = allowedReports.find((r) => r.id === reportId) ?? allowedReports[0];

  // Report picker search — matches 4-digit code, name or category.
  const matches = (r: CodedReport) => {
    const q = pickerQuery.trim().toLowerCase();
    if (!q) return true;
    return r.code.includes(q) || r.name.toLowerCase().includes(q) || r.group.toLowerCase().includes(q);
  };
  const filteredReports = allowedReports.filter(matches);
  const jumpToFirstMatch = () => {
    if (pickerQuery.trim() && filteredReports.length) setReportId(filteredReports[0].id);
  };

  const extras = report.extras?.(ctx) ?? [];

  // Data loads only when the user presses Search — `applied` holds the snapshot used to build rows.
  const [applied, setApplied] = useState<{ id: string; f: F } | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const runSearch = () => {
    setApplied({
      id: reportId,
      f: {
        range: rangeOf(filters),
        geo: { zone: filters.zone, district: filters.district, thana: filters.thana },
        extra: filters.extra,
      },
    });
    setPage(1);
  };

  // Switching report requires a fresh Search (and resets paging).
  useEffect(() => {
    setPage(1);
  }, [reportId]);

  const activeF = applied && applied.id === reportId ? applied.f : null;
  const rows = useMemo(() => (activeF ? report.build(ctx, activeF) : []), [report, ctx, activeF]);
  const kpis = activeF ? report.kpis?.(rows, ctx) ?? [] : [];

  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const clampedPage = Math.min(page, totalPages);
  const pageRows = rows.slice((clampedPage - 1) * pageSize, clampedPage * pageSize);
  const firstRow = rows.length === 0 ? 0 : (clampedPage - 1) * pageSize + 1;
  const lastRow = Math.min(clampedPage * pageSize, rows.length);

  return (
    <AppShell title="Reports" subtitle="Enterprise reports — zone hierarchy, date presets, live data tables & CSV export">
      <Link
        to="/reports/product-sales"
        className="mb-4 flex items-center gap-3 rounded-2xl border bg-card p-4 shadow-soft transition-colors hover:bg-accent"
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
          <FileSpreadsheet className="size-5" />
        </span>
        <span>
          <span className="block text-sm font-semibold">MTD & YTD Product-wise Sales</span>
          <span className="block text-xs text-muted-foreground">
            Dealer-level Volume + Value per product, Region → Area → Territory → ASE hierarchy, Excel export
          </span>
        </span>
      </Link>

      <div className="grid gap-4 lg:grid-cols-[250px_1fr]">
        {/* Report picker — sidebar on desktop */}
        <aside className="hidden lg:block">
          <div className="sticky top-20 flex max-h-[calc(100vh-6rem)] flex-col rounded-2xl border bg-card p-3 shadow-soft">
            <div className="relative mb-3">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={pickerQuery}
                onChange={(e) => setPickerQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && jumpToFirstMatch()}
                placeholder="Search by code or name…"
                inputMode="text"
                className="h-9 w-full rounded-md border border-input bg-background pl-8 pr-3 text-sm outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
            <div className="-mr-1 space-y-4 overflow-y-auto pr-1">
              {filteredReports.length === 0 ? (
                <div className="py-8 text-center text-xs text-muted-foreground">No report matches “{pickerQuery}”.</div>
              ) : (
                GROUPS.filter((g) => filteredReports.some((r) => r.group === g)).map((g) => (
                  <div key={g}>
                    <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{g}</div>
                    <div className="space-y-0.5">
                      {filteredReports
                        .filter((r) => r.group === g)
                        .map((r) => {
                          const active = r.id === reportId;
                          return (
                            <button
                              key={r.id}
                              onClick={() => setReportId(r.id)}
                              className={`flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm transition-colors ${
                                active ? "bg-primary text-primary-foreground" : "hover:bg-accent"
                              }`}
                            >
                              <span
                                className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                                  active ? "bg-primary-foreground/20" : "bg-muted text-muted-foreground"
                                }`}
                              >
                                {r.code}
                              </span>
                              <span className="truncate">{r.name}</span>
                            </button>
                          );
                        })}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </aside>

        <div className="min-w-0 space-y-4">
          {/* Report picker — search + dropdown on mobile */}
          <div className="space-y-2 lg:hidden">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={pickerQuery}
                onChange={(e) => setPickerQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && jumpToFirstMatch()}
                placeholder="Search report by code or name…"
                className="h-11 w-full rounded-lg border border-input bg-card pl-9 pr-3 text-sm shadow-soft outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
            <select
              value={reportId}
              onChange={(e) => setReportId(e.target.value)}
              className="h-11 w-full rounded-lg border border-input bg-card px-3 text-sm shadow-soft outline-none focus:ring-2 focus:ring-ring"
            >
              {GROUPS.filter((g) => filteredReports.some((r) => r.group === g)).map((g) => (
                <optgroup key={g} label={g}>
                  {filteredReports
                    .filter((r) => r.group === g)
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.code} · {r.name}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </div>

          <div className="flex items-start gap-3">
            <span className="mt-0.5 shrink-0 rounded-md bg-primary/10 px-2 py-1 font-mono text-sm font-bold text-primary">
              {report.code}
            </span>
            <div>
              <h2 className="text-lg font-semibold">{report.name}</h2>
              <p className="text-sm text-muted-foreground">{report.desc}</p>
            </div>
          </div>

          <ReportFilters value={filters} onChange={setFilters} extras={extras} showDate={report.date} showGeo={report.geo} onApply={runSearch} />

          {!activeF ? (
            <div className="rounded-2xl border border-dashed bg-card p-10 text-center shadow-soft">
              <div className="mx-auto mb-3 grid size-11 place-items-center rounded-full bg-primary/10 text-primary">
                <Search className="size-5" />
              </div>
              <div className="text-sm font-medium">Set your filters, then press Search</div>
              <div className="mt-1 text-xs text-muted-foreground">
                Report {report.code} · {report.name} — data loads only when you click{" "}
                <span className="font-medium text-foreground">Search</span>.
              </div>
            </div>
          ) : (
            <>
              {kpis.length > 0 && (
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                  {kpis.map((k) => (
                    <StatCard key={k.label} label={k.label} value={k.value} tone={k.tone} />
                  ))}
                </div>
              )}

              <div className="rounded-2xl border bg-card p-4 shadow-soft">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="text-sm font-medium">
                    {num(rows.length)} row{rows.length === 1 ? "" : "s"} found
                  </div>
                  <button
                    onClick={() => exportRowsCSV(`${report.code}-${report.id}`, report.columns, rows)}
                    disabled={rows.length === 0}
                    className="inline-flex items-center gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm hover:bg-accent disabled:opacity-50"
                  >
                    <Download className="h-4 w-4" /> Export CSV
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-sm">
                    <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                      <tr className="border-b border-border">
                        <th className="py-2 pr-3 text-right text-muted-foreground/70">#</th>
                        {report.columns.map((c) => (
                          <th key={c.key} className={`py-2 pr-3 ${c.align === "right" ? "text-right" : ""}`}>
                            {c.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.length === 0 ? (
                        <tr>
                          <td colSpan={report.columns.length + 1} className="py-10 text-center text-sm text-muted-foreground">
                            No data for the selected filters.
                          </td>
                        </tr>
                      ) : (
                        pageRows.map((r, i) => (
                          <tr key={i} className="border-b border-border/60 hover:bg-muted/40">
                            <td className="py-2.5 pr-3 text-right text-xs text-muted-foreground">{firstRow + i}</td>
                            {report.columns.map((c) => (
                              <td key={c.key} className={`py-2.5 pr-3 ${c.align === "right" ? "text-right" : ""}`}>
                                {c.render ? c.render(r) : String(c.value ? c.value(r) : "")}
                              </td>
                            ))}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {rows.length > 0 && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-sm">
                    <label className="flex items-center gap-2 text-muted-foreground">
                      <span>Rows per page</span>
                      <select
                        value={pageSize}
                        onChange={(e) => {
                          setPageSize(Number(e.target.value));
                          setPage(1);
                        }}
                        className="h-8 rounded-md border border-input bg-background px-2 text-sm outline-none focus:ring-2 focus:ring-ring"
                      >
                        {[10, 25, 50, 100].map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="flex items-center gap-2">
                      <span className="text-muted-foreground">
                        {firstRow}–{lastRow} of {num(rows.length)}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setPage(clampedPage - 1)}
                          disabled={clampedPage <= 1}
                          className="inline-flex size-8 items-center justify-center rounded-md border border-input bg-background hover:bg-accent disabled:opacity-40"
                          aria-label="Previous page"
                        >
                          <ChevronLeft className="size-4" />
                        </button>
                        <span className="px-1 text-xs text-muted-foreground">
                          Page {clampedPage} / {totalPages}
                        </span>
                        <button
                          type="button"
                          onClick={() => setPage(clampedPage + 1)}
                          disabled={clampedPage >= totalPages}
                          className="inline-flex size-8 items-center justify-center rounded-md border border-input bg-background hover:bg-accent disabled:opacity-40"
                          aria-label="Next page"
                        >
                          <ChevronRight className="size-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </AppShell>
  );
}
