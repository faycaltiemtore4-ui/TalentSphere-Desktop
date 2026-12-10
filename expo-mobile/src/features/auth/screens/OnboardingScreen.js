import React, { useState } from 'react';
import {
  SafeAreaView,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Platform,
  StatusBar,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../../theme/colors';
import { spacing, radius } from '../../../theme/spacing';
import { useThemeStyles } from '../../../theme/useThemeStyles';

const getSlides = () => [
  {
    id: 'platform',
    badge: 'Première installation',
    tabLabel: 'Vue globale',
    title: 'Bienvenue sur TalentSphere',
    subtitle:
      'Votre plateforme centralisée pour le pointage multi-sites, le déploiement des terminaux et le suivi des présences en temps réel.',
    accent: colors.primary,
    accentSoft: colors.accentSurface,
    icon: 'shield-checkmark-outline',
    highlights: [
      {
        icon: 'finger-print-outline',
        label: 'Biométrie ESP32',
        desc: 'Enrôlement d’empreintes à distance et remontée automatique en direct.',
      },
      {
        icon: 'qr-code-outline',
        label: 'QR Code Mobile',
        desc: 'Pointage mobile rapide par scan QR Code sur site, avec file d’attente hors ligne.',
      },
      {
        icon: 'card-outline',
        label: 'RFID & Badges',
        desc: 'Capture de badges en direct, gestion des statuts et détection d’UID inconnus.',
      },
    ],
  },
  {
    id: 'technicien',
    badge: 'Espace Technicien',
    tabLabel: 'Technicien',
    title: 'Déployez et maintenez le matériel',
    subtitle:
      'Un assistant guidé pas à pas pour installer les pointeuses biométriques et lecteurs RFID sur chaque site client.',
    accent: colors.info,
    accentSoft: colors.infoSoft,
    icon: 'construct-outline',
    highlights: [
      {
        icon: 'checkmark-circle-outline',
        label: 'Assistant BIOS & Appairage',
        desc: 'Générez les codes BIOS, reliez les bornes aux sites et attribuez les modules.',
      },
      {
        icon: 'checkmark-circle-outline',
        label: 'Supervision réseau en direct',
        desc: 'Visualisez l’état en ligne/hors ligne, le signal Wi-Fi (RSSI) et la file locale.',
      },
      {
        icon: 'checkmark-circle-outline',
        label: 'Périmètre multi-entreprises',
        desc: 'Intervenez uniquement sur les entreprises clientes qui vous sont confiées.',
      },
    ],
  },
  {
    id: 'admin',
    badge: 'Espace Admin / Gérant & RH',
    tabLabel: 'Admin / RH',
    title: 'Pilotez vos équipes et vos présences',
    subtitle:
      'Configurez vos sites, enrôlez vos collaborateurs et exploitez des feuilles de présence fiables au quotidien.',
    accent: colors.violet,
    accentSoft: colors.violetSoft,
    icon: 'business-outline',
    highlights: [
      {
        icon: 'checkmark-circle-outline',
        label: 'Sites GPS, départements & horaires',
        desc: 'Définissez les rayons autorisés, plages horaires et jours fériés par entreprise.',
      },
      {
        icon: 'checkmark-circle-outline',
        label: 'Enrôlement complet des employés',
        desc: 'Empreintes biométriques, QR d’inscription mobile ou badges RFID en quelques secondes.',
      },
      {
        icon: 'checkmark-circle-outline',
        label: 'Alertes & exports PDF / CSV',
        desc: 'Justifiez les retards ou absences et exportez vos rapports consolidés.',
      },
    ],
  },
  {
    id: 'employe',
    badge: 'Espace Employé',
    tabLabel: 'Employé',
    title: 'Pointez simplement depuis votre poste',
    subtitle:
      'Un parcours épuré pour enregistrer vos entrées et sorties en toute sécurité, même lorsque le réseau est faible.',
    accent: colors.teal,
    accentSoft: colors.tealSoft,
    icon: 'phone-portrait-outline',
    highlights: [
      {
        icon: 'checkmark-circle-outline',
        label: 'Liaison rapide du téléphone',
        desc: 'Scannez votre QR Code personnel fourni par les RH pour associer votre appareil.',
      },
      {
        icon: 'checkmark-circle-outline',
        label: 'Scan sur site & contrôle GPS',
        desc: 'Vérification instantanée de la présence dans le périmètre du site.',
      },
      {
        icon: 'checkmark-circle-outline',
        label: 'Continuité hors connexion',
        desc: 'Vos pointages QR restent enregistrés localement et se synchronisent au retour réseau.',
      },
    ],
  },
];

export default function OnboardingScreen({ onFinish }) {
  s = useThemeStyles(makeSForTheme);

  const slides = getSlides();
  const [step, setStep] = useState(0);
  const current = slides[step];
  const isLast = step === slides.length - 1;
  const androidTopInset =
    Platform.OS === 'android' ? Math.max(StatusBar.currentHeight || 0, 24) : 0;

  return (
    <SafeAreaView style={[s.safe, { paddingTop: androidTopInset }]}>
      <View style={s.topBar}>
        <View style={s.brandRow}>
          <View style={s.logoBox}>
            <Text style={s.logoText}>TS</Text>
          </View>
          <View>
            <Text style={s.brandName}>TalentSphere</Text>
            <Text style={s.stepCounter}>
              Étape {step + 1} sur {slides.length}
            </Text>
          </View>
        </View>
        <TouchableOpacity style={s.skipBtn} onPress={onFinish}>
          <Text style={s.skipText}>Passer</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ maxHeight: 42, flexGrow: 0 }}
        contentContainerStyle={s.tabRow}
      >
        {slides.map((sl, idx) => {
          const active = step === idx;
          return (
            <TouchableOpacity
              key={sl.id}
              style={[
                s.tabChip,
                active && { borderColor: current.accent, backgroundColor: current.accentSoft },
              ]}
              onPress={() => setStep(idx)}
            >
              <Text style={[s.tabText, active && { color: current.accent, fontWeight: '700' }]}>
                {sl.tabLabel}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <ScrollView style={s.scroll} contentContainerStyle={s.scrollContent}>
        <View style={[s.heroBox, { backgroundColor: current.accentSoft }]}>
          <View style={s.badgeRow}>
            <Ionicons name={current.icon} size={16} color={current.accent} />
            <Text style={[s.badgeText, { color: current.accent }]}>{current.badge}</Text>
          </View>
          <Text style={s.title}>{current.title}</Text>
          <Text style={s.subtitle}>{current.subtitle}</Text>
        </View>

        <View style={s.list}>
          {current.highlights.map((item, idx) => (
            <View key={idx} style={s.itemCard}>
              <View style={[s.iconCircle, { backgroundColor: current.accentSoft }]}>
                <Ionicons name={item.icon} size={18} color={current.accent} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.itemTitle}>{item.label}</Text>
                <Text style={s.itemDesc}>{item.desc}</Text>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>

      <View style={s.footer}>
        <View style={s.dotsRow}>
          {slides.map((sl, idx) => (
            <TouchableOpacity
              key={sl.id}
              onPress={() => setStep(idx)}
              style={[
                s.dot,
                {
                  width: step === idx ? 22 : 8,
                  backgroundColor: step === idx ? current.accent : colors.border,
                },
              ]}
            />
          ))}
        </View>

        <View style={s.btnRow}>
          {step > 0 && (
            <TouchableOpacity
              style={s.prevBtn}
              onPress={() => setStep((prev) => Math.max(0, prev - 1))}
            >
              <Ionicons name="arrow-back" size={17} color={colors.text} />
              <Text style={s.prevText}>Précédent</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={[s.nextBtn, { backgroundColor: current.accent }]}
            onPress={() => {
              if (isLast) onFinish();
              else setStep((prev) => Math.min(slides.length - 1, prev + 1));
            }}
          >
            <Text style={s.nextText}>
              {isLast ? 'Accéder à la connexion' : 'Suivant'}
            </Text>
            <Ionicons name="arrow-forward" size={17} color="#fff" />
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}

const makeSForTheme = () => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logoBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  brandName: { fontSize: 15, fontWeight: '800', color: colors.text },
  stepCounter: { fontSize: 11.5, color: colors.textMuted },
  skipBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  skipText: { fontSize: 12.5, fontWeight: '600', color: colors.textMuted },
  tabRow: { paddingHorizontal: spacing.md, gap: 6, alignItems: 'center' },
  tabChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  tabText: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
  scroll: { flex: 1 },
  scrollContent: { padding: spacing.md, paddingBottom: 20 },
  heroBox: {
    borderRadius: 14,
    padding: 18,
    marginBottom: 14,
  },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  badgeText: { fontSize: 11.5, fontWeight: '700', textTransform: 'uppercase' },
  title: { fontSize: 22, fontWeight: '800', color: colors.text, marginBottom: 6 },
  subtitle: { fontSize: 13.5, lineHeight: 20, color: colors.textMuted },
  list: { gap: 10 },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 12,
  },
  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  itemTitle: { fontSize: 13.5, fontWeight: '700', color: colors.text },
  itemDesc: { fontSize: 12.5, color: colors.textMuted, marginTop: 2, lineHeight: 18 },
  footer: {
    padding: spacing.md,
    backgroundColor: colors.card,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  dotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    marginBottom: 12,
  },
  dot: { height: 8, borderRadius: 4 },
  btnRow: { flexDirection: 'row', gap: 10 },
  prevBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  prevText: { fontSize: 14, fontWeight: '600', color: colors.text },
  nextBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: radius.md,
  },
  nextText: { color: '#fff', fontSize: 15, fontWeight: '700' },
});
let s = makeSForTheme();
