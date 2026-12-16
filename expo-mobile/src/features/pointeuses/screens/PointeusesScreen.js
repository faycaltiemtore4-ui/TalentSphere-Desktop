import React, { useState } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  Modal,
  ScrollView,
  StyleSheet,
  Alert,
  RefreshControl,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { pointeusesApi } from '../api';
import { employesApi } from '../../employes/api';
import { useEntreprisesWithModules } from '../../entreprises/hooks';
import { useAuth } from '../../../hooks/useAuth';
import { usePermission } from '../../../hooks/usePermission';
import { ROLES } from '../../../config/roles';
import { PERMISSIONS, NIVEAU } from '../../../config/permissions';
import client from '../../../services/http/client';
import Can from '../../../components/Can';
import { ACCESS } from '../../../config/access';
import { normalizeModuleCode } from '../../../modules/registry';
import { useScope, useResolvedEntId } from '../../../context/ScopeContext';
import { useScope as useAuthScope } from '../../../hooks/useScope';
import ModuleScopeBar from '../../../components/ModuleScopeBar';
import SearchableEnterpriseSelect from '../../../components/ui/SearchableEnterpriseSelect';
import Card from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import Button from '../../../components/ui/Button';
import { Loading, EmptyState, ErrorState } from '../../../components/feedback/States';
import { notify, markLocalEntityMutation } from '../../../utils/notifyBus';
import { isTerminalOnline, getTerminalAnomalies } from '../../../utils/terminalUtils';
import InstallationPvModal from '../../../components/InstallationPvModal';
import { colors } from '../../../theme/colors';
import { spacing, radius } from '../../../theme/spacing';
import { useThemeStyles } from '../../../theme/useThemeStyles';

