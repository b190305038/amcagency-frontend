// Shift rules for attendance — the frontend half of core/attendance_rules.py.
//
// The server is the authority: it recomputes status on every write, so a row
// that reaches the database is always classified correctly even if it was typed
// in by hand. These helpers exist so the UI can show the same verdict
// immediately at check-in time instead of waiting for a round-trip, and so the
// roster can display "late by 25m" without asking the API to spell it out.
//
// Keep the two files in step: if the rule changes, it changes in both.

export const DEFAULT_SHIFT_START = "10:05"; // 10:05 AM
export const DEFAULT_SHIFT_END = "19:00"; // 7:00 PM

export type AttendanceStatus =
  | "Present"
  | "Late Present"
  | "Early Out"
  | "Absent"
  | "On Field"
  | "Casual Leave"
  | "Sick Leave"
  | "Leave";

/** Statuses an admin sets deliberately; the shift rules never overwrite these.
 *  "Leave" (untyped) is kept only so older rows still render correctly — new
 *  leave is always recorded as one of the two typed statuses below. */
export const MANUAL_STATUSES = ["Absent", "Leave", "Casual Leave", "Sick Leave", "On Field", "Holiday"];

/** Yearly entitlement per typed leave status — mirrors core/attendance_rules.py. */
export const LEAVE_QUOTA: Record<string, number> = { "Casual Leave": 10, "Sick Leave": 14 };

/** An employee only starts accruing/using leave this many months after joining. */
export const LEAVE_ELIGIBILITY_MONTHS = 6;

/** joiningDate ("YYYY-MM-DD") + 6 months, as a "YYYY-MM-DD" string. */
export function leaveEligibleFrom(joiningDate?: string): string | null {
  if (!joiningDate) return null;
  const d = new Date(joiningDate);
  if (Number.isNaN(d.getTime())) return null;
  d.setMonth(d.getMonth() + LEAVE_ELIGIBILITY_MONTHS);
  return d.toISOString().slice(0, 10);
}

/**
 * "10:05" -> 605 minutes past midnight. Returns null for blank or unparseable
 * input. Tolerates "10:05:30" and the 12-hour "10:05 AM" that a manual edit or
 * an older record might contain.
 */
export function toMinutes(value?: string): number | null {
  let raw = String(value ?? "").trim().toUpperCase();
  if (!raw) return null;

  let meridiem = "";
  if (raw.endsWith("AM") || raw.endsWith("PM")) {
    meridiem = raw.slice(-2);
    raw = raw.slice(0, -2).trim();
  }

  const parts = raw.split(":");
  if (parts.length < 2) return null;
  let hour = Number(parts[0]);
  const minute = Number(parts[1]);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return null;
  if (minute < 0 || minute >= 60) return null;

  if (meridiem === "AM") {
    if (hour < 1 || hour > 12) return null;
    hour = hour === 12 ? 0 : hour;
  } else if (meridiem === "PM") {
    if (hour < 1 || hour > 12) return null;
    hour = hour === 12 ? 12 : hour + 12;
  } else if (hour < 0 || hour >= 24) {
    return null;
  }

  return hour * 60 + minute;
}

/** 605 -> "10:05 AM". For labels; the stored value stays 24-hour. */
export function to12Hour(value?: string): string {
  const minutes = toMinutes(value);
  if (minutes === null) return "—";
  const hour24 = Math.floor(minutes / 60);
  const minute = minutes % 60;
  const suffix = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:${String(minute).padStart(2, "0")} ${suffix}`;
}

/** 85 -> "1h 25m". Zero or missing renders as an em dash. */
export function formatMinutes(minutes?: number): string {
  const total = Math.max(0, Math.round(Number(minutes) || 0));
  if (total === 0) return "—";
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  if (hours && mins) return `${hours}h ${mins}m`;
  return hours ? `${hours}h` : `${mins}m`;
}

export type ShiftWindow = { start: string; end: string };

/** Resolve the configured window, falling back to 10:05 / 19:00. */
export function shiftWindow(company?: { shiftStart?: string; shiftEnd?: string }): ShiftWindow {
  const start = company?.shiftStart && toMinutes(company.shiftStart) !== null
    ? company.shiftStart
    : DEFAULT_SHIFT_START;
  const end = company?.shiftEnd && toMinutes(company.shiftEnd) !== null
    ? company.shiftEnd
    : DEFAULT_SHIFT_END;
  return { start, end };
}

export type ShiftVerdict = {
  status: AttendanceStatus;
  lateMinutes: number;
  earlyMinutes: number;
};

/**
 * Classify a punch pair against the shift window.
 *
 *   check-in at or before shiftStart  -> Present
 *   check-in after shiftStart         -> Late Present
 *   check-out at or after shiftEnd    -> full shift
 *   check-out before shiftEnd         -> Early Out
 *
 * A late arrival wins the single `status` slot over an early departure, since
 * arriving late is the stricter signal — but `earlyMinutes` still records the
 * short departure so both show up on the row and in reports.
 */
export function evaluateShift(
  checkIn: string | undefined,
  checkOut: string | undefined,
  window: ShiftWindow,
  currentStatus = "",
): ShiftVerdict {
  const startM = toMinutes(window.start);
  const endM = toMinutes(window.end);
  const inM = toMinutes(checkIn);
  const outM = toMinutes(checkOut);

  const lateMinutes = inM !== null && startM !== null ? Math.max(0, inM - startM) : 0;
  const earlyMinutes = outM !== null && endM !== null ? Math.max(0, endM - outM) : 0;

  if (MANUAL_STATUSES.includes(currentStatus)) {
    return { status: currentStatus as AttendanceStatus, lateMinutes, earlyMinutes };
  }
  if (inM === null) {
    return { status: (currentStatus || "Absent") as AttendanceStatus, lateMinutes, earlyMinutes };
  }
  if (lateMinutes > 0) return { status: "Late Present", lateMinutes, earlyMinutes };
  if (earlyMinutes > 0) return { status: "Early Out", lateMinutes, earlyMinutes };
  return { status: "Present", lateMinutes, earlyMinutes };
}

/** Tailwind classes for a status chip, so every table renders them alike. */
export function statusTone(status: string): string {
  switch (status) {
    case "Present":
      return "border-[var(--success)]/40 bg-[color-mix(in_oklab,var(--success)_14%,transparent)] text-[var(--success)]";
    case "Late Present":
      return "border-amber-500/40 bg-amber-500/10 text-amber-600";
    case "Early Out":
      return "border-orange-500/40 bg-orange-500/10 text-orange-600";
    case "On Field":
      return "border-sky-500/40 bg-sky-500/10 text-sky-600";
    case "Casual Leave":
      return "border-violet-500/40 bg-violet-500/10 text-violet-600";
    case "Sick Leave":
      return "border-rose-500/40 bg-rose-500/10 text-rose-600";
    case "Leave":
      return "border-border bg-muted text-muted-foreground";
    default: // Absent
      return "border-destructive/40 bg-destructive/10 text-destructive";
  }
}
