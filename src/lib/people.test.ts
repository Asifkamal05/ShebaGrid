import { describe, expect, it } from "vitest";
import { DEMO_ACCOUNTS, displayName, gateRedirect, personaFor } from "./people";

describe("gateRedirect", () => {
  it("sends people who are not signed in to sign in, then back to the page", () => {
    expect(gateRedirect(null, "/dashboard")).toBe("/login?next=%2Fdashboard");
    expect(gateRedirect(null, "/complaints/SG-0001")).toBe("/login?next=%2Fcomplaints%2FSG-0001");
  });

  it("keeps officers out of resident pages and residents out of officer pages", () => {
    expect(gateRedirect("resident", "/dashboard")).toBe("/complaints");
    expect(gateRedirect("resident", "/hotspots")).toBe("/complaints");
    expect(gateRedirect("engineer", "/report")).toBe("/dashboard");
    expect(gateRedirect("official", "/complaints")).toBe("/dashboard");
  });

  it("lets people open the pages meant for their role", () => {
    expect(gateRedirect("resident", "/report")).toBeNull();
    expect(gateRedirect("resident", "/complaints")).toBeNull();
    expect(gateRedirect("senior", "/dashboard")).toBeNull();
    expect(gateRedirect("engineer", "/hotspots")).toBeNull();
    expect(gateRedirect("engineer", "/complaints/SG-0001")).toBeNull();
  });
});

describe("displayName", () => {
  it("shows the signed-in person's own name", () => {
    expect(displayName("engineer", { name: "Hamimul Haque" })).toBe("Hamimul Haque");
  });

  it("falls back to the demo persona when there is no account", () => {
    expect(displayName("engineer", null)).toBe("Engr. N. Akter");
    expect(displayName("official", undefined)).toBe("Md. Kamal Hossain");
  });
});

describe("demo accounts", () => {
  it("lists two ward 2 engineers and staff for both corporations", () => {
    const engineers = DEMO_ACCOUNTS.filter((p) => p.role === "engineer");
    expect(engineers.filter((p) => p.ward === 2 && p.corporation === "DNCC").map((p) => p.name)).toEqual([
      "Engr. N. Akter",
      "Engr. R. Chowdhury",
    ]);
    expect(engineers.some((p) => p.corporation === "DSCC")).toBe(true);
    expect(DEMO_ACCOUNTS.filter((p) => p.role === "official").map((p) => p.corporation)).toEqual(["DNCC", "DSCC"]);
    expect(new Set(DEMO_ACCOUNTS.map((p) => p.id)).size).toBe(DEMO_ACCOUNTS.length);
  });

  it("names the demo account that is signed in", () => {
    expect(displayName("engineer", null, "engineer-ward-2b")).toBe("Engr. R. Chowdhury");
    expect(displayName("engineer", null)).toBe("Engr. N. Akter");
    // A saved account for another role is ignored.
    expect(personaFor("resident", "engineer-ward-2b").name).toBe("Farhana Islam");
    // A real account always shows its own name.
    expect(displayName("engineer", { name: "Asif" }, "engineer-ward-2b")).toBe("Asif");
  });
});
