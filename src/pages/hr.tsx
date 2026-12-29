import { usePageTitle } from "@/lib/use-page-title";
import { useMemo, useState } from "react";
import { History, TrendingUp, Award, ShieldAlert, UserCheck } from "lucide-react";
import { AppShell, Card, StatCard } from "@/components/app-shell";
import { CrudTable, type FieldDef } from "@/components/crud-table";
import { GlassModal } from "@/components/glass-modal";
import { useCollection, COLLECTIONS } from "@/lib/store";
import { ImportExportBar } from "@/components/import-export-bar";
import { nextNumericId, localISO } from "@/lib/utils";
import { useAuth, roleLabel } from "@/lib/auth";

// Designation *is* the system role — an employee's designation controls
// what they can access app-wide (see accounts/permissions.py on the
// backend and PERMS in src/lib/auth.tsx on the frontend). There's no
// separate role to assign: setting this here is the whole story.
// "Manager" stays the stored value of Super Admin everywhere, and the
// Manager role is stored as "Sales Manager" (see roleLabel in lib/auth.tsx).
const DESIGNATIONS = [
  { value: "Manager", label: "Super Admin" },
  { value: "Admin", label: "Admin" },
  { value: "Sales Manager", label: "Manager" },
  "DSM",
  "ASM",
  "ASE",
  "FSE",
  "Support Staff",
  "Administrative",
  "Accountant",
  "Warehouse",
  "HR",
];

const PROMOTION_TYPES = ["Promotion", "Demotion", "Transfer", "Lateral Move"];
const REWARD_TYPES = ["Excellence Award", "Performance Bonus", "Recognition", "Incentive"];
const SEVERITY_LEVELS = ["Warning", "Suspension", "Fine", "Termination"];

