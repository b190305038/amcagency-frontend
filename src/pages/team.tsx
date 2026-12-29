import { useEffect, useMemo, useState } from "react";
import { ChevronRight, Users, Mail, Home, Target as TargetIcon } from "lucide-react";
import { usePageTitle } from "@/lib/use-page-title";
import { AppShell, Pill } from "@/components/app-shell";
import { useAuth, roleLabel, type TeamMember } from "@/lib/auth";
import { apiFetch } from "@/lib/api";
import { TeamSalesDrilldown } from "@/components/team-sales-drilldown";

type TeamTargetRow = {
  id_no: string;
  own_target_value: number;
  team_target_value: number;
};

// DSM -> ASM -> ASE -> FSE drill-down: the signed-in user's direct reports
// show first (DSM sees their ASMs), and clicking one goes one level deeper
// into THAT person's own downline — never sideways into another branch, and
// never upward to the signed-in user's own manager, since `myTeam` only ever
// contains descendants (see GET /employees/team/, core/views.py).
export default function TeamPage() {
  usePageTitle("My Team — A.M.C. Agency");
  const { realUser, myTeam } = useAuth();

  // Path of (id_no, name) pairs drilled into so far — the breadcrumb trail.
  const [path, setPath] = useState<{ id: string; name: string }[]>([]);

  // Hierarchical target roll-up (ASE/FSE -> ASM -> DSM), keyed by id_no.
  // Assigned-target totals only — never mixed with actual sales achieved.
  const [targetTotals, setTargetTotals] = useState<Record<string, TeamTargetRow>>({});
  useEffect(() => {
    apiFetch<TeamTargetRow[]>("/targets/team-summary/")
      .then((rows) => setTargetTotals(Object.fromEntries(rows.map((r) => [r.id_no, r]))))
      .catch(() => setTargetTotals({}));
  }, [myTeam]);

  const byManager = useMemo(() => {
    const map = new Map<string, TeamMember[]>();
    for (const m of myTeam) {
      const key = m.reports_to || "";
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(m);
    }
    return map;
  }, [myTeam]);

  // Total descendants under a given person, for the "N people" count on
  // their card — counts their whole subtree, not just direct reports.
  const countDownline = (id: string): number => {
    const direct = byManager.get(id) || [];
    return direct.reduce((sum, m) => sum + 1 + countDownline(m.id_no), 0);
  };

  const currentManagerId = path.length > 0 ? path[path.length - 1].id : realUser?.id_number || "";
  const currentLevel = byManager.get(currentManagerId) || [];
  const myTotals = realUser?.id_number ? targetTotals[realUser.id_number] : undefined;

  return (
    <AppShell
      title="My Team"
      subtitle={
        `${myTeam.length} people in your downline, across all levels` +
        (myTotals && myTotals.team_target_value > 0
          ? ` · ৳ ${myTotals.team_target_value.toLocaleString()} divisional target`
          : "")
      }
    >
      {/* Sales roll-up for the user's authorised branch (Manager: whole company). */}
      <div className="mb-6">
        <TeamSalesDrilldown title="Team Sales" />
      </div>

      <h3 className="mb-2 text-sm font-semibold text-muted-foreground">Team Structure & Assigned Targets</h3>
      {/* Breadcrumb trail */}
      <div className="mb-4 flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
        <button
          onClick={() => setPath([])}
          className={`inline-flex items-center gap-1 rounded-md px-2 py-1 hover:bg-accent ${path.length === 0 ? "font-semibold text-foreground" : ""}`}
        >
          <Home className="size-3.5" /> {realUser?.name}
        </button>
        {path.map((p, i) => (
          <span key={p.id} className="flex items-center gap-1">
            <ChevronRight className="size-3.5" />
            <button
              onClick={() => setPath(path.slice(0, i + 1))}
              className={`rounded-md px-2 py-1 hover:bg-accent ${i === path.length - 1 ? "font-semibold text-foreground" : ""}`}
            >
              {p.name}
            </button>
          </span>
        ))}
      </div>

      {currentLevel.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-white/40 py-12 text-center text-sm text-muted-foreground">
          {path.length === 0
            ? "No one reports to you yet. Set \"Reports To\" on an employee from the HR page to build your team."
            : `${path[path.length - 1].name} has no one reporting to them.`}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {currentLevel.map((m) => {
            const sub = countDownline(m.id_no);
            const totals = targetTotals[m.id_no];
            return (
              <button
                key={m.id_no}
                onClick={() => sub > 0 && setPath([...path, { id: m.id_no, name: m.name }])}
                disabled={sub === 0}
                className={`flex items-center gap-3 rounded-xl border border-border bg-white/70 p-4 text-left shadow-sm transition ${
                  sub > 0 ? "hover:border-primary hover:shadow-md cursor-pointer" : "cursor-default opacity-90"
                }`}
              >
                <div className="grid size-11 shrink-0 place-items-center rounded-full gradient-primary text-primary-foreground font-semibold">
                  {m.name.slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{m.name}</div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <Mail className="size-3" />
                    <span className="truncate">{m.email}</span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <Pill tone="info">{roleLabel(m.designation)}</Pill>
                    {sub > 0 && (
                      <Pill tone="neutral">
                        <Users className="mr-1 inline size-3" /> {sub}
                      </Pill>
                    )}
                    {totals && totals.team_target_value > 0 && (
                      <Pill tone="success">
                        <TargetIcon className="mr-1 inline size-3" /> ৳ {totals.team_target_value.toLocaleString()}
                        {sub > 0 ? " team" : ""}
                      </Pill>
                    )}
                  </div>
                </div>
                {sub > 0 && <ChevronRight className="size-4 shrink-0 text-muted-foreground" />}
              </button>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
