import { describe, expect, it } from "vitest";
import { CONFIDENCE_THRESHOLD, decide, isNoProblemLabel, normaliseLabel } from "./classifier-rules";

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

describe("a photo with no road problem (BUG-06)", () => {
  const scores = { pothole: 0.01, waterlogging: 0, "open-manhole": 0, other: 0 };

  it("recognises the model's 'normal' label", () => {
    expect(isNoProblemLabel("normal")).toBe(true);
    expect(isNoProblemLabel("No Problem")).toBe(true);
    expect(isNoProblemLabel("pothole")).toBe(false);
  });

  it("does not call a confident 'no problem' an 'Other hazard'", () => {
    expect(decide({ category: "other", confidence: 0.99, scores, noProblem: true })).toEqual({
      kind: "no-problem",
      confidence: 0.99,
    });
  });

  it("is still unsure when 'no problem' is below the threshold", () => {
    expect(decide({ category: "other", confidence: 0.4, scores, noProblem: true })).toEqual({ kind: "unsure" });
  });
});
