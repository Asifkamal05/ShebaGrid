// send-notification-emails
// Called every minute by the cron job in 20261211000000_notification_emails.sql. It claims
// notifications that have not been emailed yet and sends each one through Brevo.
//
// Secrets (Edge Functions -> Secrets):
//   BREVO_API_KEY      required. A restricted Brevo key with "Transactional email: All".
//   NOTIFY_FROM_EMAIL  optional. Must be a verified Brevo sender. Default asifruhit@gmail.com.
//   SITE_URL           optional. Where the "View complaint" button points. Default localhost.
//
// Calling it more often than needed is harmless: it only ever sends what is waiting, and each
// row is claimed before sending, so nothing goes out twice.

import { createClient } from "npm:@supabase/supabase-js@2";

interface Claimed {
  id: number;
  email: string;
  full_name: string | null;
  ticket_code: string;
  kind: string;
  title: string;
  body: string | null;
}

const BREVO_URL = "https://api.brevo.com/v3/smtp/email";
const BATCH = 20;
const SENDER = {
  name: "ShebaGrid",
  email: Deno.env.get("NOTIFY_FROM_EMAIL") ?? "asifruhit@gmail.com",
};
const SITE_URL = (Deno.env.get("SITE_URL") ?? "http://localhost:3000").replace(/\/+$/, "");

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function firstName(fullName: string | null): string {
  const first = (fullName ?? "").trim().split(/\s+/)[0];
  return first || "there";
}

function buildEmail(row: Claimed) {
  const link = row.ticket_code
    ? `${SITE_URL}/complaints/${encodeURIComponent(row.ticket_code)}`
    : `${SITE_URL}/complaints`;
  const name = firstName(row.full_name);
  const body = row.body ?? "";
  const accent = row.kind === "escalated" ? "#c2410c" : "#0f766e";

  const html = `<!doctype html>
<html><body style="margin:0;padding:24px;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:8px;overflow:hidden">
    <tr><td style="background:#18181b;color:#facc15;padding:14px 20px;font-weight:bold;font-size:16px">ShebaGrid</td></tr>
    <tr><td style="padding:20px">
      <p style="margin:0 0 12px">Hi ${escapeHtml(name)},</p>
      <p style="margin:0 0 8px;font-size:18px;font-weight:bold;color:${accent}">${escapeHtml(row.title)}</p>
      <p style="margin:0 0 20px;line-height:1.5">${escapeHtml(body)}</p>
      <a href="${escapeHtml(link)}" style="display:inline-block;background:${accent};color:#ffffff;text-decoration:none;padding:10px 16px;border-radius:6px;font-weight:bold">View complaint</a>
    </td></tr>
    <tr><td style="padding:14px 20px;font-size:12px;color:#71717a;border-top:1px solid #e4e4e7">
      You are getting this because you are involved in this complaint on ShebaGrid.
    </td></tr>
  </table>
</body></html>`;

  const text = `Hi ${name},\n\n${row.title}\n${body}\n\nView complaint: ${link}\n\n` +
    `You are getting this because you are involved in this complaint on ShebaGrid.`;

  return { subject: row.title, html, text };
}

/** Sends one email. Returns "sent", "retry" (put it back in the queue) or "drop". */
async function send(apiKey: string, row: Claimed): Promise<"sent" | "retry" | "drop"> {
  const email = buildEmail(row);
  try {
    const res = await fetch(BREVO_URL, {
      method: "POST",
      headers: {
        "api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        sender: SENDER,
        to: [{ email: row.email, ...(row.full_name ? { name: row.full_name } : {}) }],
        subject: email.subject,
        htmlContent: email.html,
        textContent: email.text,
        tags: ["notification", row.kind],
      }),
    });
    if (res.ok) return "sent";
    const detail = await res.text();
    console.error(`Brevo refused notification ${row.id}: ${res.status} ${detail}`);
    // Rate limits and server errors are worth another try; a bad address or key is not.
    return res.status === 429 || res.status >= 500 ? "retry" : "drop";
  } catch (error) {
    console.error(`Could not reach Brevo for notification ${row.id}:`, error);
    return "retry";
  }
}

Deno.serve(async () => {
  const apiKey = Deno.env.get("BREVO_API_KEY");
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!apiKey || !url || !serviceKey) {
    return json({ error: "Missing BREVO_API_KEY or Supabase settings." }, 500);
  }

  const db = createClient(url, serviceKey, { auth: { persistSession: false } });
  const { data, error } = await db.rpc("claim_notification_emails", { p_limit: BATCH });
  if (error) return json({ error: error.message }, 500);

  const rows = (data ?? []) as Claimed[];
  let sent = 0;
  let retried = 0;
  let dropped = 0;
  for (const row of rows) {
    const result = await send(apiKey, row);
    if (result === "sent") sent++;
    else if (result === "drop") dropped++;
    else {
      retried++;
      const { error: releaseError } = await db.rpc("release_notification_email", { p_id: row.id });
      if (releaseError) console.error(`Could not requeue ${row.id}: ${releaseError.message}`);
    }
  }

  return json({ claimed: rows.length, sent, retried, dropped });
});
