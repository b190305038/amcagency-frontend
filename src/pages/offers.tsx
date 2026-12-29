import { Gift, Clock, CheckCircle2, Coins, Wallet } from "lucide-react";
import { usePageTitle } from "@/lib/use-page-title";
import { useMemo, useState } from "react";
import { AppShell, StatCard, Card } from "@/components/app-shell";
import { CrudTable, type FieldDef } from "@/components/crud-table";
import { inDateRange } from "@/components/date-range-filter";
import { PageFilterBox, FilterDimension } from "@/components/page-filter-box";
import { useAnalyticsDetail, AnalyticsDetailModal } from "@/components/analytics-detail";
import { useCollection, COLLECTIONS } from "@/lib/store";
import { distinct, nextNumericId, localISO } from "@/lib/utils";
import { isCartonProduct, piecePrice } from "@/lib/stock";

const OFFER_TYPES = ["Cashback", "Quantity Based", "Turnover Based", "Loyalty", "Free Product", "Product Based", "Gift"];
const SHOP_CATEGORIES = ["Small Shop", "Medium Shop", "Large Shop", "Premium Shop", "Distributor", "Super Distributor"];
const ELIGIBLE_OPTIONS = ["All categories", ...SHOP_CATEGORIES];

// The offer form changes with the selected Type:
//   Cashback     → an Amount field + a Min Value qualification gate
//   Free Product → a product selection + free quantity
//   Gift         → a named gift item (not necessarily in the product catalog) + qty/value
//   anything else → the generic amount + optional auto-discount config
const isCash = (d: Record<string, any>) => d.type === "Cashback";
const isFree = (d: Record<string, any>) => d.type === "Free Product";
const isGift = (d: Record<string, any>) => d.type === "Gift";
const isOther = (d: Record<string, any>) => !isCash(d) && !isFree(d) && !isGift(d);

const renderList = (v: unknown, allLabel: string) =>
  Array.isArray(v) ? (v.length ? v.join(", ") : allLabel) : String(v ?? "—");

