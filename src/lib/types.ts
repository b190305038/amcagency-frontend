// Shared data models for the localStorage-backed collections.
// These mirror the seed shapes in `mock.ts` and the rows created through the UI.

export type Product = {
  sku: string;
  name: string;
  segment?: string;
  category: string;
  brand: string;
  unit?: string;
  unit_type?: "PCS" | "Carton";
  price: number;
  stock: number;
  cartonPrice?: number;
  piecePrice?: number;
  cartons?: number;
  pieces?: number;
  pcs_per_carton?: number;
  extra_pcs?: number;
  total_pcs?: number;
  /** Optional — a product doesn't have to carry an expiry date. */
  expiry?: string;
  image?: string;
  /** Set automatically by the server when the product is created; drives newest-first sorting. */
  createdAt?: string;
};

/** A dealer account — the single outlet/customer record in the app (Outlet
 * and Dealer used to be two linked tables; they were merged into one).
 * Anchors Region -> Area -> Territory -> ASE -> Dealer for the MTD/YTD report. */
export type Dealer = {
  code: string;
  name: string;
  category?: string;
  region?: string;
  area: string;
  area_code?: string;
  territory: string;
  territory_code?: string;
  zone?: string; // Division (top of geography hierarchy)
  district?: string; // Subzone / District
  thana?: string; // Sub-subzone / Thana (optional)
  owner?: string;
  /** Salesman id of the ASE covering this dealer — also the "ASE Code". */
  ase?: string | null;
  ase_name?: string;
  contact_number?: string;
  address?: string;
  credit?: number;
  due?: number; // legacy cached value; outstanding due is derived via shopOutstanding()
  sales30d?: number;
  srEmail?: string;
  /** Set automatically by the server when the dealer is onboarded; drives the full-page date filter. */
  createdAt?: string;
};

/** Outlet was merged into Dealer — kept as an alias so older imports keep working. */
export type Shop = Dealer;

export type Payment = {
  id: string;
  invoiceId: string;
  shop: string;
  date: string;
  amount: number;
  method: string; // Cash | bKash | Mobile | Cashback | Discount
  txn?: string;
  note?: string;
};

export type Payout = {
  id: string;
  shop: string;
  date: string;
  amount: number;
  method: string; // Cash | bKash | Adjustment
  offer?: string;
  note?: string;
  payout_last_date?: string;
};

export type CashbackTxn = {
  id: string;
  shop: string;
  date: string;
  type: "Earned" | "Redeemed";
  amount: number;
  offer?: string;
  invoiceId?: string;
  note?: string;
  payout_last_date?: string;
  payout_deadline?: string;
  payout_status?: "Pending" | "Paid" | "Overdue";
};

export type ShopReview = {
  id?: number;
  shop: string; // shop name
  date: string;
  sentiment: "Positive" | "Negative";
  note?: string;
  author?: string;
};

export type InvoiceLine = { sku: string; name: string; qty: number; price: number; unit_type?: string };

export type OrderStage = "Pending" | "Confirmed" | "Packed" | "Delivered" | "Cancelled";

export type SignatureInfo = { id?: number; name: string; designation: string; image: string };

export type DigitalSignature = {
  id?: number;
  name: string;
  designation: string;
  image: string;
  is_default: boolean;
  active: boolean;
  createdAt?: string;
};

export type SalesOrder = {
  id: string;
  date: string;
  shop: string;
  sr: string;
  srEmail?: string;
  items: number;
  amount: number; // net value charged
  paid?: number;
  due?: number;
  payment: string;
  status: string; // payment status: Paid | Partial | Due
  bkashTxn?: string;
  offer?: string;
  lines?: InvoiceLine[];
  // Order lifecycle — changed only via POST /sales/<id>/transition/.
  stage?: OrderStage;
  deliveredDate?: string;
  deliveredBy?: string;
  confirmedDate?: string;
  confirmedBy?: string;
  packedDate?: string;
  packedBy?: string;
  cancelledDate?: string;
  stockDeducted?: boolean;
  extraDiscountType?: "" | "percent" | "fixed";
  extraDiscountValue?: number;
  signature?: number | null;
  signatureInfo?: SignatureInfo | null;
  /** Capability token minted by the server, encoded in the invoice QR link.
   *  Read-only — the API rejects any attempt to set it. */
  publicToken?: string;
  // Offer split snapshot for the invoice.
  gross?: number;
  discount?: number;
  vatPercent?: number;
  vat?: number;
};

