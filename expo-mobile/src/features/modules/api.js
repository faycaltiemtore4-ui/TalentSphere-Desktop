import client from '../../services/http/client';

export const modulesApi = {
  // Renvoie le catalogue : [{ code, nom, description, active }]
  forEntreprise: async (entrepriseId) => {
    const { data } = await client.get(`/api/admin/entreprises/${entrepriseId}/modules`);
    return data.catalogue || [];
  },
  activate: (entrepriseId, code) =>
    client.put(`/api/admin/entreprises/${entrepriseId}/modules/${code}`),
  deactivate: (entrepriseId, code) =>
    client.delete(`/api/admin/entreprises/${entrepriseId}/modules/${code}`),
};
