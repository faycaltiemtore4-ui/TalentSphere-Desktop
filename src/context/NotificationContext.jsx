import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { getNotificationMeta } from '../utils/notificationMeta';
import {
  DEFAULT_NOTIF_PREFS,
  loadNotifPrefs,
  saveNotifPrefs,
} from '../utils/notificationPrefs';
import { triggerNotificationFeedback } from '../utils/notificationFeedback';
import {
  subscribeNotifications,
  subscribePrefsUpdates,
  emitPrefsUpdated,
  notify as busNotify,
} from '../utils/notifyBus';

const MAX_VISIBLE = 3;
const AUTO_DISMISS_MS = 3000;
const DEDUPE_WINDOW_MS = 3500;

const NotificationContext = createContext(null);

export function NotificationProvider({ children }) {
  const { user } = useAuth();
  const userId = user?.id || 'default';

  const [prefs, setPrefs] = useState(() => loadNotifPrefs(userId));
  const [stack, setStack] = useState({ visible: [], queue: [] });

  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  const timersRef = useRef(new Map());
  const dedupeRef = useRef(new Map());
  const seqRef = useRef(0);

  useEffect(() => {
    setPrefs(loadNotifPrefs(userId));
  }, [userId]);

  useEffect(() => {
    return subscribePrefsUpdates((next) => {
      setPrefs({ ...DEFAULT_NOTIF_PREFS, ...(next || {}) });
    });
  }, []);

  const clearTimer = useCallback((id) => {
    const t = timersRef.current.get(id);
    if (t) {
      clearTimeout(t);
      timersRef.current.delete(id);
    }
  }, []);

  const dismiss = useCallback(
    (id) => {
      clearTimer(id);
      setStack((prev) => {
        const idx = prev.visible.findIndex((item) => item.id === id);
        if (idx === -1) {
          return {
            ...prev,
            queue: prev.queue.filter((item) => item.id !== id),
          };
        }
        const remainingVisible = prev.visible.filter((item) => item.id !== id);
        if (prev.queue.length === 0) {
          return { visible: remainingVisible, queue: [] };
        }
        const [promoted, ...restQueue] = prev.queue;
        return {
          visible: [...remainingVisible, promoted],
          queue: restQueue,
        };
      });
    },
    [clearTimer]
  );

  // Démarre les minuteries et le retour sonore/vibreur dès qu'une notification devient visible
  const seenShownRef = useRef(new Set());
  useEffect(() => {
    for (const item of stack.visible) {
      if (!seenShownRef.current.has(item.id)) {
        seenShownRef.current.add(item.id);
        if (!item.silent) {
          triggerNotificationFeedback(item.tone, prefsRef.current);
        }
      }
      if (!timersRef.current.has(item.id)) {
        const duration = item.durationMs || AUTO_DISMISS_MS;
        const timer = setTimeout(() => {
          dismiss(item.id);
        }, duration);
        timersRef.current.set(item.id, timer);
      }
    }
  }, [stack.visible, dismiss]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((t) => clearTimeout(t));
      timers.clear();
    };
  }, []);

  const pushNotification = useCallback((raw) => {
    if (!raw) return;
    const meta = getNotificationMeta(raw.nature, raw.tone);
    const title = String(raw.title || meta.natureLabel).trim();
    const message = String(raw.message || '').trim();
    const dedupeKey = raw.dedupeKey || `${meta.nature}:${meta.tone}:${title}:${message}`;

    const now = Date.now();
    const lastTs = dedupeRef.current.get(dedupeKey);
    if (lastTs && now - lastTs < DEDUPE_WINDOW_MS) {
      return;
    }
    dedupeRef.current.set(dedupeKey, now);
    if (dedupeRef.current.size > 120) {
      for (const [k, ts] of dedupeRef.current.entries()) {
        if (now - ts > DEDUPE_WINDOW_MS * 2) dedupeRef.current.delete(k);
      }
    }

    seqRef.current += 1;
    const entry = {
      id: `notif-${now}-${seqRef.current}`,
      nature: meta.nature,
      natureLabel: meta.natureLabel,
      tone: meta.tone,
      palette: meta.palette,
      title,
      message,
      createdAt: now,
      silent: Boolean(raw.silent),
      durationMs: raw.durationMs || AUTO_DISMISS_MS,
    };

    setStack((prev) => {
      if (prev.visible.length < MAX_VISIBLE) {
        return {
          visible: [...prev.visible, entry],
          queue: prev.queue,
        };
      }
      const cappedQueue = prev.queue.length >= 25 ? prev.queue.slice(-24) : prev.queue;
      return {
        visible: prev.visible,
        queue: [...cappedQueue, entry],
      };
    });
  }, []);

  useEffect(() => {
    return subscribeNotifications(pushNotification);
  }, [pushNotification]);

  const updatePref = useCallback(
    (key, value) => {
      setPrefs((prev) => {
        const nextVal = typeof value === 'boolean' ? value : !prev[key];
        const next = saveNotifPrefs(userId, { ...prev, [key]: nextVal });
        emitPrefsUpdated(next);
        return next;
      });
    },
    [userId]
  );

  const clearAll = useCallback(() => {
    timersRef.current.forEach((t) => clearTimeout(t));
    timersRef.current.clear();
    setStack({ visible: [], queue: [] });
  }, []);

  const testFeedback = useCallback((tone = 'success') => {
    triggerNotificationFeedback(tone, prefsRef.current);
  }, []);

  return (
    <NotificationContext.Provider
      value={{
        visible: stack.visible,
        queueCount: stack.queue.length,
        prefs,
        updatePref,
        notify: busNotify,
        dismiss,
        clearAll,
        testFeedback,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  return useContext(NotificationContext);
}
