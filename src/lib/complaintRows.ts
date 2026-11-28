import type { Category, Complaint, Corporation, Status, Urgency } from "./types";

/** One row of the database's `complaints` view. */
export interface ComplaintRow {
  id: string;
  code: string;
  title: string;
  description: string;
  category: string;
  urgency: number;
  status: string;
  photo_url: string | null;
  lat: number;
  lng: number;
  due_at: string;
  reported_at: string;
  updated_at: string;
  assignee: string | null;
  repeat_after_repair: boolean;
  reporter_id: string;
  zone_id: string | null;
  area: string | null;
  corporation: string | null;
  ward: number | null;
  history: { status: string; at: string }[];
}

/** The database writes "in_progress"; the app says "in-progress". */
const STATUS: Record<string, Status> = {
  open: "open",
  assigned: "assigned",
  in_progress: "in-progress",
  escalated: "escalated",
  resolved: "resolved",
  verified: "verified",
};

const CATEGORIES: Category[] = ["pothole", "waterlogging", "open-manhole", "other"];

const toIso = (value: string) => new Date(value).toISOString();

/** Turns a database row into the complaint the screens show. */
export function rowToComplaint(row: ComplaintRow, accountId: string | null): Complaint {
  const corporation: Corporation = row.corporation === "DSCC" ? "DSCC" : "DNCC";
  return {
    id: row.code,
    dbId: row.id,
    category: CATEGORIES.find((c) => c === row.category) ?? "other",
    title: row.title,
    description: row.description,
    lat: row.lat,
    lng: row.lng,
    zoneId: row.zone_id ?? "",
    area: row.area ?? "Unknown area",
    corporation,
    ward: row.ward ?? 0,
    status: STATUS[row.status] ?? "open",
    urgency: Math.min(5, Math.max(1, Math.round(row.urgency))) as Urgency,
    reportedAt: toIso(row.reported_at),
    updatedAt: toIso(row.updated_at),
    dueAt: toIso(row.due_at),
    assignee: row.assignee,
    ...(row.photo_url ? { photo: row.photo_url } : {}),
    repeatAfterRepair: row.repeat_after_repair,
    mine: accountId !== null && row.reporter_id === accountId,
    reporterId: row.reporter_id,
    history: row.history.map((e) => ({ status: STATUS[e.status] ?? "open", at: toIso(e.at) })),
  };
}

/** "bn" when the text has Bangla letters in it, otherwise "en". */
export function languageOf(text: string): "bn" | "en" {
  return /[ঀ-৿]/.test(text) ? "bn" : "en";
}
