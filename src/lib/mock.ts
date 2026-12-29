import type {
  Product,
  Shop,
  SalesOrder,
  Salesman,
  Offer,
  OfferAccrual,
  AttendanceRow,
  AppUser,
  LedgerEntry,
  Payment,
  CashbackTxn,
  Target,
} from "./types";

export const company = {
  name: "A.M.C. Agency",
  tagline: "Sales Monitoring System",
  branches: 4,
  employees: 86,
};

export const kpis = [
  { label: "Today's Sales", value: "৳ 4,82,500", delta: "+12.4%", trend: "up" as const },
  { label: "Monthly Sales", value: "৳ 1.24 Cr", delta: "+8.1%", trend: "up" as const },
  { label: "Active ASE/SE", value: "42", delta: "+3", trend: "up" as const },
  { label: "Pending Dues", value: "৳ 18.6 L", delta: "-4.2%", trend: "down" as const },
  { label: "Offer Liability", value: "৳ 6.9 L", delta: "+18%", trend: "up" as const },
  { label: "Stock Value", value: "৳ 92.4 L", delta: "-1.1%", trend: "down" as const },
];

export const salesTrend = [
  { month: "Jan", sales: 820, target: 900 },
  { month: "Feb", sales: 932, target: 900 },
  { month: "Mar", sales: 1041, target: 1000 },
  { month: "Apr", sales: 1180, target: 1100 },
  { month: "May", sales: 1290, target: 1200 },
  { month: "Jun", sales: 1410, target: 1300 },
  { month: "Jul", sales: 1380, target: 1350 },
  { month: "Aug", sales: 1520, target: 1400 },
  { month: "Sep", sales: 1610, target: 1500 },
  { month: "Oct", sales: 1745, target: 1600 },
  { month: "Nov", sales: 1820, target: 1700 },
  { month: "Dec", sales: 2040, target: 1800 },
];

export const areaSales = [
  { name: "Dhaka North", value: 4200 },
  { name: "Dhaka South", value: 3650 },
  { name: "Chattogram", value: 2980 },
  { name: "Sylhet", value: 1640 },
  { name: "Rajshahi", value: 1380 },
];

export const products: Product[] = [
  { sku: "AMC-FRZ-001", name: "Frozen Delight 500g", category: "Frozen", brand: "AMC Foods", unit: "Box", unit_type: "PCS", price: 320, stock: 1240, expiry: "2026-04-12" },
  { sku: "AMC-BEV-014", name: "Citrus Burst 1L", category: "Beverage", brand: "Refresho", unit: "Carton", unit_type: "Carton", price: 180, stock: 8400, cartonPrice: 2400, pcs_per_carton: 24, cartons: 350, extra_pcs: 0, expiry: "2026-09-30" },
  { sku: "AMC-SNK-022", name: "Crispy Wave Chips", category: "Snacks", brand: "Crunchy", unit: "PCS", unit_type: "PCS", price: 25, stock: 12400, expiry: "2026-02-18" },
  { sku: "AMC-DRY-007", name: "Premium Basmati 5kg", category: "Grocery", brand: "Goldenfield", unit: "Bag", unit_type: "PCS", price: 720, stock: 410, expiry: "2027-01-05" },
  { sku: "AMC-DRY-031", name: "Mustard Oil 1L", category: "Grocery", brand: "Goldenfield", unit: "PCS", unit_type: "PCS", price: 290, stock: 980, expiry: "2026-11-20" },
  { sku: "AMC-BEV-021", name: "Mineral Water 1.5L", category: "Beverage", brand: "Refresho", unit: "Carton", unit_type: "Carton", price: 30, stock: 16800, cartonPrice: 720, pcs_per_carton: 24, cartons: 700, extra_pcs: 0, expiry: "2027-03-01" },
  { sku: "AMC-SNK-040", name: "Honey Nut Bar", category: "Snacks", brand: "Crunchy", unit: "Box", unit_type: "PCS", price: 480, stock: 220, expiry: "2026-05-10" },
  { sku: "AMC-FRZ-009", name: "Chicken Nuggets 1kg", category: "Frozen", brand: "AMC Foods", unit: "PCS", unit_type: "PCS", price: 410, stock: 540, expiry: "2026-07-22" },
  { sku: "AMC-DAI-002", name: "Full Cream Milk 1L", category: "Dairy", brand: "AMC Foods", unit: "Carton", unit_type: "Carton", price: 95, stock: 4332, cartonPrice: 2280, pcs_per_carton: 24, cartons: 180, extra_pcs: 12, expiry: "2026-07-18" },
  { sku: "AMC-DAI-011", name: "Butter 200g", category: "Dairy", brand: "AMC Foods", unit: "PCS", unit_type: "PCS", price: 210, stock: 640, expiry: "2026-08-05" },
  { sku: "AMC-PC-003", name: "Herbal Hand Wash 250ml", category: "Personal Care", brand: "PureCare", unit: "PCS", unit_type: "PCS", price: 140, stock: 1420, expiry: "2027-06-30" },
  { sku: "AMC-PC-018", name: "Mint Toothpaste 100g", category: "Personal Care", brand: "PureCare", unit: "PCS", unit_type: "PCS", price: 90, stock: 0, expiry: "2026-12-01" },
  { sku: "AMC-SNK-055", name: "Choco Cookies 300g", category: "Snacks", brand: "Crunchy", unit: "Box", unit_type: "PCS", price: 160, stock: 340, expiry: "2026-07-27" },
  { sku: "AMC-DRY-045", name: "Red Lentil 1kg", category: "Grocery", brand: "Goldenfield", unit: "Bag", unit_type: "PCS", price: 175, stock: 2200, expiry: "2027-02-14" },
];

