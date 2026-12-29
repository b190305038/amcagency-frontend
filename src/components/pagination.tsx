import { ChevronLeft, ChevronRight } from "lucide-react";

/** Clamp a page against a total and return slice bounds + display numbers. */
export function pageBounds(total: number, page: number, pageSize: number) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const clampedPage = Math.min(Math.max(page, 1), totalPages);
  const start = (clampedPage - 1) * pageSize;
  const end = Math.min(start + pageSize, total);
  return { totalPages, clampedPage, start, end, first: total === 0 ? 0 : start + 1, last: end };
}

/** Shared pagination footer: rows-per-page, range, prev/next. Renders nothing for empty sets. */
export function Pagination({
  total,
  page,
  pageSize,
  onPage,
  onPageSize,
  sizes = [10, 25, 50, 100],
}: {
  total: number;
  page: number;
  pageSize: number;
  onPage: (p: number) => void;
  onPageSize: (n: number) => void;
  sizes?: number[];
}) {
  const { totalPages, clampedPage, first, last } = pageBounds(total, page, pageSize);
  if (total === 0) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-sm">
      <label className="flex items-center gap-2 text-muted-foreground">
        <span className="hidden sm:inline">Rows per page</span>
        <select
          value={pageSize}
          onChange={(e) => onPageSize(Number(e.target.value))}
          className="h-8 rounded-md border border-input bg-background px-2 text-sm outline-none focus:ring-2 focus:ring-ring"
        >
          {sizes.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <div className="flex items-center gap-2">
        <span className="text-muted-foreground">
          {first}–{last} of {total.toLocaleString()}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onPage(clampedPage - 1)}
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
            onClick={() => onPage(clampedPage + 1)}
            disabled={clampedPage >= totalPages}
            className="inline-flex size-8 items-center justify-center rounded-md border border-input bg-background hover:bg-accent disabled:opacity-40"
            aria-label="Next page"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
