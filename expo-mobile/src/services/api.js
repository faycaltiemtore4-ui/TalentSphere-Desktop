import client from "./http/client";

function normalizeLegacyPath(url) {
  if (!url || typeof url !== "string") return url;
  if (/^https?:\/\//i.test(url) || url.startsWith("/api/") || url === "/api" || url.startsWith("/health")) {
    return url;
  }
  return url.startsWith("/") ? `/api${url}` : `/api/${url}`;
}

const api = {
  request: (config = {}) =>
    client.request({ ...config, url: normalizeLegacyPath(config.url) }),
  get: (url, config) => client.get(normalizeLegacyPath(url), config),
  delete: (url, config) => client.delete(normalizeLegacyPath(url), config),
  post: (url, data, config) => client.post(normalizeLegacyPath(url), data, config),
  put: (url, data, config) => client.put(normalizeLegacyPath(url), data, config),
  patch: (url, data, config) => client.patch(normalizeLegacyPath(url), data, config),
};

export default api;