// Geography master (Bangladesh) — Zone/Division > Subzone/District > Sub-subzone/Thana (optional).
export const geography = {
  divisions: [
    {
      zone: "Dhaka",
      districts: [
        { district: "Dhaka", thanas: ["Uttara", "Mirpur", "Dhanmondi", "Banani", "Gulshan"] },
        { district: "Gazipur", thanas: ["Tongi", "Gazipur Sadar"] },
      ],
    },
    {
      zone: "Chattogram",
      districts: [
        { district: "Chattogram", thanas: ["Agrabad", "Halishahar", "Pahartali"] },
        { district: "Cox's Bazar", thanas: ["Cox's Bazar Sadar"] },
      ],
    },
    {
      zone: "Khulna",
      districts: [
        { district: "Khulna", thanas: ["Khulna Sadar", "Sonadanga"] },
        { district: "Jashore", thanas: ["Boro Bazar", "Jashore Sadar"] },
      ],
    },
    {
      zone: "Sylhet",
      districts: [{ district: "Sylhet", thanas: ["Zindabazar", "Ambarkhana"] }],
    },
    {
      zone: "Rajshahi",
      districts: [{ district: "Rajshahi", thanas: ["Boalia", "Rajpara"] }],
    },
  ],
};

export const shops: Shop[] = [
  { code: "SH-1042", name: "Rahman Grocers", category: "Large Shop", area: "Dhaka North", territory: "Uttara", zone: "Dhaka", district: "Dhaka", thana: "Uttara", owner: "Md. Rahman", contact_number: "+880 1711-204050", address: "Sector 7, Uttara, Dhaka North", credit: 80000, due: 12400, sales30d: 245000, srEmail: "sr@amc.com" },
  { code: "SH-1108", name: "City Mart", category: "Premium Shop", area: "Dhaka South", territory: "Dhanmondi", zone: "Dhaka", district: "Dhaka", thana: "Dhanmondi", owner: "Sajib Ahmed", contact_number: "+880 1722-118899", address: "Road 27, Dhanmondi, Dhaka South", credit: 200000, due: 56000, sales30d: 612000, srEmail: "area@amc.com" },
  { code: "SH-2031", name: "Karim Stores", category: "Medium Shop", area: "Chattogram", territory: "Agrabad", zone: "Chattogram", district: "Chattogram", thana: "Agrabad", owner: "A. Karim", contact_number: "+880 1733-560071", address: "Agrabad C/A, Chattogram", credit: 40000, due: 0, sales30d: 88000, srEmail: "sr@amc.com" },
  { code: "SH-2107", name: "Sea Breeze Super", category: "Distributor", area: "Chattogram", territory: "Halishahar", zone: "Chattogram", district: "Chattogram", thana: "Halishahar", owner: "Iqbal Hossain", contact_number: "+880 1755-810023", address: "Block L, Halishahar, Chattogram", credit: 500000, due: 142000, sales30d: 1240000, srEmail: "area@amc.com" },
  { code: "SH-3009", name: "Hilltop Bazaar", category: "Small Shop", area: "Sylhet", territory: "Zindabazar", zone: "Sylhet", district: "Sylhet", thana: "Zindabazar", owner: "Nasir Uddin", contact_number: "+880 1766-330912", address: "Zindabazar, Sylhet", credit: 15000, due: 4200, sales30d: 32000, srEmail: "sr@amc.com" },
  { code: "SH-1201", name: "Green Valley Mart", category: "Large Shop", area: "Dhaka North", territory: "Mirpur", zone: "Dhaka", district: "Dhaka", thana: "Mirpur", owner: "Salma Begum", contact_number: "+880 1788-447755", address: "Mirpur 10, Dhaka North", credit: 100000, due: 22000, sales30d: 318000, srEmail: "sr@amc.com" },
  { code: "SH-4014", name: "Padma Trading", category: "Super Distributor", area: "Rajshahi", territory: "Boalia", zone: "Rajshahi", district: "Rajshahi", thana: "Boalia", owner: "Touhid Khan", contact_number: "+880 1799-220088", address: "Boalia, Rajshahi", credit: 800000, due: 210000, sales30d: 1860000, srEmail: "area@amc.com" },
  { code: "SH-1330", name: "New Market Traders", category: "Medium Shop", area: "Dhaka North", territory: "Mirpur", zone: "Dhaka", district: "Dhaka", thana: "Mirpur", owner: "Faruk Ahmed", contact_number: "+880 1712-668090", address: "Mirpur 1, Dhaka North", credit: 60000, due: 8600, sales30d: 128000, srEmail: "sr@amc.com" },
  { code: "SH-2210", name: "Coastal Distributors", category: "Distributor", area: "Chattogram", territory: "Halishahar", zone: "Chattogram", district: "Chattogram", thana: "Halishahar", owner: "Nurul Alam", contact_number: "+880 1815-330077", address: "Port Connecting Rd, Chattogram", credit: 450000, due: 96000, sales30d: 980000, srEmail: "area@amc.com" },
  { code: "SH-5001", name: "Jessore Wholesale", category: "Distributor", area: "Khulna", territory: "Khulna Sadar", zone: "Khulna", district: "Jashore", thana: "Boro Bazar", owner: "Habibur Rahman", contact_number: "+880 1911-540032", address: "Boro Bazar, Khulna", credit: 350000, due: 41000, sales30d: 720000, srEmail: "area@amc.com" },
  { code: "SH-1450", name: "Banani Fresh", category: "Premium Shop", area: "Dhaka South", territory: "Dhanmondi", zone: "Dhaka", district: "Dhaka", thana: "Banani", owner: "Nadia Islam", contact_number: "+880 1677-889001", address: "Road 11, Banani, Dhaka South", credit: 150000, due: 0, sales30d: 402000, srEmail: "area@amc.com" },
  { code: "SH-3120", name: "Tea Garden Mart", category: "Small Shop", area: "Sylhet", territory: "Zindabazar", zone: "Sylhet", district: "Sylhet", thana: "Ambarkhana", owner: "Rezaul Karim", contact_number: "+880 1744-120654", address: "Ambarkhana, Sylhet", credit: 20000, due: 6800, sales30d: 46000, srEmail: "sr@amc.com" },
];

