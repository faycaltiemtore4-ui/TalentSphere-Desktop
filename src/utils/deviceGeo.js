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

export async function getBrowserPosition() {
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
    throw new Error(res?.error || 'Impossible de récupérer la position GPS');
  }

  try {
    return await new Promise((resolve, reject) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        reject(new Error('Géolocalisation non disponible sur ce navigateur'));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const accuracy = Math.round(pos.coords.accuracy || 0);
          if (accuracy > 250) {
            reject(
              new Error(
                `Signal GPS trop imprécis (${accuracy} m). Activez la localisation haute précision sur votre téléphone et réessayez.`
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
          const msg =
            err?.code === 1
              ? "Localisation refusée : autorisez l'accès à votre position pour vérifier que vous êtes sur site."
              : err?.code === 2
                ? 'Position GPS indisponible pour le moment. Activez la localisation et réessayez.'
                : err?.code === 3
                  ? 'Délai dépassé lors de la lecture GPS. Réessayez sur place.'
                  : err?.message || 'Impossible de récupérer la position GPS';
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

export function enqueueOfflineClock(entry) {
  try {
    const current = getOfflineClockQueue();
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

