import { normalizeQrWebBase, qrWebLink, qrFromWebUrl } from './qrWebLink';
export { normalizeQrWebBase } from './qrWebLink';
import { isMobilePhoneDevice } from './platform';

const DEVICE_ID_KEY = 'talentsphere_device_uid';

export function getOrCreateDeviceId() {
  try {
    const hwId =
      typeof window !== 'undefined' ? window.talentsphereDesktop?.getDeviceId?.() : null;
    if (hwId) {
      window.localStorage.setItem(DEVICE_ID_KEY, hwId);
      return hwId;
    }
    const mobilePhone = isMobilePhoneDevice();
    let uid = window.localStorage.getItem(DEVICE_ID_KEY);
    if (!mobilePhone) {
      if (!uid || !String(uid).startsWith('TSDEV-WEB-')) {
        uid = `TSDEV-WEB-${Date.now().toString(36).toUpperCase()}-${Math.random()
          .toString(36)
          .slice(2, 8)
          .toUpperCase()}`;
        window.localStorage.setItem(DEVICE_ID_KEY, uid);
      }
      return uid;
    }
    if (!uid || String(uid).startsWith('TSDEV-WEB-')) {
      const rand =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `TSDEV-MOB-${Date.now().toString(36).toUpperCase()}-${Math.random()
              .toString(36)
              .slice(2, 8)
              .toUpperCase()}`;
      uid = rand;
      window.localStorage.setItem(DEVICE_ID_KEY, uid);
    }
    return uid;
  } catch {
    return `TSDEV-WEB-${Date.now().toString(36).toUpperCase()}`;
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

export async function getBrowserPosition(lang = 'fr') {
  const en = lang === 'en';
  const nativeGeo =
    typeof window !== 'undefined' ? window.talentsphereDesktop?.getNativePosition : null;
  const isWinDesktop =
    typeof window !== 'undefined' && window.talentsphereDesktop?.platform === 'win32';

  if (nativeGeo && isWinDesktop) {
    const res = await nativeGeo();
    if (res?.ok && Number.isFinite(res.latitude) && Number.isFinite(res.longitude)) {
      return {
        latitude: res.latitude,
        longitude: res.longitude,
        accuracy: res.accuracy ?? 50,
        is_mocked: false,
      };
    }
    throw new Error(res?.error || (en ? 'Impossible to get GPS position' : 'Impossible de récupérer la position GPS'));
  }

  try {
    return await new Promise((resolve, reject) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        reject(new Error(en ? 'Geolocation not available in this browser' : 'Géolocalisation non disponible sur ce navigateur'));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const accuracy = Math.round(pos.coords.accuracy || 0);
          if (accuracy > 250) {
            reject(
              new Error(
                en
                  ? `GPS signal too imprecise (${accuracy} m). Enable high-accuracy location on your phone and try again.`
                  : `Signal GPS trop imprécis (${accuracy} m). Activez la localisation haute précision sur votre téléphone et réessayez.`
              )
            );
            return;
          }
          resolve({
            latitude: Number(pos.coords.latitude.toFixed(6)),
            longitude: Number(pos.coords.longitude.toFixed(6)),
            accuracy,
            is_mocked: false,
          });
        },
        (err) => {
          const en = lang === 'en';
          const msg =
            err?.code === 1
              ? en
                ? 'Location refused: allow access to your position to verify you are on site.'
                : "Localisation refusée : autorisez l'accès à votre position pour vérifier que vous êtes sur site."
              : err?.code === 2
                ? en
                  ? 'GPS position unavailable for now. Enable location and try again.'
                  : 'Position GPS indisponible pour le moment. Activez la localisation et réessayez.'
                : err?.code === 3
                  ? en
                    ? 'GPS read timeout. Try again on site.'
                    : 'Délai dépassé lors de la lecture GPS. Réessayez sur place.'
                  : err?.message || (en ? 'Impossible to get GPS position' : 'Impossible de récupérer la position GPS');
          reject(new Error(msg));
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 10000 }
      );
    });
  } catch (err) {
    if (nativeGeo) {
      const res = await nativeGeo();
      if (res?.ok && Number.isFinite(res.latitude) && Number.isFinite(res.longitude)) {
        return {
          latitude: res.latitude,
          longitude: res.longitude,
          accuracy: res.accuracy ?? 50,
          is_mocked: false,
        };
      }
      if (res?.error) {
        throw new Error(res.error);
      }
    }
    throw err;
  }
}

