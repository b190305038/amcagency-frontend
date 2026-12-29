import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2, Search, PackageX, Gift } from "lucide-react";
import { GlassModal } from "./glass-modal";
import { ProductImage } from "./product-image";
import { SearchableSelect } from "./searchable-select";
import { useAuth } from "@/lib/auth";
import { readCollection, COLLECTIONS } from "@/lib/store";
import { computeOfferOutcome, offerCoversLine } from "@/lib/finance";
import { isCartonProduct, stockPieces, linePieces, formatPieces } from "@/lib/stock";
import { fetchReservations } from "@/lib/workflow";
import type { Offer } from "@/lib/types";
import { toast } from "sonner";
import type { InvoiceLine } from "./invoice-view";
import { localISO } from "@/lib/utils";

type Line = { sku: string; qty: number };

// A Carton-tracked product (unit_type === "Carton") prices and sells by the
// carton — `cartonPrice`, not the generic `price` field, which the Products
// form only ever sets for PCS items (so it's 0/stale on a Carton product).
function unitPrice(p: any): number {
  if (!p) return 0;
  return isCartonProduct(p) ? Number(p.cartonPrice) || 0 : Number(p.price) || Number(p.piecePrice) || 0;
}
function unitSuffix(p: any): string {
  return isCartonProduct(p) ? "/ctn" : "";
}

export type NewSalePayload = {
  id: string;
  date: string;
  shop: string;
  sr: string;
  srEmail: string;
  items: number; // total units incl. free
  gross: number; // value of the paid lines
  discount: number; // monetary discount / retail value of free goods
  vatPercent: number; // VAT % applied on gross
  vat: number; // VAT amount
  amount: number; // net value charged, incl. VAT
  offer: string;
  lines: InvoiceLine[]; // paid lines + any auto-added free lines
  extraDiscountType: "" | "percent" | "fixed";
  extraDiscountValue: number;
};

