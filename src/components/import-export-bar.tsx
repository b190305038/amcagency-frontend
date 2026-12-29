import { Download, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { apiDownload, apiUpload } from "@/lib/api";
import { toast } from "sonner";

interface ImportExportBarProps {
  module: string;
  label?: string;
}

/**
 * Template / Export / Import bar for a page-level module (Employees, Products,
 * Dealers, ...). Goes through the same `apiDownload`/`apiUpload` helpers
 * CrudTable's own DataMenu uses — critically, those attach the bearer token
 * and hit the real API host (`API_URL`), not a bare `/api/...` path. A bare
 * path resolves against the Vite dev server itself (no such route there), so
 * every request 404s to the SPA's index.html and downloads look "empty" —
 * they're actually the app's HTML shell saved with an .xlsx name.
 */
export function ImportExportBar({ module, label = "Data" }: ImportExportBarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState<"template" | "export" | null>(null);

  const handleDownloadTemplate = async () => {
    setExporting("template");
    try {
      await apiDownload(`/${module}/template/?ext=xlsx`, `${module}-template.xlsx`);
      toast.success("Template downloaded");
    } catch (err: any) {
      toast.error(err?.message || "Could not download template");
    } finally {
      setExporting(null);
    }
  };

  const handleExportData = async () => {
    setExporting("export");
    try {
      await apiDownload(`/${module}/export/?ext=xlsx`, `${module}-export.xlsx`);
      toast.success("Data exported");
    } catch (err: any) {
      toast.error(err?.message || "Could not export data");
    } finally {
      setExporting(null);
    }
  };

  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      setImporting(true);
      const result = await apiUpload(`/${module}/import/`, file);
      toast.success(`Imported: ${result.created} new, ${result.updated} updated, ${result.skipped} errors`);

      if (result.errors && result.errors.length > 0) {
        console.warn("Import errors:", result.errors);
        const errorMsg = result.errors
          .slice(0, 5)
          .map((err) => `Row ${err.row}: ${err.errors.join(", ")}`)
          .join("\n");
        toast.error(`Some rows failed:\n${errorMsg}`);
      }

      // Reload the page to see imported data
      window.location.reload();
    } catch (err: any) {
      toast.error(err?.message || "Could not import file");
    } finally {
      setImporting(false);
      // Reset file input
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  return (
    <div className="mb-4 flex items-center gap-2 rounded-lg border border-border bg-card/50 p-3">
      <span className="text-xs font-medium text-muted-foreground">Import/Export {label}:</span>

      <button
        onClick={handleDownloadTemplate}
        disabled={exporting !== null}
        title="Download an empty template with column headers"
        className="rounded-md border border-input bg-white/70 px-3 py-1.5 text-xs hover:bg-white disabled:opacity-60"
      >
        <Download className="inline-block h-3.5 w-3.5 mr-1" />
        {exporting === "template" ? "Downloading…" : "Template"}
      </button>

      <button
        onClick={handleExportData}
        disabled={exporting !== null}
        title="Export all visible data to Excel"
        className="rounded-md border border-input bg-white/70 px-3 py-1.5 text-xs hover:bg-white disabled:opacity-60"
      >
        <Download className="inline-block h-3.5 w-3.5 mr-1" />
        {exporting === "export" ? "Exporting…" : "Export"}
      </button>

      <button
        onClick={handleImportClick}
        disabled={importing}
        title="Import data from an Excel file"
        className="rounded-md border border-input bg-white/70 px-3 py-1.5 text-xs hover:bg-white disabled:opacity-60"
      >
        <Upload className="inline-block h-3.5 w-3.5 mr-1" />
        {importing ? "Importing…" : "Import"}
      </button>

      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        onChange={handleFileSelected}
        className="hidden"
        aria-label="Import file"
      />

      <span className="ml-auto text-[11px] text-muted-foreground">
        Supports .xlsx, .xls, and .csv files
      </span>
    </div>
  );
}
