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
const LAST_LOGIN_STORAGE_KEY = 'ts_last_login_identifier_v1';

// Mémorisation uniquement en mémoire vive pour la session courante (jamais persisté en clair sur disque)
let sessionCredentialsMap = {};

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
  purgeLegacyLocalCreds();
}

export function getSavedEmployeeCredentials() {
  purgeLegacyLocalCreds();
  return { ...sessionCredentialsMap };
}

export function saveEmployeeCredential(entry) {
  purgeLegacyLocalCreds();
  if (!entry) return getSavedEmployeeCredentials();
  const key = entry.employeId ? String(entry.employeId) : String(entry.email || '').toLowerCase();
  if (!key) return getSavedEmployeeCredentials();
  sessionCredentialsMap = {
    ...sessionCredentialsMap,
    [key]: {
      employeId: entry.employeId ? String(entry.employeId) : sessionCredentialsMap[key]?.employeId || null,
      entrepriseId: entry.entrepriseId ? String(entry.entrepriseId) : sessionCredentialsMap[key]?.entrepriseId || null,
      fullName: entry.fullName || sessionCredentialsMap[key]?.fullName || '',
      email: entry.email || sessionCredentialsMap[key]?.email || '',
      shortAlias: entry.shortAlias ?? sessionCredentialsMap[key]?.shortAlias ?? null,
      password: entry.password || sessionCredentialsMap[key]?.password || '',
      updatedAt: new Date().toISOString(),
    },
  };
  return getSavedEmployeeCredentials();
}

export function saveEmployeeCredentialsBatch(entries = []) {
  purgeLegacyLocalCreds();
  if (!Array.isArray(entries)) return getSavedEmployeeCredentials();
  const next = { ...sessionCredentialsMap };
  for (const entry of entries) {
    if (!entry) continue;
    const key = entry.employeId ? String(entry.employeId) : String(entry.email || '').toLowerCase();
    if (!key) continue;
    next[key] = {
      employeId: entry.employeId ? String(entry.employeId) : next[key]?.employeId || null,
      entrepriseId: entry.entrepriseId ? String(entry.entrepriseId) : next[key]?.entrepriseId || null,
      fullName: entry.fullName || next[key]?.fullName || '',
      email: entry.email || next[key]?.email || '',
      shortAlias: entry.shortAlias ?? next[key]?.shortAlias ?? null,
      password: entry.password || next[key]?.password || '',
      updatedAt: new Date().toISOString(),
    };
  }
  sessionCredentialsMap = next;
  return getSavedEmployeeCredentials();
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
