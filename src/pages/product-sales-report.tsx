import { useEffect, useMemo, useState } from "react";
import { Download, RefreshCw, X } from "lucide-react";
import { usePageTitle } from "@/lib/use-page-title";
import { AppShell } from "@/components/app-shell";
import { apiFetch, apiDownload } from "@/lib/api";
import { useCollection, COLLECTIONS } from "@/lib/store";
import { useAreas, useRegions, useTerritoriesByArea } from "@/lib/settings";
import { distinct, localISO } from "@/lib/utils";
import type { Dealer } from "@/lib/types";
import { toast } from "sonner";

type ProductCol = { sku: string; label: string };
type Cell = { volume: string; value: number };
type ReportRow = {
  sl: number;
  region: string;
  area: string;
  areaCode: string;
  territory: string;
  territoryCode: string;
  aseName: string;
  aseCode: string;
  dealerCode: string;
  dealerName: string;
  contactNumber: string;
  address: string;
  mtd: Record<string, Cell>;
  ytd: Record<string, Cell>;
};
type Report = { asOf: string; products: ProductCol[]; rows: ReportRow[] };

const BASE_HEADERS = [
  "SL", "Region", "Area", "Area Code", "Territory", "Territory Code",
  "ASE Name", "ASE Code", "Dealer Code", "Dealer Name", "Contact Number", "Address",
];

/** Under each product: MTD block then YTD block, each a Volume + Value pair. */
const PERIODS = [["mtd", "MTD Sales"], ["ytd", "YTD Sales"]] as const;

