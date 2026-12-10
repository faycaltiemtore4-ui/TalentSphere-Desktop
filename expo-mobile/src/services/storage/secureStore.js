import * as SecureStore from "expo-secure-store";

const TOKEN_KEY = "talentsphere_token";
const USER_KEY = "talentsphere_user";

export const secureStore = {
  getToken: () => SecureStore.getItemAsync(TOKEN_KEY),
  setToken: (token) => SecureStore.setItemAsync(TOKEN_KEY, token),

  getUser: async () => {
    const raw = await SecureStore.getItemAsync(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  },
  setUser: (user) => SecureStore.setItemAsync(USER_KEY, JSON.stringify(user)),

  clear: async () => {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
    await SecureStore.deleteItemAsync(USER_KEY);
  },
};
