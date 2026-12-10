import React from 'react';
import { colors } from '../../../theme/colors';

export default function SplashScreen() {
  return (
    <div
      style={{
        flex: 1,
        minHeight: '100vh',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: colors.background,
      }}
    >
      <div className="spinner" />
    </div>
  );
}
