import { Link, useNavigate, useLocation } from "react-router-dom";
import { useEffect, useState, type ReactNode } from "react";
import {
  LayoutDashboard,
  Package,
  Store,
  ShoppingCart,
  Gift,
  Target,
  Users,
  CalendarCheck,
  BarChart3,
  Wallet,
  Building2,
  LogOut,
  Menu,
  X,
  Search,
  ChevronLeft,
  Eye,
  MoreHorizontal,
  SlidersHorizontal,
  UserCheck,
  Truck,
} from "lucide-react";
import { useCompany } from "@/lib/settings";
import { useAuth, roleLabel, type Role } from "@/lib/auth";
import { CommandPalette } from "./command-palette";
import { NotificationsBell } from "./notifications";
import { toast } from "sonner";

type NavItem = { to: string; label: string; short: string; icon: typeof LayoutDashboard; roles?: Role[] };

// 2026-09 role redesign: Super Admin (Manager) sees everything. DSM/ASM get
// everything except Accounts & Finance and HR. ASE/FSE (field sales) get only
// Sales/Attendance — no Stock, no other module. Administrative
// (Accounts & Finance) gets only Accounting + Reports. HR gets only Human
// Resources (Employees + Attendance). Keep in sync with PERMS in auth.tsx and
// accounts/permissions.py on the backend.
const FULL_ACCESS_MINUS_ACCOUNTS_HR: Role[] = ["Manager", "Admin", "Sales Manager", "DSM", "ASM"];
const FIELD_SALES_ROLES: Role[] = ["Manager", "Admin", "Sales Manager", "DSM", "ASM", "ASE", "FSE"];

const nav: NavItem[] = [
  { to: "/", label: "Dashboard", short: "Home", icon: LayoutDashboard },
  { to: "/sales", label: "Sales", short: "Sales", icon: ShoppingCart, roles: [...FIELD_SALES_ROLES, "Support Staff"] },
  { to: "/warehouse", label: "Warehouse", short: "Warehouse", icon: Truck, roles: ["Manager", "Admin", "Sales Manager", "Warehouse"] },
  { to: "/products", label: "Products & Stock", short: "Stock", icon: Package, roles: [...FULL_ACCESS_MINUS_ACCOUNTS_HR, "Support Staff", "Warehouse"] },
  // Dealers used to be its own menu item (roles: FULL_ACCESS_MINUS_ACCOUNTS_HR)
  // — merged into a tab on this page (src/pages/shops.tsx), which still only
  // shows that tab to the same Manager/DSM/ASM audience.
  { to: "/shops", label: "Dealers", short: "Dealers", icon: Store, roles: [...FULL_ACCESS_MINUS_ACCOUNTS_HR, "Support Staff"] },
  { to: "/offers", label: "Offers & Cashback", short: "Offers", icon: Gift, roles: FULL_ACCESS_MINUS_ACCOUNTS_HR },
  { to: "/targets", label: "Targets & Commission", short: "Targets", icon: Target, roles: FULL_ACCESS_MINUS_ACCOUNTS_HR },
  { to: "/team", label: "My Team", short: "Team", icon: Users, roles: [...FULL_ACCESS_MINUS_ACCOUNTS_HR, "ASE"] },
  { to: "/attendance", label: "Attendance", short: "Attendance", icon: CalendarCheck },
  { to: "/accounting", label: "Account & Finance", short: "Finance", icon: Wallet, roles: ["Manager", "Admin", "Administrative", "Accountant"] },
  { to: "/reports", label: "Reports", short: "Reports", icon: BarChart3, roles: ["Manager", "Admin", "Sales Manager", "DSM", "ASM", "Administrative", "Accountant", "Warehouse", "HR"] },
  { to: "/hr", label: "Human Resources", short: "HR", icon: UserCheck, roles: ["Manager", "Admin", "HR"] },
  { to: "/settings", label: "Settings", short: "Settings", icon: SlidersHorizontal, roles: FULL_ACCESS_MINUS_ACCOUNTS_HR },
];

const isActive = (to: string, pathname: string) =>
  to === "/" ? pathname === "/" : pathname.startsWith(to);

