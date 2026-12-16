import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { colors } from '../theme/colors';

export default function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: 'fixed',
        bottom: 72,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 70,
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        padding: '7px 14px',
        borderRadius: 10,
        backgroundColor: colors.warning,
        color: '#FFFFFF',
        fontSize: 12,
        fontWeight: 700,
        boxShadow: '0 6px 18px rgba(15, 23, 42, 0.25)',
        whiteSpace: 'nowrap',
      }}
    >
      <WifiOff size={14} />
      <span>Hors connexion — reconnexion requise pour actualiser</span>
    </div>
  );
}
