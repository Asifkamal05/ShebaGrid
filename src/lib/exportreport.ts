import { jsPDF } from "jspdf";

export interface WardReportRow {
  wardOrArea: string;
  totalComplaints: number;
  resolvedCount: number;
  avgResolutionHours: number | string;
  hotspotCount?: number;
  topCategory?: string;
}

export interface WardReportPayload {
  title: string;
  subtitle: string;
  filenamePrefix: string;
  rows: WardReportRow[];
}

function escapeCsvValue(value: string | number): string {
  const str = String(value ?? "");
  const escaped = str.replace(/"/g, '""');
  return /[",\n\r]/.test(escaped) ? `"${escaped}"` : escaped;
}

export function downloadWardReportCsv({
  filenamePrefix,
  rows,
}: WardReportPayload): void {
  if (typeof window === "undefined") return;

  const headers = [
    "Ward / Area",
    "Total Complaints",
    "Resolved",
    "Avg Resolution (hrs)",
    "Hotspots",
    "Top Category",
  ];

  const lines = [
    headers.map(escapeCsvValue).join(","),
    ...rows.map((row) =>
      [
        row.wardOrArea,
        row.totalComplaints,
        row.resolvedCount,
        row.avgResolutionHours,
        row.hotspotCount ?? 0,
        row.topCategory ?? "N/A",
      ]
        .map(escapeCsvValue)
        .join(",")
    ),
  ];

  const blob = new Blob(["\uFEFF" + lines.join("\n")], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const dateStamp = new Date().toISOString().slice(0, 10);

  link.href = url;
  link.download = `${filenamePrefix}-${dateStamp}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadWardReportPdf({
  title,
  subtitle,
  filenamePrefix,
  rows,
}: WardReportPayload): void {
  if (typeof window === "undefined") return;

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const dateStamp = new Date().toISOString().slice(0, 10);

  doc.setFontSize(16);
  doc.text(title, 14, 18);

  doc.setFontSize(10);
  doc.setTextColor(90);
  doc.text(subtitle, 14, 25);
  doc.text(`Generated: ${new Date().toLocaleString()}`, 14, 31);
  doc.setTextColor(0);

  let y = 42;
  doc.setFontSize(10);
  doc.setFont("helvetica", "bold");
  doc.text("Ward / Area", 14, y);
  doc.text("Total", 82, y);
  doc.text("Resolved", 104, y);
  doc.text("Avg Hrs", 130, y);
  doc.text("Hotspots", 154, y);
  doc.text("Top Category", 176, y);

  doc.setFont("helvetica", "normal");
  y += 8;
  doc.line(14, y - 5, 200, y - 5);

  for (const row of rows) {
    if (y > 275) {
      doc.addPage();
      y = 20;
    }

    doc.text(String(row.wardOrArea).slice(0, 32), 14, y);
    doc.text(String(row.totalComplaints), 82, y);
    doc.text(String(row.resolvedCount), 104, y);
    doc.text(String(row.avgResolutionHours), 130, y);
    doc.text(String(row.hotspotCount ?? 0), 154, y);
    doc.text(String(row.topCategory ?? "N/A").slice(0, 18), 176, y);
    y += 7;
  }

  doc.save(`${filenamePrefix}-${dateStamp}.pdf`);
}