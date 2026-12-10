import React from 'react';
import { colors } from '../../theme/colors';
import Button from '../ui/Button';

const centerStyle = {
  display: 'flex',
  flexDirection: 'column',
  justifyContent: 'center',
  alignItems: 'center',
  padding: 24,
  minHeight: 220,
};

export const Loading = () => (
  <div style={centerStyle}>
    <div className="spinner" />
  </div>
);

export const EmptyState = ({ message }) => (
  <div style={centerStyle}>
    <p style={{ color: colors.textMuted, margin: 0, textAlign: 'center' }}>{message}</p>
  </div>
);

export const ErrorState = ({ message, onRetry }) => (
  <div style={centerStyle}>
    <p style={{ color: colors.danger, marginBottom: 12, textAlign: 'center', marginTop: 0 }}>
      {message}
    </p>
    {onRetry && <Button title="Réessayer" onPress={onRetry} style={{ maxWidth: 180 }} />}
  </div>
);
