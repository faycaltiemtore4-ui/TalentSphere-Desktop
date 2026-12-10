import AsyncStorage from '@react-native-async-storage/async-storage';

const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';

export function generateTempPassword(length = 10) {
  let out = 'Ts';
  const targetLen = Math.max(8, length);
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    const arr = new Uint32Array(targetLen - 2);
    globalThis.crypto.getRandomValues(arr);
    for (let i = 0; i < arr.length; i += 1) {
      out += CHARS[arr[i] % CHARS.length];
    }
    return out;
  }
  for (let i = 2; i < targetLen; i += 1) {
    out += CHARS[Math.floor(Math.random() * CHARS.length)];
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
  if (trimmed.includes('@')) return [trimmed];
  const phoneOrMat = trimmed.replace(/[^a-z0-9_-]/gi, '').toLowerCase();
  const phoneOnly = trimmed.replace(/[^a-z0-9]/gi, '').toLowerCase();
  const candidates = [trimmed];
  if (phoneOnly && `${phoneOnly}@employe.local` !== trimmed) {
    candidates.push(`${phoneOnly}@employe.local`);
  }
  if (phoneOrMat && phoneOrMat !== phoneOnly) {
    candidates.push(`${phoneOrMat}@employe.local`);
  }
  return Array.from(new Set(candidates));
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

export async function getSavedEmployeeCredentials() {
  try {
    const raw = await AsyncStorage.getItem(EMP_CREDS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export async function saveEmployeeCredential(entry) {
  if (!entry) return {};
  const map = await getSavedEmployeeCredentials();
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
  try {
    await AsyncStorage.setItem(EMP_CREDS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
  return map;
}

export async function saveEmployeeCredentialsBatch(entries = []) {
  if (!Array.isArray(entries) || entries.length === 0) return {};
  const map = await getSavedEmployeeCredentials();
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
  try {
    await AsyncStorage.setItem(EMP_CREDS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
  return map;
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

