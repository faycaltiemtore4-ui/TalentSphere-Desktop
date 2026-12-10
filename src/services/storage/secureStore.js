const TOKEN_KEY = "talentsphere_token";
const USER_KEY = "talentsphere_user";
const PROFILE_KEY = "talentsphere_profile";

export const secureStore = {
  getToken: async () => window.localStorage.getItem(TOKEN_KEY),
  setToken: async (token) => {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
  },

  getUser: async () => {
    const raw = window.localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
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
    window.localStorage.removeItem(TOKEN_KEY);
    window.localStorage.removeItem(USER_KEY);
    window.localStorage.removeItem(PROFILE_KEY);
  },
};