export const salesOrders: SalesOrder[] = [
  { id: "INV-24061", date: "2026-06-23", shop: "Rahman Grocers", sr: "Imran Hossain", srEmail: "sr@amc.com", items: 12, amount: 28400, payment: "Cash", status: "Paid", bkashTxn: "", offer: "" },
  { id: "INV-24062", date: "2026-06-23", shop: "City Mart", sr: "Rashed Khan", srEmail: "area@amc.com", items: 28, amount: 96200, payment: "Credit", status: "Due", bkashTxn: "", offer: "Eid Festival Cashback" },
  { id: "INV-24063", date: "2026-06-23", shop: "Karim Stores", sr: "Imran Hossain", srEmail: "sr@amc.com", items: 6, amount: 14800, payment: "bKash", status: "Paid", bkashTxn: "BKS9F2QX10", offer: "" },
  { id: "INV-24064", date: "2026-06-23", shop: "Sea Breeze Super", sr: "Rashed Khan", srEmail: "area@amc.com", items: 54, amount: 218400, payment: "Credit", status: "Partial", bkashTxn: "", offer: "Turnover Champion Q2" },
  { id: "INV-24066", date: "2026-06-22", shop: "Green Valley Mart", sr: "Imran Hossain", srEmail: "sr@amc.com", items: 18, amount: 46800, payment: "Cash", status: "Paid", bkashTxn: "", offer: "" },
  { id: "INV-24067", date: "2026-06-22", shop: "Hilltop Bazaar", sr: "Imran Hossain", srEmail: "sr@amc.com", items: 4, amount: 9200, payment: "Cash", status: "Paid", bkashTxn: "", offer: "" },
  { id: "INV-24068", date: "2026-07-03", shop: "New Market Traders", sr: "Imran Hossain", srEmail: "sr@amc.com", items: 9, amount: 18600, payment: "Cash", status: "Paid", bkashTxn: "", offer: "" },
  { id: "INV-24069", date: "2026-07-03", shop: "Coastal Distributors", sr: "Rashed Khan", srEmail: "area@amc.com", items: 40, amount: 164000, payment: "Credit", status: "Due", bkashTxn: "", offer: "Turnover Champion Q2" },
  { id: "INV-24070", date: "2026-07-03", shop: "Banani Fresh", sr: "Rashed Khan", srEmail: "area@amc.com", items: 22, amount: 78400, payment: "bKash", status: "Paid", bkashTxn: "BKS7H1MP44", offer: "" },
  { id: "INV-24071", date: "2026-07-02", shop: "Rahman Grocers", sr: "Imran Hossain", srEmail: "sr@amc.com", items: 15, amount: 33200, payment: "Cash", status: "Paid", bkashTxn: "", offer: "" },
  { id: "INV-24072", date: "2026-07-02", shop: "Sea Breeze Super", sr: "Rashed Khan", srEmail: "area@amc.com", items: 60, amount: 246000, payment: "Credit", status: "Partial", bkashTxn: "", offer: "Turnover Champion Q2" },
  { id: "INV-24073", date: "2026-07-02", shop: "Jessore Wholesale", sr: "Rashed Khan", srEmail: "area@amc.com", items: 34, amount: 118000, payment: "Credit", status: "Due", bkashTxn: "", offer: "" },
  { id: "INV-24074", date: "2026-07-01", shop: "City Mart", sr: "Rashed Khan", srEmail: "area@amc.com", items: 26, amount: 91500, payment: "bKash", status: "Paid", bkashTxn: "BKS3K9DZ21", offer: "Eid Festival Cashback" },
  { id: "INV-24075", date: "2026-07-01", shop: "Green Valley Mart", sr: "Imran Hossain", srEmail: "sr@amc.com", items: 20, amount: 52800, payment: "Cash", status: "Paid", bkashTxn: "", offer: "" },
  { id: "INV-24076", date: "2026-07-01", shop: "Tea Garden Mart", sr: "Imran Hossain", srEmail: "sr@amc.com", items: 5, amount: 11400, payment: "Cash", status: "Paid", bkashTxn: "", offer: "" },
  { id: "INV-24077", date: "2026-06-30", shop: "Padma Trading", sr: "Rashed Khan", srEmail: "area@amc.com", items: 72, amount: 312000, payment: "Credit", status: "Partial", bkashTxn: "", offer: "Turnover Champion Q2" },
  { id: "INV-24078", date: "2026-06-30", shop: "Karim Stores", sr: "Imran Hossain", srEmail: "sr@amc.com", items: 8, amount: 19600, payment: "bKash", status: "Paid", bkashTxn: "BKS1A0QW93", offer: "" },
  { id: "INV-24079", date: "2026-06-29", shop: "Hilltop Bazaar", sr: "Imran Hossain", srEmail: "sr@amc.com", items: 6, amount: 13800, payment: "Cash", status: "Paid", bkashTxn: "", offer: "" },
  { id: "INV-24080", date: "2026-06-29", shop: "Coastal Distributors", sr: "Rashed Khan", srEmail: "area@amc.com", items: 30, amount: 104000, payment: "Credit", status: "Due", bkashTxn: "", offer: "" },
  { id: "INV-24081", date: "2026-06-28", shop: "Banani Fresh", sr: "Rashed Khan", srEmail: "area@amc.com", items: 18, amount: 61200, payment: "Cash", status: "Paid", bkashTxn: "", offer: "" },
];

