import { wardEngineer } from "./people";
import { STATUS_ACTION, isClosed, isFixedThisWeek, isOverdue, nextStatus, timeLeft } from "./sla";
import type { Complaint, Corporation, Role, Status } from "./types";

/** Queue order: open before closed, most overdue first, then most urgent, then soonest due. */
export function compareByPriority(now: string) {
  return (a: Complaint, b: Complaint): number => {
    const closed = Number(isClosed(a.status)) - Number(isClosed(b.status));
    if (closed !== 0) return closed;

    const overdue = Number(isOverdue(b, now)) - Number(isOverdue(a, now));
    if (overdue !== 0) return overdue;

    if (isOverdue(a, now) && isOverdue(b, now)) {
      const late = timeLeft(b.dueAt, now).hours - timeLeft(a.dueAt, now).hours;
      if (late !== 0) return late;
    }

    if (a.urgency !== b.urgency) return b.urgency - a.urgency;
    return Date.parse(a.dueAt) - Date.parse(b.dueAt);
  };
}

export function summarize(complaints: Complaint[], now: string) {
  const open = complaints.filter((c) => !isClosed(c.status));
  return {
    open: open.length,
    overdue: open.filter((c) => isOverdue(c, now)).length,
    escalated: complaints.filter((c) => c.status === "escalated").length,
    fixedThisWeek: complaints.filter((c) => isFixedThisWeek(c, Date.parse(now))).length,
  };
}

/** Move a complaint to its next status and record when it happened. */
export function advance(
  complaint: Complaint,
  now: string,
  engineer = "You",
  proofPhoto?: string,
): Complaint {
  const status = nextStatus(complaint.status);
  if (!status) return complaint;
  // Marking the work resolved needs a photo of the finished job.
  if (status === "resolved" && !proofPhoto) return complaint;
  return {
    ...complaint,
    status,
    updatedAt: now,
    ...(status === "resolved" ? { proofPhoto } : {}),
    // An escalated ticket moves to whoever takes it over.
    assignee:
      complaint.status === "escalated" ? engineer : (complaint.assignee ?? engineer),
    history: [...complaint.history, { status, at: now }],
  };
}

/** Who may move a ticket on from each status. */
const MAY_ADVANCE: Record<Status, Role[]> = {
  open: ["engineer", "senior", "official"],
  assigned: ["engineer", "senior"],
  "in-progress": ["engineer", "senior"],
  escalated: ["senior"],
  resolved: ["official"],
  verified: [],
};

/** The button text for the step this role may take, or null if they may not. */
export function actionFor(role: Role | null, status: Status): string | null {
  if (!role || !MAY_ADVANCE[status].includes(role)) return null;
  if (status === "open" && role !== "official") return "Assign to me";
  return STATUS_ACTION[status];
}

/** Who is looking at a ticket: their account id (null for demo accounts) and display name. */
export interface Viewer {
  id: string | null;
  name: string;
  /** Where they work. Left out or null means no limit, as in the database. */
  corporation?: Corporation | null;
  ward?: number | null;
}

/**
 * True when the ticket is in the viewer's area: a ward engineer works in their own ward,
 * a senior engineer or official in their own corporation (SRS WORK-3).
 */
export function inViewerArea(role: Role | null, complaint: Complaint, viewer: Viewer): boolean {
  if (!role || role === "resident") return true;
  if (viewer.corporation && viewer.corporation !== complaint.corporation) return false;
  if (role === "engineer" && viewer.ward && viewer.ward !== complaint.ward) return false;
  return true;
}

/**
 * True when a ticket in work belongs to a named person other than the viewer. Database
 * tickets compare accounts; demo tickets compare names. Tickets assigned the old way, to a
 * post such as "Ward 2 engineer, DNCC", belong to nobody in particular.
 */
export function isSomeoneElsesWork(complaint: Complaint, viewer: Viewer): boolean {
  if (complaint.status !== "assigned" && complaint.status !== "in-progress") return false;
  if (!complaint.assignee || /^Ward \d+ engineer\b/.test(complaint.assignee)) return false;
  if (complaint.assigneeId) return complaint.assigneeId !== viewer.id;
  return complaint.assignee !== viewer.name;
}

/** The button text for this person on this ticket, or null if it is not theirs to move. */
export function actionForTicket(role: Role | null, complaint: Complaint, viewer: Viewer): string | null {
  const action = actionFor(role, complaint.status);
  if (!action || !inViewerArea(role, complaint, viewer)) return null;
  if (role === "official") return action;
  return isSomeoneElsesWork(complaint, viewer) ? null : action;
}

/** The name recorded when this person moves a ticket forward. */
export function actorFor(role: Role, name: string, complaint: Complaint): string {
  return role === "official" ? wardEngineer(complaint.corporation, complaint.ward) : name;
}

/**
 * Assigned or in-progress tickets that have passed their deadline. A ticket escalates only
 * once: after a senior engineer takes it over there is no one higher to send it to, so it
 * must not bounce back to "escalated" because the old deadline is still in the past.
 */
export function needsEscalation(complaint: Complaint, now: string): boolean {
  return (
    (complaint.status === "assigned" || complaint.status === "in-progress") &&
    isOverdue(complaint, now) &&
    !complaint.history.some((event) => event.status === "escalated")
  );
}

/** The escalation engine: worked-on tickets past their deadline become "escalated". */
export function escalateOverdue(
  complaints: Complaint[],
  now: string,
): { complaints: Complaint[]; escalated: Complaint[] } {
  const escalated: Complaint[] = [];
  const next = complaints.map((c) => {
    if (!needsEscalation(c, now)) return c;
    const lastEvent = c.history[c.history.length - 1]?.at ?? c.dueAt;
    const at = Date.parse(c.dueAt) > Date.parse(lastEvent) ? c.dueAt : lastEvent;
    const moved: Complaint = {
      ...c,
      status: "escalated",
      updatedAt: at,
      history: [...c.history, { status: "escalated", at }],
    };
    escalated.push(moved);
    return moved;
  });
  return { complaints: escalated.length > 0 ? next : complaints, escalated };
}
