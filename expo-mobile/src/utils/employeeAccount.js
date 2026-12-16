import AsyncStorage from '@react-native-async-storage/async-storage';

const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';

export function generateTempPassword(length = 10) {
  let out = 'Ts';
  const targetLen = Math.max(8, length);
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    const maxValid = Math.floor(0x100000000 / CHARS.length) * CHARS.length;
    const buf = new Uint32Array(1);
    while (out.length < targetLen) {
      globalThis.crypto.getRandomValues(buf);
      if (buf[0] < maxValid) {
        out += CHARS[buf[0] % CHARS.length];
      }
    }
    return out;
  }
  let seed = Date.now() ^ Math.floor(Math.random() * 0xffffffff);
  for (let i = 2; i < targetLen; i += 1) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const idx = (seed ^ Math.floor(Math.random() * 0xffffffff)) % CHARS.length;
    out += CHARS[Math.abs(idx)];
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
  const suffix = Math.floor(100 + Math.random() * 900);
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

const EMP_CREDS_STORAGE_KEY = 'ts_emp_credentials_v1';
const LAST_LOGIN_STORAGE_KEY = 'ts_last_login_identifier_v1';
let sessionEmployeeCredentials = {};

export async function clearSessionEmployeeCredentials() {
  sessionEmployeeCredentials = {};
  try {
    await AsyncStorage.removeItem(EMP_CREDS_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export async function getSavedEmployeeCredentials() {
  AsyncStorage.removeItem(EMP_CREDS_STORAGE_KEY).catch(() => {});
  return { ...sessionEmployeeCredentials };
}

export async function saveEmployeeCredential(entry) {
  if (!entry) return { ...sessionEmployeeCredentials };
  const map = { ...sessionEmployeeCredentials };
  const key = entry.employeId ? String(entry.employeId) : String(entry.email || '').toLowerCase();
  if (!key) return map;
  map[key] = {
    employeId: entry.employeId ? String(entry.employeId) : map[key]?.employeId || null,
    entrepriseId: entry.entrepriseId ? String(entry.entrepriseId) : map[key]?.entrepriseId || null,
    fullName: entry.fullName || map[key]?.fullName || '',
    email: entry.email || map[key]?.email || '',
    shortAlias: entry.shortAlias ?? map[key]?.shortAlias ?? null,
    password: entry.password || map[key]?.password || '',
    updatedAt: new Date().toISOString(),
  };
  sessionEmployeeCredentials = map;
  AsyncStorage.removeItem(EMP_CREDS_STORAGE_KEY).catch(() => {});
  return { ...map };
}

export async function saveEmployeeCredentialsBatch(entries = []) {
  if (!Array.isArray(entries) || entries.length === 0) return { ...sessionEmployeeCredentials };
  const map = { ...sessionEmployeeCredentials };
  for (const entry of entries) {
    if (!entry) continue;
    const key = entry.employeId ? String(entry.employeId) : String(entry.email || '').toLowerCase();
    if (!key) continue;
    map[key] = {
      employeId: entry.employeId ? String(entry.employeId) : map[key]?.employeId || null,
      entrepriseId: entry.entrepriseId ? String(entry.entrepriseId) : map[key]?.entrepriseId || null,
      fullName: entry.fullName || map[key]?.fullName || '',
      email: entry.email || map[key]?.email || '',
      shortAlias: entry.shortAlias ?? map[key]?.shortAlias ?? null,
      password: entry.password || map[key]?.password || '',
      updatedAt: new Date().toISOString(),
    };
  }
  sessionEmployeeCredentials = map;
  AsyncStorage.removeItem(EMP_CREDS_STORAGE_KEY).catch(() => {});
  return { ...map };
}

export async function getLastLoginIdentifier() {
  try {
    return (await AsyncStorage.getItem(LAST_LOGIN_STORAGE_KEY)) || '';
  } catch {
    return '';
  }
}

export async function saveLastLoginIdentifier(identifier) {
  try {
    const val = String(identifier || '').trim();
    if (val) await AsyncStorage.setItem(LAST_LOGIN_STORAGE_KEY, val);
  } catch {
    // ignore storage errors
  }
}

