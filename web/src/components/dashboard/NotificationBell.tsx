"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/dashboard/icons";
import { timeAgo, useNotifications } from "@/components/dashboard/NotificationsProvider";
import type { Notification } from "@/lib/types";

export function NotificationBell() {
  const router = useRouter();
  const reduce = useReducedMotion();
  const { items, unread, loaded, markRead, markAllRead } = useNotifications();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  // Badge "pop" whenever the unread count goes up.
  const prevUnread = useRef(unread);
  const [popKey, setPopKey] = useState(0);
  useEffect(() => {
    if (unread > prevUnread.current) setPopKey((k) => k + 1);
    prevUnread.current = unread;
  }, [unread]);

  // Close on outside click or Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const openItem = (n: Notification) => {
    void markRead([n.id]);
    setOpen(false);
    if (n.link) router.push(n.link);
  };

  const latest = items.slice(0, 10);

  return (
    <div className="db-bell" ref={wrap}>
      <button
        type="button"
        className="db-icon-btn"
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="bell" size={20} />
        {unread > 0 && (
          <motion.span
            key={popKey}
            className="db-badge"
            initial={reduce ? false : { scale: 0.4 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 600, damping: 14 }}
          >
            {unread > 9 ? "9+" : unread}
          </motion.span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            className="db-dropdown"
            role="dialog"
            aria-label="Notifications"
            initial={reduce ? false : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6 }}
            transition={{ duration: 0.15 }}
          >
            <div className="db-dropdown-head">
              <strong>Notifications</strong>
              {unread > 0 && (
                <button type="button" className="db-link-btn" onClick={() => void markAllRead()}>
                  Mark all read
                </button>
              )}
            </div>
            {!loaded ? (
              <p className="db-empty">Loading…</p>
            ) : latest.length === 0 ? (
              <p className="db-empty">No notifications yet. We'll let you know when something needs you.</p>
            ) : (
              <ul className="db-notif-list">
                {latest.map((n) => (
                  <li key={n.id}>
                    <button type="button" className={`db-notif${n.read ? "" : " is-unread"}`} onClick={() => openItem(n)}>
                      <span className="db-notif-dot" aria-hidden="true" />
                      <span className="db-notif-title">{n.title}</span>
                      <span className="db-notif-time">{timeAgo(n.createdAt)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
