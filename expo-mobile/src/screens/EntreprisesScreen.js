import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { activerModule } from '../services/entreprises';
import { useCreateEntreprise, useEntreprisesWithModules } from '../features/entreprises/hooks';
import { useAuth } from '../hooks/useAuth';
import { ACCESS, isAllowed } from '../config/access';
import { MODULE_REGISTRY } from '../modules/registry';
import { useScope } from '../context/ScopeContext';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import { notify, markLocalEntityMutation } from '../utils/notifyBus';
import { colors } from '../theme/colors';
import { radius } from '../theme/spacing';
import { useThemeStyles } from '../theme/useThemeStyles';

const MODULE_LABELS = {
  biometrie: 'Biométrie',
  qrcode: 'QR Code',
  rfid: 'RFID',
};

export default function EntreprisesScreen({ navigation }) {
  const styles = useThemeStyles(makeStylesForTheme);

  const qc = useQueryClient();
  const authCtx = useAuth();
  const { token } = authCtx;
  const canCreateEntreprise = isAllowed(ACCESS.creerEntreprise, authCtx);
  const { selectEntreprise } = useScope();
  const entQuery = useEntreprisesWithModules();
  const createMutation = useCreateEntreprise();
  const entreprises = useMemo(() => entQuery.data || [], [entQuery.data]);

  const [search, setSearch] = useState('');
  const [modalVisible, setModalVisible] = useState(false);
  const [nom, setNom] = useState('');
  const [adresse, setAdresse] = useState('');
  const [telephone, setTelephone] = useState('');
  const [contact, setContact] = useState('');
  const [selectedModules, setSelectedModules] = useState([]);
  const [savingAll, setSavingAll] = useState(false);

  const toggleSelectedModule = (code) => {
    setSelectedModules((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const filteredEntreprises = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return entreprises;
    return entreprises.filter((ent) =>
      `${ent.nom || ''} ${ent.adresse || ''} ${ent.telephone || ''} ${ent.contact || ''}`
        .toLowerCase()
        .includes(query)
    );
  }, [entreprises, search]);

  const resetForm = () => {
    setNom('');
    setAdresse('');
    setTelephone('');
    setContact('');
    setSelectedModules([]);
  };

  const handleCreate = async () => {
    const cleanNom = nom.trim();
    if (!cleanNom) {
      Alert.alert('Erreur', 'Le nom de l’entreprise est obligatoire');
      return;
    }
    setSavingAll(true);
    try {
      const created = await createMutation.mutateAsync({
        nom: cleanNom,
        adresse: adresse.trim(),
        telephone: telephone.trim(),
        contact: contact.trim(),
      });
      let activatedCodes = [];
      let failedCodes = [];
      if (created?.id && selectedModules.length > 0) {
        const results = await Promise.allSettled(
          selectedModules.map((code) => activerModule(created.id, code, token))
        );
        results.forEach((res, idx) => {
          const code = selectedModules[idx];
          if (res.status === 'fulfilled') activatedCodes.push(code);
          else failedCodes.push(code);
        });
      }
      if (created?.id) {
        const keyId = String(created.id);
        selectEntreprise(keyId);
        const activeSet = new Set(activatedCodes);
        qc.setQueryData(
          ['entreprise-modules', keyId],
          MODULE_REGISTRY.map((m) => ({
            code: m.code,
            nom: m.label,
            description: m.description,
            active: activeSet.has(m.code),
          }))
        );
        qc.setQueryData(['entreprises'], (old) => {
          const entry = { ...created, modules_actifs: activatedCodes };
          if (!Array.isArray(old)) return [entry];
          const exists = old.some((item) => String(item.id) === keyId);
          return exists
            ? old.map((item) => (String(item.id) === keyId ? { ...item, ...entry } : item))
            : [entry, ...old];
        });
      }
      markLocalEntityMutation('entreprise', created?.id);
      if (failedCodes.length > 0) {
        const failedLabels = failedCodes.map((c) => MODULE_LABELS[c] || c).join(', ');
        notify({
          nature: 'entreprise',
          tone: 'warning',
          title: 'Entreprise créée (activation partielle)',
          message: `Modules non activés : ${failedLabels}`,
        });
        Alert.alert(
          'Activation partielle',
          `Entreprise créée, mais certains modules n’ont pas pu être activés : ${failedLabels}`
        );
      } else {
        notify({
          nature: 'entreprise',
          tone: 'success',
          title: 'Entreprise créée',
          message: cleanNom,
        });
      }
      setModalVisible(false);
      resetForm();
      qc.invalidateQueries({ queryKey: ['entreprises'] });
      qc.invalidateQueries({ queryKey: ['entreprise-modules'] });
      entQuery.refetch();
    } catch (error) {
      const msg = error?.message || 'Erreur lors de la création';
      notify({
        nature: 'entreprise',
        tone: 'error',
        title: 'Échec création entreprise',
        message: msg,
      });
      Alert.alert('Erreur', msg);
    } finally {
      setSavingAll(false);
    }
  };

  if (entQuery.isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Entreprises</Text>
          <Text style={styles.countText}>
            {filteredEntreprises.length} / {entreprises.length} entreprise(s)
          </Text>
        </View>
        {canCreateEntreprise && (
          <TouchableOpacity
            style={styles.addBtn}
            onPress={() => setModalVisible(true)}
            accessibilityRole="button"
            accessibilityLabel="Créer une entreprise"
          >
            <Ionicons name="add" size={24} color="#fff" />
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.searchWrap}>
        <Ionicons name="search-outline" size={16} color={colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder="Rechercher une entreprise..."
          placeholderTextColor={colors.textMuted}
          value={search}
          onChangeText={setSearch}
        />
      </View>

      <FlatList
        data={filteredEntreprises}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={{ paddingBottom: 32 }}
        onRefresh={() => entQuery.refetch()}
        refreshing={entQuery.isRefetching}
        renderItem={({ item }) => {
          const nbSites = item.compteurs?.sites ?? item.nb_sites;
          const nbEmps = item.compteurs?.employes ?? item.nb_employes;
          const nbTerminals = item.compteurs?.pointeuses ?? item.nb_pointeuses;
          const activeMods = Array.isArray(item.modules_actifs) ? item.modules_actifs : [];

          return (
            <TouchableOpacity
              style={styles.card}
              onPress={() => navigation.navigate('EntrepriseDetail', { entrepriseId: item.id })}
              accessibilityRole="button"
            >
              <Text style={styles.cardTitle}>{item.nom}</Text>
              <Text style={styles.cardSubtitle}>
                {item.adresse || 'Adresse non renseignée'}
              </Text>
              {!!item.telephone && <Text style={styles.cardInfo}>☎ {item.telephone}</Text>}
              <View style={styles.badgesRow}>
                {nbSites != null && <Badge label={`${nbSites} site(s)`} tone="neutral" />}
                {nbEmps != null && <Badge label={`${nbEmps} employé(s)`} tone="neutral" />}
                {nbTerminals != null && <Badge label={`${nbTerminals} borne(s)`} tone="neutral" />}
                {activeMods.map((code) => (
                  <Badge key={code} label={MODULE_LABELS[code] || code} tone="success" />
                ))}
              </View>
            </TouchableOpacity>
          );
        }}
        ListEmptyComponent={
          <Text style={styles.empty}>
            {entreprises.length === 0
              ? canCreateEntreprise
                ? 'Aucune entreprise enregistrée. Appuyez sur + pour en créer une.'
                : 'Aucune entreprise enregistrée.'
              : 'Aucune entreprise ne correspond à votre recherche.'}
          </Text>
        }
      />

      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setModalVisible(false)}
      >
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.modalBackdrop}>
            <View style={styles.modalSheet}>
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 16 }}>
                <Text style={styles.modalTitle}>Nouvelle Entreprise</Text>

                <Text style={styles.label}>Nom *</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Ex: TalentSphere SARL"
                  placeholderTextColor={colors.textMuted}
                  value={nom}
                  onChangeText={setNom}
                />

                <Text style={styles.label}>Adresse</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Ex: Ouagadougou"
                  placeholderTextColor={colors.textMuted}
                  value={adresse}
                  onChangeText={setAdresse}
                />

                <Text style={styles.label}>Téléphone</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Ex: +226 70 00 00 00"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="phone-pad"
                  value={telephone}
                  onChangeText={setTelephone}
                />

                <Text style={styles.label}>Contact (email)</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Ex: contact@entreprise.com"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  value={contact}
                  onChangeText={setContact}
                />

                <Text style={styles.label}>Modules à activer</Text>
                <View style={styles.modChecklist}>
                  {MODULE_REGISTRY.map((mod) => {
                    const checked = selectedModules.includes(mod.code);
                    return (
                      <TouchableOpacity
                        key={mod.code}
                        style={[
                          styles.modCheckRow,
                          checked && { borderColor: mod.color, backgroundColor: `${mod.color}14` },
                        ]}
                        onPress={() => toggleSelectedModule(mod.code)}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked }}
                      >
                        <Ionicons
                          name={checked ? 'checkbox' : 'square-outline'}
                          size={20}
                          color={checked ? mod.color : colors.textMuted}
                        />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.modCheckTitle}>{mod.label}</Text>
                          <Text style={styles.modCheckDesc} numberOfLines={2}>
                            {mod.description}
                          </Text>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Button
                  title="Créer l'entreprise"
                  loading={createMutation.isPending || savingAll}
                  onPress={handleCreate}
                  style={{ marginTop: 8 }}
                />
                <TouchableOpacity
                  style={styles.closeBtn}
                  onPress={() => {
                    setModalVisible(false);
                    resetForm();
                  }}
                >
                  <Text style={styles.closeBtnText}>Annuler</Text>
                </TouchableOpacity>
              </ScrollView>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const makeStylesForTheme = () => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background, padding: 20 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  title: { fontSize: 24, fontWeight: 'bold', color: colors.text },
  countText: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  addBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchWrap: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.card,
    borderRadius: 10, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, marginBottom: 14,
  },
  searchInput: { flex: 1, paddingVertical: 10, fontSize: 14, color: colors.text },
  card: { backgroundColor: colors.card, padding: 18, borderRadius: 12, marginBottom: 10, elevation: 2 },
  cardTitle: { fontSize: 18, fontWeight: 'bold', color: colors.text },
  cardSubtitle: { fontSize: 14, color: colors.textMuted, marginTop: 4 },
  cardInfo: { fontSize: 13, color: colors.textMuted, marginTop: 6 },
  badgesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  empty: { textAlign: 'center', color: colors.textMuted, marginTop: 30 },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  modalSheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: Platform.OS === 'android' ? 28 : 20,
    maxHeight: '90%',
  },
  modalTitle: { fontSize: 20, fontWeight: '700', color: colors.primary, marginBottom: 14, textAlign: 'center' },
  label: { fontSize: 13, fontWeight: '700', color: colors.textMuted, marginBottom: 5 },
  input: {
    backgroundColor: colors.surfaceMuted,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 11,
    marginBottom: 10,
    fontSize: 14,
  },
  closeBtn: { padding: 14, alignItems: 'center' },
  closeBtnText: { color: colors.danger, fontSize: 15, fontWeight: '700' },
  modChecklist: { gap: 8, marginBottom: 10 },
  modCheckRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
  },
  modCheckTitle: { fontSize: 13.5, fontWeight: '700', color: colors.text },
  modCheckDesc: { fontSize: 11.5, color: colors.textMuted, marginTop: 1 },
});
