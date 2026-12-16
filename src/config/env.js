const isAiStudioDevPreview =
  import.meta.env.DEV &&
  typeof window !== 'undefined' &&
  /^ais-dev-.*\.run\.app$/i.test(window.location?.hostname || '');

export const API_URL =
  import.meta.env.VITE_API_URL ||
  (isAiStudioDevPreview
    ? ''
    : 'https://pointeuse-backend-tlh8.onrender.com');
