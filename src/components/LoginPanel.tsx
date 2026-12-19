"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { continueWithGoogle, signInAsDemo, signOutEverywhere, startSession } from "@/lib/auth";
import { DEMO_ENABLED } from "@/lib/demo";
import { authMessage } from "@/lib/authMessages";
import { DEMO_ACCOUNTS, canOpen, roleHome } from "@/lib/people";
import { useSession } from "@/lib/store/hooks";
import { supabase } from "@/lib/supabase";
import type { Role } from "@/lib/types";

const field =
  "mt-1 w-full rounded-ui border border-ink/40 bg-panel px-3 py-2 text-base placeholder:text-muted/80";

/** Only follow ?next= when it is a page on this site that the person may open. */
function destination(next: string | null, role: Role): string {
  if (next && next.startsWith("/") && !next.startsWith("//") && canOpen(role, next)) {
    return next;
  }
  return roleHome(role);
}

export function LoginPanel() {
  const router = useRouter();
  const next = useSearchParams().get("next");
  const { role: current, persona: currentPersona } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (signInError) {
      setError(authMessage(signInError.message));
      setBusy(false);
      return;
    }
    const role = (await startSession()) ?? "resident";
    router.push(destination(next, role));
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

  return (
    <div
      className={`mt-10 grid gap-10 ${DEMO_ENABLED ? "md:grid-cols-[1fr_1.25fr]" : "max-w-lg"}`}
    >
      <section aria-labelledby="account">
        <h2 id="account" className="text-2xl font-bold">Your account</h2>

        {error && (
          <p role="alert" className="mt-4 rounded-ui bg-signal-soft p-3 text-sm font-medium text-signal-ink">
            {error}
          </p>
        )}

        <form onSubmit={handleSignIn} className="mt-4 space-y-4">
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
            Password
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={field}
            />
          </label>
          <p className="text-sm">
            <Link href="/forgot-password" className="font-semibold text-brand-ink underline">
              Forgot your password?
            </Link>
          </p>
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-ui bg-brand px-5 py-2.5 font-semibold text-white hover:bg-brand-deep disabled:opacity-60"
          >
            {busy ? "Please wait..." : "Sign in"}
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

        <p className="mt-4 text-sm text-muted">
          New here?{" "}
          <Link href="/signup" className="font-semibold text-brand-ink underline">
            Create an account
          </Link>
        </p>
      </section>

      {DEMO_ENABLED && (
        <section aria-labelledby="demo">
          <h2 id="demo" className="text-2xl font-bold">Demo accounts</h2>
          <p className="mt-1 text-sm text-muted">For trying each role without an account.</p>
          <ul className="mt-4 space-y-3">
            {DEMO_ACCOUNTS.map((persona) => {
              const { role } = persona;
              const active = current === role && (currentPersona ?? role) === persona.id;
              return (
                <li key={persona.id}>
                  <button
                    type="button"
                    onClick={async () => {
                      await signInAsDemo(role, persona.id);
                      router.push(destination(next, role));
                    }}
                    className={`flex w-full items-center gap-4 rounded-ui border-2 p-4 text-left transition-colors ${
                      active
                        ? "border-brand bg-brand-soft"
                        : "border-line bg-panel hover:border-ink/50"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-road font-display text-lg font-bold text-survey"
                    >
                      {persona.initials}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-lg font-semibold">
                        {persona.name}
                        {active && (
                          <span className="ml-2 text-sm font-medium text-brand-ink">Signed in</span>
                      )}
                    </span>
                    <span className="block text-muted">
                      {persona.title}, {persona.corporation}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {current && (
          <button
            type="button"
            onClick={signOutEverywhere}
            className="mt-4 rounded-ui border-2 border-ink px-4 py-2 font-semibold hover:bg-ink hover:text-paper"
          >
            Sign out
          </button>
        )}
      </section>
      )}
    </div>
  );
}
