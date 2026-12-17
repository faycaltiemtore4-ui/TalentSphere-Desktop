import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CreditCard,
  Radio,
  IdCard,
  Clock,
  Search,
  Copy,
  Edit3,
  Ban,
  CheckCircle2,
  Unlink,
  AlertTriangle,
  FileSpreadsheet,
  FileText,
  Printer,
  RefreshCw,
  Plus,
} from 'lucide-react';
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
import { resolveDeviceModule } from '../../../modules/registry';
import { useScope, useResolvedEntId } from '../../../context/ScopeContext';
import ModuleScopeBar from '../../../components/ModuleScopeBar';
import { exportToCSV, exportToPDF, printTableDocument } from '../../../utils/exportReports';
import { notify, markLocalEntityMutation } from '../../../utils/notifyBus';
import { isTerminalOnline } from '../../../utils/terminalUtils';
import Card from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import { Loading, EmptyState } from '../../../components/feedback/States';
import { colors } from '../../../theme/colors';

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
  const [feedback, setFeedback] = useState(null);
  const [editingEmp, setEditingEmp] = useState(null);
  const [uidInput, setUidInput] = useState('');
  const [statusInput, setStatusInput] = useState('actif');
  const [modalError, setModalError] = useState('');
  const [confirmUnlinkId, setConfirmUnlinkId] = useState(null);
  const [pendingAssignUid, setPendingAssignUid] = useState('');
  const [selectedReaderSerial, setSelectedReaderSerial] = useState('');
  const [rfidEnrolInfo, setRfidEnrolInfo] = useState(null);
  const [rfidEnrolError, setRfidEnrolError] = useState('');
  const lastRfidEnrolKeyRef = useRef('');

  const pointeusesQuery = useQuery({
    queryKey: ['pointeuses', 'all'],
    queryFn: () => pointeusesApi.list({ tous: 1 }),
    enabled: activeTab !== 'pointages',
  });

  const entreprises = useEntreprisesWithModules();
  const allEnts = useMemo(() => entreprises.data || [], [entreprises.data]);

  const rfidEntIdsFromDevices = useMemo(() => {
    const ids = new Set();
    for (const p of pointeusesQuery.data || []) {
      if (p.statut === 'archive') continue;
      if (resolveDeviceModule(p) === 'rfid' && p.entreprise_id) {
        ids.add(String(p.entreprise_id));
      }
    }
    return ids;
  }, [pointeusesQuery.data]);

  const subscribedEnts = useMemo(
    () =>
      allEnts.filter(
        (e) =>
          (e.modules_actifs || []).includes('rfid') ||
          rfidEntIdsFromDevices.has(String(e.id))
      ),
    [allEnts, rfidEntIdsFromDevices]
  );
  const effectiveEntId = useResolvedEntId(subscribedEnts, {
    allowAll: isGlobal,
    defaultAll: isGlobal,
  });
  const subscribedEntIds = useMemo(
    () => new Set(subscribedEnts.map((e) => String(e.id))),
    [subscribedEnts]
  );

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
      if (p.statut === 'archive') return false;
      if (resolveDeviceModule(p) !== 'rfid') return false;
      if (effectiveEntId && String(p.entreprise_id || '') !== String(effectiveEntId)) return false;
      if (allowedSiteSet && (!p.site_id || !allowedSiteSet.has(String(p.site_id)))) return false;
      if (selectedSiteId && String(p.site_id) !== String(selectedSiteId)) return false;
      if (selectedDeptId && String(p.departement_id) !== String(selectedDeptId)) return false;
      return true;
    });
  }, [pointeusesQuery.data, effectiveEntId, allowedSiteSet, selectedSiteId, selectedDeptId]);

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
      setConfirmUnlinkId(null);
      setPendingAssignUid('');
      setModalError('');
      setRfidEnrolInfo(null);
      setRfidEnrolError('');
      const msg = vars.successMessage || 'Badge RFID mis à jour';
      setFeedback({ type: 'success', message: msg });
      notify({
        nature: 'enrolement',
        tone: 'success',
        title: 'Badge RFID mis à jour',
        message: msg,
      });
    },
    onError: (e) => {
      setModalError(e.message || 'Impossible de mettre à jour le badge.');
      setFeedback({ type: 'error', message: e.message || 'Erreur lors de la mise à jour.' });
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
            : "Échec de lecture du badge sur le lecteur.")
      );
    }
  }, [rfidEnrolId, liveRfidStatus, liveRfidEnrol, qc]);

  if (activeTab === 'pointages') {
    return <PointagesScreen defaultMethode="rfid" onNavigateAdmin={onNavigateAdmin} />;
  }

  if (entreprises.isLoading || entreprises.isModulesLoading) {
    return <Loading />;
  }

  if (subscribedEnts.length === 0 && rfidEntIdsFromDevices.size === 0) {
    return (
      <Card>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <CreditCard size={22} color={colors.violet} />
          <div style={{ fontSize: 16, fontWeight: 700, color: colors.text }}>
            Module RFID & Badges
          </div>
        </div>
        <div style={{ fontSize: 14, color: colors.textMuted, lineHeight: '20px', marginBottom: 12 }}>
          {isGlobal
            ? "Aucune entreprise n'a encore activé le module RFID. Activez-le et ajoutez un lecteur RFID dans Administration > Équipements & Licences."
            : "Le module RFID & Badges n'est pas activé sur votre entreprise. Contactez votre administrateur."}
        </div>
        {isGlobal && onNavigateAdmin && (
          <button
            type="button"
            className="btn"
            style={{ backgroundColor: colors.violet }}
            onClick={onNavigateAdmin}
          >
            Ouvrir Équipements & Licences
          </button>
        )}
      </Card>
    );
  }

  const onlineReaders = rfidReaders.filter(isTerminalOnline).length;
  const offlineReaders = rfidReaders.length - onlineReaders;
  const pendingOffline = rfidReaders.reduce((sum, r) => sum + Number(r.offline_pending || 0), 0);
  const weakWifiReaders = rfidReaders.filter((r) => r.rssi != null && Number(r.rssi) < -80).length;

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
    try {
      await navigator.clipboard.writeText(String(uid));
      setFeedback({ type: 'success', message: `UID « ${uid} » copié.` });
    } catch {
      setFeedback({ type: 'error', message: 'Copie impossible' });
    }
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

  const handleSaveBadge = (e) => {
    e.preventDefault();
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

  const handleUnlinkBadge = (emp) => {
    const empName = [emp.prenom, emp.nom].filter(Boolean).join(' ') || 'Employé';
    updateBadgeMutation.mutate({
      id: emp.id,
      payload: { rfid_uid: null, badge_statut: null },
      successMessage: `Badge dissocié pour ${empName}.`,
    });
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
        const hay = `${emp.prenom || ''} ${emp.nom || ''} ${emp.matricule || ''} ${uid} ${emp.poste || ''} ${emp.site_nom || ''} ${emp.departement_nom || ''}`.toLowerCase();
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

    const handleExportBadges = () => {
      exportToCSV('badges_rfid.csv', badgeHeaders, buildBadgeRows());
    };

    const handleExportBadgesPdf = () => {
      exportToPDF({
        title: 'Annuaire des Badges RFID',
        subtitle: `${filteredEmployees.length} employé(s) · ${activeBadgesCount} badge(s) actif(s) · ${blockedBadges.length} bloqué(s)/perdu(s)`,
        filename: 'badges_rfid.pdf',
        headers: badgeHeaders,
        rows: buildBadgeRows(),
      });
    };

    const handlePrintBadges = () => {
      printTableDocument({
        title: 'Annuaire des Badges RFID',
        subtitle: `${filteredEmployees.length} employé(s) · ${activeBadgesCount} badge(s) actif(s) · ${blockedBadges.length} bloqué(s)/perdu(s)`,
        headers: badgeHeaders,
        rows: buildBadgeRows(),
      });
    };

    return (
      <div>
        {feedback && (
          <div className={`toast-banner ${feedback.type === 'error' ? 'toast-error' : 'toast-success'}`}>
            <span>{feedback.message}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', fontWeight: 700 }}
            >
              ✕
            </button>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 700, color: colors.text }}>
              Annuaire & Attribution des Badges RFID
            </div>
            <div style={{ fontSize: 13, color: colors.textMuted, fontVariantNumeric: 'tabular-nums' }}>
              {activeBadgesCount} actif(s) · {blockedBadges.length} bloqué(s)/perdu(s) · {unbadgedEmployees.length} sans badge
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={handleExportBadges}
              disabled={filteredEmployees.length === 0}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '7px 11px',
                borderRadius: 8,
                border: `1px solid ${colors.border}`,
                backgroundColor: colors.surfaceMuted,
                color: colors.text,
                fontSize: 13,
                fontWeight: 600,
                cursor: filteredEmployees.length === 0 ? 'not-allowed' : 'pointer',
                opacity: filteredEmployees.length === 0 ? 0.5 : 1,
              }}
            >
              <FileSpreadsheet size={15} color={colors.success} />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={handleExportBadgesPdf}
              disabled={filteredEmployees.length === 0}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '7px 11px',
                borderRadius: 8,
                border: `1px solid ${colors.border}`,
                backgroundColor: colors.surfaceMuted,
                color: colors.text,
                fontSize: 13,
                fontWeight: 600,
                cursor: filteredEmployees.length === 0 ? 'not-allowed' : 'pointer',
                opacity: filteredEmployees.length === 0 ? 0.5 : 1,
              }}
            >
              <FileText size={15} color={colors.danger} />
              <span>PDF</span>
            </button>
            <button
              type="button"
              onClick={handlePrintBadges}
              disabled={filteredEmployees.length === 0}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '7px 11px',
                borderRadius: 8,
                border: `1px solid ${colors.border}`,
                backgroundColor: colors.surfaceMuted,
                color: colors.text,
                fontSize: 13,
                fontWeight: 600,
                cursor: filteredEmployees.length === 0 ? 'not-allowed' : 'pointer',
                opacity: filteredEmployees.length === 0 ? 0.5 : 1,
              }}
            >
              <Printer size={15} color={colors.primary} />
              <span>Imprimer</span>
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                employesQuery.refetch();
                recentRfidQuery.refetch();
              }}
              title="Actualiser"
            >
              <RefreshCw
                size={18}
                style={employesQuery.isRefetching ? { animation: 'spin 0.8s linear infinite' } : undefined}
              />
            </button>
          </div>
        </div>

        <ModuleScopeBar
          entreprises={subscribedEnts}
          allowAllEnts={isGlobal}
          defaultAllEnts={isGlobal}
          showSite
          showDept
        />

        {unknownBadgeUids.length > 0 && canWriteEmployes && (
          <div
            style={{
              backgroundColor: colors.warningSoft,
              border: `1px solid ${colors.warningBorder}`,
              borderRadius: 10,
              padding: 12,
              marginBottom: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700, color: colors.warningText, marginBottom: 6 }}>
              <AlertTriangle size={15} />
              <span>Badges inconnus récemment présentés sur les lecteurs</span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {unknownBadgeUids.slice(0, 4).map((item) => (
                <div
                  key={item.uid}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    backgroundColor: colors.card,
                    border: `1px solid ${colors.warningBorder}`,
                    borderRadius: 8,
                    padding: '6px 10px',
                    fontSize: 12,
                  }}
                >
                  <span style={{ fontFamily: 'monospace', fontWeight: 700, color: colors.text }}>
                    {item.uid}
                  </span>
                  <span style={{ color: colors.textMuted }}>
                    {item.serial ? `(${item.serial})` : ''} {formatDateTime(item.date)}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingAssignUid(item.uid);
                      setBadgeFilter('without_badge');
                      setFeedback({
                        type: 'success',
                        message: `UID ${item.uid} prêt : cliquez sur « Associer un badge » sur l'employé cible.`,
                      });
                    }}
                    style={{
                      border: 'none',
                      backgroundColor: colors.violet,
                      color: '#fff',
                      borderRadius: 6,
                      padding: '4px 8px',
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Attribuer
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {pendingAssignUid && (
          <div
            style={{
              backgroundColor: colors.violetSoft,
              border: `1px solid ${colors.violetBorder}`,
              borderRadius: 8,
              padding: '8px 12px',
              marginBottom: 10,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: 13,
              color: colors.violetText,
            }}
          >
            <span>
              Attribution en cours pour l&apos;UID <strong style={{ fontFamily: 'monospace' }}>{pendingAssignUid}</strong> — sélectionnez un employé ci-dessous.
            </span>
            <button
              type="button"
              onClick={() => setPendingAssignUid('')}
              style={{ border: 'none', background: 'none', color: colors.violetText, fontWeight: 700, cursor: 'pointer' }}
            >
              Annuler
            </button>
          </div>
        )}

        <div style={{ position: 'relative', marginBottom: 10 }}>
          <Search
            size={15}
            color={colors.textMuted}
            style={{ position: 'absolute', left: 12, top: 13, pointerEvents: 'none' }}
          />
          <input
            className="input"
            placeholder="Rechercher par nom, matricule, UID badge, poste..."
            value={badgeSearch}
            onChange={(e) => setBadgeSearch(e.target.value)}
            style={{ paddingLeft: 36, marginBottom: 0 }}
          />
        </div>

        <div style={{ display: 'flex', gap: 6, marginBottom: 14, flexWrap: 'wrap' }}>
          {[
            ['all', `Tous (${scopedEmployees.length})`],
            ['with_badge', `Avec badge (${badgedEmployees.length})`],
            ['without_badge', `Sans badge (${unbadgedEmployees.length})`],
            ['blocked', `Suspendus / Perdus (${blockedBadges.length})`],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setBadgeFilter(key)}
              style={{
                padding: '6px 12px',
                borderRadius: 8,
                border: `1px solid ${badgeFilter === key ? colors.violet : colors.border}`,
                backgroundColor: badgeFilter === key ? colors.violet : colors.card,
                color: badgeFilter === key ? '#fff' : colors.text,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {employesQuery.isLoading ? (
          <Loading />
        ) : filteredEmployees.length === 0 ? (
          <EmptyState message="Aucun employé trouvé pour ce filtre" />
        ) : (
          filteredEmployees.map((emp) => {
            const uid = getBadgeUid(emp);
            const st = getBadgeStatus(emp);
            const statusMeta = BADGE_STATUS_META[st] || BADGE_STATUS_META.none;
            const fullName = [emp.prenom, emp.nom].filter(Boolean).join(' ') || `Employé #${emp.id}`;
            const lastScan = lastScanByEmpId[String(emp.id)];
            const subMeta = [
              emp.matricule ? `Matricule ${emp.matricule}` : null,
              emp.entreprise_nom || entMap[String(emp.entreprise_id)] || null,
              emp.site_nom,
              emp.departement_nom,
              emp.poste,
            ]
              .filter(Boolean)
              .join(' · ');

            return (
              <Card key={emp.id} style={{ marginBottom: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                  <div style={{ flex: 1, minWidth: 220 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <IdCard size={17} color={uid ? colors.violet : colors.textMuted} />
                      <span style={{ fontSize: 15, fontWeight: 700, color: colors.text }}>
                        {fullName}
                      </span>
                      <Badge label={statusMeta.label} tone={statusMeta.tone} />
                    </div>
                    {subMeta && (
                      <div style={{ fontSize: 12, color: colors.textMuted, marginTop: 4 }}>
                        {subMeta}
                      </div>
                    )}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 6, flexWrap: 'wrap', fontSize: 12 }}>
                      {uid ? (
                        <>
                          <span
                            style={{
                              fontFamily: 'monospace',
                              fontWeight: 700,
                              color: colors.violetText,
                              backgroundColor: colors.violetSoft,
                              padding: '3px 8px',
                              borderRadius: 6,
                              border: `1px solid ${colors.violetBorder}`,
                            }}
                          >
                            UID : {uid}
                          </span>
                          <button
                            type="button"
                            onClick={() => copyUid(uid)}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              border: `1px solid ${colors.border}`,
                              backgroundColor: colors.surfaceMuted,
                              borderRadius: 6,
                              padding: '3px 8px',
                              fontSize: 11,
                              fontWeight: 600,
                              color: colors.text,
                              cursor: 'pointer',
                            }}
                          >
                            <Copy size={11} />
                            <span>Copier</span>
                          </button>
                        </>
                      ) : (
                        <span style={{ color: colors.textMuted }}>Aucun badge RFID attribué</span>
                      )}
                      {lastScan && (
                        <span style={{ color: colors.textMuted, fontVariantNumeric: 'tabular-nums' }}>
                          Dernier badgeage : {formatDateTime(lastScan)}
                        </span>
                      )}
                    </div>
                  </div>

                  {canWriteEmployes && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      {!uid ? (
                        <button
                          type="button"
                          onClick={() => openBadgeModal(emp, pendingAssignUid)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            padding: '7px 12px',
                            borderRadius: 8,
                            border: 'none',
                            backgroundColor: colors.violet,
                            color: '#fff',
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          <Plus size={14} />
                          <span>{pendingAssignUid ? `Associer ${pendingAssignUid}` : 'Associer un badge'}</span>
                        </button>
                      ) : confirmUnlinkId === emp.id ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <button
                            type="button"
                            disabled={updateBadgeMutation.isPending}
                            onClick={() => handleUnlinkBadge(emp)}
                            style={{
                              padding: '6px 10px',
                              borderRadius: 6,
                              border: 'none',
                              backgroundColor: colors.danger,
                              color: '#fff',
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            Confirmer retrait
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmUnlinkId(null)}
                            style={{
                              padding: '6px 10px',
                              borderRadius: 6,
                              border: `1px solid ${colors.border}`,
                              backgroundColor: colors.surfaceMuted,
                              color: colors.text,
                              fontSize: 12,
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            Annuler
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => openBadgeModal(emp)}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              padding: '6px 10px',
                              borderRadius: 8,
                              border: `1px solid ${colors.border}`,
                              backgroundColor: colors.surfaceMuted,
                              color: colors.text,
                              fontSize: 12,
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            <Edit3 size={13} />
                            <span>Modifier</span>
                          </button>
                          <button
                            type="button"
                            disabled={updateBadgeMutation.isPending}
                            onClick={() => handleToggleSuspend(emp)}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              padding: '6px 10px',
                              borderRadius: 8,
                              border: `1px solid ${st === 'actif' ? colors.warningBorder : colors.successBorder}`,
                              backgroundColor: st === 'actif' ? colors.warningSoft : colors.successSoft,
                              color: st === 'actif' ? colors.warningText : colors.successText,
                              fontSize: 12,
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            {st === 'actif' ? <Ban size={13} /> : <CheckCircle2 size={13} />}
                            <span>{st === 'actif' ? 'Suspendre' : 'Réactiver'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmUnlinkId(emp.id)}
                            title="Dissocier ce badge"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              padding: '6px 10px',
                              borderRadius: 8,
                              border: `1px solid ${colors.dangerBorder}`,
                              backgroundColor: colors.dangerSoft,
                              color: colors.dangerText,
                              fontSize: 12,
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            <Unlink size={13} />
                            <span>Retirer</span>
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </Card>
            );
          })
        )}

        {editingEmp && (
          <div className="modal-backdrop">
            <div className="modal-sheet">
              <h3 style={{ margin: '0 0 6px', fontSize: 19, color: colors.text }}>
                {getBadgeUid(editingEmp) ? 'Modifier le badge RFID' : 'Associer un badge RFID'}
              </h3>
              <div style={{ fontSize: 13, color: colors.textMuted, marginBottom: 14 }}>
                {[editingEmp.prenom, editingEmp.nom].filter(Boolean).join(' ')}
                {editingEmp.matricule ? ` · Matricule ${editingEmp.matricule}` : ''}
              </div>

              <form onSubmit={handleSaveBadge}>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                  Identifiant unique du badge (UID hexadécimal ou décimal)
                </label>
                <input
                  className="input"
                  placeholder="Ex. 04A29C1F ou 04:A2:9C:1F"
                  value={uidInput}
                  onChange={(e) => {
                    setUidInput(e.target.value.toUpperCase());
                    if (modalError) setModalError('');
                  }}
                  style={{ fontFamily: 'monospace', fontWeight: 700 }}
                  autoFocus
                />

                {modalReaders.length > 0 && (
                  <div
                    style={{
                      backgroundColor: colors.violetSoft,
                      border: `1px solid ${colors.violetBorder}`,
                      borderRadius: 10,
                      padding: 10,
                      marginBottom: 12,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: colors.violetText, marginBottom: 6 }}>
                      <Radio size={14} />
                      <span>Ou capturer un badge en direct sur un lecteur RFID</span>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <select
                        className="input"
                        value={selectedReaderSerial}
                        onChange={(e) => setSelectedReaderSerial(e.target.value)}
                        style={{ flex: 1, minWidth: 160, marginBottom: 0 }}
                      >
                        {modalReaders.map((r) => (
                          <option key={r.id || r.serial} value={r.serial}>
                            {r.nom || r.serial} ({isTerminalOnline(r) ? 'En ligne' : 'Hors ligne'})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!selectedReaderSerial || startRfidEnrollMutation.isPending || liveRfidStatus === 'pending'}
                        onClick={() => {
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
                        style={{
                          border: 'none',
                          backgroundColor: colors.violet,
                          color: '#fff',
                          borderRadius: 8,
                          padding: '8px 12px',
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: 'pointer',
                          opacity: !selectedReaderSerial || startRfidEnrollMutation.isPending || liveRfidStatus === 'pending' ? 0.65 : 1,
                        }}
                      >
                        {startRfidEnrollMutation.isPending
                          ? 'Envoi...'
                          : liveRfidStatus === 'pending'
                            ? 'En attente du badge...'
                            : 'Lire sur le lecteur'}
                      </button>
                    </div>
                    {liveRfidStatus === 'pending' && (
                      <div style={{ fontSize: 12, color: colors.violetText, marginTop: 6 }}>
                        Passez maintenant le badge vierge devant le lecteur <strong>{rfidEnrolInfo?.serial || selectedReaderSerial}</strong>...
                      </div>
                    )}
                    {liveRfidStatus === 'done' && (
                      <div style={{ fontSize: 12, color: colors.successText, fontWeight: 600, marginTop: 6 }}>
                        Badge capturé avec succès ! Vérifiez l&apos;UID ci-dessus puis cliquez sur Enregistrer.
                      </div>
                    )}
                    {rfidEnrolError && (
                      <div style={{ fontSize: 12, color: colors.dangerText, fontWeight: 600, marginTop: 6 }}>
                        {rfidEnrolError}
                      </div>
                    )}
                  </div>
                )}

                {unknownBadgeUids.length > 0 && (
                  <div style={{ marginBottom: 12 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: colors.textMuted, marginBottom: 6 }}>
                      Derniers badges inconnus détectés sur les lecteurs :
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {unknownBadgeUids.slice(0, 5).map((item) => (
                        <button
                          key={item.uid}
                          type="button"
                          onClick={() => setUidInput(item.uid)}
                          style={{
                            fontFamily: 'monospace',
                            fontSize: 12,
                            fontWeight: 700,
                            padding: '4px 8px',
                            borderRadius: 6,
                            border: `1px solid ${uidInput === item.uid ? colors.violet : colors.border}`,
                            backgroundColor: uidInput === item.uid ? colors.violetSoft : colors.surfaceMuted,
                            color: uidInput === item.uid ? colors.violetText : colors.text,
                            cursor: 'pointer',
                          }}
                        >
                          {item.uid}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 6 }}>
                  Statut du badge
                </label>
                <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
                  {[
                    ['actif', 'Actif'],
                    ['suspendu', 'Suspendu'],
                    ['perdu', 'Perdu / Volé'],
                  ].map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setStatusInput(key)}
                      style={{
                        flex: 1,
                        padding: '8px 6px',
                        borderRadius: 8,
                        border: `1px solid ${statusInput === key ? colors.violet : colors.border}`,
                        backgroundColor: statusInput === key ? colors.violet : colors.surfaceMuted,
                        color: statusInput === key ? '#fff' : colors.text,
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {modalError && (
                  <div style={{ fontSize: 12, color: colors.dangerText, fontWeight: 600, marginBottom: 10 }}>
                    {modalError}
                  </div>
                )}

                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="submit"
                    className="btn"
                    style={{ backgroundColor: colors.violet, flex: 1 }}
                    disabled={updateBadgeMutation.isPending}
                  >
                    {updateBadgeMutation.isPending ? 'Enregistrement...' : 'Enregistrer le badge'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingEmp(null);
                      setModalError('');
                      setRfidEnrolInfo(null);
                      setRfidEnrolError('');
                    }}
                    style={{
                      padding: '10px 16px',
                      borderRadius: 8,
                      border: `1px solid ${colors.border}`,
                      backgroundColor: colors.surfaceMuted,
                      color: colors.text,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Annuler
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div>
      {/* Bandeau synthétique flotte RFID */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
          gap: 10,
          marginBottom: 14,
        }}
      >
        <div
          style={{
            backgroundColor: colors.card,
            border: `1px solid ${colors.border}`,
            borderRadius: 12,
            padding: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: colors.textMuted, fontWeight: 600 }}>
            <Radio size={14} color={colors.violet} />
            <span>Lecteurs RFID</span>
          </div>
          <div style={{ fontSize: 22, fontWeight: 700, color: colors.text, marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
            {onlineReaders} / {rfidReaders.length}
          </div>
          <div style={{ fontSize: 12, color: offlineReaders > 0 || weakWifiReaders > 0 ? colors.warning : colors.textMuted, marginTop: 2 }}>
            {offlineReaders > 0
              ? `${offlineReaders} hors ligne`
              : rfidReaders.length === 0
                ? 'Aucun lecteur déployé'
                : 'Tous en ligne'}
            {pendingOffline > 0 ? ` · ${pendingOffline} en attente` : ''}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigateTab?.('badges')}
          style={{
            textAlign: 'left',
            backgroundColor: colors.card,
            border: `1px solid ${colors.border}`,
            borderRadius: 12,
            padding: 12,
            cursor: onNavigateTab ? 'pointer' : 'default',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: colors.textMuted, fontWeight: 600 }}>
            <IdCard size={14} color={colors.violet} />
            <span>Badges attribués</span>
          </div>
          <div style={{ fontSize: 22, fontWeight: 700, color: colors.text, marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
            {activeBadgesCount} / {scopedEmployees.length}
          </div>
          <div style={{ fontSize: 12, color: colors.violetText, fontWeight: 600, marginTop: 2 }}>
            {unbadgedEmployees.length} sans badge · Gérer
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab?.('pointages')}
          style={{
            textAlign: 'left',
            backgroundColor: colors.card,
            border: `1px solid ${colors.border}`,
            borderRadius: 12,
            padding: 12,
            cursor: onNavigateTab ? 'pointer' : 'default',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: colors.textMuted, fontWeight: 600 }}>
            <Clock size={14} color={colors.violet} />
            <span>Passages RFID récents</span>
          </div>
          <div style={{ fontSize: 22, fontWeight: 700, color: colors.text, marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
            {recentRfidEvents.length}
          </div>
          <div style={{ fontSize: 12, color: rejectedCount > 0 ? colors.danger : colors.textMuted, marginTop: 2 }}>
            {rejectedCount > 0 ? `${rejectedCount} badge(s) refusé(s)/inconnu(s)` : 'Voir le journal RFID'}
          </div>
        </button>
      </div>

      <PointeusesScreen
        navigation={navigation}
        moduleFilter="rfid"
        onNavigateAdmin={onNavigateAdmin}
      />

      {recentRfidEvents.length > 0 && (
        <Card style={{ marginTop: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: colors.text }}>
              Derniers passages RFID détectés
            </div>
            {onNavigateTab && (
              <button
                type="button"
                onClick={() => onNavigateTab('pointages')}
                style={{
                  border: 'none',
                  background: 'none',
                  color: colors.violetText,
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Tout voir
              </button>
            )}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {recentRfidEvents.slice(0, 6).map((pt, idx) => {
              const uid = normalizeUid(pt.rfid_uid || pt.badge_uid || pt.uid);
              const empLabel =
                [pt.employe_prenom || pt.employe?.prenom, pt.employe_nom || pt.employe?.nom]
                  .filter(Boolean)
                  .join(' ') ||
                pt.nom ||
                (pt.employe_id ? `Employé #${pt.employe_id}` : uid ? `Badge inconnu (${uid})` : 'Badge inconnu');
              const isRejected =
                String(pt.resultat || '').toLowerCase() === 'refuse' ||
                String(pt.resultat || '').toLowerCase() === 'inconnu' ||
                !pt.employe_id;
              return (
                <div
                  key={pt.id || `${idx}-${pt.date_heure || ''}`}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    padding: '8px 10px',
                    borderRadius: 8,
                    border: `1px solid ${isRejected ? colors.dangerBorder : colors.border}`,
                    backgroundColor: isRejected ? colors.dangerSoft : colors.surfaceMuted,
                    fontSize: 12,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, color: isRejected ? colors.dangerText : colors.text }}>
                      {empLabel}
                    </div>
                    <div style={{ color: colors.textMuted, fontVariantNumeric: 'tabular-nums' }}>
                      {formatDateTime(pt.date || pt.date_heure || pt.horodatage || pt.cree_le)}
                      {pt.serial_pointeuse || pt.pointeuse_serial
                        ? ` · ${pt.serial_pointeuse || pt.pointeuse_serial}`
                        : ''}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {isRejected && uid && !assignedUidSet.has(uid) && canWriteEmployes && onNavigateTab && (
                      <button
                        type="button"
                        onClick={() => {
                          setPendingAssignUid(uid);
                          setBadgeFilter('without_badge');
                          onNavigateTab('badges');
                        }}
                        style={{
                          border: 'none',
                          backgroundColor: colors.violet,
                          color: '#fff',
                          borderRadius: 6,
                          padding: '4px 8px',
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: 'pointer',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        Attribuer
                      </button>
                    )}
                    <Badge
                      label={
                        isRejected
                          ? 'Refusé'
                          : (pt.type_pointage || pt.type) === 'sortie'
                            ? 'Sortie'
                            : 'Entrée'
                      }
                      tone={isRejected ? 'danger' : (pt.type_pointage || pt.type) === 'sortie' ? 'neutral' : 'success'}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}
