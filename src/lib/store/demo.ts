import {
  DuplicateReportError,
  detectLocalDuplicates,
  hashPhotoDataUrl,
  localDuplicateInfo,
} from "../duplicate-detection";
import { actionFor, actorFor, advance, escalateOverdue, isSomeoneElsesWork } from "../queue";
import {
  advanceComplaint,
  assignComplaint,
  fileComplaint,
  loadComplaints,
  uploadCompletionPhoto,
} from "../remote";
import { STATUS_LABEL, requiresCompletionPhoto } from "../sla";
import { createComplaint, isMine, type NewComplaint } from "../ticket";
import type { Complaint, Role } from "../types";
import { createStore } from "./create-store";
import { pushToast } from "./toasts";

// The complaints the screens show. A signed-in account reads and writes them in the
// database. Demo accounts have no account, so their complaints stay in this browser.

const KEY = "shebagrid.demo";
const TICK_MS = 30_000;

export const NO_COMPLAINTS: Complaint[] = [];

export const demo = createStore<Complaint[]>(NO_COMPLAINTS);
export const clock = createStore(0);
/** False until the complaints for the current sign-in have been loaded. */
export const ready = createStore(false);

/** The account whose complaints come from the database, or null for demo accounts. */
let remoteAccount: string | null = null;

function persist() {
  if (remoteAccount) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(demo.get()));
  } catch {
    // Without storage the prototype still works until the page is closed.
  }
}

