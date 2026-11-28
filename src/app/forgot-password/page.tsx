"use client";

import Link from "next/link";
import { useState } from "react";
import { authMessage } from "@/lib/authMessages";
import { supabase } from "@/lib/supabase";

const field =
  "mt-1 w-full rounded-ui border border-ink/40 bg-panel px-3 py-2 text-base placeholder:text-muted/80";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);

    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });

    if (resetError) {
      setError(authMessage(resetError.message));
      setBusy(false);
      return;
    }
    setSent(true);
    setBusy(false);
  }

  if (sent) {
    return (
      <div className="mx-auto max-w-lg px-4 py-12">
        <h1 className="text-3xl font-bold">Check your email</h1>
        <p className="mt-3 text-muted">
          If <strong className="text-ink">{email.trim()}</strong> has an account, we sent a link to
          choose a new password. It can take a minute to arrive, so check your spam folder too.
        </p>
        <Link href="/login" className="mt-6 inline-block font-semibold text-brand-ink underline">
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg px-4 py-12">
      <h1 className="text-3xl font-bold sm:text-4xl">Forgot your password?</h1>
      <p className="mt-2 text-muted">
        Enter your email and we will send you a link to choose a new one.
      </p>

      {error && (
        <p role="alert" className="mt-5 rounded-ui bg-signal-soft p-3 text-sm font-medium text-signal-ink">
          {error}
        </p>
      )}

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <label className="block text-sm font-semibold">
          Email
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={field}
          />
        </label>
        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-ui bg-brand px-5 py-2.5 font-semibold text-white hover:bg-brand-deep disabled:opacity-60"
        >
          {busy ? "Please wait..." : "Send reset link"}
        </button>
      </form>

      <p className="mt-6 text-sm text-muted">
        Remembered it?{" "}
        <Link href="/login" className="font-semibold text-brand-ink underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
