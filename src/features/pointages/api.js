import client from '../../services/http/client';

export const pointagesApi = {
  list: async (params = {}) => {
    const normalized = { ...params };
    if (normalized.date && !normalized.du && !normalized.au) {
      normalized.du = `${normalized.date}T00:00:00.000Z`;
      normalized.au = `${normalized.date}T23:59:59.999Z`;
    }
    delete normalized.date;

    const cleanParams = Object.fromEntries(
      Object.entries(normalized).filter(([, v]) => v !== '' && v !== null && v !== undefined)
    );
    const { data } = await client.get('/api/pointages', { params: cleanParams });
    if (Array.isArray(data)) {
      return {
        items: data,
        total: data.length,
        limit: Number(cleanParams.limit || data.length || 50),
        skip: Number(cleanParams.skip || 0),
      };
    }
    const items = data?.items || data?.pointages || data?.data || [];
    return {
      items,
      total: Number(data?.total ?? items.length),
      limit: Number(data?.limit ?? cleanParams.limit ?? 50),
      skip: Number(data?.skip ?? cleanParams.skip ?? 0),
    };
  },
  listAll: async (params = {}) => {
    const limit = Math.min(1000, Math.max(100, Number(params.limit) || 500));
    const maxPages = 25;
    const all = [];
    const seenIds = new Set();

    for (let page = 1; page <= maxPages; page += 1) {
      const skip = (page - 1) * limit;
      const res = await pointagesApi.list({
        ...params,
        limit,
        skip,
      });
      const chunk = Array.isArray(res?.items) ? res.items : [];
      let added = 0;
      for (const item of chunk) {
        const key = item?.id != null ? String(item.id) : `${item?.employe_id}_${item?.date_heure || item?.horodatage || all.length}`;
        if (!seenIds.has(key)) {
          seenIds.add(key);
          all.push(item);
          added += 1;
        }
      }
      const total = Number(res?.total || 0);
      if (chunk.length < limit || added === 0 || (total > 0 && all.length >= total)) {
        break;
      }
    }
    return all;
  },
  pointageMobile: async (payload, config = {}) => {
    const { data } = await client.post('/api/pointages/mobile', payload, config);
    return data;
  },
  rapportsPaie: async (params = {}) => {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined)
    );
    const { data } = await client.get('/api/rapports/paie', { params: cleanParams });
    return data;
  },
  rapportsPaie: async (params = {}) => {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined)
    );
    const { data } = await client.get('/api/rapports/paie', { params: cleanParams });
    return data;
  },
  presences: async (params = {}) => {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined)
    );
    const { data } = await client.get('/api/presences', { params: cleanParams });
    return Array.isArray(data) ? data : data?.presences || data?.items || [];
  },
  recalculerPresences: async (payload = {}) => {
    const { data } = await client.post('/api/presences/recalculer', payload);
    return data;
  },
  justifierPresence: async (employeId, date, payload) => {
    const { data } = await client.put(
      `/api/presences/${employeId}/${encodeURIComponent(date)}/justifier`,
      payload
    );
    return data;
  },
  demanderJustification: async (employeId, date, motif) => {
    const { data } = await client.post(
      `/api/presences/${employeId}/${encodeURIComponent(date)}/demander-justification`,
      { motif }
    );
    return data;
  },
  stats: async () => {
    const { data } = await client.get('/api/admin/stats');
    return data;
  },
  logs: async () => {
    const { data } = await client.get('/api/admin/logs');
    return Array.isArray(data) ? data : data?.logs || [];
  },
  resetEntreprisePointages: async (entrepriseId, payload = {}) => {
    const { data } = await client.post(
      `/api/admin/entreprises/${entrepriseId}/reset-pointages`,
      payload
    );
    return data;
  },
};
