import { useMemo } from "react";
import { CalendarDays, MapPin, RotateCcw, Search } from "lucide-react";
import { geography } from "@/lib/mock";
import { DATE_PRESETS, presetRange, type DatePreset, type DateRange } from "@/lib/reporting";

export type ReportFilterValue = {
  preset: DatePreset;
  custom: DateRange;
  zone: string;
  district: string;
  thana: string;
  extra: Record<string, string>;
};

export type ExtraFilter = { key: string; label: string; options: string[] };

export const defaultFilterValue = (preset: DatePreset = "thisMonth"): ReportFilterValue => ({
  preset,
  custom: presetRange("mtd"),
  zone: "",
  district: "",
  thana: "",
  extra: {},
});

/** Resolve the active date range from a filter value. */
export const rangeOf = (v: ReportFilterValue): DateRange => presetRange(v.preset, v.custom);

function Select({
  label,
  value,
  onChange,
  options,
  allLabel,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
  allLabel: string;
  disabled?: boolean;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{label}</span>
      <select
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 min-w-[9rem] rounded-md border border-input bg-background px-2 text-sm outline-none focus:ring-2 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
      >
        <option value="">{allLabel}</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </label>
  );
}

export function ReportFilters({
  value,
  onChange,
  extras = [],
  showDate = true,
  showGeo = true,
  onApply,
}: {
  value: ReportFilterValue;
  onChange: (v: ReportFilterValue) => void;
  extras?: ExtraFilter[];
  showDate?: boolean;
  showGeo?: boolean;
  onApply?: () => void;
}) {
  const set = (patch: Partial<ReportFilterValue>) => onChange({ ...value, ...patch });

  const zones = useMemo(() => geography.divisions.map((d) => d.zone), []);
  const districts = useMemo(() => {
    const z = geography.divisions.find((d) => d.zone === value.zone);
    return z ? z.districts.map((d) => d.district) : [];
  }, [value.zone]);
  const thanas = useMemo(() => {
    const z = geography.divisions.find((d) => d.zone === value.zone);
    const d = z?.districts.find((x) => x.district === value.district);
    return d ? d.thanas : [];
  }, [value.zone, value.district]);

  const range = rangeOf(value);

  return (
    <div className="rounded-2xl border bg-card p-4 shadow-soft">
      {/* Date presets */}
      {showDate && (
      <>
      <div className="flex items-center gap-2">
        <CalendarDays className="size-4 shrink-0 text-muted-foreground" />
        <div className="flex flex-wrap gap-1.5">
          {DATE_PRESETS.map((p) => {
            const active = value.preset === p.id;
            return (
              <button
                key={p.id}
                onClick={() => set({ preset: p.id })}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-muted-foreground hover:bg-accent"
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </div>

      {value.preset === "custom" && (
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">From</span>
            <input
              type="date"
              value={value.custom.from}
              onChange={(e) => set({ custom: { ...value.custom, from: e.target.value } })}
              className="h-9 rounded-md border border-input bg-background px-2 text-sm outline-none focus:ring-2 focus:ring-ring"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">To</span>
            <input
              type="date"
              value={value.custom.to}
              onChange={(e) => set({ custom: { ...value.custom, to: e.target.value } })}
              className="h-9 rounded-md border border-input bg-background px-2 text-sm outline-none focus:ring-2 focus:ring-ring"
            />
          </label>
        </div>
      )}
      </>
      )}

      {/* Geography + extra filters */}
      <div className={`flex flex-wrap items-end gap-3 ${showDate ? "mt-3 border-t pt-3" : ""}`}>
        {showGeo && <MapPin className="mb-2 size-4 shrink-0 text-muted-foreground" />}
        {showGeo && (
          <>
            <Select
              label="Zone / Division"
              value={value.zone}
              onChange={(v) => set({ zone: v, district: "", thana: "" })}
              options={zones}
              allLabel="All zones"
            />
            <Select
              label="Subzone / District"
              value={value.district}
              onChange={(v) => set({ district: v, thana: "" })}
              options={districts}
              allLabel="All districts"
              disabled={!value.zone}
            />
            <Select
              label="Sub-subzone / Thana"
              value={value.thana}
              onChange={(v) => set({ thana: v })}
              options={thanas}
              allLabel="All thanas"
              disabled={!value.district}
            />
          </>
        )}

        {extras.map((ex) => (
          <Select
            key={ex.key}
            label={ex.label}
            value={value.extra[ex.key] ?? ""}
            onChange={(v) => set({ extra: { ...value.extra, [ex.key]: v } })}
            options={ex.options}
            allLabel={`All ${ex.label.toLowerCase()}`}
          />
        ))}

        {onApply && (
          <button
            type="button"
            onClick={onApply}
            className="mb-0.5 inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-[var(--shadow-elegant)] hover:opacity-90"
          >
            <Search className="size-3.5" /> Search
          </button>
        )}
        <button
          type="button"
          onClick={() =>
            set({ zone: "", district: "", thana: "", extra: {} })
          }
          className="mb-0.5 inline-flex h-9 items-center gap-1.5 rounded-md border border-input bg-background px-3 text-xs text-muted-foreground hover:bg-accent"
          title="Clear filters"
        >
          <RotateCcw className="size-3.5" /> Reset
        </button>

        {showDate && (
          <div className="mb-1 ml-auto text-xs text-muted-foreground">
            {range.from === range.to ? range.from : `${range.from} → ${range.to}`}
          </div>
        )}
      </div>
    </div>
  );
}