export const salesmen: Salesman[] = [
  { id: "SR-01", name: "Imran Hossain", area: "Dhaka North", territory: "Uttara", target: 800000, achieved: 642000, shops: 38, commission: 12840 },
  { id: "SR-02", name: "Faisal Rahman", area: "Dhaka South", territory: "Dhanmondi", target: 1000000, achieved: 1124000, shops: 42, commission: 22480 },
  { id: "SR-03", name: "Mizan Ahmed", area: "Chattogram", territory: "Agrabad", target: 600000, achieved: 410000, shops: 31, commission: 6150 },
  { id: "SR-04", name: "Rakib Islam", area: "Chattogram", territory: "Halishahar", target: 1200000, achieved: 1380000, shops: 24, commission: 27600 },
  { id: "SR-05", name: "Sumon Das", area: "Rajshahi", territory: "Boalia", target: 1500000, achieved: 1820000, shops: 18, commission: 36400 },
  { id: "SR-06", name: "Tanvir Mahmud", area: "Sylhet", territory: "Zindabazar", target: 400000, achieved: 286000, shops: 26, commission: 4290 },
  { id: "SR-07", name: "Kamal Uddin", area: "Khulna", territory: "Khulna Sadar", target: 700000, achieved: 512000, shops: 22, commission: 10240 },
  { id: "SR-08", name: "Arif Chowdhury", area: "Dhaka North", territory: "Mirpur", target: 900000, achieved: 968000, shops: 34, commission: 19360 },
];

