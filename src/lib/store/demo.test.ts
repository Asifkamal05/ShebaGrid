import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The database layer needs a real Supabase client; these tests cover the in-browser demo only.
vi.mock("@/lib/remote", () => ({
  loadComplaints: vi.fn(async () => []),
  fileComplaint: vi.fn(),
  advanceComplaint: vi.fn(async () => null),
  assignComplaint: vi.fn(async () => null),
  uploadCompletionPhoto: vi.fn(async () => "https://example.test/proof.jpg"),
  uploadPhoto: vi.fn(),
}));

/** The store runs in the browser, so give it a window and a localStorage to use. */
function installBrowser() {
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  });
  vi.stubGlobal("window", {
    setTimeout: globalThis.setTimeout.bind(globalThis),
    setInterval: globalThis.setInterval.bind(globalThis),
    clearInterval: globalThis.clearInterval.bind(globalThis),
  });
  return data;
}

const spot = { lat: 23.8069, lng: 90.3687, category: "pothole" as const, description: "A deep hole", urgency: 5 as const };

async function freshStore() {
  vi.resetModules();
  const store = await import("./demo");
  const toasts = await import("./toasts");
  return { ...store, toasts: toasts.toasts };
}

describe("the browser store", () => {
  let data: Map<string, string>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-19T06:00:00.000Z"));
    data = installBrowser();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("starts with no complaints", async () => {
    const { demo, startDemo } = await freshStore();
    const stop = startDemo();
    expect(demo.get()).toEqual([]);
    stop();
  });

  it("files a complaint with the next number and saves it", async () => {
    const { demo, submitComplaint, startDemo } = await freshStore();
    const stop = startDemo();
    const first = submitComplaint(spot);
    const second = submitComplaint(spot);
    expect([first.id, second.id]).toEqual(["SG-0001", "SG-0002"]);
    expect(first.mine).toBe(true);
    expect(first.reportedAt).toBe("2026-10-19T06:00:00.000Z");
    expect(JSON.parse(data.get("shebagrid.demo") ?? "[]")).toHaveLength(2);
    expect(demo.get()).toHaveLength(2);
    stop();
  });

  it("brings saved complaints back after a reload", async () => {
    const one = await freshStore();
    const stopOne = one.startDemo();
    one.submitComplaint(spot);
    stopOne();

    const two = await freshStore();
    const stopTwo = two.startDemo();
    await two.syncComplaints(null);
    expect(two.ready.get()).toBe(true);
    expect(two.demo.get().map((c) => c.id)).toEqual(["SG-0001"]);
    stopTwo();
  });

  it("moves a ticket on only for an allowed role", async () => {
    const { demo, submitComplaint, moveTicket, startDemo } = await freshStore();
    const stop = startDemo();
    const { id } = submitComplaint(spot);

    moveTicket(id, { role: "resident", name: "Someone" });
    expect(demo.get()[0].status).toBe("open");

    moveTicket(id, { role: "engineer", name: "Engr. N. Akter" });
    expect(demo.get()[0].status).toBe("assigned");
    expect(demo.get()[0].assignee).toBe("Engr. N. Akter");
    stop();
  });

  it("requires a completion photo before a job can be resolved", async () => {
    const { demo, submitComplaint, moveTicket, startDemo } = await freshStore();
    const stop = startDemo();
    const { id } = submitComplaint(spot);
    const engineer = { role: "engineer" as const, name: "Engr. N. Akter" };

    await moveTicket(id, engineer);
    await moveTicket(id, engineer);
    expect(demo.get()[0].status).toBe("in-progress");

    const missing = await moveTicket(id, engineer);
    expect(missing).toMatch(/completion photo/i);
    expect(demo.get()[0].status).toBe("in-progress");
    expect(demo.get()[0].proofPhoto).toBeUndefined();

    const stored = await moveTicket(id, engineer, "data:image/jpeg;base64,AA");
    expect(stored).toBeNull();
    expect(demo.get()[0].status).toBe("resolved");
    expect(demo.get()[0].proofPhoto).toBe("data:image/jpeg;base64,AA");

    await moveTicket(id, { role: "official", name: "Md. Kamal Hossain" });
    expect(demo.get()[0].status).toBe("verified");
    expect(demo.get()[0].proofPhoto).toBe("data:image/jpeg;base64,AA");
    stop();
  });

  it("makes the executive engineer choose who gets a complaint", async () => {
    const { demo, submitComplaint, moveTicket, assignTicket, startDemo } = await freshStore();
    const stop = startDemo();
    const { id } = submitComplaint(spot);

    const oneClick = await moveTicket(id, { role: "official", name: "Md. Kamal Hossain" });
    expect(oneClick).toMatch(/choose which engineer/i);
    expect(demo.get()[0].status).toBe("open");

    expect(await assignTicket(id, { id: null, name: "Engr. N. Akter" })).toBeNull();
    expect(demo.get()[0].status).toBe("assigned");
    expect(demo.get()[0].assignee).toBe("Engr. N. Akter");
    expect(demo.get()[0].history.at(-1)?.status).toBe("assigned");
    stop();
  });

  it("lets only the assigned engineer start and finish the work", async () => {
    const { demo, submitComplaint, moveTicket, assignTicket, startDemo } = await freshStore();
    const stop = startDemo();
    const { id } = submitComplaint(spot);
    await assignTicket(id, { id: null, name: "Engr. N. Akter" });

    const senior = await moveTicket(id, { role: "senior", name: "Engr. S. Rahman" });
    expect(senior).toMatch(/assigned to Engr\. N\. Akter/);
    const other = await moveTicket(id, { role: "engineer", name: "Engr. Someone Else" });
    expect(other).toMatch(/assigned to Engr\. N\. Akter/);
    expect(demo.get()[0].status).toBe("assigned");

    expect(await moveTicket(id, { role: "engineer", name: "Engr. N. Akter" })).toBeNull();
    expect(demo.get()[0].status).toBe("in-progress");

    const late = await assignTicket(id, { id: null, name: "Engr. Someone Else" });
    expect(late).toMatch(/already started/);
    expect(demo.get()[0].assignee).toBe("Engr. N. Akter");
    stop();
  });

  it("keeps a ticket given to one ward 2 engineer away from the other", async () => {
    const { demo, submitComplaint, moveTicket, assignTicket, startDemo } = await freshStore();
    const stop = startDemo();
    const { id } = submitComplaint(spot);
    await assignTicket(id, { id: null, name: "Engr. R. Chowdhury" });

    expect(await moveTicket(id, { role: "engineer", name: "Engr. N. Akter" })).toMatch(/Engr\. R\. Chowdhury/);
    expect(demo.get()[0].status).toBe("assigned");
    expect(await moveTicket(id, { role: "engineer", name: "Engr. R. Chowdhury" })).toBeNull();
    expect(demo.get()[0].status).toBe("in-progress");
    stop();
  });

  it("escalates a worked-on ticket once its deadline passes", async () => {
    const { demo, submitComplaint, moveTicket, startDemo, toasts } = await freshStore();
    const stop = startDemo();
    const seen: string[] = [];
    toasts.subscribe(() => seen.push(...toasts.get().map((t) => t.text)));
    const { id } = submitComplaint(spot);
    moveTicket(id, { role: "engineer", name: "Engr. N. Akter" });

    vi.advanceTimersByTime(6 * 3_600_000);
    expect(demo.get()[0].status).toBe("assigned");
    vi.advanceTimersByTime(19 * 3_600_000);
    expect(demo.get()[0].status).toBe("escalated");
    expect(seen.some((text) => text.includes("missed its deadline"))).toBe(true);
    stop();
  });

  it("follows the real clock", async () => {
    const { clock, startDemo } = await freshStore();
    const stop = startDemo();
    const start = clock.get();
    vi.advanceTimersByTime(60_000);
    expect(clock.get() - start).toBe(60_000);
    stop();
  });
});
