import { useMemo } from 'react';
import { useTheme } from '../context/ThemeContext';

export { useTheme };

export function useThemeStyles(createStyles) {
  const { theme } = useTheme();
  return useMemo(() => createStyles(), [createStyles, theme]);
}
