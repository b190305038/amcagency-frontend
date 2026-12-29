import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { apiFetch, apiLogin, clearTokens, getAccess } from "./api";
import { hydrateAll, clearStore } from "./store";

// Role is the same vocabulary as Employee.designation (core/models.py on the
// backend, DESIGNATIONS in src/pages/hr.tsx) — a designation *is* the
// system role. There is no separate "role" concept anymore: setting an
// employee's designation in HR sets what they can access.
export type Role =
  | "Manager"
  | "Admin"
  | "Sales Manager"
  | "DSM"
  | "ASM"
  | "ASE"
  | "FSE"
  | "Support Staff"
  | "Administrative"
  | "Accountant"
  | "Warehouse"
  | "HR";

export type AuthUser = {
  name: string;
  email: string;
  id_number?: string;
  role: Role;
  branch: string;
};

// "Manager" and "DSM" are still the internal designation values stored in
// the database and compared everywhere in code (role === "Manager",
// PERMS["Manager"]/PERMS["DSM"], the backend's accounts/permissions.py and
// core/serializers.py) — renaming either value would mean migrating every
// existing employee row and every one of those comparisons. Instead only
// the *display* name changes: this is the single place that maps a stored
// role to what a human sees. Use it wherever a role/designation is shown as
// text — never print `user.role`/`designation` directly.
export function roleLabel(role: string): string {
  if (role === "Manager") return "Super Admin";
  // Stored as "Sales Manager" so it never collides with the legacy
  // "Manager" (= Super Admin) value; shown simply as "Manager".
  if (role === "Sales Manager") return "Manager";
  return role;
}

/** Super Admin, Admin and Manager — approve (Confirm) and cancel invoices and
 *  see the whole company's sales. Mirrors APPROVERS in accounts/permissions.py. */
export const APPROVER_ROLES: Role[] = ["Manager", "Admin", "Sales Manager"];
export const isApprover = (role?: string) => !!role && (APPROVER_ROLES as string[]).includes(role);

// One entry per employee who reports to the signed-in user, directly or
// transitively (DSM -> ASM -> ASE -> FSE), from GET /employees/team/.
export type TeamMember = {
  id_no: string;
  name: string;
  email: string;
  designation: Role;
  status?: string;
  // Who this person reports to, within the signed-in user's downline tree
  // (null/undefined for a direct report of the signed-in user themselves).
  // Only present on GET /employees/team/ rows — lets the Team page group
  // "my direct reports" vs "each report's own downline" for drill-down.
  reports_to?: string | null;
};

const AUTH_KEY = "amc:auth";

// Roles allowed to "view as" another user (read-only impersonation).
const VIEW_AS_ROLES: Role[] = ["Manager", "Admin", "Sales Manager", "DSM", "ASM"];

// Keep in sync with PERMS in the backend's accounts/permissions.py.
//
// "payments" is a module of its own: collecting cash against an existing invoice
// is a different capability from raising an invoice. Administrative may do the
// former but not the latter, while sales roles may do both.

// Every module except Accounting, HR, and Settings — DSM and ASM get "all
// access without the Accounts & HR part". Settings is Manager-only (Super
// Admin) — Manager keeps it via the "*" wildcard below.
const ALL_EXCEPT_ACCOUNTING_AND_HR = [
  "products", "targets", "shops", "sales", "offers", "offer-accruals",
  "attendance", "payments", "cashback",
];

// Area Sales Executive / Field Sales Executive: place orders, check
// in/out — nothing else.
const FIELD_SALES = { canWrite: ["sales", "attendance"], canDelete: [] };

// Admin: everything Super Admin can, except Digital Signature management.
const ADMIN_MODULES = [...ALL_EXCEPT_ACCOUNTING_AND_HR, "accounting", "hr", "settings"];

const PERMS: Record<Role, { canWrite: string[]; canDelete: string[] }> = {
  "Manager": { canWrite: ["*"], canDelete: ["*"] },
  "Admin": { canWrite: ADMIN_MODULES, canDelete: ADMIN_MODULES },
  // Shown as "Manager": runs sales company-wide, no Accounts/HR/Settings.
  "Sales Manager": { canWrite: ALL_EXCEPT_ACCOUNTING_AND_HR, canDelete: ALL_EXCEPT_ACCOUNTING_AND_HR },
  "DSM": { canWrite: ALL_EXCEPT_ACCOUNTING_AND_HR, canDelete: ALL_EXCEPT_ACCOUNTING_AND_HR },
  "ASM": { canWrite: ALL_EXCEPT_ACCOUNTING_AND_HR, canDelete: ALL_EXCEPT_ACCOUNTING_AND_HR },
  "ASE": FIELD_SALES,
  "FSE": FIELD_SALES,
  "Support Staff": { canWrite: ["products"], canDelete: ["products"] },
  // Accounts & Finance: a separate login that gets only the ledger + collecting payments.
  "Administrative": { canWrite: ["accounting", "payments"], canDelete: ["accounting"] },
  // Accountant: income/expenses/payments/receivables/payables bookkeeping —
  // same direct write scope as Administrative. Not Super Admin: no HR,
  // Settings, or sales-floor writes. Sales/reports visibility is read-only
  // and company-wide (see full_roles overrides in core/views.py).
  "Accountant": { canWrite: ["accounting", "payments"], canDelete: ["accounting"] },
  // Warehouse: logs restock/damage entries (both under "products") and
  // views stock reports/Products & Stock — no delete.
  "Warehouse": { canWrite: ["products"], canDelete: [] },
  // HR & Admin: Employee Directory + Attendance only.
  "HR": { canWrite: ["hr", "attendance"], canDelete: ["hr"] },
};

