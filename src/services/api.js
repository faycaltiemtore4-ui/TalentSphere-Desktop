// src/services/api.js
import axios from "axios";
import { API_URL as BASE_API_URL } from "../config/env";
import { isWebCookieAuthMode } from "./http/client";

const API_URL = `${BASE_API_URL}/api`;

const api = axios.create({
  baseURL: API_URL,
  timeout: 15000,
  withCredentials: isWebCookieAuthMode(),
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
