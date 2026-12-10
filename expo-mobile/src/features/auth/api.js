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
};
