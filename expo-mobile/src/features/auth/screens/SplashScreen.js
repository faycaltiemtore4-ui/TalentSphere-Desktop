import React from 'react';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { colors } from '../../../theme/colors';
import { useThemeStyles } from '../../../theme/useThemeStyles';

export default function SplashScreen() {
  s = useThemeStyles(makeSForTheme);

  return (
    <View style={s.container}>
      <ActivityIndicator size="large" color={colors.primary} />
    </View>
  );
}

const makeSForTheme = () => StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.background,
  },
});
let s = makeSForTheme();
