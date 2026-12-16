import client from '../../services/http/client';

export const utilisateursApi = {
  list: async () => {
    const { data } = await client.get('/api/admin/utilisateurs');
    return Array.isArray(data) ? data : data?.utilisateurs || [];
  },
  create: async (payload) => {
    const { data } = await client.post('/api/auth/register', payload);
    return data;
  },
  update: async (id, payload) => {
    const { data } = await client.put(`/api/admin/utilisateurs/${id}`, payload);
    return data;
  },
  getSites: async (id) => {
    const { data } = await client.get(`/api/admin/utilisateurs/${id}/sites`);
    return Array.isArray(data) ? data : data?.site_ids || data?.sites || [];
  },
  setSites: async (id, siteIds) => {
    const { data } = await client.put(`/api/admin/utilisateurs/${id}/sites`, {
      site_ids: siteIds,
    });
    return data;
  },
  getEntreprises: async (id) => {
    const { data } = await client.get(`/api/admin/utilisateurs/${id}/entreprises`);
    return Array.isArray(data) ? data : data?.entreprise_ids || data?.entreprises || [];
  },
  setEntreprises: async (id, entrepriseIds) => {
    const { data } = await client.put(`/api/admin/utilisateurs/${id}/entreprises`, {
      entreprise_ids: entrepriseIds,
    });
    return data;
  },
  getPermissions: async (id) => {
    const { data } = await client.get(`/api/admin/utilisateurs/${id}/permissions`);
    return data;
  },
  setPermission: async (id, permission, actif) => {
    const { data } = await client.put(`/api/admin/utilisateurs/${id}/permissions`, {
      permission,
      actif,
    });
    return data;
  },
  setPermissionsBatch: async (id, permissions) => {
    const { data } = await client.put(`/api/admin/utilisateurs/${id}/permissions`, {
      permissions,
    });
    return data;
  },
  resetPermission: async (id, permission) => {
    const { data } = await client.delete(
      `/api/admin/utilisateurs/${id}/permissions/${encodeURIComponent(permission)}`
    );
    return data;
  },
};
