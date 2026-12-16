import client from '../../services/http/client';

export const modulesApi = {
  // Renvoie le catalogue : [{ code, nom, description, active }]
  forEntreprise: async (entrepriseId) => {
    const { data } = await client.get(`/api/admin/entreprises/${entrepriseId}/modules`);
    if (Array.isArray(data)) return data;
    if (Array.isArray(data?.catalogue) && data.catalogue.length > 0) return data.catalogue;
    if (Array.isArray(data?.modules_actifs)) {
      return data.modules_actifs.map((code) => ({ code, active: true }));
    }
    return Array.isArray(data?.catalogue) ? data.catalogue : [];
  },
  activate: (entrepriseId, code) =>
    client.put(`/api/admin/entreprises/${entrepriseId}/modules/${code}`),
  deactivate: (entrepriseId, code) =>
    client.delete(`/api/admin/entreprises/${entrepriseId}/modules/${code}`),
};
