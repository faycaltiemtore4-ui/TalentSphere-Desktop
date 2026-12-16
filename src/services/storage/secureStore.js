import { isWebCookieAuthMode } from '../http/client';

const TOKEN_KEY = 'talentsphere_token';
const USER_KEY = 'talentsphere_user';
const PROFILE_KEY = 'talentsphere_profile';

const EMP_CONSENT_KEY = 'talentsphere_emp_consent_v1';
const INSTALL_PV_KEY = 'talentsphere_install_pv_v1';

// Clés strictement liées à la session utilisateur à purger intégralement au logout
const USER_SCOPED_STORAGE_KEYS = [
  TOKEN_KEY,
  USER_KEY,
  PROFILE_KEY,
  'talentsphere_emp_payroll',
  'talentsphere_emp_tasks',
  'talentsphere_presence_justifications',
  'ts_emp_credentials_v1',
  'talentsphere_delete_account_req',
  'talentsphere_enrolled_emp',
];
// Remarque : 'talentsphere_qr_offline_queue', 'talentsphere_ent_rh_settings',
// 'talentsphere_payroll_settings' et 'talentsphere_horaire_scope' ne sont pas
// purgés au logout afin de préserver les pointages hors ligne et la config entreprise.

function pruneSyncedRecordsOnly() {
  try {
    const rawConsents = window.localStorage.getItem(EMP_CONSENT_KEY);
    if (rawConsents) {
      const parsed = JSON.parse(rawConsents);
      if (parsed && typeof parsed === 'object') {
        const unsynced = Object.fromEntries(
          Object.entries(parsed).filter(([, rec]) => rec && rec.synced === false)
        );
        if (Object.keys(unsynced).length > 0) {
          window.localStorage.setItem(EMP_CONSENT_KEY, JSON.stringify(unsynced));
        } else {
          window.localStorage.removeItem(EMP_CONSENT_KEY);
        }
      }
    }
  } catch {
    // ignore storage errors
  }

  try {
    const rawPvs = window.localStorage.getItem(INSTALL_PV_KEY);
    if (rawPvs) {
      const parsed = JSON.parse(rawPvs);
      if (Array.isArray(parsed)) {
        const unsynced = parsed.filter((pv) => pv && pv.synced === false);
        if (unsynced.length > 0) {
          window.localStorage.setItem(INSTALL_PV_KEY, JSON.stringify(unsynced));
        } else {
          window.localStorage.removeItem(INSTALL_PV_KEY);
        }
      }
    }
  } catch {
    // ignore storage errors
  }
}

export const secureStore = {
  getToken: async () => {
    if (isWebCookieAuthMode()) {
      try {
        window.localStorage.removeItem(TOKEN_KEY);
      } catch {
        // ignore storage errors
      }
      return null;
    }
    return window.localStorage.getItem(TOKEN_KEY);
  },
  setToken: async (token) => {
    if (isWebCookieAuthMode()) {
      try {
        window.localStorage.removeItem(TOKEN_KEY);
      } catch {
        // ignore storage errors
      }
      return;
    }
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
  },

  getUser: async () => {
    try {
      const raw = window.localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },
  setUser: async (user) => {
    if (user) window.localStorage.setItem(USER_KEY, JSON.stringify(user));
    else window.localStorage.removeItem(USER_KEY);
  },

  getProfile: async () => {
    try {
      const raw = window.localStorage.getItem(PROFILE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },
  setProfile: async (profile) => {
    try {
      if (profile) window.localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
      else window.localStorage.removeItem(PROFILE_KEY);
    } catch {
      // ignore storage errors
    }
  },

  clear: async () => {
    for (const key of USER_SCOPED_STORAGE_KEYS) {
      try {
        window.localStorage.removeItem(key);
      } catch {
        // ignore storage errors
      }
    }
    pruneSyncedRecordsOnly();
  },
};
