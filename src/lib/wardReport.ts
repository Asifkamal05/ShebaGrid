import type { WardReportPayload, WardReportRow } from "./exportreport";
import { CATEGORY_LABEL } from "./format";
import { isClosed } from "./sla";
import type { Category, Complaint, Corporation, Hotspot } from "./types";

/**
 * Builds the rows for the ward report download (CSV and PDF, see `exportreport.ts`):
 * one row per ward, with its complaints, how many are fixed, how long fixing took, its
 * hotspots and its most common problem. Kept free of the browser so it is easy to test.
 */

/** "all" or a month in Dhaka time, written "2026-12". */
export type ReportMonth = "all" | `${number}-${number}`;

export type ReportScope = "wards" | "hotspots";

const HOUR_MS = 60 * 60 * 1000;
/** Dhaka is UTC+6 all year, with no daylight saving. */
const DHAKA_OFFSET_MS = 6 * HOUR_MS;

/** The month a moment falls in, in Dhaka time: "2026-12". */
export function dhakaMonth(iso: string): ReportMonth {
  return new Date(Date.parse(iso) + DHAKA_OFFSET_MS).toISOString().slice(0, 7) as ReportMonth;
}

/** "December 2026", or "All time". */
export function monthLabel(month: ReportMonth): string {
  if (month === "all") return "All time";
  const [year, monthNumber] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, monthNumber - 1, 1)),
  );
}

const SHORT_MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** "dec-2026", for file names. The download date is added after it. */
function monthSlug(month: Exclude<ReportMonth, "all">): string {
  const [year, monthNumber] = month.split("-").map(Number);
  return `${SHORT_MONTHS[monthNumber - 1]}-${year}`;
}

/** Every month that has a report, newest first, with the current month always offered. */
export function monthOptions(complaints: Complaint[], now: string): ReportMonth[] {
  const months = new Set<ReportMonth>(complaints.map((c) => dhakaMonth(c.reportedAt)));
  if (Date.parse(now) > 0) months.add(dhakaMonth(now));
  return [...months].sort().reverse();
}

/** When the ticket was first marked fixed, or its last update for older rows without history. */
function fixedAt(complaint: Complaint): string {
  return complaint.history.find((e) => e.status === "resolved")?.at ?? complaint.updatedAt;
}

/** Hours from report to fix, averaged over the fixed tickets, to one decimal; "-" when none. */
export function averageFixHours(complaints: Complaint[]): number | string {
  const fixed = complaints.filter((c) => isClosed(c.status));
  if (fixed.length === 0) return "-";
  const total = fixed.reduce(
    (sum, c) => sum + Math.max(0, Date.parse(fixedAt(c)) - Date.parse(c.reportedAt)),
    0,
  );
  return Math.round((total / fixed.length / HOUR_MS) * 10) / 10;
}

function topCategory(complaints: Complaint[]): string {
  const counts = new Map<Category, number>();
  for (const c of complaints) counts.set(c.category, (counts.get(c.category) ?? 0) + 1);
  const [best] = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  return best ? CATEGORY_LABEL[best[0]] : "-";
}

const wardKey = (corporation: Corporation, ward: number, area: string) =>
  `${corporation}|${ward}|${area}`;

export interface WardReportOptions {
  complaints: Complaint[];
  hotspots: Hotspot[];
  month: ReportMonth;
  corporation: Corporation | "all";
  /** "hotspots" keeps only the wards that have a hotspot. */
  scope: ReportScope;
}

/**
 * One row per ward with complaints reported in the chosen month, busiest ward first, and a
 * total row at the end. Hotspots are the current ones: they describe where problems keep
 * coming back, not a single month.
 */
export function buildWardRows({
  complaints,
  hotspots,
  month,
  corporation,
  scope,
}: WardReportOptions): WardReportRow[] {
  const inCorporation = <T extends { corporation: Corporation }>(item: T) =>
    corporation === "all" || item.corporation === corporation;

  const chosen = complaints
    .filter(inCorporation)
    .filter((c) => month === "all" || dhakaMonth(c.reportedAt) === month);

  const hotspotsByWard = new Map<string, number>();
  for (const h of hotspots.filter(inCorporation)) {
    const key = wardKey(h.corporation, h.ward, h.area);
    hotspotsByWard.set(key, (hotspotsByWard.get(key) ?? 0) + 1);
  }

  const groups = new Map<string, Complaint[]>();
  for (const c of chosen) {
    const key = wardKey(c.corporation, c.ward, c.area);
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }

  const rows = [...groups.entries()]
    .map(([key, members]) => {
      const { corporation: corp, ward, area } = members[0];
      return {
        row: {
          wardOrArea: `${area}, ward ${ward} (${corp})`,
          totalComplaints: members.length,
          resolvedCount: members.filter((c) => isClosed(c.status)).length,
          avgResolutionHours: averageFixHours(members),
          hotspotCount: hotspotsByWard.get(key) ?? 0,
          topCategory: topCategory(members),
        } satisfies WardReportRow,
        name: `${corp} ${String(ward).padStart(3, "0")} ${area}`,
      };
    })
    .filter(({ row }) => scope === "wards" || (row.hotspotCount ?? 0) > 0)
    .sort((a, b) => b.row.totalComplaints - a.row.totalComplaints || a.name.localeCompare(b.name))
    .map(({ row }) => row);

  if (rows.length === 0) return rows;

  const counted = chosen.filter((c) =>
    rows.some((r) => r.wardOrArea === `${c.area}, ward ${c.ward} (${c.corporation})`),
  );
  return [
    ...rows,
    {
      wardOrArea: "All wards in this report",
      totalComplaints: counted.length,
      resolvedCount: counted.filter((c) => isClosed(c.status)).length,
      avgResolutionHours: averageFixHours(counted),
      hotspotCount: rows.reduce((sum, r) => sum + (r.hotspotCount ?? 0), 0),
      topCategory: topCategory(counted),
    },
  ];
}

/** The title, subtitle and file name that go with the rows. */
export function reportPayload(options: WardReportOptions): WardReportPayload {
  const where =
    options.corporation === "all" ? "Dhaka North and Dhaka South" : options.corporation;
  const when = monthLabel(options.month);
  const hotspotsOnly = options.scope === "hotspots";
  const slug = [
    "shebagrid",
    hotspotsOnly ? "hotspot-report" : "ward-report",
    options.corporation === "all" ? "dncc-dscc" : options.corporation.toLowerCase(),
    options.month === "all" ? "all-time" : monthSlug(options.month),
  ].join("-");
  return {
    title: hotspotsOnly ? "Shebagrid recurring hotspot summary" : "Shebagrid ward performance report",
    subtitle: `${where}, ${when}. Avg Hrs = hours from report to fix. Hotspots are current.`,
    filenamePrefix: slug,
    rows: buildWardRows(options),
  };
}
