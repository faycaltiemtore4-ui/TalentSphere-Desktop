export const API_URL =
  import.meta.env.VITE_API_URL ||
  (isAiStudioDevPreview
    ? ''
    : 'https://pointeuse-backend-tlh8.onrender.com');