export default function OffersPage() {
  usePageTitle("Offers & Cashback — A.M.C. Agency");
  const offers = useCollection(COLLECTIONS.offers.key, COLLECTIONS.offers.seed);
  const accruals = useCollection(COLLECTIONS.offerAccruals.key, COLLECTIONS.offerAccruals.seed);
  const shops = useCollection(COLLECTIONS.shops.key, COLLECTIONS.shops.seed).data;
  const products = useCollection(COLLECTIONS.products.key, COLLECTIONS.products.seed).data;
  const sales = useCollection(COLLECTIONS.sales.key, COLLECTIONS.sales.seed).data;
  const payouts = useCollection(COLLECTIONS.payouts.key, COLLECTIONS.payouts.seed);

  const today = localISO();

  // Full-page comprehensive filtering — scopes ALL page content:
  // - KPI cards (active offers, pending payout, paid out, total accrued)
  // - Offer Catalog (by start/end date overlap)
  // - Accruals table (by date field)
  // - Pending Pay-outs summary and log
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [filterStatus, setFilterStatus] = useState(""); // Filter accruals by status
  const [filterShop, setFilterShop] = useState(""); // Filter by shop name
  const hasFilter = Boolean(dateFrom || dateTo || filterStatus || filterShop);
  const hasDateFilter = Boolean(dateFrom || dateTo);

  const filteredOffers = useMemo(
    () =>
      offers.data.filter((o) => {
        if (!hasDateFilter) return true;
        // Offer periods overlap the selected range: the offer's own window
        // [start, end] intersects [dateFrom, dateTo].
        if (dateFrom && o.end && o.end < dateFrom) return false;
        if (dateTo && o.start && o.start > dateTo) return false;
        return true;
      }),
    [offers.data, dateFrom, dateTo, hasDateFilter],
  );
  const offersIndexMap = useMemo(
    () => filteredOffers.map((row) => offers.data.indexOf(row)),
    [filteredOffers, offers.data],
  );

  const filteredAccruals = useMemo(
    () =>
      accruals.data.filter((a) => {
        if (!inDateRange(a.date, dateFrom, dateTo)) return false;
        if (filterStatus && a.status !== filterStatus) return false;
        if (filterShop && a.shop !== filterShop) return false;
        return true;
      }),
    [accruals.data, dateFrom, dateTo, filterStatus, filterShop],
  );
  const accrualsIndexMap = useMemo(
    () => filteredAccruals.map((row) => accruals.data.indexOf(row)),
    [filteredAccruals, accruals.data],
  );

  const filteredPayouts = useMemo(
    () => payouts.data.filter((p) => inDateRange(p.date, dateFrom, dateTo)),
    [payouts.data, dateFrom, dateTo],
  );

  // Pending pay-out per shop, recomputed from the date-filtered accruals/payouts
  // so it reflects the same window as the rest of the page.
  const payoutSummary = useMemo(() => {
    const accruedByShop: Record<string, number> = {};
    for (const a of filteredAccruals) {
      if (a.status !== "Paid") accruedByShop[a.shop] = (accruedByShop[a.shop] || 0) + (Number(a.accrued) || 0);
    }
    const paidByShop: Record<string, number> = {};
    const lastDate: Record<string, string> = {};
    for (const p of filteredPayouts) {
      paidByShop[p.shop] = (paidByShop[p.shop] || 0) + (Number(p.amount) || 0);
      const d = String(p.date || "");
      if (!lastDate[p.shop] || d > lastDate[p.shop]) lastDate[p.shop] = d;
    }
    for (const a of filteredAccruals) {
      const d = String(a.payout_last_date || "");
      if (d && (!lastDate[a.shop] || d > lastDate[a.shop])) lastDate[a.shop] = d;
    }
    const shopNames = new Set<string>([...Object.keys(accruedByShop), ...Object.keys(paidByShop)]);
    return Array.from(shopNames)
      .map((shop) => {
        const accrued = accruedByShop[shop] || 0;
        const paid = paidByShop[shop] || 0;
        return { shop, accrued, paid, pending: Math.max(accrued - paid, 0), lastPayout: lastDate[shop] || "" };
      })
      .filter((r) => r.pending > 0 || r.paid > 0)
      .sort((a, b) => b.pending - a.pending);
  }, [filteredAccruals, filteredPayouts]);

  const totalPending = payoutSummary.reduce((s, r) => s + r.pending, 0);

  const payoutFields: FieldDef[] = useMemo(
    () => [
      { key: "id", label: "Payout ID", auto: true },
      { key: "shop", label: "Dealer", type: "select", options: distinct(shops, "name"), required: true },
      { key: "date", label: "Date", type: "date", required: true },
      {
        key: "amount",
        label: "Amount (৳)",
        type: "number",
        step: "0.01",
        required: true,
        render: (v) => `৳ ${Number(v || 0).toLocaleString()}`,
      },
      { key: "method", label: "Method", type: "select", options: ["Cash", "Bank", "bKash", "Adjustment"], required: true },
      { key: "offer", label: "Offer", type: "select", options: distinct(offers.data, "name") },
      { key: "note", label: "Note", type: "textarea" },
    ],
    [shops, offers.data],
  );

  // Achievement is tracked automatically: total net sales booked for each shop.
  const achievementByShop = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of sales) map[s.shop] = (map[s.shop] || 0) + (Number(s.amount) || 0);
    return map;
  }, [sales]);

  const offerFields: FieldDef[] = useMemo(
    () => [
      { key: "id", label: "Offer ID", auto: true },
      { key: "name", label: "Offer Name", required: true },
      { key: "type", label: "Type", type: "select", options: OFFER_TYPES, required: true },
      {
        key: "qualification",
        label: "Qualification",
        auto: true, // derived — clarifies whether an offer qualifies on carton/piece quantity or on purchase amount
        render: (_v, row) => {
          const qty = Number(row.minQty) || 0;
          const val = Number(row.minValue) || 0;
          if (qty > 0) return `${row.qtyUnit === "Pieces" ? "Piece" : "Carton"}-based (≥ ${qty.toLocaleString()} ${row.qtyUnit === "Pieces" ? "pcs" : "ctn"})`;
          if (val > 0) return `Amount-based (≥ ৳ ${val.toLocaleString()})`;
          return "—";
        },
      },
      { key: "start", label: "Start", type: "date", required: true },
      { key: "end", label: "End", type: "date", required: true },
      {
        key: "eligible",
        label: "Eligible Categories",
        type: "multiselect",
        options: ELIGIBLE_OPTIONS,
        required: true,
        hint: "Pick categories, or choose “All categories”.",
        render: (v) => renderList(v, "All categories"),
      },
      {
        key: "products",
        label: "Applicable Products",
        type: "multiselect",
        options: distinct(products, "name"),
        hint: "Leave all unchecked (or use Select all) to apply to all products.",
        showInForm: (d) => !isCash(d), // Cashback is amount-only
        render: (v) => (Array.isArray(v) && v.length ? `${v.length} product(s)` : "All products"),
      },
      // --- Quantity qualification (hidden for Cashback, which is amount-only) ---
      {
        key: "minQty",
        label: "Minimum Quantity",
        type: "number",
        hint: "Minimum units to qualify (0 = ignore).",
        showInForm: (d) => !isCash(d),
      },
      {
        key: "qtyUnit",
        label: "Quantity Unit",
        type: "select",
        options: ["Cartons", "Pieces"], // Cartons is the default (1st) option
        hint: "Offers are added in cartons by default.",
        hidden: true,
        showInForm: (d) => !isCash(d),
        render: (v) => (v ? String(v) : "—"),
      },
      {
        key: "minValue",
        label: "Min Value (৳)",
        type: "number",
        hint: "Minimum purchase value an order must reach before this offer applies (0 = no minimum, always applies). This is the gate — below it, the offer is simply not applicable to that order.",
        // Every type except Free Product / Gift can gate on a minimum value —
        // including Cashback, which used to be amount-only with no threshold
        // at all (so cashback paid out on even a ৳1 order). Free/Gift qualify
        // on Minimum Quantity instead (above), not a taka value.
        showInForm: (d) => !isFree(d) && !isGift(d),
      },
      // --- Amount: shown for Cashback (only field) and other non-free, non-gift types ---
      {
        key: "rewardAmount",
        label: "Amount (৳)",
        type: "number",
        step: "0.01",
        required: true,
        hint: "Reward paid out EACH TIME a single order qualifies for this offer (e.g. ৳50 cashback per qualifying order) — not a running total.",
        showInForm: (d) => !isFree(d) && !isGift(d),
        render: (v) => `৳ ${Number(v || 0).toLocaleString()}`,
      },
      // --- Gift: a named item (not necessarily in the product catalog) ---
      {
        key: "giftItem",
        label: "Gift Item",
        type: "text",
        placeholder: "e.g. Cap, Umbrella, T-Shirt",
        hint: "What's physically handed to the dealer — doesn't need to be a catalog product.",
        showInForm: (d) => isGift(d),
        render: (v) => v || "—",
      },
      {
        key: "giftQty",
        label: "Gift Quantity",
        type: "number",
        hint: "Units of the gift given per qualifying order.",
        showInForm: (d) => isGift(d),
      },
      {
        key: "giftValue",
        label: "Approx Value (৳ each)",
        type: "number",
        step: "0.01",
        hint: "Estimated per-unit value, used only to size the accrued liability.",
        showInForm: (d) => isGift(d),
        render: (v) => (v ? `৳ ${Number(v).toLocaleString()}` : "—"),
      },
      // --- Free Product: product selection + free quantity ---
      {
        key: "freeSku",
        label: "Free Product",
        type: "select",
        // Show "SKU — Product Name" but store just the SKU.
        options: () => products.map((p) => ({ value: p.sku, label: `${p.sku} — ${p.name}` })),
        hint: "The product given free.",
        hidden: true,
        showInForm: (d) => isFree(d),
        render: (v) => {
          const p = products.find((x) => x.sku === v);
          return v ? (p ? `${v} — ${p.name}` : String(v)) : "—";
        },
      },
      {
        key: "getQty",
        label: "Free Quantity",
        type: "number",
        hint: "How many are given free once the minimum quantity is met — counted in the Free Quantity Unit below.",
        hidden: true,
        showInForm: (d) => isFree(d),
      },
      {
        key: "freeUnit",
        label: "Free Quantity Unit",
        type: "select",
        options: ["Cartons", "Pieces"],
        hint: "Give the free quantity in cartons or loose pieces. Stock is reduced by exactly this amount.",
        hidden: true,
        // Only meaningful for a carton-tracked free product — a PCS product
        // can only ever be given in pieces.
        showInForm: (d) => isFree(d) && isCartonProduct(products.find((p) => p.sku === d.freeSku)),
      },
      {
        key: "cartonPrice",
        label: "Carton Price (৳)",
        type: "number",
        step: "0.01",
        hidden: true,
        hint: "Auto-filled from the selected free product's carton price.",
        showInForm: (d) => isFree(d),
        render: (v) => (v ? `৳ ${Number(v).toLocaleString()}` : "—"),
      },
      { key: "reward", label: "Reward", auto: true, render: (v) => String(v || "—") },
      // --- Optional auto-discount config for the generic (non-cashback/non-free) types ---
      {
        key: "discountType",
        label: "Auto Discount",
        type: "select",
        options: ["None", "Percentage", "Flat"],
        hint: "How the system auto-calculates this offer on a qualifying order.",
        showInForm: (d) => isOther(d),
        render: (v) => (v && v !== "None" ? String(v) : "Manual"),
      },
      {
        key: "discountValue",
        label: "Discount Value (% or ৳)",
        type: "number",
        step: "0.01",
        hint: "Percentage → % off. Flat → ৳ off the qualifying gross.",
        hidden: true,
        // Required (only enforced while shown, i.e. exactly when
        // discountType is Percentage/Flat) — left blank/0 this field
        // silently computes a 0 discount, so the offer looks like it never
        // qualifies even once the quantity/value threshold is met.
        required: true,
        showInForm: (d) => isOther(d) && (d.discountType === "Percentage" || d.discountType === "Flat"),
      },
      // buyQty is auto-set (= Minimum Quantity) for Free Product; never shown.
      { key: "buyQty", label: "Buy Qty (X)", type: "number", hidden: true, showInForm: () => false },
      {
        key: "accrued",
        label: "Accrued (৳)",
        type: "number",
        hint: "Running total owed so far across all dealers under this offer — builds up over time as orders qualify; this is a liability balance, not a per-order amount. The per-dealer breakdown lives in Dealer-level Accruals below.",
      },
      { key: "status", label: "Status", type: "select", options: ["Active", "Closed", "Paused"], required: true },
    ],
    [products],
  );

  const accrualFields: FieldDef[] = useMemo(
    () => [
      { key: "shop", label: "Dealer", type: "select", options: distinct(shops, "name"), required: true },
      { key: "offer", label: "Offer", type: "select", options: distinct(offers.data, "name"), required: true },
      {
        key: "date",
        label: "Date",
        type: "date",
        required: true,
        hint: "The date this accrual balance is as of — lets the page's date filter scope this table.",
      },
      { key: "target", label: "Target (৳)", type: "number", hint: "Sales target for this dealer under the offer." },
      {
        key: "achievement",
        label: "Achievement",
        auto: true, // auto-tracked from booked sales — not entered on the form
        render: (_v, row) => {
          const achieved = achievementByShop[row.shop] || 0;
          const target = Number(row.target) || 0;
          const pct = target > 0 ? Math.round((achieved / target) * 100) : 0;
          return `৳ ${achieved.toLocaleString()}${target > 0 ? ` · ${pct}%` : ""}`;
        },
      },
      {
        key: "purchases",
        label: "Gross Value (৳)",
        type: "number",
        required: true,
        hint: "Gross value of purchases counted toward this offer, before any discount.",
      },
      {
        key: "accrued",
        label: "Accrued (৳)",
        type: "number",
        required: true,
        hint: "How much this dealer has earned under this offer so far — its running balance, which Payout Status tracks from Accruing through to Paid.",
      },
      {
        key: "payout_last_date",
        label: "Payout Last Date",
        render: (v) => v || "—",
      },
      { key: "status", label: "Payout Status", type: "select", options: ["Accruing", "Pending Payout", "Paid"], required: true },
    ],
    [shops, offers.data, achievementByShop],
  );

  const liability = filteredAccruals.filter((a) => a.status !== "Paid").reduce((s, a) => s + (a.accrued || 0), 0);
  const paid = filteredAccruals.filter((a) => a.status === "Paid").reduce((s, a) => s + (a.accrued || 0), 0);
  const totalAccrued = filteredAccruals.reduce((s, a) => s + a.accrued, 0);
  const activeOffers = filteredOffers.filter((o) => o.status === "Active");

  const analytics = useAnalyticsDetail();
  const qualificationOf = (o: any) => {
    const qty = Number(o.minQty) || 0;
    const val = Number(o.minValue) || 0;
    if (qty > 0) return `${o.qtyUnit === "Pieces" ? "Piece" : "Carton"}-based (≥ ${qty.toLocaleString()} ${o.qtyUnit === "Pieces" ? "pcs" : "ctn"})`;
    if (val > 0) return `Amount-based (≥ ৳ ${val.toLocaleString()})`;
    return "—";
  };
  const offerColumns = [
    { key: "id", label: "Offer ID" },
    { key: "name", label: "Offer Name" },
    { key: "type", label: "Type" },
    { key: "qualification", label: "Qualification", render: (r: any) => qualificationOf(r) },
    { key: "start", label: "Start" },
    { key: "end", label: "End" },
    { key: "reward", label: "Reward" },
    { key: "status", label: "Status" },
  ];
  const accrualColumns = [
    { key: "shop", label: "Dealer" },
    { key: "offer", label: "Offer" },
    { key: "purchases", label: "Gross Value (৳)", align: "right" as const, render: (r: any) => `৳ ${Number(r.purchases || 0).toLocaleString()}` },
    { key: "accrued", label: "Accrued (৳)", align: "right" as const, render: (r: any) => `৳ ${Number(r.accrued || 0).toLocaleString()}` },
    { key: "status", label: "Payout Status" },
  ];

  return (
    <AppShell title="Offers & Cashback" subtitle="Manage promotional accruals and reimbursements">
      <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard
          icon={<Gift className="size-5" />}
          label="Active Offers"
          value={activeOffers.length}
          hint="Tap for details"
          onClick={() =>
            analytics.open({
              title: "Active Offers",
              description: `${activeOffers.length} offer(s) currently active`,
              columns: offerColumns,
              rows: activeOffers,
              filename: "offers-active",
              emptyHint: "No active offers right now.",
            })
          }
        />
        <StatCard
          icon={<Clock className="size-5" />}
          label="Pending Payout"
          value={`৳ ${liability.toLocaleString()}`}
          tone="warning"
          hint="Tap for details"
          onClick={() =>
            analytics.open({
              title: "Pending Payout",
              description: `৳ ${liability.toLocaleString()} accrued but not yet paid`,
              columns: accrualColumns,
              rows: filteredAccruals.filter((a) => a.status !== "Paid"),
              filename: "offers-pending-payout",
              emptyHint: "Nothing pending payout.",
            })
          }
        />
        <StatCard
          icon={<CheckCircle2 className="size-5" />}
          label="Paid Out"
          value={`৳ ${paid.toLocaleString()}`}
          tone="success"
          hint="Tap for details"
          onClick={() =>
            analytics.open({
              title: "Paid Out",
              description: `৳ ${paid.toLocaleString()} already paid out`,
              columns: accrualColumns,
              rows: filteredAccruals.filter((a) => a.status === "Paid"),
              filename: "offers-paid-out",
              emptyHint: "Nothing paid out yet.",
            })
          }
        />
        <StatCard
          icon={<Coins className="size-5" />}
          label="Total Accrued"
          value={`৳ ${totalAccrued.toLocaleString()}`}
          hint="Tap for details"
          onClick={() =>
            analytics.open({
              title: "Total Accrued",
              description: `৳ ${totalAccrued.toLocaleString()} accrued across ${filteredAccruals.length} record(s)`,
              columns: accrualColumns,
              rows: filteredAccruals,
              filename: "offers-total-accrued",
            })
          }
        />
      </div>

      {/* Full-page comprehensive filter box — scopes KPI cards and all tables */}
      <PageFilterBox
        title="Filter Page Data"
        hasFilter={hasFilter}
        onClear={() => {
          setDateFrom("");
          setDateTo("");
          setFilterStatus("");
          setFilterShop("");
        }}
        resultSummary={`${filteredOffers.length} offer(s) · ${filteredAccruals.length} accrual(s) · ${filteredPayouts.length} payout(s) · ${totalPending ? `৳ ${totalPending.toLocaleString()} pending` : "nothing pending"}`}
      >
        <FilterDimension
          label="Date From"
          value={dateFrom}
          onChange={setDateFrom}
          type="date"
        />
        <FilterDimension
          label="Date To"
          value={dateTo}
          onChange={setDateTo}
          type="date"
        />
        <FilterDimension
          label="Status"
          value={filterStatus}
          onChange={setFilterStatus}
          options={["Accruing", "Pending Payout", "Paid"]}
          placeholder="All statuses"
        />
        <FilterDimension
          label="Dealer"
          value={filterShop}
          onChange={setFilterShop}
          options={distinct(shops, "name")}
          placeholder="All dealers"
        />
      </PageFilterBox>

      <div className="space-y-6">
        <div>
          <h2 className="mb-2 text-sm font-semibold">Offer Catalog</h2>
          <CrudTable
            module="offers"
            rows={filteredOffers}
            fields={offerFields}
            onCreate={offers.add}
            onUpdate={(localIdx, row) => offers.update(offersIndexMap[localIdx], row)}
            onDelete={(localIdx) => offers.remove(offersIndexMap[localIdx])}
            generateAuto={(rows) => ({ id: nextNumericId(rows, "id", "OFR-", 3) })}
            newRowDefaults={{ type: "Cashback", qtyUnit: "Cartons", discountType: "Flat" }}
            deriveDraft={(draft, key) => {
              const patch: Record<string, any> = {};
              const cartonPriceOf = (sku: string) => {
                const p = products.find((x) => x.sku === sku);
                return p ? Number(p.cartonPrice || p.price || 0) : 0;
              };
              const setReward = (amt: number) => {
                patch.rewardAmount = amt;
                patch.reward = amt ? `৳ ${amt.toLocaleString()}` : "";
              };

              // Switching Offer Type wires up the underlying auto-discount so a
              // qualifying sale still calculates (finance.ts reads discountType).
              if (key === "type") {
                if (isCash(draft)) {
                  patch.discountType = "Flat";
                  patch.discountValue = Number(draft.rewardAmount) || 0;
                } else if (isFree(draft)) {
                  patch.discountType = "BuyXGetY";
                  patch.buyQty = Number(draft.minQty) || 0;
                } else if (isGift(draft)) {
                  // Gift isn't a product the invoice can add a free line for (it's
                  // often not in the catalog at all) — it's fulfilled out-of-band
                  // and tracked as an accrual, so it doesn't touch invoice pricing.
                  patch.discountType = "None";
                } else {
                  patch.discountType = draft.discountType && draft.discountType !== "BuyXGetY" ? draft.discountType : "None";
                }
                if (!draft.qtyUnit) patch.qtyUnit = "Cartons"; // default to the 1st unit
              }

              // Selecting a free product auto-fills its carton price.
              if (key === "freeSku") {
                patch.cartonPrice = cartonPriceOf(draft.freeSku);
              }

              // Free Product reward value = free quantity × carton price (auto).
              if (isFree(draft) && (key === "getQty" || key === "freeSku" || key === "type" || key === "freeUnit")) {
                const fp = products.find((p) => p.sku === draft.freeSku);
                const inPieces = !isCartonProduct(fp) || draft.freeUnit === "Pieces";
                const cp = key === "freeSku" ? cartonPriceOf(draft.freeSku) : Number(draft.cartonPrice) || 0;
                const unitPrice = inPieces ? piecePrice(fp) : Number(cp || 0);
                setReward(Math.round((Number(draft.getQty) || 0) * unitPrice));
              }

              // Minimum Quantity doubles as the BuyX threshold for Free Product / Gift.
              if (key === "minQty" && (isFree(draft) || isGift(draft))) {
                patch.buyQty = Number(draft.minQty) || 0;
              }

              // Gift reward label + accrual estimate = quantity × approx value (auto).
              if (isGift(draft) && (key === "giftItem" || key === "giftQty" || key === "giftValue" || key === "type")) {
                const qty = Number(draft.giftQty) || 0;
                const val = Number(draft.giftValue) || 0;
                const item = draft.giftItem || "";
                patch.reward = item ? (qty > 1 ? `${qty} × ${item}` : item) : "";
                patch.rewardAmount = qty * val;
              }

              // Cashback / other types: keep reward label + flat discount in sync.
              if (key === "rewardAmount") {
                const amt = Number(draft.rewardAmount) || 0;
                patch.reward = amt ? `৳ ${amt.toLocaleString()}` : "";
                if (isCash(draft)) {
                  patch.discountType = "Flat";
                  patch.discountValue = amt;
                }
              }

              return patch;
            }}
            searchKeys={["id", "name", "type", "status"]}
          />
        </div>
        <div>
          <h2 className="mb-2 text-sm font-semibold">Dealer-level Accruals (cashback ledger)</h2>
          <CrudTable
            module="offers"
            rows={filteredAccruals}
            fields={accrualFields}
            onCreate={accruals.add}
            onUpdate={(localIdx, row) => accruals.update(accrualsIndexMap[localIdx], row)}
            onDelete={(localIdx) => accruals.remove(accrualsIndexMap[localIdx])}
            newRowDefaults={{ date: today }}
            searchKeys={["shop", "offer", "status"]}
          />
        </div>

        {/* Pending Pay-outs — which shops are owed how much, and their last pay-out date */}
        <div>
          <h2 className="mb-2 text-sm font-semibold">Pending Pay-outs</h2>
          <Card
            title={`${payoutSummary.filter((r) => r.pending > 0).length} dealer(s) pending · ৳ ${totalPending.toLocaleString()}`}
          >
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr className="border-b border-border">
                    <th className="py-2 pr-3">Dealer</th>
                    <th className="py-2 pr-3 text-right">Accrued</th>
                    <th className="py-2 pr-3 text-right">Paid Out</th>
                    <th className="py-2 pr-3 text-right">Pending</th>
                    <th className="py-2">Last Payment Date</th>
                  </tr>
                </thead>
                <tbody>
                  {payoutSummary.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-sm text-muted-foreground">
                        No pending pay-outs. Accruals marked “Pending Payout” show up here.
                      </td>
                    </tr>
                  ) : (
                    payoutSummary.map((r) => (
                      <tr key={r.shop} className="border-b border-border/60">
                        <td className="py-2.5 pr-3 font-medium text-foreground">{r.shop}</td>
                        <td className="py-2.5 pr-3 text-right text-muted-foreground">৳ {r.accrued.toLocaleString()}</td>
                        <td className="py-2.5 pr-3 text-right text-[var(--success)]">৳ {r.paid.toLocaleString()}</td>
                        <td className={`py-2.5 pr-3 text-right font-semibold ${r.pending > 0 ? "text-warning" : "text-muted-foreground"}`}>
                          ৳ {r.pending.toLocaleString()}
                        </td>
                        <td className="py-2.5 text-muted-foreground">{r.lastPayout || "—"}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="mt-4">
            <div className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Wallet className="size-3.5" /> Pay-out records — use “New” to add a pay-out
              {hasDateFilter && (
                <span className="font-normal">· {filteredPayouts.length} of {payouts.data.length} shown for the selected period</span>
              )}
            </div>
            <CrudTable
              module="payments"
              rows={filteredPayouts}
              fields={payoutFields}
              onCreate={payouts.add}
              onUpdate={(localIdx, row) => payouts.update(payouts.data.indexOf(filteredPayouts[localIdx]), row)}
              onDelete={(localIdx) => payouts.remove(payouts.data.indexOf(filteredPayouts[localIdx]))}
              generateAuto={() => ({ id: nextNumericId(payouts.data, "id", "PO-", 5, 80000) })}
              newRowDefaults={{ date: today, method: "Cash" }}
              searchKeys={["id", "shop", "method", "offer"]}
              emptyHint="No pay-outs recorded yet. Click New to add one."
            />
          </div>
        </div>
      </div>
      <AnalyticsDetailModal detail={analytics.detail} onClose={analytics.close} />
    </AppShell>
  );
}
