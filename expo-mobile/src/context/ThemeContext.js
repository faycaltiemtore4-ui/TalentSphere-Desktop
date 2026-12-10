import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Appearance, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { setColorPalette } from '../theme/colors';

const THEME_KEY = 'talentsphere_theme_v2';
const ThemeContext = createContext(null);

const applyNativeScheme = (theme) => {
  setColorPalette(theme);
  if (Platform.OS !== 'web') Appearance.setColorScheme(theme);
};

// Start dark immediately; a saved light preference is restored by the provider.
applyNativeScheme('dark');

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState('dark');

  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(THEME_KEY)
      .then((savedTheme) => {
        if (!mounted) return;
        const nextTheme = savedTheme === 'light' ? 'light' : 'dark';
        setThemeState(nextTheme);
        applyNativeScheme(nextTheme);
      })
      .catch(() => {});
    return () => { mounted = false; };
  }, []);

  const setTheme = useCallback(async (nextTheme) => {
    const normalized = nextTheme === 'light' ? 'light' : 'dark';
    setThemeState(normalized);
    applyNativeScheme(normalized);
    try {
      await AsyncStorage.setItem(THEME_KEY, normalized);
    } catch {}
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
