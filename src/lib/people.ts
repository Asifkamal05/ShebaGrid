import type { Corporation, Persona, Role } from "./types";

/** Demo accounts for the prototype's sign-in. The names are made up. */
export const PERSONAS: Record<Role, Persona> = {
  resident: {
    id: "resident",
    role: "resident",
    name: "Farhana Islam",
    initials: "FI",
    title: "Resident, Mirpur-10",
    corporation: "DNCC",
  },
  engineer: {
    id: "engineer",
    role: "engineer",
    name: "Engr. N. Akter",
    initials: "NA",
    title: "Ward engineer, Ward 2",
    corporation: "DNCC",
    ward: 2,
  },
  senior: {
    id: "senior",
    role: "senior",
    name: "Engr. S. Rahman",
    initials: "SR",
    title: "Senior engineer",
    corporation: "DNCC",
  },
  official: {
    id: "official",
    role: "official",
    name: "Md. Kamal Hossain",
    initials: "KH",
    title: "Executive engineer",
    corporation: "DNCC",
  },
};

/** More staff to sign in as, so work can be given to one engineer out of several. */
const MORE_STAFF: Persona[] = [
  {
    id: "engineer-ward-2b",
    role: "engineer",
    name: "Engr. R. Chowdhury",
    initials: "RC",
    title: "Ward engineer, Ward 2",
    corporation: "DNCC",
    ward: 2,
  },
  {
    id: "engineer-ward-15",
    role: "engineer",
    name: "Engr. T. Islam",
    initials: "TI",
    title: "Ward engineer, Ward 15",
    corporation: "DSCC",
    ward: 15,
  },
  {
    id: "official-dscc",
    role: "official",
    name: "Engr. M. Hasan",
    initials: "MH",
    title: "Executive engineer",
    corporation: "DSCC",
  },
];

/** Every demo account, grouped by role in the order the sign-in page lists them. */
export const DEMO_ACCOUNTS: Persona[] = (["resident", "engineer", "senior", "official"] as Role[]).flatMap(
  (role) => [PERSONAS[role], ...MORE_STAFF.filter((p) => p.role === role)],
);

/** The demo person signed in: the one chosen, or the first for the role. */
export function personaFor(role: Role, personaId?: string | null): Persona {
  const chosen = DEMO_ACCOUNTS.find((p) => p.id === personaId);
  return chosen && chosen.role === role ? chosen : PERSONAS[role];
}

/** Where this person works: from the profile for an account, from the demo persona otherwise. */
export function staffArea(
  role: Role,
  account: { corporation?: Corporation | null; ward?: number | null } | null | undefined,
  personaId?: string | null,
): { corporation: Corporation | null; ward: number | null } {
  if (account) return { corporation: account.corporation ?? null, ward: account.ward ?? null };
  const persona = personaFor(role, personaId);
  return { corporation: persona.corporation, ward: persona.ward ?? null };
}

/** The name to show for whoever is signed in: their own for an account, the demo persona's otherwise. */
export function displayName(
  role: Role,
  account: { name: string } | null | undefined,
  personaId?: string | null,
): string {
  return account?.name ?? personaFor(role, personaId).name;
}

export const ROLES: Role[] = ["resident", "engineer", "senior", "official"];

export const ROLE_LABEL: Record<Role, string> = {
  resident: "Resident",
  engineer: "Ward engineer",
  senior: "Senior engineer",
  official: "Official",
};

export function isOfficer(role: Role | null): boolean {
  return role === "engineer" || role === "senior" || role === "official";
}

/** Who is responsible for a ward; here the post is recorded rather than a name. */
export function wardEngineer(corporation: Corporation, ward: number): string {
  return `Ward ${ward} engineer, ${corporation}`;
}

/** Where each kind of person lands after signing in. */
export function roleHome(role: Role): string {
  return role === "resident" ? "/complaints" : "/dashboard";
}

export const RESIDENTS: Role[] = ["resident"];
export const OFFICERS: Role[] = ["engineer", "senior", "official"];

/** Whether a role may open a page. The server checks this before the page is sent. */
export function canOpen(role: Role, path: string): boolean {
  if (path === "/report" || path === "/complaints") return role === "resident";
  if (path.startsWith("/complaints/")) return true;
  if (path.startsWith("/dashboard") || path.startsWith("/hotspots")) return isOfficer(role);
  return true;
}

/** Where to send someone who may not open this page, or null if they may. */
export function gateRedirect(role: Role | null, path: string): string | null {
  if (!role) return `/login?next=${encodeURIComponent(path)}`;
  return canOpen(role, path) ? null : roleHome(role);
}
