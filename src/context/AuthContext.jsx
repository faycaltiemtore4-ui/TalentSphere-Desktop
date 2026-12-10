import { createContext, useCallback, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { authApi } from '../features/auth/api';
import { secureStore } from '../services/storage/secureStore';
import { setAuthToken, registerLogoutHandler } from '../services/http/client';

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
  const qc = useQueryClient();
  const [state, setState] = useState(EMPTY);

  const logout = useCallback(async ({ remote = false } = {}) => {
    if (remote) {
      try {
        await authApi.logout();
      } catch {
        /* on déconnecte quand même */
      }
    }
    setAuthToken(null);
    await secureStore.clear();
    qc.clear();
    setState({ ...EMPTY, isLoading: false });
  }, [qc]);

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
          if (err.status === 401) return;
          if (err.status === 403) {
            await logout();
            return;
          }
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
      } catch {
        await logout();
      }
    })();
  }, [logout]);

  const login = useCallback(
    async (email, password) => {
      const { token } = await authApi.login(email, password);
      qc.clear();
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
        await logout();
        throw err;
      }
    },
    [logout, qc]
  );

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
