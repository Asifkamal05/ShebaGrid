import { setDemoCookie } from "../demo";
import { ROLES } from "../people";
import type { Role } from "../types";
import { createStore } from "./create-store";

/** A real Supabase account. Demo accounts have none. */
export interface Account {
  id: string;
  name: string;
}

export interface SessionState {
  /** False until the browser has been asked who is signed in. */
  hydrated: boolean;
  role: Role | null;
  account: Account | null;
}

const KEY = "shebagrid.session";
const ACCOUNT_KEY = "shebagrid.account";

export const session = createStore<SessionState>({ hydrated: false, role: null, account: null });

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
  setDemoCookie(role && !account ? role : null);
  session.set({ hydrated: true, role, account });
}

export function signIn(role: Role, account: Account | null = null) {
  try {
    localStorage.setItem(KEY, role);
    setDemoCookie(account ? null : role);
    if (account) localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account));
    else localStorage.removeItem(ACCOUNT_KEY);
  } catch {
    // The session then lasts until the page is closed.
  }
  session.set({ hydrated: true, role, account });
}

export function signOut() {
  try {
    localStorage.removeItem(KEY);
    localStorage.removeItem(ACCOUNT_KEY);
    setDemoCookie(null);
  } catch {
    // Nothing to remove.
  }
  session.set({ hydrated: true, role: null, account: null });
}
