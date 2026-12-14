import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { Platform, NativeModules } from 'react-native';

export async function getMobilePosition() {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') {
    throw new Error(
      'Localisation refusée : autorisez la position GPS sur votre téléphone pour vérifier que vous êtes sur site.'
    );
  }
  const pos = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.High,
  });
  if (pos?.mocked === true) {
    throw new Error(
      'Position GPS simulée détectée (Fake GPS). Désactivez toute application de localisation fictive pour pointer sur site.'
    );
  }
  const accuracy = Math.round(pos?.coords?.accuracy || 0);
  if (accuracy > 150) {
    throw new Error(
      `Signal GPS trop imprécis (${accuracy} m). Rapprochez-vous d'une zone dégagée ou activez la localisation précise et réessayez.`
    );
  }
  return {
    latitude: Number(pos.coords.latitude.toFixed(6)),
    longitude: Number(pos.coords.longitude.toFixed(6)),
    accuracy,
    is_mocked: Boolean(pos?.mocked),
  };
}

const DEVICE_ID_KEY = 'talentsphere_device_uid';
let memoryDeviceId = null;

async function readHardwareDeviceId() {
  try {
    let appMod = null;
    try {
      appMod = require('expo-application');
    } catch {
      appMod = globalThis?.expo?.modules?.ExpoApplication || NativeModules?.ExpoApplication;
    }
    if (!appMod) return null;
    if (Platform.OS === 'android') {
      const aid =
        typeof appMod.getAndroidId === 'function' ? await appMod.getAndroidId() : appMod.androidId;
      if (aid && String(aid).trim()) return `AND-${String(aid).trim().toUpperCase()}`;
    } else if (Platform.OS === 'ios' && typeof appMod.getIosIdForVendorAsync === 'function') {
      const idfv = await appMod.getIosIdForVendorAsync();
      if (idfv && String(idfv).trim()) return `IOS-${String(idfv).trim().toUpperCase()}`;
    }
  } catch {
    // fallback to SecureStore below
  }
  return null;
}

export async function getOrCreateDeviceId() {
  if (memoryDeviceId) return memoryDeviceId;
  try {
    const hwId = await readHardwareDeviceId();
    if (hwId) {
      memoryDeviceId = hwId;
      await SecureStore.setItemAsync(DEVICE_ID_KEY, hwId).catch(() => {});
      return hwId;
    }
    let uid = await SecureStore.getItemAsync(DEVICE_ID_KEY);
    if (!uid) {
      uid = `TSDEV-${Date.now().toString(36).toUpperCase()}-${Math.random()
        .toString(36)
        .slice(2, 10)
        .toUpperCase()}`;
      await SecureStore.setItemAsync(DEVICE_ID_KEY, uid);
    }
    memoryDeviceId = uid;
    return uid;
  } catch {
    memoryDeviceId = `TSDEV-MOB-${Date.now().toString(36).toUpperCase()}`;
    return memoryDeviceId;
  }
}

export function haversineDistanceMeters(lat1, lon1, lat2, lon2) {
  const a1 = Number(lat1);
  const o1 = Number(lon1);
  const a2 = Number(lat2);
  const o2 = Number(lon2);
  if (![a1, o1, a2, o2].every(Number.isFinite)) return null;
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(a2 - a1);
  const dLon = toRad(o2 - o1);
  const x =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(a1)) * Math.cos(toRad(a2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x)));
}

export function buildSiteQrPayload(site) {
  return `TSQR|${site.entreprise_id || ''}|${site.id}`;
}

export function buildEmployeeEnrollQrPayload(emp, entrepriseId) {
  return `TSEMP|${entrepriseId || emp.entreprise_id || ''}|${emp.id}|${emp.matricule || 'EMP'}`;
}

export function parseSiteQrPayload(raw) {
  const txt = String(raw || '').trim();
  if (txt.startsWith('TSQR|')) {
    const [, entreprise_id, site_id] = txt.split('|');
    return { entreprise_id: entreprise_id || null, site_id: site_id || null };
  }
  return { site_id: txt || null };
}

export function parseQrPayload(raw) {
  const txt = String(raw || '').trim();
  if (txt.startsWith('TSEMP|')) {
    const [, entreprise_id, employe_id, matricule] = txt.split('|');
    return {
      kind: 'enroll',
      entreprise_id: entreprise_id || null,
      employe_id: employe_id || null,
      matricule: matricule || null,
      valid: Boolean(employe_id),
      raw: txt,
    };
  }
  if (txt.startsWith('TSQR|')) {
    const [, entreprise_id, site_id] = txt.split('|');
    return {
      kind: 'clock',
      entreprise_id: entreprise_id || null,
      site_id: site_id || null,
      valid: Boolean(site_id),
      raw: txt,
    };
  }
  if (/^\d+$/.test(txt)) {
    return { kind: 'clock', entreprise_id: null, site_id: txt, valid: true, raw: txt };
  }
  return { kind: 'unknown', entreprise_id: null, site_id: null, valid: false, raw: txt };
}

const ENROLLED_EMP_KEY = 'talentsphere_enrolled_emp';

export async function getEnrolledMobileInfo() {
  try {
    const raw = await SecureStore.getItemAsync(ENROLLED_EMP_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function saveEnrolledMobileInfo(info) {
  try {
    if (!info) {
      await SecureStore.deleteItemAsync(ENROLLED_EMP_KEY);
      return;
    }
    await SecureStore.setItemAsync(ENROLLED_EMP_KEY, JSON.stringify(info));
  } catch {
    // ignore storage errors
  }
}

const QR_OFFLINE_QUEUE_KEY = 'talentsphere_qr_offline_queue';

export async function getOfflineClockQueue() {
  try {
    const raw = await AsyncStorage.getItem(QR_OFFLINE_QUEUE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function enqueueOfflineClock(entry) {
  try {
    const current = await getOfflineClockQueue();
    const id =
      entry?.id ||
      `QRQ-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const next = [
      ...current.slice(-49),
      {
        id,
        queued_at: entry?.queued_at || new Date().toISOString(),
        site_nom: entry?.site_nom || 'Site',
        payload: entry?.payload || {},
      },
    ];
    await AsyncStorage.setItem(QR_OFFLINE_QUEUE_KEY, JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
}

export async function removeOfflineClockById(id) {
  try {
    const current = await getOfflineClockQueue();
    const next = current.filter((item) => item.id !== id);
    await AsyncStorage.setItem(QR_OFFLINE_QUEUE_KEY, JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
}

