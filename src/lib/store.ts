// API-backed collection store.
//
// This keeps the SAME public surface the app already uses (useCollection,
// readCollection, appendToCollection, mutateCollection, COLLECTIONS) but the
// data now lives in the Django REST API instead of localStorage.
//
// How it works:
//  - Each collection is held in an in-memory cache and hydrated from the API.
//  - Reads are synchronous against the cache (so pages don't need to change).
//  - Writes update the cache optimistically, fire the matching REST call
//    (POST/PATCH/DELETE), then re-fetch that collection to reconcile with the
//    server (picking up server-generated ids, stock changes, etc.).
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import * as seed from "./mock";
import { apiFetch, COLLECTION_META } from "./api";

// ---------------------------------------------------------------------------
// Subscription plumbing: components subscribe by key and are notified when a
// collection changes.
// ---------------------------------------------------------------------------
const cache = new Map<string, any[]>();
const hydrated = new Set<string>();
const inflight = new Map<string, Promise<any[]>>();
const listeners = new Map<string, Set<() => void>>();

function emit(key: string) {
  listeners.get(key)?.forEach((fn) => fn());
}

function getCache(key: string): any[] {
  return cache.get(key) ?? [];
}

function setCache(key: string, rows: any[]) {
  cache.set(key, rows);
  emit(key);
}

function meta(key: string) {
  const m = COLLECTION_META[key];
  if (!m) throw new Error(`Unknown collection "${key}"`);
  return m;
}

function idOf(key: string, row: any) {
  const v = row?.[meta(key).id];
  return v === undefined || v === null || v === "" ? null : v;
}

// ---------------------------------------------------------------------------
// Hydration
// ---------------------------------------------------------------------------
async function fetchAll(key: string): Promise<any[]> {
  const { endpoint } = meta(key);
  const res = await apiFetch<any>(`/${endpoint}/?page_size=all`);
  return Array.isArray(res) ? res : res?.results ?? [];
}

/** True once `key` has finished its first load from the API (or failed). */
export function isHydrated(key: string): boolean {
  return hydrated.has(key);
}

