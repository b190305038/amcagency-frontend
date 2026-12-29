// Thin API client for the Django backend: base URL, JWT storage, and a fetch
// wrapper that attaches the access token and transparently refreshes it on 401.
//
// Configure the backend URL with VITE_API_URL (see .env). Defaults to the local
// Django dev server.

export const API_URL =
  (import.meta as any).env?.VITE_API_URL?.replace(/\/$/, "") ||
  "http://127.0.0.1:8000/api";

/**
 * Public base URL of this app, used to build the link encoded in an invoice QR
 * code. It has to be absolute — the QR gets scanned on a phone that has no idea
 * what "/" refers to. Set VITE_APP_URL for production builds; during local
 * development the browser's own origin is the right answer.
 */
export const APP_URL = (
  (import.meta as any).env?.VITE_APP_URL ||
  (typeof window !== "undefined" ? window.location.origin : "")
).replace(/\/$/, "");

const ACCESS_KEY = "amc:access";
const REFRESH_KEY = "amc:refresh";
const AUTH_KEY = "amc:auth"; // cached user profile (also used by auth.tsx)

export function getAccess(): string | null {
  return typeof window === "undefined" ? null : localStorage.getItem(ACCESS_KEY);
}
export function getRefresh(): string | null {
  return typeof window === "undefined" ? null : localStorage.getItem(REFRESH_KEY);
}
export function setTokens(access: string, refresh?: string) {
  localStorage.setItem(ACCESS_KEY, access);
  if (refresh) localStorage.setItem(REFRESH_KEY, refresh);
}
export function clearTokens() {
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(AUTH_KEY);
}
export function isAuthenticated(): boolean {
  return Boolean(getAccess());
}

function authHeaders(): Record<string, string> {
  const t = getAccess();
  return t ? { Authorization: `Bearer ${t}` } : {};
}

async function tryRefresh(): Promise<boolean> {
  const refresh = getRefresh();
  if (!refresh) return false;
  try {
    const res = await fetch(`${API_URL}/auth/refresh/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh }),
    });
    if (!res.ok) return false;
    const data = await res.json();
    setTokens(data.access, data.refresh);
    return true;
  } catch {
    return false;
  }
}

export type FetchOpts = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: any;
};

export class ApiError extends Error {
  status: number;
  data: any;
  constructor(status: number, message: string, data?: any) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

/** Fetch a JSON API path (relative to API_URL). Adds the bearer token, and
 * retries once after refreshing the access token on a 401. */
export async function apiFetch<T = any>(path: string, opts: FetchOpts = {}): Promise<T> {
  const run = () =>
    fetch(`${API_URL}${path}`, {
      method: opts.method ?? "GET",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });

  let res = await run();
  if (res.status === 401 && (await tryRefresh())) {
    res = await run();
  }
  if (res.status === 401) {
    clearTokens();
    if (typeof window !== "undefined") window.dispatchEvent(new Event("amc:unauthorized"));
    throw new ApiError(401, "Unauthorized");
  }
  if (!res.ok) {
    let data: any = null;
    let message = `${res.status} ${res.statusText}`;
    try {
      data = await res.json();
      message = data?.detail || JSON.stringify(data);
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(res.status, message, data);
  }
  if (res.status === 204) return null as T;
  const ct = res.headers.get("content-type") || "";
  return ct.includes("application/json") ? ((await res.json()) as T) : (null as T);
}

/**
 * Download a file from the API and hand it to the browser as a save dialog.
 *
 * Kept separate from apiFetch because that one assumes JSON both ways; here the
 * response is a binary blob and the filename comes back in Content-Disposition.
 */
export async function apiDownload(path: string, fallbackName: string): Promise<void> {
  const run = () => fetch(`${API_URL}${path}`, { headers: { ...authHeaders() } });

  let res = await run();
  if (res.status === 401 && (await tryRefresh())) res = await run();
  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`;
    try {
      const data = await res.json();
      message = data?.detail || message;
    } catch {
      /* binary or empty error body */
    }
    throw new ApiError(res.status, message);
  }

  // Prefer the server's filename so exports are dated and self-describing.
  const disposition = res.headers.get("content-disposition") || "";
  const match = /filename="?([^"';]+)"?/i.exec(disposition);
  const filename = match?.[1]?.trim() || fallbackName;

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Revoke on the next tick — Safari needs the URL alive when the click lands.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type ImportResult = {
  created: number;
  updated: number;
  skipped: number;
  detail?: string;
  errors?: Array<{ row: number; errors: string[] }>;
};

/** POST a spreadsheet to a collection's /import/ endpoint. */
export async function apiUpload(path: string, file: File): Promise<ImportResult> {
  const body = new FormData();
  body.append("file", file);
  // Deliberately no Content-Type header: the browser must set the multipart
  // boundary itself, and passing our own would corrupt the request.
  const run = () => fetch(`${API_URL}${path}`, { method: "POST", headers: { ...authHeaders() }, body });

  let res = await run();
  if (res.status === 401 && (await tryRefresh())) res = await run();

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* non-JSON error body */
  }
  if (!res.ok) {
    throw new ApiError(res.status, data?.detail || `${res.status} ${res.statusText}`, data);
  }
  return data as ImportResult;
}

/**
 * Read an invoice through the unauthenticated, token-gated public endpoint —
 * the target of the printed QR code. Deliberately does not send the bearer
 * token: this must work for a shop owner who has never logged in.
 */
export async function apiPublicInvoice(invoiceId: string, token: string) {
  const res = await fetch(
    `${API_URL}/public/invoice/${encodeURIComponent(invoiceId)}/?t=${encodeURIComponent(token)}`,
    { headers: { "Content-Type": "application/json" } },
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data?.detail || "This invoice link is not valid.", data);
  return data;
}

/** POST email + password. On success stores tokens and returns the user. */
export async function apiLogin(
  email: string,
  password: string,
): Promise<{ ok: true; user: any } | { ok: false; error: string }> {
  try {
    const res = await fetch(`${API_URL}/auth/login/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email.trim(), password }),
    });
    if (!res.ok) {
      let error = "Sign in failed. Check the email and password.";
      try {
        const d = await res.json();
        error = d.detail || error;
      } catch {
        /* ignore */
      }
      if (res.status === 0 || res.status >= 500) error = "Cannot reach the server. Is the backend running?";
      return { ok: false, error };
    }
    const data = await res.json();
    setTokens(data.access, data.refresh);
    return { ok: true, user: data.user };
  } catch {
    return { ok: false, error: "Cannot reach the server. Is the backend running?" };
  }
}

/** Request a password-reset email. Always resolves ok for existing accounts;
 *  in DEBUG the backend also returns the reset link (debugUrl). */
export async function apiRequestPasswordReset(
  email: string,
): Promise<{ ok: boolean; detail?: string; debugUrl?: string }> {
  try {
    const res = await fetch(`${API_URL}/auth/password-reset/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email.trim() }),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, detail: data.detail, debugUrl: data.debug_reset_url };
  } catch {
    return { ok: false, detail: "Cannot reach the server. Is the backend running?" };
  }
}

