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

const PUBLIC_QR_URL_KEY = 'talentsphere_public_qr_url';
export const DEFAULT_PUBLIC_QR_URL =
  process.env.EXPO_PUBLIC_WEB_URL || 'https://tangaflow.com';

let cachedPublicQrUrl = DEFAULT_PUBLIC_QR_URL.replace(/\/+$/, '');

export async function getPublicQrBaseUrl() {
  try {
    const saved = await AsyncStorage.getItem(PUBLIC_QR_URL_KEY);
    if (saved && /^https?:\/\//i.test(saved.trim())) {
      cachedPublicQrUrl = saved.trim().replace(/\/+$/, '');
      return cachedPublicQrUrl;
    }
  } catch {
    // ignore storage errors
  }
  return cachedPublicQrUrl;
}

export async function setPublicQrBaseUrl(url) {
  const clean = String(url || '').trim().replace(/\/+$/, '');
  try {
    if (!clean) {
      await AsyncStorage.removeItem(PUBLIC_QR_URL_KEY);
      cachedPublicQrUrl = DEFAULT_PUBLIC_QR_URL.replace(/\/+$/, '');
      return cachedPublicQrUrl;
    }
    if (/^https?:\/\//i.test(clean)) {
      await AsyncStorage.setItem(PUBLIC_QR_URL_KEY, clean);
      cachedPublicQrUrl = clean;
    }
  } catch {
    // ignore storage errors
  }
  return cachedPublicQrUrl;
}

export function buildUniversalQrUrl(rawToken, baseUrl) {
  const token = String(rawToken || '').trim();
  if (!token) return '';
  if (/^https?:\/\//i.test(token)) return token;
  const base = String(baseUrl || cachedPublicQrUrl || DEFAULT_PUBLIC_QR_URL).replace(/\/+$/, '');
  return `${base}/?qr=${encodeURIComponent(token)}`;
}

export function extractRawQrToken(raw) {
  const txt = String(raw || '').trim();
  if (!txt) return '';
  if (txt.startsWith('TSEMP|') || txt.startsWith('TSQR|')) return txt;
  const match = txt.match(/[?&#](?:qr|token)=([^&#]+)/i);
  if (match && match[1]) {
    try {
      return decodeURIComponent(match[1].replace(/\+/g, ' ')).trim();
    } catch {
      return match[1].trim();
    }
  }
  return txt;
}

export function buildSiteQrPayload(site) {
  return `TSQR|${site.entreprise_id || ''}|${site.id}`;
}

export function buildEmployeeEnrollQrPayload(emp, entrepriseId) {
  return `TSEMP|${entrepriseId || emp.entreprise_id || ''}|${emp.id}|${emp.matricule || 'EMP'}`;
}

export function parseSiteQrPayload(raw) {
  const txt = extractRawQrToken(raw);
  if (txt.startsWith('TSQR|')) {
    const [, entreprise_id, site_id, expStr, hmac] = txt.split('|');
    const expSec = Number(expStr);
    return {
      entreprise_id: entreprise_id || null,
      site_id: site_id || null,
      signed: Boolean(hmac),
      expires_at: Number.isFinite(expSec) && expSec > 0 ? new Date(expSec * 1000).toISOString() : null,
      expired: Number.isFinite(expSec) && expSec > 0 ? Date.now() > expSec * 1000 : false,
    };
  }
  return { site_id: txt || null, signed: false, expires_at: null, expired: false };
}

export function parseQrPayload(raw) {
  const txt = extractRawQrToken(raw);
  if (txt.startsWith('TSEMP|')) {
    const [, entreprise_id, employe_id, matricule, expStr, hmac] = txt.split('|');
    const expSec = Number(expStr);
    const expired = Number.isFinite(expSec) && expSec > 0 ? Date.now() > expSec * 1000 : false;
    return {
      kind: 'enroll',
      entreprise_id: entreprise_id || null,
      employe_id: employe_id || null,
      matricule: matricule || null,
      signed: Boolean(hmac),
      expires_at: Number.isFinite(expSec) && expSec > 0 ? new Date(expSec * 1000).toISOString() : null,
      expired,
      valid: Boolean(employe_id) && !expired,
      raw: txt,
    };
  }
  if (txt.startsWith('TSQR|')) {
    const [, entreprise_id, site_id, expStr, hmac] = txt.split('|');
    const expSec = Number(expStr);
    const expired = Number.isFinite(expSec) && expSec > 0 ? Date.now() > expSec * 1000 : false;
    return {
      kind: 'clock',
      entreprise_id: entreprise_id || null,
      site_id: site_id || null,
      signed: Boolean(hmac),
      expires_at: Number.isFinite(expSec) && expSec > 0 ? new Date(expSec * 1000).toISOString() : null,
      expired,
      valid: Boolean(site_id) && !expired,
      raw: txt,
    };
  }
  if (/^\d+$/.test(txt)) {
    return { kind: 'clock', entreprise_id: null, site_id: txt, signed: false, expires_at: null, expired: false, valid: true, raw: txt };
  }
  return { kind: 'unknown', entreprise_id: null, site_id: null, signed: false, expires_at: null, expired: false, valid: false, raw: txt };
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

export function generateClockEventId() {
  if (typeof globalThis !== 'undefined' && typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  if (typeof globalThis !== 'undefined' && typeof globalThis.crypto?.getRandomValues === 'function') {
    const buf = new Uint8Array(16);
    globalThis.crypto.getRandomValues(buf);
    buf[6] = (buf[6] & 0x0f) | 0x40;
    buf[8] = (buf[8] & 0x3f) | 0x80;
    const hex = Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return `evt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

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
    const payload = entry?.payload || {};
    const queuedAt = entry?.queued_at || payload.horodatage || new Date().toISOString();
    const next = [
      ...current.slice(-49),
      {
        id,
        queued_at: queuedAt,
        site_nom: entry?.site_nom || 'Site',
        payload: {
          ...payload,
          event_id: payload.event_id || generateClockEventId(),
          offline: true,
          horodatage: payload.horodatage || queuedAt,
        },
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

