import React from 'react';
import { colors } from '../../theme/colors';

const TONES = {
  success: colors.success,
  warning: colors.warning,
  danger: colors.danger,
  neutral: colors.secondary,
};

export default function Badge({ label, tone = 'neutral' }) {
  return (
    <span className="badge" style={{ backgroundColor: TONES[tone] || TONES.neutral }}>
      {label}
    </span>
  );
}