export function getMobilePlatformName() {
  if (typeof navigator === 'undefined') return 'web';
  const ua = String(navigator.userAgent || '').toLowerCase();
  if (/android/.test(ua)) return 'android';
  if (/iphone|ipad|ipod/.test(ua)) return 'ios';
  return 'web';
}

const PUBLIC_QR_URL_KEY = 'talentsphere_public_qr_url';
export const DEFAULT_PUBLIC_QR_URL = 'https://talentsphere-desktop.onrender.com';
const qrLoopbackAllowed = Boolean(import.meta.env.DEV || import.meta.env.VITE_QR_ALLOW_LOOPBACK === '1');

export function isPrivatePreviewOrigin(origin) {
  try {
    const host = origin ? new URL(String(origin)).hostname : '';
    return /^(?:ais-dev-|ais-pre-)/i.test(host);
  } catch {
    return false;
  }
}

export function getPublicQrBaseUrl() {
  let current = '';
  try {
    if (typeof window !== 'undefined') {
      const saved = normalizeQrWebBase(window.localStorage?.getItem(PUBLIC_QR_URL_KEY), qrLoopbackAllowed);
      if (saved && !isPrivatePreviewOrigin(saved)) return saved;
      if (saved && isPrivatePreviewOrigin(saved)) {
        window.localStorage?.removeItem(PUBLIC_QR_URL_KEY);
      }
      if (!window.talentsphereDesktop && !isPrivatePreviewOrigin(window.location?.origin)) {
        current = normalizeQrWebBase(window.location?.origin, qrLoopbackAllowed);
      }
    }
  } catch { /* ignore storage access errors */ }
  return (
    normalizeQrWebBase(import.meta.env.VITE_PUBLIC_WEB_URL, qrLoopbackAllowed) ||
    current ||
    DEFAULT_PUBLIC_QR_URL
  );
}

export function hasCustomPublicQrBaseUrl() {
  try {
    const saved =
      typeof window !== 'undefined'
        ? normalizeQrWebBase(window.localStorage?.getItem(PUBLIC_QR_URL_KEY), qrLoopbackAllowed)
        : '';
    return Boolean(saved && !isPrivatePreviewOrigin(saved));
  } catch {
    return false;
  }
}

export function clearPublicQrBaseUrl() {
  try {
    window.localStorage?.removeItem(PUBLIC_QR_URL_KEY);
  } catch {
    /* ignore storage write errors */
  }
  return getPublicQrBaseUrl();
}

export function setPublicQrBaseUrl(value) {
  const clean = normalizeQrWebBase(value, qrLoopbackAllowed);
  if (!clean || isPrivatePreviewOrigin(clean)) return '';
  try { window.localStorage?.setItem(PUBLIC_QR_URL_KEY, clean); } catch { /* ignore storage write errors */ }
  return clean;
}

export function evaluateSiteGeofence(site, pos, lang = 'fr') {
  const en = lang === 'en';
  const hasSiteCoords =
    site &&
    site.latitude != null &&
    site.longitude != null &&
    site.latitude !== '' &&
    site.longitude !== '' &&
    Number.isFinite(Number(site.latitude)) &&
    Number.isFinite(Number(site.longitude));

  if (!hasSiteCoords) {
    return {
      ok: false,
      reason: 'missing_site_gps',
      message: en
        ? 'You cannot clock in: the GPS coordinates of this site are not configured. Ask HR to configure the site position and reprint the QR.'
        : "Vous ne pouvez pas pointer : les coordonnées GPS de ce site ne sont pas configurées. Demandez aux RH de configurer la position du site et de réimprimer le QR.",
    };
  }

  if (!pos || !Number.isFinite(Number(pos.latitude)) || !Number.isFinite(Number(pos.longitude))) {
    return {
      ok: false,
      reason: 'missing_device_gps',
      message: en
        ? 'You cannot clock in: your GPS position could not be verified. Enable location and try again on site.'
        : "Vous ne pouvez pas pointer : votre position GPS n'a pas pu être vérifiée. Activez la géolocalisation et réessayez sur site.",
    };
  }

  const dist = haversineDistanceMeters(
    pos.latitude,
    pos.longitude,
    site.latitude,
    site.longitude
  );
  const rayon = Number(site.rayon_metres) > 0 ? Number(site.rayon_metres) : 100;
  if (!Number.isFinite(dist)) {
    return {
      ok: false,
      reason: 'invalid_distance',
      message: en
        ? 'You cannot clock in: GPS distance calculation impossible.'
        : 'Vous ne pouvez pas pointer : calcul de distance GPS impossible.',
    };
  }

  if (dist > rayon) {
    const siteLabel = site.nom ? (en ? `"${site.nom}"` : `« ${site.nom} »`) : en ? 'the site' : 'du site';
    return {
      ok: false,
      reason: 'out_of_range',
      dist,
      rayon,
      message: en
        ? `You cannot clock in: you are not on site (${dist} m from ${siteLabel}, allowed radius: ${rayon} m).`
        : `Vous ne pouvez pas pointer : vous n'êtes pas sur le site (${dist} m de ${siteLabel}, rayon autorisé : ${rayon} m).`,
    };
  }

  return { ok: true, dist, rayon };
}

