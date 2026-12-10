// src/services/api.js
import axios from "axios";

// ⚠️ Remplace cette URL par celle de ton backend Render
const API_URL = "https://pointeuse-backend-tlh8.onrender.com/api";

const api = axios.create({
  baseURL: API_URL,
  timeout: 15000, // 15 secondes maximum par requête
  headers: {
    "Content-Type": "application/json",
  },
});

// Optionnel : ajouter un intercepteur pour gérer les erreurs 401 (token expiré)
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      console.warn("Session expirée. Veuillez vous reconnecter.");
    }
    return Promise.reject(error);
  },
);

export default api;
