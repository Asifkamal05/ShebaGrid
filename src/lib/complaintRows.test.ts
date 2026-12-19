import { describe, expect, it } from "vitest";
import { languageOf, rowToComplaint, type ComplaintRow } from "./complaintRows";

const row: ComplaintRow = {
  id: "3c504aa5-924e-42c5-ae12-8f143dd2b363",
  code: "SG-0008",
  title: "Pothole near Mirpur-10",
  description: "A deep pothole on the main road",
  category: "pothole",
  urgency: 5,
  status: "in_progress",
  photo_url: "https://example.com/photo.jpg",
  lat: 23.8069,
  lng: 90.3687,
  due_at: "2026-11-30T10:00:00+00:00",
  reported_at: "2026-11-29T10:00:00.123456+00:00",
  updated_at: "2026-11-29T11:00:00+00:00",
  assignee: "Engr. N. Akter",
  repeat_after_repair: true,
  reporter_id: "user-1",
  zone_id: "mirpur-10",
  area: "Mirpur-10",
  corporation: "DNCC",
  ward: 2,
  history: [
    { status: "open", at: "2026-11-29T10:00:00+00:00" },
    { status: "in_progress", at: "2026-11-29T11:00:00+00:00" },
  ],
};

describe("rowToComplaint", () => {
  it("turns a database row into a complaint", () => {
    const c = rowToComplaint(row, "user-1");
    expect(c).toMatchObject({
      id: "SG-0008",
      dbId: row.id,
      category: "pothole",
      status: "in-progress",
      urgency: 5,
      zoneId: "mirpur-10",
      area: "Mirpur-10",
      corporation: "DNCC",
      ward: 2,
      assignee: "Engr. N. Akter",
      photo: "https://example.com/photo.jpg",
      repeatAfterRepair: true,
      reporterId: "user-1",
    });
    expect(c.reportedAt).toBe("2026-11-29T10:00:00.123Z");
    expect(c.dueAt).toBe("2026-11-30T10:00:00.000Z");
    expect(c.history.map((e) => e.status)).toEqual(["open", "in-progress"]);
  });

  it("marks only the filer's own complaints as theirs", () => {
    expect(rowToComplaint(row, "user-1").mine).toBe(true);
    expect(rowToComplaint(row, "user-2").mine).toBe(false);
    expect(rowToComplaint(row, null).mine).toBe(false);
  });

  it("copes with missing details", () => {
    const c = rowToComplaint(
      { ...row, category: "streetlight", photo_url: null, area: null, ward: null, corporation: null, zone_id: null, urgency: 9, status: "mystery" },
      null,
    );
    expect(c).toMatchObject({ category: "other", area: "Unknown area", ward: 0, corporation: "DNCC", zoneId: "", urgency: 5, status: "open" });
    expect(c.photo).toBeUndefined();
  });

  it("reads the AI photo check columns when the view has them", () => {
    const c = rowToComplaint(
      { ...row, predicted_hazard: "open-manhole", prediction_confidence: 0.87, category_overridden: true },
      "user-1",
    );
    expect(c.predictedCategory).toBe("open-manhole");
    expect(c.predictionConfidence).toBe(0.87);
    expect(c.categoryOverridden).toBe(true);
  });

  it("leaves the AI fields out for rows without them", () => {
    const c = rowToComplaint(
      { ...row, predicted_hazard: null, prediction_confidence: null, category_overridden: null },
      "user-1",
    );
    expect(c.predictedCategory).toBeUndefined();
    expect(c.predictionConfidence).toBeUndefined();
    expect(c.categoryOverridden).toBeUndefined();
  });

  it("ignores an AI hazard the app does not know", () => {
    const c = rowToComplaint({ ...row, predicted_hazard: "streetlight" }, "user-1");
    expect(c.predictedCategory).toBeUndefined();
  });
});

describe("languageOf", () => {
  it("keeps the assigned engineer's account so the dashboard knows whose work it is", () => {
    expect(rowToComplaint({ ...row, assignee_id: "acc-1" }, "someone").assigneeId).toBe("acc-1");
    expect(rowToComplaint({ ...row, assignee_id: null }, "someone").assigneeId).toBeUndefined();
  });

  it("spots Bangla", () => {
    expect(languageOf("রাস্তায় গর্ত")).toBe("bn");
    expect(languageOf("pothole near the school")).toBe("en");
  });
});