export default function HRPage() {
  usePageTitle("Human Resources — A.M.C. Agency");
  const { realUser } = useAuth();
  // Only a Super Admin (Manager) may change a password. HR can still onboard
  // a new hire (setting their initial password), add employees, and view/edit
  // everything else — they just can't reset an existing login's password.
  const isSuperAdmin = realUser?.role === "Manager";
  const [activeTab, setActiveTab] = useState<"employees" | "attendance">("employees");

  // Employee collections
  const { data: employees, add: addEmployee, update: updateEmployee, remove: removeEmployee } = useCollection(
    COLLECTIONS.employees.key,
    COLLECTIONS.employees.seed
  );
  const { data: promotions, add: addPromotion, update: updatePromotion, remove: removePromotion } = useCollection(
    COLLECTIONS.promotionHistories.key,
    COLLECTIONS.promotionHistories.seed
  );
  const { data: rewards, add: addReward, update: updateReward, remove: removeReward } = useCollection(
    COLLECTIONS.employeeRewards.key,
    COLLECTIONS.employeeRewards.seed
  );
  const { data: punishments, add: addPunishment, update: updatePunishment, remove: removePunishment } = useCollection(
    COLLECTIONS.employeePunishments.key,
    COLLECTIONS.employeePunishments.seed
  );

  // Attendance collection
  const { data: attendance } = useCollection(COLLECTIONS.attendance.key, COLLECTIONS.attendance.seed);

  // New hires default to "Pending" (see newRowDefaults below) and stay out of
  // the main Employees Directory — and therefore out of every Admin view that
  // reads from it (Sales officer picker, attendance/team scoping) — until an
  // Admin activates them here. indexMap keeps edit/delete pointed at the right
  // row in the full (unfiltered) collection, same pattern as promotions/rewards below.
  const pendingEmployees = useMemo(() => employees.filter((e: any) => e.status === "Pending"), [employees]);
  const pendingIndexMap = useMemo(
    () => pendingEmployees.map((row: any) => employees.indexOf(row)),
    [pendingEmployees, employees],
  );
  const activeEmployees = useMemo(() => employees.filter((e: any) => e.status !== "Pending"), [employees]);
  const activeIndexMap = useMemo(
    () => activeEmployees.map((row: any) => employees.indexOf(row)),
    [activeEmployees, employees],
  );

  const [expandedEmployee, setExpandedEmployee] = useState<string | null>(null);
  const [expandedTab, setExpandedTab] = useState<"promotions" | "rewards" | "punishments">("promotions");

  // Employee Fields — this form also IS the login/role form: an Employee
  // record IS the login account (core.Employee is the Django auth model),
  // so email + password create or update it directly, and designation sets
  // what they can access. There's no separate Users & Roles screen/table.
  const employeeFields: FieldDef[] = useMemo(() => {
    return [
      { key: "id_no", label: "ID No.", required: true, hint: "Auto-suggested — overwrite it if this employee already has a company ID." },
      { key: "name", label: "Name", required: true },
      { key: "email", label: "Email", type: "email", required: true, hint: "Also this employee's login email" },
      {
        key: "password",
        label: "Password",
        type: "password",
        placeholder: "Required for a new employee",
        hint: "Required when creating a new employee. Only a Super Admin can change a password afterward.",
        // Anyone onboarding a new hire sets the initial password; changing an
        // existing login's password afterward is Super Admin-only — hidden
        // from HR (and enforced server-side either way).
        showInForm: (_draft, isEditing) => !isEditing || isSuperAdmin,
      },
      { key: "fathers_name", label: "Father's Name" },
      { key: "mothers_name", label: "Mother's Name" },
      {
        key: "designation",
        label: "Designation (= Role)",
        type: "select",
        options: DESIGNATIONS,
        required: true,
        hint: "Also this employee's system access role",
        render: (v: string) => roleLabel(v),
        // HR may set the designation when onboarding a new hire, but
        // changing an EXISTING employee's role afterward — a promotion,
        // demotion, or transfer — is Super Admin-only (enforced server-side
        // too). Hidden rather than merely disabled so HR never submits an
        // edit the server will reject.
        showInForm: (_draft, isEditing) => !isEditing || isSuperAdmin,
      },
      {
        key: "status",
        label: "Status",
        type: "select",
        options: ["Active", "Pending", "Inactive"],
        hint: "New hires start Pending — they can't be assigned a New Order until an Admin activates them.",
      },
      {
        key: "reports_to",
        label: "Reports To",
        type: "select",
        hidden: true,
        options: (draft) =>
          employees
            .filter((e: any) => e.id_no !== draft.id_no)
            .map((e: any) => ({ value: e.id_no, label: `${e.name} (${roleLabel(e.designation)})` })),
        hint: "Their manager in the sales hierarchy — controls who may raise a sale on this employee's behalf and who sees their attendance.",
      },
      {
        key: "reports_to_name",
        label: "Reports To",
        auto: true,
        render: (v) => <span className={v ? "" : "text-muted-foreground"}>{v || "—"}</span>,
      },
      { key: "branch", label: "Branch" },
      { key: "date_of_birth", label: "Date of Birth", type: "date" },
      { key: "joining_date", label: "Joining Date", type: "date", required: true },
      { key: "salary", label: "Salary (৳)", type: "number", required: true },
      { key: "home_district", label: "Home District" },
      { key: "permanent_address", label: "Permanent Address", type: "textarea" },
      { key: "particulars_rewards", label: "Rewards Details", type: "textarea" },
      { key: "particulars_punishment", label: "Punishment Details", type: "textarea" },
    ];
  }, [employees, isSuperAdmin]);

  // Promotion Fields
  const promotionFields: FieldDef[] = useMemo(() => {
    return [
      { key: "promotion_date", label: "Promotion Date", type: "date", required: true },
      { key: "promotion_type", label: "Type", type: "select", options: PROMOTION_TYPES, required: true },
      { key: "from_designation", label: "From Designation", required: true },
      { key: "to_designation", label: "To Designation", required: true },
      { key: "from_area", label: "From Area" },
      { key: "to_area", label: "To Area" },
      { key: "from_salary", label: "From Salary", type: "number" },
      { key: "to_salary", label: "To Salary", type: "number" },
      { key: "reason", label: "Reason" },
      { key: "notes", label: "Notes", type: "textarea" },
      { key: "approved_by", label: "Approved By" },
      { key: "approved_date", label: "Approval Date", type: "date" },
    ];
  }, []);

  // Reward Fields
  const rewardFields: FieldDef[] = useMemo(() => {
    return [
      { key: "date", label: "Date", type: "date", required: true },
      { key: "reward_type", label: "Type", type: "select", options: REWARD_TYPES, required: true },
      { key: "description", label: "Description", required: true },
      { key: "amount", label: "Amount (৳)", type: "number" },
      { key: "issued_by", label: "Issued By" },
    ];
  }, []);

  // Punishment Fields
  const punishmentFields: FieldDef[] = useMemo(() => {
    return [
      { key: "date", label: "Date", type: "date", required: true },
      { key: "severity", label: "Severity", type: "select", options: SEVERITY_LEVELS, required: true },
      { key: "offense", label: "Offense", required: true },
      { key: "description", label: "Description", type: "textarea", required: true },
      { key: "action_taken", label: "Action Taken", required: true },
      { key: "duration_days", label: "Duration (Days)", type: "number" },
      { key: "fine_amount", label: "Fine Amount (৳)", type: "number" },
      { key: "issued_by", label: "Issued By" },
    ];
  }, []);

  // Nested rows for the expanded employee, PLUS a map back to each row's index
  // in the full (unfiltered) collection — CrudTable reports edit/delete against
  // the *filtered* array's index, so without this map an edit/delete on
  // employee B's 2nd promotion could silently mutate employee A's record.
  const employeePromotions = expandedEmployee ? promotions.filter((p: any) => p.employee === expandedEmployee) : [];
  const employeeRewards = expandedEmployee ? rewards.filter((r: any) => r.employee === expandedEmployee) : [];
  const employeePunishments = expandedEmployee ? punishments.filter((p: any) => p.employee === expandedEmployee) : [];

  const promotionsIndexMap = useMemo(
    () => employeePromotions.map((row: any) => promotions.findIndex((p: any) => p === row)),
    [employeePromotions, promotions],
  );
  const rewardsIndexMap = useMemo(
    () => employeeRewards.map((row: any) => rewards.findIndex((r: any) => r === row)),
    [employeeRewards, rewards],
  );
  const punishmentsIndexMap = useMemo(
    () => employeePunishments.map((row: any) => punishments.findIndex((p: any) => p === row)),
    [employeePunishments, punishments],
  );

  const handleCreatePromotion = (row: any) => addPromotion({ ...row, employee: expandedEmployee });
  const handleUpdatePromotion = (localIdx: number, row: any) => updatePromotion(promotionsIndexMap[localIdx], row);
  const handleDeletePromotion = (localIdx: number) => removePromotion(promotionsIndexMap[localIdx]);

  const handleCreateReward = (row: any) => addReward({ ...row, employee: expandedEmployee });
  const handleUpdateReward = (localIdx: number, row: any) => updateReward(rewardsIndexMap[localIdx], row);
  const handleDeleteReward = (localIdx: number) => removeReward(rewardsIndexMap[localIdx]);

  const handleCreatePunishment = (row: any) => addPunishment({ ...row, employee: expandedEmployee });
  const handleUpdatePunishment = (localIdx: number, row: any) => updatePunishment(punishmentsIndexMap[localIdx], row);
  const handleDeletePunishment = (localIdx: number) => removePunishment(punishmentsIndexMap[localIdx]);

  const tabs = [
    { id: "employees" as const, label: "Employees", count: employees.length },
    { id: "attendance" as const, label: "Attendance", count: attendance.length },
  ];

  return (
    <AppShell
      title="Human Resources"
      subtitle={`${employees.length} employees · ${promotions.length} promotions · ${rewards.length} rewards`}
    >
      {/* Tab Navigation */}
      <div className="mb-6 border-b border-border flex gap-1 overflow-x-auto">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-3 text-sm font-medium transition-all border-b-2 whitespace-nowrap flex items-center gap-2 ${
              activeTab === tab.id
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {tab.label}
            <span className="ml-1 text-xs bg-muted px-2 py-0.5 rounded-full">{tab.count}</span>
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="space-y-6">
        {/* ===== EMPLOYEES TAB ===== */}
        {activeTab === "employees" && (
          <>
            {pendingEmployees.length > 0 && (
              <Card className="!p-4 border-amber-300 bg-amber-50/60">
                <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-amber-800">
                  <UserCheck className="h-4 w-4" /> Pending Approval ({pendingEmployees.length})
                </div>
                <p className="mb-3 text-xs text-amber-800/80">
                  These logins exist but are hidden from the directory below and can't be assigned a New Order until activated.
                </p>
                <div className="space-y-2">
                  {pendingEmployees.map((row: any, localIdx: number) => (
                    <div key={row.id_no} className="flex items-center justify-between gap-3 rounded-md border border-amber-200 bg-white/70 px-3 py-2 text-sm">
                      <span>
                        <b>{row.name}</b> <span className="text-muted-foreground">· {roleLabel(row.designation)} · {row.email}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => updateEmployee(pendingIndexMap[localIdx], { ...row, status: "Active" })}
                        className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90"
                      >
                        Activate
                      </button>
                    </div>
                  ))}
                </div>
              </Card>
            )}
            <div>
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-lg font-semibold">Employees Directory</h2>
                <ImportExportBar module="employees" />
              </div>
              <CrudTable
                module="hr"
                rows={activeEmployees}
                fields={employeeFields}
                onCreate={addEmployee}
                onUpdate={(localIdx: number, row: any) => updateEmployee(activeIndexMap[localIdx], row)}
                onDelete={(localIdx: number) => removeEmployee(activeIndexMap[localIdx])}
                searchKeys={["id_no", "name", "email", "designation"]}
                newRowDefaults={{
                  designation: "FSE",
                  status: "Pending",
                  joining_date: localISO(),
                } as any}
                generateAuto={() => ({ id_no: nextNumericId(employees, "id_no", "EMP-", 3, 0) })}
                rowActions={(row: any) => (
                  <button
                    onClick={() => {
                      setExpandedEmployee(row.id_no);
                      setExpandedTab("promotions");
                    }}
                    className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                    title="Promotions, rewards & punishments"
                  >
                    <History className="h-3.5 w-3.5" />
                  </button>
                )}
              />
              <p className="mt-2 text-xs text-muted-foreground">
                Click the <History className="inline h-3 w-3 align-text-bottom" /> icon on a row to open Promotion History, Rewards & Punishment records for that employee.
              </p>
            </div>

            {/* Promotion History / Rewards / Punishments — popup with full CRUD */}
            <GlassModal
              open={Boolean(expandedEmployee)}
              onClose={() => setExpandedEmployee(null)}
              title={employees.find((e: any) => e.id_no === expandedEmployee)?.name ?? ""}
              description={
                expandedEmployee
                  ? `${employees.find((e: any) => e.id_no === expandedEmployee)?.designation ?? ""} • ${expandedEmployee}`
                  : undefined
              }
              size="xl"
            >
              <div>
                {/* Three separate, independent CRUDs — one visible at a time, each with
                    its own color identity so it's unmistakable which record type you're
                    editing (blue = promotion, green = rewards, red = punishment). */}
                <div className="mb-5 grid grid-cols-3 gap-2 rounded-xl bg-muted/50 p-1.5">
                  {(
                    [
                      { id: "promotions" as const, label: "Promotion History", count: employeePromotions.length, icon: TrendingUp, active: "bg-white shadow-sm text-blue-600", dot: "bg-blue-500" },
                      { id: "rewards" as const, label: "Rewards", count: employeeRewards.length, icon: Award, active: "bg-white shadow-sm text-emerald-600", dot: "bg-emerald-500" },
                      { id: "punishments" as const, label: "Punishment", count: employeePunishments.length, icon: ShieldAlert, active: "bg-white shadow-sm text-red-600", dot: "bg-red-500" },
                    ]
                  ).map((tab) => {
                    const Icon = tab.icon;
                    const isActive = expandedTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        onClick={() => setExpandedTab(tab.id)}
                        className={`flex flex-col items-center gap-1 rounded-lg px-2 py-2.5 text-xs font-medium transition-all sm:flex-row sm:justify-center sm:gap-2 sm:text-sm ${
                          isActive ? tab.active : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{tab.label}</span>
                        <span
                          className={`inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded-full px-1.5 text-[11px] font-semibold text-white ${tab.dot}`}
                        >
                          {tab.count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Promotion History CRUD */}
                {expandedTab === "promotions" && (
                  <div className="rounded-xl border border-blue-100 bg-blue-50/40 p-4">
                    <div className="mb-3 flex items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-100 text-blue-600">
                        <TrendingUp className="h-3.5 w-3.5" />
                      </span>
                      <div>
                        <h4 className="text-sm font-semibold text-foreground">Promotion History</h4>
                        <p className="text-xs text-muted-foreground">Designation changes, transfers & salary revisions</p>
                      </div>
                    </div>
                    <CrudTable
                      module="hr"
                      rows={employeePromotions}
                      fields={promotionFields}
                      onCreate={handleCreatePromotion}
                      onUpdate={handleUpdatePromotion}
                      onDelete={handleDeletePromotion}
                      searchKeys={["promotion_type", "to_designation"]}
                      newRowDefaults={{ employee: expandedEmployee, promotion_date: localISO() } as any}
                      generateAuto={() => ({ id: nextNumericId(promotions, "id", "PROMO-", 3) })}
                      emptyHint="No promotions recorded yet — click + New to add one"
                    />
                  </div>
                )}

                {/* Rewards CRUD */}
                {expandedTab === "rewards" && (
                  <div className="rounded-xl border border-emerald-100 bg-emerald-50/40 p-4">
                    <div className="mb-3 flex items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                        <Award className="h-3.5 w-3.5" />
                      </span>
                      <div>
                        <h4 className="text-sm font-semibold text-foreground">Rewards & Recognition</h4>
                        <p className="text-xs text-muted-foreground">Bonuses, awards & recognition given to this employee</p>
                      </div>
                    </div>
                    <CrudTable
                      module="hr"
                      rows={employeeRewards}
                      fields={rewardFields}
                      onCreate={handleCreateReward}
                      onUpdate={handleUpdateReward}
                      onDelete={handleDeleteReward}
                      searchKeys={["reward_type", "description"]}
                      newRowDefaults={{ employee: expandedEmployee, date: localISO() } as any}
                      generateAuto={() => ({ id: nextNumericId(rewards, "id", "REWARD-", 3) })}
                      emptyHint="No rewards recorded yet — click + New to add one"
                    />
                  </div>
                )}

                {/* Punishment CRUD */}
                {expandedTab === "punishments" && (
                  <div className="rounded-xl border border-red-100 bg-red-50/40 p-4">
                    <div className="mb-3 flex items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-red-100 text-red-600">
                        <ShieldAlert className="h-3.5 w-3.5" />
                      </span>
                      <div>
                        <h4 className="text-sm font-semibold text-foreground">Disciplinary Actions</h4>
                        <p className="text-xs text-muted-foreground">Warnings, suspensions, fines & terminations on record</p>
                      </div>
                    </div>
                    <CrudTable
                      module="hr"
                      rows={employeePunishments}
                      fields={punishmentFields}
                      onCreate={handleCreatePunishment}
                      onUpdate={handleUpdatePunishment}
                      onDelete={handleDeletePunishment}
                      searchKeys={["severity", "offense"]}
                      newRowDefaults={{ employee: expandedEmployee, date: localISO() } as any}
                      generateAuto={() => ({ id: nextNumericId(punishments, "id", "PUNISH-", 3) })}
                      emptyHint="No disciplinary actions recorded — click + New to add one"
                    />
                  </div>
                )}
              </div>
            </GlassModal>
          </>
        )}

        {/* ===== ATTENDANCE TAB ===== */}
        {activeTab === "attendance" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <StatCard
                label="Total Attendance Records"
                value={attendance.length}
                tone="default"
              />
              <StatCard
                label="Employees On Board"
                value={employees.length}
                tone="success"
              />
              <StatCard
                label="Today's Check-ins"
                value={
                  attendance.filter((a: any) => a.date === localISO()).length
                }
                tone="info"
              />
              <StatCard
                label="Attendance Rate"
                value={attendance.length > 0 ? "Active" : "Pending"}
                tone="warning"
              />
            </div>

            <Card title="Attendance Records">
              <div className="text-sm text-muted-foreground mb-4">
                Attendance tracking and daily check-in/check-out records for all employees. Click the "Open Full Module" button for detailed attendance management.
              </div>
              <button
                onClick={() => {
                  // Navigate to attendance page or show full view
                  window.location.href = "/attendance";
                }}
                className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
              >
                Open Full Attendance Module →
              </button>
            </Card>

            <Card title="Recent Attendance">
              {attendance.slice(-5).reverse().map((record: any, idx: number) => (
                <div key={idx} className="flex items-center justify-between py-2 border-b last:border-b-0">
                  <div>
                    <div className="font-medium">{record.name}</div>
                    <div className="text-xs text-muted-foreground">{record.date}</div>
                  </div>
                  <div className="text-sm">
                    <span className={`px-2 py-1 rounded text-xs font-medium ${
                      record.status === "Present" ? "bg-success/10 text-success" :
                      record.status === "Late Present" ? "bg-warning/10 text-warning" :
                      record.status === "Absent" ? "bg-destructive/10 text-destructive" :
                      "bg-muted text-muted-foreground"
                    }`}>
                      {record.status}
                    </span>
                  </div>
                </div>
              ))}
            </Card>
          </div>
        )}
      </div>
    </AppShell>
  );
}

