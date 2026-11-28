"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { roleHome } from "@/lib/people";
import { ZONES, zoneDetails } from "@/lib/places";
import { useSession } from "@/lib/store/hooks";
import { supabase } from "@/lib/supabase";

const field =
  "mt-1 w-full rounded-ui border border-ink/40 bg-panel px-3 py-2 text-base placeholder:text-muted/80";

/** Asks people who joined with Google which area they live in. */
export default function ChooseAreaPage() {
  const router = useRouter();
  const { hydrated, role, account } = useSession();
  const [zoneId, setZoneId] = useState(ZONES[0].id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Only a signed-in person with a real account has an area to save.
  useEffect(() => {
    if (hydrated && !account) router.replace("/login");
  }, [hydrated, account, router]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!account) return;
    setError(null);
    setBusy(true);

    const zone = ZONES.find((z) => z.id === zoneId);
    const { data, error: saveError } = await supabase
      .from("profiles")
      .update(zoneDetails(zone))
      .eq("id", account.id)
      .select("id");

    if (saveError || !data?.length) {
      setError(saveError?.message ?? "Could not save your area. Please try again.");
      setBusy(false);
      return;
    }
    router.push(roleHome(role ?? "resident"));
  }

  if (!account) return null;

  return (
    <div className="mx-auto max-w-lg px-4 py-12">
      <h1 className="text-3xl font-bold sm:text-4xl">Where do you live?</h1>
      <p className="mt-2 text-muted">
        Hi {account.name}. Choose your area so we can show the repairs near you.
      </p>

      {error && (
        <p role="alert" className="mt-5 rounded-ui bg-signal-soft p-3 text-sm font-medium text-signal-ink">
          {error}
        </p>
      )}

      <form onSubmit={handleSave} className="mt-6 space-y-4">
        <label className="block text-sm font-semibold">
          Your area
          <select value={zoneId} onChange={(e) => setZoneId(e.target.value)} className={field}>
            {ZONES.map((z) => (
              <option key={z.id} value={z.id}>
                {z.name}, Ward {z.ward} ({z.corporation})
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-ui bg-brand px-5 py-2.5 font-semibold text-white hover:bg-brand-deep disabled:opacity-60"
        >
          {busy ? "Please wait..." : "Save my area"}
        </button>
      </form>

      <Link
        href={roleHome(role ?? "resident")}
        className="mt-6 inline-block text-sm font-semibold text-brand-ink underline"
      >
        Skip for now
      </Link>
    </div>
  );
}
