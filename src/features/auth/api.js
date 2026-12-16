import client, { isWebCookieAuthMode } from '../../services/http/client';

export const authApi = {
  // Renvoie { success, token?, user } (cookie httpOnly ts_token en mode Web)
  login: async (email, password) => {
    const cookieOnly = isWebCookieAuthMode();
    const { data } = await client.post(
      '/api/auth/login',
      cookieOnly ? { email, password, cookie_only: true } : { email, password },
      cookieOnly ? { headers: { 'X-Auth-Cookie-Only': '1' } } : undefined
    );
    return data;
  },

  // Profil complet : { user, permissions, modules, sites_autorises, entreprises_confiees }
  me: async () => {
    const { data } = await client.get('/api/auth/me');
    return data;
  },

  logout: () => client.post('/api/auth/logout'),

  changePassword: async (oldPassword, newPassword) => {
    const { data } = await client.put('/api/auth/change-password', {
      old_password: oldPassword,
      new_password: newPassword,
    });
    return data;
  },

  forgotPassword: async (email) => {
    const { data } = await client.post('/api/auth/forgot-password', { email });
    return data;
  },

  resetPassword: async (email, code, newPassword) => {
    const { data } = await client.post('/api/auth/reset-password', {
      email,
      code,
      new_password: newPassword,
    });
    return data;
  },
};
