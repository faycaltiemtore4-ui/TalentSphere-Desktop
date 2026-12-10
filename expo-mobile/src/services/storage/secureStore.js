import * as SecureStore from "expo-secure-store";

const TOKEN_KEY = "talentsphere_token";
const USER_KEY = "talentsphere_user";
const PROFILE_KEY = "talentsphere_profile";

export const secureStore = {
  getToken: () => SecureStore.getItemAsync(TOKEN_KEY),
  setToken: (token) => SecureStore.setItemAsync(TOKEN_KEY, token),

  getUser: async () => {
    const raw = await SecureStore.getItemAsync(USER_KEY);
    return raw ? JSON.parse(raw) : null;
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
    await SecureStore.deleteItemAsync(TOKEN_KEY);
    await SecureStore.deleteItemAsync(USER_KEY);
    await SecureStore.deleteItemAsync(PROFILE_KEY).catch(() => {});
  },
};
