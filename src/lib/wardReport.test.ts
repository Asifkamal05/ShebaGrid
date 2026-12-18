import { describe, expect, it } from "vitest";
import { complaint } from "./fixtures";
import type { Complaint, Hotspot } from "./types";
import {
  averageFixHours,
  buildWardRows,
  dhakaMonth,
  monthLabel,
  monthOptions,
  reportPayload,
} from "./wardReport";

const DEC = "2026-12-10T08:00:00.000Z";
const NOV = "2026-11-10T08:00:00.000Z";

const motijheel = (c: Complaint): Complaint => ({
  ...c,
  area: "Motijheel",
  corporation: "DSCC",
  ward: 10,
  zoneId: "motijheel",
});

const hotspot = (over: Partial<Hotspot> = {}): Hotspot =>
  ({
    id: "H1",
    key: "SG-0001",
    complaintIds: [],
    count: 3,
    category: "pothole",
    area: "Mirpur-10",
    corporation: "DNCC",
    ward: 2,
    radiusM: 50,
    factors: { frequency: 0, recurrence: 0, severity: 0, urgency: 0, proximity: 0 },
    score: 0.5,
    level: "medium",
    nearby: [],
    lat: 23.8,
    lng: 90.37,
    ...over,
  }) as Hotspot;

describe("months", () => {
  it("uses Dhaka time, so 23:30 UTC on 30 Nov is already December", () => {
    expect(dhakaMonth("2026-11-30T23:30:00.000Z")).toBe("2026-12");
    expect(dhakaMonth("2026-11-30T17:00:00.000Z")).toBe("2026-11");
  });

  it("labels months and all time", () => {
    expect(monthLabel("2026-12")).toBe("December 2026");
    expect(monthLabel("all")).toBe("All time");
  });

  it("offers each month with a report, newest first, plus the current month", () => {
    const list = [complaint("open", { reportedAt: NOV }), complaint("open", { reportedAt: NOV })];
    expect(monthOptions(list, "2027-01-02T00:00:00.000Z")).toEqual(["2027-01", "2026-11"]);
  });

  it("leaves out the current month before the clock is known", () => {
    expect(monthOptions([complaint("open", { reportedAt: NOV })], new Date(0).toISOString())).toEqual([
      "2026-11",
    ]);
  });
});

describe("averageFixHours", () => {
  it("averages report-to-fix time over fixed tickets only, to one decimal", () => {
    // The fixture moves one step per hour, so "resolved" comes 3 hours after the report.
    expect(averageFixHours([complaint("resolved"), complaint("verified"), complaint("open")])).toBe(3);
  });

  it("shows a dash when nothing is fixed", () => {
    expect(averageFixHours([complaint("open")])).toBe("-");
    expect(averageFixHours([])).toBe("-");
  });
});

describe("buildWardRows", () => {
  const list = [
    complaint("open", { id: "SG-0001", reportedAt: DEC }),
    complaint("resolved", { id: "SG-0002", reportedAt: DEC, category: "open-manhole" }),
    complaint("open", { id: "SG-0003", reportedAt: DEC, category: "open-manhole" }),
    motijheel(complaint("verified", { id: "SG-0004", reportedAt: DEC, category: "waterlogging" })),
    complaint("open", { id: "SG-0005", reportedAt: NOV }),
  ];

  it("makes one row per ward, busiest first, and a total row", () => {
    const rows = buildWardRows({
      complaints: list,
      hotspots: [hotspot()],
      month: "2026-12",
      corporation: "all",
      scope: "wards",
    });
    expect(rows).toEqual([
      {
        wardOrArea: "Mirpur-10, ward 2 (DNCC)",
        totalComplaints: 3,
        resolvedCount: 1,
        avgResolutionHours: 3,
        hotspotCount: 1,
        topCategory: "Open manhole",
      },
      {
        wardOrArea: "Motijheel, ward 10 (DSCC)",
        totalComplaints: 1,
        resolvedCount: 1,
        avgResolutionHours: 3,
        hotspotCount: 0,
        topCategory: "Waterlogging",
      },
      {
        wardOrArea: "All wards in this report",
        totalComplaints: 4,
        resolvedCount: 2,
        avgResolutionHours: 3,
        hotspotCount: 1,
        topCategory: "Open manhole",
      },
    ]);
  });

  it("counts every month for all time", () => {
    const rows = buildWardRows({ complaints: list, hotspots: [], month: "all", corporation: "all", scope: "wards" });
    expect(rows.at(-1)?.totalComplaints).toBe(5);
  });

  it("keeps to one corporation", () => {
    const rows = buildWardRows({ complaints: list, hotspots: [], month: "all", corporation: "DSCC", scope: "wards" });
    expect(rows.map((r) => r.wardOrArea)).toEqual(["Motijheel, ward 10 (DSCC)", "All wards in this report"]);
  });

  it("keeps only wards with a hotspot for the hotspot summary", () => {
    const rows = buildWardRows({
      complaints: list,
      hotspots: [hotspot(), hotspot({ id: "H2", key: "SG-0003" })],
      month: "all",
      corporation: "all",
      scope: "hotspots",
    });
    expect(rows.map((r) => r.wardOrArea)).toEqual(["Mirpur-10, ward 2 (DNCC)", "All wards in this report"]);
    expect(rows[0].hotspotCount).toBe(2);
    expect(rows[1].totalComplaints).toBe(4);
  });

  it("returns no rows, and no total, when nothing matches", () => {
    expect(
      buildWardRows({ complaints: list, hotspots: [], month: "2025-01", corporation: "all", scope: "wards" }),
    ).toEqual([]);
  });

  it("keeps Bangla area names as they are", () => {
    const bangla = { ...complaint("open", { reportedAt: DEC }), area: "মিরপুর-১০" };
    const rows = buildWardRows({ complaints: [bangla], hotspots: [], month: "all", corporation: "all", scope: "wards" });
    expect(rows[0].wardOrArea).toBe("মিরপুর-১০, ward 2 (DNCC)");
  });
});

describe("reportPayload", () => {
  it("names the file after the report, corporation and month", () => {
    const payload = reportPayload({
      complaints: [complaint("open", { reportedAt: DEC })],
      hotspots: [],
      month: "2026-12",
      corporation: "DNCC",
      scope: "wards",
    });
    expect(payload.filenamePrefix).toBe("shebagrid-ward-report-dncc-dec-2026");
    expect(payload.title).toBe("Shebagrid ward performance report");
    expect(payload.subtitle).toContain("DNCC, December 2026");
    expect(payload.rows).toHaveLength(2);
  });

  it("titles the hotspot summary", () => {
    const payload = reportPayload({ complaints: [], hotspots: [], month: "all", corporation: "all", scope: "hotspots" });
    expect(payload.title).toBe("Shebagrid recurring hotspot summary");
    expect(payload.filenamePrefix).toBe("shebagrid-hotspot-report-dncc-dscc-all-time");
  });
});
