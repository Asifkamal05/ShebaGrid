"use client";

import { useMemo, useSyncExternalStore } from "react";
import { buildHotspots } from "../hotspots";
import { PLACES } from "../places";
import { MINUTE_MS } from "../time";
import { NO_COMPLAINTS, clock, demo, ready } from "./demo";
import { notifications } from "./notifications";
import { SERVER_SESSION, session } from "./session";
import { theme } from "./theme";
import { toasts } from "./toasts";

/**
 * The signed-in person. While React hydrates server HTML it is given the server's signed-out
 * state, so a part of the page that hydrates late (inside Suspense) matches what the server
 * drew, then updates straight after.
 */
export function useSession() {
  return useSyncExternalStore(session.subscribe, session.get, () => SERVER_SESSION);
}

export function useComplaints() {
  return useSyncExternalStore(demo.subscribe, demo.get, () => NO_COMPLAINTS);
}

/** False while the complaints are still being loaded, so a page does not show "none" too early. */
export function useComplaintsReady() {
  return useSyncExternalStore(ready.subscribe, ready.get, () => false);
}

export function useHotspots() {
  const complaints = useComplaints();
  return useMemo(() => buildHotspots(complaints, PLACES), [complaints]);
}

/** The time, rounded down to the minute, so a list does not re-sort more than once a minute. */
export function useNowMinute() {
  return useSyncExternalStore(
    clock.subscribe,
    () => Math.floor(clock.get() / MINUTE_MS) * MINUTE_MS,
    () => 0,
  );
}

export function useNowIso() {
  return new Date(useNowMinute()).toISOString();
}

export function useToasts() {
  return useSyncExternalStore(toasts.subscribe, toasts.get, toasts.get);
}

export function useNotifications() {
  return useSyncExternalStore(notifications.subscribe, notifications.get, notifications.get);
}

export function useDark() {
  return useSyncExternalStore(
    theme.subscribe,
    () => theme.get().dark,
    () => false,
  );
}
