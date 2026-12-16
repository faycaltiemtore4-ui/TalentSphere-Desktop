import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { resolveTranslation, SUPPORTED_LANGUAGES } from '../i18n/translations';

const LANG_STORAGE_KEY = 'talentsphere_lang';

function detectInitialLang() {
  try {
    const saved = typeof window !== 'undefined' ? window.localStorage?.getItem(LANG_STORAGE_KEY) : null;
    if (saved === 'fr' || saved === 'en') return saved;
    const navLang = typeof navigator !== 'undefined' ? String(navigator.language || '').toLowerCase() : '';
    if (navLang.startsWith('en')) return 'en';
  } catch {
    // ignore storage errors
  }
  return 'fr';
}

const I18nContext = createContext({
  lang: 'fr',
  setLang: () => {},
  t: (key, fallback) => fallback || key,
  languages: SUPPORTED_LANGUAGES,
});

export function I18nProvider({ children }) {
  const [lang, setLangState] = useState(() => detectInitialLang());

  useEffect(() => {
    try {
      if (typeof document !== 'undefined') {
        document.documentElement.lang = lang;
      }
    } catch {
      // ignore DOM error
    }
  }, [lang]);

  const setLang = useCallback((nextLang) => {
    const normalized = nextLang === 'en' ? 'en' : 'fr';
    setLangState(normalized);
    try {
      if (typeof window !== 'undefined') {
        window.localStorage?.setItem(LANG_STORAGE_KEY, normalized);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const t = useCallback((key, fallback) => resolveTranslation(lang, key, fallback), [lang]);

  const value = useMemo(
    () => ({
      lang,
      setLang,
      t,
      languages: SUPPORTED_LANGUAGES,
    }),
    [lang, setLang, t]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}
