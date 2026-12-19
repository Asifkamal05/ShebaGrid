import { describe, expect, it } from "vitest";
import { NOW, complaint, later } from "./fixtures";
import {
  actionForTicket,
  advance,
  compareByPriority,
  escalateOverdue,
  inViewerArea,
  isSomeoneElsesWork,
  needsEscalation,
  summarize,
} from "./queue";
import { isClosed, isOverdue } from "./sla";

// Reported 6 h before NOW. Urgency 5 is due after 24 h, so these are due at 18 h from reporting.
const onTime = (id: string, urgency = 3 as const) => complaint("assigned", { id, urgency });
const late = (id: string, hoursLate: number) =>
  complaint("assigned", { id, urgency: 5, reportedAt: later(NOW, -24 - hoursLate) });

describe("compareByPriority", () => {
  const tickets = [
    complaint("verified", { id: "SG-0001", urgency: 5 }),
    onTime("SG-0002"),
    late("SG-0003", 2),
    complaint("open", { id: "SG-0004", urgency: 5 }),
    late("SG-0005", 9),
    complaint("resolved", { id: "SG-0006" }),
  ];
  const sorted = [...tickets].sort(compareByPriority(NOW));

  it("puts open work before closed work", () => {
    const firstClosed = sorted.findIndex((c) => isClosed(c.status));
    expect(sorted.slice(firstClosed).every((c) => isClosed(c.status))).toBe(true);
    expect(sorted.slice(0, firstClosed).some((c) => isClosed(c.status))).toBe(false);
  });

  it("puts overdue tickets first, the most overdue at the top", () => {
    expect(sorted.slice(0, 2).map((c) => c.id)).toEqual(["SG-0005", "SG-0003"]);
    expect(sorted.slice(0, 2).every((c) => isOverdue(c, NOW))).toBe(true);
  });

  it("then puts the more urgent ticket first", () => {
    const rest = sorted.filter((c) => !isClosed(c.status) && !isOverdue(c, NOW));
    expect(rest.map((c) => c.id)).toEqual(["SG-0004", "SG-0002"]);
  });
});

describe("summarize", () => {
  it("counts open, overdue, escalated and recently fixed tickets", () => {
    const s = summarize(
      [
        onTime("SG-0001"),
        late("SG-0002", 1),
        complaint("escalated", { id: "SG-0003", urgency: 5, reportedAt: later(NOW, -30) }),
        complaint("verified", { id: "SG-0004" }),
        complaint("resolved", { id: "SG-0005", reportedAt: later(NOW, -24 * 20) }),
      ],
      NOW,
    );
    expect(s.open).toBe(3);
    expect(s.overdue).toBe(2);
    expect(s.escalated).toBe(1);
    expect(s.fixedThisWeek).toBe(1);
  });

  it("is all zeros with no complaints", () => {
    expect(summarize([], NOW)).toEqual({ open: 0, overdue: 0, escalated: 0, fixedThisWeek: 0 });
  });
});

describe("advance", () => {
  it("moves a ticket one step, assigns it and records the time", () => {
    const open = complaint("open");
    const next = advance(open, NOW, "Engr. Test");
    expect(next.status).toBe("assigned");
    expect(next.assignee).toBe("Engr. Test");
    expect(next.history.at(-1)).toEqual({ status: "assigned", at: NOW });
    expect(open.status).toBe("open");
  });

  it("keeps the engineer who already has the ticket", () => {
    const next = advance(complaint("assigned", { assignee: "Ward 2 engineer, DNCC" }), NOW, "Engr. Other");
    expect(next.status).toBe("in-progress");
    expect(next.assignee).toBe("Ward 2 engineer, DNCC");
  });

  it("hands an escalated ticket to whoever takes it over", () => {
    expect(advance(complaint("escalated"), NOW, "Engr. S. Rahman").assignee).toBe("Engr. S. Rahman");
  });

  it("leaves a verified ticket alone", () => {
    const verified = complaint("verified");
    expect(advance(verified, NOW)).toBe(verified);
  });

  it("keeps a photo when marking the work resolved, and refuses without one", () => {
    const working = complaint("in-progress");
    expect(advance(working, NOW, "Engr. Test")).toBe(working);
    const done = advance(working, NOW, "Engr. Test", "data:image/jpeg;base64,AA");
    expect(done.status).toBe("resolved");
    expect(done.proofPhoto).toBe("data:image/jpeg;base64,AA");
    expect(done.history.at(-1)).toEqual({ status: "resolved", at: NOW });
  });
});