export const offers: Offer[] = [
  { id: "OFR-101", name: "Eid Festival Cashback", type: "Cashback", start: "2026-06-01", end: "2026-07-15", eligible: "Large, Premium, Distributor", minQty: 50, reward: "5% cashback", accrued: 248000, status: "Active" },
  { id: "OFR-102", name: "Frozen Quantity Boost", type: "Quantity Based", start: "2026-06-10", end: "2026-08-10", eligible: "All categories", minQty: 100, reward: "৳15 per box", accrued: 86400, status: "Active" },
  { id: "OFR-103", name: "Turnover Champion Q2", type: "Turnover Based", start: "2026-04-01", end: "2026-06-30", eligible: "Distributor, Super Distributor", minQty: 0, reward: "2% on ৳10L+", accrued: 312000, status: "Active" },
  { id: "OFR-104", name: "Loyalty Reward — Tier A", type: "Loyalty", start: "2026-01-01", end: "2026-12-31", eligible: "Premium Shop", minQty: 0, reward: "Tiered points", accrued: 42000, status: "Active" },
  { id: "OFR-105", name: "Buy 10 Get 1 Free", type: "Free Product", start: "2026-05-15", end: "2026-06-15", eligible: "Snacks category", minQty: 10, reward: "1 free per 10", accrued: 18600, status: "Closed" },
  { id: "OFR-106", name: "Monsoon Combo Deal", type: "Bundle", start: "2026-06-20", end: "2026-07-06", eligible: "All categories", minQty: 20, reward: "৳10 per unit", accrued: 15400, status: "Active" },
];

