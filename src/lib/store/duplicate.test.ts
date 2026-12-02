import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { complaint, MIRPUR } from "../fixtures";
import { offsetMeters } from "../geo";
import type { NewComplaint } from "../ticket";

// The database layer needs a real Supabase client; these cover the in-browser demo path,
// which applies the same duplicate rules when no account is signed in.
vi.mock("@/lib/remote", () => ({
  loadComplaints: vi.fn(async () => []),
  fileComplaint: vi.fn(),
  advanceComplaint: vi.fn(async () => null),
}));

function installBrowser() {
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  });
}

const PHOTO_A = "data:image/jpeg;base64,AAAA";
const PHOTO_B = "data:image/jpeg;base64,BBBB";

const base: NewComplaint = {
  ...MIRPUR,
  category: "pothole",
  description: "A deep hole in the road",
  urgency: 4,
};

async function fresh() {
  vi.resetModules();
  const store = await import("./demo");
  const dd = await import("../duplicate-detection");
  return { ...store, DuplicateReportError: dd.DuplicateReportError };
}

describe("duplicate detection when filing a complaint (demo path)", () => {
  beforeEach(() => installBrowser());
  afterEach(() => vi.unstubAllGlobals());

  it("scenario 1: refuses a second active complaint with the exact same photo", async () => {
    const { submitReport, demo, DuplicateReportError } = await fresh();
    await submitReport({ ...base, photo: PHOTO_A }, null);

    const attempt = submitReport({ ...base, ...offsetMeters(MIRPUR, 5000, 0), photo: PHOTO_A }, null);
    await expect(attempt).rejects.toBeInstanceOf(DuplicateReportError);
    expect(demo.get()).toHaveLength(1);
  });

  it("scenario 2: refuses a different photo within 10 metres of an active report", async () => {
    const { submitReport, demo, DuplicateReportError } = await fresh();
    await submitReport({ ...base, photo: PHOTO_A }, null);

    const attempt = submitReport(
      { ...base, ...offsetMeters(MIRPUR, 10, 0), photo: PHOTO_B },
      null,
    );
    await expect(attempt).rejects.toBeInstanceOf(DuplicateReportError);
    expect(demo.get()).toHaveLength(1);
  });

  it("scenario 3: allows a complaint 25 metres away", async () => {
    const { submitReport, demo } = await fresh();
    await submitReport({ ...base, photo: PHOTO_A }, null);

    await submitReport({ ...base, ...offsetMeters(MIRPUR, 25, 0), photo: PHOTO_B }, null);
    expect(demo.get()).toHaveLength(2);
  });

  it("scenario 4: files a complaint with a different photo and location", async () => {
    const { submitReport, demo } = await fresh();
    await submitReport({ ...base, photo: PHOTO_A }, null);

    const filed = await submitReport(
      { ...base, ...offsetMeters(MIRPUR, 200, 0), photo: PHOTO_B },
      null,
    );
    expect(filed.id).toBe("SG-0002");
    expect(demo.get()).toHaveLength(2);
  });

  it("scenario 5: lets a new complaint through after the earlier one was resolved", async () => {
    const { submitReport, demo } = await fresh();
    demo.set([complaint("resolved", { at: MIRPUR })]);

    const filed = await submitReport({ ...base }, null);
    expect(filed.id).toBe("SG-0002");
    expect(demo.get()).toHaveLength(2);
  });

  it("scenario 6: catches the same photo at a different location", async () => {
    const { submitReport, DuplicateReportError } = await fresh();
    await submitReport({ ...base, photo: PHOTO_A }, null);

    const attempt = submitReport(
      { ...base, ...offsetMeters(MIRPUR, 3000, 0), photo: PHOTO_A },
      null,
    );
    await expect(attempt).rejects.toBeInstanceOf(DuplicateReportError);
  });

  it("scenario 8: location checking works without a photograph", async () => {
    const { submitReport, demo, DuplicateReportError } = await fresh();
    await submitReport({ ...base }, null);

    const attempt = submitReport({ ...base, ...offsetMeters(MIRPUR, 8, 0) }, null);
    await expect(attempt).rejects.toBeInstanceOf(DuplicateReportError);
    expect(demo.get()).toHaveLength(1);
  });
});
