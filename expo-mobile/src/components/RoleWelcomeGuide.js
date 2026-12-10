import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../hooks/useAuth';
import { ROLES } from '../config/roles';
import { ACCESS, isAllowed } from '../config/access';
import {
  hasDismissedRoleGuide,
  dismissRoleGuide,
  reopenRoleGuide,
} from '../utils/onboardingStorage';
import Card from './ui/Card';
import { colors } from '../theme/colors';
import { useThemeStyles } from '../theme/useThemeStyles';

function buildGuideConfig(role, ctx, { onNavigateSpace, onInstallTerminal }) {
  if (role === ROLES.TECHNICIEN) {
    return {
      title: 'Guide de démarrage Technicien',
      subtitle: 'Déployez vos terminaux sur site et contrôlez leur état réseau.',
      accent: colors.primary,
      accentSoft: colors.infoSoft,
      icon: 'construct-outline',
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
      icon: 'business-outline',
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
    const hasQr = isAllowed(ACCESS.moduleQrcode, ctx) || (ctx.modules || []).length === 0;
    return {
      title: 'Guide de démarrage Employé',
      subtitle: 'Enregistrez vos pointages facilement et gérez votre accès personnel.',
      accent: colors.teal,
      accentSoft: colors.tealSoft,
      icon: 'phone-portrait-outline',
      steps: [
        {
          title: '1. Associer votre téléphone (QR Code)',
          desc: 'Si le module QR est actif, scannez le code d’enrôlement remis par les RH.',
          actionLabel: hasQr ? 'Ouvrir Pointer' : null,
          onAction: () => onNavigateSpace?.('mod_qrcode', 'pointer'),
        },
        {
          title: '2. Pointer sur site ou sur borne',
          desc: 'Scannez le QR Code du site depuis votre téléphone, ou présentez votre badge/empreinte sur la borne.',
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
  s = useThemeStyles(makeSForTheme);

  const ctx = useAuth();
  const { user } = ctx;
  const [loaded, setLoaded] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let active = true;
    hasDismissedRoleGuide(user?.id).then((val) => {
      if (!active) return;
      setDismissed(val);
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, [user?.id, guideVersion]);

  const config = useMemo(
    () => buildGuideConfig(user?.role, ctx, { onNavigateSpace, onInstallTerminal }),
    [user?.role, ctx, onNavigateSpace, onInstallTerminal]
  );

  if (!config || !loaded) return null;

  const handleDismiss = async () => {
    setDismissed(true);
    await dismissRoleGuide(user?.id);
  };

  const handleReopen = async () => {
    setDismissed(false);
    await reopenRoleGuide(user?.id);
  };

  if (dismissed) {
    return (
      <TouchableOpacity style={s.reopenBar} activeOpacity={0.8} onPress={handleReopen}>
        <View style={s.reopenLeft}>
          <Ionicons name="refresh-outline" size={15} color={colors.primary} />
          <Text style={s.reopenText}>Afficher le guide de prise en main</Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={colors.primary} />
      </TouchableOpacity>
    );
  }

  return (
    <Card style={s.card}>
      <View style={s.header}>
        <View style={[s.iconBox, { backgroundColor: config.accentSoft }]}>
          <Ionicons name={config.icon} size={18} color={config.accent} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.title}>{config.title}</Text>
          <Text style={s.subtitle}>{config.subtitle}</Text>
        </View>
        <TouchableOpacity style={s.hideBtn} onPress={handleDismiss}>
          <Ionicons name="close" size={13} color={colors.textMuted} />
          <Text style={s.hideText}>Masquer</Text>
        </TouchableOpacity>
      </View>

      <View style={{ gap: 8 }}>
        {config.steps.map((step, idx) => (
          <View key={idx} style={s.stepRow}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.stepTitle}>{step.title}</Text>
              <Text style={s.stepDesc}>{step.desc}</Text>
            </View>
            {step.actionLabel && (
              <TouchableOpacity
                style={[s.actionBtn, { backgroundColor: config.accent }]}
                onPress={step.onAction}
              >
                <Text style={s.actionText}>{step.actionLabel}</Text>
              </TouchableOpacity>
            )}
          </View>
        ))}
      </View>
    </Card>
  );
}

const makeSForTheme = () => StyleSheet.create({
  reopenBar: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  reopenLeft: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  reopenText: { fontSize: 12.5, fontWeight: '600', color: colors.primary },
  card: {
    marginTop: 12,
    marginBottom: 0,
    borderColor: colors.infoBorder,
    backgroundColor: colors.card,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 12,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  title: { fontSize: 14.5, fontWeight: '700', color: colors.text },
  subtitle: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  hideBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.surfaceMuted,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    flexShrink: 0,
  },
  hideText: { fontSize: 11.5, fontWeight: '600', color: colors.textMuted },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
  },
  stepTitle: { fontSize: 13, fontWeight: '700', color: colors.text },
  stepDesc: { fontSize: 11.5, color: colors.textMuted, marginTop: 2 },
  actionBtn: {
    borderRadius: 7,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexShrink: 0,
  },
  actionText: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '700' },
});
let s = makeSForTheme();
