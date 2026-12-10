// src/services/entreprises.js
import api from "./api";

// --- Entreprises ---
export const getEntreprises = async (token) => {
  const response = await api.get("/entreprises", {
    headers: { Authorization: `Bearer ${token}` },
  });
  return response.data;
};

export const getEntreprise = async (id, token) => {
  const response = await api.get(`/entreprises/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return response.data;
};

export const createEntreprise = async (data, token) => {
  const response = await api.post("/entreprises", data, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return response.data;
};

export const updateEntreprise = async (id, data, token) => {
  const response = await api.put(`/entreprises/${id}`, data, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return response.data;
};

export const archiveEntreprise = async (id, token) => {
  const response = await api.delete(`/entreprises/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return response.data;
};

// --- Sites ---
export const getSites = async (entrepriseId, token) => {
  const response = await api.get(`/sites?entreprise_id=${entrepriseId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return response.data;
};

export const createSite = async (data, token) => {
  const response = await api.post("/sites", data, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return response.data;
};

// --- Modules ---
export const getModulesEntreprise = async (entrepriseId, token) => {
  const response = await api.get(`/admin/entreprises/${entrepriseId}/modules`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return response.data;
};

export const activerModule = async (entrepriseId, moduleCode, token) => {
  const response = await api.put(
    `/admin/entreprises/${entrepriseId}/modules/${moduleCode}`,
    {},
    { headers: { Authorization: `Bearer ${token}` } },
  );
  return response.data;
};

export const desactiverModule = async (entrepriseId, moduleCode, token) => {
  const response = await api.delete(
    `/admin/entreprises/${entrepriseId}/modules/${moduleCode}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  return response.data;
};
