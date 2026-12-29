import client from '../../services/http/client';

export const employesApi = {
  list: async (params = {}) => {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined)
    );
    const { data } = await client.get('/api/employes', { params: cleanParams });
    if (Array.isArray(data)) return data;
    const firstItems = data?.items || data?.employes || [];
    const total = Number(data?.total ?? firstItems.length);
    const pageLimit = Number(data?.limit ?? cleanParams.limit ?? firstItems.length);
    if (cleanParams.skip !== undefined || !pageLimit || firstItems.length >= total) {
      return firstItems;
    }
    const all = [...firstItems];
    const seen = new Set(all.map((e) => String(e?.id ?? '')));
    let skip = firstItems.length;
    for (let guard = 0; guard < 20 && all.length < total; guard += 1) {
      const res = await client.get('/api/employes', {
        params: { ...cleanParams, limit: pageLimit, skip },
      });
      const chunk = Array.isArray(res.data)
        ? res.data
        : res.data?.items || res.data?.employes || [];
      if (!chunk.length) break;
      let added = 0;
      for (const item of chunk) {
        const key = String(item?.id ?? all.length);
        if (!seen.has(key)) {
          seen.add(key);
          all.push(item);
          added += 1;
        }
      }
      if (added === 0 || chunk.length < pageLimit) break;
      skip += chunk.length;
    }
    return all;
  },
  get: async (id) => {
    const { data } = await client.get(`/api/employes/${id}`);
    return data;
  },
  create: async (payload) => {
    const { data } = await client.post('/api/employes', payload);
    return data;
  },
  update: async (id, payload) => {
    const { data } = await client.put(`/api/employes/${id}`, payload);
    return data;
  },
  remove: async (id) => {
    const { data } = await client.delete(`/api/employes/${id}`);
    return data;
  },
  reactivate: async (id) => {
    const { data } = await client.put(`/api/employes/${id}`, { statut: 'actif' });
    return data;
  },
  assignHoraire: async (employeId, horaireId) => {
    const { data } = await client.post(`/api/employes/${employeId}/horaire`, {
      horaire_id: horaireId,
    });
    return data;
  },
  empreintes: async (id) => {
    const { data } = await client.get(`/api/employes/${id}`);
    return data?.empreintes || [];
  },
  enroll: async (id, payload = {}) => {
    const { data } = await client.post(`/api/employes/${id}/enroll`, payload);
    return data;
  },
  enrollMobile: async (id, payload = {}, config = {}) => {
    const { data } = await client.post(`/api/employes/${id}/enroll-mobile`, payload, config);
    return data;
  },
  getQrToken: async (id) => {
    // QR d'enrôlement permanent (statique) : plus de TTL ni de boucle de fallback.
    try {
      const { data } = await client.get(`/api/employes/${id}/qr-token`);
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
      if (err?.status === 404 || err?.status === 405 || err?.status === 501) {
        return { qr_token: '', unavailable: true };
      }
      throw err;
    }
  },
  findByDevice: async (deviceId, config = {}) => {
    if (!deviceId) return null;
    try {
      const { data } = await client.get(
        `/api/employes/device/${encodeURIComponent(deviceId)}`,
        config
      );
      return data?.employe || data || null;
    } catch (e) {
      if (e?.status === 404 || e?.status === 405 || e?.status === 501) {
        return null;
      }
      throw e;
    }
  },
  revokeMobileDevice: async (id, emp = null) => {
    try {
      const { data } = await client.post(`/api/employes/${id}/revoke-mobile`);
      return data;
    } catch (e) {
      if (e.status === 404 || e.status === 405) {
        const { data } = await client.put(`/api/employes/${id}`, {
          mobile_device_id: null,
          ...(emp && emp.device_id !== undefined ? { device_id: null } : {}),
        });
        return data;
      }
      throw e;
    }
  },
  getEnrollmentStatus: async (enrollmentId) => {
    const { data } = await client.get(`/api/enrollments/${enrollmentId}`);
    return data;
  },
  deleteEmpreinte: async (employeId, serial, fingerId) => {
    const { data } = await client.delete(
      `/api/employes/${employeId}/empreintes/${encodeURIComponent(serial)}/${fingerId}`
    );
    return data;
  },
  horaires: async (params = {}) => {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined)
    );
    const { data } = await client.get('/api/horaires', { params: cleanParams });
    return Array.isArray(data) ? data : data?.horaires || [];
  },
  createHoraire: async (payload) => {
    const { data } = await client.post('/api/horaires', payload);
    return data;
  },
  updateHoraire: async (id, payload) => {
    const { data } = await client.put(`/api/horaires/${id}`, payload);
    return data;
  },
  deleteHoraire: async (id) => {
    const { data } = await client.delete(`/api/horaires/${id}`);
    return data;
  },
  joursFeries: async (params = {}) => {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined)
    );
    const { data } = await client.get('/api/jours-feries', { params: cleanParams });
    return Array.isArray(data) ? data : data?.jours_feries || [];
  },
  createJourFerie: async (payload) => {
    const { data } = await client.post('/api/jours-feries', payload);
    return data;
  },
  generateJoursFeries: async (payload) => {
    const { data } = await client.post('/api/jours-feries/generer', payload);
    return data;
  },
  listPaginated: async (params = {}) => {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined)
    );
    const { data } = await client.get('/api/employes', { params: cleanParams });
    if (Array.isArray(data)) {
      return { items: data, total: data.length, limit: Number(cleanParams.limit || data.length || 50), skip: Number(cleanParams.skip || 0) };
    }
    const items = data?.items || data?.employes || [];
    return {
      items,
      total: Number(data?.total ?? items.length),
      limit: Number(data?.limit ?? cleanParams.limit ?? 50),
      skip: Number(data?.skip ?? cleanParams.skip ?? 0),
    };
  },
  listTasks: async (params = {}) => {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined)
    );
    const { data } = await client.get('/api/taches', { params: cleanParams });
    return Array.isArray(data) ? data : data?.items || data?.taches || [];
  },
  listEmployeeTasks: async (employeId, params = {}) => {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined)
    );
    const { data } = await client.get(`/api/employes/${employeId}/taches`, { params: cleanParams });
    return Array.isArray(data) ? data : data?.items || data?.taches || [];
  },
  createTask: async (employeId, payload) => {
    const { data } = await client.post(`/api/employes/${employeId}/taches`, payload);
    return data?.tache || data;
  },
  updateTask: async (employeId, taskId, payload) => {
    const { data } = await client.put(`/api/employes/${employeId}/taches/${taskId}`, payload);
    return data?.tache || data;
  },
  deleteTask: async (employeId, taskId) => {
    const { data } = await client.delete(`/api/employes/${employeId}/taches/${taskId}`);
    return data;
  },
  deleteJourFerie: async (id) => {
    const { data } = await client.delete(`/api/jours-feries/${id}`);
    return data;
  },
  // Multi-sites : autorisations de sites secondaires (routes/employeSites.js)
  getSitesAutorises: async (id) => {
    const { data } = await client.get(`/api/employes/${id}/sites`);
    return data; // { site_principal, autorisations: [] }
  },
  acorderSite: async (id, payload) => {
    const { data } = await client.post(`/api/employes/${id}/sites`, payload);
    return data;
  },
  revoquerSite: async (id, siteId) => {
    const { data } = await client.delete(`/api/employes/${id}/sites/${siteId}`);
    return data;
  },
};
