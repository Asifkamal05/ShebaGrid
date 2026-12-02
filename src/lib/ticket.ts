import { CATEGORY_LABEL } from "./format";
import { distanceMeters, nearestZone } from "./geo";
import { ZONES } from "./places";
import { dueDate, isClosed } from "./sla";
import type { Category, Complaint, LatLng, Urgency } from "./types";

/** A spot where a repair was marked done counts as "came back" within this distance. */
const REPEAT_RADIUS_M = 30;

export function nextComplaintId(complaints: Complaint[]): string {
  const highest = complaints.reduce(
    (max, c) => Math.max(max, Number(c.id.slice(3))),
    0,
  );
  return `SG-${String(highest + 1).padStart(4, "0")}`;
}

export interface NewComplaint extends LatLng {
  category: Category;
  description: string;
  urgency: Urgency;
  /** Defaults to "Category near Area". */
  title?: string;
  mine?: boolean;
  reporterId?: string;
  photo?: string;
  /** The on-device photo check's guess. Advisory only; never used for rules. */
  predictedCategory?: Category;
  predictionConfidence?: number;
  categoryOverridden?: boolean;
  /** SHA-256 of the normalised photo bytes, for duplicate detection. */
  photoHash?: string;
}

/** Build a new open ticket: matched to its ward, with a deadline from its urgency. */
export function createComplaint(
  input: NewComplaint,
  existing: Complaint[],
  now: string,
): Complaint {
  const zone = nearestZone(input, ZONES);
  const cameBack = existing.some(
    (c) => isClosed(c.status) && distanceMeters(c, input) <= REPEAT_RADIUS_M,
  );
  return {
    id: nextComplaintId(existing),
    category: input.category,
    title: input.title ?? `${CATEGORY_LABEL[input.category]} near ${zone.name}`,
    description: input.description,
    lat: input.lat,
    lng: input.lng,
    zoneId: zone.id,
    area: zone.name,
    corporation: zone.corporation,
    ward: zone.ward,
    status: "open",
    urgency: input.urgency,
    reportedAt: now,
    updatedAt: now,
    dueAt: dueDate(now, input.urgency),
    assignee: null,
    ...(input.photo ? { photo: input.photo } : {}),
    ...(input.predictedCategory ? { predictedCategory: input.predictedCategory } : {}),
    ...(input.predictionConfidence !== undefined
      ? { predictionConfidence: input.predictionConfidence }
      : {}),
    ...(input.categoryOverridden !== undefined
      ? { categoryOverridden: input.categoryOverridden }
      : {}),
    ...(input.photoHash ? { photoHash: input.photoHash } : {}),
    repeatAfterRepair: cameBack,
    mine: input.mine ?? false,
    ...(input.reporterId ? { reporterId: input.reporterId } : {}),
    history: [{ status: "open", at: now }],
  };
}

/** True if the signed-in resident filed it: their account id, or null for the demo resident. */
export function isMine(complaint: Complaint, accountId: string | null): boolean {
  return complaint.mine && (complaint.reporterId ?? null) === accountId;
}
