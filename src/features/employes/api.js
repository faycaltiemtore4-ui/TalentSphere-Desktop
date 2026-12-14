import client from '../../services/http/client';

export const employesApi = {
  list: async (params = {}) => {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined)
    );
    const { data } = await client.get('/api/employes', { params: cleanParams });
    return Array.isArray(data) ? data : data?.employes || [];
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
    try {
      const { data } = await client.post(`/api/employes/${id}/reactivate`);
      return data;
    } catch (e) {
      if (e.status === 404 || e.status === 405) {
        const { data } = await client.put(`/api/employes/${id}`, {
          actif: true,
          archive: false,
        });
        return data;
      }
      throw e;
    }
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
  enrollMobile: async (id, payload = {}) => {
    const { data } = await client.post(`/api/employes/${id}/enroll-mobile`, payload);
    return data;
  },
  findByDevice: async (deviceId) => {
    if (!deviceId) return null;
    const { data } = await client.get(`/api/employes/device/${encodeURIComponent(deviceId)}`);
    return data?.employe || data || null;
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
  deleteJourFerie: async (id) => {
    const { data } = await client.delete(`/api/jours-feries/${id}`);
    return data;
  },
};
