import { setDemoCookie } from "../demo";
import { DEMO_ACCOUNTS, ROLES } from "../people";
import type { Corporation, Role } from "../types";
import { createStore } from "./create-store";

/** A real Supabase account. Demo accounts have none. */
export interface Account {
  id: string;
  name: string;
  /** Where a staff account works, from its profile. Empty means no limit. */
  corporation?: Corporation | null;
  ward?: number | null;
}

export interface SessionState {
  /** False until the browser has been asked who is signed in. */
  hydrated: boolean;
  role: Role | null;
  account: Account | null;
  /** Which demo account is signed in (see DEMO_ACCOUNTS); null for real accounts. */
  persona: string | null;
}

const KEY = "shebagrid.session";
const ACCOUNT_KEY = "shebagrid.account";
const PERSONA_KEY = "shebagrid.persona";

/** The state before the browser is asked: what the server renders, signed out. */
export const SERVER_SESSION: SessionState = {
  hydrated: false,
  role: null,
  account: null,
  persona: null,
};

export const session = createStore<SessionState>(SERVER_SESSION);

/** The saved demo account, if it is one for this role. */
function readPersona(role: Role): string | null {
  try {
    const id = localStorage.getItem(PERSONA_KEY);
    return DEMO_ACCOUNTS.some((p) => p.id === id && p.role === role) ? id : null;
  } catch {
    return null;
  }
}

function readAccount(): Account | null {
  try {
    const saved = JSON.parse(localStorage.getItem(ACCOUNT_KEY) ?? "null");
    return saved && typeof saved.id === "string" && typeof saved.name === "string" ? saved : null;
  } catch {
    return null;
  }
}

/** Loads the session once the page is in the browser. */
export function hydrateSession() {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(KEY);
  } catch {
    // Treated as signed out.
  }
  const role = ROLES.find((r) => r === saved) ?? null;
  const account = role ? readAccount() : null;
  const persona = role && !account ? readPersona(role) : null;
  setDemoCookie(role && !account ? role : null);
  session.set({ hydrated: true, role, account, persona });
}

export function signIn(role: Role, account: Account | null = null, persona: string | null = null) {
  const demoPersona = account ? null : persona;
  try {
    localStorage.setItem(KEY, role);
    setDemoCookie(account ? null : role);
    if (account) localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account));
    else localStorage.removeItem(ACCOUNT_KEY);
    if (demoPersona) localStorage.setItem(PERSONA_KEY, demoPersona);
    else localStorage.removeItem(PERSONA_KEY);
  } catch {
    // The session then lasts until the page is closed.
  }
  session.set({ hydrated: true, role, account, persona: demoPersona });
}

export function signOut() {
  try {
    localStorage.removeItem(KEY);
    localStorage.removeItem(ACCOUNT_KEY);
    localStorage.removeItem(PERSONA_KEY);
    setDemoCookie(null);
  } catch {
    // Nothing to remove.
  }
  session.set({ hydrated: true, role: null, account: null, persona: null });
}
