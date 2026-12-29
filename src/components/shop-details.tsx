import { useMemo, useState } from "react";
import { stageOf as stageOfOrder, stageTone, STAGE_LABEL } from "@/lib/workflow";
import { ArrowLeft, Phone, MapPin, User, Wallet, FileText, Gift, ThumbsUp, ThumbsDown, MessageSquarePlus } from "lucide-react";
import { AppShell, Card, StatCard, Pill, statusTone } from "./app-shell";
import { useCollection, COLLECTIONS } from "@/lib/store";
import { invoicePaidInfo, cashbackBalance } from "@/lib/finance";
import type { Shop, SalesOrder, Payment, CashbackTxn, ShopReview } from "@/lib/types";
import { PaymentModal, type PayableInvoice } from "./payment-modal";
import { ShopPaymentModal } from "./shop-payment-modal";
import { CashbackModal } from "./cashback-modal";
import { InvoiceView, type InvoiceData } from "./invoice-view";
import { useAuth } from "@/lib/auth";
import { localISO } from "@/lib/utils";

export function ShopDetails({ code, onBack }: { code: string; onBack: () => void }) {
  const { readOnly, can, user } = useAuth();
  const canTakePayment = !readOnly && can("write", "payments");
  const canReview = !readOnly && can("write", "shops");
  const shops = useCollection<Shop>(COLLECTIONS.shops.key, COLLECTIONS.shops.seed).data;
  const sales = useCollection<SalesOrder>(COLLECTIONS.sales.key, COLLECTIONS.sales.seed).data;
  const payments = useCollection<Payment>(COLLECTIONS.payments.key, COLLECTIONS.payments.seed).data;
  const cashbackTxns = useCollection<CashbackTxn>(COLLECTIONS.cashbackTxns.key, COLLECTIONS.cashbackTxns.seed).data;
  const reviewsCol = useCollection<ShopReview>(COLLECTIONS.shopReviews.key, COLLECTIONS.shopReviews.seed);

  const [paying, setPaying] = useState<PayableInvoice | null>(null);
  const [viewing, setViewing] = useState<InvoiceData | null>(null);
  const [receiving, setReceiving] = useState(false);
  const [cashbackOpen, setCashbackOpen] = useState(false);
  const [reviewSentiment, setReviewSentiment] = useState<"Positive" | "Negative">("Positive");
  const [reviewNote, setReviewNote] = useState("");

  const shop = shops.find((s) => s.code === code);

  const stageOf = (r: SalesOrder) => stageOfOrder(r);

  const reviews = useMemo(
    () => (shop ? reviewsCol.data.filter((r) => r.shop === shop.name) : []),
    [reviewsCol.data, shop],
  );
  const positiveCount = reviews.filter((r) => r.sentiment === "Positive").length;
  const negativeCount = reviews.filter((r) => r.sentiment === "Negative").length;

  const submitReview = () => {
    if (!shop) return;
    reviewsCol.add({
      shop: shop.name,
      date: localISO(),
      sentiment: reviewSentiment,
      note: reviewNote.trim(),
      author: user?.name || "",
    } as ShopReview);
    setReviewNote("");
    setReviewSentiment("Positive");
  };

  const invoices = useMemo(
    () => (shop ? sales.filter((s) => s.shop === shop.name) : []),
    [sales, shop],
  );
  // Unified, serially-numbered statement: invoices, payments and cashback earned in date
  // order, with a running outstanding-due balance. (Redeemed cashback already appears as a
  // "Payment · Cashback" row, so only Earned cashback is listed here to avoid double counting.)
  const transactions = useMemo(() => {
    if (!shop) return [] as Array<{
      sl: number; date: string; kind: string; ref: string; amount: number;
      dir: "invoice" | "payment" | "earn"; due: number;
    }>;
    type Entry = { date: string; w: number; kind: string; ref: string; amount: number; dir: "invoice" | "payment" | "earn" };
    const list: Entry[] = [];
    for (const inv of invoices)
      list.push({ date: inv.date, w: 0, kind: "Invoice", ref: inv.id, amount: inv.amount || 0, dir: "invoice" });
    for (const p of payments.filter((p) => p.shop === shop.name))
      list.push({ date: p.date, w: 2, kind: `Payment · ${p.method}`, ref: p.invoiceId, amount: p.amount || 0, dir: "payment" });
    for (const t of cashbackTxns.filter((t) => t.shop === shop.name && t.type === "Earned"))
      list.push({ date: t.date, w: 1, kind: "Cashback Earned", ref: t.offer || t.invoiceId || "—", amount: t.amount || 0, dir: "earn" });
    list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.w - b.w));
    let due = 0;
    return list.map((t, i) => {
      if (t.dir === "invoice") due += t.amount;
      else if (t.dir === "payment") due = Math.max(due - t.amount, 0);
      return { sl: i + 1, date: t.date, kind: t.kind, ref: t.ref, amount: t.amount, dir: t.dir, due };
    });
  }, [shop, invoices, payments, cashbackTxns]);

  const cb = shop ? cashbackBalance(cashbackTxns, shop.name) : { earned: 0, redeemed: 0, balance: 0 };
  const totalInvoiced = invoices.reduce((s, r) => s + (r.amount || 0), 0);
  const totalDue = invoices.reduce((s, r) => s + invoicePaidInfo(r, payments).due, 0);
  const totalPaid = totalInvoiced - totalDue;

  if (!shop) {
    return (
      <AppShell title="Dealer not found" actions={<BackButton onBack={onBack} />}>
        <Card>
          <p className="text-sm text-muted-foreground">No dealer matches code “{code}”.</p>
        </Card>
      </AppShell>
    );
  }

  return (
    <AppShell
      title={shop.name}
      subtitle={`${shop.code} · ${shop.category} · ${shop.area}`}
      actions={
        <>
          {totalDue > 0 && canTakePayment && (
            <button
              onClick={() => setReceiving(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground shadow-[var(--shadow-elegant)] hover:opacity-90"
            >
              <Wallet className="h-4 w-4" /> Receive payment
            </button>
          )}
          <BackButton onBack={onBack} />
        </>
      }
    >
      {/* KPIs */}
      <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard label="Total Invoiced" value={`৳ ${totalInvoiced.toLocaleString()}`} />
        <StatCard label="Collected" value={`৳ ${totalPaid.toLocaleString()}`} tone="success" />
        <StatCard label="Outstanding Due" value={`৳ ${totalDue.toLocaleString()}`} tone="danger" />
        <StatCard label="Cashback Balance" value={`৳ ${cb.balance.toLocaleString()}`} tone="warning" />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Dealer info + contact */}
        <Card title="Dealer information" className="lg:col-span-1">
          <dl className="space-y-2.5 text-sm">
            <Row icon={<User className="h-4 w-4" />} label="Owner" value={shop.owner} />
            <Row icon={<Phone className="h-4 w-4" />} label="Number" value={shop.contact_number || "—"} />
            <Row icon={<MapPin className="h-4 w-4" />} label="Address" value={shop.address || "—"} />
            <Row label="Area / Territory" value={`${shop.area} · ${shop.territory}`} />
            <Row label="ASE Code" value={(shop as any).ase || "—"} />
            <Row label="ASE Name (Assigned)" value={shop.ase_name || "—"} />
            <Row label="Credit Limit" value={`৳ ${(shop.credit || 0).toLocaleString()}`} />
            <Row label="Current Due" value={`৳ ${totalDue.toLocaleString()}`} />
          </dl>
        </Card>

        {/* Cashback summary */}
        <Card
          title="Offer / Cashback summary"
          className="lg:col-span-2"
          action={
            <button
              onClick={() => setCashbackOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-input bg-background px-2.5 py-1.5 text-xs font-medium hover:bg-accent"
            >
              <Gift className="h-3.5 w-3.5" /> Process / history
            </button>
          }
        >
          <div className="grid grid-cols-3 gap-3">
            <Mini label="Total Earned" value={`৳ ${cb.earned.toLocaleString()}`} tone="text-[var(--success)]" />
            <Mini label="Used / Adjusted" value={`৳ ${cb.redeemed.toLocaleString()}`} tone="text-[oklch(0.45_0.18_260)]" />
            <Mini label="Remaining" value={`৳ ${cb.balance.toLocaleString()}`} tone="text-foreground" />
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Use <strong>Process / history</strong> to credit or adjust cashback and view the full log.
          </p>
        </Card>
      </div>

      {/* Complete order history */}
      <Card title={`Order History (${invoices.length})`} className="mt-4">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr className="border-b border-border">
                <th className="py-2 pr-3">Invoice #</th>
                <th className="py-2 pr-3">Date</th>
                <th className="py-2 pr-3">Stage</th>
                <th className="py-2 pr-3 text-right">Amount</th>
                <th className="py-2 pr-3 text-right">Paid</th>
                <th className="py-2 pr-3 text-right">Due</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {invoices.length === 0 ? (
                <tr><td colSpan={8} className="py-8 text-center text-muted-foreground">No orders for this dealer yet.</td></tr>
              ) : (
                invoices.map((r) => {
                  const info = invoicePaidInfo(r, payments);
                  return (
                    <tr key={r.id} className="border-b border-border/60 hover:bg-muted/40">
                      <td className="py-3 pr-3 font-mono text-xs">{r.id}</td>
                      <td className="py-3 pr-3">{r.date}</td>
                      <td className="py-3 pr-3">
                        <Pill tone={stageTone(stageOf(r))}>{STAGE_LABEL[stageOf(r)]}</Pill>
                      </td>
                      <td className="py-3 pr-3 text-right font-medium">৳ {(r.amount || 0).toLocaleString()}</td>
                      <td className="py-3 pr-3 text-right text-[var(--success)]">৳ {info.paid.toLocaleString()}</td>
                      <td className={`py-3 pr-3 text-right ${info.due > 0 ? "text-destructive" : "text-muted-foreground"}`}>৳ {info.due.toLocaleString()}</td>
                      <td className="py-3 pr-3"><Pill tone={statusTone(info.status)}>{info.status}</Pill></td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => setViewing({ id: r.id, date: r.date, shop: r.shop, sr: r.sr, amount: r.amount, paid: info.paid, due: info.due, items: r.items, payment: r.payment, status: info.status, bkashTxn: r.bkashTxn, offer: r.offer, lines: r.lines, publicToken: r.publicToken })}
                            className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                            title="View invoice"
                            aria-label="View invoice"
                          >
                            <FileText className="h-3.5 w-3.5" />
                          </button>
                          {info.due > 0 && canTakePayment && (
                            <button
                              onClick={() => setPaying({ id: r.id, shop: r.shop, amount: r.amount })}
                              className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-[var(--success)]"
                              title="Record payment"
                              aria-label="Record payment"
                            >
                              <Wallet className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Unified serial statement of all transactions */}
      <Card title={`All transactions (${transactions.length})`} className="mt-4">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr className="border-b border-border">
                <th className="py-2 pr-3">#</th>
                <th className="py-2 pr-3">Date</th>
                <th className="py-2 pr-3">Transaction</th>
                <th className="py-2 pr-3">Reference</th>
                <th className="py-2 pr-3 text-right">Amount</th>
                <th className="py-2 text-right">Due Balance</th>
              </tr>
            </thead>
            <tbody>
              {transactions.length === 0 ? (
                <tr><td colSpan={6} className="py-8 text-center text-muted-foreground">No transactions yet.</td></tr>
              ) : (
                transactions.map((t) => (
                  <tr key={`${t.dir}-${t.sl}`} className="border-b border-border/60 hover:bg-muted/40">
                    <td className="py-2.5 pr-3 text-muted-foreground">{t.sl}</td>
                    <td className="py-2.5 pr-3">{t.date}</td>
                    <td className="py-2.5 pr-3">
                      <Pill tone={t.dir === "invoice" ? "neutral" : t.dir === "payment" ? "success" : "info"}>{t.kind}</Pill>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-xs">{t.ref}</td>
                    <td
                      className={
                        "py-2.5 pr-3 text-right font-medium " +
                        (t.dir === "payment"
                          ? "text-[var(--success)]"
                          : t.dir === "earn"
                          ? "text-[oklch(0.45_0.18_260)]"
                          : "text-foreground")
                      }
                    >
                      {t.dir === "payment" ? "− " : t.dir === "earn" ? "+ " : ""}৳ {t.amount.toLocaleString()}
                    </td>
                    <td className="py-2.5 text-right text-muted-foreground">
                      {t.dir === "earn" ? "—" : `৳ ${t.due.toLocaleString()}`}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Customer reviews */}
      <Card
        title={`Customer Review (${reviews.length})`}
        className="mt-4"
        action={
          <span className="inline-flex items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1 text-[var(--success)]"><ThumbsUp className="h-3.5 w-3.5" /> {positiveCount}</span>
            <span className="inline-flex items-center gap-1 text-destructive"><ThumbsDown className="h-3.5 w-3.5" /> {negativeCount}</span>
          </span>
        }
      >
        {canReview && (
          <div className="mb-4 rounded-lg border border-border bg-muted/20 p-3">
            <div className="mb-2 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setReviewSentiment("Positive")}
                className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                  reviewSentiment === "Positive"
                    ? "border-[var(--success)] bg-[color-mix(in_oklab,var(--success)_14%,transparent)] text-[var(--success)]"
                    : "border-input bg-background text-muted-foreground hover:bg-accent"
                }`}
              >
                <ThumbsUp className="h-3.5 w-3.5" /> Positive
              </button>
              <button
                type="button"
                onClick={() => setReviewSentiment("Negative")}
                className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                  reviewSentiment === "Negative"
                    ? "border-destructive bg-destructive/10 text-destructive"
                    : "border-input bg-background text-muted-foreground hover:bg-accent"
                }`}
              >
                <ThumbsDown className="h-3.5 w-3.5" /> Negative
              </button>
            </div>
            <textarea
              value={reviewNote}
              onChange={(e) => setReviewNote(e.target.value)}
              rows={2}
              placeholder="Add a note about this customer (payment behaviour, cooperation, complaints…)"
              className="w-full rounded-md border border-input bg-white/80 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
            />
            <div className="mt-2 flex justify-end">
              <button
                type="button"
                onClick={submitReview}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90"
              >
                <MessageSquarePlus className="h-4 w-4" /> Add review
              </button>
            </div>
          </div>
        )}

        {reviews.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No reviews yet for this customer.</p>
        ) : (
          <ul className="space-y-2.5">
            {reviews.map((r, i) => (
              <li key={r.id ?? i} className="flex items-start gap-3 rounded-lg border border-border/60 bg-card p-3">
                <span
                  className={`mt-0.5 grid size-7 shrink-0 place-items-center rounded-full ${
                    r.sentiment === "Positive"
                      ? "bg-[color-mix(in_oklab,var(--success)_16%,transparent)] text-[var(--success)]"
                      : "bg-destructive/10 text-destructive"
                  }`}
                >
                  {r.sentiment === "Positive" ? <ThumbsUp className="h-3.5 w-3.5" /> : <ThumbsDown className="h-3.5 w-3.5" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-xs font-semibold ${r.sentiment === "Positive" ? "text-[var(--success)]" : "text-destructive"}`}>
                      {r.sentiment}
                    </span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">
                      {r.date}{r.author ? ` · ${r.author}` : ""}
                    </span>
                  </div>
                  {r.note && <p className="mt-0.5 text-sm text-foreground">{r.note}</p>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <PaymentModal open={paying !== null} onClose={() => setPaying(null)} invoice={paying} />
      <ShopPaymentModal open={receiving} onClose={() => setReceiving(false)} shop={shop.name} />
      <CashbackModal open={cashbackOpen} onClose={() => setCashbackOpen(false)} shop={shop.name} />
      <InvoiceView open={viewing !== null} onClose={() => setViewing(null)} invoice={viewing} />
    </AppShell>
  );
}

function BackButton({ onBack }: { onBack: () => void }) {
  return (
    <button
      onClick={onBack}
      className="inline-flex items-center gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm hover:bg-accent"
    >
      <ArrowLeft className="h-4 w-4" /> Back to dealers
    </button>
  );
}

function Row({ icon, label, value }: { icon?: React.ReactNode; label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-border/60 pb-2 last:border-0 last:pb-0">
      <dt className="flex items-center gap-1.5 text-muted-foreground">{icon}{label}</dt>
      <dd className="text-right font-medium text-foreground">{value}</dd>
    </div>
  );
}

function Mini({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="rounded-lg border border-border bg-muted/30 p-3">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className={`mt-0.5 text-lg font-semibold ${tone}`}>{value}</div>
    </div>
  );
}
