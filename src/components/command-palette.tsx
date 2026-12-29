import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Search,
  Store,
  Package,
  ShoppingCart,
  CornerDownLeft,
  ArrowRight,
  LayoutDashboard,
  Gift,
  Target,
  CalendarCheck,
  Wallet,
  BarChart3,
  UserCheck,
  SlidersHorizontal,
  Truck,
} from "lucide-react";
import { useCollection, COLLECTIONS } from "@/lib/store";
import { invoicePaidInfo } from "@/lib/finance";
import { useAuth, type Role } from "@/lib/auth";
import type { Shop, Product, SalesOrder, Payment } from "@/lib/types";

type Cmd = {
  id: string;
  group: "Pages" | "Dealers" | "Products" | "Invoices";
  label: string;
  sub?: string;
  icon: typeof Search;
  to: string;
};

// Keep in sync with the nav matrix in app-shell.tsx / PERMS in auth.tsx.
const FULL_ACCESS_MINUS_ACCOUNTS_HR: Role[] = ["Manager", "Admin", "Sales Manager", "DSM", "ASM"];
const FIELD_SALES_ROLES: Role[] = ["Manager", "Admin", "Sales Manager", "DSM", "ASM", "ASE", "FSE"];

const PAGES: { label: string; to: string; icon: typeof Search; roles?: Role[] }[] = [
  { label: "Dashboard", to: "/", icon: LayoutDashboard },
  { label: "Sales", to: "/sales", icon: ShoppingCart, roles: [...FIELD_SALES_ROLES, "Support Staff"] },
  { label: "Warehouse", to: "/warehouse", icon: Truck, roles: ["Manager", "Admin", "Sales Manager", "Warehouse"] },
  { label: "Products & Stock", to: "/products", icon: Package, roles: [...FULL_ACCESS_MINUS_ACCOUNTS_HR, "Support Staff", "Warehouse"] },
  // Dealers merged into a tab on this page — no longer a separate entry here.
  { label: "Dealers", to: "/shops", icon: Store, roles: [...FULL_ACCESS_MINUS_ACCOUNTS_HR, "Support Staff"] },
  { label: "Offers & Cashback", to: "/offers", icon: Gift, roles: FULL_ACCESS_MINUS_ACCOUNTS_HR },
  { label: "Targets & Commission", to: "/targets", icon: Target, roles: FULL_ACCESS_MINUS_ACCOUNTS_HR },
  { label: "Attendance", to: "/attendance", icon: CalendarCheck },
  { label: "Account & Finance", to: "/accounting", icon: Wallet, roles: ["Manager", "Admin", "Administrative", "Accountant"] },
  { label: "Reports", to: "/reports", icon: BarChart3, roles: ["Manager", "Admin", "Sales Manager", "DSM", "ASM", "Administrative", "Accountant", "Warehouse", "HR"] },
  { label: "Human Resources", to: "/hr", icon: UserCheck, roles: ["Manager", "Admin", "HR"] },
  { label: "Settings", to: "/settings", icon: SlidersHorizontal, roles: FULL_ACCESS_MINUS_ACCOUNTS_HR },
];

