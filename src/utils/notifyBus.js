const notifListeners = new Set();
const prefsListeners = new Set();
const pendingBeforeMount = [];
const localActionTimestamps = new Map();
const localEntitySeen = new Map();

let lastCustomNotifyAt = 0;

export function markCustomNotifyHandled() {
  lastCustomNotifyAt = Date.now();
}

export function wasCustomNotifyJustHandled(windowMs = 1200) {
  return Date.now() - lastCustomNotifyAt < windowMs;
}

export function markLocalEntityMutation(nature, entityId) {
  const now = Date.now();
  if (nature) {
    localActionTimestamps.set(nature, now);
  }
  if (nature && entityId != null && entityId !== '') {
    localEntitySeen.set(`${nature}:${entityId}`, now);
  }
}

export function isRecentlyMutatedLocally(nature, entityId, ttlMs = 15000) {
  const now = Date.now();
  if (nature && entityId != null && entityId !== '') {
    const exact = localEntitySeen.get(`${nature}:${entityId}`);
    if (exact && now - exact < ttlMs) return true;
  }
  if (nature && !entityId) {
    const natTs = localActionTimestamps.get(nature);
    if (natTs && now - natTs < 6000) return true;
  }
  return false;
}

export function notify(payload) {
  if (!payload) return;
  const item =
    typeof payload === 'string'
      ? { nature: 'systeme', tone: 'info', title: payload, message: '' }
      : payload;

  if (item.markHandled !== false) {
    markCustomNotifyHandled();
  }

  if (notifListeners.size === 0) {
    pendingBeforeMount.push(item);
    if (pendingBeforeMount.length > 20) pendingBeforeMount.shift();
    return;
  }
  notifListeners.forEach((fn) => {
    try {
      fn(item);
    } catch {
      /* ignore */
    }
  });
}

export function subscribeNotifications(listener) {
  notifListeners.add(listener);
  while (pendingBeforeMount.length > 0) {
    const queued = pendingBeforeMount.shift();
    try {
      listener(queued);
    } catch {
      /* ignore */
    }
  }
  return () => {
    notifListeners.delete(listener);
  };
}

export function emitPrefsUpdated(prefs) {
  prefsListeners.forEach((fn) => {
    try {
      fn(prefs);
    } catch {
      /* ignore */
    }
  });
}

export function subscribePrefsUpdates(listener) {
  prefsListeners.add(listener);
  return () => {
    prefsListeners.delete(listener);
  };
}
