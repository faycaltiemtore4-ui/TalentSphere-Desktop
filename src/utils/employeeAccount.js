const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';

function secureRandomInt(maxExclusive) {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    const buf = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
    let val = 0;
    do {
      globalThis.crypto.getRandomValues(buf);
      val = buf[0];
    } while (val >= limit);
    return val % maxExclusive;
  }
  return Math.floor(Math.random() * maxExclusive);
}

export function generateTempPassword(length = 10) {
  let out = 'Ts';
  const targetLen = Math.max(8, length);
  for (let i = 2; i < targetLen; i += 1) {
    out += CHARS[secureRandomInt(CHARS.length)];
  }
  return out;
}

export function resolveEmployeeLoginEmail({ email, telephone, matricule, nom, prenom } = {}) {
  const rawEmail = String(email || '').trim().toLowerCase();
  if (rawEmail && rawEmail.includes('@')) {
    return { loginEmail: rawEmail, shortAlias: null, isGenerated: false };
  }

  const phoneClean = String(telephone || '')
    .trim()
    .replace(/[^a-z0-9]/gi, '')
    .toLowerCase();
  if (phoneClean.length >= 4) {
    return {
      loginEmail: `${phoneClean}@employe.local`,
      shortAlias: phoneClean,
      isGenerated: true,
    };
  }

  const matClean = String(matricule || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');
  if (matClean.length >= 2) {
    return {
      loginEmail: `${matClean}@employe.local`,
      shortAlias: matClean,
      isGenerated: true,
    };
  }

  const nameSlug = [prenom, nom]
    .filter(Boolean)
    .join('.')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.|\.$/g, '');
  const base = nameSlug || 'employe';
  const suffix = 100 + secureRandomInt(900);
  const alias = `${base}.${suffix}`;
  return {
    loginEmail: `${alias}@employe.local`,
    shortAlias: alias,
    isGenerated: true,
  };
}

export function resolveLoginCandidates(rawIdentifier) {
  const trimmed = String(rawIdentifier || '').trim();
  if (!trimmed) return [];
  if (trimmed.includes('@')) return [trimmed.toLowerCase()];
  const hasLetters = /[a-z]/i.test(trimmed);
  const slug = hasLetters
    ? trimmed.replace(/[^a-z0-9_-]/gi, '').toLowerCase()
    : trimmed.replace(/[^a-z0-9]/gi, '').toLowerCase();
  if (!slug) return [trimmed];
  return [`${slug}@employe.local`];
}

