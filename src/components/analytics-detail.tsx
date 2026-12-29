import { useCallback, useState, type ReactNode } from "react";
import { Download } from "lucide-react";
import { GlassModal } from "./glass-modal";
import { toast } from "sonner";
import { localISO } from "@/lib/utils";

// Shared "click a stat card → see the breakdown, export it" popup used across
// every list page (item 23). Each page builds an AnalyticsDetail from data it
// already has in scope and passes it to `open()`; the modal + CSV export are
// generic and don't know anything about the page that called them.

export type AnalyticsColumn = {
  key: string;
  label: string;
  align?: "left" | "right";
  render?: (row: any) => ReactNode;
};

export type AnalyticsDetail = {
  title: string;
  description?: string;
  columns: AnalyticsColumn[];
  rows: any[];
  emptyHint?: string;
  /** Base filename for the CSV export; defaults to a slug of the title. */
  filename?: string;
};

function escCsv(v: any) {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function slug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "export";
}

function exportDetailCSV(detail: AnalyticsDetail) {
  const headers = detail.columns.map((c) => c.label);
  const lines = detail.rows.map((r) => detail.columns.map((c) => escCsv(r[c.key])).join(","));
  const csv = [headers.map(escCsv).join(","), ...lines].join("\n");
  // UTF-8 BOM so Excel doesn't garble ৳/Bangla text and make row 1 look broken.
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${slug(detail.filename || detail.title)}-${localISO()}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  toast.success("Exported CSV");
}

/** Per-page state for the popup: `open(detail)` on a stat card's onClick, render
 *  a single <AnalyticsDetailModal> near the bottom of the page. */
export function useAnalyticsDetail() {
  const [detail, setDetail] = useState<AnalyticsDetail | null>(null);
  const close = useCallback(() => setDetail(null), []);
  return { detail, open: setDetail, close };
}

export function AnalyticsDetailModal({
  detail,
  onClose,
}: {
  detail: AnalyticsDetail | null;
  onClose: () => void;
}) {
  return (
    <GlassModal
      open={detail !== null}
      onClose={onClose}
      title={detail?.title ?? ""}
      description={detail?.description}
      size="lg"
      footer={
        detail && detail.rows.length > 0 ? (
          <button
            type="button"
            onClick={() => exportDetailCSV(detail)}
            className="inline-flex items-center gap-2 rounded-md border border-input bg-background px-3 py-1.5 text-sm hover:bg-accent"
          >
            <Download className="h-4 w-4" /> Export CSV
          </button>
        ) : undefined
      }
    >
      {!detail || detail.rows.length === 0 ? (
        <div className="py-8 text-center text-sm text-muted-foreground">
          {detail?.emptyHint || "No records to show."}
        </div>
      ) : (
        <div className="max-h-[60vh] overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-card text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr className="border-b border-border">
                {detail.columns.map((c) => (
                  <th key={c.key} className={`py-2 pr-3 ${c.align === "right" ? "text-right" : ""}`}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {detail.rows.map((r, i) => (
                <tr key={i} className="border-b border-border/60">
                  {detail.columns.map((c) => (
                    <td key={c.key} className={`py-2.5 pr-3 ${c.align === "right" ? "text-right" : ""}`}>
                      {c.render ? c.render(r) : String(r[c.key] ?? "—")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </GlassModal>
  );
}
