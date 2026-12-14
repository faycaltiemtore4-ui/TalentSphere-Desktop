import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import SignaturePad, { SignaturePreview } from './ui/SignaturePad';
import Badge from './ui/Badge';
import Button from './ui/Button';
import {
  CLAUSES_VERSION,
  EMPLOYEE_CONSENT_CLAUSES,
  fetchEmployeeConsent,
  saveEmployeeConsent,
  syncPendingComplianceRecords,
  exportEmployeeConsentPDF,
  printEmployeeConsent,
} from '../utils/complianceStore';
import { colors } from '../theme/colors';
import { radius } from '../theme/spacing';
import { useThemeStyles } from '../theme/useThemeStyles';

export default function EmployeeConsentModal({ visible, user, entLabel = '', onClose, onSigned }) {
  s = useThemeStyles(makeSForTheme);
  const defaultName = [user?.employe_prenom, user?.employe_nom].filter(Boolean).join(' ') || '';

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [scrollEnabled, setScrollEnabled] = useState(true);
  const [record, setRecord] = useState(null);
  const [editing, setEditing] = useState(false);
  const [fullName, setFullName] = useState(defaultName);
  const [accepted, setAccepted] = useState(false);
  const [sigState, setSigState] = useState({ hasSignature: false, strokes: [], width: 320, height: 160, svgMarkup: '' });

  useEffect(() => {
    if (!visible) return;
    let active = true;
    setLoading(true);
    setScrollEnabled(true);
    syncPendingComplianceRecords(user)
      .catch(() => {})
      .then(() => fetchEmployeeConsent(user))
      .then((res) => {
        if (!active) return;
        setRecord(res);
        setEditing(!res);
        setFullName(res?.nom_complet || defaultName);
        setAccepted(false);
        setSigState({ hasSignature: false, strokes: [], width: 320, height: 160, svgMarkup: '' });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [visible, user, defaultName]);

  const canSubmit = Boolean(fullName.trim() && accepted && sigState.hasSignature && !saving);

  const handleSubmit = async () => {
    if (!fullName.trim()) {
      return Alert.alert('Champ requis', 'Veuillez saisir votre nom complet.');
    }
    if (!accepted) {
      return Alert.alert('Confirmation requise', 'Veuillez cocher la case de consentement.');
    }
    if (!sigState.hasSignature) {
      return Alert.alert('Signature requise', 'Veuillez signer avec le doigt dans le cadre blanc.');
    }

    setSaving(true);
    try {
      const { record: saved, synced } = await saveEmployeeConsent(user, {
        nom_complet: fullName.trim(),
        entreprise_nom: entLabel || user?.entreprise_nom || '',
        signature: sigState,
      });
      setRecord(saved);
      setEditing(false);
      onSigned?.(saved);
      Alert.alert(
        'Consentement signé',
        synced
          ? 'Votre consentement a été enregistré sur le serveur.'
          : 'Votre consentement signé a été sauvegardé sur cet appareil.'
      );
    } catch (err) {
      Alert.alert('Erreur', err.message || 'Impossible de sauvegarder le consentement.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={s.backdrop}>
          <View style={s.sheet}>
            <View style={s.header}>
              <View style={s.titleRow}>
                <Ionicons name="document-text-outline" size={20} color={colors.primary} />
                <Text style={s.title}>Consentement & Signature</Text>
              </View>
              <TouchableOpacity onPress={onClose} style={{ padding: 4 }}>
                <Ionicons name="close" size={22} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            <ScrollView
              scrollEnabled={scrollEnabled}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: 16 }}
            >
              {loading ? (
                <View style={{ paddingVertical: 32, alignItems: 'center' }}>
                  <ActivityIndicator size="large" color={colors.primary} />
                </View>
              ) : record && !editing ? (
                <View>
                  <View style={s.signedCard}>
                    <View style={s.signedTop}>
                      <Text style={s.signedTitle}>Consentement validé et signé</Text>
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        <Badge
                          label={record.synced === false ? 'En attente' : 'Serveur'}
                          tone={record.synced === false ? 'warning' : 'info'}
                        />
                        <Badge label="Signé" tone="success" />
                      </View>
                    </View>
                    <Text style={s.signedMeta}>Signataire : {record.nom_complet}</Text>
                    <Text style={s.signedDate}>
                      Date : {record.signed_at ? new Date(record.signed_at).toLocaleString('fr-FR') : '—'} • v{record.clauses_version || CLAUSES_VERSION}
                    </Text>
                    {!!record.integrity_hash && (
                      <Text style={[s.signedDate, { fontSize: 11 }]} numberOfLines={1}>
                        SHA-256 : {String(record.integrity_hash).slice(0, 20)}…
                      </Text>
                    )}
                  </View>

                  <Text style={s.label}>Signature enregistrée</Text>
                  <SignaturePreview signature={record.signature} height={130} />

                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
                    <Button
                      title="Télécharger PDF"
                      style={{ flex: 1 }}
                      onPress={() => exportEmployeeConsentPDF(record)}
                    />
                    <Button
                      title="Imprimer"
                      variant="secondary"
                      style={{ flex: 1 }}
                      onPress={() => printEmployeeConsent(record)}
                    />
                  </View>
                  <Button
                    title="Mettre à jour / Re-signer"
                    variant="secondary"
                    style={{ marginTop: 8 }}
                    onPress={() => {
                      setEditing(true);
                      setAccepted(false);
                      setSigState({ hasSignature: false, strokes: [], width: 320, height: 160, svgMarkup: '' });
                    }}
                  />
                </View>
              ) : (
                <View>
                  <Text style={s.intro}>
                    Veuillez lire les conditions suivantes relatives au suivi des présences et au pointage :
                  </Text>

                  {EMPLOYEE_CONSENT_CLAUSES.map((clause, idx) => (
                    <View key={clause.id} style={s.clauseCard}>
                      <Text style={s.clauseTitle}>
                        {idx + 1}. {clause.title}
                      </Text>
                      <Text style={s.clauseBody}>{clause.body}</Text>
                    </View>
                  ))}

                  <TouchableOpacity
                    style={[s.checkCard, accepted && s.checkCardActive]}
                    onPress={() => setAccepted((v) => !v)}
                    activeOpacity={0.8}
                  >
                    <Ionicons
                      name={accepted ? 'checkbox' : 'square-outline'}
                      size={22}
                      color={accepted ? colors.primary : colors.textMuted}
                    />
                    <Text style={s.checkLabel}>
                      Je confirme avoir lu et j&apos;accepte librement ces conditions pour le suivi de présence et la vérification sur site.
                    </Text>
                  </TouchableOpacity>

                  <Text style={s.label}>Nom et prénom du signataire *</Text>
                  <TextInput
                    style={s.input}
                    placeholder="Ex : Moussa Diallo"
                    placeholderTextColor={colors.textMuted}
                    value={fullName}
                    onChangeText={setFullName}
                  />

                  <Text style={s.label}>Signature électronique *</Text>
                  <SignaturePad
                    onChange={setSigState}
                    onScrollEnabledChange={setScrollEnabled}
                    disabled={saving}
                    height={165}
                  />

                  <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
                    {record && (
                      <Button
                        title="Annuler"
                        variant="secondary"
                        style={{ flex: 1 }}
                        onPress={() => setEditing(false)}
                      />
                    )}
                    <Button
                      title="Valider & signer"
                      loading={saving}
                      disabled={!canSubmit}
                      style={{ flex: 2, backgroundColor: canSubmit ? colors.success : colors.border }}
                      onPress={handleSubmit}
                    />
                  </View>
                </View>
              )}
            </ScrollView>
          </View>
        </View>
      </KeyboardAvoidingView>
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
      maxHeight: '92%',
    },
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 12,
    },
    titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
    title: { fontSize: 18, fontWeight: '700', color: colors.text, flexShrink: 1 },
    intro: { fontSize: 13, color: colors.textMuted, marginBottom: 10, lineHeight: 19 },
    clauseCard: {
      backgroundColor: colors.surfaceMuted,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      padding: 10,
      marginBottom: 8,
    },
    clauseTitle: { fontSize: 13, fontWeight: '700', color: colors.text },
    clauseBody: { fontSize: 12, color: colors.textMuted, marginTop: 3, lineHeight: 17 },
    checkCard: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 10,
      padding: 12,
      borderRadius: radius.md,
      borderWidth: 1.5,
      borderColor: colors.border,
      backgroundColor: colors.card,
      marginTop: 4,
      marginBottom: 12,
    },
    checkCardActive: {
      borderColor: colors.primary,
      backgroundColor: colors.accentSurface,
    },
    checkLabel: { flex: 1, fontSize: 12.5, fontWeight: '600', color: colors.text, lineHeight: 18 },
    label: { fontSize: 12.5, fontWeight: '700', color: colors.textMuted, marginBottom: 5 },
    input: {
      backgroundColor: colors.surfaceMuted,
      color: colors.text,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      padding: 11,
      fontSize: 14,
      marginBottom: 12,
    },
    signedCard: {
      backgroundColor: colors.successSoft,
      borderWidth: 1,
      borderColor: colors.successBorder,
      borderRadius: radius.md,
      padding: 12,
      marginBottom: 14,
    },
    signedTop: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 8,
    },
    signedTitle: { fontSize: 14, fontWeight: '700', color: colors.successText },
    signedMeta: { fontSize: 13, color: colors.successText, marginTop: 6, fontWeight: '600' },
    signedDate: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  });
let s = makeSForTheme();
