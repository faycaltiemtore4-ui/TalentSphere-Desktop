const TOKEN_KEY = "talentsphere_token";
const USER_KEY = "talentsphere_user";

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

  clear: async () => {
    window.localStorage.removeItem(TOKEN_KEY);
    window.localStorage.removeItem(USER_KEY);
  },
};
