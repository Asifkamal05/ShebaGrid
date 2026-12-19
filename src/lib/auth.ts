import type { User } from "@supabase/supabase-js";
import { authMessage } from "./authMessages";
import { ROLES } from "./people";
import { session, signIn, signOut } from "./store/session";
import { supabase } from "./supabase";
import type { Corporation, Role } from "./types";

function readProfile(userId: string) {
  return supabase
    .from("profiles")
    .select("full_name, role, ward, corporation")
    .eq("id", userId)
    .maybeSingle();
}

interface Profile {
  full_name: string | null;
  role: string;
  ward?: string | null;
  corporation?: string | null;
}

/** Opens the app's session for this person, using the role and name from their profile. */
function openSession(user: User, profile: Profile | null): Role {
  const role = ROLES.find((r) => r === profile?.role) ?? "resident";
  const ward = Number(profile?.ward);
  const corporation: Corporation | null =
    profile?.corporation === "DNCC" || profile?.corporation === "DSCC" ? profile.corporation : null;
  signIn(role, {
    id: user.id,
    name: profile?.full_name || user.email || "Resident",
    corporation,
    ward: Number.isInteger(ward) && ward > 0 ? ward : null,
  });
  return role;
}

/**
 * Starts the app's session for whoever is signed in to Supabase.
 * The role comes from their row in the profiles table; new accounts are residents.
 * Returns the role, or null if nobody is signed in.
 */
export async function startSession(): Promise<Role | null> {
  const { data } = await supabase.auth.getSession();
  const user = data.session?.user;
  if (!user) return null;

  const { data: profile } = await readProfile(user.id);
  return openSession(user, profile);
}

/**
 * Re-checks a signed-in account when the site opens, so a role changed in the database
 * shows up without signing in again, and a sign-in that has ended is dropped.
 */
export async function refreshAccount() {
  const account = session.get().account;
  if (!account) return;

  const { data } = await supabase.auth.getSession();
  const user = data.session?.user;
  if (!user || user.id !== account.id) return signOut();

  const { data: profile, error } = await readProfile(user.id);
  if (!error) openSession(user, profile);
}

/** True when a resident has not chosen their area yet. Google sign-ups start without one. */
export async function needsArea(): Promise<boolean> {
  const { data } = await supabase.auth.getSession();
  const user = data.session?.user;
  if (!user) return false;

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, area")
    .eq("id", user.id)
    .maybeSingle();
  return (profile?.role ?? "resident") === "resident" && !profile?.area;
}

/** Sends the person to Google. Returns an error message, or null if the redirect started. */
export async function continueWithGoogle(): Promise<string | null> {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${window.location.origin}/auth/callback` },
  });
  return error ? authMessage(error.message) : null;
}

/** Opens a demo account. A real sign-in left over is dropped, so the demo role is the one that counts. */
export async function signInAsDemo(role: Role, persona: string | null = null) {
  await supabase.auth.signOut({ scope: "local" });
  signIn(role, null, persona);
}

/** Signs out of the app and of Supabase. */
export async function signOutEverywhere() {
  signOut();
  await supabase.auth.signOut();
}
