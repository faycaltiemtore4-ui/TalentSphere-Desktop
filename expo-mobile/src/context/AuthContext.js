import React, { createContext, useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { authApi } from '../features/auth/api';
import { secureStore } from '../services/storage/secureStore';
import client, { setAuthToken, registerLogoutHandler } from '../services/http/client';

export const AuthContext = createContext(null);

const EMPTY_SCOPE = { portee: 'entreprise', sites: [], entreprises: [] };

const EMPTY = {
  isLoading: true,
  token: null,
  user: null,
  permissions: {},
  modules: [],
  scope: EMPTY_SCOPE,
};

// Transforme la réponse de GET /api/auth/me en état de l'application
const toProfile = (me) => ({
  user: me.user,
  permissions: me.permissions || {},
  modules: me.modules || [],
  scope: {
    portee: me.user?.portee || 'entreprise',
    sites: me.sites_autorises || [],
    entreprises: me.entreprises_confiees || [],
  },
});

export function AuthProvider({ children }) {
  const [state, setState] = useState(EMPTY);

  // Déconnexion locale (utilisée aussi par l'intercepteur sur erreur 401)
  const logout = useCallback(async ({ remote = false } = {}) => {
    const userId = state.user?.id;
    if (userId) {
      const pushKey = `@TalentSphere:push_token_${userId}`;
      try {
        const pushToken = await AsyncStorage.getItem(pushKey);
        if (pushToken) await client.delete('/api/notifications/register', { data: { token: pushToken } });
      } catch { /* appareil hors ligne */ }
      await AsyncStorage.removeItem(pushKey).catch(() => {});
    }
    if (remote) {
      try { await authApi.logout(); } catch (e) { /* on déconnecte quand même */ }
    }
    setAuthToken(null);
    await secureStore.clear();
    setState({ ...EMPTY, isLoading: false });
  }, [state.user?.id]);

  // Au démarrage : token enregistré ? Alors on recharge le profil COMPLET depuis le serveur
  useEffect(() => {
    registerLogoutHandler(() => logout());

    (async () => {
      try {
        const [token, cachedUser, cachedProfile] = await Promise.all([
          secureStore.getToken(),
          secureStore.getUser(),
          secureStore.getProfile?.(),
        ]);
        if (!token) {
          setState({ ...EMPTY, isLoading: false });
          return;
        }
        setAuthToken(token);
        try {
          const profile = toProfile(await authApi.me());
          await Promise.all([
            secureStore.setUser(profile.user),
            secureStore.setProfile?.(profile),
          ]);
          setState({ isLoading: false, token, ...profile });
        } catch (err) {
          if (err.status === 401) return; // l'intercepteur a déjà déconnecté
          if (err.status === 403) { await logout(); return; } // compte désactivé
          // Problème réseau : on garde la session avec le profil en cache
          if (cachedProfile?.user || cachedUser) {
            setState({
              isLoading: false,
              token,
              user: cachedProfile?.user || cachedUser,
              permissions: cachedProfile?.permissions || {},
              modules: cachedProfile?.modules || [],
              scope: cachedProfile?.scope || EMPTY_SCOPE,
            });
          } else {
            await logout();
          }
        }
      } catch (e) {
        await logout();
      }
    })();
  }, [logout]);

  const login = useCallback(async (email, password) => {
    const { token } = await authApi.login(email, password);
    setAuthToken(token);
    await secureStore.setToken(token);
    try {
      const profile = toProfile(await authApi.me());
      await Promise.all([
        secureStore.setUser(profile.user),
        secureStore.setProfile?.(profile),
      ]);
      setState({ isLoading: false, token, ...profile });
    } catch (err) {
      await logout(); // pas de profil exploitable : on n'ouvre pas la session
      throw err;
    }
  }, [logout]);

  // À appeler après un changement de droits, de modules ou de portée
  const refreshProfile = useCallback(async () => {
    const profile = toProfile(await authApi.me());
    await Promise.all([
      secureStore.setUser(profile.user),
      secureStore.setProfile?.(profile),
    ]);
    setState((s) => ({ ...s, ...profile }));
  }, []);

  return (
    <AuthContext.Provider value={{ ...state, login, logout, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
}
