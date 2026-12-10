import React, { useState } from 'react';
import { Download, Share, Smartphone, Laptop, ChevronRight } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { colors } from '../theme/colors';

export default function PWAInstallButton({ variant = 'card' }) {
  const { isInstallable, isInstalled, isIOS, isMacSafari, isDesktopApp, install } =
    usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled || isDesktopApp) {
    return null;
  }

  const canShowAppleGuide = !isInstallable && (isIOS || isMacSafari);
  if (!isInstallable && !canShowAppleGuide) {
    return null;
  }

  const handleTrigger = () => {
    if (isInstallable) {
      install();
    } else {
      setShowGuide(true);
    }
  };

  const label = isInstallable
    ? "Installer l'application"
    : isIOS
      ? 'Installer sur iPhone / iPad'
      : 'Ajouter au Dock (Mac)';

  const compactLabel = isInstallable ? 'Installer' : isIOS ? 'Installer' : 'Dock';

  return (
    <>
      {variant === 'compact' ? (
        <button
          type="button"
          onClick={handleTrigger}
          title={label}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            padding: '4px 8px',
            borderRadius: 6,
            border: `1px solid ${colors.border}`,
            backgroundColor: colors.accentSurface,
            color: colors.primary,
            fontSize: 11,
            fontWeight: 700,
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          <Download size={13} />
          <span>{compactLabel}</span>
        </button>
      ) : variant === 'menu-row' ? (
        <button
          type="button"
          onClick={handleTrigger}
          className="card"
          style={{
            width: '100%',
            border: 'none',
            textAlign: 'left',
            cursor: 'pointer',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Download size={18} color={colors.primary} />
            <div>
              <div style={{ fontSize: 15, fontWeight: 600, color: colors.text }}>{label}</div>
              <div style={{ fontSize: 12, color: colors.textMuted }}>
                Accès direct depuis l&apos;écran d&apos;accueil ou le Dock
              </div>
            </div>
          </div>
          <ChevronRight size={18} color={colors.textMuted} />
        </button>
      ) : (
        <button
          type="button"
          onClick={handleTrigger}
          style={{
            width: '100%',
            marginTop: 10,
            padding: '10px 14px',
            borderRadius: 10,
            border: `1px solid ${colors.border}`,
            backgroundColor: colors.accentSurface,
            color: colors.primary,
            fontSize: 13,
            fontWeight: 700,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
          }}
        >
          <Download size={15} />
          <span>{label}</span>
        </button>
      )}

      {showGuide && (
        <div
          className="modal-backdrop"
          onClick={() => setShowGuide(false)}
          role="presentation"
        >
          <div
            className="modal-sheet"
            style={{ maxWidth: 420 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 10,
                  backgroundColor: colors.accentSurface,
                  color: colors.primary,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {isIOS ? <Smartphone size={20} /> : <Laptop size={20} />}
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: 17, color: colors.text }}>
                  {isIOS ? 'Installer sur iPhone / iPad' : 'Installer sur Mac (Safari)'}
                </h3>
                <div style={{ fontSize: 12, color: colors.textMuted }}>
                  Application web autonome TalentSphere
                </div>
              </div>
            </div>

            {isIOS ? (
              <div
                style={{
                  fontSize: 13.5,
                  color: colors.text,
                  lineHeight: '21px',
                  backgroundColor: colors.surfaceMuted,
                  border: `1px solid ${colors.border}`,
                  borderRadius: 10,
                  padding: 12,
                  marginBottom: 14,
                }}
              >
                <div style={{ marginBottom: 6 }}>
                  1. Appuyez sur le bouton{' '}
                  <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                    <Share size={13} /> Partager
                  </strong>{' '}
                  dans la barre Safari.
                </div>
                <div style={{ marginBottom: 6 }}>
                  2. Faites défiler vers le bas puis touchez{' '}
                  <strong>Sur l&apos;écran d&apos;accueil</strong>.
                </div>
                <div>
                  3. Appuyez sur <strong>Ajouter</strong> en haut à droite.
                </div>
              </div>
            ) : (
              <div
                style={{
                  fontSize: 13.5,
                  color: colors.text,
                  lineHeight: '21px',
                  backgroundColor: colors.surfaceMuted,
                  border: `1px solid ${colors.border}`,
                  borderRadius: 10,
                  padding: 12,
                  marginBottom: 14,
                }}
              >
                <div style={{ marginBottom: 6 }}>
                  1. Dans la barre de menu Safari en haut de l&apos;écran, cliquez sur{' '}
                  <strong>Fichier</strong>.
                </div>
                <div>
                  2. Cliquez sur <strong>Ajouter au Dock…</strong> puis confirmez avec{' '}
                  <strong>Ajouter</strong>.
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="btn"
              style={{ backgroundColor: colors.primary }}
            >
              Compris
            </button>
          </div>
        </div>
      )}
    </>
  );
}
