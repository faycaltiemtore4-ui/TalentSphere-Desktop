import React from 'react';
import { View, Text } from 'react-native';
import { colors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';

export default function Badge({ label, tone = 'neutral' }) {
  useTheme();
  const tones = { success: colors.success, warning: colors.warning, danger: colors.danger, neutral: colors.secondary };
  return (
    <View style={{ backgroundColor: tones[tone], paddingHorizontal: 8, paddingVertical: 3, borderRadius: 12, alignSelf: 'flex-start' }}>
      <Text style={{ color: '#fff', fontSize: 12, fontWeight: '600' }}>{label}</Text>
    </View>
  );
}
