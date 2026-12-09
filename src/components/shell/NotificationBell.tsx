"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { BellIcon } from "@/components/ui/icons";
import { useDismiss } from "@/components/ui/useDismiss";
import { formatDateTime } from "@/lib/format";
import {
  groupNotifications,
  relativeTime,
  unreadCount,
  type AppNotification,
} from "@/lib/notifications";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  subscribeToNotifications,
} from "@/lib/remote";
import { useNotifications } from "@/lib/store/hooks";
import {
  addNotification,
  markAllRead,
  markOneRead,
  setNotificationError,
  setNotifications,
} from "@/lib/store/notifications";
import { pushToast } from "@/lib/store/toasts";

/** How often to reload the list while the live connection is down. */
const POLL_MS = 60_000;

/** The header bell. Only real accounts render it; demo accounts have nothing in the database. */
export function NotificationBell({ accountId }: { accountId: string }) {
  const { items, loaded, error } = useNotifications();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, box);
  const unread = unreadCount(items);
  const groups = groupNotifications(items);

  useEffect(() => {
    let active = true;
    let timer: number | null = null;

    const refresh = async () => {
      try {
        const next = await listNotifications(accountId);
        if (active) setNotifications(next);
      } catch {
        if (active) setNotificationError("Could not load notifications.");
      }
    };

    const stopPolling = () => {
      if (timer !== null) window.clearInterval(timer);
      timer = null;
    };
    const startPolling = () => {
      if (timer === null) timer = window.setInterval(() => void refresh(), POLL_MS);
    };

    const stop = subscribeToNotifications(
      accountId,
      (notification) => {
        if (!active) return;
        addNotification(notification);
        pushToast({
          text: notification.title,
          tone: notification.kind === "escalated" ? "alert" : "info",
        });
      },
      (live) => {
        if (!active) return;
        if (live) {
          stopPolling();
          // Anything that arrived while the connection was down.
          void refresh();
        } else {
          startPolling();
        }
      },
    );
    void refresh();
    // Poll until the live connection says it is up.
    startPolling();

    return () => {
      active = false;
      stop();
      stopPolling();
    };
  }, [accountId]);

  const onSelect = (notification: AppNotification) => {
    setOpen(false);
    if (notification.readAt) return;
    markOneRead(notification.id);
    void markNotificationRead(notification.id).catch(() => {
      setNotificationError("Could not mark that notification as read.");
    });
  };

  const onMarkAll = () => {
    markAllRead();
    void markAllNotificationsRead().catch(() => {
      setNotificationError("Could not mark all notifications as read.");
    });
  };

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        onClick={() => setOpen((value) => !value)}
        className="relative grid h-9 w-9 place-items-center rounded-full text-on-road hover:bg-on-road/10"
      >
        <BellIcon size={20} />
        {unread > 0 && (
          <span
            aria-hidden="true"
            className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-survey px-1 text-[10px] font-bold leading-none text-road"
          >
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="fixed inset-x-2 top-16 z-50 rounded-ui border border-line bg-panel text-ink shadow-lift sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-80">
          <div className="flex items-center justify-between gap-3 border-b border-line px-3 py-2.5">
            <h2 className="font-semibold">Notifications</h2>
            {unread > 0 && (
              <button
                type="button"
                onClick={onMarkAll}
                className="rounded-ui px-1 text-sm font-semibold text-brand-ink hover:underline"
              >
                Mark all as read
              </button>
            )}
          </div>
          <div className="max-h-[70vh] overflow-y-auto sm:max-h-96">
            {error && (
              <p role="alert" className="px-3 py-2 text-sm text-signal-ink">
                {error}
              </p>
            )}
            {!loaded ? (
              <p className="px-3 py-4 text-sm text-muted">Loading…</p>
            ) : items.length === 0 ? (
              <p className="px-3 py-4 text-sm text-muted">No notifications yet.</p>
            ) : (
              <>
                <Section title="Today" items={groups.today} onSelect={onSelect} />
                <Section title="Earlier" items={groups.earlier} onSelect={onSelect} />
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Section({
  title,
  items,
  onSelect,
}: {
  title: string;
  items: AppNotification[];
  onSelect: (notification: AppNotification) => void;
}) {
  if (items.length === 0) return null;
  return (
    <section className="py-1">
      <h3 className="px-3 py-1 text-xs font-semibold uppercase tracking-wide text-muted">
        {title}
      </h3>
      <ul>
        {items.map((item) => (
          <li key={item.id}>
            <Link
              href={item.ticketCode ? `/complaints/${item.ticketCode}` : "/complaints"}
              onClick={() => onSelect(item)}
              className="flex gap-2 px-3 py-2.5 hover:bg-wash"
            >
              <span
                aria-hidden="true"
                className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                  item.readAt ? "bg-transparent" : "bg-survey"
                }`}
              />
              <span className="min-w-0">
                <span className={`block text-sm ${item.readAt ? "" : "font-semibold"}`}>
                  {!item.readAt && (
                    <span className="mr-1.5 rounded-ui border border-brand-ink px-1 text-[11px] font-semibold text-brand-ink">
                      New
                    </span>
                  )}
                  {item.title}
                </span>
                {item.body && <span className="block text-xs text-muted">{item.body}</span>}
                <time
                  dateTime={item.createdAt}
                  title={formatDateTime(item.createdAt)}
                  className="mt-0.5 block text-[11px] text-muted"
                >
                  {relativeTime(item.createdAt)}
                </time>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
