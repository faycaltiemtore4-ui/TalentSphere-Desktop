import { entreprisesApi } from '../features/entreprises/api';
import { pointeusesApi } from '../features/pointeuses/api';
import { modulesApi } from '../features/modules/api';
import client from './http/client';

export const getEntreprises = () => entreprisesApi.list();
export const getEntreprise = (id) => entreprisesApi.get(id);
export const createEntreprise = (data) => entreprisesApi.create(data);
export const updateEntreprise = (id, data) => entreprisesApi.update(id, data);
export const archiveEntreprise = (id) => entreprisesApi.archive(id);

export const getSites = (entrepriseId) => pointeusesApi.sitesForEntreprise(entrepriseId);
export const createSite = (data) => pointeusesApi.createSite(data);

export const getModulesEntreprise = async (entrepriseId) => {
  const response = await client.get(`/api/admin/entreprises/${entrepriseId}/modules`);
  return response.data;
};

export const activerModule = async (entrepriseId, moduleCode) => {
  const response = await modulesApi.activate(entrepriseId, moduleCode);
  return response.data;
};

export const desactiverModule = async (entrepriseId, moduleCode) => {
  const response = await modulesApi.deactivate(entrepriseId, moduleCode);
  return response.data;
};
