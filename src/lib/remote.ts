import { languageOf, rowToComplaint, type ComplaintRow } from "./complaintRows";
import {
  DuplicateReportError,
  hashPhotoDataUrl,
  type DuplicateInfo,
  type DuplicateMatch,
  type MatchReason,
} from "./duplicate-detection";
import { CATEGORY_LABEL } from "./format";
import { nearestZone } from "./geo";
import { parseNotificationRow, type AppNotification } from "./notifications";
import { ZONES } from "./places";
import { supabase } from "./supabase";
import type { NewComplaint } from "./ticket";
import type { Category, Complaint, LatLng, Status } from "./types";

// Complaints for signed-in accounts live in the database. These functions are the only
// place the app talks to the tickets tables. Duplicate checks and complaint filing run
// through security-definer functions, so a resident can be warned about another resident's
// active report without their private row ever being exposed.

/** The complaints this account may see: a resident's own, or all of them for staff. */
export async function loadComplaints(accountId: string): Promise<Complaint[]> {
  const { data, error } = await supabase
    .from("complaints")
    .select("*")
    .order("reported_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data as ComplaintRow[]).map((row) => rowToComplaint(row, accountId));
}

/** Stores the photo in the ticket-photos bucket and returns its address. */
async function uploadPhoto(dataUrl: string, userId: string): Promise<string> {
  const blob = await (await fetch(dataUrl)).blob();
  const path = `${userId}/${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage
    .from("ticket-photos")
    .upload(path, blob, { contentType: "image/jpeg" });
  if (error) throw new Error("The photo could not be uploaded. Check your connection and try again.");
  return supabase.storage.from("ticket-photos").getPublicUrl(path).data.publicUrl;
}

/** Uploads the ward engineer's completion photo and returns its public address. */
export async function uploadCompletionPhoto(dataUrl: string): Promise<string> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error("Sign in again to submit the completion photo.");
  return uploadPhoto(dataUrl, data.user.id);
}

const STATUS_FROM_DB: Record<string, Status> = {
  open: "open",
  assigned: "assigned",
  in_progress: "in-progress",
  escalated: "escalated",
  resolved: "resolved",
  verified: "verified",
};

const CATEGORIES: Category[] = ["pothole", "waterlogging", "open-manhole", "other"];

/** A match as the database sends it, before it is narrowed to the app's types. */
interface RawMatch {
  ticket?: unknown;
  category?: unknown;
  status?: unknown;
  reportedAt?: unknown;
  distance?: unknown;
  viewable?: unknown;
}

function parseMatch(raw: unknown, reason: MatchReason): DuplicateMatch | null {
  if (!raw || typeof raw !== "object") return null;
  const match = raw as RawMatch;
  if (typeof match.ticket !== "string" || match.ticket.length === 0) return null;
  const distance =
    typeof match.distance === "number" ? match.distance : null;
  const reportedAt =
    typeof match.reportedAt === "string" && !Number.isNaN(Date.parse(match.reportedAt))
      ? new Date(match.reportedAt).toISOString()
      : new Date(0).toISOString();
  return {
    ticket: match.ticket,
    category: CATEGORIES.find((c) => c === match.category) ?? "other",
    status: STATUS_FROM_DB[String(match.status)] ?? "open",
    reportedAt,
    distance,
    reason,
    viewable: match.viewable === true,
  };
}

function parseDuplicate(data: unknown): DuplicateInfo | null {
  if (!data || typeof data !== "object") return null;
  const body = data as { photoMatch?: unknown; locationMatch?: unknown };
  const photo = parseMatch(body.photoMatch, "photo");
  const location = parseMatch(body.locationMatch, "location");
  const primary = photo ?? location;
  return primary ? { photo, location, primary } : null;
}

/**
 * Asks the database whether an active complaint already matches this photo and/or spot.
 * Returns null when there is no match. Used by the report form to warn the resident while
 * they are still editing; the final authority is `fileComplaint`.
 */
export async function checkDuplicateRemote(input: {
  photoHash: string | null;
  point: LatLng | null;
}): Promise<DuplicateInfo | null> {
  const { data, error } = await supabase.rpc("find_duplicate", {
    p_photo_hash: input.photoHash,
    p_lng: input.point?.lng ?? null,
    p_lat: input.point?.lat ?? null,
  });
  if (error) throw new Error(error.message);
  return parseDuplicate(data);
}

/**
 * Files a complaint. The database sets the ward, deadline, status and ticket number, and
 * re-runs the duplicate check atomically with the insert. If an active ticket matches, no
 * row is created and a `DuplicateReportError` carries the warning details.
 *
 * The AI photo check runs in the browser, so `predicted_hazard`,
 * `prediction_confidence` and `category_overridden` are advisory only. They are shown to
 * staff to compare with the resident's choice; they must never be used for security
 * decisions, for the SLA, or to change a ticket's status.
 */
export async function fileComplaint(input: NewComplaint, userId: string): Promise<Complaint> {
  const zone = nearestZone(input, ZONES);
  // Hash the exact bytes that get uploaded, so the stored fingerprint matches the photo.
  const photoHash = input.photo ? await hashPhotoDataUrl(input.photo) : null;
  const photoUrl = input.photo ? await uploadPhoto(input.photo, userId) : null;

  const { data, error } = await supabase.rpc("file_complaint", {
    p_title: input.title ?? `${CATEGORY_LABEL[input.category]} near ${zone.name}`,
    p_description: input.description,
    p_language: languageOf(input.description),
    p_hazard_type: input.category,
    p_urgency: input.urgency,
    p_photo_url: photoUrl,
    p_photo_hash: photoHash,
    p_lng: input.lng,
    p_lat: input.lat,
    p_predicted_hazard: input.predictedCategory ?? null,
    p_prediction_confidence: input.predictionConfidence ?? null,
    p_category_overridden: input.categoryOverridden ?? null,
  });
  if (error) throw new Error(error.message);

  const result = data as { duplicate?: boolean; id?: string } | null;
  if (result?.duplicate) {
    const info = parseDuplicate(result);
    if (info) throw new DuplicateReportError(info);
    throw new Error("This problem has already been reported.");
  }
  if (!result?.id) throw new Error("The complaint could not be filed. Please try again.");

  const { data: row, error: readError } = await supabase
    .from("complaints")
    .select("*")
    .eq("id", result.id)
    .single();
  if (readError) throw new Error(readError.message);
  return rowToComplaint(row as ComplaintRow, userId);
}

/** Moves a complaint to its next step. The database checks that this person may. */
export async function advanceComplaint(
  dbId: string,
  proofPhotoUrl?: string | null,
): Promise<string | null> {
  const { error } = await supabase.rpc("advance_ticket", {
    p_ticket: dbId,
    ...(proofPhotoUrl ? { p_proof_photo_url: proofPhotoUrl } : {}),
  });
  return error ? error.message : null;
}

/** A ward engineer who can be given a complaint. */
export interface AssignableEngineer {
  id: string;
  name: string;
  ward: string | null;
  /** Works in the complaint's own ward (rather than having no ward set). */
  inWard: boolean;
}

/** The engineers an official or senior engineer may give this complaint to, its own ward first. */
export async function listAssignableEngineers(dbId: string): Promise<AssignableEngineer[]> {
  const { data, error } = await supabase.rpc("assignable_engineers", { p_ticket: dbId });
  if (error) throw new Error(error.message);
  return ((data ?? []) as { id: string; full_name: string; ward: string | null; in_ward: boolean }[]).map(
    (row) => ({ id: row.id, name: row.full_name, ward: row.ward, inWard: row.in_ward }),
  );
}

/** Gives a complaint to one engineer. Returns a message to show, or null when it worked. */
export async function assignComplaint(dbId: string, engineerId: string): Promise<string | null> {
  const { error } = await supabase.rpc("assign_ticket", { p_ticket: dbId, p_engineer: engineerId });
  return error ? error.message : null;
}

/** The signed-in person's recent notifications, newest first. */
export async function listNotifications(userId: string): Promise<AppNotification[]> {
  const { data, error } = await supabase
    .from("notifications")
    .select("id, kind, ticket_id, ticket_code, title, body, read_at, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown[])
    .map(parseNotificationRow)
    .filter((item): item is AppNotification => item !== null);
}

export async function markNotificationRead(id: number): Promise<void> {
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", id)
    .is("read_at", null);
  if (error) throw new Error(error.message);
}

export async function markAllNotificationsRead(): Promise<void> {
  const { error } = await supabase.rpc("mark_all_notifications_read");
  if (error) throw new Error(error.message);
}

/**
 * Listens for new notifications addressed to this person. `onStatus` reports whether the live
 * connection is up, so the caller can fall back to polling. Returns a stop function.
 */
export function subscribeToNotifications(
  userId: string,
  onNotification: (notification: AppNotification) => void,
  onStatus: (live: boolean) => void = () => {},
): () => void {
  const channel = supabase
    .channel(`notifications:${userId}`)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "notifications",
        filter: `user_id=eq.${userId}`,
      },
      (payload) => {
        const notification = parseNotificationRow(payload.new);
        if (notification) onNotification(notification);
      },
    )
    .subscribe((status) => {
      onStatus(status === "SUBSCRIBED");
    });
  return () => {
    void supabase.removeChannel(channel);
  };
}
