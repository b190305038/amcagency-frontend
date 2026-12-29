# FMCG / DMS / SFA Enterprise Reporting & Dashboard Taxonomy

A complete, categorized catalogue of the dashboards, reports, KPIs, filters and database
fields used by enterprise Sales Monitoring / Distributor Management (DMS) / Sales Force
Automation (SFA) software (FieldAssist, BeatRoute, Bizom, Botree, Ivy Mobility, SAP DMS,
Delta Sales, PepupSales, Sellin, etc.).

Legend: **KPI** = metric + formula · **Filters** = slice-and-dice controls · **Fields** =
database columns the report/table reads.

Global filters that apply to almost every report (implement once, reuse everywhere):

- **Geography (cascading):** Zone/Division → Subzone/District → Sub-subzone (optional) → Territory → Route/Beat → Outlet
- **Date range presets:** Today · Yesterday · Last 7 days · This Month · Last Month · Month-to-date · Custom range
- **Org:** Company → Branch/Depot → Distributor → Sales Officer (SR/DSR) → Delivery man
- **Product:** Category → Brand → Sub-brand/Variant → SKU · Pack size · Company vs Competitor
- **Channel/Outlet:** Channel (GT/MT/HoReCa/Wholesale/Institution) → Outlet class/grade → Outlet type
- **Status:** Order status, Invoice status, Payment status, Visit status, Scheme status

---

## 0. Geography & Org Master (the "zone-ways" backbone)

Every transactional row should carry (or be joinable to) the full geography + org chain so any
report can roll up or drill down.

**Master tables & key fields**

- `zone`: zone_id, zone_name, zone_head, region_code
- `subzone` (district): subzone_id, zone_id, subzone_name, subzone_head
- `subsubzone` (optional/thana/upazila): subsubzone_id, subzone_id, name
- `territory`: territory_id, subsubzone_id, territory_name, so_id (sales officer)
- `route`/`beat`: route_id, territory_id, route_name, beat_day (Mon…Sat), frequency
- `outlet`/`shop`: outlet_id, code, name, route_id, channel, class/grade, lat, lng, owner, phone, credit_limit
- `employee`: emp_id, name, role, reports_to, territory_id, doj, status
- `distributor`: dist_id, name, subzone_id, credit_limit, opening_balance, security_deposit
- `product`: sku, name, category, brand, variant, pack_size, mrp, tp (trade price), dp, unit, hs/vat code
- `calendar`: date, week, month, quarter, fiscal_year, working_day_flag

---

## 1. Executive / Management KPI Dashboard (cockpit)

**Dashboards:** Company Overview · Sales Cockpit · Daily Sales Snapshot · MTD vs LMTD · Growth Heatmap · Zone Leaderboard

**KPIs**

- Total Sales Value / Volume (primary + secondary), MTD, YTD
- Growth %: MoM, YoY, vs LMTD = (This period − Last period) / Last period × 100
- Target vs Achievement %, Run-rate / Projected close
- Value/Volume by Zone, Channel, Category, Brand
- Active vs Total Outlets, Bill productivity, Avg order value
- Outstanding / Overdue, Collection %, DSO
- Field Force Attendance %, Coverage %, Productivity %
- Fill Rate / Order-to-delivery, Return %, Scheme spend %

**Filters:** all global filters + metric toggle (value/volume), period compare on/off

**Fields:** invoice.date, invoice.value, invoice.qty, target.value, geography chain, product chain, payment.amount, visit.*

---

## 2. Primary Sales (Company → Distributor)

**Reports:** Primary Sales Register · Primary Order vs Dispatch vs Invoice · Distributor-wise Primary · SKU-wise Primary · Depot/Branch Primary · Primary Target vs Achievement · Dispatch/Loading sheet · Price/PO variance

**KPIs**

- Primary Sales Value/Volume; Primary growth %
- Order Fill Rate = Invoiced Qty / Ordered Qty × 100
- Dispatch accuracy, Lead time (order→dispatch days)
- Primary target achievement %
- Distributor contribution % (Pareto/ABC)