export function buildUniversalQrUrl(token, base, siteGeo = null) {
  return qrWebLink(token, base || getPublicQrBaseUrl(), qrLoopbackAllowed, siteGeo);
}

export function extractRawQrToken(raw) {
  const txt = String(raw || '').trim();
  if (!txt) return '';
  const qrLinkToken = qrFromWebUrl(txt);
  if (qrLinkToken) return qrLinkToken;
  if (txt.startsWith('TSEMP|') || txt.startsWith('TSQR|')) return txt;
  try {
    if (/^https?:\/\//i.test(txt)) {
      const url = new URL(txt);
      const fromQuery = url.searchParams.get('qr') || url.searchParams.get('token');
      if (fromQuery) return fromQuery.trim();
      const hashQueryIdx = url.hash.indexOf('?');
      if (hashQueryIdx >= 0) {
        const hp = new URLSearchParams(url.hash.slice(hashQueryIdx + 1));
        const fromHash = hp.get('qr') || hp.get('token');
        if (fromHash) return fromHash.trim();
      }
    } else if (txt.includes('qr=')) {
      const qIdx = txt.indexOf('?');
      const params = new URLSearchParams(qIdx >= 0 ? txt.slice(qIdx + 1) : txt);
      const fromParam = params.get('qr') || params.get('token');
      if (fromParam) return fromParam.trim();
    }
  } catch {
    // fallback to raw string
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

export function getEnrolledMobileInfo() {
  try {
    const raw = window.localStorage.getItem(ENROLLED_EMP_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveEnrolledMobileInfo(info) {
  try {
    if (!info) {
      window.localStorage.removeItem(ENROLLED_EMP_KEY);
      return;
    }
    window.localStorage.setItem(ENROLLED_EMP_KEY, JSON.stringify(info));
  } catch {
    // ignore storage errors
  }
}

const QR_OFFLINE_QUEUE_KEY = 'talentsphere_qr_offline_queue';

export function getOfflineClockQueue() {
  try {
    const raw = window.localStorage.getItem(QR_OFFLINE_QUEUE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function generateClockEventId() {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }
  const rand = Math.random().toString(36).slice(2, 10);
  return `evt_${Date.now().toString(36)}_${rand}`;
}

export function enqueueOfflineClock(entry) {
  try {
    const current = getOfflineClockQueue();
    const id =
      entry?.id ||
      `QRQ-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const payload = entry?.payload || {};
    const eventId = payload.event_id || generateClockEventId();
    const queuedAt = entry?.queued_at || payload.horodatage || new Date().toISOString();
    const next = [
      ...current.slice(-49),
      {
        id,
        queued_at: queuedAt,
        site_nom: entry?.site_nom || 'Site',
        payload: {
          ...payload,
          event_id: eventId,
          offline: true,
          horodatage: payload.horodatage || queuedAt,
        },
      },
    ];
    window.localStorage.setItem(QR_OFFLINE_QUEUE_KEY, JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
}

export function removeOfflineClockById(id) {
  try {
    const next = getOfflineClockQueue().filter((item) => item.id !== id);
    window.localStorage.setItem(QR_OFFLINE_QUEUE_KEY, JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
}

