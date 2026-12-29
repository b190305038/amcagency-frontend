import { useNavigate, useSearchParams } from "react-router-dom";
import { usePageTitle } from "@/lib/use-page-title";
import { useEffect, useState } from "react";
import { Building2, Mail, Lock, Eye, EyeOff, ShieldCheck, LogIn, TrendingUp, Gift, Users, FileBarChart } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useCompany } from "@/lib/settings";
import { toast } from "sonner";

/** Company logo from Settings, falling back to the generic building glyph. */
function Logo({
  logo,
  name,
  className,
  iconClass,
}: {
  logo?: string;
  name: string;
  className: string;
  iconClass: string;
}) {
  if (logo) {
    return (
      <div className={`${className} overflow-hidden border bg-white grid place-items-center shadow-soft`}>
        <img src={logo} alt={name} className="size-full object-contain" />
      </div>
    );
  }
  return (
    <div className={`${className} gradient-primary grid place-items-center text-primary-foreground shadow-soft`}>
      <Building2 className={iconClass} />
    </div>
  );
}

const FEATURES = [
  { icon: TrendingUp, text: "Real-time sales & invoicing" },
  { icon: Gift, text: "Offers, cashback & dealer dues" },
  { icon: Users, text: "Attendance & field force" },
  { icon: FileBarChart, text: "Role-based reports & analytics" },
];

export default function LoginPage() {
  usePageTitle("Sign in - A.M.C. Agency");
  const company = useCompany();
  const { user, ready, login } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const showcase = [company.loginImage1, company.loginImage2].filter(Boolean);

  useEffect(() => {
    if (ready && user) navigate(searchParams.get("redirect") || "/", { replace: true });
  }, [user, ready, navigate, searchParams]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const res = await login(email, password);
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Welcome back");
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-background lg:grid lg:grid-cols-[1fr_1.05fr]">
      {/* Brand panel */}
      <section className="relative hidden flex-col justify-between overflow-hidden p-10 text-primary-foreground lg:flex">
        <div className="gradient-primary absolute inset-0" />
        {/* Decorative glow orbs */}
        <div className="pointer-events-none absolute -left-24 -top-24 size-80 rounded-full bg-white/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -right-16 size-96 rounded-full bg-white/10 blur-3xl" />
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              "linear-gradient(rgba(255,255,255,0.6) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.6) 1px, transparent 1px)",
            backgroundSize: "36px 36px",
          }}
        />

        <div className="relative z-10">
          <div className="flex items-center gap-3">
            <Logo className="size-11 rounded-xl" iconClass="size-6" name={company.name} logo={company.logo} />
            <div>
              <div className="text-lg font-semibold">{company.name}</div>
              <div className="text-xs uppercase tracking-wider text-primary-foreground/70">{company.tagline}</div>
            </div>
          </div>

          <div className="mt-14 max-w-md">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs backdrop-blur-sm">
              <span className="relative flex size-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--success)] opacity-75" />
                <span className="relative inline-flex size-2 rounded-full bg-[var(--success)]" />
              </span>
              Live sales monitoring
            </div>
            <h1 className="mt-5 text-4xl font-bold tracking-tight">
              Track every sale, offer, and dealer from one place.
            </h1>
            <p className="mt-4 text-sm leading-6 text-primary-foreground/80">
              A single, real-time system for your whole team — from field officer to owner.
            </p>

            <ul className="mt-8 space-y-3">
              {FEATURES.map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-center gap-3 text-sm">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white/10 backdrop-blur-sm">
                    <Icon className="size-4" />
                  </span>
                  {text}
                </li>
              ))}
            </ul>
          </div>

          {/* Showcase images - managed in Settings > Company */}
          {showcase.length > 0 && (
            <div className={`mt-10 grid gap-4 max-w-md ${showcase.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
              {showcase.map((src, i) => (
                <div
                  key={i}
                  className="aspect-[4/3] overflow-hidden rounded-xl border border-white/20 bg-white/5 shadow-soft"
                >
                  <img
                    src={src}
                    alt={`${company.name} showcase ${i + 1}`}
                    className="size-full object-cover"
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="relative z-10 flex items-center gap-2 text-xs text-primary-foreground/70">
          <ShieldCheck className="size-4" />
          Secured with role-based access for every account
        </div>
      </section>

      {/* Login form */}
      <main className="relative flex min-h-screen items-center justify-center p-4 md:p-8">
        {/* Soft background glows for the form side too, visible on mobile as the only panel */}
        <div className="pointer-events-none absolute -left-20 top-10 size-72 rounded-full bg-[var(--primary)]/5 blur-3xl" />
        <div className="pointer-events-none absolute bottom-0 right-0 size-72 rounded-full bg-[var(--info)]/10 blur-3xl" />

        <div className="relative w-full max-w-sm">
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <Logo className="size-10 rounded-xl" iconClass="size-5" name={company.name} logo={company.logo} />
            <div>
              <div className="font-semibold">{company.name}</div>
              <div className="text-xs text-muted-foreground">{company.tagline}</div>
            </div>
          </div>

          <form
            onSubmit={submit}
            className="glass-card rounded-3xl border p-6 shadow-elegant sm:p-7"
          >
            <div className="mb-6 flex items-center gap-3">
              <div className="grid size-11 shrink-0 place-items-center rounded-xl gradient-primary text-primary-foreground shadow-soft">
                <LogIn className="size-5" />
              </div>
              <div>
                <h2 className="text-lg font-semibold">Welcome back</h2>
                <p className="text-xs text-muted-foreground">Sign in to continue to your dashboard.</p>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <label className="text-xs font-medium text-muted-foreground">Email</label>
                <div className="relative mt-1.5">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    autoComplete="email"
                    className="h-11 w-full rounded-lg border border-input bg-background pl-9 pr-3 text-sm outline-none transition-shadow focus:ring-2 focus:ring-ring"
                    required
                  />
                </div>
              </div>

              <div>
                {/* No "Forgot password?" link here on purpose — self-service
                    reset is Super Admin-only (backend-enforced in
                    accounts/views.py). Everyone else gets their password
                    reset by a Super Admin from HR > Employees. */}
                <label className="text-xs font-medium text-muted-foreground">Password</label>
                <div className="relative mt-1.5">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                    className="h-11 w-full rounded-lg border border-input bg-background pl-9 pr-10 text-sm outline-none transition-shadow focus:ring-2 focus:ring-ring"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    tabIndex={-1}
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>

              <label className="flex select-none items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  className="size-3.5 rounded border-input accent-[var(--primary)]"
                />
                Keep me signed in on this device
              </label>

              <button
                type="submit"
                disabled={busy}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary text-sm font-medium text-primary-foreground shadow-elegant transition-all hover:-translate-y-0.5 hover:opacity-90 disabled:translate-y-0 disabled:opacity-60"
              >
                {busy ? (
                  "Signing in..."
                ) : (
                  <>
                    <LogIn className="size-4" /> Sign in
                  </>
                )}
              </button>
            </div>
          </form>

          <div className="mt-5 flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
            <ShieldCheck className="size-3.5" />
            Role-based access · {company.name}
          </div>
          <div className="mt-2 text-center text-[11px] text-muted-foreground/70">
            <a
              href="https://www.sharafiorbittech.com"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:underline"
            >
              www.sharafiorbittech.com
            </a>
          </div>
        </div>
      </main>
    </div>
  );
}