**Filters:** date range, zone chain, distributor, depot, product chain, order status

**Fields:** primary_order.id/date/dist_id, po_qty, invoice_qty, dispatch_qty, value, sku, depot_id, target.value

---

## 3. Secondary Sales (Distributor → Retailer) — the core FMCG report set

**Reports:** Secondary Sales Register (invoice line level) · Secondary by SR/DSR · by Route/Beat · by Outlet · by Category/Brand/SKU · by Channel · Day-wise trend · SKU velocity (fast/slow/no-mover) · Must-Sell-Line (MSL) compliance · New vs Repeat outlet sales · Bill-wise/Memo register · No-sale outlet list

**KPIs**

- Secondary Sales Value/Volume; secondary velocity = qty / active days
- Lines Per Call (LPC) = Total lines (SKUs) sold / Productive calls
- Drop size / Throughput = Value sold / Outlets billed
- Average Order Value (AOV) = Value / #Invoices
- Range Selling / Assortment depth = distinct SKUs sold per outlet
- Fast/Slow/No-mover SKU %, MSL compliance %
- Secondary growth % (vs LMTD/YoY)

**Filters:** date range, geography chain, SR, distributor, channel, category/brand/sku, outlet class, new/repeat, mover-type

**Fields:** sales.id/date/shop/sr/route/qty/value/sku/brand/category/channel, outlet.class, first_bill_date

---

## 4. Tertiary Sales / Offtake / Consumer Pull

**Reports:** Tertiary/Offtake by outlet · Stock-and-sales (opening+purchase−closing) · Consumer schemes redemption · Loyalty offtake

**KPIs:** Offtake volume, Sell-through % = Sold / (Opening + Received), Depletion rate

**Filters:** date, geography, outlet, sku, scheme

**Fields:** outlet_stock.opening/received/closing, redemption.*, sku

---

## 5. Sales Force Automation (SFA) — Field Force Productivity & Attendance

**Dashboards:** Field Force Live Tracking · DSR Scorecard · Attendance & Working Hours · Productivity Leaderboard

**Reports:** Attendance & Check-in/out (with GPS) · Working hours / Field time · Login-first-order gap · SR Productivity · Non-productive SR list · Leave/absence · Late-comers · Man-day utilisation · Order-punching efficiency

**KPIs**

- Attendance % = Present days / Working days
- Coverage % = Outlets visited / Outlets planned (PJP)
- Productive Calls / Strike Rate = Productive calls (billed) / Total calls × 100
- Bills per day, Lines per day (LPD), Time in market, First-call/last-call time
- Visit-to-order conversion, Distance travelled, Geo-fence compliance %

**Filters:** date range, geography chain, SR, role, attendance status

**Fields:** attendance.date/emp_id/in/out/in_loc/out_loc/status, visit.time/sr/shop/location, order.sr/time

---

## 6. Route / Beat / Journey Plan (PJP) Management

**Reports:** Beat/Route master · Permanent Journey Plan (PJP) adherence · Planned vs Actual visits · Beat coverage · Outlet sequence/skip · Un-visited outlets · Off-route visits · Route productivity

**KPIs**

- PJP Compliance % = Planned visits done / Planned visits
- Beat Coverage % = Outlets covered on beat / Outlets on beat
- Effective Coverage (ECO) = Outlets billed ≥1 in period / Total outlets
- Off-route %, Sequence adherence %, Visit frequency vs norm

**Filters:** date range, geography chain, SR, route/beat, beat-day

**Fields:** route.id/name/beat_day, pjp.planned_outlets, visit.shop/route/status/off_route_flag

---

## 7. Retail Execution / Merchandising / Visibility ("Perfect Store")

**Reports:** Perfect Store scorecard · On-Shelf Availability (OSA) · Planogram compliance · Share of Shelf · Visual merchandising/display compliance · Asset/POSM audit · Competitor presence · Price compliance audit · Photo/image-recognition audit

**KPIs**

