import client from './http/client';

export const getEntreprises = async () => {
  const response = await client.get('/api/entreprises');
  return response.data;
};

export const getEntreprise = async (id) => {
  const response = await client.get(`/api/entreprises/${id}`);
  return response.data;
};

export const createEntreprise = async (data) => {
  const response = await client.post('/api/entreprises', data);
  return response.data;
};

export const updateEntreprise = async (id, data) => {
  const response = await client.put(`/api/entreprises/${id}`, data);
  return response.data;
};

export const archiveEntreprise = async (id) => {
  const response = await client.delete(`/api/entreprises/${id}`);
  return response.data;
};

export const getSites = async (entrepriseId) => {
  const response = await client.get('/api/sites', {
    params: entrepriseId ? { entreprise_id: entrepriseId } : {},
  });
  return response.data;
};

export const createSite = async (data) => {
  const response = await client.post('/api/sites', data);
  return response.data;
};

export const getModulesEntreprise = async (entrepriseId) => {
  const response = await client.get(`/api/admin/entreprises/${entrepriseId}/modules`);
  return response.data;
};

export const activerModule = async (entrepriseId, moduleCode) => {
  const response = await client.put(`/api/admin/entreprises/${entrepriseId}/modules/${moduleCode}`, {});
  return response.data;
};

export const desactiverModule = async (entrepriseId, moduleCode) => {
  const response = await client.delete(`/api/admin/entreprises/${entrepriseId}/modules/${moduleCode}`);
  return response.data;
};
