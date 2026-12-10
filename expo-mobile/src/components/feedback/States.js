import React from 'react';
import { View, Text, ActivityIndicator } from 'react-native';
import { colors } from '../../theme/colors';
import Button from '../ui/Button';

const center = { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 };

export const Loading = () => (
  <View style={center}><ActivityIndicator size="large" color={colors.primary} /></View>
);

export const EmptyState = ({ message }) => (
  <View style={center}><Text style={{ color: colors.textMuted }}>{message}</Text></View>
);

export const ErrorState = ({ message, onRetry }) => (
  <View style={center}>
    <Text style={{ color: colors.danger, marginBottom: 12, textAlign: 'center' }}>{message}</Text>
    {onRetry && <Button title="Réessayer" onPress={onRetry} />}
  </View>
);