type AuthCtx = {
  user: AuthUser | null;
  realUser: AuthUser | null;
  viewingAs: AuthUser | null;
  readOnly: boolean;
  canViewAs: boolean;
  viewableUsers: AuthUser[];
  ready: boolean;
  // Everyone who reports to realUser, directly or transitively. Empty until
  // HR sets "Reports To" on employees — see src/pages/hr.tsx.
  myTeam: TeamMember[];
  login: (email: string, password: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  logout: () => void;
  startViewAs: (email: string) => void;
  stopViewAs: () => void;
  can: (action: "write" | "delete", module: string) => boolean;
};

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [realUser, setRealUser] = useState<AuthUser | null>(null);
  const [viewingAs, setViewingAs] = useState<AuthUser | null>(null);
  const [ready, setReady] = useState(false);
  const [myTeam, setMyTeam] = useState<TeamMember[]>([]);
  // Full company directory — only Manager (Super Admin) is allowed to View
  // As anyone, so only their viewableUsers needs the whole roster; DSM/ASM
  // are built from myTeam (their own downline) instead, below.
  const [allEmployees, setAllEmployees] = useState<TeamMember[]>([]);

  // List endpoints may be paginated ({ count, results }) — same unwrapping as store.ts.
  const asList = (res: any): TeamMember[] => (Array.isArray(res) ? res : res?.results ?? []);

  const loadTeam = async () => {
    try {
      setMyTeam(asList(await apiFetch("/employees/team/")));
    } catch {
      setMyTeam([]);
    }
  };

  const loadAllEmployees = async () => {
    try {
      setAllEmployees(asList(await apiFetch("/employees/")));
    } catch {
      setAllEmployees([]);
    }
  };

  // On mount: if we have a token, confirm the session with /me and preload data.
  useEffect(() => {
    let cancelled = false;
    async function boot() {
      try {
        const raw = localStorage.getItem(AUTH_KEY);
        if (raw) setRealUser(JSON.parse(raw));
      } catch {
        /* ignore */
      }
      if (getAccess()) {
        try {
          const me = await apiFetch<AuthUser>("/auth/me/");
          if (!cancelled) {
            setRealUser(me);
            localStorage.setItem(AUTH_KEY, JSON.stringify(me));
            void hydrateAll();
            void loadTeam();
            void loadAllEmployees();
          }
        } catch {
          if (!cancelled) {
            clearTokens();
            setRealUser(null);
          }
        }
      }
      if (!cancelled) setReady(true);
    }
    void boot();

    // Any API call that fails auth (expired/invalid token) logs the user out.
    const onUnauthorized = () => {
      clearTokens();
      clearStore();
      setRealUser(null);
      setViewingAs(null);
      setMyTeam([]);
      setAllEmployees([]);
    };
    window.addEventListener("amc:unauthorized", onUnauthorized);
    return () => {
      cancelled = true;
      window.removeEventListener("amc:unauthorized", onUnauthorized);
    };
  }, []);

  const login: AuthCtx["login"] = async (email, password) => {
    const res = await apiLogin(email, password);
    if (!res.ok) return { ok: false, error: res.error };
    localStorage.setItem(AUTH_KEY, JSON.stringify(res.user));
    setRealUser(res.user);
    setViewingAs(null);
    clearStore();
    void hydrateAll();
    void loadTeam();
    void loadAllEmployees();
    return { ok: true };
  };

  const logout = () => {
    clearTokens();
    clearStore();
    setRealUser(null);
    setViewingAs(null);
    setMyTeam([]);
    setAllEmployees([]);
  };

  const canViewAs = !!realUser && VIEW_AS_ROLES.includes(realUser.role);

  const startViewAs: AuthCtx["startViewAs"] = (email) => {
    if (!realUser || !canViewAs) return;
    const target = viewableUsers.find((u) => u.email === email);
    if (target && target.email !== realUser.email) setViewingAs(target);
  };

  const stopViewAs = () => setViewingAs(null);

  const user = viewingAs ?? realUser;
  const readOnly = Boolean(viewingAs);

  // Manager (Super Admin) may View As anyone in the company. DSM/ASM may
  // only View As someone in their own downline (myTeam, from
  // GET /employees/team/ — DSM -> ASM -> ASE -> FSE via reports_to) — never
  // the whole company, and never their own manager or peers' teams, since
  // myTeam by construction contains only descendants, not upline.
  const toAuthUser = (e: TeamMember): AuthUser => ({
    name: e.name,
    email: e.email,
    id_number: e.id_no,
    role: e.designation,
    branch: realUser?.branch ?? "",
  });
  const viewableUsers = useMemo(() => {
    if (!realUser) return [];
    const source = isApprover(realUser.role) ? allEmployees : myTeam;
    return source
      .filter((e) => e.status !== "Pending" && e.email && e.email !== realUser.email)
      .map(toAuthUser);
  }, [realUser, allEmployees, myTeam]);

  const can: AuthCtx["can"] = (action, module) => {
    if (readOnly) return false; // impersonation is always read-only
    if (!realUser) return false;
    const p = PERMS[realUser.role];
    if (!p) return false;
    const list = action === "write" ? p.canWrite : p.canDelete;
    return list.includes("*") || list.includes(module);
  };

  return (
    <Ctx.Provider
      value={{
        user,
        realUser,
        viewingAs,
        readOnly,
        canViewAs,
        viewableUsers,
        ready,
        myTeam,
        login,
        logout,
        startViewAs,
        stopViewAs,
        can,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