/** Load a collection from the API once. Subsequent calls return the cache. */
export async function hydrate(key: string): Promise<any[]> {
  if (hydrated.has(key)) return getCache(key);
  if (inflight.has(key)) return inflight.get(key)!;
  const p = fetchAll(key)
    .then((rows) => {
      hydrated.add(key);
      setCache(key, rows);
      return rows;
    })
    .catch((err) => {
      hydrated.add(key);
      setCache(key, getCache(key));
      console.warn(`Failed to load "${key}"`, err);
      return getCache(key);
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

/** Force a re-fetch of a single collection (used to reconcile after writes). */
export async function rehydrate(key: string): Promise<void> {
  try {
    const rows = await fetchAll(key);
    setCache(key, rows);
  } catch (err) {
    console.warn(`Failed to refresh "${key}"`, err);
  }
}

// Coalesce bursts of reconcile requests (a single sale touches several tables).
const rehydrateTimers = new Map<string, ReturnType<typeof setTimeout>>();
function scheduleRehydrate(key: string) {
  const existing = rehydrateTimers.get(key);
  if (existing) clearTimeout(existing);
  rehydrateTimers.set(
    key,
    setTimeout(() => {
      rehydrateTimers.delete(key);
      void rehydrate(key);
    }, 200),
  );
}

/** Hydrate every collection (call once the user is authenticated). */
export async function hydrateAll(): Promise<void> {
  await Promise.all(Object.keys(COLLECTION_META).map((k) => hydrate(k)));
}

/** Drop all cached data (call on logout). */
export function clearStore() {
  cache.clear();
  hydrated.clear();
  inflight.clear();
  listeners.forEach((_, key) => emit(key));
}

// ---------------------------------------------------------------------------
// Persistence primitives
// ---------------------------------------------------------------------------
function stripInternal(row: any) {
  const { pk, ...rest } = row ?? {};
  return rest;
}

async function apiCreate(key: string, row: any) {
  const { endpoint } = meta(key);
  return apiFetch(`/${endpoint}/`, { method: "POST", body: stripInternal(row) });
}
async function apiUpdate(key: string, id: any, row: any) {
  const { endpoint } = meta(key);
  return apiFetch(`/${endpoint}/${encodeURIComponent(id)}/`, {
    method: "PATCH",
    body: stripInternal(row),
  });
}
async function apiDelete(key: string, id: any) {
  const { endpoint } = meta(key);
  return apiFetch(`/${endpoint}/${encodeURIComponent(id)}/`, { method: "DELETE" });
}

/** Pull a human-readable message out of a DRF validation error body, e.g.
 *  {"designation": ["Only a Super Admin (Manager) may change ..."]}. Without
 *  this, every 400 collapsed into a generic "Couldn't update." toast with no
 *  indication of which field was rejected or why — the edit visibly applied
 *  (optimistic update), then silently reverted moments later on rehydrate,
 *  looking like an unexplained failure rather than a validation rule. */
function fieldErrorMessage(data: any): string | null {
  if (!data || typeof data !== "object") return null;
  if (typeof data.detail === "string") return data.detail;
  const parts: string[] = [];
  for (const [field, val] of Object.entries(data)) {
    const text = Array.isArray(val) ? val.join(" ") : String(val);
    if (!text) continue;
    parts.push(field === "non_field_errors" || field === "detail" ? text : `${field}: ${text}`);
  }
  return parts.length ? parts.join(" ") : null;
}

function handleError(action: string, key: string, err: any) {
  const msg =
    err?.status === 403
      ? "You don't have permission for that."
      : fieldErrorMessage(err?.data) || `Couldn't ${action}.`;
  toast.error(msg);
  console.error(`${action} on "${key}" failed`, err);
  scheduleRehydrate(key);
}

// ---------------------------------------------------------------------------
// Diff two versions of a collection (by identity) to derive the REST calls a
// bulk setAll / mutateCollection implies.
// ---------------------------------------------------------------------------
function syncDiff(key: string, prev: any[], next: any[]) {
  const idField = meta(key).id;
  const prevById = new Map<string, any>();
  for (const r of prev) {
    const id = r?.[idField];
    if (id !== undefined && id !== null && id !== "") prevById.set(String(id), r);
  }
  const creates: any[] = [];
  const updates: Array<{ id: any; row: any }> = [];
  const seen = new Set<string>();
  for (const r of next) {
    const id = r?.[idField];
    if (id === undefined || id === null || id === "") {
      creates.push(r);
      continue;
    }
    seen.add(String(id));
    const before = prevById.get(String(id));
    if (!before) creates.push(r);
    else if (JSON.stringify(before) !== JSON.stringify(r)) updates.push({ id, row: r });
  }
  const deletes: any[] = [];
  for (const [id] of prevById) if (!seen.has(id)) deletes.push(id);
  return { creates, updates, deletes };
}

async function applyDiff(key: string, prev: any[], next: any[]) {
  const { creates, updates, deletes } = syncDiff(key, prev, next);
  const tasks: Promise<any>[] = [];
  for (const row of creates) tasks.push(apiCreate(key, row).catch((e) => handleError("save", key, e)));
  for (const u of updates) tasks.push(apiUpdate(key, u.id, u.row).catch((e) => handleError("update", key, e)));
  for (const id of deletes) tasks.push(apiDelete(key, id).catch((e) => handleError("delete", key, e)));
  if (tasks.length) {
    await Promise.all(tasks);
    scheduleRehydrate(key);
  }
}

// ---------------------------------------------------------------------------
// Public API - same signatures the app already relies on.
// ---------------------------------------------------------------------------
export function useCollection<T extends Record<string, any>>(key: string, _fallback?: T[]) {
  const [data, setData] = useState<T[]>(() => getCache(key) as T[]);

  useEffect(() => {
    const cb = () => setData(getCache(key) as T[]);
    if (!listeners.has(key)) listeners.set(key, new Set());
    listeners.get(key)!.add(cb);
    cb();
    void hydrate(key);
    return () => {
      listeners.get(key)!.delete(cb);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const setAll = useCallback(
    (next: T[] | ((prev: T[]) => T[])) => {
      const current = getCache(key) as T[];
      const value = typeof next === "function" ? (next as (p: T[]) => T[])(current) : next;
      setCache(key, value);
      void applyDiff(key, current, value);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );

  const add = useCallback(
    (row: T) => {
      setCache(key, [row, ...getCache(key)]);
      apiCreate(key, row)
        .then(() => scheduleRehydrate(key))
        .catch((e) => handleError("save", key, e));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );

  const update = useCallback(
    (idx: number, row: T) => {
      const current = getCache(key);
      const prev = current[idx];
      setCache(key, current.map((r, i) => (i === idx ? row : r)));
      const id = idOf(key, row) ?? idOf(key, prev);
      if (id === null) {
        apiCreate(key, row).then(() => scheduleRehydrate(key)).catch((e) => handleError("save", key, e));
      } else {
        apiUpdate(key, id, row).then(() => scheduleRehydrate(key)).catch((e) => handleError("update", key, e));
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );

  const remove = useCallback(
    (idx: number) => {
      const current = getCache(key);
      const row = current[idx];
      setCache(key, current.filter((_, i) => i !== idx));
      const id = idOf(key, row);
      if (id !== null) {
        apiDelete(key, id).then(() => scheduleRehydrate(key)).catch((e) => handleError("delete", key, e));
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );

  return { data, setAll, add, update, remove };
}

/** Synchronous read against the cache (kicks off a background hydrate if needed). */
export function readCollection<T>(key: string, _fallback?: T[]): T[] {
  if (!hydrated.has(key)) void hydrate(key);
  return getCache(key) as T[];
}

/** Append rows and persist each as a create (used for ledger/payment side-effects). */
export function appendToCollection<T extends Record<string, any>>(
  key: string,
  _fallback: T[],
  rows: T[],
) {
  setCache(key, [...rows, ...getCache(key)]);
  Promise.all(rows.map((r) => apiCreate(key, r).catch((e) => handleError("save", key, e)))).then(() =>
    scheduleRehydrate(key),
  );
}

/** Transform a collection and persist the diff (used for stock/balance updates). */
export function mutateCollection<T extends Record<string, any>>(
  key: string,
  _fallback: T[],
  fn: (rows: T[]) => T[],
) {
  const current = getCache(key) as T[];
  const next = fn(current);
  setCache(key, next);
  void applyDiff(key, current, next);
}

/** Patch ONLY the given fields of one row, both locally and over the wire —
 *  unlike mutateCollection/update (which diff and PATCH the row's FULL
 *  current shape), this sends just `partial` in the request body. Needed for
 *  a role whose write access to this module is only a DERIVED side effect of
 *  another action (e.g. an ASE/FSE's "shops"/"products" access, granted only
 *  because it rides along with "sales") — the backend's field-limit check
 *  there rejects a request the instant its body contains ANY key outside the
 *  allowed set, and a full-row PATCH almost always does (name, address,
 *  every other column on the row), 403ing even though every value in it but
 *  the intended one is unchanged. A role with full/direct access to the
 *  module accepts either shape, so this is always safe to use for a derived
 *  side-effect write instead of mutateCollection. */
export function patchFields<T extends Record<string, any>>(key: string, idValue: any, partial: Partial<T>) {
  const idField = meta(key).id;
  const current = getCache(key) as T[];
  const next = current.map((r) => (String(r[idField]) === String(idValue) ? { ...r, ...partial } : r));
  setCache(key, next);
  apiUpdate(key, idValue, partial)
    .then(() => scheduleRehydrate(key))
    .catch((e) => handleError("update", key, e));
}

// COLLECTIONS keeps the same shape the app imports. seed is retained only as a
// last-resort fallback; the live data comes from the API.
export const COLLECTIONS = {
  products: { key: "products", seed: seed.products },
  shops: { key: "shops", seed: seed.shops },
  dealers: { key: "dealers", seed: [] as any[] },
  sales: { key: "sales", seed: seed.salesOrders },
  offers: { key: "offers", seed: seed.offers },
  offerAccruals: { key: "offerAccruals", seed: seed.offerAccruals },
  salesmen: { key: "salesmen", seed: seed.salesmen },
  attendance: { key: "attendance", seed: seed.attendance },
  ledger: { key: "ledger", seed: seed.ledger },
  payments: { key: "payments", seed: seed.payments },
  payouts: { key: "payouts", seed: [] as any[] },
  cashbackTxns: { key: "cashbackTxns", seed: seed.cashbackTxns },
  shopReviews: { key: "shopReviews", seed: [] as any[] },
  targets: { key: "targets", seed: seed.targets },
  damageRecords: { key: "damageRecords", seed: [] as any[] },
  stockEntries: { key: "stockEntries", seed: [] as any[] },
  // HR Module
  employees: { key: "employees", seed: [] as any[] },
  promotionHistories: { key: "promotionHistories", seed: [] as any[] },
  employeeRewards: { key: "employeeRewards", seed: [] as any[] },
  employeePunishments: { key: "employeePunishments", seed: [] as any[] },
  // Settings / master data. These have no mock seed - they are API-only, and
  // an empty list simply means "no options yet" until Settings is populated.
  brands: { key: "brands", seed: [] as any[] },
  units: { key: "units", seed: [] as any[] },
  productCategories: { key: "productCategories", seed: [] as any[] },
  productSegments: { key: "productSegments", seed: [] as any[] },
  regions: { key: "regions", seed: [] as any[] },
  accountHeads: { key: "accountHeads", seed: [] as any[] },
  expenseHeads: { key: "expenseHeads", seed: [] as any[] },
  shopCategories: { key: "shopCategories", seed: [] as any[] },
  areas: { key: "areas", seed: [] as any[] },
  territories: { key: "territories", seed: [] as any[] },
  company: { key: "company", seed: [] as any[] },
  signatures: { key: "signatures", seed: [] as any[] },
} as const;
