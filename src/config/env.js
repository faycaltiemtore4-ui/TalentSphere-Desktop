const RENDER_BACKEND_URL = 'https://pointeuse-backend-tlh8.onrender.com';

const hostname =
  typeof window !== 'undefined' ? String(window.location?.hostname || '') : '';

const isDesktopApp =
  typeof window !== 'undefined' &&
  (Boolean(window.talentsphereDesktop) || window.location?.protocol === 'file:');

const isProxiedWebHost =
  !isDesktopApp &&
  (/^(ais-dev-|ais-pre-).*\.run\.app$/i.test(hostname) ||
    hostname === 'localhost' ||
    hostname === '127.0.0.1');

const configuredApiUrl = String(import.meta.env.VITE_API_URL || '').trim();

export const API_URL =
  isProxiedWebHost && (!configuredApiUrl || configuredApiUrl === RENDER_BACKEND_URL)
    ? ''
    : configuredApiUrl || RENDER_BACKEND_URL;
