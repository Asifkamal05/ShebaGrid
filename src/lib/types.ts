export type Corporation = "DNCC" | "DSCC";

export type Category = "pothole" | "waterlogging" | "open-manhole" | "other";

export type Status =
  | "open"
  | "assigned"
  | "in-progress"
  | "resolved"
  | "verified"
  | "escalated";

export type Urgency = 1 | 2 | 3 | 4 | 5;

export type RiskLevel = "high" | "medium" | "low";

export interface LatLng {
  lat: number;
  lng: number;
}

/** An area of a city corporation. Centres and ward numbers are approximate. */
export interface Zone extends LatLng {
  id: string;
  name: string;
  corporation: Corporation;
  ward: number;
}

export type PlaceKind = "school" | "hospital" | "major-road";

export interface Place extends LatLng {
  id: string;
  name: string;
  kind: PlaceKind;
}

export interface StatusEvent {
  status: Status;
  at: string;
}

export interface Complaint extends LatLng {
  id: string;
  category: Category;
  title: string;
  description: string;
  zoneId: string;
  area: string;
  corporation: Corporation;
  ward: number;
  status: Status;
  urgency: Urgency;
  reportedAt: string;
  updatedAt: string;
  dueAt: string;
  assignee: string | null;
  /** The account the work is assigned to (database tickets only). */
  assigneeId?: string | null;
  /** The resident's photo, shrunk to fit in the browser. */
  photo?: string;
  /** The ward engineer's photo of the finished work, sent when the job is marked resolved. */
  proofPhoto?: string;
  /** The same spot was reported again after a repair was marked done. */
  repeatAfterRepair: boolean;
  /** True for complaints filed from this browser by a resident. */
  mine: boolean;
  /** The Supabase user who filed it. Missing for the demo resident's complaints. */
  reporterId?: string;
  /** The row id in the database. Missing for complaints kept in the browser. */
  dbId?: string;
  /** What the on-device photo check guessed. Advisory only, and missing for old rows. */
  predictedCategory?: Category;
  /** How sure that guess was, from 0 to 1. */
  predictionConfidence?: number;
  /** The resident picked a type other than the AI's guess. */
  categoryOverridden?: boolean;
  /** SHA-256 of the normalised photo bytes, used to spot the same photo again. */
  photoHash?: string;
  history: StatusEvent[];
}

export interface RiskFactors {
  frequency: number;
  recurrence: number;
  severity: number;
  urgency: number;
  proximity: number;
}

export interface NearbyPlace {
  kind: PlaceKind;
  name: string;
  distance: number;
}

export interface Hotspot extends LatLng {
  id: string;
  /** The earliest complaint in the group. Stays the same while the hotspot's rank changes. */
  key: string;
  complaintIds: string[];
  count: number;
  category: Category;
  area: string;
  corporation: Corporation;
  ward: number;
  radiusM: number;
  factors: RiskFactors;
  score: number;
  level: RiskLevel;
  nearby: NearbyPlace[];
}

/** The four kinds of people who use Shebagrid. */
export type Role = "resident" | "engineer" | "senior" | "official";

/** A demo account for the prototype's sign-in. */
export interface Persona {
  /** Which demo account this is; the first one for each role uses the role's name. */
  id: string;
  role: Role;
  name: string;
  initials: string;
  title: string;
  corporation: Corporation;
  /** The ward a demo ward engineer works in. */
  ward?: number;
}
