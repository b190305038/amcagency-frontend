import { Link } from "react-router-dom";
import { useState } from "react";
import { KeyRound, ArrowLeft, MailCheck } from "lucide-react";
import { usePageTitle } from "@/lib/use-page-title";
import { useCompany } from "@/lib/settings";
import { apiRequestPasswordReset } from "@/lib/api";
import { toast } from "sonner";

export default function ForgotPasswordPage() {
  usePageTitle("Forgot password — A.M.C. Agency");
  const company = useCompany();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  // In DEBUG the backend returns the reset link so the flow works without SMTP.
  const [debugUrl, setDebugUrl] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const res = await apiRequestPasswordReset(email);
    setBusy(false);
    if (!res.ok) {
      toast.error(res.detail || "Something went wrong.");
      return;
    }
    setSent(true);
    setDebugUrl(res.debugUrl || null);
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4 md:p-8">
      <div className="w-full max-w-sm">
        <div className="rounded-2xl border bg-card p-5 shadow-soft">
          <div className="flex items-center gap-2 mb-5">
            <KeyRound className="size-5 text-primary" />
            <div>
              <h2 className="font-semibold">Forgot password</h2>
              <p className="text-xs text-muted-foreground">
                We'll email you a link to reset it.
              </p>
            </div>
          </div>

          {sent ? (
            <div className="space-y-4">
              <div className="flex items-start gap-2 rounded-lg border border-[var(--success)]/30 bg-[color-mix(in_oklab,var(--success)_10%,transparent)] p-3 text-sm">
                <MailCheck className="mt-0.5 size-4 shrink-0 text-[var(--success)]" />
                <span>
                  If <span className="font-medium">{email}</span> is registered, a reset link is on its way.
                  Check your inbox (and spam).
                </span>
              </div>
              {debugUrl && (
                <div className="rounded-lg border border-dashed border-input p-3 text-xs">
                  <div className="mb-1 font-medium text-muted-foreground">Dev mode — reset link:</div>
                  <Link to={debugUrl.replace(/^https?:\/\/[^/]+/, "")} className="break-all text-primary hover:underline">
                    {debugUrl}
                  </Link>
                </div>
              )}
              <Link to="/login" className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
                <ArrowLeft className="size-4" /> Back to sign in
              </Link>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-3">
              <div>
                <label className="text-xs font-medium">Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  autoComplete="email"
                  className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
                  required
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-primary text-sm font-medium text-primary-foreground shadow-soft hover:opacity-90 disabled:opacity-60"
              >
                {busy ? "Sending…" : "Send reset link"}
              </button>
              <Link to="/login" className="inline-flex items-center gap-1.5 pt-1 text-sm text-muted-foreground hover:text-foreground">
                <ArrowLeft className="size-4" /> Back to sign in
              </Link>
            </form>
          )}
        </div>
        <div className="mt-4 text-center text-xs text-muted-foreground">{company.name}</div>
      </div>
    </div>
  );
}
