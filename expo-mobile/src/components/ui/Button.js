import React from 'react';
import { TouchableOpacity, Text, ActivityIndicator, StyleSheet } from 'react-native';
import { colors } from '../../theme/colors';
import { radius } from '../../theme/spacing';
import { useThemeStyles } from '../../theme/useThemeStyles';

export default function Button({ title, onPress, variant = 'primary', loading, disabled, style }) {
  s = useThemeStyles(makeSForTheme);
  const backgroundColor = variant === 'danger'
    ? colors.danger
    : variant === 'secondary'
      ? colors.secondary
      : colors.primary;

  return (
    <TouchableOpacity
      style={[s.btn, { backgroundColor }, (disabled || loading) && { opacity: 0.6 }, style]}
      onPress={onPress}
      disabled={disabled || loading}
    >
      {loading ? <ActivityIndicator color="#fff" /> : <Text style={s.text}>{title}</Text>}
    </TouchableOpacity>
  );
}

const makeSForTheme = () => StyleSheet.create({
  btn: { padding: 14, borderRadius: radius.md, alignItems: 'center' },
  text: { color: '#fff', fontWeight: '600' },
});
let s = makeSForTheme();
