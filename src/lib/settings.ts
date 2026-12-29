// Access to the master data maintained on the Settings page.
//
// The Product and Shop forms used to hold hardcoded arrays (BRANDS, UNITS,
// CATEGORIES, AREAS, TERRITORIES). They now read those lists from the API
// through these hooks, so a Super Admin can change the options without a
// redeploy.
//
// Every hook returns plain `string[]` of *active* entry names, sorted, which is
// exactly what CrudTable's `select` fields want. Existing records that
// reference a retired entry keep their value - the option just stops being
// offered for new records.
import { useMemo } from "react";
import { useCollection, COLLECTIONS } from "./store";
import type { Area, CompanySettings, MasterListEntry, Territory } from "./types";

/** Active entries only, by name, alphabetically. */
function activeNames(rows: Array<{ name: string; active?: boolean }>): string[] {
  return rows
    .filter((r) => r.active !== false)
    .map((r) => r.name)
    .sort((a, b) => a.localeCompare(b));
}

export function useBrands(): string[] {
  const { data } = useCollection<MasterListEntry>(COLLECTIONS.brands.key, COLLECTIONS.brands.seed);
  return useMemo(() => activeNames(data), [data]);
}

export function useUnits(): string[] {
  const { data } = useCollection<MasterListEntry>(COLLECTIONS.units.key, COLLECTIONS.units.seed);
  return useMemo(() => activeNames(data), [data]);
}

export function useProductCategories(): string[] {
  const { data } = useCollection<MasterListEntry>(
    COLLECTIONS.productCategories.key,
    COLLECTIONS.productCategories.seed,
  );
  return useMemo(() => activeNames(data), [data]);
}

export function useProductSegments(): string[] {
  const { data } = useCollection<MasterListEntry>(
    COLLECTIONS.productSegments.key,
    COLLECTIONS.productSegments.seed,
  );
  return useMemo(() => activeNames(data), [data]);
}

export function useShopCategories(): string[] {
  const { data } = useCollection<MasterListEntry>(
    COLLECTIONS.shopCategories.key,
    COLLECTIONS.shopCategories.seed,
  );
  return useMemo(() => activeNames(data), [data]);
}

export function useRegions(): string[] {
  const { data } = useCollection<MasterListEntry>(COLLECTIONS.regions.key, COLLECTIONS.regions.seed);
  return useMemo(() => activeNames(data), [data]);
}

export function useAreas(): string[] {
  const { data } = useCollection<Area>(COLLECTIONS.areas.key, COLLECTIONS.areas.seed);
  return useMemo(() => activeNames(data), [data]);
}

/**
 * Territory names, optionally narrowed to one area.
 *
 * `useTerritories()`               -> every active territory
 * `useTerritories("Dhaka North")`  -> only that area's territories
 *
 * An unknown or empty area yields the full list rather than an empty dropdown,
 * so the form is never a dead end.
 */
export function useTerritories(area?: string): string[] {
  const { data } = useCollection<Territory>(
    COLLECTIONS.territories.key,
    COLLECTIONS.territories.seed,
  );
  return useMemo(() => {
    const active = data.filter((t) => t.active !== false);
    const scoped = area ? active.filter((t) => t.area === area) : active;
    const rows = scoped.length > 0 ? scoped : active;
    return Array.from(new Set(rows.map((t) => t.name))).sort((a, b) => a.localeCompare(b));
  }, [data, area]);
}

/** All territories grouped by area name — used to build dependent dropdowns. */
export function useTerritoriesByArea(): Record<string, string[]> {
  const { data } = useCollection<Territory>(
    COLLECTIONS.territories.key,
    COLLECTIONS.territories.seed,
  );
  return useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const t of data) {
      if (t.active === false) continue;
      (map[t.area] ??= []).push(t.name);
    }
    for (const key of Object.keys(map)) map[key].sort((a, b) => a.localeCompare(b));
    return map;
  }, [data]);
}

const COMPANY_FALLBACK: CompanySettings = {
  name: "A.M.C. Agency",
  tagline: "Sales Monitoring System",
  logo: "",
  loginImage1: "",
  loginImage2: "",
  address: "",
  phone: "",
  email: "",
  website: "",
  currency: "৳",
  vatBin: "",
  invoiceFooter: "",
  // Attendance shift window: in by 10:05 AM, out at 7:00 PM.
  shiftStart: "10:05",
  shiftEnd: "19:00",
};

/**
 * Company identity (name, logo, address...) used by the sidebar, login screen
 * and invoices. The API stores exactly one row; until it loads, callers get the
 * fallback so nothing renders blank.
 */
export function useCompany(): CompanySettings {
  const { data } = useCollection<CompanySettings>(COLLECTIONS.company.key, COLLECTIONS.company.seed);
  return useMemo(() => ({ ...COMPANY_FALLBACK, ...(data[0] ?? {}) }), [data]);
}

/** Company record plus a setter that persists via the store. */
export function useCompanyEditor() {
  const { data, update, add } = useCollection<CompanySettings>(
    COLLECTIONS.company.key,
    COLLECTIONS.company.seed,
  );
  const company = { ...COMPANY_FALLBACK, ...(data[0] ?? {}) };
  const save = (next: CompanySettings) => {
    if (data.length > 0) update(0, next);
    else add(next);
  };
  return { company, save, loaded: data.length > 0 };
}
