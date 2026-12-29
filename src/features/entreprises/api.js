import client from '../../services/http/client';

export const entreprisesApi = {
  // GET /api/entreprises renvoie un tableau direct
  list: async () => {
    const { data } = await client.get('/api/entreprises');
    return Array.isArray(data) ? data : [];
  },
  get: async (id) => {
    const { data } = await client.get(`/api/entreprises/${id}`);
    return data;
  },
  create: async (payload) => {
    const { data } = await client.post('/api/entreprises', payload);
    return data;
  },
  update: async (id, payload) => {
    const { data } = await client.put(`/api/entreprises/${id}`, payload);
    return data;
  },
  archive: async (id) => {
    const { data } = await client.delete(`/api/entreprises/${id}`);
    return data;
  },
  getPaieSettings: async (id) => {
    if (!id) return null;
    const { data } = await client.get(`/api/entreprises/${id}/paie-settings`);
    return data;
  },
  updatePaieSettings: async (id, payload) => {
    const { data } = await client.put(`/api/entreprises/${id}/paie-settings`, payload);
    return data;
  },
  getRetardSettings: async (id) => {
    if (!id) return null;
    const { data } = await client.get(`/api/entreprises/${id}/retard-settings`);
    return data;
  },
  updateRetardSettings: async (id, payload) => {
    const { data } = await client.put(`/api/entreprises/${id}/retard-settings`, payload);
    return data;
  },
};
