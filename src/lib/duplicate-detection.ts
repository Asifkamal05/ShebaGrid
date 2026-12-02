import { distanceMeters } from "./geo";
import type { Category, Complaint, LatLng, Status } from "./types";

// Duplicate detection has two independent mechanisms:
//   A. exact photo match, by a SHA-256 hash of the normalised (shrunk) JPEG bytes;
//   B. location match, by great-circle distance <= 20 m.
// SHA-256 alone does NOT catch a resized or re-compressed copy of the same picture. That
// would need perceptual hashing, which can be added later behind `findPhotoDuplicate`.

/** A new report within this many metres of an active one counts as the same problem. */
export const DUPLICATE_RADIUS_M = 20;

/** These statuses still count as the problem being handled. Resolved and verified do not. */
const ACTIVE_STATUSES: Status[] = ["open", "assigned", "in-progress", "escalated"];

export function isActiveStatus(status: Status): boolean {
  return ACTIVE_STATUSES.includes(status);
}

export type MatchReason = "photo" | "location";

/** The public-safe details of an existing complaint that a new report duplicates. */
export interface DuplicateMatch {
  ticket: string;
  category: Category;
  status: Status;
  reportedAt: string;
  /** Metres from the new pin, or null when only a photo matched. */
  distance: number | null;
  reason: MatchReason;
  /** Whether the current caller may open the existing complaint. */
  viewable: boolean;
}

export interface DuplicateInfo {
  photo: DuplicateMatch | null;
  location: DuplicateMatch | null;
  /** The match to lead with: the photo match if there is one, otherwise the location match. */
  primary: DuplicateMatch;
}

/** Thrown by the submission path when the backend (or the demo store) confirms a duplicate. */
export class DuplicateReportError extends Error {
  readonly info: DuplicateInfo;

  constructor(info: DuplicateInfo) {
    super("This problem has already been reported.");
    this.name = "DuplicateReportError";
    this.info = info;
  }
}

export interface LocalMatches {
  photo: Complaint | null;
  location: { complaint: Complaint; distance: number } | null;
}

/** The first active complaint with the same photo hash, or null. */
export function findPhotoDuplicate(
  photoHash: string | null | undefined,
  complaints: Complaint[],
): Complaint | null {
  if (!photoHash) return null;
  return (
    complaints.find((c) => isActiveStatus(c.status) && c.photoHash === photoHash) ?? null
  );
}

/** The nearest active complaint within `radiusM`, or null. */
export function findLocationDuplicate(
  point: LatLng | null | undefined,
  complaints: Complaint[],
  radiusM: number = DUPLICATE_RADIUS_M,
): { complaint: Complaint; distance: number } | null {
  if (!point) return null;
  let best: { complaint: Complaint; distance: number } | null = null;
  for (const complaint of complaints) {
    if (!isActiveStatus(complaint.status)) continue;
    const distance = distanceMeters(point, complaint);
    if (distance <= radiusM && (best === null || distance < best.distance)) {
      best = { complaint, distance };
    }
  }
  return best;
}

/** Runs both local mechanisms over the complaints already in the browser (demo accounts). */
export function detectLocalDuplicates(
  input: { photoHash: string | null; point: LatLng | null },
  complaints: Complaint[],
): LocalMatches {
  return {
    photo: findPhotoDuplicate(input.photoHash, complaints),
    location: findLocationDuplicate(input.point, complaints),
  };
}

function matchOf(
  complaint: Complaint,
  reason: MatchReason,
  distance: number | null,
  viewable: boolean,
): DuplicateMatch {
  return {
    ticket: complaint.id,
    category: complaint.category,
    status: complaint.status,
    reportedAt: complaint.reportedAt,
    distance,
    reason,
    viewable,
  };
}

/**
 * Turns the local matches into the warning payload. When both mechanisms find the same
 * complaint it still yields a single primary match, so the resident sees one warning.
 */
export function localDuplicateInfo(
  matches: LocalMatches,
  isViewable: (complaint: Complaint) => boolean,
): DuplicateInfo | null {
  const photo = matches.photo
    ? matchOf(matches.photo, "photo", null, isViewable(matches.photo))
    : null;
  const location = matches.location
    ? matchOf(
        matches.location.complaint,
        "location",
        matches.location.distance,
        isViewable(matches.location.complaint),
      )
    : null;

  const primary = photo ?? location;
  if (!primary) return null;
  return { photo, location, primary };
}

// --- Photo hashing -------------------------------------------------------------------------

/** Lowercase hex SHA-256 of some bytes. Uses the Web Crypto API (browser and Node 18+). */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  // Copy into a fresh ArrayBuffer so the DOM typings accept it as a BufferSource.
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", copy.buffer);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

/**
 * Hashes the bytes of a normalised photo data URL (the shrunk JPEG the form uploads).
 * This is the fingerprint stored alongside the complaint. It is computed on the client for
 * the preview and again in `fileComplaint` for submission, so a tampered preview cannot
 * change what is stored.
 */
export async function hashPhotoDataUrl(dataUrl: string): Promise<string> {
  const comma = dataUrl.indexOf(",");
  const base64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return sha256Hex(bytes);
}