export const offerAccruals: OfferAccrual[] = [
  { shop: "Sea Breeze Super", offer: "Turnover Champion Q2", purchases: 1240000, accrued: 24800, status: "Pending Payout", payout_last_date: "2026-07-05" },
  { shop: "Padma Trading", offer: "Turnover Champion Q2", purchases: 1860000, accrued: 37200, status: "Pending Payout", payout_last_date: "2026-07-08" },
  { shop: "City Mart", offer: "Eid Festival Cashback", purchases: 612000, accrued: 30600, status: "Pending Payout", payout_last_date: "2026-07-10" },
  { shop: "Rahman Grocers", offer: "Eid Festival Cashback", purchases: 245000, accrued: 12250, status: "Accruing" },
  { shop: "Green Valley Mart", offer: "Frozen Quantity Boost", purchases: 318000, accrued: 8400, status: "Accruing" },
  { shop: "City Mart", offer: "Buy 10 Get 1 Free", purchases: 96000, accrued: 4800, status: "Paid", payout_last_date: "2026-07-01" },
  { shop: "Coastal Distributors", offer: "Turnover Champion Q2", purchases: 980000, accrued: 19600, status: "Pending Payout", payout_last_date: "2026-07-12" },
  { shop: "Banani Fresh", offer: "Eid Festival Cashback", purchases: 402000, accrued: 20100, status: "Accruing" },
  { shop: "Jessore Wholesale", offer: "Monsoon Combo Deal", purchases: 720000, accrued: 7200, status: "Accruing" },
];

export const attendance: AttendanceRow[] = [
  { id: "SR-01", name: "Imran Hossain", in: "08:42", out: "18:10", status: "Present" },
  { id: "SR-02", name: "Faisal Rahman", in: "09:05", out: "19:22", status: "Present" },
  { id: "SR-03", name: "Mizan Ahmed", in: "—", out: "—", status: "Absent" },
  { id: "SR-04", name: "Rakib Islam", in: "08:30", out: "18:05", status: "Present" },
  { id: "SR-05", name: "Sumon Das", in: "08:55", out: "—", status: "On Field" },
  { id: "SR-06", name: "Tanvir Mahmud", in: "10:20", out: "18:00", status: "Late" },
  { id: "SR-07", name: "Kamal Uddin", in: "08:48", out: "17:55", status: "Present" },
  { id: "SR-08", name: "Arif Chowdhury", in: "—", out: "—", status: "Absent" },
];

export const users: AppUser[] = [
  { name: "Ahsan Habib", email: "ahsan@amc.com", role: "Manager", branch: "HQ", status: "Active" },
  { name: "Nazmul Karim", email: "nazmul@amc.com", role: "DSM", branch: "HQ", status: "Active" },
  { name: "Rashed Khan", email: "rashed@amc.com", role: "ASM", branch: "Dhaka North", status: "Active" },
  { name: "Shahid Alam", email: "shahid@amc.com", role: "ASE", branch: "Uttara", status: "Active" },
  { name: "Imran Hossain", email: "imran@amc.com", role: "SE", branch: "Uttara", status: "Active" },
  { name: "Yusuf Ali", email: "yusuf@amc.com", role: "Support Staff", branch: "Tejgaon WH", status: "Active" },
  { name: "Mahbub Hasan", email: "mahbub@amc.com", role: "Administrative", branch: "HQ", status: "Active" },
];

