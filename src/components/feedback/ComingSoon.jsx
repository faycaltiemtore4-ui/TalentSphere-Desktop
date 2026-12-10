import React from 'react';
import { colors } from '../../theme/colors';

export default function ComingSoon({ route }) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 24,
        minHeight: 'calc(100vh - 140px)',
      }}
    >
      <div style={{ fontSize: 18, fontWeight: 600, color: colors.text }}>
        {route?.name}
      </div>
      <p style={{ color: colors.textMuted, marginTop: 6, textAlign: 'center' }}>
        Cet écran arrive dans une prochaine étape.
      </p>
    </div>
  );
}