- On-Shelf Availability (OSA) % = Outlets with SKU on shelf / Audited outlets
- Planogram Compliance % = Compliant facings / Required facings × 100
- Share of Shelf % = Brand facings / Total category facings × 100
- Visual Merchandising Compliance % = Compliant outlets / Audited outlets (target ≥85%)
- MSL/Assortment compliance %, Display/POSM compliance %, Price-compliance %
- Perfect Store % = outlets meeting all pillars (availability, shelf, share, price, promo)

**Filters:** date, geography, outlet class/channel, brand/category, audit type

**Fields:** audit.outlet/date/sku/facings_present/facings_required/competitor_facings/price_found/photo_url/score

---

## 8. Outlet / Customer / Channel Management

**Reports:** Outlet Universe/master · Outlet coverage · New outlet addition · Active vs Inactive/Dormant outlets · Outlet class/grade mix · Channel mix · Outlet productivity · Outlet-wise sales & dues · Geo-tag/mapping coverage · Outlet churn

**KPIs**

- Total vs Active Outlets; Numeric Distribution % = Outlets stocking brand / Total outlets
- Weighted Distribution % (by outlet sales weight)
- New outlets added, Dormant/lost outlets, Reactivation %
- Value per Outlet = Sales / Active outlets
- Bill cut / Billed outlets, Coverage %

**Filters:** date, geography, channel, class/grade, status (active/dormant), SR

**Fields:** outlet.code/name/route/channel/class/status/first_bill/last_bill/geo, sales rollups

---

## 9. Order Management

**Reports:** Order register · Order vs Invoice vs Delivery · Pending/Approved/Rejected orders · Order fill rate · Cancelled orders · Order source (app/web/van) · SKU-wise order · Order value band

**KPIs:** Total orders/value, Order fill rate %, Fulfilment lead time, Cancellation %, Approval TAT

**Filters:** date, geography, SR, distributor, order status, source, product chain

**Fields:** order.id/date/shop/sr/status/source, order_line.sku/qty/value, invoice_link, delivery_link

---

## 10. Inventory / Warehouse / Stock

**Reports:** Stock-on-hand (SOH) · Distributor closing stock · Warehouse stock ledger · Batch & Expiry · Near-expiry/expired · Below-reorder / Stock-out · Overstock/slow-moving · Days of Inventory (DOI) · Stock ageing · GRN/Inward · Stock transfer · Damage/short/excess · Stock audit variance

**KPIs**

- Stock Value = Σ qty × cost/TP; Units on hand
- Days of Inventory (DOI) = Closing stock / Avg daily secondary
- Stock-out % = SKUs OOS / Total SKUs; Fill rate
- Inventory Turnover = COGS / Avg inventory
- Near-expiry value/%, Reorder breaches, Slow-mover %

**Filters:** date, warehouse/distributor, geography, product chain, status (OK/Low/Reorder/Out), batch/expiry window

**Fields:** product.sku/stock/reorder/expiry/price/cost, warehouse_id, batch.no/expiry/qty, grn.*, movement.*

---

## 11. Distributor Management (DMS core)

**Reports:** Distributor master · Distributor performance scorecard · Primary vs Secondary reconciliation · Distributor stock & sales · Distributor claims & ledger · Credit exposure · Distributor ROI/margin · Coverage & fill rate · Distributor-wise outstanding

**KPIs:** Distributor sales & growth, Primary–Secondary variance, Fill rate, Credit utilisation %, Claim TAT, ROI

**Filters:** date, geography, distributor, product chain

**Fields:** distributor.*, primary_sales.*, secondary_sales.*, claim.*, ledger.*, credit_limit/exposure

---

## 12. Scheme / Promotion / Trade Marketing / Claims

**Reports:** Scheme master · Scheme performance/utilisation · Scheme-wise sales uplift · Applied-scheme register · Accrual/liability · Claim submission & settlement · Free-goods issued · Consumer offer redemption · Trade-spend ROI

**KPIs**

- Scheme utilisation % = Scheme sales / Eligible sales
- Scheme/Trade spend %, Uplift % vs baseline, Trade-promo ROI
- Accrued liability, Claim TAT (days), Claim approval %, Free-goods value

