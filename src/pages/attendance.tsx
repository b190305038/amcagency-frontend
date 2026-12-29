import { Clock, UserX, LogOut as EarlyOutIcon } from "lucide-react";
import { usePageTitle } from "@/lib/use-page-title";
import { useMemo, useState } from "react";
import { LogIn, LogOut, MapPin, Loader2, ShieldCheck, UserCheck } from "lucide-react";
import { AppShell, Card, StatCard } from "@/components/app-shell";
import { CrudTable, type FieldDef } from "@/components/crud-table";
import { DateRangeFilter, inDateRange } from "@/components/date-range-filter";
import { useAnalyticsDetail, AnalyticsDetailModal } from "@/components/analytics-detail";
import { useCollection, COLLECTIONS, rehydrate } from "@/lib/store";
import { useAuth, roleLabel, isApprover } from "@/lib/auth";
import { useCompany } from "@/lib/settings";
import { apiFetch } from "@/lib/api";
import { distinct, localISO } from "@/lib/utils";
import { evaluateShift, formatMinutes, shiftWindow, statusTone, to12Hour, LEAVE_QUOTA, leaveEligibleFrom } from "@/lib/attendance";
import { toast } from "sonner";

const today = () => localISO();

export default function AttendancePage() {
  usePageTitle("Attendance — A.M.C. Agency");
  const { user, readOnly, myTeam } = useAuth();
  const { data, add, update, remove } = useCollection<any>(COLLECTIONS.attendance.key, COLLECTIONS.attendance.seed);
  const [busy, setBusy] = useState<"in" | "out" | null>(null);

  // The shift window (10:05 AM – 7:00 PM by default) comes from Settings, so
  // the office can change it without a redeploy.
  const company = useCompany();
  const shift = useMemo(() => shiftWindow(company), [company]);

  // Manager and HR see the whole company (HR runs attendance for everyone,
  // not just a sales downline). Anyone else with a downline (DSM/ASM/ASE,
  // once HR has set "Reports To" for their team on the HR page) sees their
  // own row plus their team's. Everyone else — FSE and anyone with no team
  // configured yet — sees only their own attendance.
  const seesWholeCompany = isApprover(user?.role) || user?.role === "HR";
  const teamEmails = useMemo(() => new Set(myTeam.map((t) => t.email)), [myTeam]);
  const canSeeTeam = teamEmails.size > 0;
  const canSeeAll = seesWholeCompany || canSeeTeam;

  const isMine = (d: any) => d.email === user?.email || d.name === user?.name;
  const isTeam = (d: any) => Boolean(d.email) && teamEmails.has(d.email);
  const scoped = useMemo(() => {
    if (seesWholeCompany) return data;
    if (canSeeTeam) return data.filter((d) => isMine(d) || isTeam(d));
    return data.filter(isMine);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, seesWholeCompany, canSeeTeam, teamEmails, user?.email, user?.name]);

  // Date range for the roster below — defaults to today, matching the roster
  // stat cards, but can be widened to review any past day(s).
  const today_ = today();
  const [dateFrom, setDateFrom] = useState(today_);
  const [dateTo, setDateTo] = useState(today_);
  const isDefaultRange = dateFrom === today_ && dateTo === today_;
  // Filter the roster down to one employee (by name — Attendance rows carry
  // a name/email snapshot, not an Employee FK) — useful once the list spans
  // more than a handful of people or several days.
  const [employeeFilter, setEmployeeFilter] = useState("");
  const employeeFilterOptions = useMemo(
    () => Array.from(new Set(scoped.map((d) => d.name).filter(Boolean))).sort(),
    [scoped],
  );
  const visible = useMemo(
    () =>
      scoped
        .filter((d) => inDateRange(d.date, dateFrom, dateTo))
        .filter((d) => !employeeFilter || d.name === employeeFilter),
    [scoped, dateFrom, dateTo, employeeFilter],
  );
  // Map each visible row back to its index in the full collection (for update/delete).
  const indexMap = useMemo(() => visible.map((row) => data.indexOf(row)), [visible, data]);

  // Manual attendance entry picks a real employee from the HR directory —
  // the separate Salesman table used to back this and is usually empty,
  // which left these selects with zero options (same bug class already
  // fixed on Dealers/Targets).
  const employeesAll = useCollection<any>(COLLECTIONS.employees.key, COLLECTIONS.employees.seed).data;

  const fields: FieldDef[] = useMemo(
    () => [
      { key: "date", label: "Date", type: "date" },
      { key: "id", label: "Employee ID", type: "select", options: distinct(employeesAll, "id_no"), required: true },
      { key: "name", label: "Name", type: "select", options: distinct(employeesAll, "name"), required: true },
      {
        key: "in",
        label: "Check In",
        placeholder: "10:05",
        hint: `On time is ${to12Hour(shift.start)} or earlier.`,
        render: (v) => <span className="font-mono">{v ? to12Hour(v) : "—"}</span>,
      },
      {
        key: "out",
        label: "Check Out",
        placeholder: "19:00",
        hint: `A full shift ends at ${to12Hour(shift.end)}.`,
        render: (v) => <span className="font-mono">{v ? to12Hour(v) : "—"}</span>,
      },
      {
        key: "status",
        label: "Status",
        type: "select",
        // Present / Late Present / Early Out are derived from the punch times by
        // the server; the manual options are the ones a human genuinely decides.
        options: ["Present", "Late Present", "Early Out", "Absent", "On Field", "Casual Leave", "Sick Leave"],
        required: true,
        hint: "Present, Late Present and Early Out are set automatically from the check-in / check-out times. Casual (10/yr) and Sick (14/yr) Leave open up 6 months after joining.",
        render: (v) => (
          <span
            className={`inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusTone(
              String(v),
            )}`}
          >
            {String(v || "—")}
          </span>
        ),
      },
      {
        key: "lateMinutes",
        label: "Late By",
        auto: true, // server-derived
        render: (v) => (
          <span className={Number(v) > 0 ? "font-medium text-amber-600" : "text-muted-foreground"}>
            {formatMinutes(Number(v))}
          </span>
        ),
      },
      {
        key: "earlyMinutes",
        label: "Left Early By",
        auto: true, // server-derived
        render: (v) => (
          <span className={Number(v) > 0 ? "font-medium text-orange-600" : "text-muted-foreground"}>
            {formatMinutes(Number(v))}
          </span>
        ),
      },
    ],
    [employeesAll, shift.start, shift.end],
  );

  // Stable match for "my row, today" — matched by fields (NOT object reference), because the
  // store re-parses rows on every read so references differ between renders/writes.
  const mineToday = (d: any) => d.date === today_ && (d.email === user?.email || d.name === user?.name);
  const myToday = useMemo(
    () => data.find(mineToday),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, user?.email, user?.name, today_],
  );

  // Yearly leave balance — Casual (10/yr) and Sick (14/yr), only usable from
  // 6 months after joining. Computed client-side from the already-loaded
  // attendance rows; the server enforces the same rule on write.
  const myJoiningDate = useMemo(
    () => employeesAll.find((e: any) => e.email === user?.email)?.joining_date,
    [employeesAll, user?.email],
  );
  const leaveEligibleDate = useMemo(() => leaveEligibleFrom(myJoiningDate), [myJoiningDate]);
  const thisYear = new Date().getFullYear();
  const myLeaveUsed = useMemo(() => {
    const mine = data.filter((d: any) => d.email === user?.email && String(d.date || "").startsWith(String(thisYear)));
    const used: Record<string, number> = {};
    for (const t of Object.keys(LEAVE_QUOTA)) used[t] = mine.filter((d: any) => d.status === t).length;
    return used;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, user?.email, thisYear]);
  const isLeaveEligible = !leaveEligibleDate || today_ >= leaveEligibleDate;

  // Roster counts for the selected date range (defaults to today — "on duty"
  // means anyone who actually showed up, however they were classified).
  // These previously counted every attendance row ever recorded, mislabeled
  // as "Today" in the subtitle below — now scoped to the selected range.
  const counts = useMemo(() => {
    const by = (s: string) => visible.filter((d) => d.status === s);
    const late = by("Late Present");
    return {
      // Total Present = Present + Late Present — arriving late still counts
      // as present for the day, it's just flagged separately below.
      present: [...by("Present"), ...late],
      late,
      earlyOut: by("Early Out"),
      onField: by("On Field"),
      absent: by("Absent"),
      onDuty: visible.filter((d) =>
        ["Present", "Late Present", "Early Out", "On Field"].includes(d.status),
      ),
    };
  }, [visible]);

  const analytics = useAnalyticsDetail();
  const attendanceColumns = [
    { key: "date", label: "Date" },
    { key: "name", label: "Name" },
    { key: "id", label: "Employee ID" },
    { key: "in", label: "In", render: (r: any) => r.in || "—" },
    { key: "out", label: "Out", render: (r: any) => r.out || "—" },
    { key: "status", label: "Status" },
  ];

  const checkedIn = Boolean(myToday?.in);
  const checkedOut = Boolean(myToday?.out);

  // My own verdict for today, shown live on the card.
  const myVerdict = useMemo(
    () => evaluateShift(myToday?.in, myToday?.out, shift, myToday?.status),
    [myToday?.in, myToday?.out, myToday?.status, shift],
  );

  // Check In — the punch time is stamped by the SERVER's own clock (see
  // POST /attendance/check-in/), never read from the device — changing a
  // phone's date/time can't backdate a punch into "on time" or fabricate a
  // day that wasn't worked. Device location is no longer captured or
  // required for a punch to count.
  const handleCheckIn = async () => {
    if (!user || checkedIn) return;
    setBusy("in");
    try {
      const row = await apiFetch<{ in: string; lateMinutes: number }>("/attendance/check-in/", { method: "POST" });
      toast[row.lateMinutes > 0 ? "warning" : "success"](
        row.lateMinutes > 0
          ? `Checked in at ${to12Hour(row.in)} — ${formatMinutes(row.lateMinutes)} late`
          : `Checked in at ${to12Hour(row.in)}`,
      );
      await rehydrate(COLLECTIONS.attendance.key);
    } catch (e: any) {
      toast.error(e?.data?.detail || "Couldn't check in.");
    }
    setBusy(null);
  };

  // Check Out — same server-clock rule as Check In above.
  const handleCheckOut = async () => {
    if (!user || !checkedIn || checkedOut || !myToday) return;
    setBusy("out");
    try {
      const row = await apiFetch<{ out: string; earlyMinutes: number }>("/attendance/check-out/", { method: "POST" });
      toast[row.earlyMinutes > 0 ? "warning" : "success"](
        row.earlyMinutes > 0
          ? `Checked out at ${to12Hour(row.out)} — ${formatMinutes(row.earlyMinutes)} before shift end`
          : `Checked out at ${to12Hour(row.out)}`,
      );
      await rehydrate(COLLECTIONS.attendance.key);
    } catch (e: any) {
      toast.error(e?.data?.detail || "Couldn't check out.");
    }
    setBusy(null);
  };

  return (
    <AppShell
      title="Attendance"
      subtitle={
        canSeeAll
          ? `${isDefaultRange ? "Today" : `${dateFrom || "…"} – ${dateTo || "…"}`} · ${counts.onDuty.length}/${visible.length} on duty · shift ${to12Hour(shift.start)}–${to12Hour(shift.end)}`
          : `Your attendance · shift ${to12Hour(shift.start)}–${to12Hour(shift.end)}`
      }
    >
      {/* Self check-in / check-out card */}
      <Card className="!p-6 mb-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-foreground">{user?.name}</span>
              {checkedIn && (
                <span
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusTone(
                    myVerdict.status,
                  )}`}
                >
                  {myVerdict.status}
                </span>
              )}
            </div>
            <div className="text-xs text-muted-foreground">{user ? roleLabel(user.role) : ""} · {today_}</div>
            <div className="mt-2 flex flex-wrap gap-4 text-xs">
              <span>
                In: <span className="font-mono font-medium text-foreground">{to12Hour(myToday?.in)}</span>
                {myVerdict.lateMinutes > 0 && (
                  <span className="ml-1 font-medium text-amber-600">
                    ({formatMinutes(myVerdict.lateMinutes)} late)
                  </span>
                )}
              </span>
              <span>
                Out: <span className="font-mono font-medium text-foreground">{to12Hour(myToday?.out)}</span>
                {myVerdict.earlyMinutes > 0 && (
                  <span className="ml-1 font-medium text-orange-600">
                    ({formatMinutes(myVerdict.earlyMinutes)} early)
                  </span>
                )}
              </span>
            </div>
          </div>

          {/* Two dedicated buttons */}
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              onClick={handleCheckIn}
              disabled={busy !== null || checkedIn || readOnly}
              className="inline-flex h-12 min-w-[150px] items-center justify-center gap-2 rounded-xl bg-[var(--success)] px-6 text-sm font-semibold text-white shadow-[var(--shadow-elegant)] hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy === "in" ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
              {checkedIn ? "Checked In ✓" : "Check In"}
            </button>
            <button
              onClick={handleCheckOut}
              disabled={busy !== null || !checkedIn || checkedOut || readOnly}
              className="inline-flex h-12 min-w-[150px] items-center justify-center gap-2 rounded-xl bg-destructive px-6 text-sm font-semibold text-white shadow-[var(--shadow-elegant)] hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy === "out" ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />}
              {checkedOut ? "Checked Out ✓" : "Check Out"}
            </button>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3 w-3" /> Check-in/out time is stamped by the server's clock — your device's
            date/time has no effect on it.
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3 w-3" /> Checking in after {to12Hour(shift.start)} counts as{" "}
            <b className="font-semibold text-amber-600">Late Present</b>; leaving before{" "}
            {to12Hour(shift.end)} counts as <b className="font-semibold text-orange-600">Early Out</b>.
          </span>
        </div>
      </Card>

      {/* Yearly leave balance — Casual/Sick, resets each calendar year */}
      <Card className="!p-5 mb-4">
        <div className="mb-2 text-sm font-semibold text-foreground">Leave Balance · {thisYear}</div>
        {!isLeaveEligible ? (
          <p className="text-xs text-muted-foreground">
            You become eligible for leave on <span className="font-medium text-foreground">{leaveEligibleDate}</span> (6 months after joining).
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-2">
            {Object.entries(LEAVE_QUOTA).map(([type, quota]) => {
              const used = myLeaveUsed[type] ?? 0;
              const remaining = Math.max(0, quota - used);
              return (
                <div key={type} className={`rounded-lg border px-3 py-2 ${statusTone(type)}`}>
                  <div className="text-xs font-medium">{type}</div>
                  <div className="text-lg font-semibold">{remaining} <span className="text-xs font-normal opacity-80">/ {quota} left</span></div>
                  <div className="text-[11px] opacity-70">{used} used this year</div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {canSeeAll ? (
        <>
          <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
            <StatCard
              icon={<UserCheck className="size-5" />}
              label="Total Present"
              value={counts.present.length}
              tone="success"
              hint="Present + Late Present — tap for details"
              onClick={() => analytics.open({ title: "Total Present", description: `${counts.present.length} record(s) — includes Late Present`, columns: attendanceColumns, rows: counts.present, filename: "attendance-present" })}
            />
            <StatCard
              icon={<Clock className="size-5" />}
              label="Late Present"
              value={counts.late.length}
              tone="warning"
              hint="Tap for details"
              onClick={() => analytics.open({ title: "Late Present", description: `${counts.late.length} record(s)`, columns: attendanceColumns, rows: counts.late, filename: "attendance-late" })}
            />
            <StatCard
              icon={<EarlyOutIcon className="size-5" />}
              label="Early Out"
              value={counts.earlyOut.length}
              tone="warning"
              hint="Tap for details"
              onClick={() => analytics.open({ title: "Early Out", description: `${counts.earlyOut.length} record(s)`, columns: attendanceColumns, rows: counts.earlyOut, filename: "attendance-early-out" })}
            />
            <StatCard
              icon={<MapPin className="size-5" />}
              label="On Field"
              value={counts.onField.length}
              hint="Tap for details"
              onClick={() => analytics.open({ title: "On Field", description: `${counts.onField.length} record(s)`, columns: attendanceColumns, rows: counts.onField, filename: "attendance-on-field" })}
            />
            <StatCard
              icon={<UserX className="size-5" />}
              label="Absent"
              value={counts.absent.length}
              tone="danger"
              hint="Tap for details"
              onClick={() => analytics.open({ title: "Absent", description: `${counts.absent.length} record(s)`, columns: attendanceColumns, rows: counts.absent, filename: "attendance-absent" })}
            />
          </div>

          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5" /> {seesWholeCompany ? "Admin view · full roster" : "Your team's roster"}
            </div>
            {canSeeAll && employeeFilterOptions.length > 1 && (
              <select
                value={employeeFilter}
                onChange={(e) => setEmployeeFilter(e.target.value)}
                className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                aria-label="Filter by employee"
              >
                <option value="">All employees</option>
                {employeeFilterOptions.map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
            )}
          </div>
          <DateRangeFilter
            dateFrom={dateFrom}
            dateTo={dateTo}
            onDateFromChange={setDateFrom}
            onDateToChange={setDateTo}
            hasFilter={!isDefaultRange}
            onClear={() => { setDateFrom(today_); setDateTo(today_); }}
            trailing={`${visible.length} of ${scoped.length} shown`}
          />
          <CrudTable
            module="attendance"
            rows={visible}
            fields={fields}
            onCreate={add}
            onUpdate={(localIdx, row) => update(indexMap[localIdx], row)}
            onDelete={(localIdx) => remove(indexMap[localIdx])}
            searchKeys={["id", "name", "status"]}
            deriveDraft={(_draft, key, value) => {
              // Picking either Employee ID or Name fills in the other two —
              // email especially, since hierarchy-based attendance scoping
              // (core/visibility.py AttendanceViewSet) matches on email.
              if (key === "id") {
                const e = employeesAll.find((emp: any) => emp.id_no === value);
                return e ? { name: e.name, email: e.email } : {};
              }
              if (key === "name") {
                const e = employeesAll.find((emp: any) => emp.name === value);
                return e ? { id: e.id_no, email: e.email } : {};
              }
              return {};
            }}
          />
        </>
      ) : (
        <>
          <div className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <UserCheck className="h-3.5 w-3.5" /> Showing your attendance records only
          </div>
          <DateRangeFilter
            dateFrom={dateFrom}
            dateTo={dateTo}
            onDateFromChange={setDateFrom}
            onDateToChange={setDateTo}
            hasFilter={!isDefaultRange}
            onClear={() => { setDateFrom(today_); setDateTo(today_); }}
            trailing={`${visible.length} of ${scoped.length} shown`}
          />
          <CrudTable
            module="attendance"
            rows={visible}
            fields={fields}
            onCreate={add}
            onUpdate={(localIdx, row) => update(indexMap[localIdx], row)}
            onDelete={(localIdx) => remove(indexMap[localIdx])}
            searchKeys={["id", "name", "status"]}
            hideNew
            emptyHint="No attendance yet — use Check In above to start your day."
          />
        </>
      )}
      <AnalyticsDetailModal detail={analytics.detail} onClose={analytics.close} />
    </AppShell>
  );
}
