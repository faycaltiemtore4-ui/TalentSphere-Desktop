import axios from 'axios';
import { API_URL } from '../../config/env';
import { normalizeError } from './errors';

export function isWebCookieAuthMode() {
  // La session applicative utilise un en-tête Authorization: Bearer <JWT>.
  return false;
}

const client = axios.create({
  baseURL: API_URL,
  timeout: 30000,
  // Le cookie httpOnly ts_pointage (pointage web sans identifiants, path limité
  // à /api/pointages/mobile) doit être envoyé ET stocké en cross-origin.
  // Le backend doit autoriser credentials:true sur son CORS pour cela.
  withCredentials: true,
});

let logoutHandler = null;

export const setAuthToken = (token) => {
  if (!isWebCookieAuthMode() && token) {
    client.defaults.headers.common.Authorization = `Bearer ${token}`;
  } else {
    delete client.defaults.headers.common.Authorization;
  }
};

export const registerLogoutHandler = (fn) => { logoutHandler = fn; };

client.interceptors.response.use(
  (res) => res,
  async (error) => {
    const config = error.config;

    // Serveur Render endormi (erreur réseau, 502, 503, 504) : retry progressif sur requêtes sûres
    // Exception : /health, dont le 503 est une réponse normale ("dégradé")
    const isHealth = config?.url?.includes('/health');
    const method = String(config?.method || 'get').toLowerCase();
    const isSafeRetry =
      method === 'get' ||
      method === 'head' ||
      config?.url?.includes('/api/auth/login');
    const isNetworkProblem =
      (!error.response && (error.code === 'ECONNABORTED' || error.request)) ||
      (!isHealth && [502, 503, 504].includes(error.response?.status));
    const retryCount = Number(config?._retryCount || 0);
    if (isNetworkProblem && isSafeRetry && config && retryCount < 2) {
      config._retryCount = retryCount + 1;
      const delayMs = 2000 * Math.pow(2, retryCount);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      return client(config);
    }

    // Token expiré : déconnexion automatique (sauf sur login/logout ou appels QR anonymes)
    if (
      error.response?.status === 401 &&
      !config?.skipAuthLogout &&
      !config?.url?.includes('/api/auth/login') &&
      !config?.url?.includes('/api/auth/logout')
    ) {
      logoutHandler?.();
    }

    return Promise.reject(normalizeError(error));
  }
);

export default client;
