import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, PackageX, Wallet, Gift, UserX, Check, CheckCheck } from "lucide-react";
import { useCollection, COLLECTIONS } from "@/lib/store";
import { shopOutstanding } from "@/lib/finance";
import { stockPieces } from "@/lib/stock";
import { useAuth } from "@/lib/auth";
import type { Shop, Product, SalesOrder, Payment, Offer, AttendanceRow } from "@/lib/types";

type Alert = {
  id: string;
  tone: "danger" | "warning" | "info";
  icon: typeof Bell;
  title: string;
  detail: string;
  to: string;
};

const DAY = 86400000;

// Alerts are recomputed live from current data (stock, dues, offers,
// attendance) rather than stored as discrete events, so "read" is tracked
// separately here, per signed-in user, in localStorage. The read key is
// `id::detail` rather than just `id` — so if a dismissed alert's underlying
// condition changes (the due amount goes up, a different SKU's stock runs
// out under the same id shape), it reads as a new notification instead of
// silently staying marked read forever.
function readKeyFor(a: Alert) {
  return `${a.id}::${a.title}::${a.detail}`;
}

function loadReadKeys(email: string | undefined): Set<string> {
  if (!email || typeof window === "undefined") return new Set();
  try {
    const raw = localStorage.getItem(`amc:notif-read:${email}`);
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch {
    return new Set();
  }
}

function saveReadKeys(email: string | undefined, keys: Set<string>) {
  if (!email || typeof window === "undefined") return;
  try {
    // Cap stored keys so this can't grow forever as conditions churn.
    const trimmed = Array.from(keys).slice(-300);
    localStorage.setItem(`amc:notif-read:${email}`, JSON.stringify(trimmed));
  } catch {
    /* ignore */
  }
}

export function NotificationsBell() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const [readKeys, setReadKeys] = useState<Set<string>>(() => loadReadKeys(user?.email));

  // Reload read-state if the signed-in account changes (e.g. logout/login,
  // or "View As" switching the effective user).
  useEffect(() => {
    setReadKeys(loadReadKeys(user?.email));
  }, [user?.email]);

  const markRead = (a: Alert) => {
    setReadKeys((prev) => {
      if (prev.has(readKeyFor(a))) return prev;
      const next = new Set(prev);
      next.add(readKeyFor(a));
      saveReadKeys(user?.email, next);
      return next;
    });
  };

  const products = useCollection<Product>(COLLECTIONS.products.key, COLLECTIONS.products.seed).data;
  const shops = useCollection<Shop>(COLLECTIONS.shops.key, COLLECTIONS.shops.seed).data;
  const sales = useCollection<SalesOrder>(COLLECTIONS.sales.key, COLLECTIONS.sales.seed).data;
  const payments = useCollection<Payment>(COLLECTIONS.payments.key, COLLECTIONS.payments.seed).data;
  const offers = useCollection<Offer>(COLLECTIONS.offers.key, COLLECTIONS.offers.seed).data;
  const attendance = useCollection<AttendanceRow>(COLLECTIONS.attendance.key, COLLECTIONS.attendance.seed).data;

  const alerts = useMemo<Alert[]>(() => {
    const out: Alert[] = [];
    const now = Date.now();

    // Out of stock
    products
      .filter((p) => stockPieces(p) <= 0)
      .slice(0, 4)
      .forEach((p) =>
        out.push({ id: `out:${p.sku}`, tone: "danger", icon: PackageX, title: `${p.name} is out of stock`, detail: `${p.sku} · no units on hand`, to: `/products?focus=${encodeURIComponent(p.sku)}` }),
      );

    // Top outstanding dues
    shops
      .map((s) => ({ s, due: shopOutstanding(s.name, sales, payments) }))
      .filter((x) => x.due > 0)
      .sort((a, b) => b.due - a.due)
      .slice(0, 4)
      .forEach(({ s, due }) =>
        out.push({ id: `due:${s.code}`, tone: "warning", icon: Wallet, title: `${s.name} owes ৳${due.toLocaleString()}`, detail: `${s.area} · credit limit ৳${(s.credit || 0).toLocaleString()}`, to: `/shops?shop=${encodeURIComponent(s.code)}` }),
      );

    // Offers expiring within 14 days
    offers
      .filter((o) => o.status === "Active")
      .map((o) => ({ o, days: Math.ceil((new Date(o.end).getTime() - now) / DAY) }))
      .filter((x) => x.days >= 0 && x.days <= 14)
      .sort((a, b) => a.days - b.days)
      .slice(0, 3)
      .forEach(({ o, days }) =>
        out.push({ id: `offer:${o.id}`, tone: "info", icon: Gift, title: `${o.name} ends in ${days === 0 ? "today" : `${days}d`}`, detail: `${o.reward} · ends ${o.end}`, to: `/offers` }),
      );

    // Absent staff
    attendance
      .filter((a) => a.status === "Absent")
      .slice(0, 3)
      .forEach((a) =>
        out.push({ id: `abs:${a.id}`, tone: "danger", icon: UserX, title: `${a.name} is absent today`, detail: `${a.id} · no check-in recorded`, to: `/attendance` }),
      );

    return out;
  }, [products, shops, sales, payments, offers, attendance]);

  const unreadAlerts = useMemo(() => alerts.filter((a) => !readKeys.has(readKeyFor(a))), [alerts, readKeys]);
  const count = unreadAlerts.length;

  const markAllRead = () => {
    setReadKeys((prev) => {
      const next = new Set(prev);
      alerts.forEach((a) => next.add(readKeyFor(a)));
      saveReadKeys(user?.email, next);
      return next;
    });
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const toneCls: Record<Alert["tone"], string> = {
    danger: "bg-destructive/10 text-destructive",
    warning: "bg-warning/15 text-warning",
    info: "bg-info/10 text-info",
  };

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="relative rounded-lg p-2 hover:bg-accent"
        aria-label={`Notifications${count ? `, ${count} unread` : ""}`}
      >
        <Bell className="size-5" />
        {count > 0 && (
          <span className="absolute -right-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] font-semibold leading-4 text-destructive-foreground">
            {count > 9 ? "9+" : count}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 max-w-[90vw] overflow-hidden rounded-xl border bg-card shadow-xl">
          <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
            <div className="flex items-center gap-2">
              <div className="text-sm font-semibold">Notifications</div>
              {count > 0 && (
                <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive">{count} unread</span>
              )}
            </div>
            {alerts.length > 0 && count > 0 && (
              <button
                onClick={markAllRead}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <CheckCheck className="size-3.5" /> Mark all read
              </button>
            )}
          </div>
          <div className="max-h-[60vh] overflow-y-auto">
            {alerts.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-sm text-muted-foreground">
                <div className="grid size-10 place-items-center rounded-full bg-success/10 text-success">
                  <Check className="size-5" />
                </div>
                All clear — nothing needs attention.
              </div>
            ) : (
              alerts.map((a) => {
                const Icon = a.icon;
                const unread = !readKeys.has(readKeyFor(a));
                return (
                  <button
                    key={a.id}
                    onClick={() => {
                      markRead(a);
                      setOpen(false);
                      navigate(a.to);
                    }}
                    className={`flex w-full items-start gap-3 border-b border-border/60 px-4 py-3 text-left last:border-0 hover:bg-accent ${unread ? "bg-accent/40" : "opacity-60"}`}
                  >
                    <span className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg ${toneCls[a.tone]}`}>
                      <Icon className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="block truncate text-sm font-medium leading-snug">{a.title}</span>
                        {unread && <span className="size-1.5 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">{a.detail}</span>
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
