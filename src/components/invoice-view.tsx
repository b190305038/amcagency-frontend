import { useMemo, useState } from "react";
import { GlassModal } from "./glass-modal";
import { ProductImage } from "./product-image";
import { Building2, Printer, Wallet, FileDown, Copy, Check } from "lucide-react";
import { useCompany } from "@/lib/settings";
import { useCollection, COLLECTIONS } from "@/lib/store";
import { invoicePaidInfo, cashbackBalance } from "@/lib/finance";
import { recordPayment } from "@/lib/payments";
import { isCartonProduct, formatLineQty } from "@/lib/stock";
import type { Payment, CashbackTxn, Product, Shop } from "@/lib/types";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";
import { amountInWords, invoicePublicUrl } from "@/lib/invoice-print";
import { qrSVG } from "@/lib/qr";

export type InvoiceLine = {
  sku: string;
  name: string;
  qty: number;
  price: number;
  // "Carton" | "PCS", snapshotted at sale time — blank on invoices created
  // before this field existed (fall back to looking the product up live).
  unit_type?: string;
};

export type InvoiceData = {
  id: string;
  date: string;
  shop: string;
  sr: string;
  amount: number;
  paid?: number;
  due?: number;
  items: number;
  payment: string;
  status: string;
  bkashTxn?: string;
  offer?: string;
  lines?: InvoiceLine[];
  gross?: number; // pre-discount value of the paid lines
  discount?: number; // offer discount / value of free goods
  vatPercent?: number; // VAT % applied on gross
  vat?: number; // VAT amount
  /** Capability token minted by the server; encoded in the QR link. Callers
   *  MUST pass this through — without it the printed QR points at a URL the
   *  API refuses, and the customer's scan dead-ends. */
  publicToken?: string;
  stage?: string;
  extraDiscountType?: string;
  extraDiscountValue?: number;
  signatureInfo?: { name: string; designation: string; image: string } | null;
};

/** The totals block shared by the screen view, the print/PDF document and
 *  the public invoice: Grand Total (paid lines) − Discount (+ VAT) = Net
 *  Payable. Discount is derived from the stored grand total, so a legacy
 *  Buy-X-Get-Y invoice (which stored the free goods' value as "discount"
 *  while charging full price) still prints a discount of 0 — free goods are
 *  separate ৳0 lines, never part of the payable amount. */
export function invoiceTotals(invoice: Pick<InvoiceData, "amount" | "gross" | "discount" | "vat" | "vatPercent" | "lines" | "items" | "extraDiscountType" | "extraDiscountValue">) {
  const lines = invoice.lines ?? [];
  const paidLines = lines.filter((l) => Number(l.price) > 0);
  const freeLines = lines.filter((l) => Number(l.price) <= 0);
  const lineSum = paidLines.reduce((s, l) => s + l.qty * l.price, 0);
  const grandTotal = Number(invoice.gross) || lineSum || Number(invoice.amount) || 0;
  const vat = Number(invoice.vat) || 0;
  const netPayable = Number(invoice.amount) || 0;
  const discount = Math.max(0, Math.round((grandTotal + vat - netPayable) * 100) / 100);
  // "Discount (5%)" when the manual discount was entered as a percentage,
  // otherwise "Discount (BDT)" — the amount column is always in taka.
  const pct = invoice.extraDiscountType === "percent" ? Number(invoice.extraDiscountValue) || 0 : 0;
  const discountLabel = pct ? `Discount (${pct}%)` : "Discount (BDT)";
  return { paidLines, freeLines, grandTotal, discount, discountLabel, vat, vatPercent: Number(invoice.vatPercent) || 0, netPayable };
}

