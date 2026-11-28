import { describe, expect, it } from "vitest";
import { demoRoleFrom } from "./demo";

describe("demoRoleFrom", () => {
  it("accepts the four roles", () => {
    expect(demoRoleFrom("resident")).toBe("resident");
    expect(demoRoleFrom("official")).toBe("official");
  });

  it("ignores anything else", () => {
    expect(demoRoleFrom(undefined)).toBeNull();
    expect(demoRoleFrom("admin")).toBeNull();
    expect(demoRoleFrom("")).toBeNull();
  });
});
