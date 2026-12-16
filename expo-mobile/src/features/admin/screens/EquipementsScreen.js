import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Switch,
  StyleSheet,
  Alert,
  RefreshControl,
  Modal,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { useEntreprises } from '../../entreprises/hooks';
import { useEntrepriseModules, useToggleModule } from '../../modules/hooks';
import { pointeusesApi } from '../../pointeuses/api';
import { MODULE_REGISTRY, DEVICE_TYPE_LABELS, normalizeModuleCode } from '../../../modules/registry';
import { buildSiteQrPayload } from '../../../utils/deviceGeo';
import { useScope, useResolvedEntId, sortByLatest, pickLatestId } from '../../../context/ScopeContext';
import Card from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import Button from '../../../components/ui/Button';
import SearchableEnterpriseSelect from '../../../components/ui/SearchableEnterpriseSelect';
import { Loading, EmptyState, ErrorState } from '../../../components/feedback/States';
import { notify, markLocalEntityMutation } from '../../../utils/notifyBus';
import { colors } from '../../../theme/colors';
import { spacing, radius } from '../../../theme/spacing';
import { useThemeStyles } from '../../../theme/useThemeStyles';

function formatLastSeen(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function EquipementsScreen({ onNavigateSpace }) {
  const s = useThemeStyles(makeSForTheme);

  const qc = useQueryClient();
  const { selectEntreprise } = useScope();
  const entreprises = useEntreprises();
  const entList = entreprises.data || [];

  const selectedEntId = useResolvedEntId(entList, { allowAll: false });
  const [selectedModCode, setSelectedModCode] = useState('biometrie');
  const [siteId, setSiteId] = useState('');
  const [deptId, setDeptId] = useState('');
  const [deviceNom, setDeviceNom] = useState('');
  const [provisionResult, setProvisionResult] = useState(null);

  const [editDevice, setEditDevice] = useState(null);
  const [editForm, setEditForm] = useState({ nom: '', site_id: '', departement_id: '' });

  const modulesQuery = useEntrepriseModules(selectedEntId);
  const toggleModule = useToggleModule(selectedEntId);

  const sitesQuery = useQuery({
    queryKey: ['eq-sites', selectedEntId],
    queryFn: () => pointeusesApi.sitesForEntreprise(selectedEntId),
    enabled: Boolean(selectedEntId),
  });

  const allDeptsQuery = useQuery({
    queryKey: ['eq-all-depts', selectedEntId],
    queryFn: () => pointeusesApi.departementsForEntreprise(selectedEntId),
    enabled: Boolean(selectedEntId),
  });

  const deptsQuery = useQuery({
    queryKey: ['eq-depts', siteId],
    queryFn: () => pointeusesApi.departementsForSite(siteId),
    enabled: Boolean(siteId),
  });

  const editDeptsQuery = useQuery({
    queryKey: ['eq-edit-depts', editForm.site_id],
    queryFn: () => pointeusesApi.departementsForSite(editForm.site_id),
    enabled: Boolean(editDevice && editForm.site_id),
  });

  const devicesQuery = useQuery({
    queryKey: ['pointeuses', selectedEntId],
    queryFn: () => pointeusesApi.list({ entreprise_id: selectedEntId }),
    enabled: Boolean(selectedEntId),
  });

  const provisionMutation = useMutation({
    mutationFn: (payload) => pointeusesApi.create(payload),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['pointeuses'] });
      qc.invalidateQueries({ queryKey: ['rfid-readers'] });
      qc.invalidateQueries({ queryKey: ['pointeuses-for-enrol'] });
      qc.invalidateQueries({ queryKey: ['modules-all-pointeuses'] });
      qc.invalidateQueries({ queryKey: ['org-pointeuses'] });
      setProvisionResult({
        type: selectedModCode,
        serial: data.serial,
        pairing_code: data.pairing_code || data.code_appairage,
      });
      setDeviceNom('');
      markLocalEntityMutation('equipement', data?.id);
      notify({
        nature: 'equipement',
        tone: 'success',
        title: 'Équipement rattaché',
        message: data?.serial ? `Serial : ${data.serial}` : 'Terminal configuré',
      });
    },
    onError: (e) =>
      notify({
        nature: 'equipement',
        tone: 'error',
        title: 'Échec provisionnement équipement',
        message: e.message,
      }),
  });

  const updateDeviceMutation = useMutation({
    mutationFn: ({ id, payload }) => pointeusesApi.update(id, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['pointeuses'] });
      qc.invalidateQueries({ queryKey: ['rfid-readers'] });
      qc.invalidateQueries({ queryKey: ['pointeuses-for-enrol'] });
      qc.invalidateQueries({ queryKey: ['modules-all-pointeuses'] });
      qc.invalidateQueries({ queryKey: ['org-pointeuses'] });
      setEditDevice(null);
      Alert.alert('Succès', 'Équipement mis à jour');
    },
    onError: (e) => Alert.alert('Erreur', e.message),
  });

  const rawSites = sitesQuery.data || [];
  const sites = sortByLatest(rawSites);

  const siteMap = useMemo(
    () => Object.fromEntries(sites.map((s) => [String(s.id), s])),
    [sites]
  );

  const deptMap = useMemo(
    () => Object.fromEntries((allDeptsQuery.data || []).map((d) => [String(d.id), d])),
    [allDeptsQuery.data]
  );

  useEffect(() => {
    setDeptId('');
    const latest = pickLatestId(rawSites);
    setSiteId((prev) => {
      if (prev && rawSites.some((s) => String(s.id) === String(prev))) return prev;
      return latest;
    });
  }, [selectedEntId, sitesQuery.data]);

  if (entreprises.isLoading) return <Loading />;
  if (entreprises.error) {
    return <ErrorState message={entreprises.error.message} onRetry={entreprises.refetch} />;
  }

  const catalogue = modulesQuery.data || [];
  const depts = deptsQuery.data || [];
  const editDepts = editDeptsQuery.data || [];
  const devices = devicesQuery.data || [];
  const selectedSiteObj = sites.find((s) => String(s.id) === String(siteId));

  const resolveModuleItem = (code) => {
    const target = normalizeModuleCode(code) || code;
    return catalogue.find((c) => (normalizeModuleCode(c.code) || c.code) === target);
  };

  const isModuleEnabled = (code) => Boolean(resolveModuleItem(code)?.active);

  const copyValue = async (val, label) => {
    if (!val) return;
    await Clipboard.setStringAsync(String(val));
    Alert.alert('Copié', `${label} copié dans le presse-papiers`);
  };

  const handleToggle = (code) => {
    const nextEnable = !isModuleEnabled(code);
    const apiCode = resolveModuleItem(code)?.code || code;
    toggleModule.mutate(
      { code: apiCode, enable: nextEnable },
      {
        onSuccess: () =>
          notify({
            nature: 'module',
            tone: 'success',
            title: nextEnable ? 'Module activé' : 'Module désactivé',
            message: `Module ${code.toUpperCase()}`,
          }),
        onError: (e) =>
          notify({
            nature: 'module',
            tone: 'error',
            title: 'Échec modification module',
            message: e.message,
          }),
      }
    );
  };

  const handleProvision = async () => {
    setProvisionResult(null);
    if (!selectedEntId) return Alert.alert('Erreur', 'Choisissez une entreprise');

    if (!isModuleEnabled(selectedModCode)) {
      try {
        const apiCode = resolveModuleItem(selectedModCode)?.code || selectedModCode;
        await toggleModule.mutateAsync({ code: apiCode, enable: true });
      } catch {
        // Continue silently
      }
    }

    if (selectedModCode === 'qrcode') {
      if (!selectedSiteObj) return Alert.alert('Erreur', 'Choisissez un site');
      if (deptId) {
        provisionMutation.mutate({
          site_id: siteId,
          departement_id: deptId,
          nom: deviceNom.trim() || `QR ${selectedSiteObj.nom}`,
          device_type: 'qrcode_site',
          type_appareil: 'qrcode_site',
        });
      } else {
        setProvisionResult({
          type: 'qrcode',
          qrPayload: buildSiteQrPayload(selectedSiteObj),
          siteNom: selectedSiteObj.nom,
        });
        Alert.alert('Succès', `Module QR Code activé pour ${selectedSiteObj.nom}`);
      }
      return;
    }

    if (!siteId) return Alert.alert('Erreur', 'Veuillez sélectionner un site (le département est facultatif)');
    provisionMutation.mutate({
      site_id: siteId,
      ...(deptId ? { departement_id: deptId } : {}),
      nom:
        deviceNom.trim() ||
        (selectedModCode === 'rfid' ? 'Lecteur RFID' : 'Pointeuse Biométrique'),
      device_type: selectedModCode,
      type_appareil: selectedModCode,
    });
  };

  const openEditDevice = (d) => {
    setEditDevice(d);
    setEditForm({
      nom: d.nom || '',
      site_id: d.site_id ? String(d.site_id) : '',
      departement_id: d.departement_id ? String(d.departement_id) : '',
    });
  };

  const handleSaveEdit = () => {
    if (!editDevice) return;
    if (!editForm.nom.trim()) return Alert.alert('Erreur', "Le nom de l'équipement est requis");
    updateDeviceMutation.mutate({
      id: editDevice.id,
      payload: {
        nom: editForm.nom.trim(),
        ...(editForm.site_id ? { site_id: editForm.site_id } : {}),
        departement_id: editForm.departement_id || null,
      },
    });
  };

  return (
    <ScrollView
      style={s.container}
      contentContainerStyle={{ paddingBottom: 32 }}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={modulesQuery.isRefetching || devicesQuery.isRefetching}
          onRefresh={() => {
            entreprises.refetch();
            modulesQuery.refetch();
            devicesQuery.refetch();
            sitesQuery.refetch();
            allDeptsQuery.refetch();
          }}
        />
      }
    >
      <Card>
        <Text style={s.sectionTitle}>1. Entreprise cliente</Text>
        {entList.length === 0 ? (
          <EmptyState message="Aucune entreprise" />
        ) : (
          <SearchableEnterpriseSelect
            entreprises={entList}
            value={selectedEntId}
            allowAll={false}
            onChange={(val) => {
              selectEntreprise(val);
              setSiteId('');
              setDeptId('');
              setProvisionResult(null);
            }}
          />
        )}
      </Card>

      {selectedEntId && (
        <Card>
          <Text style={s.sectionTitle}>2. Modules souscrits (licences)</Text>
          {MODULE_REGISTRY.map((mod) => {
            const active = isModuleEnabled(mod.code);
            return (
              <View key={mod.code} style={s.modRow}>
                <View style={{ flex: 1, marginRight: 10 }}>
                  <Text style={s.modLabel}>{mod.label}</Text>
                  <Text style={s.muted}>{mod.description}</Text>
                </View>
                <Switch
                  value={active}
                  disabled={toggleModule.isPending}
                  onValueChange={() => handleToggle(mod.code)}
                  trackColor={{ false: colors.border, true: colors.primary }}
                  thumbColor={colors.card}
                />
              </View>
            );
          })}
        </Card>
      )}

      {selectedEntId && (
        <Card>
          <Text style={s.sectionTitle}>3. Ajouter un équipement / appareil</Text>
          <View style={s.modPicker}>
            {MODULE_REGISTRY.map((mod) => {
              const active = selectedModCode === mod.code;
              return (
                <TouchableOpacity
                  key={mod.code}
                  style={[s.modBtn, active && { backgroundColor: mod.color, borderColor: mod.color }]}
                  onPress={() => {
                    setSelectedModCode(mod.code);
                    setProvisionResult(null);
                  }}
                >
                  <Text style={[s.modBtnText, active && { color: '#fff' }]} numberOfLines={1}>
                    {mod.shortLabel}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={s.label}>Site *</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
            {sites.map((site) => {
              const active = String(siteId) === String(site.id);
              return (
                <TouchableOpacity
                  key={site.id}
                  style={[s.chip, active && s.chipActive]}
                  onPress={() => {
                    setSiteId(String(site.id));
                    setDeptId('');
                  }}
                >
                  <Text style={[s.chipText, active && s.chipTextActive]}>{site.nom}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {Boolean(siteId) && (
            <>
              <Text style={s.label}>Département (facultatif)</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
                <TouchableOpacity
                  style={[s.chip, !deptId && s.chipActive]}
                  onPress={() => setDeptId('')}
                >
                  <Text style={[s.chipText, !deptId && s.chipTextActive]}>Site entier</Text>
                </TouchableOpacity>
                {depts.map((d) => {
                  const active = String(deptId) === String(d.id);
                  return (
                    <TouchableOpacity
                      key={d.id}
                      style={[s.chip, active && s.chipActive]}
                      onPress={() => setDeptId(String(d.id))}
                    >
                      <Text style={[s.chipText, active && s.chipTextActive]}>{d.nom}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </>
          )}

          <TextInput
            style={s.input}
            placeholder="Nom de l'équipement"
            placeholderTextColor={colors.textMuted}
            value={deviceNom}
            onChangeText={setDeviceNom}
          />

          <Button
            title={
              selectedModCode === 'qrcode'
                ? 'Activer & Générer le QR Site'
                : 'Créer l’appareil & Générer le code'
            }
            loading={provisionMutation.isPending}
            onPress={handleProvision}
          />

          {provisionResult && (
            <View style={s.resultBox}>
              <Text style={s.resultTitle}>Équipement prêt</Text>
              {provisionResult.serial && (
                <>
                  <Text style={s.serialLabel}>Numéro de série (BIOS)</Text>
                  <Text style={s.serialText}>{provisionResult.serial}</Text>
                  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                    <TouchableOpacity
                      style={s.copyPrimaryBtn}
                      onPress={() => copyValue(provisionResult.serial, 'Code BIOS')}
                    >
                      <Ionicons name="copy-outline" size={14} color="#fff" />
                      <Text style={s.copyPrimaryText}>Copier BIOS</Text>
                    </TouchableOpacity>

                    {provisionResult.pairing_code && (
                      <TouchableOpacity
                        style={s.copySecondaryBtn}
                        onPress={() => copyValue(provisionResult.pairing_code, "Code d'appairage")}
                      >
                        <Ionicons name="key-outline" size={14} color={colors.primary} />
                        <Text style={s.copySecondaryText}>
                          Appairage : {provisionResult.pairing_code}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </>
              )}
              {provisionResult.qrPayload && (
                <View style={{ marginTop: 8 }}>
                  <Text style={s.muted}>Jeton QR : {provisionResult.qrPayload}</Text>
                  <TouchableOpacity
                    style={[s.copySecondaryBtn, { marginTop: 6, alignSelf: 'flex-start' }]}
                    onPress={() => copyValue(provisionResult.qrPayload, 'Jeton QR')}
                  >
                    <Ionicons name="copy-outline" size={14} color={colors.primary} />
                    <Text style={s.copySecondaryText}>Copier le jeton QR</Text>
                  </TouchableOpacity>
                </View>
              )}
              {onNavigateSpace && (
                <TouchableOpacity
                  style={{ marginTop: 10 }}
                  onPress={() => onNavigateSpace(`mod_${selectedModCode}`)}
                >
                  <Text style={{ color: colors.primary, fontWeight: '700' }}>
                    Ouvrir l&apos;espace {selectedModCode.toUpperCase()} →
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </Card>
      )}

      {selectedEntId && (
        <Card>
          <View style={s.listHeader}>
            <Text style={s.sectionTitle}>Équipements enregistrés ({devices.length})</Text>
            <Text style={s.muted}>{devices.filter((d) => d.en_ligne).length} en ligne</Text>
          </View>
          {devices.length === 0 ? (
            <Text style={s.muted}>Aucun équipement enregistré.</Text>
          ) : (
            devices.map((d) => {
              const typeKey = d.device_type || d.type_appareil || 'biometrie';
              const siteObj = siteMap[String(d.site_id)];
              const siteNom = d.site_nom || siteObj?.nom;
              const deptNom = d.departement_nom || deptMap[String(d.departement_id)]?.nom;
              const lastSeen = formatLastSeen(d.last_seen || d.derniere_connexion);
              const pendingSync = Number(d.pending_sync ?? d.file_attente ?? 0);
              const isQrSite = typeKey === 'qrcode_site' || typeKey === 'qrcode';

              return (
                <View key={d.id} style={s.devRow}>
                  <View style={s.devTopRow}>
                    <View style={{ flex: 1, minWidth: 0, marginRight: 8 }}>
                      <Text style={s.modLabel}>{d.nom || 'Équipement'}</Text>
                      <Text style={s.muted}>
                        {d.serial} • {DEVICE_TYPE_LABELS[typeKey] || typeKey}
                        {siteNom ? ` • ${siteNom}` : ''}
                        {deptNom ? ` / ${deptNom}` : ''}
                      </Text>
                    </View>
                    <View style={{ flexShrink: 0, alignItems: 'flex-end', gap: 4 }}>
                      <Badge
                        label={d.en_ligne ? 'En ligne' : d.bios_statut || 'Hors ligne'}
                        tone={d.en_ligne ? 'success' : 'neutral'}
                      />
                      {pendingSync > 0 && <Badge label={`${pendingSync} attente`} tone="warning" />}
                    </View>
                  </View>

                  {(lastSeen || d.rssi != null || d.pairing_code) && (
                    <Text style={s.telemetryText}>
                      {[
                        lastSeen ? `Vu : ${lastSeen}` : null,
                        d.rssi != null ? `Wi-Fi ${d.rssi} dBm` : null,
                        d.pairing_code ? `Appairage : ${d.pairing_code}` : null,
                      ]
                        .filter(Boolean)
                        .join(' • ')}
                    </Text>
                  )}

                  <View style={s.devActions}>
                    {d.serial && (
                      <TouchableOpacity
                        style={s.actionBtn}
                        onPress={() => copyValue(d.serial, 'Code BIOS')}
                      >
                        <Ionicons name="copy-outline" size={13} color={colors.text} />
                        <Text style={s.actionBtnText}>BIOS</Text>
                      </TouchableOpacity>
                    )}

                    {isQrSite && siteObj && (
                      <TouchableOpacity
                        style={s.actionBtn}
                        onPress={() => {
                          const payload = buildSiteQrPayload(siteObj);
                          setProvisionResult({
                            type: 'qrcode',
                            qrPayload: payload,
                            siteNom: siteObj.nom,
                          });
                          copyValue(payload, 'Jeton QR');
                        }}
                      >
                        <Ionicons name="qr-code-outline" size={13} color={colors.primary} />
                        <Text style={[s.actionBtnText, { color: colors.primary }]}>QR Site</Text>
                      </TouchableOpacity>
                    )}

                    <TouchableOpacity style={s.actionBtn} onPress={() => openEditDevice(d)}>
                      <Ionicons name="create-outline" size={13} color={colors.text} />
                      <Text style={s.actionBtnText}>Modifier</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })
          )}
        </Card>
      )}

      {/* Modal modifier équipement */}
      <Modal
        visible={Boolean(editDevice)}
        animationType="slide"
        transparent
        onRequestClose={() => setEditDevice(null)}
      >
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={s.modalBg}>
            <View style={s.modalCard}>
              <Text style={s.modalTitle}>Modifier l&apos;équipement</Text>
              <Text style={s.label}>Nom *</Text>
              <TextInput
                style={s.input}
                value={editForm.nom}
                onChangeText={(v) => setEditForm((f) => ({ ...f, nom: v }))}
                placeholder="Nom de l'équipement"
                placeholderTextColor={colors.textMuted}
              />

              <Text style={s.label}>Site affecté</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
                {sites.map((site) => {
                  const active = String(editForm.site_id) === String(site.id);
                  return (
                    <TouchableOpacity
                      key={site.id}
                      style={[s.chip, active && s.chipActive]}
                      onPress={() =>
                        setEditForm((f) => ({ ...f, site_id: String(site.id), departement_id: '' }))
                      }
                    >
                      <Text style={[s.chipText, active && s.chipTextActive]}>{site.nom}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {Boolean(editForm.site_id) && (
                <>
                  <Text style={s.label}>Département</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
                    <TouchableOpacity
                      style={[s.chip, !editForm.departement_id && s.chipActive]}
                      onPress={() => setEditForm((f) => ({ ...f, departement_id: '' }))}
                    >
                      <Text style={[s.chipText, !editForm.departement_id && s.chipTextActive]}>
                        Site entier
                      </Text>
                    </TouchableOpacity>
                    {editDepts.map((d) => {
                      const active = String(editForm.departement_id) === String(d.id);
                      return (
                        <TouchableOpacity
                          key={d.id}
                          style={[s.chip, active && s.chipActive]}
                          onPress={() => setEditForm((f) => ({ ...f, departement_id: String(d.id) }))}
                        >
                          <Text style={[s.chipText, active && s.chipTextActive]}>{d.nom}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </>
              )}

              <Button
                title="Enregistrer"
                loading={updateDeviceMutation.isPending}
                onPress={handleSaveEdit}
              />
              <Button
                title="Annuler"
                variant="outline"
                onPress={() => setEditDevice(null)}
                style={{ marginTop: 8 }}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </ScrollView>
  );
}

const makeSForTheme = () => StyleSheet.create({
  container: { flex: 1, padding: spacing.md, backgroundColor: colors.background },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 10 },
  listHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { fontSize: 12, fontWeight: '700', color: colors.textMuted, marginBottom: 6 },
  muted: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  telemetryText: { fontSize: 11.5, color: colors.textMuted, marginTop: 4 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: 6,
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 13, fontWeight: '600', color: colors.text },
  chipTextActive: { color: '#fff' },
  modRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  modLabel: { fontSize: 14, fontWeight: '600', color: colors.text },
  modPicker: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  modBtn: {
    flex: 1,
    minWidth: '30%',
    paddingVertical: 9,
    paddingHorizontal: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
  },
  modBtnText: { fontSize: 12, fontWeight: '700', color: colors.text, textAlign: 'center' },
  input: {
    backgroundColor: colors.surfaceMuted,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 12,
    marginBottom: 10,
  },
  resultBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: colors.infoSoft,
    borderWidth: 1,
    borderColor: colors.infoBorder,
  },
  resultTitle: { fontWeight: '700', color: colors.infoText, marginBottom: 6 },
  serialLabel: { fontSize: 11, fontWeight: '700', color: colors.infoText, textTransform: 'uppercase' },
  serialText: { fontSize: 20, fontWeight: '800', color: colors.primary, marginTop: 2, marginBottom: 8 },
  copyPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  copyPrimaryText: { color: '#fff', fontSize: 12.5, fontWeight: '700' },
  copySecondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  copySecondaryText: { color: colors.primary, fontSize: 12.5, fontWeight: '700' },
  devRow: {
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  devTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  devActions: {
    flexDirection: 'row',
    gap: 6,
    flexWrap: 'wrap',
    marginTop: 8,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  actionBtnText: { fontSize: 12, fontWeight: '600', color: colors.text },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: 16 },
  modalCard: { backgroundColor: colors.card, borderRadius: 14, padding: 18, maxHeight: '90%' },
  modalTitle: { fontSize: 17, fontWeight: '700', color: colors.text, marginBottom: 12 },
});
