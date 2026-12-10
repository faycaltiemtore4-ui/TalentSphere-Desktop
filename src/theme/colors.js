export const palettes = {
  dark: {
    primary: '#4B70DB',
    danger: '#B91C1C',
    success: '#15803D',
    warning: '#B45309',
    background: '#0F1218',
    card: '#181D27',
    text: '#EEF1F6',
    textMuted: '#9AA5B8',
    border: '#262E3D',
    surfaceMuted: '#1E2533',
    accentSurface: '#242D44',
    secondary: '#344054',
    dangerSoft: 'rgba(185, 28, 28, 0.18)',
    dangerBorder: '#7F1D1D',
    dangerText: '#FCA5A5',
    successSoft: 'rgba(21, 128, 61, 0.18)',
    successBorder: '#166534',
    successText: '#86EFAC',
    warningSoft: 'rgba(180, 83, 9, 0.2)',
    warningBorder: '#92400E',
    warningText: '#FCD34D',
    infoSoft: 'rgba(75, 112, 219, 0.18)',
    infoBorder: '#3B5BDB',
    infoText: '#93C5FD',
    teal: '#14B8A6',
    tealSoft: 'rgba(20, 184, 166, 0.16)',
    tealBorder: '#0F766E',
    tealText: '#5EEAD4',
    violet: '#A78BFA',
    violetSoft: 'rgba(124, 58, 237, 0.18)',
    violetBorder: '#5B21B6',
    violetText: '#DDD6FE',
  },
  light: {
    primary: '#1E6FEB',
    danger: '#E5484D',
    success: '#2E9E5B',
    warning: '#F5A623',
    background: '#F4F6FA',
    card: '#FFFFFF',
    text: '#1B2430',
    textMuted: '#6B7684',
    border: '#E1E5EB',
    surfaceMuted: '#F8FAFC',
    accentSurface: '#EEF4FF',
    secondary: '#8A94A3',
    dangerSoft: '#FEF2F2',
    dangerBorder: '#FECACA',
    dangerText: '#991B1B',
    successSoft: '#F0FDF4',
    successBorder: '#BBF7D0',
    successText: '#166534',
    warningSoft: '#FFFBEB',
    warningBorder: '#FDE68A',
    warningText: '#92400E',
    infoSoft: '#EFF6FF',
    infoBorder: '#BFDBFE',
    infoText: '#1E40AF',
    teal: '#0D9488',
    tealSoft: '#F0FDFA',
    tealBorder: '#99F6E4',
    tealText: '#115E59',
    violet: '#7C3AED',
    violetSoft: '#F5F3FF',
    violetBorder: '#DDD6FE',
    violetText: '#4C1D95',
  },
};

export const colors = {
  primary: 'var(--ts-primary)',
  danger: 'var(--ts-danger)',
  success: 'var(--ts-success)',
  warning: 'var(--ts-warning)',
  background: 'var(--ts-background)',
  card: 'var(--ts-card)',
  text: 'var(--ts-text)',
  textMuted: 'var(--ts-text-muted)',
  border: 'var(--ts-border)',
  surfaceMuted: 'var(--ts-surface-muted)',
  accentSurface: 'var(--ts-accent-surface)',
  secondary: 'var(--ts-secondary)',
  dangerSoft: 'var(--ts-danger-soft)',
  dangerBorder: 'var(--ts-danger-border)',
  dangerText: 'var(--ts-danger-text)',
  successSoft: 'var(--ts-success-soft)',
  successBorder: 'var(--ts-success-border)',
  successText: 'var(--ts-success-text)',
  warningSoft: 'var(--ts-warning-soft)',
  warningBorder: 'var(--ts-warning-border)',
  warningText: 'var(--ts-warning-text)',
  infoSoft: 'var(--ts-info-soft)',
  infoBorder: 'var(--ts-info-border)',
  infoText: 'var(--ts-info-text)',
  teal: 'var(--ts-teal)',
  tealSoft: 'var(--ts-teal-soft)',
  tealBorder: 'var(--ts-teal-border)',
  tealText: 'var(--ts-teal-text)',
  violet: 'var(--ts-violet)',
  violetSoft: 'var(--ts-violet-soft)',
  violetBorder: 'var(--ts-violet-border)',
  violetText: 'var(--ts-violet-text)',
};

export function setColorPalette(theme) {
  if (typeof document === 'undefined') return;
  const p = palettes[theme === 'light' ? 'light' : 'dark'];
  const root = document.documentElement;
  root.style.setProperty('--ts-primary', p.primary);
  root.style.setProperty('--ts-danger', p.danger);
  root.style.setProperty('--ts-success', p.success);
  root.style.setProperty('--ts-warning', p.warning);
  root.style.setProperty('--ts-background', p.background);
  root.style.setProperty('--ts-card', p.card);
  root.style.setProperty('--ts-text', p.text);
  root.style.setProperty('--ts-text-muted', p.textMuted);
  root.style.setProperty('--ts-border', p.border);
  root.style.setProperty('--ts-surface-muted', p.surfaceMuted);
  root.style.setProperty('--ts-accent-surface', p.accentSurface);
  root.style.setProperty('--ts-secondary', p.secondary);
  root.style.setProperty('--ts-danger-soft', p.dangerSoft);
  root.style.setProperty('--ts-danger-border', p.dangerBorder);
  root.style.setProperty('--ts-danger-text', p.dangerText);
  root.style.setProperty('--ts-success-soft', p.successSoft);
  root.style.setProperty('--ts-success-border', p.successBorder);
  root.style.setProperty('--ts-success-text', p.successText);
  root.style.setProperty('--ts-warning-soft', p.warningSoft);
  root.style.setProperty('--ts-warning-border', p.warningBorder);
  root.style.setProperty('--ts-warning-text', p.warningText);
  root.style.setProperty('--ts-info-soft', p.infoSoft);
  root.style.setProperty('--ts-info-border', p.infoBorder);
  root.style.setProperty('--ts-info-text', p.infoText);
  root.style.setProperty('--ts-teal', p.teal);
  root.style.setProperty('--ts-teal-soft', p.tealSoft);
  root.style.setProperty('--ts-teal-border', p.tealBorder);
  root.style.setProperty('--ts-teal-text', p.tealText);
  root.style.setProperty('--ts-violet', p.violet);
  root.style.setProperty('--ts-violet-soft', p.violetSoft);
  root.style.setProperty('--ts-violet-border', p.violetBorder);
  root.style.setProperty('--ts-violet-text', p.violetText);
}
