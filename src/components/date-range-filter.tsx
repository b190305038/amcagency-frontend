import { Filter, X } from "lucide-react";
import type { ReactNode } from "react";

/**
 * Shared "top of page" filter bar: a date-to-date range plus any extra
 * dropdown filters a page needs (Account Head, Unit Type, ...). Pages own
 * their own filter state and filtering logic — this just standardises the UI
 * so every list page (Sales, Products, Offers, Cashback Ledger, Dealer
 * Attendance, Account & Finance, ...) filters its stat cards and its
 * table together, the same way.
 */
export function DateRangeFilter({
  label = "Period",
  dateFrom,
  dateTo,
  onDateFromChange,
  onDateToChange,
  onClear,
  hasFilter,
  children,
  trailing,
}: {
  label?: string;
  dateFrom: string;
  dateTo: string;
  onDateFromChange: (v: string) => void;
  onDateToChange: (v: string) => void;
  onClear: () => void;
  hasFilter: boolean;
  /** Extra dropdown filters, rendered between the date range and the Clear button. */
  children?: ReactNode;
  /** Right-aligned text, e.g. "12 of 40 shown". */
  trailing?: ReactNode;
}) {
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Filter className="size-3.5" /> {label}
      </span>
      <input
        type="date"
        value={dateFrom}
        max={dateTo || undefined}
        onChange={(e) => onDateFromChange(e.target.value)}
        className="h-9 rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
        aria-label="From date"
      />
      <span className="text-xs text-muted-foreground">to</span>
      <input
        type="date"
        value={dateTo}
        min={dateFrom || undefined}
        onChange={(e) => onDateToChange(e.target.value)}
        className="h-9 rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
        aria-label="To date"
      />
      {children}
      {hasFilter && (
        <button
          onClick={onClear}
          className="inline-flex items-center gap-1 rounded-md border border-input bg-background px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <X className="size-3.5" /> Clear
        </button>
      )}
      {trailing && <span className="ml-auto text-xs text-muted-foreground">{trailing}</span>}
    </div>
  );
}

/** date-string (YYYY-MM-DD, or any ISO-prefixed string) within [from, to], inclusive. Empty bound = unbounded. */
export function inDateRange(dateStr: string | undefined, from: string, to: string): boolean {
  const d = String(dateStr || "").slice(0, 10);
  if (from && (!d || d < from)) return false;
  if (to && (!d || d > to)) return false;
  return true;
}
