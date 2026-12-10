import axios from 'axios';
import { API_URL } from '../../config/env';
import { normalizeError } from './errors';

const client = axios.create({ baseURL: API_URL, timeout: 30000 });

let logoutHandler = null;

export const setAuthToken = (token) => {
  if (token) client.defaults.headers.common.Authorization = `Bearer ${token}`;
  else delete client.defaults.headers.common.Authorization;
};

export const registerLogoutHandler = (fn) => { logoutHandler = fn; };

client.interceptors.response.use(
  (res) => res,
  async (error) => {
    const config = error.config;

    // Serveur Render endormi (erreur réseau, 502, 503, 504) : on réessaie une fois
    // Exception : /health, dont le 503 est une réponse normale ("dégradé")
    const isHealth = config?.url?.includes('/health');
    const isNetworkProblem =
      (!error.response && (error.code === 'ECONNABORTED' || error.request)) ||
      (!isHealth && [502, 503, 504].includes(error.response?.status));
    if (isNetworkProblem && config && !config._retried) {
      config._retried = true;
      return client(config);
    }

    // Token expiré : déconnexion automatique (sauf sur l'écran de login)
    const isPushUnregister = config?.url?.includes('/api/notifications/register') && config?.method === 'delete';
    if (error.response?.status === 401 && !config?.url?.includes('/api/auth/login') && !isPushUnregister) {
      logoutHandler?.();
    }

    return Promise.reject(normalizeError(error));
  }
);

export default client;