const GROUP_ORDER: Cmd["group"][] = ["Pages", "Dealers", "Products", "Invoices"];

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const shops = useCollection<Shop>(COLLECTIONS.shops.key, COLLECTIONS.shops.seed).data;
  const products = useCollection<Product>(COLLECTIONS.products.key, COLLECTIONS.products.seed).data;
  const sales = useCollection<SalesOrder>(COLLECTIONS.sales.key, COLLECTIONS.sales.seed).data;
  const payments = useCollection<Payment>(COLLECTIONS.payments.key, COLLECTIONS.payments.seed).data;
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActive(0);
      // focus after the element mounts
      const t = setTimeout(() => inputRef.current?.focus(), 20);
      return () => clearTimeout(t);
    }
  }, [open]);

  const visiblePages = useMemo(
    () => PAGES.filter((p) => !p.roles || (user && p.roles.includes(user.role as Role))),
    [user],
  );

  const results = useMemo<Cmd[]>(() => {
    const q = query.trim().toLowerCase();
    const out: Cmd[] = [];

    const pageMatches = visiblePages.filter((p) => !q || p.label.toLowerCase().includes(q));
    (q ? pageMatches : visiblePages).slice(0, q ? 6 : 6).forEach((p) =>
      out.push({ id: `page:${p.to}`, group: "Pages", label: p.label, sub: "Go to page", icon: p.icon, to: p.to }),
    );

    if (q) {
      shops
        .filter((s) =>
          [s.name, s.code, s.owner, s.area, s.territory].some((v) => String(v ?? "").toLowerCase().includes(q)),
        )
        .slice(0, 6)
        .forEach((s) =>
          out.push({ id: `shop:${s.code}`, group: "Dealers", label: s.name, sub: `${s.code} · ${s.area}`, icon: Store, to: `/shops?shop=${encodeURIComponent(s.code)}` }),
        );

      products
        .filter((p) =>
          [p.name, p.sku, p.brand, p.category].some((v) => String(v ?? "").toLowerCase().includes(q)),
        )
        .slice(0, 6)
        .forEach((p) =>
          out.push({ id: `prod:${p.sku}`, group: "Products", label: p.name, sub: `${p.sku} · ${p.brand}`, icon: Package, to: `/products?focus=${encodeURIComponent(p.sku)}` }),
        );

      sales
        .filter((s) => [s.id, s.shop, s.sr].some((v) => String(v ?? "").toLowerCase().includes(q)))
        .slice(0, 6)
        .forEach((s) => {
          const info = invoicePaidInfo(s, payments);
          out.push({
            id: `inv:${s.id}`,
            group: "Invoices",
            label: s.id,
            sub: `${s.shop} · ৳${s.amount.toLocaleString()} · ${info.status}`,
            icon: ShoppingCart,
            to: `/sales?invoice=${encodeURIComponent(s.id)}`,
          });
        });
    }

    return out;
  }, [query, visiblePages, shops, products, sales, payments]);

  useEffect(() => {
    setActive(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActive((a) => Math.min(a + 1, results.length - 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActive((a) => Math.max(a - 1, 0));
      } else if (e.key === "Enter") {
        e.preventDefault();
        const sel = results[active];
        if (sel) go(sel.to);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, results, active]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-idx="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const go = (to: string) => {
    onClose();
    navigate(to);
  };

  if (!open) return null;

  let flatIdx = -1;

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label="Command palette">
      <div className="absolute inset-0 bg-foreground/40 backdrop-blur-sm" onClick={onClose} />
      <div className="absolute inset-x-0 top-0 sm:left-1/2 sm:top-[12vh] sm:w-[92%] sm:max-w-xl sm:-translate-x-1/2">
        <div className="flex h-[100dvh] flex-col overflow-hidden border bg-card shadow-2xl sm:block sm:h-auto sm:rounded-2xl">
          <div className="pt-safe flex items-center gap-3 border-b px-4">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search dealers, products, invoices or jump to a page…"
              className="h-14 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
            <kbd className="hidden sm:inline rounded border bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">Esc</kbd>
          </div>

          <div ref={listRef} className="flex-1 overflow-y-auto p-2 sm:max-h-[52vh] sm:flex-none">
            {results.length === 0 ? (
              <div className="py-12 text-center text-sm text-muted-foreground">
                No matches for “{query}”.
              </div>
            ) : (
              GROUP_ORDER.filter((g) => results.some((r) => r.group === g)).map((group) => (
                <div key={group} className="mb-1">
                  <div className="px-2 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {group}
                  </div>
                  {results
                    .filter((r) => r.group === group)
                    .map((r) => {
                      flatIdx += 1;
                      const idx = flatIdx;
                      const Icon = r.icon;
                      const isActive = idx === active;
                      return (
                        <button
                          key={r.id}
                          data-idx={idx}
                          onMouseEnter={() => setActive(idx)}
                          onClick={() => go(r.to)}
                          className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm transition-colors ${
                            isActive ? "bg-primary text-primary-foreground" : "hover:bg-accent"
                          }`}
                        >
                          <span
                            className={`grid size-8 shrink-0 place-items-center rounded-md ${
                              isActive ? "bg-primary-foreground/15" : "bg-muted"
                            }`}
                          >
                            <Icon className="size-4" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">{r.label}</span>
                            {r.sub && (
                              <span className={`block truncate text-xs ${isActive ? "text-primary-foreground/80" : "text-muted-foreground"}`}>
                                {r.sub}
                              </span>
                            )}
                          </span>
                          {isActive ? (
                            <CornerDownLeft className="size-3.5 shrink-0 opacity-80" />
                          ) : (
                            <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" />
                          )}
                        </button>
                      );
                    })}
                </div>
              ))
            )}
          </div>

          <div className="flex items-center gap-4 border-t px-4 py-2 pb-safe text-[11px] text-muted-foreground sm:pb-2">
            <span className="flex items-center gap-1"><kbd className="rounded border bg-muted px-1 py-0.5">↑</kbd><kbd className="rounded border bg-muted px-1 py-0.5">↓</kbd> navigate</span>
            <span className="flex items-center gap-1"><kbd className="rounded border bg-muted px-1 py-0.5">↵</kbd> open</span>
            <span className="ml-auto hidden sm:inline">A.M.C. Agency</span>
          </div>
        </div>
      </div>
    </div>
  );
}