export function SalesEntryModal({
  open,
  onClose,
  onSubmit,
  nextInvoiceId,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (payload: NewSalePayload) => Promise<boolean> | boolean | void;
  nextInvoiceId: string;
}) {
  const { user, myTeam } = useAuth();
  const products = readCollection<any>(COLLECTIONS.products.key, COLLECTIONS.products.seed);
  const shopsAll = readCollection<any>(COLLECTIONS.shops.key, COLLECTIONS.shops.seed);
  const offersAll = readCollection<Offer>(COLLECTIONS.offers.key, COLLECTIONS.offers.seed);
  const salesmenAll = readCollection<any>(COLLECTIONS.salesmen.key, COLLECTIONS.salesmen.seed);
  const employeesAll = readCollection<any>(COLLECTIONS.employees.key, COLLECTIONS.employees.seed);

  const isSR = user?.role === "FSE";

  // Every Manager/ASM/ASE/SE, for the New Order dropdown: the sales force (salesmen,
  // still unrestricted — that table isn't linked to an Employee login yet) plus
  // any employee the signed-in user may raise an order on behalf of: themselves,
  // or someone in their own downline (myTeam, from GET /employees/team/). This
  // mirrors the backend's hierarchy check in SalesOrderSerializer.validate() —
  // picking someone outside your downline here would just get rejected on submit.
  const officers = useMemo(() => {
    const emailByName = new Map<string, string>();
    for (const e of employeesAll) {
      if (e?.name && e?.email && !emailByName.has(e.name)) emailByName.set(e.name, e.email);
    }
    const teamEmails = new Set(myTeam.map((t) => t.email));
    // Super Admin may raise a sale for ANY employee — mirrors the backend's
    // own exemption (SalesOrderSerializer.validate(): the downline check
    // only applies when `user.role != "Manager"`). Everyone else is
    // restricted to themselves + their own downline (myTeam), same as
    // before — picking outside that here would just get rejected on submit.
    const officerEmployees =
      ["Manager", "Admin", "Sales Manager"].includes(user?.role ?? "")
        ? employeesAll.filter((e) => e?.email && e.status !== "Pending")
        : employeesAll.filter((e) => e?.email && (e.email === user?.email || teamEmails.has(e.email)));
    const names = new Set<string>([
      ...salesmenAll.map((s) => s?.name).filter(Boolean),
      ...officerEmployees.map((e) => e?.name).filter(Boolean),
    ]);
    if (user?.name) names.add(user.name);
    if (user?.name && user?.email && !emailByName.has(user.name)) emailByName.set(user.name, user.email);
    return Array.from(names)
      .sort()
      .map((name) => ({ name, email: emailByName.get(name) || "" }));
  }, [salesmenAll, employeesAll, myTeam, user?.name, user?.email]);
  const visibleShops = useMemo(
    () => (isSR ? shopsAll.filter((s) => s.srEmail === user?.email) : shopsAll),
    [shopsAll, isSR, user?.email],
  );

  const outletOptions = useMemo(
    () => visibleShops.map((s) => ({ value: s.code, label: `${s.name} — ${s.category}`, sub: s.code })),
    [visibleShops],
  );

  const [shopCode, setShopCode] = useState("");
  const [sr, setSr] = useState(user?.name ?? "");
  // Chosen offer ids. One offer per product: two chosen offers may never
  // cover the same cart product (checked in toggleOffer + auto-pick).
  const [chosenOffers, setChosenOffers] = useState<string[]>([]);
  // Until the user ticks/unticks an offer themselves, offers that are the
  // only qualifying one for their products are applied automatically.
  const [autoOffers, setAutoOffers] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  // {sku: pieces} reserved by other Pending orders — not available here.
  const [reserved, setReserved] = useState<Record<string, number>>({});
  useEffect(() => {
    if (open) void fetchReservations().then(setReserved);
  }, [open]);
  const [lines, setLines] = useState<Line[]>([]);
  const [catalogQuery, setCatalogQuery] = useState("");
  // Optional, non-mandatory taka discount on top of any offer discount —
  // e.g. the officer negotiates a bit off at the point of sale. Purely
  // additive to the offer math above; leave blank/0 and nothing changes.
  const [extraDiscount, setExtraDiscount] = useState("");
  const [extraDiscountType, setExtraDiscountType] = useState<"fixed" | "percent">("fixed");
  // VAT %, applied on the gross (pre-discount) value — leave blank/0 for no VAT.
  const [vatPercent, setVatPercent] = useState("");

  // Products shown in the pick-a-product panel (all products, filtered by the search box).
  const catalog = useMemo(() => {
    const q = catalogQuery.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) =>
      [p.name, p.sku, p.brand, p.category].some((v) => String(v ?? "").toLowerCase().includes(q)),
    );
  }, [products, catalogQuery]);

  // Add a product to the cart (increment if already added).
  const addProduct = (sku: string) =>
    setLines((prev) => {
      const found = prev.find((l) => l.sku === sku);
      if (found) return prev.map((l) => (l.sku === sku ? { ...l, qty: (Number(l.qty) || 0) + 1 } : l));
      return [...prev.filter((l) => l.sku), { sku, qty: 1 }];
    });

  const shop = visibleShops.find((s) => s.code === shopCode);

  // Offer dropdown filtered to offers applicable to the shop's category and currently Active.
  const applicableOffers = useMemo(() => {
    if (!shop) return offersAll.filter((o) => o.status === "Active");
    return offersAll.filter((o) => {
      if (o.status !== "Active") return false;
      const eligible = String(o.eligible || "").toLowerCase();
      if (eligible.includes("all")) return true;
      return eligible.includes(String(shop.category).toLowerCase().split(" ")[0]);
    });
  }, [offersAll, shop]);

  const enrichedLines: InvoiceLine[] = lines
    .filter((l) => l.sku)
    .map((l) => {
      const p = products.find((x) => x.sku === l.sku);
      return {
        sku: l.sku,
        name: p?.name ?? l.sku,
        qty: Number(l.qty) || 0,
        price: unitPrice(p),
        unit_type: isCartonProduct(p) ? "Carton" : "PCS",
      };
    });

  // Every active offer the cart currently qualifies for, with the cart
  // products it covers.
  const offerEvals = useMemo(
    () =>
      applicableOffers.map((o) => {
        const outcome = computeOfferOutcome(o, enrichedLines, products);
        const covers = new Set(enrichedLines.filter((l) => offerCoversLine(o, l)).map((l) => l.sku));
        return { offer: o, outcome, covers };
      }),
    [applicableOffers, enrichedLines, products],
  );
  const overlaps = (a: Set<string>, b: Set<string>) => [...a].some((x) => b.has(x));

  // Auto-pick: an offer is applied automatically only when it qualifies and
  // no OTHER qualifying offer covers any of the same products — otherwise
  // the user must choose (spec: never combine offers on one product).
  const autoPicked = useMemo(() => {
    const q = offerEvals.filter((e) => e.outcome.qualifies && e.covers.size > 0);
    return q.filter((e) => !q.some((o) => o !== e && overlaps(o.covers, e.covers))).map((e) => e.offer.id);
  }, [offerEvals]);
  const conflicting = useMemo(() => {
    const q = offerEvals.filter((e) => e.outcome.qualifies && e.covers.size > 0);
    return q.filter((e) => q.some((o) => o !== e && overlaps(o.covers, e.covers)));
  }, [offerEvals]);
  const activeIds = autoOffers ? autoPicked : chosenOffers;
  const activeEvals = offerEvals.filter((e) => activeIds.includes(e.offer.id));

  const toggleOffer = (id: string) => {
    const base = autoOffers ? autoPicked : chosenOffers;
    setAutoOffers(false);
    if (base.includes(id)) return setChosenOffers(base.filter((x) => x !== id));
    const target = offerEvals.find((e) => e.offer.id === id);
    const clash = offerEvals.find((e) => base.includes(e.offer.id) && target && overlaps(e.covers, target.covers));
    if (clash && target) {
      toast.error(`${target.offer.name} covers the same product(s) as ${clash.offer.name} — only one offer per product. Untick ${clash.offer.name} first.`);
      return;
    }
    setChosenOffers([...base, id]);
  };

  // Combine the chosen offers (disjoint products, so they simply add up).
  const gross = enrichedLines.reduce((s, l) => s + l.qty * l.price, 0);
  const qualifyingActive = activeEvals.filter((e) => e.outcome.qualifies);
  // Monetary discount only: a Buy-X-Get-Y freebie is a separate ৳0 line, so it
  // neither adds to nor subtracts from the payable amount.
  const discount = Math.min(gross, qualifyingActive.reduce((s, e) => s + (e.outcome.gross - e.outcome.net), 0));
  const freeGoodsValue = qualifyingActive.reduce((s, e) => s + (e.outcome.net === e.outcome.gross ? e.outcome.discount : 0), 0);
  const net = Math.max(0, gross - discount);
  const freeLines = qualifyingActive.flatMap((e) => e.outcome.freeLines);
  const allLines = [...enrichedLines, ...freeLines];
  const itemCount = allLines.reduce((s, l) => s + l.qty, 0);
  const offer = qualifyingActive.map((e) => e.offer.name).join(", ");

  // Extra manual discount on top of the offer math — % of the net or a fixed
  // taka amount; optional, clamped so the invoice never goes below zero.
  const extraValue = Math.max(0, Number(extraDiscount) || 0);
  const extraDiscountNum = Math.min(
    net,
    extraDiscountType === "percent" ? Math.round((net * Math.min(100, extraValue)) / 100) : extraValue,
  );
  const finalDiscount = discount + extraDiscountNum;
  const finalNet = net - extraDiscountNum;

  // Stock check against what's actually free: on hand minus other pending
  // orders' reservations, paid + free lines together, in pieces.
  const availablePcs = (p: any) => Math.max(0, stockPieces(p) - (reserved[p?.sku] || 0));
  const shortages = useMemo(() => {
    const need = new Map<string, number>();
    for (const l of allLines) {
      const p = products.find((x) => x.sku === l.sku);
      need.set(l.sku, (need.get(l.sku) || 0) + linePieces(p, l.qty, l.unit_type));
    }
    const out: string[] = [];
    for (const [sku, pcs] of need) {
      const p = products.find((x) => x.sku === sku);
      if (p && pcs > availablePcs(p)) out.push(`${p.name}: need ${formatPieces(p, pcs)}, available ${formatPieces(p, availablePcs(p))}`);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allLines.map((l) => `${l.sku}:${l.qty}:${l.unit_type}`).join("|"), products, reserved]);

  // VAT is a percentage of the NET value (after discount) — standard
  // invoicing: tax applies to what's actually being charged, not the
  // pre-discount list price. Grand Total = Net (after discount) + VAT.
  const vatPercentNum = Math.max(0, Math.min(100, Number(vatPercent) || 0));
  const vatAmount = Math.round((finalNet * vatPercentNum) / 100);
  const grandTotal = finalNet + vatAmount;

  const reset = () => {
    setShopCode("");
    setSr(user?.name ?? "");
    setChosenOffers([]);
    setAutoOffers(true);
    setLines([]);
    setCatalogQuery("");
    setExtraDiscount("");
    setExtraDiscountType("fixed");
    setVatPercent("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!shop) return toast.error("Select a dealer");
    if (!sr) return toast.error("Select a sales officer");
    if (enrichedLines.length === 0) return toast.error("Add at least one product");
    if (enrichedLines.some((l) => l.qty <= 0)) return toast.error("Every product needs a quantity of at least 1");
    if (shortages.length) return toast.error(`Not enough stock — ${shortages.join("; ")}`);

    const srEmail = officers.find((o) => o.name === sr)?.email || (sr === user?.name ? user!.email : "");

    setSubmitting(true);
    const ok = await onSubmit({
      id: nextInvoiceId,
      date: localISO(),
      shop: shop.name,
      sr,
      srEmail,
      items: itemCount,
      gross,
      discount: finalDiscount,
      vatPercent: vatPercentNum,
      vat: vatAmount,
      amount: grandTotal,
      offer,
      lines: allLines,
      extraDiscountType: extraDiscountNum > 0 ? extraDiscountType : "",
      extraDiscountValue: extraDiscountNum > 0 ? extraValue : 0,
    });
    setSubmitting(false);
    if (ok !== false) {
      reset();
      void fetchReservations().then(setReserved);
    }
  };

  return (
    <GlassModal
      open={open}
      onClose={() => {
        reset();
        onClose();
      }}
      title="New Order"
      description={`Order ${nextInvoiceId} · ${user?.name} · goes to Pending Orders`}
      size="xl"
      footer={
        <>
          <button
            type="button"
            onClick={() => {
              reset();
              onClose();
            }}
            className="rounded-md border border-input bg-white/70 px-3 py-1.5 text-sm hover:bg-white"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="sales-entry-form"
            disabled={submitting}
            className="rounded-lg bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60"
          >
            {submitting ? "Placing…" : "Place order"}
          </button>
        </>
      }
    >
      <form id="sales-entry-form" onSubmit={handleSubmit} className="space-y-5">
        {/* Shop + auto-filled SR */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium">Dealer <span className="text-destructive">*</span></span>
            <SearchableSelect
              options={outletOptions}
              value={shopCode}
              onChange={setShopCode}
              placeholder="Type to search dealers…"
              ariaLabel="Dealer"
            />
            {isSR && (
              <span className="text-[11px] text-muted-foreground">Only dealers assigned to your account are shown.</span>
            )}
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium">Sales Officer <span className="text-destructive">*</span></span>
            <select
              required
              value={sr}
              onChange={(e) => setSr(e.target.value)}
              disabled={isSR}
              className="h-9 rounded-md border border-input bg-white/80 px-3 text-sm outline-none focus:ring-2 focus:ring-ring disabled:cursor-not-allowed disabled:bg-muted/60"
            >
              <option value="">Select sales officer…</option>
              {officers.map((o) => (
                <option key={o.name} value={o.name}>{o.name}</option>
              ))}
            </select>
            {isSR && (
              <span className="text-[11px] text-muted-foreground">Orders are placed under your account.</span>
            )}
          </label>
        </div>

        {/* Product catalog + cart */}
        <div className="rounded-lg border border-border bg-white/40 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Products</div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                value={catalogQuery}
                onChange={(e) => setCatalogQuery(e.target.value)}
                placeholder="Search products…"
                className="h-8 w-40 rounded-md border border-input bg-white/80 pl-8 pr-2 text-xs outline-none focus:ring-2 focus:ring-ring sm:w-48"
              />
            </div>
          </div>

          {/* Tap-to-add catalog — compact: 4 per row on phones, more on larger screens */}
          <div className="grid max-h-64 grid-cols-4 gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-7">
            {catalog.length === 0 ? (
              <div className="col-span-full py-6 text-center text-xs text-muted-foreground">
                No products match “{catalogQuery}”.
              </div>
            ) : (
              catalog.map((p) => {
                const inCart = lines.find((l) => l.sku === p.sku);
                const avail = availablePcs(p);
                const out = avail <= 0;
                const stockText = formatPieces(p, avail);
                const unitSfx = unitSuffix(p);
                return (
                  <button
                    type="button"
                    key={p.sku}
                    onClick={() => addProduct(p.sku)}
                    disabled={out}
                    title={`${p.name} · ৳${unitPrice(p)}${unitSfx}${out ? " · No stock available" : ` · Available ${formatPieces(p, avail)}`}${reserved[p.sku] ? ` · ${formatPieces(p, reserved[p.sku])} reserved by pending orders` : ""}`}
                    className={`relative flex flex-col overflow-hidden rounded-md border bg-white/70 p-1 text-left transition active:scale-95 hover:border-primary hover:shadow-sm disabled:cursor-not-allowed disabled:opacity-50 ${
                      inCart ? "border-primary ring-1 ring-primary/30" : "border-border"
                    }`}
                  >
                    <ProductImage image={p.image} name={p.name} className="aspect-square w-full" rounded="rounded" />
                    <div className="mt-1 line-clamp-2 text-[9px] font-medium leading-tight">{p.name}</div>
                    <div className="mt-0.5 flex items-center justify-between gap-1">
                      <span className="text-[10px] font-semibold text-[oklch(0.34_0.15_265)]">৳{unitPrice(p)}{unitSfx}</span>
                      {out && <PackageX className="h-3 w-3 shrink-0 text-destructive" />}
                    </div>
                    {/* Available = on hand − reserved by pending orders, in Carton | PCS */}
                    <div className="mt-0.5 text-[8px] leading-tight text-muted-foreground">{out ? "No stock" : stockText}</div>
                    {inCart && (
                      <span className="absolute right-0.5 top-0.5 grid size-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[9px] font-bold leading-none text-primary-foreground">
                        {inCart.qty}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>

          {/* Cart */}
          <div className="mt-3 border-t border-border pt-2">
            <div className="mb-2 flex items-center justify-between">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Cart ({enrichedLines.length})
              </div>
              <button
                type="button"
                onClick={() => setLines((l) => [...l, { sku: "", qty: 1 }])}
                className="inline-flex items-center gap-1 rounded-md border border-input bg-white px-2 py-1 text-xs hover:bg-accent"
              >
                <Plus className="h-3 w-3" /> Blank row
              </button>
            </div>
            {lines.length === 0 ? (
              <div className="rounded-md border border-dashed border-border py-6 text-center text-xs text-muted-foreground">
                Tap products above to add them to the cart.
              </div>
            ) : (
              <div className="space-y-2">
                {lines.map((line, idx) => {
                  const p = products.find((x) => x.sku === line.sku);
                  const lineTotal = unitPrice(p) * (Number(line.qty) || 0);
                  return (
                    <div key={idx} className="flex items-center gap-1.5 sm:gap-2">
                      <ProductImage image={p?.image} name={p?.name || "Product"} className="size-8 shrink-0 sm:size-9" />
                      <select
                        value={line.sku}
                        onChange={(e) =>
                          setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, sku: e.target.value } : l)))
                        }
                        className="h-9 min-w-0 flex-1 rounded-md border border-input bg-white/80 px-1.5 text-xs outline-none focus:ring-2 focus:ring-ring sm:px-2 sm:text-sm"
                      >
                        <option value="">Select product…</option>
                        {products.map((pr) => (
                          <option key={pr.sku} value={pr.sku}>
                            {pr.name} (৳{unitPrice(pr)}{unitSuffix(pr)})
                          </option>
                        ))}
                      </select>
                      <div className="flex shrink-0 items-center gap-1">
                        <input
                          type="number"
                          min={1}
                          value={line.qty}
                          onChange={(e) =>
                            setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, qty: Number(e.target.value) } : l)))
                          }
                          className="h-9 w-12 rounded-md border border-input bg-white/80 px-1 text-center text-xs outline-none focus:ring-2 focus:ring-ring sm:w-16 sm:px-2 sm:text-sm"
                        />
                        {p && (
                          <span className="text-[9px] text-muted-foreground">{isCartonProduct(p) ? "Carton" : "PCS"}</span>
                        )}
                      </div>
                      <div className="w-16 shrink-0 text-right text-xs font-medium sm:w-20 sm:text-sm">
                        ৳ {Math.round(lineTotal).toLocaleString()}
                      </div>
                      <button
                        type="button"
                        onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                        className="shrink-0 rounded-md p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive sm:p-1.5"
                        aria-label="Remove"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Auto-added free items from a Buy X Get Y offer */}
            {freeLines.length > 0 && (
              <div className="mt-2 space-y-1 rounded-md border border-[var(--success)]/40 bg-[color-mix(in_oklab,var(--success)_10%,transparent)] p-2">
                {freeLines.map((l, i) => {
                  const p = products.find((x) => x.sku === l.sku);
                  const paidPcs = enrichedLines.filter((x) => x.sku === l.sku).reduce((s, x) => s + linePieces(p, x.qty, x.unit_type), 0);
                  const freePcs = linePieces(p, l.qty, l.unit_type);
                  return (
                    <div key={i} className="text-xs">
                      <div className="flex items-center gap-2">
                        <Gift className="h-3.5 w-3.5 shrink-0 text-[var(--success)]" />
                        <span className="min-w-0 flex-1 truncate font-medium">{l.name}</span>
                        <span className="shrink-0">×{l.qty} {l.unit_type === "Carton" ? "Carton(s)" : "PCS"}</span>
                        <span className="w-16 shrink-0 text-right font-medium text-[var(--success)]">FREE</span>
                      </div>
                      {paidPcs > 0 && (
                        <div className="ml-5 text-[10px] text-muted-foreground">
                          Paid {formatPieces(p, paidPcs)} + Free {formatPieces(p, freePcs)} = Total {formatPieces(p, paidPcs + freePcs)}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-border pt-2 text-sm">
            <span className="text-muted-foreground">{itemCount} unit(s)</span>
            <span className="text-base font-semibold text-[oklch(0.34_0.15_265)]">
              Net: ৳ {net.toLocaleString()}
            </span>
          </div>
        </div>

        {/* Offers — one offer per product; several offers only on different products */}
        <div className="rounded-lg border border-border bg-white/40 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Offers</span>
            {!autoOffers && (
              <button type="button" onClick={() => setAutoOffers(true)} className="text-[11px] text-primary hover:underline">Auto-apply</button>
            )}
          </div>
          {applicableOffers.length === 0 ? (
            <div className="text-[11px] text-muted-foreground">{shop ? `No active offer for ${shop.category}.` : "No active offers."}</div>
          ) : (
            <div className="space-y-1.5">
              {offerEvals.map(({ offer: o, outcome }) => {
                const on = activeIds.includes(o.id);
                return (
                  <label key={o.id} className={`flex cursor-pointer items-start gap-2 rounded-md border px-2 py-1.5 text-xs ${on ? "border-primary bg-primary/5" : "border-border"}`}>
                    <input type="checkbox" checked={on} onChange={() => toggleOffer(o.id)} className="mt-0.5" />
                    <span className="min-w-0 flex-1">
                      <span className="font-medium">{o.name}</span>
                      <span className={`block text-[11px] ${outcome.qualifies ? "text-[var(--success)]" : "text-muted-foreground"}`}>{outcome.reason || "—"}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          )}
          {conflicting.length > 0 && autoOffers && (
            <div className="mt-2 rounded-md border border-amber-300 bg-amber-50 px-2 py-1.5 text-[11px] text-amber-800">
              {conflicting.map((e) => e.offer.name).join(" / ")} apply to the same product(s) — tick the one to use (offers are never combined on one product).
            </div>
          )}
        </div>

        {shortages.length > 0 && (
          <div className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive">
            Not enough stock (after other pending orders' reservations): {shortages.join("; ")}
          </div>
        )}

        {/* Optional extra discount + VAT — neither tied to any offer, never mandatory */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium">Discount <span className="font-normal text-muted-foreground">— optional</span></span>
            <div className="flex gap-1.5">
              <select
                value={extraDiscountType}
                onChange={(e) => setExtraDiscountType(e.target.value as "fixed" | "percent")}
                className="h-9 rounded-md border border-input bg-white/80 px-2 text-sm outline-none focus:ring-2 focus:ring-ring"
                aria-label="Discount type"
              >
                <option value="fixed">৳ Fixed</option>
                <option value="percent">% Percent</option>
              </select>
              <input
                type="number"
                min={0}
                max={extraDiscountType === "percent" ? 100 : net}
                step={extraDiscountType === "percent" ? "0.01" : "1"}
                value={extraDiscount}
                onChange={(e) => setExtraDiscount(e.target.value)}
                placeholder="0"
                className="h-9 w-full rounded-md border border-input bg-white/80 px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
            <span className="text-[11px] text-muted-foreground">
              {extraDiscountType === "percent" && extraDiscountNum > 0
                ? `${extraValue}% of ৳ ${net.toLocaleString()} = ৳ ${extraDiscountNum.toLocaleString()}`
                : "Leave blank to charge the full price. Applied after any offer discount."}
            </span>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium">VAT (%) <span className="font-normal text-muted-foreground">— optional</span></span>
            <input
              type="number"
              min={0}
              max={100}
              step="0.01"
              value={vatPercent}
              onChange={(e) => setVatPercent(e.target.value)}
              placeholder="0"
              className="h-9 w-full rounded-md border border-input bg-white/80 px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
            />
            <span className="text-[11px] text-muted-foreground">
              Applied on the amount after discount. Leave blank for no VAT.
            </span>
          </label>
        </div>

        {/* Summary: Grand Total / Discount / VAT / Net Payable */}
        <div className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-white/40 p-3 text-sm sm:grid-cols-4">
          <div>
            <div className="text-[11px] text-muted-foreground">Grand Total</div>
            <div className="font-semibold">৳ {gross.toLocaleString()}</div>
          </div>
          <div>
            <div className="text-[11px] text-muted-foreground">Discount</div>
            <div className="font-semibold text-[oklch(0.45_0.18_260)]">৳ {finalDiscount.toLocaleString()}</div>
          </div>
          <div>
            <div className="text-[11px] text-muted-foreground">VAT ({vatPercentNum || 0}%)</div>
            <div className="font-semibold">৳ {vatAmount.toLocaleString()}</div>
          </div>
          <div>
            <div className="text-[11px] text-muted-foreground">Net Payable</div>
            <div className="font-semibold text-[var(--success)]">৳ {grandTotal.toLocaleString()}</div>
          </div>
          {freeGoodsValue > 0 && (
            <div className="col-span-full text-[11px] text-muted-foreground">
              Free goods worth ৳ {freeGoodsValue.toLocaleString()} are included at ৳ 0 — not charged.
            </div>
          )}
        </div>

        <p className="text-[11px] text-muted-foreground">
          This order is saved as <span className="font-medium">Pending</span> and its stock is reserved. It is deducted
          once a Super Admin / Admin / Manager approves it; payment is collected on delivery.
        </p>
      </form>
    </GlassModal>
  );
}