**Filters:** date, geography, scheme, type (qty/turnover/cashback/free/loyalty), product, outlet class, status (Active/Closed/Accruing/Paid)

**Fields:** offer.id/name/type/start/end/eligible/min_qty/reward/accrued/status, accrual.shop/offer/purchases/accrued/status, claim.*

---

## 13. Collection / Credit / Outstanding (Accounts Receivable)

**Reports:** Collection register (by date/mode/SR/customer) · Outstanding/Receivables · Ageing (0–30/31–60/61–90/90+) · Overdue/Bad-debt · Cheque/bank register · Credit limit vs exposure · Party ledger · DSO trend · Collection vs Target

**KPIs**

- Outstanding = Σ invoice due; Overdue = due past terms
- Collection % = Collected / (Opening + Sales); Collection Efficiency
- DSO (Days Sales Outstanding) = (Receivables / Credit sales) × days
- CEI (Collection Effectiveness Index), Avg Days Delinquent (ADD)
- Ageing buckets value/%, Bad-debt %, Credit utilisation %

**Filters:** date, geography, SR, distributor/customer, payment mode (Cash/bKash/Cheque/Mobile/Cashback), ageing bucket, status (Paid/Partial/Due)

**Fields:** payment.id/invoiceId/shop/date/amount/method/txn, invoice.amount/paid/due/status/date, customer.credit_limit

---

## 14. Finance / Accounting / Profitability

**Reports:** Sales/Cash/Bank day-book · General Ledger · Trial balance · P&L / Income statement · Expense register · Commission/Payout · Vendor payable · Tax/VAT · Margin/Profitability by SKU/brand/zone · Cash flow

**KPIs:** Revenue, Gross margin %, Expense ratio, EBITDA, Net cash, Payable/Receivable balances, Commission payout

**Filters:** date, account type (Asset/Liability/Income/Expense), zone/branch, account

**Fields:** ledger.date/account/debit/credit/type/ref, expense.*, commission.*, margin = value − cost

---

## 15. Target vs Achievement / Incentive / Commission

**Reports:** Target vs Achievement (SR/route/zone/product) · Achievement % ranking · Slab/Incentive calculation · Commission payout · Growth targets · Productivity-linked incentive

**KPIs:** Achievement % = Actual / Target; Gap/Shortfall; Run-rate; Incentive earned; Rank/Percentile

**Filters:** date/period, geography, SR, product, target type (value/volume/lines/coverage)

**Fields:** target.emp/route/zone/value/volume, achieved.value, commission.rate/amount, slab.*

---

## 16. Returns / Damages / Expiry

**Reports:** Sales return register · Return reason analysis · Damage/breakage · Expiry/near-expiry return · Replacement · Return vs Sales %

**KPIs:** Return Rate % = Returns / Secondary sales; Damage %, Expiry loss value, Reason Pareto

**Filters:** date, geography, SR, product, reason, type (saleable/damaged/expired)

**Fields:** return.id/date/shop/sku/qty/value/reason/type, linked invoice

---

## 17. Logistics / Delivery / Van Sales

**Reports:** Delivery status (delivered/partial/failed) · DSR/Van load & unload · Van stock reconciliation · Delivery TAT · Trip/route sheet · Delivery vs Invoice · Vehicle utilisation

**KPIs:** On-time delivery %, Delivery fill rate, Van sell-through, Load accuracy, Cost per drop, Trips/day

**Filters:** date, geography, vehicle/van, delivery man, status

**Fields:** delivery.id/invoice/status/time, van_load.sku/qty, vehicle_id, trip.route/stops

---

## 18. Product / SKU / Pricing / Assortment (MSL)

**Reports:** Product master · Price list (MRP/TP/DP) · MSL/Assortment by channel · SKU performance (Pareto/ABC) · New product (NPD) tracking · Price change history · Category/Brand contribution mix

**KPIs:** SKU contribution %, ABC class, MSL compliance %, NPD numeric distribution %, Price realisation

