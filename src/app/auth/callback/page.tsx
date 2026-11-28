"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { needsArea, startSession } from "@/lib/auth";
import { roleHome } from "@/lib/people";

/** Where the email confirmation link and Google send people back to. */
export default function AuthCallbackPage() {
  const router = useRouter();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    // The Supabase client reads the sign-in details from this page's link by itself.
    startSession()
      .then(async (role) => {
        if (!role) return setFailed(true);
        // People who joined with Google have not picked an area yet.
        router.replace((await needsArea()) ? "/choose-area" : roleHome(role));
      })
      .catch(() => setFailed(true));
  }, [router]);

  return (
    <div className="mx-auto max-w-lg px-4 py-12">
      {failed ? (
        <>
          <h1 className="text-3xl font-bold">That link did not work</h1>
          <p className="mt-3 text-muted">
            It may have expired, been used already, or been opened in a different browser from the
            one you signed up in. If you already confirmed your email, just sign in.
          </p>
          <Link href="/login" className="mt-6 inline-block font-semibold text-brand-ink underline">
            Go to sign in
          </Link>
        </>
      ) : (
        <p className="text-muted">Signing you in...</p>
      )}
    </div>
  );
}
