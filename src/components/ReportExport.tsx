"use client";

import { useId, useMemo, useState } from "react";
import { pushToast } from "@/lib/store/toasts";
import { useComplaints, useHotspots, useNowIso } from "@/lib/store/hooks";
import type { Corporation } from "@/lib/types";
import {
  dhakaMonth,
  monthLabel,
  monthOptions,
  reportPayload,
  type ReportMonth,
  type ReportScope,
} from "@/lib/wardReport";

const control = "rounded-ui border border-ink/40 bg-panel px-3 py-2";
const button =
  "rounded-ui border-2 border-brand-ink px-3 py-1.5 font-semibold text-brand-ink hover:bg-brand hover:text-white disabled:cursor-not-allowed disabled:border-line disabled:text-muted disabled:hover:bg-transparent";

interface Props {
  /** The corporation the page is already showing. */
  corporation: Corporation | "all";
  /** "wards" for the dashboard, "hotspots" for the hotspot page. */
  scope: ReportScope;
}

/**
 * One-click CSV and PDF downloads of the ward report, for meetings. The PDF library is
 * loaded only when someone presses a button, so the page itself stays light.
 */
export function ReportExport({ corporation, scope }: Props) {
  const uid = useId();
  const complaints = useComplaints();
  const hotspots = useHotspots();
  const now = useNowIso();

  const months = useMemo(() => monthOptions(complaints, now), [complaints, now]);
  const [picked, setPicked] = useState<ReportMonth | null>(null);
  // The current month by default, once the clock is known.
  const month: ReportMonth = picked ?? (Date.parse(now) > 0 ? dhakaMonth(now) : "all");
  const [busy, setBusy] = useState<"csv" | "pdf" | null>(null);

  const payload = useMemo(
    () => reportPayload({ complaints, hotspots, month, corporation, scope }),
    [complaints, hotspots, month, corporation, scope],
  );
  const empty = payload.rows.length === 0;

  async function download(kind: "csv" | "pdf") {
    setBusy(kind);
    try {
      const { downloadWardReportCsv, downloadWardReportPdf } = await import("@/lib/exportreport");
      if (kind === "csv") downloadWardReportCsv(payload);
      else downloadWardReportPdf(payload);
      pushToast({ tone: "success", text: `${kind.toUpperCase()} report for ${monthLabel(month)} downloaded.` });
    } catch {
      pushToast({ tone: "alert", text: "The report could not be made. Please try again." });
    } finally {
      setBusy(null);
    }
  }

  return (
    <section
      aria-labelledby={`${uid}-title`}
      className="flex flex-wrap items-end gap-3 rounded-ui border border-line bg-panel px-4 py-3"
    >
      <div className="mr-auto">
        <h2 id={`${uid}-title`} className="font-bold">
          {scope === "hotspots" ? "Hotspot summary" : "Ward report"}
        </h2>
        <p className="text-sm text-muted">
          {empty
            ? `No ${scope === "hotspots" ? "hotspot wards" : "complaints"} for ${monthLabel(month)}.`
            : `${payload.rows.length - 1} ward${payload.rows.length === 2 ? "" : "s"}, ${monthLabel(month)}, for meetings.`}
        </p>
      </div>
      <div>
        <label htmlFor={`${uid}-month`} className="block text-sm font-semibold">
          Month
        </label>
        <select
          id={`${uid}-month`}
          className={`${control} mt-0.5`}
          value={month}
          onChange={(e) => setPicked(e.target.value as ReportMonth)}
        >
          {months.map((m) => (
            <option key={m} value={m}>
              {monthLabel(m)}
            </option>
          ))}
          <option value="all">All time</option>
        </select>
      </div>
      <div className="flex gap-2">
        <button type="button" className={button} disabled={empty || busy !== null} onClick={() => download("csv")}>
          {busy === "csv" ? "Preparing…" : "Download CSV"}
        </button>
        <button type="button" className={button} disabled={empty || busy !== null} onClick={() => download("pdf")}>
          {busy === "pdf" ? "Preparing…" : "Download PDF"}
        </button>
      </div>
    </section>
  );
}
