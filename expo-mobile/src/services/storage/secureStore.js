import * as SecureStore from "expo-secure-store";
import AsyncStorage from "@react-native-async-storage/async-storage";

const TOKEN_KEY = "talentsphere_token";
const USER_KEY = "talentsphere_user";
const PROFILE_KEY = "talentsphere_profile";

const SECURE_STORE_KEYS = [
  TOKEN_KEY,
  USER_KEY,
  PROFILE_KEY,
  "talentsphere_emp_payroll",
  "talentsphere_emp_tasks",
  "talentsphere_payroll_settings",
  "talentsphere_horaire_scope",
  "talentsphere_ent_rh_settings",
  "talentsphere_presence_justifications",
];

const ASYNC_STORAGE_KEYS = [
  "ts_emp_credentials_v1",
  "talentsphere_emp_consent_v1",
  "talentsphere_install_pv_v1",
  "talentsphere_delete_account_req",
  "talentsphere_enrolled_emp",
  "talentsphere_qr_offline_queue",
];

export const secureStore = {
  getToken: () => SecureStore.getItemAsync(TOKEN_KEY),
  setToken: (token) => SecureStore.setItemAsync(TOKEN_KEY, token),

  getUser: async () => {
    try {
      const raw = await SecureStore.getItemAsync(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },
  setUser: (user) => SecureStore.setItemAsync(USER_KEY, JSON.stringify(user)),

  getProfile: async () => {
    try {
      const raw = await SecureStore.getItemAsync(PROFILE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },
  setProfile: async (profile) => {
    try {
      if (profile) await SecureStore.setItemAsync(PROFILE_KEY, JSON.stringify(profile));
      else await SecureStore.deleteItemAsync(PROFILE_KEY);
    } catch {
      // ignore storage errors
    }
  },

  clear: async () => {
    await Promise.all([
      ...SECURE_STORE_KEYS.map((key) => SecureStore.deleteItemAsync(key).catch(() => {})),
      ...ASYNC_STORAGE_KEYS.map((key) => AsyncStorage.removeItem(key).catch(() => {})),
    ]);
  },
};
