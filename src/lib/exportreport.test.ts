import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A stand-in for jsPDF that records what the report draws.
const pdf = vi.hoisted(() => ({
  texts: [] as string[],
  fonts: [] as string[],
  pages: 0,
  saved: "",
}));

vi.mock("jspdf", () => ({
  jsPDF: class {
    setFontSize() {}
    setTextColor() {}
    line() {}
    setFont(_family: string, style: string) {
      pdf.fonts.push(style);
    }
    text(value: string) {
      pdf.texts.push(value);
    }
    addPage() {
      pdf.pages += 1;
    }
    save(name: string) {
      pdf.saved = name;
    }
  },
}));

import {
  downloadWardReportCsv,
  downloadWardReportPdf,
  type WardReportPayload,
  type WardReportRow,
} from "./exportreport";

const HEADER = "Ward / Area,Total Complaints,Resolved,Avg Resolution (hrs),Hotspots,Top Category";

function payload(rows: WardReportRow[]): WardReportPayload {
  return {
    title: "Ward report",
    subtitle: "DNCC, December 2026",
    filenamePrefix: "shebagrid-ward-report",
    rows,
  };
}

// The pieces of the browser that a download needs.
let blobs: Blob[];
let link: { href: string; download: string; click: ReturnType<typeof vi.fn> };
let revoked: string[];

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-19T06:00:00.000Z"));
  blobs = [];
  revoked = [];
  link = { href: "", download: "", click: vi.fn() };
  pdf.texts = [];
  pdf.fonts = [];
  pdf.pages = 0;
  pdf.saved = "";
  vi.stubGlobal("window", {});
  vi.stubGlobal("document", {
    createElement: () => link,
    body: { appendChild: vi.fn(), removeChild: vi.fn() },
  });
  vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
    blobs.push(blob as Blob);
    return "blob:report";
  });
  vi.spyOn(URL, "revokeObjectURL").mockImplementation((url) => {
    revoked.push(url);
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function csvText(): Promise<string> {
  expect(blobs).toHaveLength(1);
  return blobs[0].text();
}

describe("ward report CSV", () => {
  it("writes the header and one line per row", async () => {
    downloadWardReportCsv(
      payload([
        { wardOrArea: "Ward 2", totalComplaints: 5, resolvedCount: 3, avgResolutionHours: 20.5, hotspotCount: 1, topCategory: "Pothole" },
        { wardOrArea: "Ward 14", totalComplaints: 2, resolvedCount: 0, avgResolutionHours: "-", hotspotCount: 0, topCategory: "Waterlogging" },
      ]),
    );
    const lines = (await csvText()).replace(/^\uFEFF/, "").split("\n");
    expect(lines).toEqual([
      HEADER,
      "Ward 2,5,3,20.5,1,Pothole",
      "Ward 14,2,0,-,0,Waterlogging",
    ]);
  });

  it("starts with a byte order mark so Excel reads Bangla correctly", async () => {
    downloadWardReportCsv(payload([]));
    expect(blobs).toHaveLength(1);
    // Blob.text() hides the mark when it decodes, so read the raw bytes (EF BB BF).
    const bytes = new Uint8Array(await blobs[0].arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(blobs[0].type).toBe("text/csv;charset=utf-8;");
  });

  it("quotes commas, double quotes and line breaks", async () => {
    downloadWardReportCsv(
      payload([
        { wardOrArea: "Mirpur, Ward 2", totalComplaints: 1, resolvedCount: 0, avgResolutionHours: 0, topCategory: 'The "big" hole' },
        { wardOrArea: "Line one\nLine two", totalComplaints: 1, resolvedCount: 0, avgResolutionHours: 0 },
      ]),
    );
    const text = await csvText();
    expect(text).toContain('"Mirpur, Ward 2",1,0,0,0,"The ""big"" hole"');
    expect(text).toContain('"Line one\nLine two",1,0,0,0,N/A');
  });

  it("keeps Bangla text as it is", async () => {
    downloadWardReportCsv(
      payload([{ wardOrArea: "মিরপুর-১০", totalComplaints: 4, resolvedCount: 2, avgResolutionHours: 12, topCategory: "গর্ত" }]),
    );
    expect(await csvText()).toContain("মিরপুর-১০,4,2,12,0,গর্ত");
  });

  it("fills a missing hotspot count with 0 and a missing category with N/A", async () => {
    downloadWardReportCsv(
      payload([{ wardOrArea: "Ward 5", totalComplaints: 1, resolvedCount: 1, avgResolutionHours: 3 }]),
    );
    expect(await csvText()).toContain("Ward 5,1,1,3,0,N/A");
  });

  it("works with an empty report: header only", async () => {
    downloadWardReportCsv(payload([]));
    expect((await csvText()).replace(/^\uFEFF/, "")).toBe(HEADER);
  });

  it("names the file with the prefix and today's date, clicks it and frees the URL", () => {
    downloadWardReportCsv(payload([]));
    expect(link.download).toBe("shebagrid-ward-report-2026-12-19.csv");
    expect(link.href).toBe("blob:report");
    expect(link.click).toHaveBeenCalledOnce();
    expect(revoked).toEqual(["blob:report"]);
  });

  it("does nothing on the server, where there is no window", () => {
    vi.stubGlobal("window", undefined);
    downloadWardReportCsv(payload([]));
    expect(blobs).toHaveLength(0);
    expect(link.click).not.toHaveBeenCalled();
  });
});

describe("ward report PDF", () => {
  it("draws the title, column headings in bold and each row, then saves with the date", () => {
    downloadWardReportPdf(
      payload([{ wardOrArea: "Ward 2", totalComplaints: 5, resolvedCount: 3, avgResolutionHours: 20.5, hotspotCount: 1, topCategory: "Pothole" }]),
    );
    expect(pdf.texts.slice(0, 2)).toEqual(["Ward report", "DNCC, December 2026"]);
    expect(pdf.texts).toEqual(
      expect.arrayContaining(["Ward / Area", "Total", "Resolved", "Avg Hrs", "Hotspots", "Top Category"]),
    );
    expect(pdf.fonts).toEqual(["bold", "normal"]);
    expect(pdf.texts.slice(-6)).toEqual(["Ward 2", "5", "3", "20.5", "1", "Pothole"]);
    expect(pdf.saved).toBe("shebagrid-ward-report-2026-12-19.pdf");
  });

  it("shortens long area names and categories to fit the columns", () => {
    downloadWardReportPdf(
      payload([{ wardOrArea: "A".repeat(40), totalComplaints: 1, resolvedCount: 0, avgResolutionHours: 0, topCategory: "B".repeat(30) }]),
    );
    expect(pdf.texts).toContain("A".repeat(32));
    expect(pdf.texts).toContain("B".repeat(18));
  });

  it("fills a missing hotspot count with 0 and a missing category with N/A", () => {
    downloadWardReportPdf(payload([{ wardOrArea: "Ward 5", totalComplaints: 1, resolvedCount: 1, avgResolutionHours: 3 }]));
    expect(pdf.texts.slice(-2)).toEqual(["0", "N/A"]);
  });

  it("starts a new page when the rows run past the bottom", () => {
    const rows = Array.from({ length: 40 }, (_, i) => ({
      wardOrArea: `Ward ${i + 1}`,
      totalComplaints: 1,
      resolvedCount: 0,
      avgResolutionHours: 0,
    }));
    downloadWardReportPdf(payload(rows));
    expect(pdf.pages).toBe(1);
    expect(pdf.texts).toContain("Ward 40");
  });

  it("saves an empty report with headings only", () => {
    downloadWardReportPdf(payload([]));
    expect(pdf.pages).toBe(0);
    expect(pdf.saved).toBe("shebagrid-ward-report-2026-12-19.pdf");
  });

  it("does nothing on the server, where there is no window", () => {
    vi.stubGlobal("window", undefined);
    downloadWardReportPdf(payload([]));
    expect(pdf.saved).toBe("");
  });
});