export const ledger: LedgerEntry[] = [
  { date: "2026-06-23", account: "Sales Revenue", debit: 0, credit: 482500, type: "Income" },
  { date: "2026-06-23", account: "Cash in Hand", debit: 154200, credit: 0, type: "Asset" },
  { date: "2026-06-23", account: "Accounts Receivable", debit: 328300, credit: 0, type: "Asset" },
  { date: "2026-06-22", account: "SR Commission", debit: 18600, credit: 0, type: "Expense" },
  { date: "2026-06-22", account: "Offer Reimbursement", debit: 42000, credit: 0, type: "Expense" },
  { date: "2026-06-22", account: "Warehouse Rent", debit: 65000, credit: 0, type: "Expense" },
  { date: "2026-06-21", account: "Vendor Payable — Goldenfield", debit: 0, credit: 184000, type: "Liability" },
  { date: "2026-07-03", account: "Sales Revenue", debit: 0, credit: 261000, type: "Income" },
  { date: "2026-07-03", account: "Cash in Hand", debit: 97000, credit: 0, type: "Asset" },
  { date: "2026-07-02", account: "Fuel & Transport", debit: 21500, credit: 0, type: "Expense" },
  { date: "2026-07-01", account: "bKash Wallet", debit: 91500, credit: 0, type: "Asset" },
];

// Running payment log against invoices. Paid invoices have one full payment; the partial
// invoice has a part payment; the due invoice has none.
export const payments: Payment[] = [
  { id: "PMT-50001", invoiceId: "INV-24061", shop: "Rahman Grocers", date: "2026-06-23", amount: 28400, method: "Cash", txn: "", note: "Full settlement" },
  { id: "PMT-50002", invoiceId: "INV-24063", shop: "Karim Stores", date: "2026-06-23", amount: 14800, method: "bKash", txn: "BKS9F2QX10", note: "Full settlement" },
  { id: "PMT-50003", invoiceId: "INV-24064", shop: "Sea Breeze Super", date: "2026-06-23", amount: 109200, method: "Cash", txn: "", note: "Part payment" },
  { id: "PMT-50004", invoiceId: "INV-24066", shop: "Green Valley Mart", date: "2026-06-22", amount: 46800, method: "Cash", txn: "", note: "Full settlement" },
  { id: "PMT-50005", invoiceId: "INV-24067", shop: "Hilltop Bazaar", date: "2026-06-22", amount: 9200, method: "Cash", txn: "", note: "Full settlement" },
  { id: "PMT-50006", invoiceId: "INV-24068", shop: "New Market Traders", date: "2026-07-03", amount: 18600, method: "Cash", txn: "", note: "Full settlement" },
  { id: "PMT-50007", invoiceId: "INV-24070", shop: "Banani Fresh", date: "2026-07-03", amount: 78400, method: "bKash", txn: "BKS7H1MP44", note: "Full settlement" },
  { id: "PMT-50008", invoiceId: "INV-24071", shop: "Rahman Grocers", date: "2026-07-02", amount: 33200, method: "Cash", txn: "", note: "Full settlement" },
  { id: "PMT-50009", invoiceId: "INV-24072", shop: "Sea Breeze Super", date: "2026-07-02", amount: 120000, method: "Cash", txn: "", note: "Part payment" },
  { id: "PMT-50010", invoiceId: "INV-24074", shop: "City Mart", date: "2026-07-01", amount: 91500, method: "bKash", txn: "BKS3K9DZ21", note: "Full settlement" },
  { id: "PMT-50011", invoiceId: "INV-24075", shop: "Green Valley Mart", date: "2026-07-01", amount: 52800, method: "Cash", txn: "", note: "Full settlement" },
  { id: "PMT-50012", invoiceId: "INV-24076", shop: "Tea Garden Mart", date: "2026-07-01", amount: 11400, method: "Cash", txn: "", note: "Full settlement" },
  { id: "PMT-50013", invoiceId: "INV-24077", shop: "Padma Trading", date: "2026-06-30", amount: 150000, method: "Cash", txn: "", note: "Part payment" },
  { id: "PMT-50014", invoiceId: "INV-24078", shop: "Karim Stores", date: "2026-06-30", amount: 19600, method: "bKash", txn: "BKS1A0QW93", note: "Full settlement" },
  { id: "PMT-50015", invoiceId: "INV-24079", shop: "Hilltop Bazaar", date: "2026-06-29", amount: 13800, method: "Cash", txn: "", note: "Full settlement" },
  { id: "PMT-50016", invoiceId: "INV-24081", shop: "Banani Fresh", date: "2026-06-28", amount: 61200, method: "Cash", txn: "", note: "Full settlement" },
];

