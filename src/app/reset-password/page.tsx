"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { startSession } from "@/lib/auth";
import { authMessage } from "@/lib/authMessages";
import { roleHome } from "@/lib/people";
import { supabase } from "@/lib/supabase";

const field =
  "mt-1 w-full rounded-ui border border-ink/40 bg-panel px-3 py-2 text-base placeholder:text-muted/80";

/** Where the link in the password reset email lands. */
export default function ResetPasswordPage() {
  const router = useRouter();
  // null while checking, then whether the link signed this person in.
  const [linkWorks, setLinkWorks] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // The Supabase client reads the reset details from this page's link by itself.
    supabase.auth
      .getSession()
      .then(({ data }) => setLinkWorks(Boolean(data.session)))
      .catch(() => setLinkWorks(false));
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password !== again) {
      setError("The two passwords do not match.");
      return;
    }

    setBusy(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) {
      setError(authMessage(updateError.message));
      setBusy(false);
      return;
    }

    const role = await startSession();
    router.push(roleHome(role ?? "resident"));
  }

  if (linkWorks === null) {
    return (
      <div className="mx-auto max-w-lg px-4 py-12">
        <p className="text-muted">Checking your link...</p>
      </div>
    );
  }

  if (!linkWorks) {
    return (
      <div className="mx-auto max-w-lg px-4 py-12">
        <h1 className="text-3xl font-bold">That link did not work</h1>
        <p className="mt-3 text-muted">
          It may have expired, been used already, or been opened in a different browser from the
          one you asked in. Ask for a new link and open it in the same browser.
        </p>
        <Link
          href="/forgot-password"
          className="mt-6 inline-block font-semibold text-brand-ink underline"
        >
          Send me a new link
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg px-4 py-12">
      <h1 className="text-3xl font-bold sm:text-4xl">Choose a new password</h1>
      <p className="mt-2 text-muted">You will be signed in once it is saved.</p>

      {error && (
        <p role="alert" className="mt-5 rounded-ui bg-signal-soft p-3 text-sm font-medium text-signal-ink">
          {error}
        </p>
      )}

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <label className="block text-sm font-semibold">
          New password
          <input
            type="password"
            required
            minLength={6}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 6 characters"
            className={field}
          />
        </label>
        <label className="block text-sm font-semibold">
          Type it again
          <input
            type="password"
            required
            minLength={6}
            autoComplete="new-password"
            value={again}
            onChange={(e) => setAgain(e.target.value)}
            className={field}
          />
        </label>
        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-ui bg-brand px-5 py-2.5 font-semibold text-white hover:bg-brand-deep disabled:opacity-60"
        >
          {busy ? "Please wait..." : "Save new password"}
        </button>
      </form>
    </div>
  );
}