describe("whose work a ticket is", () => {
  const one = { id: "acc-1", name: "Engr. One" };
  const two = { id: "acc-2", name: "Engr. Two" };
  const toOne = complaint("assigned", { assignee: "Engr. One" });
  const dbToOne = { ...toOne, assigneeId: "acc-1" };

  it("compares accounts for database tickets and names for demo tickets", () => {
    expect(isSomeoneElsesWork(dbToOne, one)).toBe(false);
    expect(isSomeoneElsesWork(dbToOne, two)).toBe(true);
    // Same name, different account: still someone else's.
    expect(isSomeoneElsesWork(dbToOne, { id: "acc-9", name: "Engr. One" })).toBe(true);
    expect(isSomeoneElsesWork(toOne, { id: null, name: "Engr. One" })).toBe(false);
    expect(isSomeoneElsesWork(toOne, { id: null, name: "Engr. Two" })).toBe(true);
  });

  it("treats old tickets assigned to a ward post, and open or closed tickets, as nobody's", () => {
    const post = { ...complaint("assigned", { assignee: "Ward 2 engineer, DNCC" }), assigneeId: "official" };
    expect(isSomeoneElsesWork(post, two)).toBe(false);
    expect(isSomeoneElsesWork(complaint("open"), two)).toBe(false);
    expect(isSomeoneElsesWork({ ...dbToOne, status: "resolved" }, two)).toBe(false);
  });

  it("shows the work buttons only to the assigned engineer", () => {
    expect(actionForTicket("engineer", dbToOne, one)).toBe("Start work");
    expect(actionForTicket("engineer", dbToOne, two)).toBeNull();
    expect(actionForTicket("senior", dbToOne, two)).toBeNull();
    const inProgress = { ...dbToOne, status: "in-progress" as const };
    expect(actionForTicket("engineer", inProgress, one)).toBe("Mark resolved");
    expect(actionForTicket("engineer", inProgress, two)).toBeNull();
  });

  it("still offers the executive engineer Assign engineer and Verify", () => {
    const official = { id: "acc-o", name: "Md. Kamal Hossain" };
    expect(actionForTicket("official", complaint("open"), official)).toBe("Assign engineer");
    expect(actionForTicket("official", { ...dbToOne, status: "resolved" }, official)).toBe("Verify");
    expect(actionForTicket("engineer", complaint("open"), two)).toBe("Assign to me");
  });
});

describe("escalation", () => {
  it("escalates an assigned ticket that is past its deadline", () => {
    expect(needsEscalation(late("SG-0001", 2), NOW)).toBe(true);
    expect(needsEscalation(onTime("SG-0002"), NOW)).toBe(false);
  });

  it("does not escalate again after a senior engineer takes the ticket over (BUG-03)", () => {
    // Escalated, then taken over: in progress with the senior engineer, still past the old deadline.
    const escalated = complaint("escalated", { urgency: 5, reportedAt: later(NOW, -30) });
    const takenOver = advance(escalated, NOW, "Engr. S. Rahman");
    expect(takenOver.status).toBe("in-progress");
    expect(isOverdue(takenOver, NOW)).toBe(true);
    expect(needsEscalation(takenOver, NOW)).toBe(false);

    const { complaints, escalated: moved } = escalateOverdue([takenOver], NOW);
    expect(moved).toHaveLength(0);
    expect(complaints[0].status).toBe("in-progress");
    expect(complaints[0].assignee).toBe("Engr. S. Rahman");
  });
});

describe("staff act only in their own area (WORK-3)", () => {
  // The fixture ticket is in Mirpur-10, Ward 2, DNCC.
  const resolved = complaint("resolved");
  const open = complaint("open");

  it("hides Verify from an official of the other corporation (BUG-05)", () => {
    expect(actionForTicket("official", resolved, { id: null, name: "Engr. M. Hasan", corporation: "DSCC" })).toBeNull();
    expect(
      actionForTicket("official", resolved, { id: null, name: "Md. Kamal Hossain", corporation: "DNCC" }),
    ).toBe("Verify");
  });

  it("keeps a ward engineer to their own ward and corporation", () => {
    const ward15 = { id: null, name: "Engr. T. Islam", corporation: "DSCC" as const, ward: 15 };
    const ward2 = { id: null, name: "Engr. N. Akter", corporation: "DNCC" as const, ward: 2 };
    expect(inViewerArea("engineer", open, ward15)).toBe(false);
    expect(actionForTicket("engineer", open, ward15)).toBeNull();
    expect(actionForTicket("engineer", open, ward2)).toBe("Assign to me");
  });

  it("puts no limit on staff whose area is not set, as in the database", () => {
    expect(inViewerArea("official", resolved, { id: "x", name: "Admin" })).toBe(true);
  });
});
