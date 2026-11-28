"use client";

import { useEffect } from "react";
import { refreshAccount } from "@/lib/auth";
import { startDemo, syncComplaints } from "@/lib/store/demo";
import { useSession } from "@/lib/store/hooks";
import { hydrateSession } from "@/lib/store/session";
import { hydrateTheme } from "@/lib/store/theme";
import { Toaster } from "./Toaster";

/** Loads the session and theme in the browser, then the complaints, and shows the toasts. */
export function DemoLayer() {
  const { hydrated, role, account } = useSession();
  const accountId = account?.id ?? null;

  useEffect(() => {
    const stop = startDemo();
    hydrateTheme();
    hydrateSession();
    refreshAccount();
    return stop;
  }, []);

  // Load the complaints once we know who is signed in, and again if that or their role changes.
  useEffect(() => {
    if (hydrated) void syncComplaints(accountId);
  }, [hydrated, accountId, role]);

  return <Toaster />;
}
