import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useState } from "react";
import { LockKeyhole, ArrowLeft } from "lucide-react";
import { usePageTitle } from "@/lib/use-page-title";
import { useCompany } from "@/lib/settings";
import { apiConfirmPasswordReset } from "@/lib/api";
import { toast } from "sonner";

export default function ResetPasswordPage() {
  usePageTitle("Reset password — A.M.C. Agency");
  const company = useCompany();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const uid = searchParams.get("uid") || "";
  const token = searchParams.get("token") || "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);

  const badLink = !uid || !token;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 4) return toast.error("Password must be at least 4 characters.");
    if (password !== confirm) return toast.error("Passwords don't match.");
    setBusy(true);
    const res = await apiConfirmPasswordReset(uid, token, password);
    setBusy(false);
    if (!res.ok) {
      toast.error(res.detail || "Couldn't reset the password.");
      return;
    }
    toast.success(res.detail || "Password updated.");
    navigate("/login", { replace: true });
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4 md:p-8">
      <div className="w-full max-w-sm">
        <div className="rounded-2xl border bg-card p-5 shadow-soft">
          <div className="flex items-center gap-2 mb-5">
            <LockKeyhole className="size-5 text-primary" />
            <div>
              <h2 className="font-semibold">Set a new password</h2>
              <p className="text-xs text-muted-foreground">Choose a new password for your account.</p>
            </div>
          </div>

          {badLink ? (
            <div className="space-y-4">
              <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
                This reset link is missing information. Please request a new one.
              </div>
              <Link to="/forgot-password" className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
                <ArrowLeft className="size-4" /> Request a new link
              </Link>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-3">
              <div>
                <label className="text-xs font-medium">New password</label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 4 characters"
                  autoComplete="new-password"
                  className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
                  required
                />
              </div>
              <div>
                <label className="text-xs font-medium">Confirm password</label>
                <input
                  type="password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  placeholder="Re-enter password"
                  autoComplete="new-password"
                  className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
                  required
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-primary text-sm font-medium text-primary-foreground shadow-soft hover:opacity-90 disabled:opacity-60"
              >
                {busy ? "Updating…" : "Update password"}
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