export function InvoiceView({
  open,
  onClose,
  invoice,
}: {
  open: boolean;
  onClose: () => void;
  invoice: InvoiceData | null;
}) {
  const { readOnly } = useAuth();
  const company = useCompany();
  const payments = useCollection<Payment>(COLLECTIONS.payments.key, COLLECTIONS.payments.seed).data;
  const cashbackTxns = useCollection<CashbackTxn>(COLLECTIONS.cashbackTxns.key, COLLECTIONS.cashbackTxns.seed).data;
  const products = useCollection<Product>(COLLECTIONS.products.key, COLLECTIONS.products.seed).data;
  const productBySku = useMemo(() => new Map(products.map((p) => [p.sku, p])), [products]);
  // A line's own unit_type (snapshotted at sale time) is authoritative; older
  // invoices created before that field existed fall back to looking the
  // product up live — best-effort only, since the product may since have
  // changed unit type or been deleted.
  const lineIsCarton = (l: InvoiceLine) =>
    l.unit_type ? l.unit_type === "Carton" : isCartonProduct(productBySku.get(l.sku));
  const qtyUnit = (l: InvoiceLine) => (lineIsCarton(l) ? "Carton" : "PCS");
  // "10 Carton" + "= 120 PCS" when the product is carton-tracked.
  const qtyMain = (l: InvoiceLine) => `${Number(l.qty).toLocaleString()} ${qtyUnit(l)}${lineIsCarton(l) && l.qty !== 1 ? "s" : ""}`;
  const qtySub = (l: InvoiceLine) => {
    const p = productBySku.get(l.sku);
    return lineIsCarton(l) && p ? formatLineQty(p, l.qty, "Carton").split(" | ")[1] ?? "" : "";
  };
  const shops = useCollection<Shop>(COLLECTIONS.shops.key, COLLECTIONS.shops.seed).data;
  const shopRec = useMemo(
    () => (invoice ? shops.find((s) => s.name === invoice.shop) : undefined),
    [shops, invoice],
  );

  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("Cash");
  const [txn, setTxn] = useState("");
  const [copied, setCopied] = useState(false);

  const invPayments = useMemo(
    () => (invoice ? payments.filter((p) => p.invoiceId === invoice.id) : []),
    [payments, invoice],
  );

  if (!invoice) return null;

  const totals = invoiceTotals(invoice);
  const { paidLines, freeLines, grandTotal, discount, discountLabel, vat, vatPercent, netPayable } = totals;
  const hasDiscount = discount > 0;
  const signature = invoice.signatureInfo;

  // Live paid / due / status derived from the payment log.
  const info = invoicePaidInfo(invoice, payments);
  const { paid, due, status } = info;
  const cashback = cashbackBalance(cashbackTxns, invoice.shop);
  const maxForMethod = method === "Cashback" ? Math.min(due, cashback.balance) : due;

  // Token-gated public link — printed as a QR and offered as copyable text.
  const publicUrl = invoicePublicUrl(invoice.id, invoice.publicToken);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard access is blocked outside a secure context; the URL is
      // already on screen, so tell them rather than failing silently.
      toast.error("Couldn't copy — select the link and copy it manually.");
    }
  };

  // ---- A4 tax-invoice (isolated document) -----------------------------------------
  // Rendered as its own <html> so printing / PDF never picks up the app chrome.
  // The barcode is an inline (offline) SVG; the QR is drawn client-side from a CDN
  // helper and simply stays blank if the network is unavailable.
  const buildInvoiceHTML = () => {
    const esc = (v: unknown) =>
      String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
    const money = (n: number) =>
      (Math.round((n || 0) * 100) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    const legacy =
      invoice.lines && invoice.lines.length > 0
        ? []
        : [{ sku: "—", name: `${invoice.items} item(s)`, qty: invoice.items, price: invoice.amount / Math.max(invoice.items, 1) }];
    const paidRows = paidLines.length ? paidLines : legacy;
    const qtyCell = (l: InvoiceLine) => {
      const sub = qtySub(l);
      return `${esc(qtyMain(l))}${sub ? `<div class="sub">${esc(sub)}</div>` : ""}`;
    };
    const rowsHTML =
      paidRows
        .map(
          (l, i) => `<tr>
          <td class="c">${i + 1}</td>
          <td class="desc">${esc(l.name)}<div class="sub">${esc(l.sku)}</div></td>
          <td class="c">${qtyCell(l)}</td>
          <td class="r">${money(l.price)}</td>
          <td class="r">${money(l.qty * l.price)}</td>
        </tr>`,
        )
        .join("") +
      (freeLines.length
        ? `<tr class="group"><td colspan="5">Free products (offer) — not charged</td></tr>` +
          freeLines
            .map(
              (l, i) => `<tr class="free">
          <td class="c">${paidRows.length + i + 1}</td>
          <td class="desc">${esc(l.name)}<div class="sub">${esc(l.sku)}</div></td>
          <td class="c">${qtyCell(l)}</td>
          <td class="r">FREE</td>
          <td class="r">0.00</td>
        </tr>`,
            )
            .join("")
        : "");

    // Logo-only masthead: the agency name is deliberately NOT printed as text.
    // The logo carries the identity; repeating the name beside it was making the
    // header look like a draft. When no logo is uploaded we fall back to a
    // neutral monogram rather than reintroducing the name as a heading.
    const monogram = (company.name || "A")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 3)
      .map((w) => w[0])
      .join("")
      .toUpperCase();

    const logoHTML = company.logo
      ? `<img class="mark" src="${esc(company.logo)}" alt="" />`
      : `<svg class="mark" width="150" height="80" viewBox="0 0 150 80" xmlns="http://www.w3.org/2000/svg">
          <rect x="1" y="1" width="148" height="78" rx="8" fill="none" stroke="#111" stroke-width="1.5"/>
          <text x="75" y="52" text-anchor="middle" font-family="Georgia, serif"
                font-size="34" font-weight="bold" letter-spacing="2" fill="#111">${esc(monogram)}</text>
        </svg>`;

    // The QR is now the only machine-readable mark on the invoice, and it
    // encodes a link rather than the bare id — scanning it opens the live,
    // read-only invoice with its current paid/due balance.
    const qr = qrSVG(publicUrl, { size: 132, margin: 2, ecc: "M" });
    const words = amountInWords(netPayable, "BDT");
    const signatureHTML = signature
      ? `${signature.image ? `<img class="sigimg" src="${esc(signature.image)}" alt="" />` : '<div style="height:46px"></div>'}
         <div class="line"></div>
         <div class="signame">${esc(signature.name)}</div>
         ${signature.designation ? `<div class="cap">${esc(signature.designation)}</div>` : ""}`
      : `<div style="height:46px"></div><div class="line"></div><div class="cap">Authorised Signature</div>`;

    return `<!doctype html><html><head><meta charset="utf-8" />
<title>${esc(invoice.id)}</title>
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; margin: 0; padding: 0; }
  html, body { background: #fff; }
  body { font-family: Arial, Helvetica, sans-serif; color: #000; }
  .page { width: 210mm; min-height: 297mm; padding: 18mm 14mm; }

  /* --- Masthead: logo on the left, invoice meta on the right -------------- */
  .header {
    display: flex; justify-content: space-between; align-items: flex-start;
    padding-bottom: 14px; border-bottom: 2px solid #111;
  }
  .brand .mark { display: block; max-width: 190px; max-height: 84px; width: auto; height: auto; }
  .brand .contact { font-size: 11px; line-height: 1.6; color: #333; margin-top: 10px; }
  .brand .contact b { font-weight: bold; color: #111; }

  .docmeta { text-align: right; }
  .docmeta .doctitle {
    font-size: 27px; font-weight: bold; letter-spacing: 3px; text-transform: uppercase; line-height: 1;
  }
  .docmeta table { border-collapse: collapse; font-size: 12px; margin-top: 10px; margin-left: auto; }
  .docmeta td { padding: 3px 0 3px 14px; }
  .docmeta td.k { color: #555; text-align: right; }
  .docmeta td.val { text-align: right; font-weight: bold; min-width: 108px; }
  .pill {
    display: inline-block; margin-top: 8px; padding: 3px 12px; border-radius: 999px;
    font-size: 11px; font-weight: bold; letter-spacing: 1px; text-transform: uppercase;
    border: 1.5px solid #111;
  }
  .pill.paid { background: #111; color: #fff; }
  .pill.due { background: #fff; color: #111; }

  .billto { margin-top: 26px; }
  .billto h2 {
    font-size: 11px; font-weight: bold; letter-spacing: 2px; text-transform: uppercase;
    color: #555; margin-bottom: 6px;
  }
  .billto .who { font-size: 16px; font-weight: bold; }
  .billto p { font-size: 12px; line-height: 1.7; margin-top: 3px; }
  .billto b { font-weight: bold; }

  /* Fixed layout: column widths never shift with content, long product
     names wrap inside their cell instead of pushing columns off the page. */
  table.items { width: 100%; border-collapse: collapse; table-layout: fixed; margin-top: 18px; font-size: 12px; }
  table.items thead { display: table-header-group; }
  table.items tr { page-break-inside: avoid; break-inside: avoid; }
  table.items th, table.items td { border: 1px solid #333; padding: 7px 8px; vertical-align: top; overflow-wrap: anywhere; }
  table.items th { background: #f2f2f2; text-align: center; font-weight: bold; font-size: 11px; text-transform: uppercase; letter-spacing: .4px; }
  table.items td.c { text-align: center; white-space: nowrap; }
  table.items td.r { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  table.items .sub { font-size: 10px; color: #666; margin-top: 2px; }
  table.items tr.group td { background: #f7f7f7; font-weight: bold; font-size: 11px; text-transform: uppercase; letter-spacing: .4px; }
  table.items tr.free td { color: #1a6b3c; }

  /* Totals sit flush right under the Amount column; the amount in words
     runs full width underneath them. */
  .summary { margin-top: 14px; page-break-inside: avoid; break-inside: avoid; }
  .summary .totwrap { display: flex; justify-content: flex-end; }
  .words { margin-top: 10px; border: 1px solid #333; padding: 9px 10px; font-size: 12px; line-height: 1.5; }
  .words b { display: block; font-size: 10.5px; letter-spacing: 1px; text-transform: uppercase; color: #555; margin-bottom: 3px; }
  .offer { margin-top: 8px; font-size: 11px; color: #333; }
  table.tot { width: 50%; border-collapse: collapse; font-size: 12.5px; }
  .tot td { padding: 6px 9px; border: 1px solid #333; }
  .tot td.val { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .tot tr.strong td { font-weight: bold; font-size: 14px; background: #f2f2f2; }
  .tot tr.muted td { color: #444; }

  /* --- Footer: QR block on the left, signature on the right --------------- */
  .foot {
    margin-top: 26px; display: flex; justify-content: space-between;
    align-items: flex-end; gap: 24px;
  }
  .qrblock { display: flex; gap: 14px; align-items: center; }
  .qrblock svg { display: block; width: 108px; height: 108px; }
  .qrcap { font-size: 11px; line-height: 1.6; max-width: 235px; }
  .qrcap b { font-weight: bold; display: block; font-size: 12px; margin-bottom: 3px; }
  .qrcap .url { color: #555; word-break: break-all; font-size: 9px; margin-top: 4px; }

  .sign { text-align: center; min-width: 200px; }
  .sign .sigimg { display: block; max-height: 56px; max-width: 190px; margin: 0 auto 2px; object-fit: contain; }
  .sign .line { border-top: 1px solid #111; margin-bottom: 5px; }
  .sign .signame { font-size: 12px; font-weight: bold; }
  .sign .cap { font-size: 11px; color: #333; }

  .thanks {
    margin-top: 22px; padding-top: 10px; border-top: 1px dashed #999;
    text-align: center; font-size: 11px; color: #444;
  }
  .credit {
    margin-top: 6px; text-align: center; font-size: 9.5px; color: #999;
  }
  .credit a { color: #999; text-decoration: none; }
</style></head>
<body>
<div class="page">
  <div class="header">
    <div class="brand">
      ${logoHTML}
      <div class="contact">
        ${company.address ? `<b>Address:</b> ${esc(company.address)}<br>` : ""}
        ${company.phone ? `<b>Number:</b> ${esc(company.phone)}<br>` : ""}
        ${company.email ? `<b>Email:</b> ${esc(company.email)}<br>` : ""}
        ${company.vatBin ? `<b>VAT / BIN:</b> ${esc(company.vatBin)}` : ""}
      </div>
    </div>
    <div class="docmeta">
      <div class="doctitle">Invoice</div>
      <table>
        <tr><td class="k">Invoice No</td><td class="val">${esc(invoice.id)}</td></tr>
        <tr><td class="k">Date</td><td class="val">${esc(invoice.date)}</td></tr>
        <tr><td class="k">Payment</td><td class="val">${esc(invoice.payment)}</td></tr>
      </table>
      <div class="pill ${status === "Paid" ? "paid" : "due"}">${esc(status)}</div>
    </div>
  </div>

  <div class="billto">
    <h2>Bill To</h2>
    <div class="who">${esc(invoice.shop)}</div>
    <p>
      ${shopRec?.owner ? `<b>Owner:</b> ${esc(shopRec.owner)}<br>` : ""}
      <b>Address:</b> ${esc(shopRec?.address || "—")}<br>
      <b>Number:</b> ${esc(shopRec?.contact_number || "—")}<br>
      <b>Sale by:</b> ${esc(invoice.sr || "—")}
    </p>
  </div>

  <table class="items">
    <colgroup>
      <col style="width:6%" /><col style="width:44%" /><col style="width:18%" /><col style="width:14%" /><col style="width:18%" />
    </colgroup>
    <thead>
      <tr><th>#</th><th>Product</th><th>Quantity</th><th>Unit Price</th><th>Amount (BDT)</th></tr>
    </thead>
    <tbody>${rowsHTML}</tbody>
  </table>

  <div class="summary">
    <div class="totwrap">
    <table class="tot">
      <tr><td>Grand Total</td><td class="val">${money(grandTotal)}</td></tr>
      <tr><td>${esc(discountLabel)}</td><td class="val">${hasDiscount ? "− " : ""}${money(discount)}</td></tr>
      ${vat > 0 ? `<tr><td>VAT${vatPercent ? ` (${vatPercent}%)` : ""}</td><td class="val">${money(vat)}</td></tr>` : ""}
      <tr class="strong"><td>Net Payable</td><td class="val">${money(netPayable)}</td></tr>
      <tr class="muted"><td>Paid</td><td class="val">${money(paid)}</td></tr>
      <tr class="muted"><td>Due</td><td class="val">${money(due)}</td></tr>
    </table>
    </div>
    <div class="words"><b>Net Payable in Words</b>${esc(words)}</div>
    ${invoice.offer ? `<div class="offer"><b>Offer applied:</b> ${esc(invoice.offer)}</div>` : ""}
  </div>

  <div class="foot">
    <div class="qrblock">
      ${qr}
      <div class="qrcap">
        <b>Scan to view this invoice</b>
        Opens a live, read-only copy showing the current paid and due balance.
        No account needed.
        <div class="url">${esc(publicUrl)}</div>
      </div>
    </div>
    <div class="sign">${signatureHTML}</div>
  </div>

  ${company.invoiceFooter ? `<div class="thanks">${esc(company.invoiceFooter)}</div>` : ""}
  <div class="credit"><a href="https://www.amcagency.org">www.amcagency.org</a></div>
</div>
</body></html>`;
  };

  // Print straight to the printer via a hidden, isolated iframe.
  const handlePrint = () => {
    const iframe = document.createElement("iframe");
    iframe.setAttribute("aria-hidden", "true");
    iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
    document.body.appendChild(iframe);
    const win = iframe.contentWindow;
    const doc = win?.document;
    if (!win || !doc) {
      iframe.remove();
      toast.error("Could not open the print view");
      return;
    }
    doc.open();
    doc.write(buildInvoiceHTML());
    doc.close();
    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      iframe.remove();
    };
    // Normal path: the print/PDF dialog fires this once it's dismissed.
    win.onafterprint = cleanup;
    // Fallback only — some browsers don't fire onafterprint for "Save as PDF".
    // Long enough that it never races the dialog itself (which can stay open
    // for as long as the user takes to pick a filename), short enough not to
    // leak the iframe if the event never comes.
    setTimeout(cleanup, 60000);
    // The QR is inline SVG and the logo is a data URL, so there is nothing to
    // fetch — a short tick for layout is all this needs.
    setTimeout(() => {
      win.focus();
      win.print();
    }, 250);
  };

  // Save as PDF: open the same receipt in a window and invoke the browser's PDF engine.
  const handlePdf = () => {
    const win = window.open("", "_blank", "width=820,height=1040");
    if (!win) {
      toast.error("Allow pop-ups to export the PDF");
      return;
    }
    win.document.open();
    win.document.write(buildInvoiceHTML());
    win.document.close();
    setTimeout(() => {
      win.focus();
      win.print(); // choose “Save as PDF” in the dialog
    }, 250);
  };

  const submitPayment = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(amount) || 0;
    if (amt <= 0) return toast.error("Enter an amount");
    if (amt > due) return toast.error(`Amount can't exceed the due of ৳ ${due.toLocaleString()}`);
    if (method === "Cashback" && amt > cashback.balance)
      return toast.error(`Only ৳ ${cashback.balance.toLocaleString()} cashback available`);
    if (method === "bKash" && !txn.trim()) return toast.error("Enter the bKash transaction ID");

    recordPayment({ invoiceId: invoice.id, shop: invoice.shop, total: invoice.amount, currentDue: due, amount: amt, method, txn });
    toast.success(`৳ ${amt.toLocaleString()} recorded against ${invoice.id}`);
    setAmount("");
    setTxn("");
  };

  return (
    <GlassModal
      open={open}
      onClose={onClose}
      title={`Invoice ${invoice.id}`}
      description={`${invoice.shop} · ${invoice.date}`}
      size="xl"
      footer={
        <>
          <button
            onClick={onClose}
            className="rounded-md border border-input bg-white/70 px-3 py-1.5 text-sm hover:bg-white"
          >
            Close
          </button>
          <button
            onClick={handlePdf}
            className="inline-flex items-center gap-2 rounded-lg border border-input bg-white/70 px-4 py-1.5 text-sm font-medium hover:bg-white"
          >
            <FileDown className="h-4 w-4" /> PDF
          </button>
          <button
            onClick={handlePrint}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            <Printer className="h-4 w-4" /> Print
          </button>
        </>
      }
    >
      <div id="invoice-print" className="rounded-xl bg-white p-6 text-foreground shadow-sm">
        {/* Header */}
        <div
          className="-m-6 mb-6 flex items-start justify-between rounded-t-xl p-6 text-white"
          style={{ background: "linear-gradient(135deg, oklch(0.34 0.15 265), oklch(0.55 0.18 260))" }}
        >
          <div className="flex items-center gap-3">
            {/* Logo-led, matching the printed invoice. The company name is only
                shown on screen when there's no logo to show instead. */}
            <div className="flex h-12 min-w-12 items-center justify-center overflow-hidden rounded-xl bg-white/20 px-2 backdrop-blur">
              {company.logo ? (
                <img src={company.logo} alt="" className="max-h-10 w-auto object-contain" />
              ) : (
                <Building2 className="h-6 w-6" />
              )}
            </div>
            <div>
              {!company.logo && (
                <div className="text-lg font-semibold tracking-tight">{company.name}</div>
              )}
              {company.tagline && <div className="text-xs text-white/80">{company.tagline}</div>}
              <div className="mt-0.5 text-[11px] text-white/70">
                {[company.address, company.phone].filter(Boolean).join(" · ") || "—"}
              </div>
            </div>
          </div>
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wider text-white/70">Invoice</div>
            <div className="font-mono text-lg font-semibold">{invoice.id}</div>
            <div className="mt-1 text-xs text-white/80">Date · {invoice.date}</div>
            <span
              className={`mt-2 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                status === "Paid"
                  ? "bg-white text-[oklch(0.5_0.16_155)]"
                  : status === "Partial"
                  ? "bg-white/90 text-[oklch(0.55_0.16_75)]"
                  : "bg-white/90 text-[oklch(0.55_0.22_25)]"
              }`}
            >
              ● {status}
            </span>
          </div>
        </div>

        {/* Bill To / Meta */}
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Bill To</div>
            <div className="mt-1 font-semibold">{invoice.shop}</div>
          </div>
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Sale by</div>
            <div className="mt-1 font-medium">{invoice.sr}</div>
            {invoice.offer && (
              <div className="mt-1 text-xs text-[oklch(0.45_0.18_260)]">Offer: {invoice.offer}</div>
            )}
          </div>
        </div>

        {/* Line items — paid products, then free (offer) products separately */}
        <div className="mt-5 overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[560px] table-fixed text-sm">
            <colgroup>
              <col className="w-14" />
              <col />
              <col className="w-36" />
              <col className="w-28" />
              <col className="w-32" />
            </colgroup>
            <thead className="bg-muted/60 text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-3 py-2" colSpan={2}>Product</th>
                <th className="px-3 py-2 text-right">Quantity</th>
                <th className="px-3 py-2 text-right">Unit Price</th>
                <th className="px-3 py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {(paidLines.length > 0
                ? paidLines
                : invoice.lines && invoice.lines.length > 0
                ? []
                : [{ sku: "—", name: `${invoice.items} item(s)`, qty: invoice.items, price: invoice.amount / Math.max(invoice.items, 1) }]
              ).map((l, i) => (
                <tr key={`p${i}`} className="border-t border-border align-top">
                  <td className="py-2 pl-3">
                    <ProductImage image={productBySku.get(l.sku)?.image} name={l.name} className="size-10" />
                  </td>
                  <td className="px-3 py-2">
                    <div className="break-words font-medium leading-tight">{l.name}</div>
                    <div className="font-mono text-[11px] text-muted-foreground">{l.sku}</div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">
                    {qtyMain(l)}
                    {qtySub(l) && <div className="text-[11px] text-muted-foreground">{qtySub(l)}</div>}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">৳ {Number(l.price).toLocaleString(undefined, { maximumFractionDigits: 2 })}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right font-medium">৳ {Math.round(l.qty * l.price).toLocaleString()}</td>
                </tr>
              ))}
              {freeLines.length > 0 && (
                <tr className="border-t border-border bg-emerald-50/60">
                  <td colSpan={5} className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-700">Free products (offer) — not charged</td>
                </tr>
              )}
              {freeLines.map((l, i) => (
                <tr key={`f${i}`} className="border-t border-border align-top text-emerald-800">
                  <td className="py-2 pl-3">
                    <ProductImage image={productBySku.get(l.sku)?.image} name={l.name} className="size-10" />
                  </td>
                  <td className="px-3 py-2">
                    <div className="break-words font-medium leading-tight">{l.name}</div>
                    <div className="font-mono text-[11px] opacity-70">{l.sku}</div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">
                    {qtyMain(l)}
                    {qtySub(l) && <div className="text-[11px] opacity-70">{qtySub(l)}</div>}
                  </td>
                  <td className="px-3 py-2 text-right font-semibold">FREE</td>
                  <td className="px-3 py-2 text-right">৳ 0</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Totals & payment */}
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-3">
            <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs">
              <div className="font-semibold text-foreground">Payment</div>
              <div className="mt-1">Method: <span className="font-medium">{invoice.payment}</span></div>
              <div>Status: <span className="font-medium">{status}</span>{invoice.stage ? <> · Stage: <span className="font-medium">{invoice.stage}</span></> : null}</div>
              {invoice.offer && <div>Offer: <span className="font-medium">{invoice.offer}</span></div>}
              {invoice.payment === "bKash" && invoice.bkashTxn && (
                <div>bKash TxnID: <span className="font-mono">{invoice.bkashTxn}</span></div>
              )}
            </div>
          </div>
          <div className="text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Grand Total</span><span>৳ {grandTotal.toLocaleString()}</span></div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">{discountLabel}</span>
              <span className="text-[oklch(0.45_0.18_260)]">{hasDiscount ? "− " : ""}৳ {discount.toLocaleString()}</span>
            </div>
            {vat > 0 && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">VAT{vatPercent ? ` (${vatPercent}%)` : ""}</span>
                <span>৳ {vat.toLocaleString()}</span>
              </div>
            )}
            <div className="mt-2 flex justify-between border-t border-border pt-2 text-base font-semibold">
              <span>Net Payable</span>
              <span className="text-[oklch(0.34_0.15_265)]">৳ {netPayable.toLocaleString()}</span>
            </div>
            <div className="mt-2 flex justify-between"><span className="text-muted-foreground">Paid</span><span className="font-medium text-[var(--success)]">৳ {paid.toLocaleString()}</span></div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Due</span>
              <span className={`font-medium ${due > 0 ? "text-destructive" : "text-foreground"}`}>৳ {due.toLocaleString()}</span>
            </div>
            <div className="mt-6 text-center">
              {signature?.image ? (
                <img src={signature.image} alt="Signature" className="mx-auto max-h-14 object-contain" />
              ) : (
                <div className="h-10" />
              )}
              <div className="mx-auto w-48 border-t border-foreground/60" />
              <div className="mt-1 text-xs font-semibold">{signature?.name || "Authorised Signature"}</div>
              {signature?.designation && <div className="text-[11px] text-muted-foreground">{signature.designation}</div>}
            </div>
          </div>
        </div>

        {/* Amount in words — full width, below the totals */}
        <div className="mt-4 rounded-lg border border-border bg-muted/30 p-3 text-xs">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Net Payable in Words</div>
          <div className="mt-1 text-sm font-medium">{amountInWords(netPayable, "BDT")}</div>
        </div>

        {/* Previous transactions against this invoice */}
        <div className="mt-6">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Payment transactions ({invPayments.length})
          </div>
          <div className="mt-2 overflow-hidden rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead className="bg-muted/60 text-left text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">#</th>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Method</th>
                  <th className="px-3 py-2">Note</th>
                  <th className="px-3 py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {invPayments.length === 0 ? (
                  <tr><td colSpan={5} className="px-3 py-4 text-center text-muted-foreground">No payments yet.</td></tr>
                ) : (
                  invPayments.map((p, i) => (
                    <tr key={p.id} className="border-t border-border">
                      <td className="px-3 py-2 text-muted-foreground">{i + 1}</td>
                      <td className="px-3 py-2">{p.date}</td>
                      <td className="px-3 py-2">{p.method}{p.txn ? <span className="ml-1 font-mono text-[10px] text-muted-foreground">· {p.txn}</span> : null}</td>
                      <td className="px-3 py-2 text-muted-foreground">{p.note || "—"}</td>
                      <td className="px-3 py-2 text-right font-medium">৳ {(p.amount || 0).toLocaleString()}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Shareable QR — the same code and link that print on the invoice. */}
        <div className="mt-6 flex flex-col items-center gap-4 rounded-lg border border-border bg-muted/20 p-4 sm:flex-row">
          <div
            className="shrink-0 rounded-md bg-white p-1.5 shadow-sm [&>svg]:block [&>svg]:h-24 [&>svg]:w-24"
            dangerouslySetInnerHTML={{ __html: qrSVG(publicUrl, { size: 96, margin: 2, ecc: "M" }) }}
          />
          <div className="min-w-0 flex-1 text-center sm:text-left">
            <div className="text-sm font-semibold text-foreground">Customer copy</div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              The shop owner can scan this to open a read-only invoice with the live balance — no
              login required.
            </p>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
              <code className="max-w-full truncate rounded bg-background px-2 py-1 text-[10px] text-muted-foreground">
                {publicUrl}
              </code>
              <button
                onClick={copyLink}
                className="inline-flex items-center gap-1.5 rounded-md border border-input bg-background px-2.5 py-1 text-xs hover:bg-accent"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copied" : "Copy link"}
              </button>
            </div>
          </div>
        </div>

        <div className="mt-4 border-t border-dashed border-border pt-3 text-center text-[11px] text-muted-foreground">
          {company.invoiceFooter || `Thank you for your business · ${company.name}`}
        </div>
        <div className="mt-1 text-center text-[10px] text-muted-foreground/70">
          <a
            href="https://www.amcagency.org"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:underline"
          >
            www.amcagency.org
          </a>
        </div>
      </div>

      {/* Inline partial-payment system (not part of the printed invoice) */}
      {readOnly ? (
        <div className="mt-4 rounded-xl border bg-muted/30 px-4 py-3 text-sm text-muted-foreground print:hidden">
          Read-only view — recording payments is disabled while viewing as another user.
        </div>
      ) : due > 0 ? (
        <form onSubmit={submitPayment} className="mt-4 rounded-xl border border-border bg-muted/20 p-4 print:hidden">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground">
            <Wallet className="h-4 w-4" /> Record a payment
            <span className="ml-auto text-xs font-normal text-muted-foreground">Due ৳ {due.toLocaleString()}</span>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium">Amount <span className="text-destructive">*</span></span>
              <input
                type="number"
                min={1}
                max={maxForMethod || undefined}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder={`Up to ৳ ${maxForMethod.toLocaleString()}`}
                className="h-9 rounded-md border border-input bg-white px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium">Method</span>
              <select
                value={method}
                onChange={(e) => {
                  setMethod(e.target.value);
                  if (e.target.value !== "bKash") setTxn("");
                }}
                className="h-9 rounded-md border border-input bg-white px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
              >
                <option>Cash</option>
                <option>bKash</option>
                <option>Mobile</option>
                {cashback.balance > 0 && <option>Cashback</option>}
              </select>
              {cashback.balance > 0 && (
                <span className="text-[11px] text-muted-foreground">Cashback: ৳ {cashback.balance.toLocaleString()}</span>
              )}
            </label>
            {method === "bKash" ? (
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium">bKash Txn ID <span className="text-destructive">*</span></span>
                <input
                  value={txn}
                  onChange={(e) => setTxn(e.target.value)}
                  placeholder="e.g. BKS9F2QX10"
                  className="h-9 rounded-md border border-input bg-white px-3 text-sm font-mono uppercase outline-none focus:ring-2 focus:ring-ring"
                />
              </label>
            ) : (
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={() => setAmount(String(maxForMethod))}
                  className="h-9 rounded-md border border-input bg-white px-3 text-xs hover:bg-accent"
                >
                  Pay full {method === "Cashback" ? "available" : "due"} (৳ {maxForMethod.toLocaleString()})
                </button>
              </div>
            )}
          </div>
          <div className="mt-3 flex justify-end">
            <button type="submit" className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90">
              Record payment
            </button>
          </div>
        </form>
      ) : (
        <div className="mt-4 rounded-xl border border-[var(--success)]/40 bg-[color-mix(in_oklab,var(--success)_12%,transparent)] px-4 py-3 text-sm font-medium text-[var(--success)] print:hidden">
          Invoice fully paid ✓
        </div>
      )}
    </GlassModal>
  );
}
