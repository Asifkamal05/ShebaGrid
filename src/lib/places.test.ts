import { describe, expect, it } from "vitest";
import { ZONES, zoneDetails } from "./places";

describe("zoneDetails", () => {
  it("gives the area, ward and corporation to save on a profile", () => {
    const zone = ZONES.find((z) => z.id === "mirpur-10")!;
    expect(zoneDetails(zone)).toEqual({ area: "Mirpur-10", ward: "2", corporation: "DNCC" });
  });

  it("gives empty details when no zone is chosen", () => {
    expect(zoneDetails(undefined)).toEqual({ area: null, ward: null, corporation: null });
  });
});