export function getEmployeeLoginPreview(emp = {}) {
  const rawEmail = String(emp?.email || '').trim().toLowerCase();
  if (rawEmail && rawEmail.includes('@')) {
    return { loginEmail: rawEmail, shortAlias: null, displayLogin: rawEmail };
  }
  const phoneClean = String(emp?.telephone || '')
    .trim()
    .replace(/[^a-z0-9]/gi, '')
    .toLowerCase();
  if (phoneClean.length >= 4) {
    return {
      loginEmail: `${phoneClean}@employe.local`,
      shortAlias: phoneClean,
      displayLogin: phoneClean,
    };
  }
  const matClean = String(emp?.matricule || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');
  if (matClean.length >= 2) {
    return {
      loginEmail: `${matClean}@employe.local`,
      shortAlias: matClean,
      displayLogin: matClean,
    };
  }
  const fallback = emp?.id ? `employe${emp.id}` : 'employe';
  return {
    loginEmail: `${fallback}@employe.local`,
    shortAlias: fallback,
    displayLogin: fallback,
  };
}

const LEGACY_EMP_CREDS_STORAGE_KEY = 'ts_emp_credentials_v1';
const SESSION_EMP_CREDS_STORAGE_KEY = 'talentsphere_session_emp_creds_v1';
const LAST_LOGIN_STORAGE_KEY = 'ts_last_login_identifier_v1';

function readSessionCreds() {
  if (typeof window === 'undefined' || !window.sessionStorage) return {};
  try {
    const raw = window.sessionStorage.getItem(SESSION_EMP_CREDS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeSessionCreds(map) {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    window.sessionStorage.setItem(SESSION_EMP_CREDS_STORAGE_KEY, JSON.stringify(map || {}));
  } catch {
    // ignore quota/storage errors
  }
}

// Mémorisation limitée à l'onglet courant (sessionStorage), purgée automatiquement à la déconnexion
let sessionCredentialsMap = readSessionCreds();

function purgeLegacyLocalCreds() {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(LEGACY_EMP_CREDS_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }
}

export function clearSessionEmployeeCredentials() {
  sessionCredentialsMap = {};
  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      window.sessionStorage.removeItem(SESSION_EMP_CREDS_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }
  purgeLegacyLocalCreds();
}

export function getSavedEmployeeCredentials() {
  purgeLegacyLocalCreds();
  sessionCredentialsMap = readSessionCreds();
  return { ...sessionCredentialsMap };
}

export function saveEmployeeCredential(entry) {
  purgeLegacyLocalCreds();
  if (!entry) return getSavedEmployeeCredentials();
  const key = entry.employeId ? String(entry.employeId) : String(entry.email || '').toLowerCase();
  if (!key) return getSavedEmployeeCredentials();
  const current = readSessionCreds();
  const prev = current[key] || {};
  const next = {
    ...current,
    [key]: {
      employeId: entry.employeId ? String(entry.employeId) : prev.employeId || null,
      entrepriseId: entry.entrepriseId ? String(entry.entrepriseId) : prev.entrepriseId || null,
      siteId: entry.siteId != null && entry.siteId !== '' ? String(entry.siteId) : prev.siteId || null,
      siteNom: entry.siteNom || prev.siteNom || '',
      matricule: entry.matricule || prev.matricule || '',
      fullName: entry.fullName || prev.fullName || '',
      email: entry.email || prev.email || '',
      shortAlias: entry.shortAlias ?? prev.shortAlias ?? null,
      password: entry.password || prev.password || '',
      updatedAt: new Date().toISOString(),
    },
  };
  sessionCredentialsMap = next;
  writeSessionCreds(next);
  return { ...next };
}

export function saveEmployeeCredentialsBatch(entries = []) {
  purgeLegacyLocalCreds();
  if (!Array.isArray(entries)) return getSavedEmployeeCredentials();
  const next = { ...readSessionCreds() };
  for (const entry of entries) {
    if (!entry) continue;
    const key = entry.employeId ? String(entry.employeId) : String(entry.email || '').toLowerCase();
    if (!key) continue;
    const prev = next[key] || {};
    next[key] = {
      employeId: entry.employeId ? String(entry.employeId) : prev.employeId || null,
      entrepriseId: entry.entrepriseId ? String(entry.entrepriseId) : prev.entrepriseId || null,
      siteId: entry.siteId != null && entry.siteId !== '' ? String(entry.siteId) : prev.siteId || null,
      siteNom: entry.siteNom || prev.siteNom || '',
      matricule: entry.matricule || prev.matricule || '',
      fullName: entry.fullName || prev.fullName || '',
      email: entry.email || prev.email || '',
      shortAlias: entry.shortAlias ?? prev.shortAlias ?? null,
      password: entry.password || prev.password || '',
      updatedAt: new Date().toISOString(),
    };
  }
  sessionCredentialsMap = next;
  writeSessionCreds(next);
  return { ...next };
}

export function getLastLoginIdentifier() {
  if (typeof window === 'undefined' || !window.localStorage) return '';
  try {
    return window.localStorage.getItem(LAST_LOGIN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function saveLastLoginIdentifier(identifier) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const val = String(identifier || '').trim();
    if (val) window.localStorage.setItem(LAST_LOGIN_STORAGE_KEY, val);
  } catch {
    // ignore storage errors
  }
}
