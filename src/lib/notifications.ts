import { DAY_MS, HOUR_MS, MINUTE_MS } from "./time";

export const NOTIFICATION_KINDS = [
  "new_in_ward",
  "assigned",
  "in_progress",
  "escalated",
  "resolved",
  "verified",
] as const;

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export interface AppNotification {
  id: number;
  kind: NotificationKind;
  ticketId: string | null;
  ticketCode: string;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationGroups {
  today: AppNotification[];
  earlier: AppNotification[];
}

const KIND_LABEL: Record<NotificationKind, string> = {
  new_in_ward: "New in your ward",
  assigned: "Assigned",
  in_progress: "In progress",
  escalated: "Escalated",
  resolved: "Resolved",
  verified: "Verified",
};

/** A short label for a kind, used where there is not room for the full title. */
export function kindLabel(kind: NotificationKind): string {
  return KIND_LABEL[kind];
}

/**
 * The words for a notification, matching what the database trigger writes. `what` is the
 * category and area, for example "Pothole in Mirpur-10". Used when a row arrives without text.
 */
export function describeNotification(
  kind: NotificationKind,
  code: string,
  what: string,
): { title: string; body: string } {
  switch (kind) {
    case "new_in_ward":
      return { title: `New complaint ${code} in your ward`, body: `${what} needs attention.` };
    case "assigned":
      return {
        title: `${code} has been assigned`,
        body: `An engineer will work on your report: ${what}.`,
      };
    case "in_progress":
      return { title: `${code} is now in progress`, body: `Work has started: ${what}.` };
    case "escalated":
      return {
        title: `${code} has been escalated`,
        body: `It missed its deadline and moved to a senior engineer: ${what}.`,
      };
    case "resolved":
      return {
        title: `${code} is marked resolved`,
        body: `The repair is done and waiting to be checked: ${what}.`,
      };
    case "verified":
      return {
        title: `${code} has been verified`,
        body: `The repair was checked. Thank you for reporting: ${what}.`,
      };
  }
}

/** "just now", "5 minutes ago", "3 hours ago", "yesterday", "4 days ago". */
export function relativeTime(iso: string, now: Date = new Date()): string {
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return "";
  const diff = Math.max(0, now.getTime() - at);
  if (diff < MINUTE_MS) return "just now";
  if (diff < HOUR_MS) {
    const minutes = Math.floor(diff / MINUTE_MS);
    return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  }
  if (diff < DAY_MS) {
    const hours = Math.floor(diff / HOUR_MS);
    return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  }
  const days = Math.floor(diff / DAY_MS);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

function codeFromText(text: string): string {
  return /\bSG-\d+\b/.exec(text)?.[0] ?? "";
}

function isIso(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

/** Narrows a row from the database (or a Realtime payload) to the app's notification type. */
export function parseNotificationRow(raw: unknown): AppNotification | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;

  const id =
    typeof row.id === "number"
      ? row.id
      : typeof row.id === "string"
        ? Number(row.id)
        : Number.NaN;
  if (!Number.isFinite(id)) return null;

  const rawKind = row.kind;
  if (typeof rawKind !== "string") return null;
  const kind = NOTIFICATION_KINDS.find((value) => value === rawKind);
  if (!kind) return null;

  const title = typeof row.title === "string" && row.title.length > 0 ? row.title : "";
  const body = typeof row.body === "string" && row.body.length > 0 ? row.body : "";
  const ticketCode =
    typeof row.ticket_code === "string" && row.ticket_code.length > 0
      ? row.ticket_code
      : codeFromText(`${title} ${body}`);
  const fallback = describeNotification(kind, ticketCode || "Your complaint", "a reported problem");
  const rawReadAt = row.read_at;
  const rawCreatedAt = row.created_at;

  return {
    id,
    kind,
    ticketId: typeof row.ticket_id === "string" ? row.ticket_id : null,
    ticketCode,
    title: title || fallback.title,
    body: body || fallback.body,
    readAt: isIso(rawReadAt) ? new Date(rawReadAt).toISOString() : null,
    createdAt: isIso(rawCreatedAt)
      ? new Date(rawCreatedAt).toISOString()
      : new Date(0).toISOString(),
  };
}

export function unreadCount(items: readonly AppNotification[]): number {
  return items.reduce((count, item) => (item.readAt ? count : count + 1), 0);
}

const dayInDhaka = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Dhaka",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function dayKey(date: Date): string {
  return dayInDhaka.format(date);
}

/** Splits notifications into today's (in Dhaka) and everything before, keeping their order. */
export function groupNotifications(
  items: readonly AppNotification[],
  now: Date = new Date(),
): NotificationGroups {
  const today = dayKey(now);
  const groups: NotificationGroups = { today: [], earlier: [] };
  for (const item of items) {
    const at = new Date(item.createdAt);
    if (!Number.isNaN(at.getTime()) && dayKey(at) === today) groups.today.push(item);
    else groups.earlier.push(item);
  }
  return groups;
}
