// Public, read-only invoice — what a shop owner sees after scanning the QR
// code printed on their invoice.
//
// This page is deliberately outside the authenticated shell: no sidebar, no
// nav, no store hydration. It talks to one unauthenticated endpoint using the
// token from the URL, and renders only what the customer is already holding on
// paper. Keeping it self-contained means a scan never bounces a shop owner to a
// login screen they have no account for.
import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { Printer, ShieldCheck, AlertCircle, Loader2, Building2 } from "lucide-react";
import { apiPublicInvoice } from "@/lib/api";
import { amountInWords } from "@/lib/invoice-print";
import { usePageTitle } from "@/lib/use-page-title";
import { invoiceTotals } from "@/components/invoice-view";

type PublicLine = { sku: string; name: string; qty: number; price: number; unit_type?: string };

type PublicPayload = {
  invoice: {
    id: string;
    date: string;
    shop: string;
    sr: string;
    items: number;
    amount: number;
    gross?: number;
    discount?: number;
    vatPercent?: number;
    vat?: number;
    paid: number;
    due: number;
    payment: string;
    status: string;
    stage?: string;
    deliveredDate?: string;
    offer?: string;
    extraDiscountType?: string;
    extraDiscountValue?: number;
    signatureInfo?: { name: string; designation: string; image: string } | null;
    lines: PublicLine[];
  };
  shop: { name: string; owner?: string; address?: string; phone?: string };
  company: {
    name: string;
    tagline?: string;
    logo?: string;
    address?: string;
    phone?: string;
    email?: string;
    website?: string;
    currency?: string;
    vatBin?: string;
    invoiceFooter?: string;
  };
};

