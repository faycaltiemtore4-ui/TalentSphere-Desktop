import React, { useEffect, useMemo, useState } from 'react';
import {
  Compass,
  Wrench,
  Building2,
  Smartphone,
  ChevronRight,
  X,
  RotateCcw,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { ROLES } from '../config/roles';
import { ACCESS, isAllowed } from '../config/access';
import {
  hasDismissedRoleGuide,
  dismissRoleGuide,
  reopenRoleGuide,
} from '../utils/onboardingStorage';
import { isMobilePhoneDevice } from '../utils/platform';
import Card from './ui/Card';
import { colors } from '../theme/colors';

function buildGuideConfig(role, ctx, { onNavigateSpace, onInstallTerminal }) {
  if (role === ROLES.TECHNICIEN) {
    return {
      title: 'Guide de démarrage Technicien',
      subtitle: 'Déployez vos terminaux sur site et contrôlez leur état réseau.',
      accent: colors.primary,
      accentSoft: colors.infoSoft,
      Icon: Wrench,
      steps: [
        {
          title: '1. Choisir l’entreprise cliente',
          desc: 'Filtrez votre tableau de bord ou ouvrez la liste des entreprises confiées.',
          actionLabel: isAllowed(ACCESS.entreprises, ctx) ? 'Entreprises' : null,
          onAction: () => onNavigateSpace?.('organisation', 'entreprises'),
        },
        {
          title: '2. Appairer une pointeuse ou lecteur',
          desc: 'Générez un code BIOS et reliez le terminal biométrique ou RFID au site.',
          actionLabel: isAllowed(ACCESS.genererBios, ctx)
            ? 'Assistant BIOS'
            : isAllowed(ACCESS.equipements, ctx)
              ? 'Équipements'
              : null,
          onAction: () => {
            if (isAllowed(ACCESS.genererBios, ctx) && onInstallTerminal) {
              onInstallTerminal();
            } else {
              onNavigateSpace?.('admin', 'equipements');
            }
          },
        },
        {
          title: '3. Contrôler le parc en direct',
          desc: 'Surveillez l’état en ligne, le signal Wi-Fi (RSSI) et la synchronisation.',
          actionLabel: isAllowed(ACCESS.pointeuses, ctx) ? 'Pointeuses' : null,
          onAction: () => onNavigateSpace?.('mod_biometrie', 'pointeuses'),
        },
      ],
    };
  }

  if (role === ROLES.ADMIN || role === ROLES.RH) {
    return {
      title:
        role === ROLES.RH
          ? 'Guide de démarrage Ressources Humaines'
          : 'Guide de démarrage Admin / Gérant',
      subtitle: 'Configurez votre organisation et suivez les présences au quotidien.',
      accent: colors.violet,
      accentSoft: colors.violetSoft,
      Icon: Building2,
      steps: [
        {
          title: '1. Configurer sites GPS & horaires',
          desc: 'Définissez vos sites, départements, plages horaires et jours fériés.',
          actionLabel: isAllowed(ACCESS.sitesDepts, ctx)
            ? 'Sites & Dépts'
            : isAllowed(ACCESS.sectionOrganisation, ctx)
              ? 'Organisation'
              : null,
          onAction: () =>
            onNavigateSpace?.(
              'organisation',
              isAllowed(ACCESS.sitesDepts, ctx) ? 'sites' : 'horaires'
            ),
        },
        {
          title: '2. Enrôler vos collaborateurs',
          desc: 'Ajoutez vos employés et associez empreintes, QR mobile ou badges RFID.',
          actionLabel: isAllowed(ACCESS.menuEmployes, ctx) ? 'Employés' : null,
          onAction: () => onNavigateSpace?.('organisation', 'employes'),
        },
        {
          title: '3. Suivre présences & exports',
          desc: 'Consultez les pointages du jour, retards et exports PDF / CSV.',
          actionLabel: isAllowed(ACCESS.menuRapports, ctx) ? 'Présences' : null,
          onAction: () => onNavigateSpace?.('presences', 'presences'),
        },
      ],
    };
  }

  if (role === ROLES.EMPLOYE) {
    const canUsePhoneQrClockIn = isMobilePhoneDevice();
    const hasQr =
      canUsePhoneQrClockIn &&
      (isAllowed(ACCESS.moduleQrcode, ctx) || (ctx.modules || []).length === 0);
    return {
      title: 'Guide de démarrage Employé',
      subtitle: 'Enregistrez vos pointages facilement et gérez votre accès personnel.',
      accent: colors.teal,
      accentSoft: colors.tealSoft,
      Icon: Smartphone,
      steps: [
        {
          title: '1. Associer votre téléphone (QR Code)',
          desc: !canUsePhoneQrClockIn
            ? 'Sur votre téléphone (application mobile ou navigateur smartphone), scannez le code d’enrôlement remis par les RH.'
            : 'Si le module QR est actif, scannez le code d’enrôlement remis par les RH.',
          actionLabel: hasQr ? 'Ouvrir Pointer' : null,
          onAction: () => onNavigateSpace?.('mod_qrcode', 'pointer'),
        },
        {
          title: '2. Pointer sur site ou sur borne',
          desc: !canUsePhoneQrClockIn
            ? 'Le pointage QR Code s’effectue uniquement depuis un téléphone (Android ou iPhone).'
            : 'Scannez le QR Code du site depuis votre téléphone, ou présentez votre badge/empreinte sur la borne.',
          actionLabel: hasQr ? 'Pointer (QR)' : null,
          onAction: () => onNavigateSpace?.('mod_qrcode', 'pointer'),
        },
        {
          title: '3. Profil, mot de passe & notifications',
          desc: 'Vérifiez votre périmètre et mettez à jour votre mot de passe depuis Mon compte.',
          actionLabel: 'Mon compte',
          onAction: () => onNavigateSpace?.('compte'),
        },
      ],
    };
  }

  return null;
}

export default function RoleWelcomeGuide({
  onNavigateSpace,
  onInstallTerminal,
  guideVersion = 0,
}) {
  const ctx = useAuth();
  const { user } = ctx;
  const [dismissed, setDismissed] = useState(() => hasDismissedRoleGuide(user?.id));

  useEffect(() => {
    setDismissed(hasDismissedRoleGuide(user?.id));
  }, [user?.id, guideVersion]);

  const config = useMemo(
    () => buildGuideConfig(user?.role, ctx, { onNavigateSpace, onInstallTerminal }),
    [user?.role, ctx, onNavigateSpace, onInstallTerminal]
  );

  if (!config) return null;

  const RoleIcon = config.Icon || Compass;

  const handleDismiss = () => {
    dismissRoleGuide(user?.id);
    setDismissed(true);
  };

  const handleReopen = () => {
    reopenRoleGuide(user?.id);
    setDismissed(false);
  };

  if (dismissed) {
    return (
      <div style={{ marginTop: 12 }}>
        <button
          type="button"
          onClick={handleReopen}
          style={{
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '8px 12px',
            borderRadius: 10,
            border: `1px dashed ${colors.border}`,
            backgroundColor: colors.card,
            color: colors.primary,
            fontSize: 12.5,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <RotateCcw size={14} />
            <span>Afficher le guide de prise en main</span>
          </span>
          <ChevronRight size={15} />
        </button>
      </div>
    );
  }

  return (
    <Card
      style={{
        marginTop: 12,
        marginBottom: 0,
        border: `1px solid ${colors.infoBorder}`,
        backgroundColor: colors.card,
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: 10,
          marginBottom: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 9,
              backgroundColor: config.accentSoft,
              color: config.accent,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <RoleIcon size={18} />
          </div>
          <div>
            <div style={{ fontSize: 14.5, fontWeight: 700, color: colors.text }}>
              {config.title}
            </div>
            <div style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>
              {config.subtitle}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          title="Masquer ce guide"
          style={{
            border: 'none',
            background: colors.surfaceMuted,
            color: colors.textMuted,
            borderRadius: 6,
            padding: '4px 8px',
            fontSize: 11.5,
            fontWeight: 600,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            flexShrink: 0,
          }}
        >
          <X size={13} />
          <span>Masquer</span>
        </button>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {config.steps.map((step, idx) => (
          <div
            key={idx}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              padding: '9px 11px',
              borderRadius: 10,
              border: `1px solid ${colors.border}`,
              backgroundColor: colors.surfaceMuted,
            }}
          >
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: colors.text }}>
                {step.title}
              </div>
              <div style={{ fontSize: 11.5, color: colors.textMuted, marginTop: 2 }}>
                {step.desc}
              </div>
            </div>
            {step.actionLabel && (
              <button
                type="button"
                onClick={step.onAction}
                style={{
                  border: 'none',
                  borderRadius: 7,
                  backgroundColor: config.accent,
                  color: '#FFFFFF',
                  padding: '6px 10px',
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}
              >
                {step.actionLabel}
              </button>
            )}
          </div>
        ))}
      </div>
    </Card>
  );
}
