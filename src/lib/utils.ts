import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export type StockStatus = "OK" | "Out";

/** Derive a product's stock status from its quantity on hand. */
export function stockStatus(stock: number): StockStatus {
  return stock <= 0 ? "Out" : "OK";
}

/** Distinct, non-empty, sorted string values of a key across rows — for building dropdown options. */
export function distinct<T extends Record<string, any>>(rows: T[], key: string): string[] {
  return Array.from(new Set(rows.map((r) => String(r[key] ?? "").trim()).filter(Boolean))).sort();
}

/**
 * True if `dateStr` (an ISO "YYYY-MM-DD" string) falls in the current calendar
 * month. Used for "MTD" (Month to Date) figures — these reset on the 1st, unlike
 * a rolling window, so they're computed fresh from dated records rather than
 * read off a running counter.
 */
export function isCurrentMonth(dateStr?: string): boolean {
  if (!dateStr) return false;
  const today = localISO().slice(0, 7); // "YYYY-MM" (local month)
  return String(dateStr).slice(0, 7) === today;
}

/** Sum `amountOf(row)` over rows whose `dateOf(row)` falls in the current calendar month. */
export function mtdSum<T>(rows: T[], dateOf: (r: T) => string | undefined, amountOf: (r: T) => number): number {
  return rows.reduce((sum, r) => (isCurrentMonth(dateOf(r)) ? sum + (amountOf(r) || 0) : sum), 0);
}

/**
 * Next sequential id of the form `${prefix}${number}` — one past the highest existing
 * numeric suffix found under `key`. Survives deletions and guarantees uniqueness.
 */
export function nextNumericId(
  rows: Array<Record<string, any>>,
  key: string,
  prefix: string,
  pad = 3,
  base = 0,
): string {
  const max = rows.reduce((m, r) => {
    const n = Number(String(r[key] ?? "").replace(/\D/g, ""));
    return Number.isFinite(n) && n > m ? n : m;
  }, base);
  return `${prefix}${String(max + 1).padStart(pad, "0")}`;
}

/** "YYYY-MM-DD" of `d` in the user's LOCAL calendar (Asia/Dhaka for this
 *  app). Never use toISOString().slice(0, 10) for this: that is the UTC date,
 *  which is still "yesterday" in Bangladesh until 06:00. */
export function localISO(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