function load(): Complaint[] {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

/** Tells the person about tickets that were escalated since the list was last loaded. */
function announceEscalations(before: Complaint[], after: Complaint[]) {
  const was = new Map(before.map((c) => [c.id, c.status]));
  const moved = after.filter((c) => c.status === "escalated" && was.has(c.id) && was.get(c.id) !== "escalated");
  if (moved.length === 0) return;
  pushToast({
    tone: "alert",
    text:
      moved.length === 1
        ? `${moved[0].id} in ${moved[0].area} missed its deadline and went to a senior engineer.`
        : `${moved.length} tickets missed their deadline and went to a senior engineer.`,
  });
}

/** Reloads the complaints from the database. */
async function refreshRemote(quiet = true) {
  const account = remoteAccount;
  if (!account) return;
  try {
    const next = await loadComplaints(account);
    if (remoteAccount !== account) return;
    announceEscalations(demo.get(), next);
    demo.set(next);
  } catch {
    if (!quiet) {
      pushToast({ tone: "alert", text: "Could not load the complaints. Check your connection and reload." });
    }
  }
}

/**
 * Loads the complaints for whoever is signed in: from the database for an account,
 * from this browser for a demo account or a visitor.
 */
export async function syncComplaints(accountId: string | null) {
  remoteAccount = accountId;
  if (!accountId) {
    demo.set(load());
    ready.set(true);
    runEscalations();
    return;
  }
  ready.set(false);
  demo.set(NO_COMPLAINTS);
  await refreshRemote(false);
  if (remoteAccount === accountId) ready.set(true);
}

/**
 * Files a complaint: in the database for an account, in this browser otherwise.
 *
 * For an account, the database re-checks duplicates atomically with the insert. For a demo
 * account there is no database, so the same rules run against the browser's complaints.
 * Either way a duplicate throws `DuplicateReportError` and no new complaint is created.
 */
export async function submitReport(
  input: NewComplaint,
  accountId: string | null,
  role: Role | null = null,
): Promise<Complaint> {
  if (accountId) {
    const complaint = await fileComplaint(input, accountId);
    demo.set([...demo.get(), complaint]);
    return complaint;
  }

  const photoHash = input.photo ? await hashPhotoDataUrl(input.photo) : (input.photoHash ?? null);
  const matches = detectLocalDuplicates(
    { photoHash, point: { lat: input.lat, lng: input.lng } },
    demo.get(),
  );
  const info = localDuplicateInfo(
    matches,
    (complaint) => (role !== null && role !== "resident") || isMine(complaint, accountId),
  );
  if (info) throw new DuplicateReportError(info);

  return submitComplaint({ ...input, ...(photoHash ? { photoHash } : {}) });
}

export function submitComplaint(input: NewComplaint): Complaint {
  const complaints = demo.get();
  const complaint = createComplaint({ ...input, mine: true }, complaints, new Date().toISOString());
  demo.set([...complaints, complaint]);
  persist();
  return complaint;
}

export async function moveTicket(
  id: string,
  actor: { role: Role; name: string },
  proofPhoto?: string,
): Promise<string | null> {
  const current = demo.get().find((c) => c.id === id);
  if (!current || !actionFor(actor.role, current.status)) return null;
  if (current.status === "open" && actor.role === "official") {
    return "Choose which engineer gets this complaint.";
  }
  if (isSomeoneElsesWork(current, { id: remoteAccount, name: actor.name })) {
    return `This complaint is assigned to ${current.assignee}.`;
  }

  const needsPhoto = requiresCompletionPhoto(current.status);
  if (needsPhoto && !proofPhoto) {
    return "A completion photo is required before this ticket can be marked resolved.";
  }

  if (remoteAccount) {
    // The database decides whether this person may take the step, and records who did.
    if (!current.dbId) return "This complaint could not be updated.";
    let proofUrl: string | null = null;
    if (needsPhoto) {
      try {
        proofUrl = await uploadCompletionPhoto(proofPhoto as string);
      } catch (err) {
        return err instanceof Error ? err.message : "The completion photo could not be uploaded.";
      }
    }
    const problem = await advanceComplaint(current.dbId, proofUrl);
    if (problem) {
      pushToast({ tone: "alert", text: problem });
      return problem;
    }
    await refreshRemote();
    const moved = demo.get().find((c) => c.id === id);
    if (moved) pushToast({ tone: "success", text: `${id} is now ${STATUS_LABEL[moved.status].toLowerCase()}.` });
    return null;
  }

  const next = advance(current, new Date().toISOString(), actorFor(actor.role, actor.name, current), proofPhoto);
  if (next === current) return null;
  demo.set(demo.get().map((c) => (c.id === id ? next : c)));
  persist();
  pushToast({ tone: "success", text: `${id} is now ${STATUS_LABEL[next.status].toLowerCase()}.` });
  return null;
}

/**
 * Gives an open (or not yet started) complaint to one engineer. Database complaints go
 * through assign_ticket, which checks the role, ward and corporation and tells the engineer.
 * Returns a message to show, or null when it worked.
 */
export async function assignTicket(
  id: string,
  engineer: { id: string | null; name: string },
): Promise<string | null> {
  const current = demo.get().find((c) => c.id === id);
  if (!current) return "That complaint was not found.";
  if (current.status !== "open" && current.status !== "assigned") {
    return "Work on this complaint has already started, so it cannot be reassigned.";
  }

  if (remoteAccount) {
    if (!current.dbId || !engineer.id) return "This complaint could not be updated.";
    const problem = await assignComplaint(current.dbId, engineer.id);
    if (problem) return problem;
    await refreshRemote();
  } else {
    const now = new Date().toISOString();
    const next: Complaint = {
      ...current,
      status: "assigned",
      assignee: engineer.name,
      updatedAt: now,
      history: [...current.history, { status: "assigned", at: now }],
    };
    demo.set(demo.get().map((c) => (c.id === id ? next : c)));
    persist();
  }
  pushToast({ tone: "success", text: `${id} is now assigned to ${engineer.name}.` });
  return null;
}

/** Anything late and being worked on goes to a senior engineer (browser complaints only). */
function runEscalations() {
  const { complaints, escalated } = escalateOverdue(demo.get(), new Date().toISOString());
  if (escalated.length === 0) return;

  demo.set(complaints);
  persist();
  pushToast({
    tone: "alert",
    text:
      escalated.length === 1
        ? `${escalated[0].id} in ${escalated[0].area} missed its deadline and went to a senior engineer.`
        : `${escalated.length} tickets missed their deadline and went to a senior engineer.`,
  });
}

/** Keeps the clock and deadlines current. Database complaints are escalated by the database itself. */
export function startDemo(): () => void {
  clock.set(Date.now());

  const timer = window.setInterval(() => {
    clock.set(Date.now());
    if (remoteAccount) void refreshRemote();
    else runEscalations();
  }, TICK_MS);
  return () => window.clearInterval(timer);
}
