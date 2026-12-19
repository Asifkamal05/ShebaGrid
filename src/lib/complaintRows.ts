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
  proof_photo_url?: string | null;
  lat: number;
  lng: number;
  due_at: string;
  reported_at: string;
  updated_at: string;
  assignee: string | null;
  assignee_id?: string | null;
  repeat_after_repair: boolean;
  reporter_id: string;
  zone_id: string | null;
  area: string | null;
  corporation: string | null;
  ward: number | null;
  predicted_hazard?: string | null;
  prediction_confidence?: number | null;
  category_overridden?: boolean | null;
  photo_hash?: string | null;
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
  const predicted = CATEGORIES.find((c) => c === row.predicted_hazard);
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
    ...(row.assignee_id ? { assigneeId: row.assignee_id } : {}),
    ...(row.photo_url ? { photo: row.photo_url } : {}),
    ...(row.proof_photo_url ? { proofPhoto: row.proof_photo_url } : {}),
    ...(predicted ? { predictedCategory: predicted } : {}),
    ...(row.prediction_confidence !== null && row.prediction_confidence !== undefined
      ? { predictionConfidence: row.prediction_confidence }
      : {}),
    ...(row.category_overridden !== null && row.category_overridden !== undefined
      ? { categoryOverridden: row.category_overridden }
      : {}),
    ...(row.photo_hash ? { photoHash: row.photo_hash } : {}),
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
