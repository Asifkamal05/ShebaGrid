import { describe, expect, it } from "vitest";
import { CATEGORY_LABEL, formatDateTime, formatDistance } from "./format";

describe("formatDateTime", () => {
  it("shows the day, short month and 24-hour time", () => {
    expect(formatDateTime("2026-10-19T05:30:00.000Z")).toBe("19 Oct, 11:30");
  });

  it("uses Dhaka time (UTC+6), so a late UTC evening is already the next day", () => {
    expect(formatDateTime("2026-11-30T23:30:00.000Z")).toBe("1 Dec, 05:30");
  });

  it("shows Dhaka midnight as 00:00, not 24:00", () => {
    expect(formatDateTime("2026-12-16T18:00:00.000Z")).toBe("17 Dec, 00:00");
  });
});

describe("formatDistance", () => {
  it("shows short distances in whole metres", () => {
    expect(formatDistance(0)).toBe("0 m");
    expect(formatDistance(12.4)).toBe("12 m");
    expect(formatDistance(20)).toBe("20 m");
  });

  it("switches to kilometres with one decimal from 1000 m", () => {
    expect(formatDistance(999)).toBe("999 m");
    expect(formatDistance(1000)).toBe("1.0 km");
    expect(formatDistance(2500)).toBe("2.5 km");
  });
});

describe("CATEGORY_LABEL", () => {
  it("has a plain label for each of the four problem types", () => {
    expect(CATEGORY_LABEL).toEqual({
      pothole: "Pothole",
      waterlogging: "Waterlogging",
      "open-manhole": "Open manhole",
      other: "Other hazard",
    });
  });
});
