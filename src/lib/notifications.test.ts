import { describe, expect, it } from "vitest";
import {
  NOTIFICATION_KINDS,
  describeNotification,
  groupNotifications,
  kindLabel,
  parseNotificationRow,
  relativeTime,
  unreadCount,
  type AppNotification,
} from "./notifications";

function note(overrides: Partial<AppNotification> = {}): AppNotification {
  return {
    id: 1,
    kind: "new_in_ward",
    ticketId: "ticket-1",
    ticketCode: "SG-0001",
    title: "New complaint in your ward",
    body: "SG-0001 · Pothole needs attention.",
    readAt: null,
    createdAt: "2026-12-07T01:00:00.000Z",
    ...overrides,
  };
}

describe("parsing notification rows", () => {
  it("maps a database row to the app's notification", () => {
    expect(
      parseNotificationRow({
        id: 7,
        kind: "assigned",
        ticket_id: "ticket-9",
        ticket_code: "SG-0012",
        title: "Complaint assigned",
        body: "SG-0012 was assigned to an engineer.",
        read_at: null,
        created_at: "2026-12-07T01:00:00Z",
      }),
    ).toEqual({
      id: 7,
      kind: "assigned",
      ticketId: "ticket-9",
      ticketCode: "SG-0012",
      title: "Complaint assigned",
      body: "SG-0012 was assigned to an engineer.",
      readAt: null,
      createdAt: "2026-12-07T01:00:00.000Z",
    });
  });

  it("accepts a string id and finds the ticket code in the text when the column is missing", () => {
    const parsed = parseNotificationRow({
      id: "8",
      kind: "resolved",
      title: "Complaint resolved",
      body: "SG-0042 was marked resolved. Please check the work.",
      created_at: "2026-12-07T01:00:00Z",
    });
    expect(parsed?.id).toBe(8);
    expect(parsed?.ticketCode).toBe("SG-0042");
  });

  it("ignores a bad read time but keeps the notification", () => {
    const parsed = parseNotificationRow({
      id: 9,
      kind: "verified",
      title: "Complaint verified",
      body: "SG-0003 was verified.",
      read_at: "not a date",
      created_at: "2026-12-07T01:00:00Z",
    });
    expect(parsed?.readAt).toBeNull();
  });

  it("rejects rows without an id or a known kind", () => {
    expect(parseNotificationRow(null)).toBeNull();
    expect(parseNotificationRow({})).toBeNull();
    expect(parseNotificationRow({ id: 1, kind: "nope" })).toBeNull();
    expect(parseNotificationRow({ kind: "assigned" })).toBeNull();
  });
});

describe("unread count", () => {
  it("counts only notifications without a read time", () => {
    const items = [
      note({ id: 1 }),
      note({ id: 2, readAt: "2026-12-07T02:00:00.000Z" }),
      note({ id: 3 }),
    ];
    expect(unreadCount(items)).toBe(2);
    expect(unreadCount([])).toBe(0);
  });
});

describe("today and earlier", () => {
  it("uses the Dhaka day, not the visitor's clock", () => {
    // 10:00 UTC on 7 December is 16:00 in Dhaka.
    const now = new Date("2026-12-07T10:00:00.000Z");
    const justBefore = note({ id: 1, createdAt: "2026-12-06T17:59:00.000Z" });
    const midnight = note({ id: 2, createdAt: "2026-12-06T18:00:00.000Z" });
    const later = note({ id: 3, createdAt: "2026-12-07T09:00:00.000Z" });

    const groups = groupNotifications([later, midnight, justBefore], now);
    expect(groups.today.map((item) => item.id)).toEqual([3, 2]);
    expect(groups.earlier.map((item) => item.id)).toEqual([1]);
  });

  it("puts an unreadable date with the earlier ones", () => {
    const groups = groupNotifications(
      [note({ createdAt: "not a date" })],
      new Date("2026-12-07T10:00:00.000Z"),
    );
    expect(groups.today).toHaveLength(0);
    expect(groups.earlier).toHaveLength(1);
  });
});

describe("text for each kind", () => {
  it("gives every kind a title naming the ticket and a body", () => {
    for (const kind of NOTIFICATION_KINDS) {
      const text = describeNotification(kind, "SG-0001", "Pothole");
      expect(text.title.length).toBeGreaterThan(0);
      expect(text.title).toContain("SG-0001");
      expect(text.body.length).toBeGreaterThan(0);
      expect(kindLabel(kind).length).toBeGreaterThan(0);
    }
  });

  it("names the category for a new complaint in the ward", () => {
    expect(describeNotification("new_in_ward", "SG-0001", "Waterlogging").body).toContain(
      "Waterlogging",
    );
  });
});

describe("wording matches the database trigger", () => {
  it("puts the ticket number in every title and the category and area in every body", () => {
    for (const kind of NOTIFICATION_KINDS) {
      const text = describeNotification(kind, "SG-0012", "Pothole in Mirpur-10");
      expect(text.title).toContain("SG-0012");
      expect(text.body).toContain("Pothole in Mirpur-10");
    }
  });

  it("uses the plain status sentence for work in progress", () => {
    expect(describeNotification("in_progress", "SG-0012", "Pothole").title).toBe(
      "SG-0012 is now in progress",
    );
  });

  it("fills in text for a row that arrives without any", () => {
    const parsed = parseNotificationRow({
      id: 3,
      kind: "escalated",
      ticket_code: "SG-0007",
      title: "",
      body: null,
      created_at: "2026-12-07T01:00:00Z",
    });
    expect(parsed?.title).toBe("SG-0007 has been escalated");
    expect(parsed?.body.length).toBeGreaterThan(0);
  });
});

describe("relative time", () => {
  const now = new Date("2026-12-07T10:00:00.000Z");
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();

  it("reads naturally from seconds to days", () => {
    expect(relativeTime(ago(20_000), now)).toBe("just now");
    expect(relativeTime(ago(60_000), now)).toBe("1 minute ago");
    expect(relativeTime(ago(5 * 60_000), now)).toBe("5 minutes ago");
    expect(relativeTime(ago(3 * 3_600_000), now)).toBe("3 hours ago");
    expect(relativeTime(ago(30 * 3_600_000), now)).toBe("yesterday");
    expect(relativeTime(ago(4 * 86_400_000), now)).toBe("4 days ago");
  });

  it("treats a time in the future as just now and a bad date as blank", () => {
    expect(relativeTime(new Date(now.getTime() + 60_000).toISOString(), now)).toBe("just now");
    expect(relativeTime("not a date", now)).toBe("");
  });
});