export default function PointeusesScreen({ navigation, moduleFilter = '', onNavigateAdmin }) {
  const s = useThemeStyles(makeSForTheme);

  const qc = useQueryClient();
  const { user } = useAuth();
  const isSuperAdmin = user?.role === ROLES.SUPERADMIN;
<<<<<<< HEAD
  const isGlobal = [ROLES.SUPERADMIN, ROLES.TECHNICIEN].includes(user?.role);
=======
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
  const canWritePointeuses = usePermission(PERMISSIONS.GERER_POINTEUSES, NIVEAU.ECRITURE);
  const canSignPv = isSuperAdmin || user?.role === ROLES.TECHNICIEN;
  const isRfidMode = moduleFilter === 'rfid';
  const isRfidDevice = (dev) =>
    isRfidMode || String(dev?.device_type || dev?.type_appareil || '').toLowerCase() === 'rfid';
  const { selectedSiteId, selectedDeptId } = useScope();
  const { siteIds, isRestrictedToSites } = useAuthScope();
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);
  const [revealedPairingIds, setRevealedPairingIds] = useState({});
  const [renameVal, setRenameVal] = useState('');
  const [moveEntrepriseId, setMoveEntrepriseId] = useState('');
  const [moveSiteId, setMoveSiteId] = useState('');
  const [moveDeptId, setMoveDeptId] = useState('');
  const [syncTargetId, setSyncTargetId] = useState('');
  const [confirmAction, setConfirmAction] = useState('');
  const [pvOpen, setPvOpen] = useState(false);

  const pointeuses = useQuery({
    queryKey: ['pointeuses'],
    queryFn: () => pointeusesApi.list(),
  });

  const entreprises = useEntreprisesWithModules();
  const allEnts = entreprises.data || [];
  const subscribedEnts = moduleFilter
    ? allEnts.filter((ent) => (ent.modules_actifs || []).includes(moduleFilter))
    : allEnts;
  const effectiveEntId = useResolvedEntId(subscribedEnts, { allowAll: !moduleFilter });

  const mqttHealth = useQuery({
    queryKey: ['health-detail'],
    queryFn: async () => {
      try {
        const { data } = await client.get('/health');
        return data;
      } catch (e) {
        if (e.status === 503) return { status: 'degraded', db: false, mqtt: false };
        throw e;
      }
    },
    retry: false,
  });

  const moveSites = useQuery({
    queryKey: ['sites-move', moveEntrepriseId],
    queryFn: () => pointeusesApi.sitesForEntreprise(moveEntrepriseId),
    enabled: !!moveEntrepriseId,
  });

  const moveDepts = useQuery({
    queryKey: ['depts-move', moveSiteId],
    queryFn: () => pointeusesApi.departementsForSite(moveSiteId),
    enabled: !!moveSiteId,
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }) => pointeusesApi.update(id, payload),
    onSuccess: (updated, vars) => {
      qc.invalidateQueries({ queryKey: ['pointeuses'] });
      qc.invalidateQueries({ queryKey: ['rfid-readers'] });
      qc.invalidateQueries({ queryKey: ['pointeuses-for-enrol'] });
      qc.invalidateQueries({ queryKey: ['modules-all-pointeuses'] });
      qc.invalidateQueries({ queryKey: ['org-pointeuses'] });
      qc.invalidateQueries({ queryKey: ['entreprises'] });
      if (selected) setSelected((prev) => ({ ...prev, ...updated }));
      markLocalEntityMutation('equipement', vars.id);
      notify({
        nature: 'equipement',
        tone: 'success',
        title: 'Équipement mis à jour',
        message: updated?.nom || selected?.nom || selected?.serial || '',
      });
    },
    onError: (e) => {
      notify({
        nature: 'equipement',
        tone: 'error',
        title: 'Échec mise à jour équipement',
        message: e.message,
      });
      Alert.alert('Erreur', e.message);
    },
  });

  const terminalEmpreintes = useQuery({
    queryKey: ['pointeuse-empreintes', selected?.id],
    queryFn: () => pointeusesApi.empreintes(selected.id),
    enabled: Boolean(selected?.id && isSuperAdmin && !isRfidDevice(selected)),
    retry: false,
  });

  const commandMutation = useMutation({
    mutationFn: ({ id, action }) => pointeusesApi.sendCommand(id, action),
    onSuccess: (res, vars) => {
      const labels = {
        reboot: 'Redémarrage envoyé',
        sync: 'Sync attente envoyée',
        test_led: 'Test bip/LED envoyé',
      };
      const msg = res?.message || labels[vars.action] || 'Commande envoyée';
      notify({
        nature: 'equipement',
        tone: 'success',
        title: 'Commande MQTT envoyée',
        message: `${selected?.nom || selected?.serial || ''} • ${msg}`,
      });
      qc.invalidateQueries({ queryKey: ['pointeuses'] });
    },
    onError: (e) => {
      notify({
        nature: 'equipement',
        tone: 'error',
        title: 'Échec commande distante',
        message: e.message,
      });
      Alert.alert('Erreur', e.message);
    },
  });

  const resetBiosMutation = useMutation({
    mutationFn: (id) => pointeusesApi.resetBios(id),
    onSuccess: (res) => {
      setConfirmAction('');
      qc.invalidateQueries({ queryKey: ['pointeuses'] });
      if (res?.pointeuse || res?.serial) {
        setSelected((prev) => ({ ...prev, ...(res.pointeuse || res) }));
      }
      const nextSerial = res?.serial || res?.pointeuse?.serial || '';
      notify({
        nature: 'equipement',
        tone: 'warning',
        title: 'Code BIOS régénéré',
        message: nextSerial || selected?.nom || '',
      });
    },
    onError: (e) => {
      setConfirmAction('');
      notify({
        nature: 'equipement',
        tone: 'error',
        title: 'Échec réinitialisation BIOS',
        message: e.message,
      });
      Alert.alert('Erreur', e.message);
    },
  });

  const deletePointeuseMutation = useMutation({
    mutationFn: (id) => pointeusesApi.remove(id),
    onSuccess: (_, id) => {
      markLocalEntityMutation('equipement', id);
      qc.invalidateQueries({ queryKey: ['pointeuses'] });
      qc.invalidateQueries({ queryKey: ['rfid-readers'] });
      qc.invalidateQueries({ queryKey: ['pointeuses-for-enrol'] });
      qc.invalidateQueries({ queryKey: ['modules-all-pointeuses'] });
      qc.invalidateQueries({ queryKey: ['org-pointeuses'] });
      setConfirmAction('');
      const oldName = selected?.nom || selected?.serial || '';
      setSelected(null);
      notify({
        nature: 'equipement',
        tone: 'warning',
        title: 'Pointeuse archivée',
        message: oldName,
      });
    },
    onError: (e) => {
      setConfirmAction('');
      notify({
        nature: 'equipement',
        tone: 'error',
        title: 'Échec suppression pointeuse',
        message: e.message,
      });
      Alert.alert('Erreur', e.message);
    },
  });

  const purgeOrphansMutation = useMutation({
    mutationFn: (id) => pointeusesApi.purgeOrphans(id),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['pointeuse-empreintes', selected?.id] });
      qc.invalidateQueries({ queryKey: ['pointeuses'] });
      const msg = res?.message || `${res?.purged ?? 0} orpheline(s) purgée(s)`;
      notify({
        nature: 'enrolement',
        tone: 'success',
        title: 'Purge capteur effectuée',
        message: msg,
      });
    },
    onError: (e) => {
      notify({
        nature: 'enrolement',
        tone: 'error',
        title: 'Échec purge empreintes',
        message: e.message,
      });
      Alert.alert('Erreur', e.message);
    },
  });

  const deleteSingleFpMutation = useMutation({
    mutationFn: ({ employeId, serial, fingerId }) =>
      employesApi.deleteEmpreinte(employeId, serial, fingerId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['pointeuse-empreintes', selected?.id] });
      qc.invalidateQueries({ queryKey: ['pointeuses'] });
      notify({
        nature: 'enrolement',
        tone: 'warning',
        title: 'Empreinte retirée du capteur',
        message: selected?.serial || '',
      });
    },
    onError: (e) => {
      notify({
        nature: 'enrolement',
        tone: 'error',
        title: 'Échec suppression empreinte',
        message: e.message,
      });
      Alert.alert('Erreur', e.message);
    },
  });

  const syncEmpreintesMutation = useMutation({
    mutationFn: ({ id, targetId }) => pointeusesApi.syncEmpreintes(id, targetId),
    onSuccess: (res) => {
      const msg = res?.message || 'Synchronisation des empreintes lancée';
      notify({
        nature: 'enrolement',
        tone: 'success',
        title: 'Transfert empreintes lancé',
        message: msg,
      });
    },
    onError: (e) => {
      notify({
        nature: 'enrolement',
        tone: 'error',
        title: 'Échec transfert empreintes',
        message: e.message,
      });
      Alert.alert('Erreur', e.message);
    },
  });

  if (
    pointeuses.isLoading ||
    (Boolean(moduleFilter) && (entreprises.isLoading || entreprises.isModulesLoading))
  ) {
    return <Loading />;
  }
  if (pointeuses.error) {
    return <ErrorState message={pointeuses.error.message} onRetry={pointeuses.refetch} />;
  }

  if (moduleFilter && subscribedEnts.length === 0) {
    return (
      <View style={s.container}>
        <Card>
          <Text style={s.cardTitle}>
            {moduleFilter === 'rfid' ? 'Lecteurs RFID' : 'Pointeuses biométriques'}
          </Text>
          <Text style={s.muted}>
            {isGlobal
              ? "Aucune entreprise n'a encore activé ce module. Activez-le dans Administration > Équipements & Licences."
              : "Ce module n'est pas activé sur votre entreprise. Contactez votre administrateur."}
          </Text>
          {isGlobal && onNavigateAdmin && (
            <Button
              title="Ouvrir Équipements & Licences"
              onPress={onNavigateAdmin}
              style={{ marginTop: 12 }}
            />
          )}
        </Card>
      </View>
    );
  }

  const rawList = pointeuses.data || [];
  const subscribedEntIds = new Set(subscribedEnts.map((e) => String(e.id)));
  const allowedSiteSet =
    isRestrictedToSites && Array.isArray(siteIds) ? new Set(siteIds.map(String)) : null;

  const list = rawList.filter((p) => {
    if (moduleFilter) {
      const pMod = normalizeModuleCode(p.device_type || p.type_appareil || 'biometrie') || 'biometrie';
      if (pMod !== moduleFilter) return false;
      if (!entreprises.isModulesLoading && p.entreprise_id && !subscribedEntIds.has(String(p.entreprise_id))) {
        return false;
      }
    }
    if (effectiveEntId && String(p.entreprise_id) !== String(effectiveEntId)) return false;
    if (allowedSiteSet && (p.site_id == null || !allowedSiteSet.has(String(p.site_id)))) return false;
    if (selectedSiteId && String(p.site_id) !== String(selectedSiteId)) return false;
    if (selectedDeptId && String(p.departement_id) !== String(selectedDeptId)) return false;
    return true;
  });

  const onlineCount = list.filter((p) => isTerminalOnline(p)).length;
  const offlineCount = list.length - onlineCount;
  const anomaliesCount = list.filter((p) => getTerminalAnomalies(p).length > 0).length;

  const filtered = list.filter((p) => {
    const online = isTerminalOnline(p);
    const maint = Boolean(p.en_maintenance || p.statut === 'maintenance' || p.mode === 'maintenance');
    const issues = getTerminalAnomalies(p);
    if (filter === 'online' && !online) return false;
    if (filter === 'offline' && online) return false;
    if (filter === 'maintenance' && !maint) return false;
    if (filter === 'anomalies' && issues.length === 0) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      const hay = `${p.nom || ''} ${p.serial || p.code_bios || ''} ${p.entreprise_nom || ''} ${p.site_nom || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const copyCode = async (value, label = 'Code') => {
    if (!value) return;
    await Clipboard.setStringAsync(String(value));
    Alert.alert('Copié', `${label} « ${value} » copié.`);
  };

  const openDetail = (p) => {
    setSelected(p);
    setRenameVal(p.nom || '');
    setMoveEntrepriseId(p.entreprise_id ? String(p.entreprise_id) : '');
    setMoveSiteId(p.site_id ? String(p.site_id) : '');
    setMoveDeptId(p.departement_id ? String(p.departement_id) : '');
    setSyncTargetId('');
    setConfirmAction('');
  };

  return (
    <View style={s.container}>
      <View style={s.topRow}>
        <View style={s.mqttWrap}>
          <Badge
            label={mqttHealth.data?.mqtt ? 'MQTT Connecté' : mqttHealth.isLoading ? 'MQTT...' : 'MQTT Hors ligne'}
            tone={mqttHealth.data?.mqtt ? 'success' : mqttHealth.isLoading ? 'neutral' : 'danger'}
          />
          <Text style={s.countMuted}>
            {onlineCount} en ligne / {offlineCount} hors ligne
          </Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {canSignPv && (
            <TouchableOpacity
              style={[s.installBtn, { backgroundColor: colors.accentSurface, borderWidth: 1, borderColor: colors.primary }]}
              onPress={() => setPvOpen(true)}
            >
              <Ionicons name="clipboard-outline" size={15} color={colors.primary} />
              <Text style={[s.installBtnText, { color: colors.primary }]}>PV Client</Text>
            </TouchableOpacity>
          )}
          <Can rule={isRfidMode && onNavigateAdmin ? ACCESS.equipements : ACCESS.genererBios}>
            <TouchableOpacity
              style={[s.installBtn, isRfidMode && { backgroundColor: '#7C3AED' }]}
              onPress={() => {
                if (isRfidMode && onNavigateAdmin) {
                  onNavigateAdmin();
                } else {
                  navigation.navigate('InstallationAssistant');
                }
              }}
            >
              <Ionicons name="add" size={16} color="#fff" />
              <Text style={s.installBtnText}>{isRfidMode ? 'Ajouter' : 'Installer'}</Text>
            </TouchableOpacity>
          </Can>
        </View>
      </View>

      <ModuleScopeBar
        entreprises={subscribedEnts}
        allowAllEnts={!moduleFilter}
        showSite
        showDept
      />

      <TextInput
        style={s.input}
        placeholder={
          isRfidMode
            ? "Rechercher par nom, série, code d'appairage..."
            : 'Rechercher par nom, code BIOS, entreprise...'
        }
        placeholderTextColor={colors.textMuted}
        value={search}
        onChangeText={setSearch}
      />

      <View style={s.filtersRow}>
        {[
          ['all', `Toutes (${list.length})`],
          ['online', `En ligne (${onlineCount})`],
          ['offline', `Hors ligne (${offlineCount})`],
          ['anomalies', `Anomalies (${anomaliesCount})`],
          ['maintenance', 'Maintenance'],
        ].map(([key, label]) => (
          <TouchableOpacity
            key={key}
            style={[
              s.chip,
              filter === key && {
                backgroundColor: key === 'anomalies' ? colors.warning : colors.primary,
                borderColor: key === 'anomalies' ? colors.warning : colors.primary,
              },
            ]}
            onPress={() => setFilter(key)}
          >
            <Text style={[s.chipText, filter === key && s.chipTextActive]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={{ paddingBottom: 32 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={pointeuses.isRefetching || mqttHealth.isRefetching}
            onRefresh={() => {
              pointeuses.refetch();
              mqttHealth.refetch();
            }}
          />
        }
        ListEmptyComponent={
          <EmptyState
            message={
              isRfidMode
                ? 'Aucun lecteur RFID configuré pour cette sélection'
                : 'Aucune pointeuse trouvée'
            }
          />
        }
        renderItem={({ item: p }) => {
          const online = isTerminalOnline(p);
          const maint = Boolean(p.en_maintenance || p.statut === 'maintenance' || p.mode === 'maintenance');
          const lastSeen = p.last_seen || p.derniere_connexion;
          const weakWifi = p.rssi != null && Number(p.rssi) < -80;
          const pendingCount = Number(p.offline_pending || 0);
          const devIsRfid = isRfidDevice(p);
          const accent = devIsRfid ? colors.violet : colors.primary;
          return (
            <TouchableOpacity onPress={() => openDetail(p)}>
              <Card>
                <View style={s.cardHeader}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={s.titleRow}>
                      <Ionicons
                        name={devIsRfid ? 'radio-outline' : 'hardware-chip'}
                        size={17}
                        color={accent}
                      />
                      <Text style={s.cardTitle}>
                        {p.nom || (devIsRfid ? 'Lecteur RFID' : 'Pointeuse')}
                      </Text>
                    </View>
                    <Text style={[s.serial, { color: accent }]}>
                      {p.serial || p.code_bios || (devIsRfid ? 'RFID-XXXXXX' : 'BIOS-XXXXXX')}
                      {p.pairing_code ? ' • Appairage ••••••' : ''}
                      {p.bios_statut ? ` • ${devIsRfid ? 'Statut' : 'BIOS'} ${p.bios_statut}` : ''}
                    </Text>
                    {(p.entreprise_nom || p.site_nom || p.departement_nom) && (
                      <Text style={s.muted}>
                        {[p.entreprise_nom, p.site_nom, p.departement_nom].filter(Boolean).join(' • ')}
                      </Text>
                    )}
                    <Text style={s.smallMuted}>
                      Dernier signal : {lastSeen ? new Date(lastSeen).toLocaleString('fr-FR') : 'Jamais'}
                      {!devIsRfid && p.templates != null ? ` • ${p.templates} empreinte(s)` : ''}
                      {p.rssi != null ? ` • Wi-Fi ${p.rssi} dBm` : ''}
                    </Text>
                    {(weakWifi || pendingCount > 0) && (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                        {weakWifi && <Badge label={`Wi-Fi faible (${p.rssi} dBm)`} tone="warning" />}
                        {pendingCount > 0 && <Badge label={`${pendingCount} en attente`} tone="warning" />}
                      </View>
                    )}
                  </View>
                  <View style={s.badgesCol}>
                    <Badge label={online ? 'En ligne' : 'Hors ligne'} tone={online ? 'success' : 'danger'} />
                    {maint && (
                      <View style={{ marginTop: 4 }}>
                        <Badge label="Maintenance" tone="warning" />
                      </View>
                    )}
                  </View>
                </View>
              </Card>
            </TouchableOpacity>
          );
        }}
      />

      <Modal visible={!!selected} animationType="slide" transparent onRequestClose={() => setSelected(null)}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={s.modalBackdrop}>
            <View style={s.modalSheet}>
              {selected && (() => {
                const selectedIsRfid = isRfidDevice(selected);
                const serialVal = selected.serial || selected.code_bios;
                return (
                <ScrollView
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={{ paddingBottom: 16 }}
                >
                <View style={s.modalHeader}>
                  <Text style={s.modalTitle}>
                    {selected.nom || (selectedIsRfid ? 'Lecteur RFID' : 'Pointeuse')}
                  </Text>
                  <Badge
                    label={isTerminalOnline(selected) ? 'En ligne' : 'Hors ligne'}
                    tone={isTerminalOnline(selected) ? 'success' : 'danger'}
                  />
                </View>

                <View style={s.diagBox}>
                  <Text style={s.diagTitle}>Diagnostic MQTT & Matériel</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
                    <Text style={[s.diagText, { flex: 1, marginBottom: 0 }]}>
                      {selectedIsRfid ? 'Numéro de série' : 'Code BIOS'} : {serialVal || '—'} ({selected.bios_statut || '—'})
                    </Text>
                    {!!serialVal && (
                      <TouchableOpacity
                        style={s.copyChip}
                        onPress={() => copyCode(serialVal, selectedIsRfid ? 'Numéro de série' : 'Code BIOS')}
                      >
                        <Text style={s.copyChipText}>Copier</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                  {!!selected.pairing_code && (() => {
                    const isRevealed = Boolean(revealedPairingIds[String(selected.id)]);
                    return (
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 4 }}>
                        <Text style={[s.diagText, { flex: 1, marginBottom: 0, color: colors.violet, fontWeight: '600' }]}>
                          Appairage : {isRevealed ? selected.pairing_code : '••••••'}
                        </Text>
                        <TouchableOpacity
                          style={[s.copyChip, { borderColor: colors.violetBorder }]}
                          onPress={() =>
                            setRevealedPairingIds((prev) => ({
                              ...prev,
                              [String(selected.id)]: !prev[String(selected.id)],
                            }))
                          }
                        >
                          <Text style={[s.copyChipText, { color: colors.violet }]}>
                            {isRevealed ? 'Masquer' : 'Afficher'}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[s.copyChip, { borderColor: colors.violetBorder }]}
                          onPress={() => copyCode(selected.pairing_code, "Code d'appairage")}
                        >
                          <Text style={[s.copyChipText, { color: colors.violet }]}>Copier</Text>
                        </TouchableOpacity>
                      </View>
                    );
                  })()}
                  <Text style={s.diagText}>
                    Broker EMQX : {mqttHealth.data?.mqtt ? 'Connecté' : 'Dégradé / Hors ligne'}
                  </Text>
                  <Text style={s.diagText}>
                    Dernier signal :{' '}
                    {selected.last_seen || selected.derniere_connexion
                      ? new Date(selected.last_seen || selected.derniere_connexion).toLocaleString('fr-FR')
                      : 'Aucun signal reçu'}
                  </Text>
                  {selected.version && (
                    <Text style={s.diagText}>Firmware : v{selected.version}</Text>
                  )}
                  {selected.rssi != null && (
                    <Text style={s.diagText}>Signal Wi-Fi (RSSI) : {selected.rssi} dBm</Text>
                  )}
                  {!selectedIsRfid && selected.templates != null && (
                    <Text style={s.diagText}>Empreintes capteur : {selected.templates}</Text>
                  )}
                  {selected.offline_pending != null && (
                    <Text style={s.diagText}>Pointages en attente : {selected.offline_pending}</Text>
                  )}
                </View>

                {canWritePointeuses && (
                  <>
                <Text style={s.label}>{selectedIsRfid ? 'Renommer le lecteur RFID' : 'Renommer la pointeuse'}</Text>
                <View style={s.renameRow}>
                  <TextInput
                    style={[s.input, { flex: 1, marginBottom: 0 }]}
                    placeholder="Nom..."
                    placeholderTextColor={colors.textMuted}
                    value={renameVal}
                    onChangeText={setRenameVal}
                  />
                  <TouchableOpacity
                    style={s.okBtn}
                    disabled={updateMutation.isPending}
                    onPress={() =>
                      updateMutation.mutate({ id: selected.id, payload: { nom: renameVal.trim() } })
                    }
                  >
                    <Text style={s.okBtnText}>OK</Text>
                  </TouchableOpacity>
                </View>

                <Button
                  title={
                    selected.en_maintenance || selected.statut === 'maintenance' || selected.mode === 'maintenance'
                      ? 'Désactiver le mode maintenance'
                      : 'Activer le mode maintenance'
                  }
                  variant={
                    selected.en_maintenance || selected.statut === 'maintenance' || selected.mode === 'maintenance'
                      ? 'primary'
                      : 'secondary'
                  }
                  loading={updateMutation.isPending}
                  style={{ marginTop: 12 }}
                  onPress={() => {
                    const nextMaint = !(
                      selected.en_maintenance ||
                      selected.statut === 'maintenance' ||
                      selected.mode === 'maintenance'
                    );
                    updateMutation.mutate({
                      id: selected.id,
                      payload: {
                        en_maintenance: nextMaint,
                        mode: nextMaint ? 'maintenance' : 'normal',
                        ...(nextMaint ? {} : { statut: 'actif' }),
                      },
                    });
                  }}
                />

                <Text style={[s.label, { marginTop: 16 }]}>Déplacer vers un autre site / département</Text>
                <SearchableEnterpriseSelect
                  entreprises={allEnts}
                  value={moveEntrepriseId}
                  allowAll={false}
                  placeholder="Choisir une entreprise..."
                  onChange={(val) => {
                    setMoveEntrepriseId(val);
                    setMoveSiteId('');
                    setMoveDeptId('');
                  }}
                  style={{ marginBottom: 10 }}
                />

                {!!moveEntrepriseId && (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.horizList}>
                    {(moveSites.data || []).map((site) => (
                      <TouchableOpacity
                        key={site.id}
                        style={[s.chip, String(moveSiteId) === String(site.id) && s.chipActive]}
                        onPress={() => {
                          setMoveSiteId(String(site.id));
                          setMoveDeptId('');
                        }}
                      >
                        <Text style={[s.chipText, String(moveSiteId) === String(site.id) && s.chipTextActive]}>
                          {site.nom}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                )}

                {!!moveSiteId && (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.horizList}>
                    <TouchableOpacity
                      style={[s.chip, !moveDeptId && s.chipActive]}
                      onPress={() => setMoveDeptId('')}
                    >
                      <Text style={[s.chipText, !moveDeptId && s.chipTextActive]}>Site entier</Text>
                    </TouchableOpacity>
                    {(moveDepts.data || []).map((d) => (
                      <TouchableOpacity
                        key={d.id}
                        style={[s.chip, String(moveDeptId) === String(d.id) && s.chipActive]}
                        onPress={() => setMoveDeptId(String(d.id))}
                      >
                        <Text style={[s.chipText, String(moveDeptId) === String(d.id) && s.chipTextActive]}>
                          {d.nom}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                )}

                {!!moveSiteId && (
                  <Button
                    title={selectedIsRfid ? 'Déplacer le lecteur' : 'Déplacer la pointeuse'}
                    loading={updateMutation.isPending}
                    onPress={() =>
                      updateMutation.mutate({
                        id: selected.id,
                        payload: {
                          ...(moveEntrepriseId ? { entreprise_id: moveEntrepriseId } : {}),
                          site_id: moveSiteId,
                          departement_id: moveDeptId || null,
                        },
                      })
                    }
                  />
                )}
                  </>
                )}

                {isSuperAdmin && (
                  <View style={{ marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.border }}>
                    <Text style={[s.label, { color: colors.primary }]}>
                      SAV & Commandes à distance (Super Admin)
                    </Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                      <TouchableOpacity
                        style={s.cmdBtn}
                        disabled={commandMutation.isPending}
                        onPress={() => commandMutation.mutate({ id: selected.id, action: 'reboot' })}
                      >
                        <Text style={s.cmdBtnText}>Redémarrer</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={s.cmdBtn}
                        disabled={commandMutation.isPending}
                        onPress={() => commandMutation.mutate({ id: selected.id, action: 'sync' })}
                      >
                        <Text style={[s.cmdBtnText, { color: colors.primary }]}>Sync attente</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={s.cmdBtn}
                        disabled={commandMutation.isPending}
                        onPress={() => commandMutation.mutate({ id: selected.id, action: 'test_led' })}
                      >
                        <Text style={[s.cmdBtnText, { color: colors.tealText }]}>Test Bip/LED</Text>
                      </TouchableOpacity>
                    </View>

                    {selectedIsRfid ? (
                      <View style={[s.diagBox, { backgroundColor: colors.violetSoft, borderWidth: 1, borderColor: colors.violetBorder }]}>
                        <Text style={{ fontSize: 12, color: colors.violetText, lineHeight: 18 }}>
                          Lecteur RFID sans contact — les badges sont validés par UID auprès du serveur et rattachés aux employés du site d&apos;affectation.
                        </Text>
                      </View>
                    ) : (
                      <>
                    <View style={s.diagBox}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 6 }}>
                        <Text style={[s.diagTitle, { marginBottom: 0, flex: 1 }]}>
                          Empreintes sur cette borne
                        </Text>
                        {Array.isArray(terminalEmpreintes.data) &&
                          terminalEmpreintes.data.some((fp) => fp.orpheline || fp.employe_actif === false || !fp.employe_id) && (
                            <TouchableOpacity
                              style={{ backgroundColor: colors.warning, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 }}
                              disabled={purgeOrphansMutation.isPending}
                              onPress={() => purgeOrphansMutation.mutate(selected.id)}
                            >
                              <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>Purger orphelines</Text>
                            </TouchableOpacity>
                          )}
                      </View>
                      {terminalEmpreintes.isLoading ? (
                        <Text style={s.diagText}>Chargement des empreintes...</Text>
                      ) : terminalEmpreintes.data?.unavailable ? (
                        <Text style={s.diagText}>
                          Liste détaillée disponible après ajout de la route API dédiée ({selected.templates ?? 0} empreinte(s) sur capteur).
                        </Text>
                      ) : !Array.isArray(terminalEmpreintes.data) || terminalEmpreintes.data.length === 0 ? (
                        <Text style={s.diagText}>Aucune empreinte associée à cette borne.</Text>
                      ) : (
                        terminalEmpreintes.data.map((fp, i) => {
                          const isOrphan = Boolean(fp.orpheline || fp.employe_actif === false || !fp.employe_id);
                          const empLabel =
                            [fp.employe_prenom, fp.employe_nom].filter(Boolean).join(' ') ||
                            (fp.employe_id ? `Employé #${fp.employe_id}` : 'Empreinte orpheline');
                          return (
                            <View key={`${fp.finger_id}-${i}`} style={s.fpRow}>
                              <Text style={{ fontSize: 12, color: colors.text, flex: 1, minWidth: 0 }}>
                                {empLabel} • ID #{fp.finger_id}
                                {isOrphan ? ' (Orpheline)' : ''}
                              </Text>
                              {fp.employe_id && fp.finger_id != null && (
                                <TouchableOpacity
                                  onPress={() =>
                                    deleteSingleFpMutation.mutate({
                                      employeId: fp.employe_id,
                                      serial: selected.serial || selected.code_bios,
                                      fingerId: fp.finger_id,
                                    })
                                  }
                                >
                                  <Ionicons name="trash-outline" size={16} color={colors.danger} />
                                </TouchableOpacity>
                              )}
                            </View>
                          );
                        })
                      )}
                    </View>

                    {rawList.some(
                      (other) =>
                        String(other.id) !== String(selected.id) &&
                        String(other.entreprise_id || '') === String(selected.entreprise_id || '') &&
                        !isRfidDevice(other)
                    ) && (
                      <View style={{ marginBottom: 12 }}>
                        <Text style={s.label}>Cloner les empreintes vers une autre borne</Text>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.horizList}>
                          {rawList
                            .filter(
                              (other) =>
                                String(other.id) !== String(selected.id) &&
                                String(other.entreprise_id || '') === String(selected.entreprise_id || '') &&
                                !isRfidDevice(other)
                            )
                            .map((other) => (
                              <TouchableOpacity
                                key={other.id}
                                style={[s.chip, String(syncTargetId) === String(other.id) && s.chipActive]}
                                onPress={() => setSyncTargetId(String(other.id))}
                              >
                                <Text style={[s.chipText, String(syncTargetId) === String(other.id) && s.chipTextActive]}>
                                  {other.nom || other.serial}
                                </Text>
                              </TouchableOpacity>
                            ))}
                        </ScrollView>
                        {!!syncTargetId && (
                          <Button
                            title="Transférer les empreintes"
                            loading={syncEmpreintesMutation.isPending}
                            onPress={() =>
                              syncEmpreintesMutation.mutate({ id: selected.id, targetId: syncTargetId })
                            }
                          />
                        )}
                      </View>
                    )}
                      </>
                    )}

                    {confirmAction === 'reset_bios' ? (
                      <View style={[s.confirmBox, { borderColor: colors.warningBorder, backgroundColor: colors.warningSoft }]}>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: colors.warningText, marginBottom: 8 }}>
                          {selectedIsRfid
                            ? 'Regénérer un nouveau code lecteur ? L’ancien code cessera de fonctionner.'
                            : 'Regénérer un nouveau code BIOS ? L’ancien code cessera de fonctionner.'}
                        </Text>
                        <View style={{ flexDirection: 'row', gap: 8 }}>
                          <TouchableOpacity
                            style={[s.confirmBtn, { backgroundColor: colors.warning }]}
                            disabled={resetBiosMutation.isPending}
                            onPress={() => resetBiosMutation.mutate(selected.id)}
                          >
                            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>Confirmer</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[s.confirmBtn, { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }]}
                            onPress={() => setConfirmAction('')}
                          >
                            <Text style={{ color: colors.text, fontWeight: '600', fontSize: 12 }}>Annuler</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    ) : confirmAction === 'delete' ? (
                      <View style={[s.confirmBox, { borderColor: colors.dangerBorder, backgroundColor: colors.dangerSoft }]}>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: colors.dangerText, marginBottom: 8 }}>
                          {selectedIsRfid
                            ? 'Archiver ce lecteur RFID ?'
                            : 'Archiver cette pointeuse ?'}
                        </Text>
                        <View style={{ flexDirection: 'row', gap: 8 }}>
                          <TouchableOpacity
                            style={[s.confirmBtn, { backgroundColor: colors.danger }]}
                            disabled={deletePointeuseMutation.isPending}
                            onPress={() => deletePointeuseMutation.mutate(selected.id)}
                          >
                            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>Archiver</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[s.confirmBtn, { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }]}
                            onPress={() => setConfirmAction('')}
                          >
                            <Text style={{ color: colors.text, fontWeight: '600', fontSize: 12 }}>Annuler</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    ) : (
                      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 6 }}>
                        <TouchableOpacity
                          style={[s.confirmBtn, { borderWidth: 1, borderColor: colors.warningBorder, backgroundColor: colors.warningSoft }]}
                          onPress={() => setConfirmAction('reset_bios')}
                        >
                          <Text style={{ color: colors.warningText, fontWeight: '700', fontSize: 12 }}>
                            {selectedIsRfid ? 'Regénérer code' : 'Regénérer BIOS'}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[s.confirmBtn, { borderWidth: 1, borderColor: colors.dangerBorder, backgroundColor: colors.dangerSoft }]}
                          onPress={() => setConfirmAction('delete')}
                        >
                          <Text style={{ color: colors.dangerText, fontWeight: '700', fontSize: 12 }}>Archiver</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                )}

                <TouchableOpacity style={s.closeBtn} onPress={() => setSelected(null)}>
                  <Text style={s.closeBtnText}>Fermer</Text>
                </TouchableOpacity>
              </ScrollView>
                );
              })()}
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {canSignPv && (
        <InstallationPvModal
          visible={pvOpen}
          onClose={() => setPvOpen(false)}
          initialEntrepriseId={effectiveEntId || ''}
          initialSerial={selected?.serial || selected?.code_bios || ''}
        />
      )}
    </View>
  );
}

