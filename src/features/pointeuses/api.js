import client from '../../services/http/client';

export const pointeusesApi = {
  list: async (params = {}) => {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined)
    );
    const { data } = await client.get('/api/pointeuses', { params: cleanParams });
    return Array.isArray(data) ? data : data?.pointeuses || [];
  },
  get: async (id) => {
    const { data } = await client.get(`/api/pointeuses/${id}`);
    return data;
  },
  update: async (id, payload) => {
    const { data } = await client.put(`/api/pointeuses/${id}`, payload);
    return data;
  },
  create: async (payload) => {
    const { data } = await client.post('/api/pointeuses', payload);
    return data;
  },
  remove: async (id) => {
    const { data } = await client.delete(`/api/pointeuses/${id}`);
    return data;
  },
  sendCommand: async (id, action, extra = {}) => {
    const { data } = await client.post(`/api/pointeuses/${id}/commande`, { action, ...extra });
    return data;
  },
  resetBios: async (id) => {
    const { data } = await client.post(`/api/pointeuses/${id}/reset-bios`);
    return data;
  },
  empreintes: async (id) => {
    try {
      const { data } = await client.get(`/api/pointeuses/${id}/empreintes`);
      return Array.isArray(data) ? data : data?.empreintes || [];
    } catch (e) {
      if (e.status === 404 || e.status === 501) return { unavailable: true, items: [] };
      throw e;
    }
  },
  purgeOrphans: async (id) => {
    const { data } = await client.post(`/api/pointeuses/${id}/purge-orphans`);
    return data;
  },
  syncEmpreintes: async (id, targetPointeuseId) => {
    const { data } = await client.post(`/api/pointeuses/${id}/sync-empreintes`, {
      target_pointeuse_id: targetPointeuseId,
    });
    return data;
  },
  sitesForEntreprise: async (entrepriseId, config = {}) => {
    const params = entrepriseId ? { entreprise_id: entrepriseId } : {};
    const { data } = await client.get('/api/sites', { ...config, params });
    return Array.isArray(data) ? data : [];
  },
  getSiteQrToken: async (siteId, ttl = 315360000) => {
    const candidates = [...new Set([ttl, 31536000, 2592000, 86400].filter((n) => Number(n) > 0))];
    let lastError = null;
    for (const candidateTtl of candidates) {
      try {
        const { data } = await client.get(`/api/sites/${siteId}/qr-token`, {
          params: { ttl: candidateTtl },
        });
        const qrToken =
          data?.qr_token ||
          data?.token ||
          data?.data?.qr_token ||
          (typeof data === 'string' ? data : '');
        return {
          ...(data && typeof data === 'object' ? data : {}),
          qr_token: qrToken,
          expires_at: data?.expires_at || data?.exp || null,
        };
      } catch (err) {
        lastError = err;
        if (err?.status === 404 || err?.status === 405 || err?.status === 501) {
          return { qr_token: '', unavailable: true };
        }
        if (err?.status !== 400 && err?.status !== 422) {
          throw err;
        }
      }
    }
    throw lastError || new Error('Impossible de générer le QR du site.');
  },
  createSite: async (payload) => {
    const { data } = await client.post('/api/sites', payload);
    return data;
  },
  updateSite: async (id, payload) => {
    const { data } = await client.put(`/api/sites/${id}`, payload);
    return data;
  },
  deleteSite: async (id) => {
    const { data } = await client.delete(`/api/sites/${id}`);
    return data;
  },
  departementsForSite: async (siteId) => {
    const params = siteId ? { site_id: siteId } : {};
    const { data } = await client.get('/api/departements', { params });
    return Array.isArray(data) ? data : [];
  },
  departementsForEntreprise: async (entrepriseId) => {
    const params = entrepriseId ? { entreprise_id: entrepriseId } : {};
    const { data } = await client.get('/api/departements', { params });
    return Array.isArray(data) ? data : [];
  },
  createDepartement: async (payload) => {
    const { data } = await client.post('/api/departements', payload);
    return data;
  },
  updateDepartement: async (id, payload) => {
    const { data } = await client.put(`/api/departements/${id}`, payload);
    return data;
  },
  deleteDepartement: async (id) => {
    const { data } = await client.delete(`/api/departements/${id}`);
    return data;
  },
};