export type Offer = {
  id: string;
  name: string;
  type: string;
  start: string;
  end: string;
  eligible: string | string[]; // eligible shop categories (or "All categories")
  products?: string[]; // specific product names; empty/undefined = all products
  minQty: number; // quantity threshold, in units of qtyUnit
  qtyUnit?: "" | "Cartons" | "Pieces"; // unit for the quantity threshold
  minValue?: number; // value threshold (৳), independent of quantity
  reward?: string; // human-readable label, auto-derived from rewardAmount
  rewardAmount?: number; // reward value in taka (the money the offer pays out)
  cartonPrice?: number; // carton price auto-filled from the selected free product
  accrued: number;
  status: string;
  // Structured discount so a qualifying sale can be auto-calculated.
  discountType?: "None" | "Percentage" | "Flat" | "BuyXGetY";
  discountValue?: number; // percent (Percentage) or amount (Flat)
  buyQty?: number; // BuyXGetY: qualifying units per reward
  getQty?: number; // BuyXGetY: free units granted
  freeSku?: string; // BuyXGetY: SKU given free (blank = same product)
  freeUnit?: "" | "Cartons" | "Pieces"; // unit of getQty; blank = the free product's own unit
};

export type OfferAccrual = {
  shop: string;
  offer: string;
  /** ISO date this accrual balance is "as of" — lets the page's date filter scope this table. */
  date?: string;
  purchases: number;
  target?: number; // sales target for this shop under the offer
  accrued: number;
  status: string;
  payout_last_date?: string;
};

export type Salesman = {
  id: string;
  name: string;
  area: string;
  territory: string;
  target: number;
  achieved: number;
  shops: number;
  commission: number;
};

export type AttendanceRow = {
  date?: string;
  id: string;
  name: string;
  email?: string;
  in: string;
  out: string;
  /** Present | Late Present | Early Out | Absent | On Field | Leave.
   *  The first three are derived from the punch times by the server. */
  status: string;
  inLoc?: string;
  outLoc?: string;
  /** Minutes past shift start at check-in; 0 when on time. Server-derived. */
  lateMinutes?: number;
  /** Minutes short of shift end at check-out; 0 for a full shift. Server-derived. */
  earlyMinutes?: number;
};

export type AppUser = {
  name: string;
  email: string;
  role: string;
  branch: string;
  status: string;
};

export type LedgerEntry = {
  date: string;
  account: string;
  debit: number;
  credit: number;
  type: string;
  ref?: string;
};

// ---------------------------------------------------------------------------
// Settings / master data — maintained on the Settings page, consumed as
// dropdown options by the Product and Shop forms.
// ---------------------------------------------------------------------------

/** Brand, Unit, Product Category and Shop Category all share this shape. */
export type MasterListEntry = {
  id?: number;
  name: string;
  active: boolean;
};

export type Target = {
  id?: number;
  name: string;
  description: string;
  target_value: number;
  honorarium_type: "Amount" | "Gift";
  honorarium_value: string;
  start_date: string;
  end_date: string;
  status: "Active" | "Inactive";
};

export type Area = MasterListEntry & {
  zone?: string;
};

export type Territory = {
  id?: number;
  name: string;
  area: string; // the area's name, not its id
  active: boolean;
};

export type CompanySettings = {
  id?: number;
  name: string;
  tagline: string;
  logo: string; // data URL or image URL
  loginImage1: string; // login page showcase image (left)
  loginImage2: string; // login page showcase image (right)
  address: string;
  phone: string;
  email: string;
  website: string;
  currency: string;
  vatBin: string;
  invoiceFooter: string;
  /** Attendance shift window, "HH:MM" 24-hour. Defaults to 10:05 and 19:00. */
  shiftStart?: string;
  shiftEnd?: string;
};

export type DamageRecord = {
  id: string;
  date: string;
  sku: string;
  /** Snapshot of the product name at the time of write-off, survives edits/deletes to the product. */
  productName?: string;
  /** As typed, in `unit_type` — 3 cartons and 3 pieces are both `quantity: 3`. */
  quantity: number;
  unit_type?: "PCS" | "Carton";
  /** Pieces per carton at the time of write-off, so the record still reads
   *  correctly after the product is re-packed. */
  pcs_per_carton?: number;
  /** Total pieces this write-off removed from good stock. Snapshotted at entry
   *  time — this is what an edit or delete adds back. */
  damaged_pcs?: number;
  reason: "Damaged" | "Expired" | "Broken in Transit" | "Quality Issue" | "Other";
  /** damaged_pcs × unit price at the time of write-off. */
  loss_value: number;
  note?: string;
  reportedBy?: string;
  createdAt?: string;
};

export type StockEntry = {
  id: string;
  date: string;
  sku: string;
  /** Snapshot of the product name at entry time, survives edits/deletes to the product. */
  productName?: string;
  /** As typed, in `unit_type` — 3 cartons and 3 pieces are both `quantity: 3`. */
  quantity: number;
  unit_type?: "PCS" | "Carton";
  /** Pieces per carton at entry time, so the record still reads correctly
   *  after the product is re-packed. */
  pcs_per_carton?: number;
  /** Total pieces this entry added to good stock. Snapshotted at entry time —
   *  this is what an edit or delete reverses. */
  added_pcs?: number;
  source: "Purchase" | "Return" | "Transfer In" | "Correction" | "Other";
  note?: string;
  addedBy?: string;
  createdAt?: string;
};
