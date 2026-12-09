import type { AppNotification } from "../notifications";
import { createStore } from "./create-store";

export interface NotificationsState {
  items: AppNotification[];
  loaded: boolean;
  error: string | null;
}

const LIMIT = 50;

export const notifications = createStore<NotificationsState>({
  items: [],
  loaded: false,
  error: null,
});

/** Replaces the list with the server's, keeping any newer realtime row that arrived first. */
export function setNotifications(items: AppNotification[]) {
  notifications.set((state) => {
    const incoming = new Set(items.map((item) => item.id));
    const extra = state.items.filter((item) => !incoming.has(item.id));
    const merged = [...extra, ...items]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, LIMIT);
    return { items: merged, loaded: true, error: null };
  });
}

export function addNotification(item: AppNotification) {
  notifications.set((state) => {
    if (state.items.some((existing) => existing.id === item.id)) return state;
    return { ...state, items: [item, ...state.items].slice(0, LIMIT) };
  });
}

export function markOneRead(id: number) {
  const at = new Date().toISOString();
  notifications.set((state) => ({
    ...state,
    items: state.items.map((item) =>
      item.id === id && !item.readAt ? { ...item, readAt: at } : item,
    ),
  }));
}

export function markAllRead() {
  const at = new Date().toISOString();
  notifications.set((state) => ({
    ...state,
    items: state.items.map((item) => (item.readAt ? item : { ...item, readAt: at })),
  }));
}

export function setNotificationError(message: string | null) {
  notifications.set((state) => ({ ...state, error: message }));
}
