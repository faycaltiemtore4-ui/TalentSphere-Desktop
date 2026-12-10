import AsyncStorage from '@react-native-async-storage/async-storage';

const PREFS_KEY_PREFIX = '@TalentSphere:notif_prefs_';

export const DEFAULT_NOTIF_PREFS = {
  pointeuse_hors_ligne: true,
  retard_employe: true,
  empreinte_inconnue: true,
  sound_enabled: true,
  vibration_enabled: true,
  live_banners_enabled: true,
};

export function getNotifPrefsKey(userId) {
  return `${PREFS_KEY_PREFIX}${userId || 'default'}`;
}

export async function loadNotifPrefs(userId) {
  try {
    const raw = await AsyncStorage.getItem(getNotifPrefsKey(userId));
    if (raw) {
      return { ...DEFAULT_NOTIF_PREFS, ...JSON.parse(raw) };
    }
  } catch {
    /* ignore */
  }
  return { ...DEFAULT_NOTIF_PREFS };
}

export async function saveNotifPrefs(userId, prefs) {
  const merged = { ...DEFAULT_NOTIF_PREFS, ...(prefs || {}) };
  try {
    await AsyncStorage.setItem(getNotifPrefsKey(userId), JSON.stringify(merged));
  } catch {
    /* ignore */
  }
  return merged;
}
