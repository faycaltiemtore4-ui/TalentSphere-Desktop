import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Modal,
  StyleSheet,
  Alert,
  RefreshControl,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { useEntreprisesWithModules } from '../../entreprises/hooks';
import { pointeusesApi } from '../../pointeuses/api';
import { pointagesApi } from '../../pointages/api';
import { employesApi } from '../../employes/api';
import PointeusesScreen from '../../pointeuses/screens/PointeusesScreen';
import PointagesScreen from '../../pointages/screens/PointagesScreen';
import { useAuth } from '../../../hooks/useAuth';
import { useScope as useAuthScope } from '../../../hooks/useScope';
import { usePermission } from '../../../hooks/usePermission';
import { PERMISSIONS, NIVEAU } from '../../../config/permissions';
import { ROLES } from '../../../config/roles';
import { useScope, useResolvedEntId } from '../../../context/ScopeContext';
import ModuleScopeBar from '../../../components/ModuleScopeBar';
import { exportToCSV, exportToPDF, printTableDocument } from '../../../utils/exportReports';
import Card from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import Button from '../../../components/ui/Button';
import { Loading, EmptyState } from '../../../components/feedback/States';
import { notify, markLocalEntityMutation } from '../../../utils/notifyBus';
import { isTerminalOnline } from '../../../utils/terminalUtils';
import { colors } from '../../../theme/colors';
import { spacing, radius } from '../../../theme/spacing';
import { useThemeStyles } from '../../../theme/useThemeStyles';

function getBadgeUid(emp) {
  return String(
    emp?.rfid_uid || emp?.badge_uid || emp?.rfid_badge || emp?.numero_badge || ''
  ).trim();
}

function getBadgeStatus(emp) {
  const uid = getBadgeUid(emp);
  if (!uid) return 'none';
  const raw = String(emp?.badge_statut || emp?.rfid_statut || 'actif').toLowerCase();
  if (raw === 'perdu' || raw === 'lost') return 'perdu';
  if (raw === 'suspendu' || raw === 'bloque' || raw === 'inactif' || raw === 'disabled') {
    return 'suspendu';
  }
  return 'actif';
}

