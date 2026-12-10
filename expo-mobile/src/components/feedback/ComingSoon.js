import React from 'react';
import { View, Text } from 'react-native';
import { colors } from '../../theme/colors';

export default function ComingSoon({ route }) {
  return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: colors.background }}>
      <Text style={{ fontSize: 18, fontWeight: '600', color: colors.text }}>{route?.name}</Text>
      <Text style={{ color: colors.textMuted, marginTop: 6, textAlign: 'center' }}>
        Cet écran arrive dans une prochaine étape.
      </Text>
    </View>
  );
}