**Filters:** date, category/brand/sku, channel, geography

**Fields:** product.*, price.mrp/tp/dp/effective_date, msl.channel/sku, sales rollups

---

## 19. Competitor / Market Intelligence

**Reports:** Competitor price/availability · Competitor scheme · New launch tracking · Share of shelf vs competitor · Market feedback/complaints

**KPIs:** Competitor availability %, Price gap, Share of shelf vs competitor, Feedback count

**Filters:** date, geography, competitor brand, category, outlet class

**Fields:** competitor_audit.outlet/date/brand/price/availability/facings/notes

---

## 20. Cross-cutting KPI Glossary (formulas)

- **Numeric Distribution %** = Outlets stocking brand ÷ Total outlets × 100
- **Weighted Distribution %** = Σ(category sales of stocking outlets) ÷ Σ(category sales all outlets) × 100
- **ECO / Effective Coverage** = Outlets billed ≥1 in month ÷ Total outlets × 100
- **Strike Rate / Productivity %** = Productive calls ÷ Total calls × 100
- **Lines Per Call (LPC)** = Lines sold ÷ Productive calls
- **Drop Size / Throughput** = Sales value ÷ Outlets billed
- **AOV** = Sales value ÷ #Invoices
- **Coverage %** = Outlets visited ÷ Outlets planned × 100
- **Fill Rate** = Delivered (or invoiced) qty ÷ Ordered qty × 100
- **DOI** = Closing stock ÷ Avg daily secondary sales
- **DSO** = Receivables ÷ Credit sales × days in period
- **Collection %** = Collected ÷ (Opening receivable + Sales) × 100
- **Return Rate %** = Returns ÷ Secondary sales × 100
- **Achievement %** = Actual ÷ Target × 100
- **Growth %** = (Current − Prior) ÷ Prior × 100
- **Scheme Utilisation %** = Scheme sales ÷ Eligible sales × 100

---

## Sources

- FieldAssist — [DMS guide](https://www.fieldassist.com/blog/distribution-management-system-dms-guide-2025) · [FMCG sales metrics](https://www.fieldassist.com/blog/6-fmcg-sales-metrics-to-track) · [SFA for FMCG](https://www.fieldassist.com/industry/sfa-software-for-fmcg)
- BeatRoute — [DMS](https://beatroute.io/distributor-management-system/) · [SFA software](https://beatroute.io/platform/sfa-software/) · [Visual merchandising compliance KPI](https://beatroute.io/kpi/visual-merchandising-compliance-kpi/)
- Sellin — [Top 7 secondary sales KPIs](https://gosellin.com/blogs/top-7-kpis-to-track-secondary-sales-performance-in-fmcg)
- AssessTEAM — [21 FMCG KPIs](https://www.assessteam.com/fmcg-kpis-list/)
- FP&A Professionals — [Top 10 FMCG KPIs](https://fpnaprofessionals.com/top-10-fmcg-kpis-every-fpa-professional-must-track/)
- FieldPie — [Merchandising KPIs](https://www.fieldpie.com/blog/merchandising-kpis/) · [CPG retail execution](https://www.fieldpie.com/blog/cpg-retail-execution/)
- Brand-Allies — [Retail execution audit KPIs](https://www.brand-allies.com/blogs/retail-execution-audit-guide-kpis-compliance)
- Delta Sales App — [DMS features](https://deltasalesapp.com/blog/top-ten-features-every-distributor-management-system-must-have) · [Claims & settlement](https://deltasalesapp.com/blog/efficient-handling-of-distributor-claims-and-settlements-with-dms)
- HighRadius — [Collections KPIs](https://www.highradius.com/resources/Blog/10-collections-performance-metrics-and-kpis/) · ARDEM — [AR KPIs](https://ardem.com/bpo/accounts-receivable-kpis/)
- LinkedIn (G. Mohiuddin) — [FMCG sales terminologies](https://www.linkedin.com/pulse/some-fmcg-sales-terminologies-golam-mohiuddin)
