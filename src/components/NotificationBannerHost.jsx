import React from 'react';
import {
  X,
  Clock,
  AlertTriangle,
  ShieldAlert,
  MapPin,
  Layers,
  UserCheck,
  CalendarClock,
  Fingerprint,
  Cpu,
  Building2,
  ShieldCheck,
  Blocks,
  FileBarChart2,
  AlertOctagon,
  Bell,
} from 'lucide-react';
import { useNotifications } from '../context/NotificationContext';
import { colors } from '../theme/colors';

const NATURE_ICON = {
  pointage: Clock,
  retard: AlertTriangle,
  securite: ShieldAlert,
  site: MapPin,
  departement: Layers,
  employe: UserCheck,
  horaire: CalendarClock,
  enrolement: Fingerprint,
  equipement: Cpu,
  entreprise: Building2,
  utilisateur: ShieldCheck,
  module: Blocks,
  presence: FileBarChart2,
  erreur: AlertOctagon,
  systeme: Bell,
};

function formatTime(ts) {
  try {
    return new Date(ts).toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '';
  }
}

export default function NotificationBannerHost({ showBottomTabs = false }) {
  const ctx = useNotifications();
  if (!ctx) return null;

  const { visible, queueCount, dismiss } = ctx;
  if (!visible || visible.length === 0) return null;

  const bottomOffset = showBottomTabs ? 72 : 14;

  return (
    <div
      style={{
        position: 'fixed',
        left: '50%',
        transform: 'translateX(-50%)',
        bottom: bottomOffset,
        width: 'calc(100% - 24px)',
        maxWidth: 456,
        zIndex: 80,
        pointerEvents: 'none',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
      aria-live="polite"
    >
      {queueCount > 0 && (
        <div
          style={{
            alignSelf: 'flex-end',
            backgroundColor: 'rgba(15, 23, 42, 0.85)',
            color: '#FFFFFF',
            fontSize: 11,
            fontWeight: 600,
            padding: '3px 8px',
            borderRadius: 6,
            pointerEvents: 'none',
          }}
        >
          +{queueCount} autre(s) en file d&apos;attente
        </div>
      )}

      {visible.map((item) => {
        const IconComp = item.tone === 'error' && item.nature === 'systeme'
          ? AlertOctagon
          : NATURE_ICON[item.nature] || Bell;
        const pal = item.palette;

        return (
          <div
            key={item.id}
            style={{
              pointerEvents: 'auto',
              backgroundColor: colors.card,
              borderRadius: 10,
              boxShadow: '0 8px 20px rgba(15, 23, 42, 0.18)',
            }}
          >
            <div
              style={{
                backgroundColor: pal.bg,
                border: `1px solid ${pal.border}`,
                borderLeft: `4px solid ${pal.accent}`,
                borderRadius: 10,
                padding: '10px 12px',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 10,
              }}
            >
            <div
              style={{
                width: 30,
                height: 30,
                borderRadius: 8,
                backgroundColor: pal.pillBg,
                color: pal.accent,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                marginTop: 1,
              }}
            >
              <IconComp size={16} />
            </div>

            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 6,
                  marginBottom: 2,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      letterSpacing: '0.03em',
                      color: pal.pillText,
                      backgroundColor: pal.pillBg,
                      padding: '1px 6px',
                      borderRadius: 4,
                    }}
                  >
                    {item.natureLabel} • {item.tone === 'success' ? 'Succès' : item.tone === 'error' ? 'Défaut' : item.tone === 'warning' ? 'Alerte' : 'Info'}
                  </span>
                  <span style={{ fontSize: 10.5, color: pal.subText, opacity: 0.85 }}>
                    {formatTime(item.createdAt)}
                  </span>
                </div>

                <button
                  type="button"
                  aria-label="Fermer la notification"
                  onClick={(e) => {
                    e.stopPropagation();
                    dismiss(item.id);
                  }}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: pal.subText,
                    cursor: 'pointer',
                    padding: 2,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <X size={15} />
                </button>
              </div>

              <div
                style={{
                  fontSize: 13.5,
                  fontWeight: 700,
                  color: pal.text,
                  lineHeight: '18px',
                  wordBreak: 'break-word',
                }}
              >
                {item.title}
              </div>

              {!!item.message && (
                <div
                  style={{
                    fontSize: 12,
                    color: pal.subText,
                    marginTop: 2,
                    lineHeight: '16px',
                    wordBreak: 'break-word',
                  }}
                >
                  {item.message}
                </div>
              )}
            </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
