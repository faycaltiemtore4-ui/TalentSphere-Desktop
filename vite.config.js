import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const backendProxyConfig = {
  target: 'https://pointeuse-backend-tlh8.onrender.com',
  changeOrigin: true,
  secure: true,
  cookieDomainRewrite: '',
  configure: (proxy) => {
    proxy.on('proxyReq', (proxyReq) => {
      proxyReq.removeHeader('origin');
    });
    proxy.on('proxyRes', (proxyRes) => {
      const setCookie = proxyRes.headers['set-cookie'];
      if (Array.isArray(setCookie)) {
        proxyRes.headers['set-cookie'] = setCookie.map((cookie) => {
          let updated = cookie.replace(/;\s*SameSite=(Lax|Strict)/gi, '; SameSite=None');
          if (!/;\s*SameSite=/i.test(updated)) updated += '; SameSite=None';
          if (!/;\s*Secure\b/i.test(updated)) updated += '; Secure';
          return updated;
        });
      }
    });
  },
};

export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: null,
      includeAssets: ['assets/favicon.png', 'assets/icon.png', 'apple-touch-icon.png'],
      manifest: {
        id: '/',
        name: 'TalentSphere',
        short_name: 'TalentSphere',
        description:
          'Gestion multi-entreprises, sites, modules de pointage et présences TalentSphere.',
        theme_color: '#1869DC',
        background_color: '#F4F6FA',
        display: 'standalone',
        orientation: 'any',
        start_url: '/',
        scope: '/',
        lang: 'fr',
        icons: [
          {
            src: '/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/api\b/, /^\/health\b/],
        cleanupOutdatedCaches: true,
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
      },
      devOptions: {
        enabled: true,
        type: 'module',
      },
    }),
  ],
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
    proxy: {
      '/api': backendProxyConfig,
      '/health': backendProxyConfig,
    },
  },
  preview: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
    proxy: {
      '/api': backendProxyConfig,
      '/health': backendProxyConfig,
    },
  },
});
