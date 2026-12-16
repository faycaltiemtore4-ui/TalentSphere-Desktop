import React, { useState, useEffect, useMemo } from 'react';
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
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../hooks/useAuth';
import { ROLES, ROLE_LABELS } from '../config/roles';
import { useEntreprises } from '../features/entreprises/hooks';
import { pointeusesApi } from '../features/pointeuses/api';
import SearchableEnterpriseSelect from './ui/SearchableEnterpriseSelect';
import SignaturePad, { SignaturePreview } from './ui/SignaturePad';
import Badge from './ui/Badge';
import Button from './ui/Button';
import {
  CHECKLIST_VERSION,
  INSTALLATION_CHECKLIST_ITEMS,
  fetchInstallationCriteria,
  fetchInstallationPvs,
  saveInstallationPv,
  syncPendingComplianceRecords,
  exportInstallationPvPDF,
  printInstallationPv,
} from '../utils/complianceStore';
import { colors } from '../theme/colors';
import { radius } from '../theme/spacing';
import { useThemeStyles } from '../theme/useThemeStyles';

export default function InstallationPvModal({
  visible,
  onClose,
  initialEntrepriseId = '',
  initialSiteId = '',
  initialSiteNom = '',
  initialSerial = '',
  onSaved,
}) {
  const s = useThemeStyles(makeSForTheme);
  const { user } = useAuth();
  const canAccess = user?.role === ROLES.SUPERADMIN || user?.role === ROLES.TECHNICIEN;

  const [tab, setTab] = useState('new');
  const [scrollEnabled, setScrollEnabled] = useState(true);
  const [entId, setEntId] = useState(initialEntrepriseId ? String(initialEntrepriseId) : '');
  const [siteId, setSiteId] = useState(initialSiteId ? String(initialSiteId) : '');
  const [siteNomManual, setSiteNomManual] = useState(initialSiteNom || '');
  const [serial, setSerial] = useState(initialSerial || '');
  const [clientNom, setClientNom] = useState('');
  const [clientFonction, setClientFonction] = useState("Gérant / Chef d'entreprise");
  const [commentaires, setCommentaires] = useState('');
  const [checklist, setChecklist] = useState(() =>
    Object.fromEntries(INSTALLATION_CHECKLIST_ITEMS.map((i) => [i.id, false]))
  );
  const [sigState, setSigState] = useState({ hasSignature: false, strokes: [], width: 320, height: 155, svgMarkup: '' });
  const [saving, setSaving] = useState(false);
  const [lastSavedPv, setLastSavedPv] = useState(null);
  const [pvList, setPvList] = useState([]);
  const [loadingList, setLoadingList] = useState(false);

  const entreprisesQuery = useEntreprises();
  const entreprises = useMemo(() => entreprisesQuery.data || [], [entreprisesQuery.data]);

  const criteriaQuery = useQuery({
    queryKey: ['installation-criteres'],
    queryFn: fetchInstallationCriteria,
    enabled: Boolean(visible && canAccess),
    retry: false,
  });
  const checklistItems = useMemo(
    () => (Array.isArray(criteriaQuery.data) && criteriaQuery.data.length > 0 ? criteriaQuery.data : INSTALLATION_CHECKLIST_ITEMS),
    [criteriaQuery.data]
  );

  const sitesQuery = useQuery({
    queryKey: ['pv-sites', entId],
    queryFn: () => pointeusesApi.sitesForEntreprise(entId).catch(() => []),
    enabled: Boolean(visible && entId),
    retry: false,
  });
  const sites = useMemo(() => sitesQuery.data || [], [sitesQuery.data]);

  useEffect(() => {
    if (!visible) return;
    setTab('new');
    setScrollEnabled(true);
    setLastSavedPv(null);
    setEntId(initialEntrepriseId ? String(initialEntrepriseId) : '');
    setSiteId(initialSiteId ? String(initialSiteId) : '');
    setSiteNomManual(initialSiteNom || '');
    setSerial(initialSerial || '');
    setClientNom('');
    setClientFonction("Gérant / Chef d'entreprise");
    setCommentaires('');
    setChecklist(Object.fromEntries(INSTALLATION_CHECKLIST_ITEMS.map((i) => [i.id, false])));
    setSigState({ hasSignature: false, strokes: [], width: 320, height: 155, svgMarkup: '' });
  }, [visible, initialEntrepriseId, initialSiteId, initialSiteNom, initialSerial]);

  useEffect(() => {
    if (!visible || !canAccess) return;
    let active = true;
    setLoadingList(true);
    syncPendingComplianceRecords(user)
      .catch(() => {})
      .then(() => fetchInstallationPvs(entId || ''))
      .then((list) => {
        if (active) setPvList(list);
      })
      .finally(() => {
        if (active) setLoadingList(false);
      });
    return () => {
      active = false;
    };
  }, [visible, canAccess, entId]);

  if (!canAccess) return null;

  const selectedEnt = entreprises.find((e) => String(e.id) === String(entId));
  const selectedSite = sites.find((sItem) => String(sItem.id) === String(siteId));
  const checkedCount = checklistItems.filter((i) => Boolean(checklist[i.id])).length;
  const requiredMissing = checklistItems.some((i) => i.required && !checklist[i.id]);

  const toggleItem = (id) => {
    setChecklist((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const checkAll = () => {
    setChecklist(Object.fromEntries(checklistItems.map((i) => [i.id, true])));
  };

  const handleSave = async () => {
    if (!entId && !selectedEnt) {
      return Alert.alert('Champ requis', "Veuillez sélectionner l'entreprise cliente.");
    }
    if (requiredMissing) {
      return Alert.alert(
        'Vérifications incomplètes',
        'Veuillez faire cocher au minimum les vérifications essentielles marquées (*).'
      );
    }
    if (!clientNom.trim()) {
      return Alert.alert(
        'Signataire manquant',
        "Veuillez saisir le nom du gérant / chef d'entreprise signataire."
      );
    }
    if (!sigState.hasSignature) {
      return Alert.alert(
        'Signature requise',
        "Veuillez faire signer le gérant / chef d'entreprise dans le cadre blanc."
      );
    }

    setSaving(true);
    try {
      const installateurNom =
        [user?.employe_prenom, user?.employe_nom].filter(Boolean).join(' ') || user?.email || 'Technicien';
      const { record, synced } = await saveInstallationPv({
        entreprise_id: entId || selectedEnt?.id || null,
        entreprise_nom: selectedEnt?.nom || '',
        site_id: siteId || selectedSite?.id || null,
        site_nom: selectedSite?.nom || siteNomManual || 'Site principal',
        equipement_serial: serial.trim(),
        installateur_nom: installateurNom,
        installateur_role: ROLE_LABELS[user?.role] || user?.role,
        client_nom: clientNom.trim(),
        client_fonction: clientFonction.trim() || "Gérant / Chef d'entreprise",
        checklist,
        commentaires: commentaires.trim(),
        signature: sigState,
      });
      setLastSavedPv(record);
      setPvList((prev) => [record, ...prev.filter((p) => String(p.id) !== String(record.id))]);
      onSaved?.(record);
      Alert.alert(
        'PV enregistré',
        synced
          ? "Le PV d'installation a été signé et transmis au serveur."
          : "Le PV d'installation signé a été enregistré localement."
      );
    } catch (err) {
      Alert.alert('Erreur', err.message || "Erreur lors de l'enregistrement du PV.");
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
                <Ionicons name="clipboard-outline" size={20} color={colors.primary} />
                <Text style={s.title}>PV & Recette client</Text>
              </View>
              <TouchableOpacity onPress={onClose} style={{ padding: 4 }}>
                <Ionicons name="close" size={22} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            <View style={s.tabsRow}>
              <TouchableOpacity
                style={[s.tabBtn, tab === 'new' && s.tabBtnActive]}
                onPress={() => setTab('new')}
              >
                <Text style={[s.tabText, tab === 'new' && s.tabTextActive]}>Nouveau PV</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.tabBtn, tab === 'history' && s.tabBtnActive]}
                onPress={() => setTab('history')}
              >
                <Text style={[s.tabText, tab === 'history' && s.tabTextActive]}>
                  Historique ({pvList.length})
                </Text>
              </TouchableOpacity>
            </View>

            <ScrollView
              scrollEnabled={scrollEnabled}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: 20 }}
            >
              {tab === 'history' ? (
                loadingList ? (
                  <View style={{ paddingVertical: 30, alignItems: 'center' }}>
                    <ActivityIndicator size="large" color={colors.primary} />
                  </View>
                ) : pvList.length === 0 ? (
                  <View style={s.emptyBox}>
                    <Text style={s.emptyText}>Aucun PV enregistré pour cette sélection.</Text>
                  </View>
                ) : (
                  pvList.map((pv) => {
                    const okCount = checklistItems.filter((i) => Boolean(pv.checklist?.[i.id])).length;
                    return (
                      <View key={pv.id} style={s.histCard}>
                        <View style={s.histTop}>
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={s.histTitle}>
                              {pv.entreprise_nom || 'Entreprise'} — {pv.site_nom || 'Site'}
                            </Text>
                            <Text style={s.histMeta}>
                              Par {pv.client_nom} ({pv.client_fonction || 'Gérant'})
                            </Text>
                            <Text style={s.histMeta}>
                              {pv.signed_at ? new Date(pv.signed_at).toLocaleString('fr-FR') : '—'}
                            </Text>
                            {!!pv.equipement_serial && (
                              <Text style={[s.histMeta, { color: colors.primary, fontWeight: '600' }]}>
                                Équipement : {pv.equipement_serial}
                              </Text>
                            )}
                            {!!pv.integrity_hash && (
                              <Text style={[s.histMeta, { fontSize: 11 }]} numberOfLines={1}>
                                SHA-256 : {String(pv.integrity_hash).slice(0, 18)}… (v{pv.checklist_version || CHECKLIST_VERSION})
                              </Text>
                            )}
                          </View>
                          <View style={{ alignItems: 'flex-end', gap: 4 }}>
                            <Badge
                              label={`${okCount}/${checklistItems.length}`}
                              tone={okCount === checklistItems.length ? 'success' : 'info'}
                            />
                            <Badge
                              label={pv.synced === false ? 'En attente' : 'Serveur'}
                              tone={pv.synced === false ? 'warning' : 'success'}
                            />
                          </View>
                        </View>
                        {!!pv.commentaires && (
                          <Text style={s.histComment}>« {pv.commentaires} »</Text>
                        )}
                        {pv.signature && (
                          <View style={{ marginTop: 8 }}>
                            <SignaturePreview signature={pv.signature} height={88} />
                          </View>
                        )}
                        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                          <Button
                            title="Télécharger PDF"
                            variant="secondary"
                            style={{ flex: 1 }}
                            onPress={() => exportInstallationPvPDF(pv)}
                          />
                          <Button
                            title="Imprimer"
                            variant="secondary"
                            style={{ flex: 1 }}
                            onPress={() => printInstallationPv(pv)}
                          />
                        </View>
                      </View>
                    );
                  })
                )
              ) : lastSavedPv ? (
                <View>
                  <View style={s.savedBox}>
                    <Text style={s.savedTitle}>PV de réception validé et signé</Text>
                    <Text style={s.savedMeta}>
                      {lastSavedPv.entreprise_nom} • {lastSavedPv.site_nom}
                    </Text>
                    <Text style={s.savedMeta}>
                      Signé par {lastSavedPv.client_nom} ({checkedCount}/{checklistItems.length} validés)
                    </Text>
                    {!!lastSavedPv.integrity_hash && (
                      <Text style={[s.savedMeta, { fontSize: 11 }]} numberOfLines={1}>
                        SHA-256 : {String(lastSavedPv.integrity_hash).slice(0, 20)}…
                      </Text>
                    )}
                  </View>

                  <SignaturePreview signature={lastSavedPv.signature} height={125} />

                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
                    <Button
                      title="Télécharger PDF"
                      style={{ flex: 1 }}
                      onPress={() => exportInstallationPvPDF(lastSavedPv)}
                    />
                    <Button
                      title="Imprimer"
                      variant="secondary"
                      style={{ flex: 1 }}
                      onPress={() => printInstallationPv(lastSavedPv)}
                    />
                  </View>
                  <Button
                    title="Remplir un autre PV"
                    variant="secondary"
                    style={{ marginTop: 8 }}
                    onPress={() => {
                      setLastSavedPv(null);
                      setSigState({ hasSignature: false, strokes: [], width: 320, height: 155, svgMarkup: '' });
                      setClientNom('');
                      setCommentaires('');
                      setChecklist(Object.fromEntries(checklistItems.map((i) => [i.id, false])));
                    }}
                  />
                </View>
              ) : (
                <View>
                  <Text style={s.intro}>
                    À remplir avec le gérant ou chef d&apos;entreprise à la fin de l&apos;installation pour attester du bon fonctionnement devant lui et de la formation.
                  </Text>

                  <Text style={s.label}>Entreprise cliente *</Text>
                  <SearchableEnterpriseSelect
                    entreprises={entreprises}
                    value={entId}
                    allowAll={false}
                    placeholder="Choisir une entreprise..."
                    onChange={(val) => {
                      setEntId(val);
                      setSiteId('');
                    }}
                    style={{ marginBottom: 10 }}
                  />

                  <Text style={s.label}>Site concerné</Text>
                  {sites.length > 0 ? (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10, flexGrow: 0 }}>
                      <TouchableOpacity
                        style={[s.chip, !siteId && s.chipActive]}
                        onPress={() => setSiteId('')}
                      >
                        <Text style={[s.chipText, !siteId && s.chipTextActive]}>Site principal</Text>
                      </TouchableOpacity>
                      {sites.map((st) => (
                        <TouchableOpacity
                          key={st.id}
                          style={[s.chip, String(siteId) === String(st.id) && s.chipActive]}
                          onPress={() => setSiteId(String(st.id))}
                        >
                          <Text style={[s.chipText, String(siteId) === String(st.id) && s.chipTextActive]}>
                            {st.nom}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  ) : (
                    <TextInput
                      style={s.input}
                      placeholder="Nom du site"
                      placeholderTextColor={colors.textMuted}
                      value={siteNomManual}
                      onChangeText={setSiteNomManual}
                    />
                  )}

                  <Text style={s.label}>Code BIOS / Équipement (facultatif)</Text>
                  <TextInput
                    style={s.input}
                    placeholder="Ex : BIOS-XXXXXX"
                    placeholderTextColor={colors.textMuted}
                    value={serial}
                    onChangeText={setSerial}
                  />

                  <View style={s.checkHeader}>
                    <Text style={s.checkHeading}>
                      Cases cochées par le client ({checkedCount}/{checklistItems.length})
                    </Text>
                    <TouchableOpacity style={s.checkAllBtn} onPress={checkAll}>
                      <Text style={s.checkAllText}>Tout cocher</Text>
                    </TouchableOpacity>
                  </View>

                  {checklistItems.map((item) => {
                    const checked = Boolean(checklist[item.id]);
                    return (
                      <TouchableOpacity
                        key={item.id}
                        style={[s.checkRow, checked && s.checkRowActive]}
                        onPress={() => toggleItem(item.id)}
                        activeOpacity={0.8}
                      >
                        <Ionicons
                          name={checked ? 'checkbox' : 'square-outline'}
                          size={20}
                          color={checked ? colors.primary : colors.textMuted}
                        />
                        <Text style={[s.checkText, checked && { fontWeight: '600' }]}>
                          {item.label}
                          {item.required ? ' *' : ''}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}

                  <Text style={[s.label, { marginTop: 8 }]}>Nom du gérant / chef d&apos;entreprise *</Text>
                  <TextInput
                    style={s.input}
                    placeholder="Ex : Ibrahim Koné"
                    placeholderTextColor={colors.textMuted}
                    value={clientNom}
                    onChangeText={setClientNom}
                  />

                  <Text style={s.label}>Fonction</Text>
                  <TextInput
                    style={s.input}
                    placeholder="Gérant / Directeur"
                    placeholderTextColor={colors.textMuted}
                    value={clientFonction}
                    onChangeText={setClientFonction}
                  />

                  <Text style={s.label}>Observations / remarques</Text>
                  <TextInput
                    style={[s.input, { minHeight: 68, textAlignVertical: 'top' }]}
                    placeholder="Ex : Matériel testé devant le gérant, équipe formée..."
                    placeholderTextColor={colors.textMuted}
                    multiline
                    value={commentaires}
                    onChangeText={setCommentaires}
                  />

                  <Text style={s.label}>Signature du gérant / chef d&apos;entreprise *</Text>
                  <SignaturePad
                    onChange={setSigState}
                    onScrollEnabledChange={setScrollEnabled}
                    disabled={saving}
                    height={160}
                    placeholder="Faire signer le gérant ici avec le doigt"
                  />

                  <Button
                    title="Enregistrer & valider le PV"
                    loading={saving}
                    style={{ marginTop: 14, backgroundColor: colors.success }}
                    onPress={handleSave}
                  />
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
      maxHeight: '93%',
    },
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 12,
    },
    titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
    title: { fontSize: 18, fontWeight: '700', color: colors.text, flexShrink: 1 },
    tabsRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
    tabBtn: {
      flex: 1,
      paddingVertical: 9,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
    },
    tabBtnActive: { backgroundColor: colors.primary, borderColor: colors.primary },
    tabText: { fontSize: 13, fontWeight: '700', color: colors.text },
    tabTextActive: { color: '#fff' },
    intro: { fontSize: 12.5, color: colors.textMuted, marginBottom: 12, lineHeight: 18 },
    label: { fontSize: 12, fontWeight: '700', color: colors.textMuted, marginBottom: 4 },
    input: {
      backgroundColor: colors.surfaceMuted,
      color: colors.text,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      padding: 10,
      fontSize: 14,
      marginBottom: 10,
    },
    chip: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radius.sm,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      marginRight: 6,
    },
    chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
    chipText: { fontSize: 12, fontWeight: '600', color: colors.text },
    chipTextActive: { color: '#fff' },
    checkHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 8,
      gap: 8,
    },
    checkHeading: { fontSize: 13, fontWeight: '700', color: colors.text, flex: 1 },
    checkAllBtn: {
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
    },
    checkAllText: { fontSize: 11.5, fontWeight: '700', color: colors.primary },
    checkRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 9,
      padding: 10,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      marginBottom: 7,
    },
    checkRowActive: { borderColor: colors.primary, backgroundColor: colors.accentSurface },
    checkText: { flex: 1, fontSize: 12.5, color: colors.text, lineHeight: 18 },
    emptyBox: {
      padding: 24,
      borderRadius: radius.md,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: colors.border,
      alignItems: 'center',
    },
    emptyText: { fontSize: 13, color: colors.textMuted, textAlign: 'center' },
    histCard: {
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      borderRadius: radius.md,
      padding: 12,
      marginBottom: 10,
    },
    histTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
    histTitle: { fontSize: 14, fontWeight: '700', color: colors.text },
    histMeta: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
    histComment: { fontSize: 12, color: colors.textMuted, fontStyle: 'italic', marginTop: 6 },
    savedBox: {
      backgroundColor: colors.successSoft,
      borderWidth: 1,
      borderColor: colors.successBorder,
      borderRadius: radius.md,
      padding: 12,
      marginBottom: 14,
    },
    savedTitle: { fontSize: 14.5, fontWeight: '700', color: colors.successText },
    savedMeta: { fontSize: 12.5, color: colors.textMuted, marginTop: 3 },
  });
