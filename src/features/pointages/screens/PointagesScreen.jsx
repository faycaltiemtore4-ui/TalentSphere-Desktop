import React, { useState, useEffect, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { RefreshCw, FileSpreadsheet, FileText, Printer, Clock, RotateCcw, AlertTriangle, ClipboardCheck, ShieldCheck } from 'lucide-react';
import { pointagesApi } from '../api';
import { pointeusesApi } from '../../pointeuses/api';
import { employesApi } from '../../employes/api';
import { useEntreprisesWithModules } from '../../entreprises/hooks';
import { useAuth } from '../../../hooks/useAuth';
import { usePermission } from '../../../hooks/usePermission';
import { PERMISSIONS, NIVEAU } from '../../../config/permissions';
import { ROLES } from '../../../config/roles';
import { METHODE_LABELS, normalizeModuleCode } from '../../../modules/registry';
import { exportToCSV, exportToPDF, printTableDocument } from '../../../utils/exportReports';
import { clearLocalTasksForEmployees } from '../../../utils/payrollStore';
import { generateClockEventId } from '../../../utils/deviceGeo';
import { notify, markLocalEntityMutation } from '../../../utils/notifyBus';
import { useScope, useResolvedEntId } from '../../../context/ScopeContext';
import { useScope as useAuthScope } from '../../../hooks/useScope';
import ModuleScopeBar from '../../../components/ModuleScopeBar';
import PairedPointagesTable from '../../../components/PairedPointagesTable';
import Card from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import { Loading, EmptyState, ErrorState } from '../../../components/feedback/States';
import {
  pairPointagesIntoSessions,
  sortPairedSessions,
} from '../../../utils/pointagePairing';
import { colors } from '../../../theme/colors';
import { useI18n } from '../../../context/I18nContext';

function formatDateTime(raw) {
  if (!raw) return { date: '—', time: '—' };
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return { date: String(raw), time: '' };
  return {
    date: d.toLocaleDateString('fr-FR'),
    time: d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  };
}

function getPointeuseSerial(p) {
  return String(p?.serial || p?.code_bios || '').trim();
}

function getPointeuseKey(p) {
  return String(p?.id ?? getPointeuseSerial(p));
}

export default function PointagesScreen({ defaultMethode = '', onNavigateAdmin }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { user } = useAuth();
  const isSuperAdmin = user?.role === ROLES.SUPERADMIN;
  const isGlobal = [ROLES.SUPERADMIN, ROLES.TECHNICIEN].includes(user?.role);
  const employeeSelf = user?.role === ROLES.EMPLOYE;
  const employeeSelfId = user?.employe_id ?? user?.employee_id ?? null;
  const canRegularize = usePermission(PERMISSIONS.GERER_PRESENCES, NIVEAU.ECRITURE) && !employeeSelf;
  const { selectedSiteId, selectedDeptId } = useScope();
  const { siteIds, isRestrictedToSites } = useAuthScope();
  const [dateFilter, setDateFilter] = useState('');
  const [dateDraft, setDateDraft] = useState('');
  const [resultatFilter, setResultatFilter] = useState('');
  const [methodeFilter, setMethodeFilter] = useState(defaultMethode);
  const [retardOnly, setRetardOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState('paired');
  const [sortKey, setSortKey] = useState('date');
  const [sortDir, setSortDir] = useState('desc');
  const [page, setPage] = useState(1);
  const [serverSkip, setServerSkip] = useState(0);
  const serverLimit = 200;
  const [selected, setSelected] = useState(null);
  const [selectedSession, setSelectedSession] = useState(null);
  const [regModalOpen, setRegModalOpen] = useState(false);
  const [regEmpId, setRegEmpId] = useState('');
  const [regSiteId, setRegSiteId] = useState('');
  const [regType, setRegType] = useState('sortie');
  const [regDate, setRegDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [regTime, setRegTime] = useState('17:00');
  const [regMotif, setRegMotif] = useState('');
  const [regError, setRegError] = useState('');
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resetIncludePresences, setResetIncludePresences] = useState(true);
  const [resetIncludeLogs, setResetIncludeLogs] = useState(true);
  const [resetIncludeTasks, setResetIncludeTasks] = useState(true);
  const [resetTarget, setResetTarget] = useState('');
  const [resetPeriodMode, setResetPeriodMode] = useState('all');
  const [resetDepuisDate, setResetDepuisDate] = useState(() => new Date().toISOString().slice(0, 10));
  const pageSize = 20;

  const activeMethode = defaultMethode || methodeFilter;

  const entreprises = useEntreprisesWithModules();
  const rawEnts = useMemo(() => entreprises.data || [], [entreprises.data]);
  const entList = useMemo(
    () =>
      defaultMethode
        ? rawEnts.filter((e) => (e.modules_actifs || []).includes(defaultMethode))
        : rawEnts,
    [rawEnts, defaultMethode]
  );
  const entrepriseId = useResolvedEntId(entList, { allowAll: true });

  useEffect(() => {
    setPage(1);
    setServerSkip(0);
  }, [entrepriseId, selectedSiteId, selectedDeptId, dateFilter, resultatFilter]);

  const employes = useQuery({
    queryKey: ['employes-lookup', entrepriseId, employeeSelfId],
    queryFn: () =>
      employesApi.list({
        entreprise_id: entrepriseId || undefined,
        ...(employeeSelf ? { employe_id: employeeSelfId || '__none__' } : {}),
        statut: 'tous',
        limit: 500,
      }),
    retry: false,
  });

  const pointages = useQuery({
    queryKey: ['pointages', entrepriseId, dateFilter, resultatFilter, employeeSelfId, serverSkip],
    queryFn: () =>
      pointagesApi.list({
        entreprise_id: entrepriseId || undefined,
        ...(employeeSelf ? { employe_id: employeeSelfId || '__none__' } : {}),
        date: dateFilter || undefined,
        resultat: resultatFilter === 'rejets' ? undefined : resultatFilter || undefined,
        limit: serverLimit,
        skip: serverSkip,
      }),
  });

  const entPointeusesQuery = useQuery({
    queryKey: ['pointeuses-reset-list', entrepriseId],
    queryFn: () => pointeusesApi.list({ entreprise_id: entrepriseId }),
    enabled: Boolean(resetModalOpen && isSuperAdmin && entrepriseId),
  });
  const entPointeuses = useMemo(() => {
    const raw = Array.isArray(entPointeusesQuery.data) ? entPointeusesQuery.data : [];
    return raw.filter(
      (p) => p.entreprise_id == null || String(p.entreprise_id) === String(entrepriseId)
    );
  }, [entPointeusesQuery.data, entrepriseId]);

  useEffect(() => {
    if (!resetModalOpen || entPointeusesQuery.isLoading) return;
    setResetTarget((prev) => {
      if (prev === '__ALL__') return prev;
      if (prev && entPointeuses.some((p) => getPointeuseKey(p) === prev)) return prev;
      if (entPointeuses.length === 1) {
        setResetIncludePresences(false);
        return getPointeuseKey(entPointeuses[0]);
      }
      if (entPointeuses.length === 0) {
        setResetIncludePresences(true);
        return '__ALL__';
      }
      return '';
    });
  }, [resetModalOpen, entPointeusesQuery.isLoading, entPointeuses]);

  const selectedResetPointeuse =
    resetTarget && resetTarget !== '__ALL__'
      ? entPointeuses.find((p) => getPointeuseKey(p) === resetTarget) || null
      : null;
  const selectedResetSerial = selectedResetPointeuse
    ? getPointeuseSerial(selectedResetPointeuse)
    : '';
  const isResetAllTargets = resetTarget === '__ALL__';

  const handleSelectResetTarget = (nextTarget) => {
    setResetTarget(nextTarget);
    setResetIncludePresences(nextTarget === '__ALL__');
  };

  const selectedRegEmp = useMemo(
    () => (employes.data || []).find((e) => String(e.id) === String(regEmpId)) || null,
    [employes.data, regEmpId]
  );
  const regTargetEntId = selectedRegEmp?.entreprise_id || entrepriseId || user?.entreprise_id || '';
  const regSitesQuery = useQuery({
    queryKey: ['pointages-reg-sites', regTargetEntId],
    queryFn: () => pointeusesApi.sitesForEntreprise(regTargetEntId || undefined).catch(() => []),
    enabled: Boolean(regModalOpen && canRegularize && regTargetEntId),
  });

  const regularizeMutation = useMutation({
    mutationFn: async ({ empId, siteIdVal, typeVal, horodatage, motif }) => {
      const basePayload = {
        event_id: generateClockEventId(),
        employe_id: empId,
        site_id: siteIdVal,
        type_pointage: typeVal,
        methode: 'manuel',
        horodatage,
        motif,
        commentaire: `Régularisé par ${user?.email || 'RH'} : ${motif}`,
        regularisation: true,
        regularise_par: user?.email || user?.id,
      };
      try {
        return await pointagesApi.pointageMobile(basePayload);
      } catch (err) {
        const msg = String(err?.message || '').toLowerCase();
        if ((err?.status === 400 || err?.status === 422) && msg.includes('methode')) {
          return await pointagesApi.pointageMobile({ ...basePayload, methode: 'qrcode' });
        }
        throw err;
      }
    },
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ['pointages'] });
      qc.invalidateQueries({ queryKey: ['presences'] });
      qc.invalidateQueries({ queryKey: ['qr-recent-clocks'] });
      qc.invalidateQueries({ queryKey: ['qr-external-clocks'] });
      markLocalEntityMutation('pointage');
      setRegModalOpen(false);
      setSelectedSession(null);
      setRegMotif('');
      setRegError('');
      const empLabel =
        [selectedRegEmp?.prenom, selectedRegEmp?.nom].filter(Boolean).join(' ') ||
        `Employé #${vars.empId}`;
      notify({
        nature: 'pointage',
        tone: 'success',
        title: 'Pointage régularisé (audit enregistré)',
        message: `${empLabel} · ${vars.typeVal === 'sortie' ? 'Sortie' : 'Entrée'} le ${vars.dateLabel} à ${vars.timeLabel}`,
      });
    },
    onError: (err) => {
      setRegError(err?.message || 'Impossible d’enregistrer la régularisation.');
    },
  });

  const resetMutation = useMutation({
    mutationFn: ({ entId, includePresences, includeLogs, pointeuseId, pointeuseSerial, depuisDate }) =>
      pointagesApi.resetEntreprisePointages(entId, {
        include_presences: includePresences,
        include_logs: includeLogs,
        ...(pointeuseId || pointeuseSerial
          ? {
              ...(pointeuseId ? { pointeuse_id: pointeuseId } : {}),
              ...(pointeuseSerial
                ? { serial_pointeuse: pointeuseSerial, pointeuse_serial: pointeuseSerial }
                : {}),
            }
          : {}),
        ...(depuisDate
          ? { depuis: `${depuisDate}T00:00:00.000Z`, date_debut: depuisDate }
          : {}),
      }),
    onSuccess: (res, vars) => {
      if (resetIncludeTasks) {
        const empIds = (employes.data || []).map((e) => e.id);
        clearLocalTasksForEmployees(empIds, vars?.depuisDate || '');
      }
      qc.invalidateQueries({ queryKey: ['pointages'] });
      qc.invalidateQueries({ queryKey: ['presences'] });
      qc.invalidateQueries({ queryKey: ['admin-stats'] });
      qc.invalidateQueries({ queryKey: ['admin-logs'] });
      qc.invalidateQueries({ queryKey: ['entreprises'] });
      setResetModalOpen(false);
      setResetConfirmText('');
      const entLabel = entMap[String(entrepriseId)] || `Entreprise #${entrepriseId}`;
      const scopeLabel = vars?.pointeuseLabel || vars?.pointeuseSerial
        ? `${entLabel} (${vars.pointeuseLabel || vars.pointeuseSerial})`
        : entLabel;
      notify({
        nature: 'pointage',
        tone: 'warning',
        title: 'Pointages réinitialisés',
        message: res?.message || `${scopeLabel} remis à zéro`,
      });
    },
    onError: (e) => {
      notify({
        nature: 'pointage',
        tone: 'error',
        title: 'Échec de réinitialisation',
        message: e.message,
      });
    },
  });

  if (
    pointages.isLoading ||
    (!employeeSelf && Boolean(defaultMethode) && (entreprises.isLoading || entreprises.isModulesLoading))
  ) {
    return <Loading />;
  }
  if (pointages.error) {
    return <ErrorState message={pointages.error.message} onRetry={pointages.refetch} />;
  }

  if (!employeeSelf && defaultMethode && entList.length === 0) {
    const modTitle = METHODE_LABELS[defaultMethode] || defaultMethode.toUpperCase();
    return (
      <Card>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <Clock size={22} color={colors.primary} />
          <div style={{ fontSize: 16, fontWeight: 700, color: colors.text }}>
            Pointages {modTitle}
          </div>
        </div>
        <div style={{ fontSize: 14, color: colors.textMuted, lineHeight: '20px', marginBottom: 12 }}>
          {isGlobal
            ? `Aucune entreprise n'a encore activé le module ${modTitle}. Activez-le dans Administration > Équipements & Licences.`
            : `Le module ${modTitle} n'est pas activé sur votre entreprise.`}
        </div>
        {isGlobal && onNavigateAdmin && (
          <button type="button" className="btn" onClick={onNavigateAdmin}>
            Ouvrir Équipements & Licences
          </button>
        )}
      </Card>
    );
  }

  const empRecordMap = Object.fromEntries(
    (employes.data || []).map((e) => [String(e.id), e])
  );
  const empMap = Object.fromEntries(
    (employes.data || []).map((e) => [
      String(e.id),
      [e.prenom, e.nom].filter(Boolean).join(' '),
    ])
  );
  const entMap = Object.fromEntries(
    rawEnts.map((ent) => [String(ent.id), ent.nom])
  );

  const rawItems = pointages.data?.items || [];
  const totalServerPointages = Number(pointages.data?.total || rawItems.length);
  const hasServerPagination = totalServerPointages > serverLimit || serverSkip > 0;
  const serverRangeStart = rawItems.length > 0 ? serverSkip + 1 : 0;
  const serverRangeEnd = serverSkip + rawItems.length;
  const canPrevServerBatch = serverSkip > 0;
  const canNextServerBatch = serverSkip + rawItems.length < totalServerPointages;
  const allItems = rawItems.filter(
    (pt) => !employeeSelf || (employeeSelfId && String(pt.employe_id) === String(employeeSelfId))
  );

  const isPtRetard = (pt) =>
    Boolean(
      pt.statut_presence === 'retard' ||
        pt.en_retard ||
        (pt.retard_minutes && pt.retard_minutes > 0)
    );

  const getUnknownLabel = (pt, fallbackIdx) => {
    const m = String(pt.methode || activeMethode || 'biometrie').toLowerCase();
    const uid = pt.rfid_uid || pt.badge_uid || pt.uid;
    if (m === 'rfid') {
      return uid ? `Badge RFID inconnu (${uid})` : `Badge RFID inconnu #${fallbackIdx ?? ''}`;
    }
    if (m === 'qrcode' || m === 'mobile') {
      return `Scan QR inconnu #${fallbackIdx ?? ''}`;
    }
    return `Empreinte inconnue #${fallbackIdx ?? ''}`;
  };

  const getEmpName = (pt, fallbackIdx) =>
    [pt.employe_prenom || pt.employe?.prenom, pt.employe_nom || pt.employe?.nom]
      .filter(Boolean)
      .join(' ') ||
    pt.nom ||
    empMap[String(pt.employe_id)] ||
    (pt.employe_id ? `Employé #${pt.employe_id}` : getUnknownLabel(pt, fallbackIdx));

  const getEntName = (pt) => pt.entreprise_nom || entMap[String(pt.entreprise_id)] || '—';

  const allowedSiteSet =
    isRestrictedToSites && Array.isArray(siteIds) ? new Set(siteIds.map(String)) : null;

  const filtered = allItems.filter((pt) => {
    const empRec = pt.employe_id ? empRecordMap[String(pt.employe_id)] : null;
    if (allowedSiteSet) {
      const ptSiteId = pt.site_id ?? empRec?.site_id;
      if (ptSiteId == null || !allowedSiteSet.has(String(ptSiteId))) return false;
    }
    if (selectedSiteId) {
      const ptSiteId = pt.site_id ?? empRec?.site_id;
      if (String(ptSiteId || '') !== String(selectedSiteId)) return false;
    }
    if (selectedDeptId) {
      const ptDeptId = pt.departement_id ?? empRec?.departement_id;
      if (String(ptDeptId || '') !== String(selectedDeptId)) return false;
    }
    if (activeMethode) {
      const rawM = String(pt.methode || 'biometrie').toLowerCase();
      const normM = normalizeModuleCode(rawM) || rawM;
      const matches =
        activeMethode === 'qrcode'
          ? normM === 'qrcode' || rawM === 'mobile'
          : normM === activeMethode;
      if (!matches) return false;
    }
    if (resultatFilter === 'rejets') {
      const resVal = String(pt.resultat || '').toLowerCase();
      if (resVal !== 'refuse' && resVal !== 'inconnu') return false;
    }
    const isRetard = isPtRetard(pt);
    if (retardOnly && !isRetard) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      const emp = getEmpName(pt).toLowerCase();
      const ent = getEntName(pt).toLowerCase();
      const serial = String(pt.serial_pointeuse || pt.pointeuse_serial || '').toLowerCase();
      const uid = String(pt.rfid_uid || pt.badge_uid || pt.uid || '').toLowerCase();
      if (!emp.includes(q) && !ent.includes(q) && !serial.includes(q) && !uid.includes(q)) return false;
    }
    return true;
  });

  const pairedSessions = sortPairedSessions(
    pairPointagesIntoSessions(filtered, {
      getEmpName,
      getEntName,
    }),
    sortKey,
    sortDir
  );

  const activeList = viewMode === 'paired' ? pairedSessions : filtered;
  const totalPages = Math.max(1, Math.ceil(activeList.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const visible = activeList.slice((safePage - 1) * pageSize, safePage * pageSize);

  const retardsCount = filtered.filter(isPtRetard).length;
  const openSessionsCount = pairedSessions.filter((s) => !s.rejected && s.entreePt && !s.sortiePt).length;
  const closedSessionsCount = pairedSessions.filter((s) => !s.rejected && s.entreePt && s.sortiePt).length;

  const handleSortChange = (key) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
    setPage(1);
  };

  const buildRows = () =>
    viewMode === 'paired'
      ? pairedSessions.map((row) => {
          const statut = row.rejected
            ? row.resultat === 'inconnu'
              ? 'Inconnu'
              : 'Refusé'
            : row.isRetard
              ? `Retard${row.retardMinutes ? ` (${row.retardMinutes} min)` : ''}`
              : row.sortiePt
                ? 'Présent'
                : 'En cours';
          return [
            row.dateKey,
            row.empName,
            row.entreeTime || '—',
            row.sortiePt ? row.sortieTime : '-',
            row.durationLabel || '—',
            row.entName,
            row.pointeuse,
            statut,
          ];
        })
      : filtered.map((pt, i) => {
          const { date, time } = formatDateTime(pt.date || pt.date_heure || pt.horodatage || pt.cree_le);
          const isRetard = isPtRetard(pt);
          const statut = isRetard
            ? `Retard${pt.retard_minutes ? ` (${pt.retard_minutes} min)` : ''}`
            : pt.resultat || 'Normal';
          return [
            date,
            time,
            getEmpName(pt, i + 1),
            getEntName(pt),
            pt.serial_pointeuse || pt.pointeuse_serial || '—',
            (pt.type_pointage || pt.type) === 'sortie' ? 'Sortie' : 'Entrée',
            statut,
          ];
        });

  const exportHeaders =
    viewMode === 'paired'
      ? ['Date', 'Employé', 'Entrée', 'Sortie', 'Durée', 'Entreprise', 'Pointeuse', 'Statut']
      : ['Date', 'Heure', 'Employé', 'Entreprise', 'Pointeuse', 'Type', 'Statut'];

  const handleCSV = () => {
    exportToCSV(
      `pointages_${dateFilter || 'tous'}.csv`,
      exportHeaders,
      buildRows()
    );
  };

  const handlePDF = () => {
    exportToPDF({
      title: 'Historique des Pointages',
      subtitle: `Généré le ${new Date().toLocaleString('fr-FR')} — ${activeList.length} enregistrement(s)`,
      filename: `pointages_${dateFilter || 'tous'}.pdf`,
      headers: exportHeaders,
      rows: buildRows(),
    });
  };

  const handlePrint = () => {
    printTableDocument({
      title: 'Historique des Pointages',
      subtitle: `Généré le ${new Date().toLocaleString('fr-FR')} — ${activeList.length} enregistrement(s)`,
      headers: exportHeaders,
      rows: buildRows(),
    });
  };

  const openRegularizeModal = (session = null) => {
    setRegError('');
    setRegMotif('');
    if (session) {
      const refPt = session.entreePt || session.sortiePt;
      const empIdVal = refPt?.employe_id ? String(refPt.employe_id) : '';
      const empObj = empIdVal ? empRecordMap[empIdVal] : null;
      const siteVal = String(refPt?.site_id || empObj?.site_id || selectedSiteId || '');
      const isValidIso = Boolean(session.dateKey && /^\d{4}-\d{2}-\d{2}$/.test(session.dateKey));
      setRegEmpId(empIdVal);
      setRegSiteId(siteVal);
      setRegType(!session.sortiePt && session.entreePt ? 'sortie' : 'entree');
      setRegDate(isValidIso ? session.dateKey : new Date().toISOString().slice(0, 10));
      setRegTime(!session.sortiePt && session.entreePt ? '17:00' : '08:00');
    } else {
      const firstEmp = (employes.data || [])[0];
      setRegEmpId(firstEmp ? String(firstEmp.id) : '');
      setRegSiteId(String(selectedSiteId || firstEmp?.site_id || ''));
      setRegType('sortie');
      setRegDate(dateFilter || new Date().toISOString().slice(0, 10));
      setRegTime('17:00');
    }
    setRegModalOpen(true);
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            onClick={handleCSV}
            disabled={filtered.length === 0}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '7px 10px',
              borderRadius: 8,
              border: `1px solid ${colors.border}`,
              backgroundColor: colors.card,
              color: colors.text,
              fontSize: 13,
              fontWeight: 600,
              cursor: filtered.length === 0 ? 'not-allowed' : 'pointer',
              opacity: filtered.length === 0 ? 0.5 : 1,
            }}
          >
            <FileSpreadsheet size={15} color={colors.success} />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={handlePDF}
            disabled={filtered.length === 0}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '7px 10px',
              borderRadius: 8,
              border: `1px solid ${colors.border}`,
              backgroundColor: colors.card,
              color: colors.text,
              fontSize: 13,
              fontWeight: 600,
              cursor: filtered.length === 0 ? 'not-allowed' : 'pointer',
              opacity: filtered.length === 0 ? 0.5 : 1,
            }}
          >
            <FileText size={15} color={colors.danger} />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            disabled={filtered.length === 0}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '7px 10px',
              borderRadius: 8,
              border: `1px solid ${colors.border}`,
              backgroundColor: colors.card,
              color: colors.text,
              fontSize: 13,
              fontWeight: 600,
              cursor: filtered.length === 0 ? 'not-allowed' : 'pointer',
              opacity: filtered.length === 0 ? 0.5 : 1,
            }}
          >
            <Printer size={15} color={colors.primary} />
            <span>{t('common.print')}</span>
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {canRegularize && (
            <button
              type="button"
              onClick={() => openRegularizeModal(null)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '7px 10px',
                borderRadius: 8,
                border: `1px solid ${colors.primary}`,
                backgroundColor: colors.accentSurface,
                color: colors.primary,
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <ClipboardCheck size={14} />
              <span>Régulariser</span>
            </button>
          )}
          {isSuperAdmin && entrepriseId && (
            <button
              type="button"
              onClick={() => {
                setResetConfirmText('');
                setResetTarget('');
                setResetPeriodMode('all');
                setResetDepuisDate(new Date().toISOString().slice(0, 10));
                setResetIncludePresences(false);
                setResetModalOpen(true);
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '7px 10px',
                borderRadius: 8,
                border: `1px solid ${colors.dangerBorder}`,
                backgroundColor: colors.dangerSoft,
                color: colors.dangerText,
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <RotateCcw size={14} />
              <span>{t('pointages.resetTestBtn')}</span>
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            onClick={() => pointages.refetch()}
            title={t('common.refresh')}
          >
            <RefreshCw
              size={18}
              style={pointages.isRefetching ? { animation: 'spin 0.8s linear infinite' } : undefined}
            />
          </button>
        </div>
      </div>

      {/* Filtres */}
      <input
        className="input"
        placeholder={t('pointages.searchPlaceholder')}
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          setPage(1);
        }}
        style={{ marginBottom: 8 }}
      />

      <ModuleScopeBar
        entreprises={entList}
        allowAllEnts
        showSite
        showDept
      />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          setDateFilter(dateDraft);
          setPage(1);
        }}
        style={{ display: 'flex', alignItems: 'flex-end', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}
      >
        <div>
          <label
            style={{
              display: 'block',
              fontSize: 12,
              fontWeight: 600,
              color: colors.textMuted,
              marginBottom: 4,
            }}
          >
            Date
          </label>
          <input
            type="date"
            className="input"
            value={dateDraft}
            onChange={(e) => {
              const v = e.target.value;
              setDateDraft(v);
              setDateFilter(v);
              setPage(1);
            }}
            style={{ marginBottom: 0, width: 175 }}
          />
        </div>
        <button
          type="submit"
          style={{
            padding: '11px 16px',
            borderRadius: 10,
            border: `1px solid ${colors.border}`,
            backgroundColor: colors.card,
            color: colors.text,
            fontSize: 13.5,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Filtrer
        </button>
        {dateFilter && (
          <button
            type="button"
            onClick={() => {
              setDateDraft('');
              setDateFilter('');
              setPage(1);
            }}
            style={{
              padding: '11px 12px',
              borderRadius: 10,
              border: `1px solid ${colors.border}`,
              backgroundColor: colors.surfaceMuted,
              color: colors.textMuted,
              fontSize: 12.5,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Toutes les dates
          </button>
        )}
      </form>

      {!defaultMethode && (
        <div style={{ display: 'flex', gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
          {[
            ['', t('pointages.allMethods')],
            ['biometrie', t('pointages.biometrie')],
            ['qrcode', t('pointages.qrcode')],
            ['rfid', t('pointages.rfid')],
          ].map(([k, lbl]) => (
            <button
              key={k || 'all-meth'}
              type="button"
              onClick={() => {
                setMethodeFilter(k);
                setPage(1);
              }}
              style={{
                padding: '5px 10px',
                borderRadius: 6,
                border: `1px solid ${methodeFilter === k ? colors.teal : colors.border}`,
                backgroundColor: methodeFilter === k ? colors.teal : colors.card,
                color: methodeFilter === k ? '#fff' : colors.text,
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {lbl}
            </button>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
        {[
          ['', t('pointages.all')],
          ['accepte', t('pointages.accepted')],
          ['rejets', t('pointages.rejectionsAndUnknown')],
          ['refuse', t('pointages.refused')],
          ['inconnu', t('pointages.unknown')],
        ].map(([k, lbl]) => (
          <button
            key={k || 'all'}
            type="button"
            onClick={() => {
              setResultatFilter(k);
              setPage(1);
            }}
            style={{
              padding: '5px 10px',
              borderRadius: 6,
              border: `1px solid ${resultatFilter === k ? (k === 'rejets' ? colors.danger : colors.primary) : colors.border}`,
              backgroundColor: resultatFilter === k ? (k === 'rejets' ? colors.danger : colors.primary) : colors.card,
              color: resultatFilter === k ? '#fff' : colors.text,
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {lbl}
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => {
              setRetardOnly((v) => !v);
              setPage(1);
            }}
            style={{
              padding: '6px 12px',
              borderRadius: 8,
              border: `1px solid ${retardOnly ? colors.warning : colors.border}`,
              backgroundColor: retardOnly ? colors.warning : colors.card,
              color: retardOnly ? '#fff' : colors.text,
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {t('pointages.lateOnly')} ({retardsCount})
          </button>
          <div style={{ display: 'inline-flex', borderRadius: 8, border: `1px solid ${colors.border}`, overflow: 'hidden' }}>
            {[
              ['paired', 'Entrée / Sortie'],
              ['raw', 'Flux brut'],
            ].map(([mode, lbl]) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  setViewMode(mode);
                  setPage(1);
                }}
                style={{
                  padding: '6px 10px',
                  border: 'none',
                  backgroundColor: viewMode === mode ? colors.primary : colors.card,
                  color: viewMode === mode ? '#fff' : colors.textMuted,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
        <span style={{ fontSize: 12.5, color: colors.textMuted, fontVariantNumeric: 'tabular-nums' }}>
          {viewMode === 'paired'
            ? `${pairedSessions.length} session(s) · ${closedSessionsCount} complète(s) · ${openSessionsCount} en cours`
            : `${filtered.length}`}
        </span>
      </div>

      {hasServerPagination && (
        <div
          style={{
            padding: '8px 12px',
            borderRadius: 8,
            backgroundColor: colors.accentSurface,
            border: `1px solid ${colors.border}`,
            color: colors.text,
            fontSize: 12,
            marginBottom: 10,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
          }}
        >
          <span>
            {t('pointages.serverBatch')} <strong>{serverRangeStart}–{serverRangeEnd}</strong> / <strong>{totalServerPointages}</strong>
          </span>
          <div style={{ display: 'inline-flex', gap: 6 }}>
            <button
              type="button"
              disabled={!canPrevServerBatch || pointages.isFetching}
              onClick={() => {
                setServerSkip((s) => Math.max(0, s - serverLimit));
                setPage(1);
              }}
              style={{
                padding: '4px 10px',
                borderRadius: 6,
                border: `1px solid ${colors.border}`,
                backgroundColor: colors.card,
                color: colors.text,
                fontSize: 12,
                fontWeight: 600,
                cursor: !canPrevServerBatch ? 'not-allowed' : 'pointer',
                opacity: !canPrevServerBatch ? 0.45 : 1,
              }}
            >
              {t('pointages.batchPrev')}
            </button>
            <button
              type="button"
              disabled={!canNextServerBatch || pointages.isFetching}
              onClick={() => {
                setServerSkip((s) => s + serverLimit);
                setPage(1);
              }}
              style={{
                padding: '4px 10px',
                borderRadius: 6,
                border: `1px solid ${colors.border}`,
                backgroundColor: colors.card,
                color: colors.text,
                fontSize: 12,
                fontWeight: 600,
                cursor: !canNextServerBatch ? 'not-allowed' : 'pointer',
                opacity: !canNextServerBatch ? 0.45 : 1,
              }}
            >
              {t('pointages.batchNext')}
            </button>
          </div>
        </div>
      )}

      {visible.length === 0 ? (
        <EmptyState message={t('pointages.noScans')} />
      ) : viewMode === 'paired' ? (
        <PairedPointagesTable
          sessions={visible}
          showEmployee={!employeeSelf}
          sortKey={sortKey}
          sortDir={sortDir}
          onSortChange={handleSortChange}
          onSelectSession={setSelectedSession}
          onRegularizeSession={canRegularize ? openRegularizeModal : undefined}
          emptyMessage={t('pointages.noScans')}
        />
      ) : (
        visible.map((pt, idx) => {
          const { date, time } = formatDateTime(pt.date || pt.date_heure || pt.horodatage || pt.cree_le);
          const empName = getEmpName(pt, idx + 1);
          const entName = getEntName(pt);
          const serial = pt.serial_pointeuse || pt.pointeuse_serial || pt.pointeuse_nom;
          const isRetard = isPtRetard(pt);
          const isSortie = (pt.type_pointage || pt.type) === 'sortie';
          const resTone =
            pt.resultat === 'refuse' || pt.resultat === 'inconnu' ? 'danger' : isSortie ? 'neutral' : 'success';

          return (
            <Card key={pt.id || idx} onClick={() => setSelected(pt)} style={{ marginBottom: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: colors.text }}>{empName}</div>
                  <div style={{ fontSize: 13, color: colors.textMuted, marginTop: 3, display: 'flex', alignItems: 'center', gap: 5 }}>
                    <Clock size={13} />
                    <span>
                      {date} à {time}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: colors.textMuted, marginTop: 3 }}>
                    {[
                      METHODE_LABELS[String(pt.methode || 'biometrie').toLowerCase()] || pt.methode || 'Biométrie',
                      entName !== '—' ? entName : null,
                      serial,
                    ]
                      .filter(Boolean)
                      .join(' • ')}
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                  <Badge
                    label={pt.resultat === 'inconnu' ? 'Inconnu' : pt.resultat === 'refuse' ? 'Refusé' : isSortie ? 'Sortie' : 'Entrée'}
                    tone={resTone}
                  />
                  {isRetard ? (
                    <Badge
                      label={`Retard${pt.retard_minutes ? ` ${pt.retard_minutes}m` : ''}`}
                      tone="warning"
                    />
                  ) : (
                    <Badge label="Normal" tone="neutral" />
                  )}
                </div>
              </div>
            </Card>
          );
        })
      )}

      {totalPages > 1 && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 }}>
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            style={{
              padding: '8px 14px',
              borderRadius: 8,
              border: `1px solid ${colors.border}`,
              backgroundColor: colors.card,
              color: colors.text,
              cursor: safePage <= 1 ? 'not-allowed' : 'pointer',
              opacity: safePage <= 1 ? 0.5 : 1,
            }}
          >
            ← Précédent
          </button>
          <span style={{ fontSize: 13, color: colors.textMuted }}>
            Page {safePage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            style={{
              padding: '8px 14px',
              borderRadius: 8,
              border: `1px solid ${colors.border}`,
              backgroundColor: colors.card,
              color: colors.text,
              cursor: safePage >= totalPages ? 'not-allowed' : 'pointer',
              opacity: safePage >= totalPages ? 0.5 : 1,
            }}
          >
            Suivant →
          </button>
        </div>
      )}

      {selectedSession && (
        <div className="modal-backdrop" onClick={() => setSelectedSession(null)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 12px', fontSize: 20, color: colors.primary }}>
              Détail du pointage (Entrée / Sortie)
            </h3>
            <div style={{ fontSize: 14, lineHeight: '26px', color: colors.text }}>
              <div>
                <strong>Employé :</strong> {selectedSession.empName}
              </div>
              <div>
                <strong>Date :</strong> {selectedSession.dateKey}
                {selectedSession.totalPassagesDay > 1
                  ? ` (Passage ${selectedSession.passageIndex}/${selectedSession.totalPassagesDay})`
                  : ''}
              </div>
              <div>
                <strong>Entrée :</strong> {selectedSession.entreeTime || '—'}
              </div>
              <div>
                <strong>Sortie :</strong> {selectedSession.sortiePt ? selectedSession.sortieTime : 'Pas encore pointée'}
              </div>
              {selectedSession.durationLabel && (
                <div>
                  <strong>Durée mesurée :</strong> {selectedSession.durationLabel}
                </div>
              )}
              <div>
                <strong>Méthode :</strong>{' '}
                {METHODE_LABELS[String(selectedSession.methode || 'biometrie').toLowerCase()] ||
                  selectedSession.methode ||
                  'Biométrie'}
              </div>
              <div>
                <strong>Statut :</strong>{' '}
                {selectedSession.rejected
                  ? selectedSession.resultat === 'inconnu'
                    ? 'Inconnu'
                    : 'Refusé'
                  : selectedSession.isRetard
                    ? `En retard${selectedSession.retardMinutes ? ` (${selectedSession.retardMinutes} min)` : ''}`
                    : selectedSession.sortiePt
                      ? 'Présent'
                      : 'En cours'}
              </div>
              <div>
                <strong>Entreprise :</strong> {selectedSession.entName}
              </div>
              <div>
                <strong>Pointeuse / Site :</strong>{' '}
                {selectedSession.pointeuse !== '—' ? selectedSession.pointeuse : selectedSession.siteNom}
              </div>
              {(selectedSession.entreePt?.motif || selectedSession.sortiePt?.motif || selectedSession.entreePt?.commentaire || selectedSession.sortiePt?.commentaire) && (
                <div>
                  <strong>Motif / Audit :</strong>{' '}
                  {selectedSession.sortiePt?.motif ||
                    selectedSession.entreePt?.motif ||
                    selectedSession.sortiePt?.commentaire ||
                    selectedSession.entreePt?.commentaire}
                </div>
              )}
            </div>
            {canRegularize && !selectedSession.rejected && selectedSession.entreePt && !selectedSession.sortiePt && (
              <button
                type="button"
                onClick={() => openRegularizeModal(selectedSession)}
                className="btn"
                style={{ backgroundColor: colors.teal, marginTop: 14 }}
              >
                <ClipboardCheck size={16} />
                <span>Régulariser la sortie manquante</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedSession(null)}
              className="btn"
              style={{ backgroundColor: colors.primary, marginTop: 10 }}
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {selected && (
        <div className="modal-backdrop">
          <div className="modal-sheet">
            <h3 style={{ margin: '0 0 12px', fontSize: 20, color: colors.primary }}>
              Détail du pointage
            </h3>
            <div style={{ fontSize: 14, lineHeight: '24px', color: colors.text }}>
              <div>
                <strong>Employé :</strong> {getEmpName(selected)}
              </div>
              <div>
                <strong>Date / Heure :</strong>{' '}
                {(() => {
                  const dt = formatDateTime(selected.date || selected.date_heure || selected.horodatage || selected.cree_le);
                  return `${dt.date} ${dt.time}`;
                })()}
              </div>
              <div>
                <strong>Résultat :</strong> {selected.resultat || 'accepte'}
              </div>
              <div>
                <strong>Type :</strong> {(selected.type_pointage || selected.type) === 'sortie' ? 'Sortie' : 'Entrée'}
              </div>
              <div>
                <strong>Statut :</strong>{' '}
                {isPtRetard(selected)
                  ? `En retard${selected.retard_minutes ? ` (${selected.retard_minutes} min)` : ''}`
                  : selected.statut_presence || 'Normal'}
              </div>
              <div>
                <strong>Entreprise :</strong> {getEntName(selected)}
              </div>
              <div>
                <strong>Pointeuse :</strong>{' '}
                {selected.serial_pointeuse || selected.pointeuse_nom || selected.pointeuse_serial || '—'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="btn"
              style={{ backgroundColor: colors.primary, marginTop: 18 }}
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {resetModalOpen && isSuperAdmin && entrepriseId && (
        <div className="modal-backdrop">
          <div className="modal-sheet">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: colors.danger, marginBottom: 8 }}>
              <AlertTriangle size={20} />
              <h3 style={{ margin: 0, fontSize: 18 }}>Réinitialiser les pointages de test</h3>
            </div>
            <p style={{ fontSize: 13, color: colors.text, lineHeight: '19px', marginTop: 0 }}>
              Entreprise ciblée : <strong>{entMap[String(entrepriseId)] || `#${entrepriseId}`}</strong>.
              <br />
              Les sites, départements, employés, horaires, pointeuses BIOS et <strong>empreintes enrôlées sont conservés</strong>.
            </p>

            <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
              Pointeuse ciblée
            </label>
            <select
              className="input"
              value={resetTarget}
              onChange={(e) => handleSelectResetTarget(e.target.value)}
              style={{ marginBottom: 8 }}
            >
              {entPointeuses.length > 1 && (
                <option value="">-- Sélectionner une pointeuse --</option>
              )}
              {entPointeuses.map((p) => {
                const key = getPointeuseKey(p);
                const serial = getPointeuseSerial(p);
                return (
                  <option key={key} value={key}>
                    Uniquement : {p.nom || serial}{serial ? ` (${serial})` : ''}
                  </option>
                );
              })}
              <option value="__ALL__">
                ⚠️ Toute l&apos;entreprise ({entPointeuses.length} pointeuse{entPointeuses.length > 1 ? 's' : ''})
              </option>
            </select>

            <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
              Période à effacer
            </label>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
              {[
                ['all', "Tout l'historique"],
                ['today', "Aujourd'hui"],
                ['custom', 'À partir du...'],
              ].map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setResetPeriodMode(k)}
                  style={{
                    flex: 1,
                    padding: '7px 8px',
                    borderRadius: 6,
                    border: `1px solid ${resetPeriodMode === k ? colors.primary : colors.border}`,
                    backgroundColor: resetPeriodMode === k ? colors.primary : colors.surfaceMuted,
                    color: resetPeriodMode === k ? '#fff' : colors.text,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {lbl}
                </button>
              ))}
            </div>
            {resetPeriodMode === 'custom' && (
              <input
                className="input"
                type="date"
                value={resetDepuisDate}
                onChange={(e) => setResetDepuisDate(e.target.value)}
                style={{ marginBottom: 8 }}
              />
            )}

            {entPointeuses.length > 1 && isResetAllTargets && resetPeriodMode === 'all' && (
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 8,
                  backgroundColor: colors.warningSoft,
                  border: `1px solid ${colors.warningBorder}`,
                  color: colors.warningText,
                  fontSize: 12,
                  lineHeight: '17px',
                  marginBottom: 10,
                }}
              >
                ⚠️ Cette entreprise a {entPointeuses.length} pointeuses. En laissant &laquo; Toute l&apos;entreprise &raquo;, les anciennes pointeuses seront aussi effacées. Sélectionnez uniquement la nouvelle pointeuse (ou une date) pour les préserver.
              </div>
            )}

            {selectedResetPointeuse && (
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 8,
                  backgroundColor: colors.successSoft,
                  border: `1px solid ${colors.successBorder}`,
                  color: colors.successText,
                  fontSize: 12,
                  lineHeight: '17px',
                  marginBottom: 10,
                }}
              >
                ✓ Seuls les pointages/logs de <strong>{selectedResetPointeuse.nom || selectedResetSerial}</strong>{selectedResetSerial ? ` (${selectedResetSerial})` : ''} seront effacés. Les autres pointeuses restent intactes.
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14, fontSize: 13 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input
                  type="checkbox"
                  checked={resetIncludePresences}
                  onChange={(e) => setResetIncludePresences(e.target.checked)}
                />
                <span>Effacer aussi les présences calculées / justifications</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input
                  type="checkbox"
                  checked={resetIncludeLogs}
                  onChange={(e) => setResetIncludeLogs(e.target.checked)}
                />
                <span>Effacer les journaux de rejets / empreintes inconnues de test</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input
                  type="checkbox"
                  checked={resetIncludeTasks}
                  onChange={(e) => setResetIncludeTasks(e.target.checked)}
                />
                <span>Effacer les tâches locales de test enregistrées sur cet appareil</span>
              </label>
            </div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
              Tapez REINITIALISER pour confirmer
            </label>
            <input
              className="input"
              placeholder="REINITIALISER"
              value={resetConfirmText}
              onChange={(e) => setResetConfirmText(e.target.value)}
            />
            <button
              type="button"
              className="btn"
              disabled={
                resetConfirmText.trim().toUpperCase() !== 'REINITIALISER' ||
                (!resetTarget && entPointeuses.length > 0) ||
                resetMutation.isPending ||
                (resetPeriodMode === 'custom' && !/^\d{4}-\d{2}-\d{2}$/.test(resetDepuisDate.trim()))
              }
              style={{
                backgroundColor:
                  resetConfirmText.trim().toUpperCase() === 'REINITIALISER' &&
                  (Boolean(resetTarget) || entPointeuses.length === 0)
                    ? colors.danger
                    : colors.secondary,
                marginBottom: 8,
              }}
              onClick={() => {
                const resolvedDepuis =
                  resetPeriodMode === 'today'
                    ? new Date().toISOString().slice(0, 10)
                    : resetPeriodMode === 'custom'
                      ? resetDepuisDate.trim()
                      : '';
                resetMutation.mutate({
                  entId: entrepriseId,
                  includePresences: resetIncludePresences,
                  includeLogs: resetIncludeLogs,
                  pointeuseId: selectedResetPointeuse?.id,
                  pointeuseSerial: selectedResetSerial,
                  pointeuseLabel: selectedResetPointeuse?.nom || selectedResetSerial,
                  depuisDate: resolvedDepuis,
                });
              }}
            >
              {resetMutation.isPending ? <span className="spinner-sm" /> : 'Confirmer la remise à zéro'}
            </button>
            <button
              type="button"
              onClick={() => setResetModalOpen(false)}
              style={{
                width: '100%',
                padding: 10,
                background: 'none',
                border: 'none',
                color: colors.textMuted,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Annuler
            </button>
          </div>
        </div>
      )}

      {regModalOpen && canRegularize && (
        <div className="modal-backdrop" onClick={() => setRegModalOpen(false)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: colors.primary, marginBottom: 8 }}>
              <ShieldCheck size={20} />
              <h3 style={{ margin: 0, fontSize: 18 }}>Régularisation encadrée de pointage</h3>
            </div>
            <div
              style={{
                padding: '9px 11px',
                borderRadius: 8,
                backgroundColor: colors.infoSoft,
                border: `1px solid ${colors.infoBorder}`,
                color: colors.infoText,
                fontSize: 12,
                lineHeight: '17px',
                marginBottom: 12,
              }}
            >
              Procédure contrôlée : l&apos;heure saisie, le motif obligatoire et votre compte responsable (
              <strong>{user?.email || 'RH'}</strong>) sont enregistrés pour audit.
            </div>
            {!!regError && (
              <div className="toast-banner toast-error">
                <span>{regError}</span>
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setRegError('');
                if (!regEmpId) {
                  setRegError('Sélectionnez un employé.');
                  return;
                }
                if (!regSiteId) {
                  setRegError('Sélectionnez un site.');
                  return;
                }
                if (!/^\d{4}-\d{2}-\d{2}$/.test(regDate) || !/^\d{2}:\d{2}$/.test(regTime)) {
                  setRegError('Indiquez une date et une heure valides.');
                  return;
                }
                const motifClean = regMotif.trim();
                if (motifClean.length < 5) {
                  setRegError('Un motif détaillé d’au moins 5 caractères est obligatoire.');
                  return;
                }
                const iso = new Date(`${regDate}T${regTime}:00`).toISOString();
                regularizeMutation.mutate({
                  empId: regEmpId,
                  siteIdVal: regSiteId,
                  typeVal: regType,
                  horodatage: iso,
                  motif: motifClean,
                  dateLabel: regDate,
                  timeLabel: regTime,
                });
              }}
            >
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                Employé *
              </label>
              <select
                className="input"
                value={regEmpId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setRegEmpId(nextId);
                  const emp = empRecordMap[String(nextId)];
                  if (emp?.site_id) setRegSiteId(String(emp.site_id));
                }}
              >
                <option value="">-- Choisir un employé --</option>
                {(employes.data || [])
                  .filter((emp) => {
                    if (allowedSiteSet && emp.site_id != null && !allowedSiteSet.has(String(emp.site_id))) return false;
                    return true;
                  })
                  .map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {[emp.prenom, emp.nom].filter(Boolean).join(' ') || `Employé #${emp.id}`}
                      {emp.matricule ? ` (${emp.matricule})` : ''}
                    </option>
                  ))}
              </select>

              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                Site concerné *
              </label>
              <select
                className="input"
                value={regSiteId}
                onChange={(e) => setRegSiteId(e.target.value)}
              >
                <option value="">-- Choisir un site --</option>
                {(regSitesQuery.data || []).map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.nom}
                  </option>
                ))}
              </select>

              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                Type de pointage *
              </label>
              <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
                {[
                  ['sortie', 'Sortie manquante'],
                  ['entree', 'Entrée manquante'],
                ].map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setRegType(k)}
                    style={{
                      flex: 1,
                      padding: '9px 10px',
                      borderRadius: 8,
                      border: `1px solid ${regType === k ? colors.primary : colors.border}`,
                      backgroundColor: regType === k ? colors.primary : colors.surfaceMuted,
                      color: regType === k ? '#fff' : colors.text,
                      fontSize: 12.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <div style={{ flex: 1 }}>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                    Date *
                  </label>
                  <input
                    className="input"
                    type="date"
                    value={regDate}
                    onChange={(e) => setRegDate(e.target.value)}
                  />
                </div>
                <div style={{ width: 130 }}>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                    Heure exacte *
                  </label>
                  <input
                    className="input"
                    type="time"
                    value={regTime}
                    onChange={(e) => setRegTime(e.target.value)}
                  />
                </div>
              </div>

              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                Motif justificatif obligatoire * (min. 5 caractères)
              </label>
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 6 }}>
                {[
                  'Oubli de pointage sortie',
                  'Téléphone déchargé / hors service',
                  'Mission extérieure validée',
                  'Incident borne / réseau',
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setRegMotif(preset)}
                    style={{
                      padding: '4px 8px',
                      borderRadius: 6,
                      border: `1px solid ${regMotif === preset ? colors.teal : colors.border}`,
                      backgroundColor: regMotif === preset ? colors.tealSoft : colors.surfaceMuted,
                      color: regMotif === preset ? colors.tealText : colors.textMuted,
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <textarea
                className="input"
                rows={2}
                placeholder="Précisez la raison de la régularisation..."
                value={regMotif}
                onChange={(e) => setRegMotif(e.target.value)}
                style={{ resize: 'vertical' }}
              />

              <button
                type="submit"
                className="btn"
                style={{ backgroundColor: colors.primary, marginBottom: 8 }}
                disabled={regularizeMutation.isPending || regMotif.trim().length < 5}
              >
                {regularizeMutation.isPending ? <span className="spinner-sm" /> : 'Valider la régularisation'}
              </button>
              <button
                type="button"
                onClick={() => setRegModalOpen(false)}
                style={{
                  width: '100%',
                  padding: 10,
                  background: 'none',
                  border: 'none',
                  color: colors.textMuted,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Annuler
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

