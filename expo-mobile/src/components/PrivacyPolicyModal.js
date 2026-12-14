import React from 'react';
import {
  Modal,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Button from './ui/Button';
import { colors } from '../theme/colors';
import { radius } from '../theme/spacing';
import { useThemeStyles } from '../theme/useThemeStyles';

const PRIVACY_SECTIONS = [
  {
    title: '1. Données collectées par TalentSphere',
    body: "Dans le cadre du suivi des présences en entreprise, l'application traite uniquement les données nécessaires : identité professionnelle (nom, prénom, matricule, poste), horaires et pointages (entrées, sorties, retards, justifications), identifiant technique de l'appareil mobile enrôlé, position GPS ponctuelle au seul moment du scan QR sur site, et, lorsque le module matériel est activé, numéro de badge RFID ou gabarit biométrique chiffré sur borne.",
  },
  {
    title: '2. Utilisation de la géolocalisation et de la caméra',
    body: "La caméra est utilisée uniquement pour lire les QR Codes d'enrôlement et de site. La localisation GPS est relevée une seule fois lors de la validation d'un pointage QR pour vérifier la présence dans le périmètre autorisé du site. Aucun suivi GPS en arrière-plan n'est effectué.",
  },
  {
    title: '3. Finalité, partage et stockage',
    body: "Vos données servent exclusivement à la gestion des présences, des plannings et de la paie au sein de votre entreprise. Elles ne sont jamais vendues ni utilisées à des fins publicitaires. Les échanges avec le serveur sont chiffrés via HTTPS, et les consentements signés sont scellés par horodatage et empreinte SHA-256.",
  },
  {
    title: '4. Conservation, droits et suppression du compte',
    body: "Les données sont conservées pendant la durée de la relation professionnelle et selon les obligations légales applicables. Vous pouvez demander l'accès, la rectification, la dissociation de votre téléphone ou la suppression de votre compte directement depuis l'onglet Compte (« Demander la suppression de mon compte ») ou auprès de votre direction RH.",
  },
];

export default function PrivacyPolicyModal({ visible, onClose }) {
  s = useThemeStyles(makeSForTheme);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={s.backdrop}>
        <View style={s.sheet}>
          <View style={s.header}>
            <View style={s.titleRow}>
              <Ionicons name="shield-checkmark-outline" size={20} color={colors.primary} />
              <Text style={s.title}>Confidentialité & données</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={{ padding: 4 }}>
              <Ionicons name="close" size={22} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          <Text style={s.updated}>Mise à jour : décembre 2026 • TalentSphere</Text>

          <ScrollView contentContainerStyle={{ paddingBottom: 14 }}>
            {PRIVACY_SECTIONS.map((sec) => (
              <View key={sec.title} style={s.card}>
                <Text style={s.secTitle}>{sec.title}</Text>
                <Text style={s.secBody}>{sec.body}</Text>
              </View>
            ))}
          </ScrollView>

          <Button title="Fermer" onPress={onClose} style={{ marginTop: 8 }} />
        </View>
      </View>
    </Modal>
  );
}

const makeSForTheme = () =>
  StyleSheet.create({
    backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
    sheet: {
      backgroundColor: colors.card,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      padding: 20,
      paddingBottom: Platform.OS === 'android' ? 28 : 20,
      maxHeight: '90%',
    },
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 8,
    },
    titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
    title: { fontSize: 17.5, fontWeight: '700', color: colors.text, flexShrink: 1 },
    updated: { fontSize: 12, color: colors.textMuted, marginBottom: 12 },
    card: {
      backgroundColor: colors.surfaceMuted,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      padding: 11,
      marginBottom: 9,
    },
    secTitle: { fontSize: 13.5, fontWeight: '700', color: colors.text },
    secBody: { fontSize: 12.5, color: colors.textMuted, marginTop: 4, lineHeight: 18 },
  });
let s = makeSForTheme();
