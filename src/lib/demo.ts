import { ROLES } from "./people";
import type { Role } from "./types";

/** Set NEXT_PUBLIC_DEMO_ACCOUNTS=off to turn the demo accounts off, for the real deployment. */
export const DEMO_ENABLED = process.env.NEXT_PUBLIC_DEMO_ACCOUNTS !== "off";

/** Tells the server which demo account is open, since demo accounts have no Supabase sign-in. */
export const DEMO_COOKIE = "sg-demo-role";

/** The role named by a demo cookie value, or null if it is missing or not a role. */
export function demoRoleFrom(value: string | undefined): Role | null {
  return ROLES.find((r) => r === value) ?? null;
}

/** Saves, or with null removes, the demo role cookie. Browser only. */
export function setDemoCookie(role: Role | null) {
  document.cookie = role
    ? `${DEMO_COOKIE}=${role}; path=/; max-age=604800; samesite=lax`
    : `${DEMO_COOKIE}=; path=/; max-age=0; samesite=lax`;
}
