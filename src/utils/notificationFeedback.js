let sharedAudioCtx = null;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function playNotes(notes) {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    let cursor = ctx.currentTime;
    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = note.type || 'sine';
      osc.frequency.setValueAtTime(note.freq, cursor);

      gain.gain.setValueAtTime(0.001, cursor);
      gain.gain.exponentialRampToValueAtTime(note.gain ?? 0.08, cursor + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, cursor + note.dur);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(cursor);
      osc.stop(cursor + note.dur + 0.01);
      cursor += note.dur + (note.gap ?? 0.025);
    }
  } catch {
    /* ignore WebAudio autoplay blocks */
  }
}

export function triggerNotificationFeedback(tone = 'info', prefs = {}) {
  const soundEnabled = prefs.sound_enabled !== false;
  const vibrationEnabled = prefs.vibration_enabled !== false;

  if (soundEnabled) {
    if (tone === 'success') {
      // Son clair et montant pour un succès
      playNotes([
        { freq: 587.33, dur: 0.085, gain: 0.075, type: 'sine', gap: 0.02 },
        { freq: 880, dur: 0.13, gain: 0.085, type: 'sine', gap: 0 },
      ]);
    } else if (tone === 'error') {
      // Double tonalité grave distincte pour un défaut / échec
      playNotes([
        { freq: 290, dur: 0.12, gain: 0.09, type: 'triangle', gap: 0.045 },
        { freq: 205, dur: 0.18, gain: 0.095, type: 'triangle', gap: 0 },
      ]);
    } else if (tone === 'warning') {
      // Double bip d'attention pour un retard / avertissement
      playNotes([
        { freq: 493.88, dur: 0.09, gain: 0.075, type: 'triangle', gap: 0.035 },
        { freq: 440, dur: 0.11, gain: 0.075, type: 'triangle', gap: 0 },
      ]);
    } else {
      playNotes([{ freq: 659.25, dur: 0.09, gain: 0.065, type: 'sine', gap: 0 }]);
    }
  }

  if (vibrationEnabled && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      if (tone === 'error') {
        navigator.vibrate([95, 60, 145]);
      } else if (tone === 'warning') {
        navigator.vibrate([55, 45, 55]);
      } else if (tone === 'success') {
        navigator.vibrate(40);
      } else {
        navigator.vibrate(25);
      }
    } catch {
      /* ignore */
    }
  }
}