const makeSForTheme = () => StyleSheet.create({
  container: { flex: 1, padding: spacing.md, backgroundColor: colors.background },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 8, flexWrap: 'wrap' },
  mqttWrap: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap', flex: 1, minWidth: 0 },
  countMuted: { fontSize: 12, color: colors.textMuted },
  installBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: radius.sm,
    flexShrink: 0,
  },
  installBtnText: { color: '#fff', fontWeight: '600', fontSize: 13 },
  input: {
    backgroundColor: colors.card,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 10,
    marginBottom: 10,
    minWidth: 0,
  },
  filtersRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    marginRight: 6,
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.text },
  chipTextActive: { color: '#fff' },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.text, flex: 1, minWidth: 0 },
  serial: { fontSize: 13, fontWeight: '600', color: colors.primary, marginTop: 4 },
  muted: { fontSize: 13, color: colors.textMuted, marginTop: 3 },
  smallMuted: { fontSize: 12, color: colors.textMuted, marginTop: 4 },
  badgesCol: { alignItems: 'flex-end', flexShrink: 0 },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  modalSheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: Platform.OS === 'android' ? 28 : 20,
    maxHeight: '90%',
  },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 8 },
  modalTitle: { fontSize: 20, fontWeight: '700', color: colors.primary, flex: 1, minWidth: 0 },
  diagBox: { backgroundColor: colors.background, padding: 12, borderRadius: radius.md, marginBottom: 14 },
  diagTitle: { fontWeight: '700', color: colors.text, marginBottom: 6 },
  diagText: { fontSize: 13, color: colors.textMuted, marginBottom: 2 },
  label: { fontSize: 13, fontWeight: '700', color: colors.textMuted, marginBottom: 6 },
  renameRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  okBtn: { backgroundColor: colors.primary, paddingHorizontal: 16, paddingVertical: 11, borderRadius: radius.md },
  okBtnText: { color: '#fff', fontWeight: '700' },
  horizList: { marginBottom: 10, flexGrow: 0 },
  cmdBtn: {
    flex: 1,
    minWidth: 90,
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: 'center',
  },
  cmdBtnText: { fontSize: 12, fontWeight: '700', color: colors.text },
  fpRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: colors.card,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 6,
    marginBottom: 4,
  },
  confirmBox: { padding: 10, borderRadius: radius.md, borderWidth: 1, marginBottom: 8 },
  confirmBtn: { flex: 1, paddingVertical: 9, borderRadius: radius.sm, alignItems: 'center' },
  copyChip: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  copyChipText: { fontSize: 11, fontWeight: '600', color: colors.text },
  closeBtn: { padding: 14, alignItems: 'center', marginTop: 8 },
  closeBtnText: { color: colors.danger, fontSize: 15, fontWeight: '700' },
});
