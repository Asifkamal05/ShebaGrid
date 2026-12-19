import { describe, expect, it } from "vitest";
import { timelineRows } from "./timeline";
import type { Status, StatusEvent } from "./types";

function events(...steps: [Status, string][]): StatusEvent[] {
  return steps.map(([status, at]) => ({ status, at }));
}

const statuses = (rows: { status: Status }[]) => rows.map((r) => r.status);

describe("ticket timeline", () => {
  it("shows a new ticket as opened, with the four steps still to come", () => {
    const rows = timelineRows(events(["open", "2026-12-17T08:00:00.000Z"]));
    expect(rows).toEqual([
      { status: "open", at: "2026-12-17T08:00:00.000Z" },
      { status: "assigned" },
      { status: "in-progress" },
      { status: "resolved" },
      { status: "verified" },
    ]);
  });

  it("keeps the steps that happened in the order they happened, with their times", () => {
    const rows = timelineRows(
      events(
        ["open", "2026-12-17T08:00:00.000Z"],
        ["assigned", "2026-12-17T09:00:00.000Z"],
        ["in-progress", "2026-12-17T10:00:00.000Z"],
      ),
    );
    expect(rows.slice(0, 3).map((r) => r.at)).toEqual([
      "2026-12-17T08:00:00.000Z",
      "2026-12-17T09:00:00.000Z",
      "2026-12-17T10:00:00.000Z",
    ]);
    expect(statuses(rows)).toEqual(["open", "assigned", "in-progress", "resolved", "verified"]);
    expect(rows.slice(3).every((r) => r.at === undefined)).toBe(true);
  });

  it("has nothing left to come once the ticket is verified", () => {
    const rows = timelineRows(
      events(
        ["open", "2026-12-17T08:00:00.000Z"],
        ["assigned", "2026-12-17T09:00:00.000Z"],
        ["in-progress", "2026-12-17T10:00:00.000Z"],
        ["resolved", "2026-12-17T11:00:00.000Z"],
        ["verified", "2026-12-17T12:00:00.000Z"],
      ),
    );
    expect(rows).toHaveLength(5);
    expect(rows.every((r) => r.at !== undefined)).toBe(true);
  });

  it("after an escalation, shows work starting again, then resolve and verify", () => {
    const rows = timelineRows(
      events(
        ["open", "2026-12-17T08:00:00.000Z"],
        ["assigned", "2026-12-17T09:00:00.000Z"],
        ["escalated", "2026-12-18T09:00:00.000Z"],
      ),
    );
    expect(statuses(rows)).toEqual([
      "open",
      "assigned",
      "escalated",
      "in-progress",
      "resolved",
      "verified",
    ]);
    expect(rows[2].at).toBe("2026-12-18T09:00:00.000Z");
  });

  it("keeps the full history when a senior engineer takes over an escalated ticket", () => {
    const rows = timelineRows(
      events(
        ["open", "2026-12-17T08:00:00.000Z"],
        ["assigned", "2026-12-17T09:00:00.000Z"],
        ["escalated", "2026-12-18T09:00:00.000Z"],
        ["in-progress", "2026-12-18T10:00:00.000Z"],
      ),
    );
    expect(statuses(rows)).toEqual([
      "open",
      "assigned",
      "escalated",
      "in-progress",
      "resolved",
      "verified",
    ]);
    expect(rows.filter((r) => r.at).length).toBe(4);
  });
});
