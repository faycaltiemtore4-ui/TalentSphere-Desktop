import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { AndroidNotificationPriority } from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '../hooks/useAuth';
import client from '../services/http/client';
import { getNotificationMeta } from '../utils/notificationMeta';
import {
  DEFAULT_NOTIF_PREFS,
  loadNotifPrefs,
  saveNotifPrefs,
} from '../utils/notificationPrefs';
import { configureNotificationSounds, triggerNotificationFeedback } from '../utils/notificationFeedback';
import {
  subscribeNotifications,
  subscribePrefsUpdates,
  emitPrefsUpdated,
  notify as busNotify,
} from '../utils/notifyBus';

const MAX_VISIBLE = 3;
const AUTO_DISMISS_MS = 3000;
const DEDUPE_WINDOW_MS = 3500;

Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const feedbackOnly = notification.request.content.data?.feedbackOnly === true;
    return {
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: !feedbackOnly,
    shouldShowList: !feedbackOnly,
    priority: AndroidNotificationPriority.MAX,
    };
  },
});

const NotificationContext = createContext(null);

export function NotificationProvider({ children }) {
  const { user } = useAuth();
  const userId = user?.id || 'default';

  const [prefs, setPrefs] = useState(DEFAULT_NOTIF_PREFS);
  const [stack, setStack] = useState({ visible: [], queue: [] });

  const prefsRef = useRef(prefs);
  useEffect(() => {
    prefsRef.current = prefs;
  }, [prefs]);

  const timersRef = useRef(new Map());
  const dedupeRef = useRef(new Map());
  const seenShownRef = useRef(new Set());
  const seqRef = useRef(0);

  useEffect(() => {
    if (!user?.id) return undefined;
    let active = true;
    (async () => {
      try {
        await configureNotificationSounds();
        if (Platform.OS === 'web') return;
        const projectId = Constants?.expoConfig?.extra?.eas?.projectId || Constants?.easConfig?.projectId;
        if (!projectId) return;
        let permission = await Notifications.getPermissionsAsync();
        if (permission.status !== 'granted') permission = await Notifications.requestPermissionsAsync();
        if (!active || permission.status !== 'granted') return;
        const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
        if (active && token) {
          await client.post('/api/notifications/register', {
            token,
            platform: Platform.OS,
            soundEnabled: prefsRef.current.sound_enabled !== false,
            attendanceEnabled: prefsRef.current.retard_employe !== false,
          });
          await AsyncStorage.setItem(`@TalentSphere:push_token_${user.id}`, token);
        }
      } catch {
        // L'inscription push reste facultative si les permissions ou le réseau manquent.
      }
    })();
    return () => { active = false; };
  }, [user?.id, prefs.sound_enabled, prefs.retard_employe]);

  useEffect(() => {
    let mounted = true;
    loadNotifPrefs(userId).then((loaded) => {
      if (mounted && loaded) setPrefs(loaded);
    });
    return () => {
      mounted = false;
    };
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
        const next = { ...DEFAULT_NOTIF_PREFS, ...prev, [key]: nextVal };
        saveNotifPrefs(userId, next).catch(() => {});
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
