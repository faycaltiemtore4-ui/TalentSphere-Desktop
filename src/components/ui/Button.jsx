import React from 'react';
import { colors } from '../../theme/colors';

const BG = {
  primary: colors.primary,
  danger: colors.danger,
  secondary: colors.secondary,
};

export default function Button({
  title,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  style,
  type = 'button',
}) {
  return (
    <button
      type={type}
      className="btn"
      style={{ backgroundColor: BG[variant] || BG.primary, ...style }}
      onClick={onPress}
      disabled={disabled || loading}
    >
      {loading ? <span className="spinner-sm" /> : title}
    </button>
  );
}
