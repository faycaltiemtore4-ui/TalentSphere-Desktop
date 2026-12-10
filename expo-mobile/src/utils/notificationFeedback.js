import { Vibration, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { AndroidImportance, AndroidNotificationPriority, SchedulableTriggerInputTypes } from 'expo-notifications';

export const ALERT_CHANNEL_ID = 'attendance-alerts-v2';
export const ALERT_SOUND_FILE = 'attendance_alert.wav';

export async function configureNotificationSounds() {
  if (Platform.OS === 'android') {
    const channel = {
      description: 'Rappels de pointage, retards et justificatifs',
      importance: AndroidImportance.MAX,
      vibrationPattern: [0, 250, 120, 350],
      enableVibrate: true,
      showBadge: true,
    };
    await Notifications.setNotificationChannelAsync(ALERT_CHANNEL_ID, {
      ...channel, name: 'Alertes de présence', sound: ALERT_SOUND_FILE,
    });
    await Notifications.setNotificationChannelAsync(`${ALERT_CHANNEL_ID}-silent`, {
      ...channel, name: 'Alertes de présence (silencieuses)', sound: null,
    });
  }
}

function playWebAudioFallback(tone) {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const notes =
      tone === 'success'
        ? [
            { freq: 587.33, dur: 0.085, gain: 0.075, type: 'sine', gap: 0.02 },
            { freq: 880, dur: 0.13, gain: 0.085, type: 'sine', gap: 0 },
          ]
        : tone === 'error'
          ? [
              { freq: 290, dur: 0.12, gain: 0.09, type: 'triangle', gap: 0.045 },
              { freq: 205, dur: 0.18, gain: 0.095, type: 'triangle', gap: 0 },
            ]
          : tone === 'warning'
            ? [
                { freq: 493.88, dur: 0.09, gain: 0.075, type: 'triangle', gap: 0.035 },
                { freq: 440, dur: 0.11, gain: 0.075, type: 'triangle', gap: 0 },
              ]
            : [{ freq: 659.25, dur: 0.09, gain: 0.065, type: 'sine', gap: 0 }];

    let cursor = ctx.currentTime;
    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = note.type;
      osc.frequency.setValueAtTime(note.freq, cursor);
      gain.gain.setValueAtTime(0.001, cursor);
      gain.gain.exponentialRampToValueAtTime(note.gain, cursor + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, cursor + note.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(cursor);
      osc.stop(cursor + note.dur + 0.01);
      cursor += note.dur + note.gap;
    }
  } catch {
    /* ignore */
  }
}

export function triggerNotificationFeedback(tone = 'info', prefs = {}) {
  const soundEnabled = prefs.sound_enabled !== false;
  const vibrationEnabled = prefs.vibration_enabled !== false;

  if (soundEnabled) {
    if (Platform.OS === 'web') {
      playWebAudioFallback(tone);
    } else {
      Notifications.scheduleNotificationAsync({
        content: {
          title: 'TalentSphere',
          body: tone === 'error' ? 'Une action nécessite votre attention.' : 'Nouvelle alerte.',
          sound: ALERT_SOUND_FILE,
          priority: AndroidNotificationPriority.MAX,
          data: { feedbackOnly: true },
        },
        trigger: {
          type: SchedulableTriggerInputTypes.TIME_INTERVAL,
          seconds: 1,
          channelId: ALERT_CHANNEL_ID,
        },
      }).catch(() => {});
    }
  }

  if (vibrationEnabled && Platform.OS !== 'web') {
    try {
      if (tone === 'error') {
        // Double vibration appuyée et distincte pour défaut / échec
        Vibration.vibrate([0, 100, 70, 165]);
      } else if (tone === 'warning') {
        // Double impulsion modérée pour retard / avertissement
        Vibration.vibrate([0, 55, 50, 65]);
      } else if (tone === 'success') {
        // Impulsion courte et nette pour succès
        Vibration.vibrate(40);
      } else {
        Vibration.vibrate(25);
      }
    } catch {
      /* ignore */
    }
  }
}
