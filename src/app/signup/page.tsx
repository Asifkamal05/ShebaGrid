"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { continueWithGoogle, startSession } from "@/lib/auth";
import { authMessage } from "@/lib/authMessages";
import { roleHome } from "@/lib/people";
import { ZONES, zoneDetails } from "@/lib/places";
import { supabase } from "@/lib/supabase";

const field =
  "mt-1 w-full rounded-ui border border-ink/40 bg-panel px-3 py-2 text-base placeholder:text-muted/80";

export default function SignUpPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [zoneId, setZoneId] = useState(ZONES[0].id);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkEmail, setCheckEmail] = useState(false);

  async function handleSignUp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);

    const zone = ZONES.find((z) => z.id === zoneId);
    const { data, error: signUpError } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        // Saved into the profiles table by a database trigger.
        data: { full_name: fullName.trim(), ...zoneDetails(zone) },
        emailRedirectTo: `${window.location.origin}/auth/callback`,
      },
    });

    if (signUpError) {
      setError(authMessage(signUpError.message));
      setBusy(false);
      return;
    }

    // With email confirmation on, there is no session until the link is opened.
    if (!data.session) {
      setCheckEmail(true);
      setBusy(false);
      return;
    }

    const role = await startSession();
    router.push(roleHome(role ?? "resident"));
  }

  async function handleGoogle() {
    setError(null);
    setBusy(true);
    const message = await continueWithGoogle();
    if (message) {
      setError(message);
      setBusy(false);
    }
  }

  if (checkEmail) {
    return (
      <div className="mx-auto max-w-lg px-4 py-12">
        <h1 className="text-3xl font-bold">Check your email</h1>
        <p className="mt-3 text-muted">
          We sent a confirmation link to <strong className="text-ink">{email.trim()}</strong>.
          Open it to finish creating your account, then you will be signed in.
        </p>
        <Link href="/login" className="mt-6 inline-block font-semibold text-brand-ink underline">
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg px-4 py-12">
      <h1 className="text-3xl font-bold sm:text-4xl">Create an account</h1>
      <p className="mt-2 text-muted">Report road problems in your area and follow the repairs.</p>

      {error && (
        <p role="alert" className="mt-5 rounded-ui bg-signal-soft p-3 text-sm font-medium text-signal-ink">
          {error}
        </p>
      )}

      <form onSubmit={handleSignUp} className="mt-6 space-y-4">
        <label className="block text-sm font-semibold">
          Full name
          <input
            type="text"
            required
            autoComplete="name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className={field}
          />
        </label>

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

        <label className="block text-sm font-semibold">
          Password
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

        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-ui bg-brand px-5 py-2.5 font-semibold text-white hover:bg-brand-deep disabled:opacity-60"
        >
          {busy ? "Please wait..." : "Create account"}
        </button>
      </form>

      <button
        type="button"
        onClick={handleGoogle}
        disabled={busy}
        className="mt-3 w-full rounded-ui border-2 border-ink px-5 py-2.5 font-semibold hover:bg-ink hover:text-paper disabled:opacity-60"
      >
        Continue with Google
      </button>

      <p className="mt-6 text-sm text-muted">
        Already have an account?{" "}
        <Link href="/login" className="font-semibold text-brand-ink underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
