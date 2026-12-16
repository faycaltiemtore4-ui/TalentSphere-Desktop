import { isWebCookieAuthMode } from '../http/client';

const TOKEN_KEY = 'talentsphere_token';
const USER_KEY = 'talentsphere_user';
const PROFILE_KEY = 'talentsphere_profile';

const USER_SCOPED_STORAGE_KEYS = [
  TOKEN_KEY,
  USER_KEY,
  PROFILE_KEY,
  'talentsphere_emp_consent_v1',
  'talentsphere_install_pv_v1',
  'talentsphere_emp_payroll',
  'talentsphere_emp_tasks',
  'talentsphere_payroll_settings',
  'talentsphere_horaire_scope',
  'talentsphere_ent_rh_settings',
  'talentsphere_presence_justifications',
  'ts_emp_credentials_v1',
  'talentsphere_delete_account_req',
  'talentsphere_enrolled_emp',
  'talentsphere_qr_offline_queue',
];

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
  },
};
