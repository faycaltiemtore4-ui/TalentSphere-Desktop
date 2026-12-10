import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { setColorPalette } from '../theme/colors';

const THEME_KEY = 'talentsphere_theme_v2';
const ThemeContext = createContext(null);

function applyDocumentTheme(theme) {
  const normalized = theme === 'light' ? 'light' : 'dark';
  setColorPalette(normalized);
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', normalized);
  }
}

const initialTheme = (() => {
  try {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(THEME_KEY) : null;
    return saved === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
})();

applyDocumentTheme(initialTheme);

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(initialTheme);

  useEffect(() => {
    applyDocumentTheme(theme);
  }, [theme]);

  const setTheme = useCallback((nextTheme) => {
    const normalized = nextTheme === 'light' ? 'light' : 'dark';
    setThemeState(normalized);
    applyDocumentTheme(normalized);
    try {
      localStorage.setItem(THEME_KEY, normalized);
    } catch {
      // ignore storage errors
    }
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useTheme doit être utilisé dans ThemeProvider');
  return value;
}