/** Company logo from Settings, falling back to the generic building glyph. */
export function BrandMark({ size = "size-9" }: { size?: string }) {
  const company = useCompany();
  if (company.logo) {
    return (
      <div className={`${size} overflow-hidden rounded-xl bg-white shadow-soft grid place-items-center`}>
        <img src={company.logo} alt={company.name} className="size-full object-contain" />
      </div>
    );
  }
  return (
    <div className={`${size} rounded-xl gradient-primary grid place-items-center text-primary-foreground shadow-soft`}>
      <Building2 className="size-5" />
    </div>
  );
}

export function AppShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const pathname = useLocation().pathname;
  const company = useCompany();
  const { user, ready, logout, viewingAs, canViewAs, viewableUsers, startViewAs, stopViewAs } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    if (ready && !user) navigate("/login", { replace: true });
  }, [user, ready, navigate]);

  // Global Ctrl/Cmd+K to open the command palette.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = mobileOpen ? "hidden" : prev;
    return () => {
      document.body.style.overflow = prev;
    };
  }, [mobileOpen]);

  if (!ready || !user) return null;

  const visibleNav = nav.filter((n) => !n.roles || n.roles.includes(user.role));
  // Page-level guard: typing a URL the role has no menu entry for shows a
  // notice instead of the page (the API refuses the data anyway).
  const blockedPage = nav.find((n) => n.to !== "/" && n.roles && isActive(n.to, pathname) && !n.roles.includes(user.role));
  const initials = user.name.split(" ").map((s) => s[0]).slice(0, 2).join("");

  const handleLogout = () => {
    logout();
    toast.success("Signed out");
    navigate("/login", { replace: true });
  };

  const NavList = ({ onNavigate }: { onNavigate?: () => void }) => (
    <>
      {visibleNav.map((item) => {
        const Icon = item.icon;
        const active = isActive(item.to, pathname);
        return (
          <Link
            key={item.to}
            to={item.to}
            onClick={onNavigate}
            className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all relative ${
              active
                ? "bg-primary text-primary-foreground shadow-soft"
                : "text-muted-foreground hover:bg-accent hover:text-foreground"
            }`}
            title={item.label}
          >
            <Icon className="size-4 shrink-0" />
            {!collapsed && <span>{item.label}</span>}
            {active && !collapsed && <div className="ml-auto size-1.5 rounded-full bg-primary-foreground/80" />}
          </Link>
        );
      })}
    </>
  );

  return (
    <div className="min-h-screen flex bg-background">
      {/* Desktop sidebar */}
      <aside
        className={`${collapsed ? "w-[72px]" : "w-64"} hidden md:flex flex-col border-r bg-card transition-all duration-300`}
      >
        <div className="h-16 flex items-center gap-2 px-4 border-b">
          <BrandMark />
          {!collapsed && (
            <div className="leading-tight min-w-0">
              <div className="font-semibold text-sm truncate">{company.name}</div>
              <div className="text-[10px] text-muted-foreground uppercase tracking-wider truncate">{company.tagline}</div>
            </div>
          )}
        </div>
        <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-0.5">
          <NavList />
        </nav>
        <div className="p-3 border-t">
          {!collapsed && (
            <div className="mb-3 rounded-lg bg-muted/50 p-3">
              <div className="text-[10px] uppercase text-muted-foreground">Role</div>
              <div className="text-xs font-semibold mt-1">{roleLabel(user.role)}</div>
              <div className="text-[11px] text-muted-foreground truncate">{user.branch}</div>
            </div>
          )}
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-muted-foreground hover:bg-accent"
          >
            <ChevronLeft className={`size-4 transition-transform ${collapsed ? "rotate-180" : ""}`} />
            {!collapsed && <span>Collapse</span>}
          </button>
        </div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-foreground/40" onClick={() => setMobileOpen(false)} />
          <aside className="absolute left-0 top-0 h-full w-72 max-w-[85%] bg-card border-r flex flex-col animate-in slide-in-from-left duration-200">
            <div className="pt-safe h-16 min-h-16 flex items-center justify-between px-4 border-b">
              <div className="flex items-center gap-2 min-w-0">
                <BrandMark />
                <div className="min-w-0">
                  <div className="font-semibold truncate">{company.name}</div>
                  <div className="text-[10px] text-muted-foreground truncate">{roleLabel(user.role)}</div>
                </div>
              </div>
              <button onClick={() => setMobileOpen(false)} aria-label="Close menu">
                <X className="size-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-2 space-y-0.5">
              <NavList onNavigate={() => setMobileOpen(false)} />
            </nav>
            <div className="border-t p-2 pb-safe">
              <button
                onClick={handleLogout}
                className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm text-muted-foreground hover:bg-accent"
              >
                <LogOut className="size-4" /> Sign out
              </button>
            </div>
          </aside>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        {/* Header */}
        <header className="pt-safe min-h-16 border-b bg-card/70 backdrop-blur sticky top-0 z-30 flex items-center gap-3 px-4 md:px-6">
          <button className="md:hidden" onClick={() => setMobileOpen(true)} aria-label="Open menu">
            <Menu className="size-5" />
          </button>
          <button
            onClick={() => setPaletteOpen(true)}
            className="hidden sm:flex items-center gap-2 flex-1 max-w-md bg-muted/60 rounded-lg px-3 py-2 text-left transition-colors hover:bg-muted"
          >
            <Search className="size-4 text-muted-foreground" />
            <span className="flex-1 text-sm text-muted-foreground">Search dealers, products, invoices...</span>
            <kbd className="hidden lg:inline text-[10px] px-1.5 py-0.5 rounded bg-background border text-muted-foreground">Ctrl K</kbd>
          </button>
          <button
            onClick={() => setPaletteOpen(true)}
            className="sm:hidden p-2 rounded-lg hover:bg-accent"
            aria-label="Search"
          >
            <Search className="size-5" />
          </button>
          <div className="flex-1 sm:hidden" />
          {canViewAs && !viewingAs && (
            <select
              value=""
              onChange={(e) => e.target.value && startViewAs(e.target.value)}
              className="hidden lg:block h-9 rounded-md border bg-background px-2 text-xs"
              aria-label="View as user"
            >
              <option value="">View as…</option>
              {viewableUsers.map((u) => (
                <option key={u.email} value={u.email}>
                  {u.name} — {roleLabel(u.role)}
                </option>
              ))}
            </select>
          )}
          <NotificationsBell />
          <div className="flex items-center gap-2 pl-2 border-l">
            <div className="size-9 rounded-full gradient-primary grid place-items-center text-primary-foreground text-sm font-semibold">
              {initials}
            </div>
            <div className="hidden md:block leading-tight">
              <div className="text-sm font-medium">{user.name}</div>
              <div className="text-[10px] text-muted-foreground">{user.email}</div>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="p-2 rounded-lg text-muted-foreground hover:bg-accent"
            aria-label="Logout"
            title="Sign out"
          >
            <LogOut className="size-4" />
          </button>
        </header>

        {viewingAs && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b bg-warning/10 px-4 py-2 text-sm md:px-6">
            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
              <Eye className="size-4 text-warning" />
              Viewing as {viewingAs.name} · {roleLabel(viewingAs.role)}
            </span>
            <span className="text-xs text-muted-foreground">Read-only — editing is disabled while viewing another user.</span>
            <button
              onClick={stopViewAs}
              className="ml-auto inline-flex items-center gap-1 rounded-md border bg-background px-2.5 py-1 text-xs font-medium hover:bg-accent"
            >
              <X className="size-3.5" /> Exit view
            </button>
          </div>
        )}

        {/* Main content with page header */}
        <main className="flex-1 p-4 md:p-6 max-w-[1600px] w-full mx-auto">
          <div className="flex flex-wrap items-end justify-between gap-3 mb-6">
            <div className="min-w-0">
              <h1 className="text-2xl md:text-3xl font-bold tracking-tight truncate">{title}</h1>
              {subtitle && <p className="text-sm text-muted-foreground mt-1">{subtitle}</p>}
            </div>
            {actions && !blockedPage && <div className="flex flex-wrap gap-2">{actions}</div>}
          </div>
          {blockedPage ? (
            <div className="rounded-2xl border border-dashed bg-card p-10 text-center text-sm text-muted-foreground">
              Your role ({roleLabel(user.role)}) doesn't have access to {blockedPage.label}.
            </div>
          ) : (
            children
          )}
        </main>

        {/* Mobile bottom navigation — native app-style tab bar */}
        <nav className="md:hidden sticky bottom-0 z-20 border-t bg-card/95 backdrop-blur pb-safe shadow-[0_-1px_10px_-4px_rgba(0,0,0,0.15)]">
          <div className="grid grid-cols-5">
            {visibleNav.slice(0, 4).map((item) => {
              const Icon = item.icon;
              const active = isActive(item.to, pathname);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={active ? "page" : undefined}
                  className={`relative flex flex-col items-center gap-1 pt-2 pb-1.5 text-[10px] font-medium transition-colors ${
                    active ? "text-primary" : "text-muted-foreground active:text-foreground"
                  }`}
                >
                  {active && <span className="absolute top-0 h-0.5 w-8 rounded-full bg-primary" />}
                  <Icon className={`size-5 transition-transform ${active ? "scale-110" : ""}`} />
                  <span className="leading-none">{item.short}</span>
                </Link>
              );
            })}
            <button
              onClick={() => setMobileOpen(true)}
              className="relative flex flex-col items-center gap-1 pt-2 pb-1.5 text-[10px] font-medium text-muted-foreground active:text-foreground"
              aria-label="More menu"
            >
              <MoreHorizontal className="size-5" />
              <span className="leading-none">More</span>
            </button>
          </div>
        </nav>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}

export function Card({
  title,
  children,
  className = "",
  action,
}: {
  title?: string;
  children: ReactNode;
  className?: string;
  action?: ReactNode;
}) {
  return (
    <div className={`rounded-2xl border bg-card p-5 shadow-soft ${className}`}>
      {(title || action) && (
        <div className="mb-4 flex items-center justify-between">
          {title && <h3 className="text-sm font-semibold text-foreground">{title}</h3>}
          {action}
        </div>
      )}
      {children}
    </div>
  );
}

/** KPI tile in the SalesMonitor style: rounded-2xl card with a soft gradient orb. */
export function StatCard({
  label,
  value,
  hint,
  tone = "default",
  icon,
  onClick,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: "default" | "success" | "danger" | "warning" | "info";
  icon?: ReactNode;
  onClick?: () => void;
}) {
  const grad =
    tone === "success"
      ? "gradient-success"
      : tone === "danger"
      ? "gradient-danger"
      : tone === "warning"
      ? "gradient-warning"
      : tone === "info"
      ? "gradient-info"
      : "gradient-primary";
  const valueTone =
    tone === "success"
      ? "text-success"
      : tone === "danger"
      ? "text-destructive"
      : tone === "warning"
      ? "text-warning"
      : tone === "info"
      ? "text-info"
      : "text-foreground";
  const interactive = onClick
    ? "cursor-pointer transition-all hover:-translate-y-0.5 hover:shadow-md"
    : "transition-shadow hover:shadow-md";
  return (
    <div
      onClick={onClick}
      role={onClick ? "button" : undefined}
      className={`relative overflow-hidden rounded-2xl border bg-card p-5 shadow-soft ${interactive}`}
    >
      <div className={`pointer-events-none absolute -top-8 -right-8 size-28 rounded-full opacity-20 ${grad}`} />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs uppercase tracking-wider text-muted-foreground font-medium">{label}</div>
          <div className={`mt-2 text-2xl font-bold ${valueTone}`}>{value}</div>
          {hint != null && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
        </div>
        {icon && (
          <div className={`size-11 shrink-0 rounded-xl ${grad} grid place-items-center text-primary-foreground shadow-soft`}>
            {icon}
          </div>
        )}
      </div>
    </div>
  );
}

export function StatBadge({ tone, children }: { tone: "up" | "down" | "neutral"; children: ReactNode }) {
  const cls =
    tone === "up"
      ? "bg-success/10 text-success border-success/20"
      : tone === "down"
      ? "bg-destructive/10 text-destructive border-destructive/20"
      : "bg-muted text-muted-foreground border-border";
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${cls}`}>
      {children}
    </span>
  );
}

export function Pill({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "success" | "warning" | "danger" | "info" }) {
  const map: Record<string, string> = {
    neutral: "bg-muted text-muted-foreground border-border",
    success: "bg-success/10 text-success border-success/20",
    warning: "bg-warning/15 text-warning border-warning/20",
    danger: "bg-destructive/10 text-destructive border-destructive/20",
    info: "bg-info/10 text-info border-info/20",
  };
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${map[tone]}`}>
      {children}
    </span>
  );
}

/** Maps a sales/payout status string to a Pill tone. Shared across modules. */
export function statusTone(status: string): "neutral" | "success" | "warning" | "danger" | "info" {
  switch (status) {
    case "Paid":
      return "success";
    case "Partial":
    case "Pending Payout":
      return "warning";
    case "Due":
      return "danger";
    case "Accruing":
      return "info";
    default:
      return "neutral";
  }
}
