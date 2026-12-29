// Shared reporting helpers: date-range presets, geography indexing, formatting,
// ageing buckets and CSV export. Used by the Reports hub and ReportFilters.
import type { ReactNode } from "react";
import type { Shop } from "./types";

// ---- Date range presets ----------------------------------------------------------
export type DatePreset =
  | "today"
  | "yesterday"
  | "last7"
  | "thisMonth"
  | "lastMonth"
  | "mtd"
  | "custom";

export type DateRange = { from: string; to: string }; // inclusive ISO yyyy-mm-dd

export const DATE_PRESETS: { id: DatePreset; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "last7", label: "Last 7 days" },
  { id: "thisMonth", label: "This Month" },
  { id: "lastMonth", label: "Last Month" },
  { id: "mtd", label: "Month to date" },
  { id: "custom", label: "Custom range" },
];

const pad = (n: number) => String(n).padStart(2, "0");
export const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** Resolve a preset (plus optional custom range) to concrete from/to ISO dates. */
export function presetRange(preset: DatePreset, custom?: Partial<DateRange>, now = new Date()): DateRange {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const firstOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  switch (preset) {
    case "today":
      return { from: isoOf(today), to: isoOf(today) };
    case "yesterday": {
      const y = addDays(today, -1);
      return { from: isoOf(y), to: isoOf(y) };
    }
    case "last7":
      return { from: isoOf(addDays(today, -6)), to: isoOf(today) };
    case "thisMonth": {
      const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      return { from: isoOf(firstOfMonth), to: isoOf(end) };
    }
    case "lastMonth": {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const end = new Date(now.getFullYear(), now.getMonth(), 0);
      return { from: isoOf(start), to: isoOf(end) };
    }
    case "mtd":
      return { from: isoOf(firstOfMonth), to: isoOf(today) };
    case "custom":
      return { from: custom?.from || isoOf(firstOfMonth), to: custom?.to || isoOf(today) };
  }
}

/** True when an ISO date (yyyy-mm-dd) falls within the inclusive range. */
export function inRange(date: string | undefined, range: DateRange): boolean {
  if (!date) return false;
  const d = date.slice(0, 10);
  return d >= range.from && d <= range.to;
}

// ---- Geography -------------------------------------------------------------------
export type Geo = { zone?: string; district?: string; thana?: string; area?: string; territory?: string };
export type GeoFilter = { zone?: string; district?: string; thana?: string };

/** Index shops by name so any transaction (which references a shop name) can resolve geography. */
export function shopGeoIndex(shops: Shop[]): Map<string, Geo> {
  const m = new Map<string, Geo>();
  for (const s of shops) {
    m.set(s.name, { zone: s.zone, district: s.district, thana: s.thana, area: s.area, territory: s.territory });
  }
  return m;
}

/** Does a geography match the selected zone/district/thana filter? (empty levels = match all) */
export function geoMatches(geo: Geo | undefined, f: GeoFilter): boolean {
  if (!geo) return !f.zone && !f.district && !f.thana;
  if (f.zone && geo.zone !== f.zone) return false;
  if (f.district && geo.district !== f.district) return false;
  if (f.thana && geo.thana !== f.thana) return false;
  return true;
}

// ---- Ageing ----------------------------------------------------------------------
export function ageDays(date: string, asOf = new Date()): number {
  const d = new Date(date + "T00:00:00");
  const ms = new Date(asOf.getFullYear(), asOf.getMonth(), asOf.getDate()).getTime() - d.getTime();
  return Math.max(0, Math.floor(ms / 86400000));
}

export type AgeBucket = "0-30" | "31-60" | "61-90" | "90+";
export function ageBucket(days: number): AgeBucket {
  if (days <= 30) return "0-30";
  if (days <= 60) return "31-60";
  if (days <= 90) return "61-90";
  return "90+";
}

// ---- Formatting ------------------------------------------------------------------
export const money = (n: number) => "৳ " + Math.round(n || 0).toLocaleString("en-IN");
export const num = (n: number) => (n || 0).toLocaleString("en-IN");
export const pct = (n: number) => `${Math.round((n || 0) * 10) / 10}%`;

// ---- CSV -------------------------------------------------------------------------
export type Align = "left" | "right";
export type ColumnDef<Row> = {
  key: string;
  label: string;
  align?: Align;
  render?: (row: Row) => ReactNode;
  csv?: (row: Row) => string | number; // value used for CSV export
  value?: (row: Row) => string | number; // sortable/plain value when no render
};

export function exportRowsCSV<Row>(filename: string, columns: ColumnDef<Row>[], rows: Row[]) {
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = columns.map((c) => esc(c.label)).join(",");
  const body = rows
    .map((r) => columns.map((c) => esc(c.csv ? c.csv(r) : c.value ? c.value(r) : "")).join(","))
    .join("\n");
  const csv = `${header}\n${body}`;
  // UTF-8 BOM: without it, Excel misreads the ৳ symbol and Bangla text in the
  // header/rows and garbles row 1 badly enough that the header looks missing.
  // Matches the same fix already applied to every other export (see
  // core/importexport.py build_csv on the backend).
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${filename}-${isoOf(new Date())}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
