import { describe, expect, it } from "vitest";
import { CONFIDENCE_THRESHOLD, decide, normaliseLabel } from "./classifier-rules";

describe("decide", () => {
  const scores = { pothole: 0, waterlogging: 0, "open-manhole": 0, other: 0 };

  it("is unsure below the threshold", () => {
    expect(decide({ category: "pothole", confidence: 0.59, scores })).toEqual({ kind: "unsure" });
  });

  it("is confident exactly at the threshold", () => {
    expect(decide({ category: "pothole", confidence: CONFIDENCE_THRESHOLD, scores })).toEqual({
      kind: "confident",
      category: "pothole",
      confidence: CONFIDENCE_THRESHOLD,
    });
  });

  it("accepts a confident 'other'", () => {
    expect(decide({ category: "other", confidence: 0.93, scores })).toEqual({
      kind: "confident",
      category: "other",
      confidence: 0.93,
    });
  });
});

describe("normaliseLabel", () => {
  it("maps the ways a model may spell a label", () => {
    expect(normaliseLabel("Open Manhole")).toBe("open-manhole");
    expect(normaliseLabel("open_manhole")).toBe("open-manhole");
    expect(normaliseLabel("open-manhole")).toBe("open-manhole");
    expect(normaliseLabel("  Pothole ")).toBe("pothole");
  });

  it("maps the model's 'normal' label to 'other'", () => {
    expect(normaliseLabel("normal")).toBe("other");
  });

  it("names a label it cannot map", () => {
    expect(() => normaliseLabel("Broken Streetlight")).toThrow(/Broken Streetlight/);
  });
});