const money = (n: number) => `৳ ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

export default function ProductSalesReportPage() {
  usePageTitle("MTD & YTD Product-wise Sales — A.M.C. Agency");
  const [asOf, setAsOf] = useState(() => localISO());
  // Custom range override — MTD/YTD default to "from the 1st of this month" /
  // "from Jan 1" when left blank, but either can be pinned to an arbitrary
  // start date instead.
  const [mtdStart, setMtdStart] = useState("");
  const [ytdStart, setYtdStart] = useState("");
  const [region, setRegion] = useState("");
  const [area, setArea] = useState("");
  const [territory, setTerritory] = useState("");
  const [search, setSearch] = useState(""); // client-side: dealer name/code, ASE name/code
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  const dealers = useCollection<Dealer>(COLLECTIONS.dealers.key, COLLECTIONS.dealers.seed).data;
  const settingsRegions = useRegions();
  const settingsAreas = useAreas();
  const territoriesByArea = useTerritoriesByArea();

  const regions = useMemo(
    () => Array.from(new Set([...settingsRegions, ...distinct(dealers, "region")])).sort(),
    [settingsRegions, dealers],
  );
  const areas = useMemo(
    () => Array.from(new Set([...settingsAreas, ...distinct(dealers, "area")])).sort(),
    [settingsAreas, dealers],
  );
  const allTerritories = useMemo(
    () => Array.from(new Set([...Object.values(territoriesByArea).flat(), ...distinct(dealers, "territory")])).sort(),
    [territoriesByArea, dealers],
  );
  const territoriesForArea = useMemo(() => {
    const scoped = area ? territoriesByArea[area] : undefined;
    return scoped && scoped.length > 0 ? scoped : allTerritories;
  }, [territoriesByArea, area, allTerritories]);

  const query = (date: string) => {
    const params = new URLSearchParams({ as_of: date });
    if (region) params.set("region", region);
    if (area) params.set("area", area);
    if (territory) params.set("territory", territory);
    if (mtdStart) params.set("mtd_start", mtdStart);
    if (ytdStart) params.set("ytd_start", ytdStart);
    return params.toString();
  };

  const load = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<Report>(`/reports/product-sales/?${query(asOf)}`);
      setReport(data);
    } catch (err: any) {
      toast.error(err?.message || "Could not load the report");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A chosen Territory that no longer belongs to the chosen Area (area just
  // changed) would silently filter everything out — drop it instead.
  useEffect(() => {
    if (territory && !territoriesForArea.includes(territory)) setTerritory("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [area]);

  const handleExport = async () => {
    setExporting(true);
    try {
      await apiDownload(`/reports/product-sales/?${query(asOf)}&ext=xlsx`, `mtd-ytd-sales-${asOf}.xlsx`);
      toast.success("Report exported");
    } catch (err: any) {
      toast.error(err?.message || "Could not export the report");
    } finally {
      setExporting(false);
    }
  };

  const hasFilters = Boolean(region || area || territory || search || mtdStart || ytdStart);
  const clearFilters = () => {
    setRegion("");
    setArea("");
    setTerritory("");
    setSearch("");
    setMtdStart("");
    setYtdStart("");
  };

  const products = report?.products ?? [];
  const allRows = report?.rows ?? [];
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allRows;
    return allRows.filter((r) =>
      [r.dealerName, r.dealerCode, r.aseName, r.aseCode, r.address]
        .some((v) => (v || "").toLowerCase().includes(q)),
    );
  }, [allRows, search]);

  return (
    <AppShell
      title="MTD & YTD Product-wise Sales"
      subtitle="One row per dealer — each product once, with its MTD and YTD Volume + Value side by side"
    >
      <div className="mb-4 flex flex-wrap items-end gap-2 rounded-lg border border-border bg-card/50 p-3">
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          As of
          <input
            type="date"
            value={asOf}
            onChange={(e) => setAsOf(e.target.value)}
            className="h-9 rounded-md border border-input bg-white/80 px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          MTD Start <span className="font-normal normal-case">(optional)</span>
          <input
            type="date"
            value={mtdStart}
            onChange={(e) => setMtdStart(e.target.value)}
            max={asOf}
            className="h-9 rounded-md border border-input bg-white/80 px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          YTD Start <span className="font-normal normal-case">(optional)</span>
          <input
            type="date"
            value={ytdStart}
            onChange={(e) => setYtdStart(e.target.value)}
            max={asOf}
            className="h-9 rounded-md border border-input bg-white/80 px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          Region
          <select
            value={region}
            onChange={(e) => setRegion(e.target.value)}
            className="h-9 min-w-[9rem] rounded-md border border-input bg-white/80 px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="">All regions</option>
            {regions.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          Area
          <select
            value={area}
            onChange={(e) => setArea(e.target.value)}
            className="h-9 min-w-[9rem] rounded-md border border-input bg-white/80 px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="">All areas</option>
            {areas.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          Territory
          <select
            value={territory}
            onChange={(e) => setTerritory(e.target.value)}
            className="h-9 min-w-[9rem] rounded-md border border-input bg-white/80 px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="">All territories</option>
            {territoriesForArea.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          Search
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Dealer, ASE, address…"
            className="h-9 min-w-[12rem] rounded-md border border-input bg-white/80 px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
          />
        </label>
        <button
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-md border border-input bg-white/70 px-3 py-1.5 text-xs hover:bg-white disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> {loading ? "Loading…" : "Apply"}
        </button>
        {hasFilters && (
          <button
            onClick={() => {
              clearFilters();
              void load();
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-input bg-white/70 px-3 py-1.5 text-xs hover:bg-white"
          >
            <X className="h-3.5 w-3.5" /> Clear
          </button>
        )}
        <button
          onClick={handleExport}
          disabled={exporting || rows.length === 0}
          className="ml-auto inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60"
        >
          <Download className="h-3.5 w-3.5" /> {exporting ? "Exporting…" : "Export Excel"}
        </button>
        <span className="w-full text-[11px] text-muted-foreground">
          MTD = from {mtdStart || "the 1st of this month"} through {asOf}. YTD = from {ytdStart || "Jan 1"} through {asOf} —
          set MTD/YTD Start above for a custom range instead. Region/Area/Territory filters apply to both the table
          and the Excel export; Search narrows the table only. New products appear automatically — no template changes needed.
        </span>
      </div>

      {!report || rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed bg-card p-10 text-center shadow-soft text-sm text-muted-foreground">
          {loading
            ? "Loading…"
            : allRows.length === 0
            ? "No dealers yet — add dealers on the Dealers page to see this report."
            : "No dealers match these filters."}
        </div>
      ) : (
        <div className="crud-scroll overflow-auto rounded-lg border border-border/60">
          <table className="w-full min-w-max border-collapse text-xs">
            {/* A single sticky <thead>, not three independently `sticky top-N`
                rows with hand-guessed cumulative pixel offsets — those only
                lined up when each row's real rendered height happened to
                match the guess exactly; any drift (font rendering, zoom,
                padding) made later rows creep upward and visually overlap
                earlier ones, which read as the same product name appearing
                twice. Letting the browser stack the rows naturally inside one
                sticky block needs no row-height math at all. */}
            <thead className="sticky top-0 z-10">
              <tr>
                {BASE_HEADERS.map((h) => (
                  <th key={h} rowSpan={3} className="border border-border bg-[#1F3A5F] px-2 py-2 text-white">
                    {h}
                  </th>
                ))}
                {/* Each product appears once, with its MTD and YTD blocks side by side. */}
                {products.map((p) => (
                  <th key={p.sku} colSpan={PERIODS.length * 2} className="border border-border bg-[#3E76AC] px-2 py-2 text-white">
                    {p.label}
                  </th>
                ))}
              </tr>
              <tr>
                {products.flatMap((p) =>
                  PERIODS.map(([period, label]) => (
                    <th key={`${p.sku}-${period}`} colSpan={2} className="border border-border bg-[#2E5B8A] px-2 py-1.5 text-white">
                      {label}
                    </th>
                  )),
                )}
              </tr>
              <tr>
                {products.flatMap((p) =>
                  PERIODS.flatMap(([period]) => [
                    <th key={`${p.sku}-${period}-v`} className="border border-border bg-[#2E5B8A] px-2 py-1 text-white">
                      Volume
                    </th>,
                    <th key={`${p.sku}-${period}-val`} className="border border-border bg-[#2E5B8A] px-2 py-1 text-white">
                      Value
                    </th>,
                  ]),
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={row.dealerCode} className="odd:bg-muted/20">
                  <td className="border border-border px-2 py-1.5 text-center">{i + 1}</td>
                  <td className="border border-border px-2 py-1.5">{row.region || "—"}</td>
                  <td className="border border-border px-2 py-1.5">{row.area || "—"}</td>
                  <td className="border border-border px-2 py-1.5">{row.areaCode || "—"}</td>
                  <td className="border border-border px-2 py-1.5">{row.territory || "—"}</td>
                  <td className="border border-border px-2 py-1.5">{row.territoryCode || "—"}</td>
                  <td className="border border-border px-2 py-1.5">{row.aseName || "—"}</td>
                  <td className="border border-border px-2 py-1.5">{row.aseCode || "—"}</td>
                  <td className="border border-border px-2 py-1.5 font-mono">{row.dealerCode}</td>
                  <td className="border border-border px-2 py-1.5 font-medium">{row.dealerName}</td>
                  <td className="border border-border px-2 py-1.5">{row.contactNumber || "—"}</td>
                  <td className="border border-border px-2 py-1.5">{row.address || "—"}</td>
                  {products.flatMap((p) =>
                    PERIODS.flatMap(([period]) => {
                      const cell = row[period][p.sku] ?? { volume: "0", value: 0 };
                      return [
                        <td key={`${p.sku}-${period}-v`} className="border border-border px-2 py-1.5 text-right whitespace-nowrap">
                          {cell.volume}
                        </td>,
                        <td key={`${p.sku}-${period}-val`} className="border border-border px-2 py-1.5 text-right whitespace-nowrap">
                          {money(cell.value)}
                        </td>,
                      ];
                    }),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AppShell>
  );
}