/** Complete a password reset with the uid + token from the emailed link. */
export async function apiConfirmPasswordReset(
  uid: string,
  token: string,
  newPassword: string,
): Promise<{ ok: boolean; detail?: string }> {
  try {
    const res = await fetch(`${API_URL}/auth/password-reset-confirm/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ uid, token, new_password: newPassword }),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, detail: data.detail };
  } catch {
    return { ok: false, detail: "Cannot reach the server. Is the backend running?" };
  }
}

// ---------------------------------------------------------------------------
// Collection registry — maps each store collection key to its REST endpoint
// and the field that identifies a row (its primary key on the server).
// Keys must match COLLECTIONS in store.ts.
// ---------------------------------------------------------------------------
export type CollectionMeta = { endpoint: string; id: string };

export const COLLECTION_META: Record<string, CollectionMeta> = {
  products: { endpoint: "products", id: "sku" },
  shops: { endpoint: "shops", id: "code" },
  dealers: { endpoint: "dealers", id: "code" },
  sales: { endpoint: "sales", id: "id" },
  offers: { endpoint: "offers", id: "id" },
  offerAccruals: { endpoint: "offer-accruals", id: "id" },
  salesmen: { endpoint: "salesmen", id: "id" },
  attendance: { endpoint: "attendance", id: "pk" },
  ledger: { endpoint: "ledger", id: "id" },
  payments: { endpoint: "payments", id: "id" },
  payouts: { endpoint: "payouts", id: "id" },
  cashbackTxns: { endpoint: "cashback-txns", id: "id" },
  shopReviews: { endpoint: "shop-reviews", id: "id" },
  targets: { endpoint: "targets", id: "id" },
  damageRecords: { endpoint: "damage-records", id: "id" },
  stockEntries: { endpoint: "stock-entries", id: "id" },
  // HR Module
  employees: { endpoint: "employees", id: "id_no" },
  promotionHistories: { endpoint: "promotion-histories", id: "id" },
  employeeRewards: { endpoint: "employee-rewards", id: "id" },
  employeePunishments: { endpoint: "employee-punishments", id: "id" },
  // Settings / master data
  brands: { endpoint: "brands", id: "id" },
  units: { endpoint: "units", id: "id" },
  productCategories: { endpoint: "product-categories", id: "id" },
  productSegments: { endpoint: "product-segments", id: "id" },
  regions: { endpoint: "regions", id: "id" },
  accountHeads: { endpoint: "account-heads", id: "id" },
  expenseHeads: { endpoint: "expense-heads", id: "id" },
  shopCategories: { endpoint: "shop-categories", id: "id" },
  areas: { endpoint: "areas", id: "id" },
  territories: { endpoint: "territories", id: "id" },
  company: { endpoint: "company", id: "id" },
  signatures: { endpoint: "signatures", id: "id" },
};
