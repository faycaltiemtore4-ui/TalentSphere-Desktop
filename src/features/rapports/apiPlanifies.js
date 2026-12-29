import client from '../../services/http/client';

export const rapportsPlanifiesApi = {
  list: async (entrepriseId) => {
    const { data } = await client.get('/api/rapports-planifies', {
      params: entrepriseId ? { entreprise_id: entrepriseId } : {},
    });
    return Array.isArray(data) ? data : [];
  },
  create: async (entrepriseId, payload) => {
    const { data } = await client.post('/api/rapports-planifies', {
      entreprise_id: entrepriseId,
      ...payload,
    });
    return data;
  },
  update: async (id, payload) => {
    const { data } = await client.put(`/api/rapports-planifies/${id}`, payload);
    return data;
  },
  remove: async (id) => {
    const { data } = await client.delete(`/api/rapports-planifies/${id}`);
    return data;
  },
  apercu: async (id) => {
    const { data } = await client.post(`/api/rapports-planifies/${id}/apercu`);
    return data;
  },
};