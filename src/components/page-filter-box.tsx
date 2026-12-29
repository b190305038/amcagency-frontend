import { X } from "lucide-react";
import { ReactNode } from "react";

/**
 * PageFilterBox — unified filter UI for full-page data filtering.
 *
 * Displays all active filters in a card, with each filter dimension as a box.
 * All analytics, KPI cards, and tables use the same filtered dataset computed
 * from these filters.
 *
 * Usage:
 *   <PageFilterBox
 *     title="Filter by..."
 *     hasFilter={Boolean(category || dateFrom)}
 *     onClear={() => { setCategory(""); setDateFrom(""); }}
 *     resultSummary="42 results shown"
 *   >
 *     <FilterDimension
 *       label="Category"
 *       value={category}
 *       onChange={setCategory}
 *       options={["All", "Retail", "Wholesale"]}
 *     />
 *     <FilterDimension
 *       label="Date Range"
 *       value={dateFrom}
 *       onChange={setDateFrom}
 *       type="date"
 *     />
 *   </PageFilterBox>
 */

interface PageFilterBoxProps {
  title?: string;
  hasFilter?: boolean;
  onClear?: () => void;
  resultSummary?: string;
  children?: ReactNode;
}

export function PageFilterBox({
  title = "Filters",
  hasFilter = false,
  onClear,
  resultSummary,
  children,
}: PageFilterBoxProps) {
  return (
    <div className="mb-6 rounded-lg border border-border bg-card p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        {hasFilter && onClear && (
          <button
            onClick={onClear}
            className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <X className="size-3" />
            Clear filters
          </button>
        )}
      </div>

      <div className="mb-2 flex flex-wrap gap-2">
        {children}
      </div>

      {resultSummary && (
        <div className="mt-3 text-xs text-muted-foreground">{resultSummary}</div>
      )}
    </div>
  );
}

/**
 * FilterDimension — individual filter control within PageFilterBox.
 * Each dimension is styled as a compact box/chip.
 */

interface FilterDimensionProps {
  label: string;
  value: string | undefined;
  onChange: (value: string) => void;
  /** Plain strings, or {value,label} when the shown text differs from the value. */
  options?: (string | { value: string; label: string })[];
  type?: "select" | "date" | "text";
  placeholder?: string;
}

export function FilterDimension({
  label,
  value = "",
  onChange,
  options = [],
  type = "select",
  placeholder = `All ${label.toLowerCase()}`,
}: FilterDimensionProps) {
  if (type === "date") {
    return (
      <div className="flex flex-col gap-1">
        <label className="text-xs font-medium text-muted-foreground">{label}</label>
        <input
          type="date"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-2 text-sm outline-none focus:ring-2 focus:ring-ring"
        />
      </div>
    );
  }

  if (type === "text") {
    return (
      <div className="flex flex-col gap-1">
        <label className="text-xs font-medium text-muted-foreground">{label}</label>
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="h-9 rounded-md border border-input bg-background px-2 text-sm outline-none focus:ring-2 focus:ring-ring"
        />
      </div>
    );
  }

  // Default: select
  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs font-medium text-muted-foreground">{label}</label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 rounded-md border border-input bg-background px-2 text-sm outline-none focus:ring-2 focus:ring-ring"
      >
        <option value="">{placeholder}</option>
        {options.map((opt) => {
          const o = typeof opt === "string" ? { value: opt, label: opt } : opt;
          return (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          );
        })}
      </select>
    </div>
  );
}