function normalizeUid(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

function formatDateTime(raw) {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw);
  return d.toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const BADGE_STATUS_META = {
  actif: { label: 'Actif', tone: 'success' },
  suspendu: { label: 'Suspendu', tone: 'warning' },
  perdu: { label: 'Perdu', tone: 'danger' },
  none: { label: 'Sans badge', tone: 'neutral' },
};

export default function RfidModuleScreen({
  activeTab = 'lecteurs',
  navigation,
  onNavigateTab,
  onNavigateAdmin,
}) {
  const s = useThemeStyles(makeSForTheme);

  const qc = useQueryClient();
  const { user } = useAuth();
  const { siteIds, isRestrictedToSites } = useAuthScope();
  const allowedSiteSet = useMemo(
    () => (isRestrictedToSites && Array.isArray(siteIds) ? new Set(siteIds.map(String)) : null),
    [isRestrictedToSites, siteIds]
  );
  const isGlobal = [ROLES.SUPERADMIN, ROLES.TECHNICIEN].includes(user?.role);
  const canWriteEmployes = usePermission(PERMISSIONS.GERER_EMPLOYES, NIVEAU.ECRITURE);
  const { selectedSiteId, selectedDeptId } = useScope();

  const [badgeSearch, setBadgeSearch] = useState('');
  const [badgeFilter, setBadgeFilter] = useState('all');
  const [editingEmp, setEditingEmp] = useState(null);
  const [uidInput, setUidInput] = useState('');
  const [statusInput, setStatusInput] = useState('actif');
  const [modalError, setModalError] = useState('');
  const [pendingAssignUid, setPendingAssignUid] = useState('');
  const [selectedReaderSerial, setSelectedReaderSerial] = useState('');
  const [rfidEnrolInfo, setRfidEnrolInfo] = useState(null);
  const [rfidEnrolError, setRfidEnrolError] = useState('');
  const lastRfidEnrolKeyRef = useRef('');

  const entreprises = useEntreprisesWithModules();
  const allEnts = useMemo(() => entreprises.data || [], [entreprises.data]);
  const subscribedEnts = useMemo(
    () => allEnts.filter((e) => (e.modules_actifs || []).includes('rfid')),
    [allEnts]
  );
  const effectiveEntId = useResolvedEntId(subscribedEnts, { allowAll: isGlobal });
  const subscribedEntIds = useMemo(
    () => new Set(subscribedEnts.map((e) => String(e.id))),
    [subscribedEnts]
  );

  const pointeusesQuery = useQuery({
    queryKey: ['pointeuses'],
    queryFn: () => pointeusesApi.list(),
    enabled: subscribedEnts.length > 0 && activeTab !== 'pointages',
  });

  const employesQuery = useQuery({
    queryKey: ['rfid-badges-employes', effectiveEntId],
    queryFn: () =>
      employesApi.list({
        entreprise_id: effectiveEntId || undefined,
        statut: 'actif',
        limit: 500,
      }),
    enabled: subscribedEnts.length > 0 && activeTab !== 'pointages',
  });

  const recentRfidQuery = useQuery({
    queryKey: ['rfid-recent-pointages', effectiveEntId],
    queryFn: () =>
      pointagesApi.list({
        entreprise_id: effectiveEntId || undefined,
        methode: 'rfid',
        limit: 30,
      }),
    enabled: subscribedEnts.length > 0 && activeTab !== 'pointages',
    retry: false,
  });

  const entMap = useMemo(
    () => Object.fromEntries(allEnts.map((e) => [String(e.id), e.nom])),
    [allEnts]
  );

  const rfidReaders = useMemo(() => {
    const raw = Array.isArray(pointeusesQuery.data) ? pointeusesQuery.data : [];
    return raw.filter((p) => {
      const pType = String(p.device_type || p.type_appareil || 'biometrie').toLowerCase();
      if (pType !== 'rfid') return false;
      if (p.entreprise_id && !subscribedEntIds.has(String(p.entreprise_id))) return false;
      if (effectiveEntId && String(p.entreprise_id) !== String(effectiveEntId)) return false;
      if (allowedSiteSet && (!p.site_id || !allowedSiteSet.has(String(p.site_id)))) return false;
      if (selectedSiteId && String(p.site_id) !== String(selectedSiteId)) return false;
      if (selectedDeptId && String(p.departement_id) !== String(selectedDeptId)) return false;
      return true;
    });
  }, [pointeusesQuery.data, subscribedEntIds, effectiveEntId, allowedSiteSet, selectedSiteId, selectedDeptId]);

  const scopedEmployees = useMemo(() => {
    const raw = Array.isArray(employesQuery.data) ? employesQuery.data : [];
    return raw.filter((emp) => {
      if (emp.actif === false || emp.archive === true) return false;
      if (emp.entreprise_id && !subscribedEntIds.has(String(emp.entreprise_id))) return false;
      if (effectiveEntId && String(emp.entreprise_id) !== String(effectiveEntId)) return false;
      if (allowedSiteSet && (!emp.site_id || !allowedSiteSet.has(String(emp.site_id)))) return false;
      if (selectedSiteId && String(emp.site_id) !== String(selectedSiteId)) return false;
      if (selectedDeptId && String(emp.departement_id) !== String(selectedDeptId)) return false;
      return true;
    });
  }, [employesQuery.data, subscribedEntIds, effectiveEntId, allowedSiteSet, selectedSiteId, selectedDeptId]);

  const allowedReaderSerials = useMemo(
    () => new Set(rfidReaders.map((r) => String(r.serial || '').trim()).filter(Boolean)),
    [rfidReaders]
  );

  const recentRfidEvents = useMemo(() => {
    const items = Array.isArray(recentRfidQuery.data?.items) ? recentRfidQuery.data.items : [];
    return items.filter((pt) => String(pt.methode || 'rfid').toLowerCase() === 'rfid');
  }, [recentRfidQuery.data]);

  const assignedUidSet = useMemo(
    () => new Set(scopedEmployees.map((e) => normalizeUid(getBadgeUid(e))).filter(Boolean)),
    [scopedEmployees]
  );

  const unknownBadgeUids = useMemo(() => {
    const seen = new Map();
    for (const pt of recentRfidEvents) {
      if (allowedSiteSet) {
        const serial = String(pt.serial_pointeuse || pt.pointeuse_serial || '').trim();
        const ptSite = pt.site_id;
        const matchesSite = ptSite && allowedSiteSet.has(String(ptSite));
        const matchesReader = serial && allowedReaderSerials.has(serial);
        if (!matchesSite && !matchesReader) continue;
      }
      const uid = normalizeUid(pt.rfid_uid || pt.badge_uid || pt.uid);
      if (!uid || assignedUidSet.has(uid)) continue;
      if (!seen.has(uid)) {
        seen.set(uid, {
          uid,
          date: pt.date || pt.date_heure || pt.horodatage || pt.cree_le,
          serial: pt.serial_pointeuse || pt.pointeuse_serial || '',
        });
      }
    }
    return Array.from(seen.values());
  }, [recentRfidEvents, assignedUidSet, allowedSiteSet, allowedReaderSerials]);

  const lastScanByEmpId = useMemo(() => {
    const map = {};
    for (const pt of recentRfidEvents) {
      if (!pt.employe_id) continue;
      const key = String(pt.employe_id);
      if (!map[key]) {
        map[key] = pt.date || pt.date_heure || pt.horodatage || pt.cree_le;
      }
    }
    return map;
  }, [recentRfidEvents]);

  const updateBadgeMutation = useMutation({
    mutationFn: ({ id, payload }) => employesApi.update(id, payload),
    onSuccess: (_, vars) => {
      markLocalEntityMutation('employe', vars.id);
      qc.invalidateQueries({ queryKey: ['rfid-badges-employes'] });
      qc.invalidateQueries({ queryKey: ['employes'] });
      qc.invalidateQueries({ queryKey: ['employes-lookup'] });
      setEditingEmp(null);
      setPendingAssignUid('');
      setModalError('');
      setRfidEnrolInfo(null);
      setRfidEnrolError('');
      notify({
        nature: 'enrolement',
        tone: 'success',
        title: 'Badge RFID mis à jour',
        message: vars.successMessage || 'Enregistrement effectué',
      });
    },
    onError: (e) => {
      setModalError(e.message || 'Impossible de mettre à jour le badge.');
      Alert.alert('Erreur', e.message || 'Impossible de mettre à jour le badge.');
    },
  });

  const modalReaders = useMemo(() => {
    if (!editingEmp) return [];
    return [...rfidReaders]
      .filter((r) => !editingEmp.entreprise_id || !r.entreprise_id || String(r.entreprise_id) === String(editingEmp.entreprise_id))
      .sort((a, b) => Number(isTerminalOnline(b)) - Number(isTerminalOnline(a)));
  }, [editingEmp, rfidReaders]);

  useEffect(() => {
    if (!editingEmp) return;
    if (modalReaders.length > 0 && !modalReaders.some((r) => r.serial === selectedReaderSerial)) {
      const onlineFirst = modalReaders.find((r) => isTerminalOnline(r)) || modalReaders[0];
      setSelectedReaderSerial(onlineFirst?.serial || '');
    } else if (modalReaders.length === 0 && selectedReaderSerial) {
      setSelectedReaderSerial('');
    }
  }, [editingEmp, modalReaders, selectedReaderSerial]);

  const startRfidEnrollMutation = useMutation({
    mutationFn: ({ id, payload }) => employesApi.enroll(id, payload),
    onSuccess: (data, vars) => {
      setRfidEnrolError('');
      setRfidEnrolInfo({ ...data, serial: vars.payload?.serial || selectedReaderSerial });
      markLocalEntityMutation('enrolement', vars.id);
      notify({
        nature: 'enrolement',
        tone: 'info',
        title: 'Lecteur RFID prêt',
        message: `Passez le badge devant ${vars.payload?.serial || selectedReaderSerial}`,
      });
    },
    onError: (e) => {
      if (e.data?.enrollment_id) {
        setRfidEnrolError('');
        setRfidEnrolInfo({
          enrollment_id: e.data.enrollment_id,
          expire_le: e.data.expire_le,
          serial: selectedReaderSerial,
        });
      } else {
        setRfidEnrolError(e.message || "Impossible de démarrer l'enrôlement RFID sur le lecteur.");
      }
    },
  });

  const rfidEnrolId = rfidEnrolInfo?.enrollment_id;
  const rfidEnrolStatusQuery = useQuery({
    queryKey: ['rfid-enrollment-status', rfidEnrolId],
    queryFn: () => employesApi.getEnrollmentStatus(rfidEnrolId),
    enabled: Boolean(editingEmp && rfidEnrolId),
    refetchInterval: (query) => {
      const st = query.state.data?.status;
      return !st || st === 'pending' ? 2500 : false;
    },
  });

  const liveRfidEnrol = rfidEnrolStatusQuery.data;
  const liveRfidStatus = liveRfidEnrol?.status || (rfidEnrolId ? 'pending' : null);

  useEffect(() => {
    if (!rfidEnrolId || !liveRfidStatus || liveRfidStatus === 'pending') return;
    const key = `${rfidEnrolId}:${liveRfidStatus}`;
    if (lastRfidEnrolKeyRef.current === key) return;
    lastRfidEnrolKeyRef.current = key;
    if (liveRfidStatus === 'done') {
      const capturedUid = normalizeUid(
        liveRfidEnrol?.rfid_uid ||
          liveRfidEnrol?.badge_uid ||
          liveRfidEnrol?.uid ||
          liveRfidEnrol?.employe?.rfid_uid ||
          ''
      );
      if (capturedUid) {
        setUidInput(capturedUid);
      }
      qc.invalidateQueries({ queryKey: ['rfid-badges-employes'] });
      qc.invalidateQueries({ queryKey: ['employes'] });
      qc.invalidateQueries({ queryKey: ['employes-lookup'] });
      qc.invalidateQueries({ queryKey: ['rfid-recent-pointages'] });
      notify({
        nature: 'enrolement',
        tone: 'success',
        title: 'Badge RFID capturé',
        message: capturedUid ? `UID détecté : ${capturedUid}` : 'Enrôlement terminé sur le lecteur',
      });
    } else if (liveRfidStatus === 'error' || liveRfidStatus === 'expired' || liveRfidStatus === 'timeout') {
      setRfidEnrolError(
        liveRfidEnrol?.message ||
          (liveRfidStatus === 'expired' || liveRfidStatus === 'timeout'
            ? 'Délai dépassé : aucun badge présenté dans le temps imparti.'
            : 'Échec de lecture du badge sur le lecteur.')
      );
    }
  }, [rfidEnrolId, liveRfidStatus, liveRfidEnrol, qc]);

  if (activeTab === 'pointages') {
    return <PointagesScreen defaultMethode="rfid" onNavigateAdmin={onNavigateAdmin} />;
  }

  if (entreprises.isLoading || entreprises.isModulesLoading) {
    return <Loading />;
  }

  if (subscribedEnts.length === 0) {
    return (
      <View style={s.container}>
        <Card>
          <Text style={s.title}>Module RFID & Badges</Text>
          <Text style={s.muted}>
            {isGlobal
              ? "Aucune entreprise n'a encore activé le module RFID. Activez-le dans Administration > Équipements & Licences."
              : "Le module RFID & Badges n'est pas activé sur votre entreprise."}
          </Text>
          {isGlobal && onNavigateAdmin && (
            <Button
              title="Ouvrir Équipements & Licences"
              onPress={onNavigateAdmin}
              style={{ marginTop: 12, backgroundColor: '#7C3AED' }}
            />
          )}
        </Card>
      </View>
    );
  }

  const onlineReaders = rfidReaders.filter(isTerminalOnline).length;
  const offlineReaders = rfidReaders.length - onlineReaders;
  const badgedEmployees = scopedEmployees.filter((e) => Boolean(getBadgeUid(e)));
  const activeBadgesCount = scopedEmployees.filter((e) => getBadgeStatus(e) === 'actif').length;
  const unbadgedEmployees = scopedEmployees.filter((e) => !getBadgeUid(e));
  const blockedBadges = scopedEmployees.filter((e) => {
    const st = getBadgeStatus(e);
    return st === 'suspendu' || st === 'perdu';
  });
  const rejectedCount = recentRfidEvents.filter((pt) => {
    const res = String(pt.resultat || '').toLowerCase();
    return res === 'refuse' || res === 'inconnu' || !pt.employe_id;
  }).length;

  const copyUid = async (uid) => {
    if (!uid) return;
    await Clipboard.setStringAsync(String(uid));
    Alert.alert('Copié', `UID « ${uid} » copié.`);
  };

  const openBadgeModal = (emp, presetUid = '') => {
    setEditingEmp(emp);
    setUidInput(normalizeUid(presetUid || getBadgeUid(emp)));
    const st = getBadgeStatus(emp);
    setStatusInput(st === 'none' ? 'actif' : st);
    setModalError('');
    setRfidEnrolInfo(null);
    setRfidEnrolError('');
    lastRfidEnrolKeyRef.current = '';
  };

  const handleSaveBadge = () => {
    if (!editingEmp) return;
    const cleaned = normalizeUid(uidInput);
    if (!cleaned || cleaned.length < 4) {
      setModalError('Veuillez saisir un UID de badge valide (au moins 4 caractères).');
      return;
    }
    const conflict = scopedEmployees.find(
      (other) =>
        String(other.id) !== String(editingEmp.id) &&
        normalizeUid(getBadgeUid(other)) === cleaned
    );
    if (conflict) {
      const conflictName = [conflict.prenom, conflict.nom].filter(Boolean).join(' ') || `#${conflict.id}`;
      setModalError(`Cet UID (${cleaned}) est déjà attribué à ${conflictName}.`);
      return;
    }
    const empName = [editingEmp.prenom, editingEmp.nom].filter(Boolean).join(' ') || 'Employé';
    updateBadgeMutation.mutate({
      id: editingEmp.id,
      payload: { rfid_uid: cleaned, badge_statut: statusInput },
      successMessage: `Badge ${cleaned} enregistré pour ${empName}.`,
    });
  };

  const handleToggleSuspend = (emp) => {
    const st = getBadgeStatus(emp);
    const nextStatus = st === 'actif' ? 'suspendu' : 'actif';
    const empName = [emp.prenom, emp.nom].filter(Boolean).join(' ') || 'Employé';
    updateBadgeMutation.mutate({
      id: emp.id,
      payload: { badge_statut: nextStatus },
      successMessage:
        nextStatus === 'suspendu'
          ? `Badge de ${empName} suspendu.`
          : `Badge de ${empName} réactivé.`,
    });
  };

  const confirmUnlinkBadge = (emp) => {
    const empName = [emp.prenom, emp.nom].filter(Boolean).join(' ') || 'Employé';
    Alert.alert(
      'Retirer le badge RFID',
      `Dissocier le badge ${getBadgeUid(emp)} de ${empName} ?`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Retirer',
          style: 'destructive',
          onPress: () =>
            updateBadgeMutation.mutate({
              id: emp.id,
              payload: { rfid_uid: null, badge_statut: null },
              successMessage: `Badge dissocié pour ${empName}.`,
            }),
        },
      ]
    );
  };

  if (activeTab === 'badges') {
    const filteredEmployees = scopedEmployees.filter((emp) => {
      const uid = getBadgeUid(emp);
      const st = getBadgeStatus(emp);
      if (badgeFilter === 'with_badge' && !uid) return false;
      if (badgeFilter === 'without_badge' && uid) return false;
      if (badgeFilter === 'blocked' && st !== 'suspendu' && st !== 'perdu') return false;
      if (badgeSearch.trim()) {
        const q = badgeSearch.toLowerCase();
        const hay = `${emp.prenom || ''} ${emp.nom || ''} ${emp.matricule || ''} ${uid} ${emp.poste || ''} ${emp.site_nom || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const badgeHeaders = ['Employé', 'Matricule', 'Entreprise', 'Site', 'Département', 'UID Badge', 'Statut Badge', 'Dernier passage RFID'];
    const buildBadgeRows = () =>
      filteredEmployees.map((emp) => {
        const st = getBadgeStatus(emp);
        return [
          [emp.prenom, emp.nom].filter(Boolean).join(' ') || `#${emp.id}`,
          emp.matricule || '',
          emp.entreprise_nom || entMap[String(emp.entreprise_id)] || '',
          emp.site_nom || '',
          emp.departement_nom || '',
          getBadgeUid(emp) || '—',
          BADGE_STATUS_META[st]?.label || st,
          lastScanByEmpId[String(emp.id)] ? formatDateTime(lastScanByEmpId[String(emp.id)]) : '—',
        ];
      });

    return (
      <View style={s.container}>
        <ScrollView
          contentContainerStyle={{ paddingBottom: 32 }}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={employesQuery.isRefetching || recentRfidQuery.isRefetching}
              onRefresh={() => {
                employesQuery.refetch();
                recentRfidQuery.refetch();
              }}
            />
          }
        >
          <Text style={s.title}>Badges & Porteurs RFID</Text>
          <Text style={s.muted}>
            {activeBadgesCount} actif(s) · {blockedBadges.length} bloqué(s) · {unbadgedEmployees.length} sans badge
          </Text>

          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
            <TouchableOpacity
              style={[s.miniBtn, { paddingVertical: 7, paddingHorizontal: 10 }, filteredEmployees.length === 0 && { opacity: 0.5 }]}
              disabled={filteredEmployees.length === 0}
              onPress={() => exportToCSV('badges_rfid.csv', badgeHeaders, buildBadgeRows())}
            >
              <Ionicons name="document-text-outline" size={14} color={colors.success} />
              <Text style={s.miniBtnText}>CSV</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.miniBtn, { paddingVertical: 7, paddingHorizontal: 10 }, filteredEmployees.length === 0 && { opacity: 0.5 }]}
              disabled={filteredEmployees.length === 0}
              onPress={() =>
                exportToPDF({
                  title: 'Annuaire des Badges RFID',
                  subtitle: `${filteredEmployees.length} employé(s) · ${activeBadgesCount} actif(s) · ${blockedBadges.length} bloqué(s)`,
                  filename: 'badges_rfid.pdf',
                  headers: badgeHeaders,
                  rows: buildBadgeRows(),
                })
              }
            >
              <Ionicons name="download-outline" size={14} color={colors.danger} />
              <Text style={s.miniBtnText}>PDF</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.miniBtn, { paddingVertical: 7, paddingHorizontal: 10 }, filteredEmployees.length === 0 && { opacity: 0.5 }]}
              disabled={filteredEmployees.length === 0}
              onPress={() =>
                printTableDocument({
                  title: 'Annuaire des Badges RFID',
                  subtitle: `${filteredEmployees.length} employé(s) · ${activeBadgesCount} actif(s) · ${blockedBadges.length} bloqué(s)`,
                  headers: badgeHeaders,
                  rows: buildBadgeRows(),
                })
              }
            >
              <Ionicons name="print-outline" size={14} color={colors.primary} />
              <Text style={s.miniBtnText}>Imprimer</Text>
            </TouchableOpacity>
          </View>

          <View style={{ marginTop: 10 }}>
            <ModuleScopeBar
              entreprises={subscribedEnts}
              allowAllEnts={isGlobal}
              showSite
              showDept
            />
          </View>

          {unknownBadgeUids.length > 0 && canWriteEmployes && (
            <View style={s.alertBox}>
              <Text style={s.alertTitle}>Badges inconnus scannés récemment</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {unknownBadgeUids.slice(0, 4).map((item) => (
                  <TouchableOpacity
                    key={item.uid}
                    style={s.unknownChip}
                    onPress={() => {
                      setPendingAssignUid(item.uid);
                      setBadgeFilter('without_badge');
                    }}
                  >
                    <Text style={s.unknownUid}>{item.uid}</Text>
                    <Text style={s.unknownAction}>Attribuer</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}

          {!!pendingAssignUid && (
            <View style={s.pendingBar}>
              <Text style={s.pendingText}>
                UID {pendingAssignUid} sélectionné : touchez un employé ci-dessous.
              </Text>
              <TouchableOpacity onPress={() => setPendingAssignUid('')}>
                <Text style={s.pendingCancel}>Annuler</Text>
              </TouchableOpacity>
            </View>
          )}

          <TextInput
            style={s.input}
            placeholder="Rechercher nom, matricule, UID badge..."
            placeholderTextColor={colors.textMuted}
            value={badgeSearch}
            onChangeText={setBadgeSearch}
          />

          <View style={s.filtersRow}>
            {[
              ['all', `Tous (${scopedEmployees.length})`],
              ['with_badge', `Avec (${badgedEmployees.length})`],
              ['without_badge', `Sans (${unbadgedEmployees.length})`],
              ['blocked', `Bloqués (${blockedBadges.length})`],
            ].map(([key, label]) => (
              <TouchableOpacity
                key={key}
                style={[s.chip, badgeFilter === key && s.chipActive]}
                onPress={() => setBadgeFilter(key)}
              >
                <Text style={[s.chipText, badgeFilter === key && s.chipTextActive]}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {employesQuery.isLoading ? (
            <Loading />
          ) : filteredEmployees.length === 0 ? (
            <EmptyState message="Aucun employé trouvé pour ce filtre" />
          ) : (
            filteredEmployees.map((emp) => {
              const uid = getBadgeUid(emp);
              const st = getBadgeStatus(emp);
              const meta = BADGE_STATUS_META[st] || BADGE_STATUS_META.none;
              const fullName = [emp.prenom, emp.nom].filter(Boolean).join(' ') || `Employé #${emp.id}`;
              const lastScan = lastScanByEmpId[String(emp.id)];
              const subLine = [
                emp.matricule ? `Mat. ${emp.matricule}` : null,
                emp.entreprise_nom || entMap[String(emp.entreprise_id)] || null,
                emp.site_nom,
                emp.departement_nom,
              ]
                .filter(Boolean)
                .join(' · ');

              return (
                <Card key={emp.id}>
                  <View style={s.cardTop}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={s.empName}>{fullName}</Text>
                      {!!subLine && <Text style={s.smallMuted}>{subLine}</Text>}
                    </View>
                    <Badge label={meta.label} tone={meta.tone} />
                  </View>

                  {uid ? (
                    <View style={s.uidRow}>
                      <Text style={s.uidPill}>UID : {uid}</Text>
                      <TouchableOpacity style={s.miniBtn} onPress={() => copyUid(uid)}>
                        <Ionicons name="copy-outline" size={14} color={colors.text} />
                        <Text style={s.miniBtnText}>Copier</Text>
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <Text style={[s.smallMuted, { marginTop: 6 }]}>Aucun badge attribué</Text>
                  )}

                  {!!lastScan && (
                    <Text style={[s.smallMuted, { marginTop: 4 }]}>
                      Dernier badgeage : {formatDateTime(lastScan)}
                    </Text>
                  )}

                  {canWriteEmployes && (
                    <View style={s.actionsRow}>
                      {!uid ? (
                        <TouchableOpacity
                          style={s.primaryActionBtn}
                          onPress={() => openBadgeModal(emp, pendingAssignUid)}
                        >
                          <Ionicons name="add" size={15} color="#fff" />
                          <Text style={s.primaryActionText}>
                            {pendingAssignUid ? `Associer ${pendingAssignUid}` : 'Associer un badge'}
                          </Text>
                        </TouchableOpacity>
                      ) : (
                        <>
                          <TouchableOpacity style={s.miniBtn} onPress={() => openBadgeModal(emp)}>
                            <Ionicons name="create-outline" size={14} color={colors.text} />
                            <Text style={s.miniBtnText}>Modifier</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[
                              s.miniBtn,
                              { borderColor: st === 'actif' ? colors.warning : colors.success },
                            ]}
                            onPress={() => handleToggleSuspend(emp)}
                          >
                            <Text
                              style={[
                                s.miniBtnText,
                                { color: st === 'actif' ? colors.warningText : colors.successText },
                              ]}
                            >
                              {st === 'actif' ? 'Suspendre' : 'Réactiver'}
                            </Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[s.miniBtn, { borderColor: colors.danger }]}
                            onPress={() => confirmUnlinkBadge(emp)}
                          >
                            <Text style={[s.miniBtnText, { color: colors.danger }]}>Retirer</Text>
                          </TouchableOpacity>
                        </>
                      )}
                    </View>
                  )}
                </Card>
              );
            })
          )}
        </ScrollView>

        <Modal
          visible={!!editingEmp}
          animationType="slide"
          transparent
          onRequestClose={() => setEditingEmp(null)}
        >
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          >
            <View style={s.modalBackdrop}>
              <View style={s.modalSheet}>
                <Text style={s.modalTitle}>
                  {editingEmp && getBadgeUid(editingEmp)
                    ? 'Modifier le badge RFID'
                    : 'Associer un badge RFID'}
                </Text>
                {editingEmp && (
                  <Text style={[s.muted, { marginBottom: 12 }]}>
                    {[editingEmp.prenom, editingEmp.nom].filter(Boolean).join(' ')}
                    {editingEmp.matricule ? ` · Mat. ${editingEmp.matricule}` : ''}
                  </Text>
                )}

                <Text style={s.label}>UID du badge RFID</Text>
                <TextInput
                  style={[s.input, { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', fontWeight: '700' }]}
                  placeholder="Ex. 04A29C1F"
                  placeholderTextColor={colors.textMuted}
                  value={uidInput}
                  onChangeText={(txt) => {
                    setUidInput(txt.toUpperCase());
                    if (modalError) setModalError('');
                  }}
                  autoCapitalize="characters"
                  autoCorrect={false}
                />

                {modalReaders.length > 0 && (
                  <View style={s.liveEnrollBox}>
                    <Text style={s.liveEnrollTitle}>Capture en direct sur lecteur RFID</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: 6 }}>
                      {modalReaders.map((r) => {
                        const active = selectedReaderSerial === r.serial;
                        const online = isTerminalOnline(r);
                        return (
                          <TouchableOpacity
                            key={r.id || r.serial}
                            style={[s.chip, active && s.chipActive]}
                            onPress={() => setSelectedReaderSerial(r.serial)}
                          >
                            <Text style={[s.chipText, active && s.chipTextActive]}>
                              {r.nom || r.serial} · {online ? 'En ligne' : 'Hors ligne'}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                    <Button
                      title={
                        liveRfidStatus === 'pending'
                          ? 'En attente du badge...'
                          : 'Lire un badge sur le lecteur'
                      }
                      loading={startRfidEnrollMutation.isPending}
                      disabled={!selectedReaderSerial || liveRfidStatus === 'pending'}
                      onPress={() => {
                        lastRfidEnrolKeyRef.current = '';
                        setRfidEnrolError('');
                        startRfidEnrollMutation.mutate({
                          id: editingEmp.id,
                          payload: {
                            serial: selectedReaderSerial,
                            entreprise_id: editingEmp.entreprise_id || effectiveEntId || undefined,
                            methode: 'rfid',
                            type: 'rfid',
                          },
                        });
                      }}
                      style={{ backgroundColor: '#6D28D9' }}
                    />
                    {liveRfidStatus === 'pending' && (
                      <Text style={s.liveEnrollHint}>
                        Passez le badge vierge devant {rfidEnrolInfo?.serial || selectedReaderSerial}...
                      </Text>
                    )}
                    {liveRfidStatus === 'done' && (
                      <Text style={s.liveEnrollDone}>
                        Badge capturé ! Vérifiez l&apos;UID ci-dessus puis enregistrez.
                      </Text>
                    )}
                    {!!rfidEnrolError && <Text style={s.errorText}>{rfidEnrolError}</Text>}
                  </View>
                )}

                {unknownBadgeUids.length > 0 && (
                  <View style={{ marginBottom: 12 }}>
                    <Text style={s.smallMuted}>Badges inconnus détectés :</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 6 }}>
                      {unknownBadgeUids.slice(0, 5).map((item) => (
                        <TouchableOpacity
                          key={item.uid}
                          style={[s.chip, uidInput === item.uid && s.chipActive]}
                          onPress={() => setUidInput(item.uid)}
                        >
                          <Text style={[s.chipText, uidInput === item.uid && s.chipTextActive]}>
                            {item.uid}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </View>
                )}

                <Text style={s.label}>Statut du badge</Text>
                <View style={s.filtersRow}>
                  {[
                    ['actif', 'Actif'],
                    ['suspendu', 'Suspendu'],
                    ['perdu', 'Perdu'],
                  ].map(([key, label]) => (
                    <TouchableOpacity
                      key={key}
                      style={[s.chip, statusInput === key && s.chipActive]}
                      onPress={() => setStatusInput(key)}
                    >
                      <Text style={[s.chipText, statusInput === key && s.chipTextActive]}>
                        {label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {!!modalError && <Text style={s.errorText}>{modalError}</Text>}

                <Button
                  title="Enregistrer le badge"
                  loading={updateBadgeMutation.isPending}
                  onPress={handleSaveBadge}
                  style={{ backgroundColor: '#7C3AED', marginTop: 6 }}
                />
                <TouchableOpacity
                  style={s.closeBtn}
                  onPress={() => {
                    setEditingEmp(null);
                    setModalError('');
                    setRfidEnrolInfo(null);
                    setRfidEnrolError('');
                  }}
                >
                  <Text style={s.closeBtnText}>Annuler</Text>
                </TouchableOpacity>
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={s.kpiStrip}>
        <View style={s.kpiCard}>
          <Text style={s.kpiLabel}>Lecteurs</Text>
          <Text style={s.kpiValue}>
            {onlineReaders}/{rfidReaders.length}
          </Text>
          <Text style={s.kpiSub}>
            {offlineReaders > 0 ? `${offlineReaders} hors ligne` : 'En ligne'}
          </Text>
        </View>
        <TouchableOpacity
          style={s.kpiCard}
          onPress={() => onNavigateTab?.('badges')}
          activeOpacity={0.7}
        >
          <Text style={s.kpiLabel}>Badges</Text>
          <Text style={s.kpiValue}>
            {activeBadgesCount}/{scopedEmployees.length}
          </Text>
          <Text style={[s.kpiSub, { color: colors.violet, fontWeight: '600' }]}>Gérer</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={s.kpiCard}
          onPress={() => onNavigateTab?.('pointages')}
          activeOpacity={0.7}
        >
          <Text style={s.kpiLabel}>Passages</Text>
          <Text style={s.kpiValue}>{recentRfidEvents.length}</Text>
          <Text
            style={[
              s.kpiSub,
              { color: rejectedCount > 0 ? colors.danger : colors.textMuted },
            ]}
          >
            {rejectedCount > 0 ? `${rejectedCount} refusé(s)` : 'Récents'}
          </Text>
        </TouchableOpacity>
      </View>

      <View style={{ flex: 1 }}>
        <PointeusesScreen
          navigation={navigation}
          moduleFilter="rfid"
          onNavigateAdmin={onNavigateAdmin}
        />
      </View>
    </View>
  );
}

const makeSForTheme = () => StyleSheet.create({
  container: { flex: 1, padding: spacing.md, backgroundColor: colors.background },
  title: { fontSize: 17, fontWeight: '700', color: colors.text, marginBottom: 4 },
  muted: { fontSize: 13, color: colors.textMuted },
  smallMuted: { fontSize: 12, color: colors.textMuted },
  kpiStrip: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: 2,
  },
  kpiCard: {
    flex: 1,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 10,
  },
  kpiLabel: { fontSize: 11, fontWeight: '600', color: colors.textMuted },
  kpiValue: { fontSize: 18, fontWeight: '700', color: colors.text, marginTop: 2 },
  kpiSub: { fontSize: 11, color: colors.textMuted, marginTop: 2 },
  alertBox: {
    backgroundColor: colors.warningSoft,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    borderRadius: radius.md,
    padding: 10,
    marginBottom: 10,
  },
  alertTitle: { fontSize: 12, fontWeight: '700', color: colors.warningText, marginBottom: 6 },
  unknownChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginRight: 8,
  },
  unknownUid: { fontSize: 12, fontWeight: '700', color: colors.text },
  unknownAction: { fontSize: 11, fontWeight: '700', color: colors.violet },
  pendingBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.violetSoft,
    borderWidth: 1,
    borderColor: colors.violetBorder,
    borderRadius: radius.sm,
    padding: 10,
    marginBottom: 10,
    gap: 8,
  },
  pendingText: { fontSize: 12, color: colors.violetText, flex: 1 },
  pendingCancel: { fontSize: 12, fontWeight: '700', color: colors.violet },
  input: {
    backgroundColor: colors.card,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 10,
    marginBottom: 10,
  },
  filtersRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  chipActive: { backgroundColor: '#7C3AED', borderColor: '#7C3AED' },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.text },
  chipTextActive: { color: '#fff' },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  empName: { fontSize: 15, fontWeight: '700', color: colors.text },
  uidRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8, flexWrap: 'wrap' },
  uidPill: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.violetText,
    backgroundColor: colors.violetSoft,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  primaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#7C3AED',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.sm,
  },
  primaryActionText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  miniBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.sm,
  },
  miniBtnText: { fontSize: 12, fontWeight: '600', color: colors.text },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  modalSheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: Platform.OS === 'android' ? 28 : 20,
  },
  modalTitle: { fontSize: 19, fontWeight: '700', color: colors.violetText, marginBottom: 4 },
  label: { fontSize: 12, fontWeight: '700', color: colors.textMuted, marginBottom: 6 },
  liveEnrollBox: {
    backgroundColor: colors.violetSoft,
    borderWidth: 1,
    borderColor: colors.violetBorder,
    borderRadius: radius.md,
    padding: 10,
    marginBottom: 12,
  },
  liveEnrollTitle: { fontSize: 12, fontWeight: '700', color: colors.violetText },
  liveEnrollHint: { fontSize: 12, color: colors.violetText, marginTop: 6 },
  liveEnrollDone: { fontSize: 12, color: colors.successText, fontWeight: '600', marginTop: 6 },
  errorText: { fontSize: 12, color: colors.danger, fontWeight: '600', marginBottom: 8 },
  closeBtn: { padding: 12, alignItems: 'center', marginTop: 4 },
  closeBtnText: { color: colors.danger, fontSize: 15, fontWeight: '700' },
});