// Cashback/offer ledger. Opening balances are seeded from outstanding offer accruals (earned);
// redemptions are recorded as sales apply available cashback.
export const cashbackTxns: CashbackTxn[] = [
  { id: "CBK-70001", shop: "Sea Breeze Super", date: "2026-06-20", type: "Earned", amount: 24800, offer: "Turnover Champion Q2", note: "Accrued", payout_last_date: "2026-07-05", payout_deadline: "2026-07-15", payout_status: "Paid" },
  { id: "CBK-70002", shop: "Padma Trading", date: "2026-06-20", type: "Earned", amount: 37200, offer: "Turnover Champion Q2", note: "Accrued", payout_deadline: "2026-07-15", payout_status: "Pending" },
  { id: "CBK-70003", shop: "City Mart", date: "2026-06-20", type: "Earned", amount: 30600, offer: "Eid Festival Cashback", note: "Accrued", payout_last_date: "2026-07-10", payout_deadline: "2026-07-20", payout_status: "Paid" },
  { id: "CBK-70004", shop: "Rahman Grocers", date: "2026-06-20", type: "Earned", amount: 12250, offer: "Eid Festival Cashback", note: "Accrued", payout_deadline: "2026-07-20", payout_status: "Pending" },
  { id: "CBK-70005", shop: "Green Valley Mart", date: "2026-06-20", type: "Earned", amount: 8400, offer: "Frozen Quantity Boost", note: "Accrued", payout_deadline: "2026-07-10", payout_status: "Overdue" },
  { id: "CBK-70006", shop: "Coastal Distributors", date: "2026-06-28", type: "Earned", amount: 19600, offer: "Turnover Champion Q2", note: "Accrued", payout_deadline: "2026-08-05", payout_status: "Pending" },
  { id: "CBK-70007", shop: "Banani Fresh", date: "2026-07-01", type: "Earned", amount: 1568, offer: "Eid Festival Cashback", note: "Earned on INV-24074", payout_deadline: "2026-07-20", payout_status: "Pending" },
  { id: "CBK-70008", shop: "City Mart", date: "2026-07-01", type: "Redeemed", amount: 5000, invoiceId: "INV-24074", note: "Applied to INV-24074", payout_last_date: "2026-07-01", payout_deadline: "2026-07-01", payout_status: "Paid" },
];

export const targets: Target[] = [
  { id: 1, name: "Q2 Sales Champion", description: "Achieve ৳10L sales in Q2", target_value: 1000000, honorarium_type: "Amount", honorarium_value: "5000", start_date: "2026-04-01", end_date: "2026-06-30", status: "Active" },
  { id: 2, name: "Monthly Star Performer", description: "Top performer gets a smartwatch every month", target_value: 500000, honorarium_type: "Gift", honorarium_value: "Smart Watch", start_date: "2026-07-01", end_date: "2026-07-31", status: "Active" },
  { id: 3, name: "New Market Expansion", description: "Cover 100 new shops with ৳5L turnover", target_value: 500000, honorarium_type: "Amount", honorarium_value: "10000", start_date: "2026-06-01", end_date: "2026-09-30", status: "Active" },
  { id: 4, name: "Frozen Category Boost", description: "Sell frozen items worth ৳3L", target_value: 300000, honorarium_type: "Gift", honorarium_value: "Gift Voucher", start_date: "2026-05-01", end_date: "2026-06-15", status: "Inactive" },
];
