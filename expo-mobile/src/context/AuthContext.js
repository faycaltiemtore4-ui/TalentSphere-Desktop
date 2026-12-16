import React, { createContext, useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { authApi } from '../features/auth/api';
import { secureStore } from '../services/storage/secureStore';
import client, { setAuthToken, registerLogoutHandler } from '../services/http/client';
import { clearSessionEmployeeCredentials } from '../utils/employeeAccount';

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

function normalizeRole(raw) {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (s === 'employee' || s === 'employe') return 'employe';
  if (s === 'super_admin' || s === 'superadmin') return 'superadmin';
  if (s === 'administrateur' || s === 'admin') return 'admin';
  return s || raw;
}

function normalizeModuleCode(item) {
  if (!item) return null;
  if (typeof item === 'object') {
    if (item.active === false || item.actif === false || item.enabled === false) return null;
    item = item.code || item.module || item.nom || item.name;
  }
  const s = String(item || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!s) return null;
  if (s === 'qr' || s === 'qr_code' || s === 'qr-code' || s === 'qrcode_site' || s.includes('qrcode')) {
    return 'qrcode';
  }
  if (s === 'bio' || s.includes('biometrie')) return 'biometrie';
  if (s.includes('rfid') || s.includes('badge')) return 'rfid';
  return s;
}

function collectCodes(rawList, outSet) {
  if (!Array.isArray(rawList)) return;
  for (const item of rawList) {
    const code = normalizeModuleCode(item);
    if (code) outSet.add(code);
  }
}

function extractModules(me) {
  const set = new Set();
  collectCodes(me?.modules, set);
  collectCodes(me?.modules_actifs, set);
  collectCodes(me?.entreprise?.modules_actifs, set);
  collectCodes(me?.entreprise?.modules, set);
  collectCodes(me?.user?.modules_actifs, set);
  collectCodes(me?.user?.modules, set);
  return Array.from(set);
}

// Transforme la réponse de GET /api/auth/me en état de l'application
const toProfile = (me) => {
  const rawUser = me?.user || {};
  return {
    user: {
      ...rawUser,
      role: normalizeRole(rawUser.role),
    },
    permissions: me?.permissions || {},
    modules: extractModules(me),
    scope: {
      portee: rawUser.portee || 'entreprise',
      sites: me?.sites_autorises || [],
      entreprises: me?.entreprises_confiees || [],
    },
  };
};

async function enrichModulesIfMissing(profile) {
  const role = profile?.user?.role;
  const entId = profile?.user?.entreprise_id;
  if (
    !profile?.user ||
    ['superadmin', 'technicien'].includes(role) ||
    (profile.modules || []).length > 0 ||
    !entId
  ) {
    return profile;
  }

  const found = new Set();
  const checks = await Promise.allSettled([
    client.get('/api/entreprises').then((r) => r.data),
    client.get(`/api/entreprises/${entId}`).then((r) => r.data),
    client.get('/api/pointeuses', { params: { entreprise_id: entId } }).then((r) => r.data),
  ]);

  const entList = checks[0].status === 'fulfilled' && Array.isArray(checks[0].value) ? checks[0].value : [];
  const matchedEnt = entList.find((e) => String(e.id) === String(entId));
  collectCodes(matchedEnt?.modules_actifs || matchedEnt?.modules, found);

  const singleEnt = checks[1].status === 'fulfilled' ? checks[1].value : null;
  collectCodes(singleEnt?.modules_actifs || singleEnt?.modules, found);

  const devices = checks[2].status === 'fulfilled' && Array.isArray(checks[2].value) ? checks[2].value : [];
  for (const dev of devices) {
    const code = normalizeModuleCode(dev?.device_type || dev?.type_appareil || dev?.module);
    if (code) found.add(code);
  }

  if (found.size === 0) return profile;
  return { ...profile, modules: Array.from(found) };
}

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
    await clearSessionEmployeeCredentials();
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
          const profile = await enrichModulesIfMissing(toProfile(await authApi.me()));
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
    await clearSessionEmployeeCredentials();
    const { token } = await authApi.login(email, password);
    setAuthToken(token);
    await secureStore.setToken(token);
    try {
      const profile = await enrichModulesIfMissing(toProfile(await authApi.me()));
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
    const profile = await enrichModulesIfMissing(toProfile(await authApi.me()));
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
