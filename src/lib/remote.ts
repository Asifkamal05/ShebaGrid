import { languageOf, rowToComplaint, type ComplaintRow } from "./complaintRows";
import { CATEGORY_LABEL } from "./format";
import { nearestZone } from "./geo";
import { ZONES } from "./places";
import { supabase } from "./supabase";
import type { NewComplaint } from "./ticket";
import type { Complaint } from "./types";

// Complaints for signed-in accounts live in the database. These functions are the only
// place the app talks to the tickets tables.

/** The complaints this account may see: a resident's own, or all of them for staff. */
export async function loadComplaints(accountId: string): Promise<Complaint[]> {
  const { data, error } = await supabase
    .from("complaints")
    .select("*")
    .order("reported_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data as ComplaintRow[]).map((row) => rowToComplaint(row, accountId));
}

/** Stores the photo in the ticket-photos bucket and returns its address. */
async function uploadPhoto(dataUrl: string, userId: string): Promise<string> {
  const blob = await (await fetch(dataUrl)).blob();
  const path = `${userId}/${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage
    .from("ticket-photos")
    .upload(path, blob, { contentType: "image/jpeg" });
  if (error) throw new Error("The photo could not be uploaded. Try again, or file the report without it.");
  return supabase.storage.from("ticket-photos").getPublicUrl(path).data.publicUrl;
}

/**
 * Files a complaint. The database sets the ward, deadline, status and ticket number,
 * so only what the resident wrote is sent.
 */
export async function fileComplaint(input: NewComplaint, userId: string): Promise<Complaint> {
  const zone = nearestZone(input, ZONES);
  const photoUrl = input.photo ? await uploadPhoto(input.photo, userId) : null;

  const { data, error } = await supabase
    .from("tickets")
    .insert({
      reporter_id: userId,
      title: input.title ?? `${CATEGORY_LABEL[input.category]} near ${zone.name}`,
      description: input.description,
      language: languageOf(input.description),
      hazard_type: input.category,
      urgency_score: input.urgency,
      photo_url: photoUrl,
      location: `POINT(${input.lng} ${input.lat})`,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);

  const { data: row, error: readError } = await supabase
    .from("complaints")
    .select("*")
    .eq("id", data.id)
    .single();
  if (readError) throw new Error(readError.message);
  return rowToComplaint(row as ComplaintRow, userId);
}

/** Moves a complaint to its next step. The database checks that this person may. */
export async function advanceComplaint(dbId: string): Promise<string | null> {
  const { error } = await supabase.rpc("advance_ticket", { p_ticket: dbId });
  return error ? error.message : null;
}
