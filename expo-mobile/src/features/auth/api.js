import client from '../../services/http/client';

export const authApi = {
  // Renvoie { success, token, user }
  login: async (email, password) => {
    const { data } = await client.post('/api/auth/login', { email, password });
    return data;
  },

  // Profil complet : { user, permissions, modules, sites_autorises, entreprises_confiees }
  me: async () => {
    const { data } = await client.get('/api/auth/me');
    return data;
  },

  logout: () => client.post('/api/auth/logout'),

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
