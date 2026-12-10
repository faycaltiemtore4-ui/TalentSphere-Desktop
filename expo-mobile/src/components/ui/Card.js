import React from 'react';
import { View, StyleSheet } from 'react-native';
import { colors } from '../../theme/colors';
import { spacing, radius } from '../../theme/spacing';
import { useThemeStyles } from '../../theme/useThemeStyles';

export default function Card({ children, style }) {
  s = useThemeStyles(makeSForTheme);

  return <View style={[s.card, style]}>{children}</View>;
}

const makeSForTheme = () => StyleSheet.create({
  card: {
    backgroundColor: colors.card, borderRadius: radius.md, padding: spacing.md,
    marginBottom: spacing.md, elevation: 2,
    shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 6, shadowOffset: { width: 0, height: 2 },
  },
});
let s = makeSForTheme();
