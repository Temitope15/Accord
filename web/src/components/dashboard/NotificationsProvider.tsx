"use client";

// One source of truth for notifications inside the dashboard, so the bell and Home stay in sync.
// Refreshes every 30 s and whenever the tab regains focus.
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { Notification, NotificationPage } from "@/lib/types";

const POLL_MS = 30_000;
const PAGE = 10;

interface Value {
  items: Notification[];
  unread: number;
  hasMore: boolean;
  loaded: boolean;
  refresh: () => Promise<void>;
  loadMore: () => Promise<void>;
  markRead: (ids: string[]) => Promise<void>;
  markAllRead: () => Promise<void>;
}

const Ctx = createContext<Value | undefined>(undefined);

async function getPage(before?: string | null): Promise<NotificationPage> {
  const q = new URLSearchParams({ limit: String(PAGE) });
  if (before) q.set("before", before);
  const res = await fetch(`/api/notifications?${q}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`notifications ${res.status}`);
  return res.json();
}

async function postRead(body: unknown): Promise<number> {
  const res = await fetch("/api/notifications/read", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`mark read ${res.status}`);
  return (await res.json()).unread as number;
}

export function NotificationsProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Notification[]>([]);
  const [unread, setUnread] = useState(0);
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const extraPages = useRef(false); // once the user pages further, keep what they've loaded on refresh

  const refresh = useCallback(async () => {
    try {
      const page = await getPage();
      setUnread(page.unread);
      setItems((prev) => {
        if (!extraPages.current) return page.items;
        const seen = new Set(page.items.map((n) => n.id));
        return [...page.items, ...prev.filter((n) => !seen.has(n.id))];
      });
      if (!extraPages.current) setNextBefore(page.nextBefore);
    } catch {
      // Keep showing what we have; the next poll retries.
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), POLL_MS);
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);

  const loadMore = useCallback(async () => {
    if (!nextBefore) return;
    const page = await getPage(nextBefore);
    extraPages.current = true;
    setItems((prev) => [...prev, ...page.items.filter((n) => !prev.some((p) => p.id === n.id))]);
    setNextBefore(page.nextBefore);
    setUnread(page.unread);
  }, [nextBefore]);

  const markRead = useCallback(async (ids: string[]) => {
    const fresh = ids.filter((id) => items.some((n) => n.id === id && !n.read));
    if (!fresh.length) return;
    setItems((prev) => prev.map((n) => (fresh.includes(n.id) ? { ...n, read: true } : n)));
    setUnread((u) => Math.max(0, u - fresh.length));
    try {
      setUnread(await postRead({ ids: fresh }));
    } catch {
      void refresh(); // fall back to the server's view
    }
  }, [items, refresh]);

  const markAllRead = useCallback(async () => {
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnread(0);
    try {
      setUnread(await postRead({ all: true }));
    } catch {
      void refresh();
    }
  }, [refresh]);

  return (
    <Ctx.Provider value={{ items, unread, hasMore: nextBefore !== null, loaded, refresh, loadMore, markRead, markAllRead }}>
      {children}
    </Ctx.Provider>
  );
}

export function useNotifications(): Value {
  const v = useContext(Ctx);
  if (!v) throw new Error("useNotifications must be used inside NotificationsProvider.");
  return v;
}

/** "just now", "5m ago", "3h ago", "2d ago", then a date. */
export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}