const money = (n: number) =>
  (Math.round((Number(n) || 0) * 100) / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export default function PublicInvoicePage() {
  const { id = "" } = useParams();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("t") || "";

  const [data, setData] = useState<PublicPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  usePageTitle(data ? `Invoice ${data.invoice.id}` : "Invoice");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    apiPublicInvoice(id, token)
      .then((payload) => {
        if (!cancelled) {
          setData(payload);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || "This invoice link is not valid.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, token]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted/30 px-4">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading invoice…
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted/30 px-4">
        <div className="max-w-sm rounded-2xl border border-border bg-card p-8 text-center shadow-soft">
          <AlertCircle className="mx-auto h-10 w-10 text-destructive" />
          <h1 className="mt-4 text-lg font-semibold text-foreground">Invoice unavailable</h1>
          <p className="mt-2 text-sm text-muted-foreground">{error}</p>
          <p className="mt-4 text-xs text-muted-foreground">
            Scan the QR code on your printed invoice again, or ask the agency for a fresh copy.
          </p>
        </div>
      </div>
    );
  }

  const { invoice, shop, company } = data;
  const currency = company.currency || "৳";
  const totals = invoiceTotals({ ...invoice, extraDiscountType: invoice.extraDiscountType ?? "" });

  const statusTone =
    invoice.status === "Paid"
      ? "border-[var(--success)] bg-[color-mix(in_oklab,var(--success)_14%,transparent)] text-[var(--success)]"
      : invoice.status === "Partial"
      ? "border-amber-500 bg-amber-500/10 text-amber-600"
      : "border-destructive bg-destructive/10 text-destructive";

  return (
    <div className="min-h-screen bg-muted/30 py-6 print:bg-white print:py-0">
      <div className="mx-auto max-w-3xl px-4 print:max-w-none print:px-0">
        {/* Trust banner — tells the customer what they're looking at. Not printed. */}
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-3 text-xs text-muted-foreground shadow-sm print:hidden">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--success)]" />
          <span>
            Official invoice from <span className="font-medium text-foreground">{company.name}</span>.
            Balances update automatically as payments are recorded.
          </span>
          <button
            onClick={() => window.print()}
            className="ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-md border border-input bg-background px-2.5 py-1.5 hover:bg-accent"
          >
            <Printer className="h-3.5 w-3.5" /> Print
          </button>
        </div>

        <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft print:rounded-none print:border-0 print:shadow-none">
          {/* Masthead — logo only, matching the printed invoice */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-foreground px-6 py-5">
            <div>
              {company.logo ? (
                <img src={company.logo} alt="" className="max-h-16 w-auto max-w-[180px] object-contain" />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-xl border-2 border-foreground">
                  <Building2 className="h-7 w-7" />
                </div>
              )}
              <div className="mt-2 space-y-0.5 text-[11px] leading-relaxed text-muted-foreground">
                {company.address && <div>{company.address}</div>}
                {company.phone && <div>{company.phone}</div>}
                {company.vatBin && <div>VAT / BIN: {company.vatBin}</div>}
              </div>
            </div>
            <div className="text-right">
              <div className="text-2xl font-bold uppercase tracking-[0.2em]">Invoice</div>
              <dl className="mt-2 space-y-0.5 text-xs">
                <div className="flex justify-end gap-3">
                  <dt className="text-muted-foreground">Invoice No</dt>
                  <dd className="font-mono font-semibold">{invoice.id}</dd>
                </div>
                <div className="flex justify-end gap-3">
                  <dt className="text-muted-foreground">Date</dt>
                  <dd className="font-semibold">{invoice.date}</dd>
                </div>
                <div className="flex justify-end gap-3">
                  <dt className="text-muted-foreground">Payment</dt>
                  <dd className="font-semibold">{invoice.payment}</dd>
                </div>
              </dl>
              <span
                className={`mt-2 inline-block rounded-full border px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider ${statusTone}`}
              >
                {invoice.status}
              </span>
            </div>
          </div>

          {/* Bill to */}
          <div className="px-6 py-4">
            <div className="text-[10px] font-semibold uppercase tracking-[0.15em] text-muted-foreground">
              Bill To
            </div>
            <div className="mt-1 text-base font-semibold">{shop.name}</div>
            <div className="mt-0.5 space-y-0.5 text-xs text-muted-foreground">
              {shop.owner && <div>Owner: {shop.owner}</div>}
              {shop.address && <div>{shop.address}</div>}
              {shop.phone && <div>{shop.phone}</div>}
              {invoice.sr && <div>Sale by: {invoice.sr}</div>}
            </div>
          </div>

          {/* Lines — scrolls sideways on a narrow phone rather than squashing */}
          <div className="crud-scroll overflow-x-auto px-6">
            <table className="w-full min-w-max text-sm">
              <thead>
                <tr className="border-y border-border text-left text-[10px] uppercase tracking-wider text-muted-foreground">
                  <th className="py-2 pr-3 font-semibold">#</th>
                  <th className="py-2 pr-3 font-semibold">Description</th>
                  <th className="py-2 pr-3 text-right font-semibold">Qty</th>
                  <th className="py-2 pr-3 text-right font-semibold">Unit Price</th>
                  <th className="py-2 text-right font-semibold">Amount</th>
                </tr>
              </thead>
              <tbody>
                {(totals.paidLines.length > 0
                  ? totals.paidLines
                  : invoice.lines.length > 0
                  ? []
                  : [
                      {
                        sku: "—",
                        name: `${invoice.items} item(s)`,
                        qty: invoice.items,
                        price: invoice.amount / Math.max(invoice.items, 1),
                      },
                    ]
                ).map((l, i) => (
                  <tr key={i} className="border-b border-border/60">
                    <td className="py-2.5 pr-3 text-muted-foreground">{i + 1}</td>
                    <td className="py-2.5 pr-3">
                      <div className="font-medium leading-tight">{l.name}</div>
                      {l.sku !== "—" && (
                        <div className="font-mono text-[10px] text-muted-foreground">{l.sku}</div>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-right">
                      {l.qty} <span className="text-[10px] text-muted-foreground">{l.unit_type === "Carton" ? "Carton(s)" : "PCS"}</span>
                    </td>
                    <td className="py-2.5 pr-3 text-right">{money(l.price)}</td>
                    <td className="py-2.5 text-right font-medium">{money(l.qty * l.price)}</td>
                  </tr>
                ))}
                {totals.freeLines.length > 0 && (
                  <tr className="border-b border-border/60 bg-emerald-50/60">
                    <td colSpan={5} className="py-1.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-700">
                      Free products (offer) — not charged
                    </td>
                  </tr>
                )}
                {totals.freeLines.map((l, i) => (
                  <tr key={`f${i}`} className="border-b border-border/60 text-emerald-800">
                    <td className="py-2.5 pr-3">{totals.paidLines.length + i + 1}</td>
                    <td className="py-2.5 pr-3"><div className="font-medium leading-tight">{l.name}</div></td>
                    <td className="py-2.5 pr-3 text-right">
                      {l.qty} <span className="text-[10px]">{l.unit_type === "Carton" ? "Carton(s)" : "PCS"}</span>
                    </td>
                    <td className="py-2.5 pr-3 text-right font-semibold">FREE</td>
                    <td className="py-2.5 text-right">0.00</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Totals */}
          <div className="flex justify-end px-6 py-4">
            <dl className="w-full max-w-xs space-y-1 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Grand Total</dt>
                <dd>{currency} {money(totals.grandTotal)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">{totals.discountLabel}</dt>
                <dd>{totals.discount > 0 ? "− " : ""}{currency} {money(totals.discount)}</dd>
              </div>
              {totals.vat > 0 && (
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">VAT{totals.vatPercent ? ` (${totals.vatPercent}%)` : ""}</dt>
                  <dd>{currency} {money(totals.vat)}</dd>
                </div>
              )}
              <div className="flex justify-between border-t border-border pt-2 text-base font-bold">
                <dt>Net Payable</dt>
                <dd>{currency} {money(totals.netPayable)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Paid</dt>
                <dd className="font-medium text-[var(--success)]">{currency} {money(invoice.paid)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Due</dt>
                <dd className={`font-semibold ${invoice.due > 0 ? "text-destructive" : ""}`}>
                  {currency} {money(invoice.due)}
                </dd>
              </div>
            </dl>
          </div>

          <div className="border-t border-border px-6 py-3 text-xs">
            <span className="text-muted-foreground">Net payable in words: </span>
            <span className="font-medium">{amountInWords(totals.netPayable, "BDT")}</span>
          </div>

          {invoice.signatureInfo && (
            <div className="flex justify-end px-6 py-4">
              <div className="text-center">
                {invoice.signatureInfo.image && (
                  <img src={invoice.signatureInfo.image} alt="Signature" className="mx-auto max-h-14 object-contain" />
                )}
                <div className="mx-auto w-44 border-t border-foreground/60" />
                <div className="mt-1 text-xs font-semibold">{invoice.signatureInfo.name}</div>
                {invoice.signatureInfo.designation && (
                  <div className="text-[11px] text-muted-foreground">{invoice.signatureInfo.designation}</div>
                )}
              </div>
            </div>
          )}

          <div className="border-t border-dashed border-border px-6 py-4 text-center text-[11px] text-muted-foreground">
            {company.invoiceFooter || `Thank you for your business · ${company.name}`}
          </div>
          <div className="px-6 pb-4 text-center text-[10px] text-muted-foreground/70">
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

        <p className="mt-4 text-center text-[11px] text-muted-foreground print:hidden">
          Questions about this invoice? Contact {company.name}
          {company.phone ? ` on ${company.phone}` : ""}.
        </p>
      </div>
    </div>
  );
}
