import React, { useState, useEffect, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  FileSpreadsheet,
  FileText,
  Table2,
  Printer,
  RefreshCw,
  Calculator,
  CheckCircle2,
  SlidersHorizontal,
  AlertTriangle,
  Search,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
  Eye,
  X,
} from 'lucide-react';
import { pointagesApi } from '../../pointages/api';
import { employesApi } from '../../employes/api';
import { entreprisesApi } from '../../entreprises/api';
import { useEntreprises } from '../../entreprises/hooks';
import { usePermission } from '../../../hooks/usePermission';
import { useAuth } from '../../../hooks/useAuth';
import { useScope as useAuthScope } from '../../../hooks/useScope';
import { PERMISSIONS, NIVEAU } from '../../../config/permissions';
import {
  exportToCSV,
  exportToPDF,
  exportToXLSX,
  printTableDocument,
  downloadServerPdfEndpoint,
} from '../../../utils/exportReports';
import { useScope, useResolvedEntId } from '../../../context/ScopeContext';
import ModuleScopeBar from '../../../components/ModuleScopeBar';
import Card from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import { Loading, EmptyState, ErrorState } from '../../../components/feedback/States';
import { colors } from '../../../theme/colors';
import { notify } from '../../../utils/notifyBus';
import { useI18n } from '../../../context/I18nContext';
import {
  HOLIDAY_MULTIPLIERS,
  TOLERANCE_RULES,
  formatCurrency,
  computeRowFinancials,
  enumerateDateRange,
  buildPeriodPayrollSummary,
  parseWorkedHoursValue,
  toLocalDateStr,
  shiftIsoDate,
  getPrevMonthRange,
  getPayCycleRange,
  formatMultiCurrencyTotals,
} from '../../../utils/payrollCalc';
import {
  getLocalPayrollMap,
  getPayrollSettings,
  savePayrollSettings,
  getEnterpriseRhSettings,
  getLocalJustificationsMap,
  saveLocalJustification,
} from '../../../utils/payrollStore';

const STATUT_LABELS = {
  present: 'Présent',
  retard: 'Retard',
  absent: 'Absent',
  ferie: 'Férié',
  ferie_travaille: 'Férié travaillé',
  repos: 'Repos',
  justifie: 'Justifié',
};

// Gravité du retard (règles de l'entreprise — presences_jour.gravite_retard)
const GRAVITE_LABELS = {
  leger: 'léger',
  moyen: 'moyen',
  grave: 'grave',
};

const DAILY_FILTERS = [
  { key: 'all', label: 'Tous' },
  { key: 'present', label: 'Présents' },
  { key: 'retard', label: 'Retards' },
  { key: 'absent', label: 'Absents' },
  { key: 'justifie', label: 'Justifiés' },
  { key: 'ferie_travaille', label: 'Fériés travaillés' },
  { key: 'sortie_manquante', label: 'Sortie manquante' },
];

const PERIOD_FILTERS = [
  { key: 'all', label: 'Tous' },
  { key: 'retenues', label: 'Avec retenues' },
  { key: 'overtime', label: 'Heures sup.' },
  { key: 'ferie_travaille', label: 'Fériés travaillés' },
  { key: 'sortie_manquante', label: 'Sortie manquante' },
];

const DAILY_SORTS = [
  { key: 'name', label: 'Nom (A–Z)' },
  { key: 'late', label: 'Retards ↓' },
  { key: 'retenue', label: 'Retenues ↓' },
  { key: 'hours', label: 'Heures ↓' },
];

const PERIOD_SORTS = [
  { key: 'name', label: 'Nom (A–Z)' },
  { key: 'net', label: 'Net estimé ↓' },
  { key: 'late', label: 'Retards ↓' },
  { key: 'retenue', label: 'Retenues ↓' },
  { key: 'overtime', label: 'Heures sup. ↓' },
];

function getWeekRange() {
  const now = new Date();
  const day = now.getDay();
  const diffToMonday = day === 0 ? 6 : day - 1;
  const mon = new Date(now);
  mon.setDate(now.getDate() - diffToMonday);
  return {
    start: toLocalDateStr(mon),
    end: toLocalDateStr(now),
  };
}

function getMonthRange() {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  return {
    start: toLocalDateStr(first),
    end: toLocalDateStr(now),
  };
}

function formatTime(val) {
  if (!val) return '—';
  if (/^\d{2}:\d{2}/.test(String(val))) return String(val).slice(0, 5);
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

function formatMinutes(mins) {
  const n = Number(mins);
  if (!Number.isFinite(n) || n <= 0) return '—';
  return `${Math.floor(n / 60)}h${String(n % 60).padStart(2, '0')}`;
}

function mapPresenceRow(r, i, entMap) {
  const rawStatut = String(r.statut || '').toLowerCase();
  const retardMin = Number(r.retard_min ?? r.retard_minutes ?? 0);
  const statutLabel =
    STATUT_LABELS[rawStatut] ||
    (r.statut && STATUT_LABELS[rawStatut] === undefined && /^[A-Z]/.test(r.statut)
      ? r.statut
      : retardMin > 0
        ? 'Retard'
        : 'Présent');

  return {
    id: r.id || `${r.employe_id || i}_${r.date || ''}`,
    employe_id: r.employe_id,
    entreprise_id: r.entreprise_id ?? null,
    site_id: r.site_id ?? null,
    departement_id: r.departement_id ?? null,
    date: toLocalDateStr(r.date || ''),
    employe:
      [r.prenom || r.employe_prenom, r.nom || r.employe_nom].filter(Boolean).join(' ') ||
      r.employe ||
      `Employé #${r.employe_id || i + 1}`,
    entreprise: r.entreprise_nom || entMap[String(r.entreprise_id)] || '—',
    premiere_entree: formatTime(r.premiere_entree || r.heure_entree),
    derniere_sortie: formatTime(r.derniere_sortie || r.heure_sortie),
    temps_travaille_min: Number(r.temps_travaille_min || 0),
    heures_travaillees: r.heures_travaillees || formatMinutes(r.temps_travaille_min),
    retard_minutes: retardMin,
    gravite_retard: r.gravite_retard || null,
    est_justifie: Boolean(r.est_justifie),
    motif_justification: r.motif_justification || '',
    justification_statut: r.justification_statut || (r.est_justifie ? 'acceptee' : 'aucune'),
    demande_justification: r.demande_justification || '',
    heures_manquees_min: Number(r.heures_manquees_min || 0),
    statut: statutLabel,
  };
}

function computePresencesFromLogs(pointages, employes, dateStr, entMap, justificationsMap = {}) {
  const byEmp = new Map();
  const targetLocal = toLocalDateStr(dateStr);
  const filteredLogs = pointages.filter((p) => {
    if (p.resultat === 'refuse' || p.resultat === 'inconnu') return false;
    if (!targetLocal) return true;
    const ptLocal = toLocalDateStr(p.date || p.date_heure || p.horodatage || p.cree_le || '');
    return ptLocal === targetLocal;
  });

  const activeEmps = (employes || []).filter(
    (emp) => emp.statut !== 'inactif' && emp.statut !== 'archive' && !emp.archive
  );
  const empLookup = Object.fromEntries(activeEmps.map((e) => [String(e.id), e]));

  for (const pt of filteredLogs) {
    if (!pt.employe_id) continue;
    const id = String(pt.employe_id);
    const empRecord = empLookup[id];
    if (!byEmp.has(id)) {
      byEmp.set(id, {
        employe_id: id,
        entreprise_id: pt.entreprise_id ?? empRecord?.entreprise_id ?? null,
        nom:
          [pt.employe_prenom || empRecord?.prenom, pt.employe_nom || empRecord?.nom]
            .filter(Boolean)
            .join(' ') ||
          pt.nom ||
          `Employé #${id}`,
        entreprise: pt.entreprise_nom || entMap[String(pt.entreprise_id || empRecord?.entreprise_id)] || '—',
        entrees: [],
        sorties: [],
        retard_minutes: 0,
        en_retard: false,
        site_id: pt.site_id ?? empRecord?.site_id ?? null,
        departement_id: pt.departement_id ?? empRecord?.departement_id ?? null,
      });
    }
    const rec = byEmp.get(id);
    const ts = new Date(pt.date || pt.date_heure || pt.horodatage || pt.cree_le);
    if (!Number.isNaN(ts.getTime())) {
      if ((pt.type_pointage || pt.type) === 'sortie') rec.sorties.push(ts);
      else rec.entrees.push(ts);
    }
    if (pt.retard_minutes) {
      rec.retard_minutes = Math.max(rec.retard_minutes, Number(pt.retard_minutes) || 0);
      rec.en_retard = true;
    } else if (pt.statut_presence === 'retard' || pt.en_retard) {
      rec.en_retard = true;
    }
  }

  for (const emp of activeEmps) {
    const id = String(emp.id);
    if (!byEmp.has(id)) {
      byEmp.set(id, {
        employe_id: id,
        entreprise_id: emp.entreprise_id ?? null,
        nom: [emp.prenom, emp.nom].filter(Boolean).join(' ') || `Employé #${id}`,
        entreprise: emp.entreprise_nom || entMap[String(emp.entreprise_id)] || '—',
        entrees: [],
        sorties: [],
        retard_minutes: 0,
        absent: true,
        site_id: emp.site_id ?? null,
        departement_id: emp.departement_id ?? null,
      });
    }
  }

  return Array.from(byEmp.values()).map((r) => {
    const firstIn = r.entrees.sort((a, b) => a - b)[0];
    const lastOut = r.sorties.sort((a, b) => b - a)[0];
    let tempsMin = 0;
    let heures = '—';
    if (firstIn && lastOut && lastOut > firstIn) {
      tempsMin = Math.round((lastOut - firstIn) / 60000);
      heures = `${Math.floor(tempsMin / 60)}h${String(tempsMin % 60).padStart(2, '0')}`;
    }
    const localJust = justificationsMap[`${r.employe_id}_${targetLocal}`];
    const estJustifie = Boolean(localJust?.est_justifie);
    const motifJust = estJustifie ? localJust?.motif || '' : '';
    const statut = estJustifie
      ? 'Justifié'
      : r.absent
        ? 'Absent'
        : r.en_retard || r.retard_minutes > 0
          ? 'Retard'
          : 'Présent';

    return {
      id: r.employe_id,
      employe_id: r.employe_id,
      entreprise_id: r.entreprise_id,
      site_id: r.site_id ?? null,
      departement_id: r.departement_id ?? null,
      date: targetLocal,
      employe: r.nom,
      entreprise: r.entreprise,
      premiere_entree: firstIn
        ? firstIn.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
        : '—',
      derniere_sortie: lastOut
        ? lastOut.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
        : '—',
      temps_travaille_min: tempsMin,
      heures_travaillees: heures,
      retard_minutes: r.retard_minutes,
      gravite_retard: r.gravite_retard || null,
      est_justifie: estJustifie,
      motif_justification: motifJust,
      statut,
    };
  });
}

function getToneForStatut(statut) {
  if (statut === 'Absent') return 'danger';
  if (statut === 'Retard') return 'warning';
  if (['Repos', 'Férié'].includes(statut)) return 'neutral';
  return 'success';
}

export default function RapportsScreen() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { user } = useAuth();
  const employeeSelf = user?.role === 'employe';
  const employeeSelfId = user?.employe_id ?? user?.employee_id ?? null;
  const hasManagePresencePermission = usePermission(PERMISSIONS.GERER_PRESENCES, NIVEAU.ECRITURE);
  const canManagePresences = !employeeSelf && hasManagePresencePermission;
  const { selectedSiteId, selectedDeptId } = useScope();

  const todayLocal = toLocalDateStr(new Date());
  const [viewMode, setViewMode] = useState('daily');
  const [date, setDate] = useState(() => todayLocal);
  const [startDate, setStartDate] = useState(() => getMonthRange().start);
  const [endDate, setEndDate] = useState(() => getMonthRange().end);

  const [empSearch, setEmpSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('name');
  const [showRules, setShowRules] = useState(false);

  const [payrollSettings, setPayrollSettings] = useState(() => getPayrollSettings());
  const [localPayrollMap, setLocalPayrollMap] = useState(() => getLocalPayrollMap());
  const [justificationsMap, setJustificationsMap] = useState(() => getLocalJustificationsMap());

  const [detailEmpId, setDetailEmpId] = useState(null);
  const [justifRow, setJustifRow] = useState(null);
  const [motif, setMotif] = useState('');
  const [requestJustifRow, setRequestJustifRow] = useState(null);
  const [requestMotif, setRequestMotif] = useState('');
  const [modalError, setModalError] = useState('');
  const [feedback, setFeedback] = useState(null);

  const entreprises = useEntreprises();
  const entList = useMemo(() => entreprises.data || [], [entreprises.data]);
  const entrepriseId = useResolvedEntId(entList, { allowAll: true });

  const paieSettingsQuery = useQuery({
    queryKey: ['ent-paie-settings', entrepriseId],
    enabled: !employeeSelf && Boolean(entrepriseId),
    queryFn: () => entreprisesApi.getPaieSettings(entrepriseId),
    retry: false,
  });

  useEffect(() => {
    if (!paieSettingsQuery.data || employeeSelf) return;
    const raw = paieSettingsQuery.data;
    const d = { ...raw, ...(raw.settings_json || {}) };
    setPayrollSettings((prev) => {
      const merged = {
        ...prev,
        toleranceRule: d.tolerance_rule || prev.toleranceRule || 'full',
        holidayMultiplier: Number(d.holiday_multiplier ?? prev.holidayMultiplier ?? 2),
        ...(d.devise ? { devise: d.devise } : {}),
      };
      savePayrollSettings(merged);
      return merged;
    });
  }, [paieSettingsQuery.data, employeeSelf]);

  const rhSettingsByEnt = useMemo(() => {
    const out = {};
    for (const ent of entList) {
      const base = getEnterpriseRhSettings(ent.id, ent);
      if (entrepriseId && String(ent.id) === String(entrepriseId) && paieSettingsQuery.data) {
        const rawSrv = paieSettingsQuery.data;
        const srv = { ...rawSrv, ...(rawSrv.settings_json || {}) };
        out[String(ent.id)] = {
          ...base,
          ...(srv.devise ? { devise: srv.devise } : {}),
          ...(srv.jour_debut_paie != null ? { jour_debut_paie: Number(srv.jour_debut_paie) } : {}),
          ...(srv.seuil_heures_sup != null ? { seuil_heures_sup: Number(srv.seuil_heures_sup) } : {}),
          ...(srv.taux_heures_sup != null ? { taux_heures_sup: Number(srv.taux_heures_sup) } : {}),
        };
      } else {
        out[String(ent.id)] = base;
      }
    }
    return out;
  }, [entList, entrepriseId, paieSettingsQuery.data]);

  const activeRhSettings = useMemo(() => {
    if (entrepriseId && rhSettingsByEnt[String(entrepriseId)]) {
      return rhSettingsByEnt[String(entrepriseId)];
    }
    if (entList[0]) return getEnterpriseRhSettings(entList[0].id, entList[0]);
    return { devise: 'FCFA', jour_debut_paie: 1, seuil_heures_sup: 40, taux_heures_sup: 1.25 };
  }, [entrepriseId, rhSettingsByEnt, entList]);

  useEffect(() => {
    if (employeeSelf) {
      setLocalPayrollMap({});
      setJustificationsMap({});
      return;
    }
    setLocalPayrollMap(getLocalPayrollMap());
    setJustificationsMap(getLocalJustificationsMap());
  }, [employeeSelf, viewMode, date, startDate, endDate, entrepriseId]);

  const updateSettings = async (patch) => {
    const next = { ...payrollSettings, ...patch };
    setPayrollSettings(next);
    savePayrollSettings(next);
    if (entrepriseId && canManagePresences) {
      try {
        await entreprisesApi.updatePaieSettings(entrepriseId, {
          tolerance_rule: next.toleranceRule,
          holiday_multiplier: Number(next.holidayMultiplier),
        });
        qc.invalidateQueries({ queryKey: ['ent-paie-settings', entrepriseId] });
      } catch (e) {
        notify({
          nature: 'presence',
          tone: 'warning',
          title: 'Règles paie (serveur)',
          message: e?.message || 'Synchronisation serveur différée',
        });
      }
    }
  };

  const empLookupQuery = useQuery({
    queryKey: ['rapports-emp-lookup', entrepriseId, employeeSelfId],
    queryFn: () =>
      employesApi.list({
        entreprise_id: entrepriseId || undefined,
        ...(employeeSelf ? { employe_id: employeeSelfId || '__none__' } : {}),
        statut: 'tous',
        limit: 500,
      }),
    retry: false,
  });

  const isIsoDateValid = (val) => /^\d{4}-\d{2}-\d{2}$/.test(String(val || '').trim());
  const isDailyDateValid = isIsoDateValid(date);
  const isPeriodDatesValid = isIsoDateValid(startDate) && isIsoDateValid(endDate);

  const periodCalendarDays = useMemo(() => {
    if (!isPeriodDatesValid) return 0;
    const s = new Date(`${startDate}T12:00:00`);
    const e = new Date(`${endDate}T12:00:00`);
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return 0;
    return Math.abs(Math.round((e - s) / 86400000)) + 1;
  }, [isPeriodDatesValid, startDate, endDate]);

  const horairesQuery = useQuery({
    queryKey: ['rapports-horaires', entrepriseId],
    queryFn: () => employesApi.horaires({ entreprise_id: entrepriseId || undefined }),
    retry: false,
    enabled: !employeeSelf,
  });

  const feriesQuery = useQuery({
    queryKey: ['rapports-feries', entrepriseId],
    queryFn: () => employesApi.joursFeries({ entreprise_id: entrepriseId || undefined }),
    retry: false,
    enabled: !employeeSelf,
  });

  const empLookup = useMemo(
    () => Object.fromEntries((empLookupQuery.data || []).map((e) => [String(e.id), e])),
    [empLookupQuery.data]
  );

  const horairesById = useMemo(
    () => Object.fromEntries((horairesQuery.data || []).map((h) => [String(h.id), h])),
    [horairesQuery.data]
  );

  const ferieSet = useMemo(() => {
    const list = Array.isArray(feriesQuery.data) ? feriesQuery.data : [];
    return new Set(list.map((f) => toLocalDateStr(f.date || '')).filter(Boolean));
  }, [feriesQuery.data]);

  const entMap = useMemo(
    () => Object.fromEntries(entList.map((ent) => [String(ent.id), ent.nom])),
    [entList]
  );

  const report = useQuery({
    queryKey: ['rapports-presences', date, entrepriseId, employeeSelfId],
    enabled: viewMode === 'daily' && isDailyDateValid,
    queryFn: async () => {
      try {
        const direct = await pointagesApi.presences({
          date,
          entreprise_id: entrepriseId || undefined,
          ...(employeeSelf ? { employe_id: employeeSelfId || '__none__' } : {}),
        });
        if (Array.isArray(direct) && direct.length > 0) {
          return direct
            .filter((r) => !employeeSelf || (employeeSelfId && String(r.employe_id) === String(employeeSelfId)))
            .map((r, i) => mapPresenceRow(r, i, entMap));
        }
      } catch {
        // fallback computed below
      }

      const [logsRes, empsRes] = await Promise.allSettled([
        pointagesApi
          .listAll({
            du: `${shiftIsoDate(date, -1)}T00:00:00.000Z`,
            au: `${shiftIsoDate(date, 1)}T23:59:59.999Z`,
            entreprise_id: entrepriseId || undefined,
            ...(employeeSelf ? { employe_id: employeeSelfId || '__none__' } : {}),
            limit: 500,
          })
          .then((items) =>
            items.filter((item) => !employeeSelf || (employeeSelfId && String(item.employe_id) === String(employeeSelfId)))
          ),
        employesApi
          .list({
            entreprise_id: entrepriseId || undefined,
            ...(employeeSelf ? { employe_id: employeeSelfId || '__none__' } : {}),
            statut: 'actif',
            limit: 500,
          })
          .then((items) =>
            items.filter((item) => !employeeSelf || (employeeSelfId && String(item.id) === String(employeeSelfId)))
          ),
      ]);
      if (logsRes.status === 'rejected' && empsRes.status === 'rejected') {
        throw logsRes.reason || new Error('Impossible de charger le rapport');
      }
      const logs = logsRes.status === 'fulfilled' ? logsRes.value : [];
      const emps = empsRes.status === 'fulfilled' ? empsRes.value : [];
      return computePresencesFromLogs(logs, emps, date, entMap, employeeSelf ? {} : getLocalJustificationsMap());
    },
  });

  const periodDates = useMemo(
    () => (isPeriodDatesValid ? enumerateDateRange(startDate, endDate) : []),
    [isPeriodDatesValid, startDate, endDate]
  );
  const periodFrom = periodDates[0] || startDate;
  const periodTo = periodDates[periodDates.length - 1] || endDate;

  const periodLogsQuery = useQuery({
    queryKey: ['rapports-period-logs', periodFrom, periodTo, entrepriseId, employeeSelfId],
    enabled: !employeeSelf && viewMode === 'period' && isPeriodDatesValid && periodDates.length > 0,
    queryFn: async () =>
      pointagesApi
        .listAll({
          du: `${shiftIsoDate(periodFrom, -1)}T00:00:00.000Z`,
          au: `${shiftIsoDate(periodTo, 1)}T23:59:59.999Z`,
          entreprise_id: entrepriseId || undefined,
          ...(employeeSelf ? { employe_id: employeeSelfId || '__none__' } : {}),
          limit: 500,
        })
        .then((items) =>
          items.filter((item) => !employeeSelf || (employeeSelfId && String(item.employe_id) === String(employeeSelfId)))
        ),
  });

  const periodPresencesQuery = useQuery({
    queryKey: ['rapports-period-presences', periodFrom, periodTo, entrepriseId],
    enabled: !employeeSelf && viewMode === 'period' && isPeriodDatesValid && periodDates.length > 0,
    queryFn: async () => {
      try {
        const res = await pointagesApi.presences({
          du: periodFrom,
          au: periodTo,
          entreprise_id: entrepriseId || undefined,
          ...(employeeSelf ? { employe_id: employeeSelfId || '__none__' } : {}),
        });
        return Array.isArray(res)
          ? res.filter((item) => !employeeSelf || (employeeSelfId && String(item.employe_id) === String(employeeSelfId)))
          : [];
      } catch {
        return [];
      }
    },
    retry: false,
  });

  const tasksQuery = useQuery({
    queryKey: ['rapports-tasks', entrepriseId, viewMode, date, periodFrom, periodTo],
    enabled: !employeeSelf,
    queryFn: () =>
      employesApi.listTasks({
        entreprise_id: entrepriseId || undefined,
        ...(viewMode === 'daily'
          ? { du: date, au: date }
          : { du: periodFrom, au: periodTo }),
      }),
    retry: false,
  });

  const tasksList = useMemo(
    () => (employeeSelf ? [] : Array.isArray(tasksQuery.data) ? tasksQuery.data : []),
    [employeeSelf, tasksQuery.data]
  );

  const serverPaieQuery = useQuery({
    queryKey: ['rapports-paie-server', periodFrom, periodTo, entrepriseId, selectedSiteId, selectedDeptId],
    enabled: !employeeSelf && viewMode === 'period' && isPeriodDatesValid && periodDates.length > 0 && periodCalendarDays <= 93,
    queryFn: () =>
      pointagesApi.rapportsPaie({
        du: periodFrom,
        au: periodTo,
        entreprise_id: entrepriseId || undefined,
        site_id: selectedSiteId || undefined,
        departement_id: selectedDeptId || undefined,
      }),
    retry: false,
  });

  const recalcMutation = useMutation({
    mutationFn: () =>
      pointagesApi.recalculerPresences({
        date,
        entreprise_id: entrepriseId || undefined,
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['rapports-presences'] });
      qc.invalidateQueries({ queryKey: ['rapports-period-presences'] });
      const msg = `Présences recalculées (${res?.recalcules ?? 0} fiche(s))`;
      setFeedback({ type: 'success', message: msg });
      notify({
        nature: 'presence',
        tone: 'success',
        title: 'Recalcul terminé',
        message: msg,
      });
    },
    onError: (e) => {
      setFeedback({ type: 'error', message: e.message });
      notify({
        nature: 'presence',
        tone: 'error',
        title: 'Échec du recalcul des présences',
        message: e.message,
      });
    },
  });

  const justifMutation = useMutation({
    mutationFn: ({ employeId, targetDate, textMotif, estJustifie, decision }) =>
      pointagesApi.justifierPresence(employeId, targetDate, {
        est_justifie: estJustifie,
        motif: textMotif,
        ...(decision ? { decision } : {}),
      }),
    onSuccess: (_, vars) => {
      const updatedMap = saveLocalJustification(vars.employeId, vars.targetDate, {
        est_justifie: vars.estJustifie,
        motif: vars.textMotif,
      });
      setJustificationsMap(updatedMap);
      qc.invalidateQueries({ queryKey: ['rapports-presences'] });
      qc.invalidateQueries({ queryKey: ['rapports-period-presences'] });
      setJustifRow(null);
      setMotif('');
      setModalError('');
      setFeedback({ type: 'success', message: 'Justification enregistrée' });
      notify({
        nature: 'presence',
        tone: 'success',
        title: 'Justification enregistrée',
        message: 'Fiche de présence mise à jour',
      });
    },
    onError: (e) => {
      setModalError(e.message);
      notify({
        nature: 'presence',
        tone: 'error',
        title: 'Échec de la justification',
        message: e.message,
      });
    },
  });

  const requestJustifMutation = useMutation({
    mutationFn: ({ employeId, targetDate, textMotif }) =>
      pointagesApi.demanderJustification(employeId, targetDate, textMotif),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ['rapports-presences'] });
      qc.invalidateQueries({ queryKey: ['rapports-period-presences'] });
      setRequestJustifRow(null);
      setRequestMotif('');
      setModalError('');
      const msg = `Votre justification du ${vars.targetDate} est en attente de validation.`;
      setFeedback({ type: 'success', message: msg });
      notify({
        nature: 'presence',
        tone: 'success',
        title: 'Demande envoyée',
        message: msg,
      });
    },
    onError: (e) => {
      setModalError(e.message);
      notify({
        nature: 'presence',
        tone: 'error',
        title: 'Échec de la demande',
        message: e.message,
      });
    },
  });

  const tasksByEmpDate = useMemo(() => {
    const map = new Map();
    for (const t of tasksList) {
      if (!t?.employe_id || !t?.date) continue;
      const key = `${t.employe_id}_${t.date}`;
      map.set(key, (map.get(key) || 0) + Math.max(1, Number(t.quantite || 1)));
    }
    return map;
  }, [tasksList]);

  const { siteIds, isRestrictedToSites } = useAuthScope();
  const allowedSiteSet = useMemo(
    () => (isRestrictedToSites && Array.isArray(siteIds) ? new Set(siteIds.map(String)) : null),
    [isRestrictedToSites, siteIds]
  );

  // Daily enriched rows
  const dailyRowsAll = useMemo(() => {
    const rawRows = (report.data || []).filter(
      (row) => !employeeSelf || (employeeSelfId && String(row.employe_id) === String(employeeSelfId))
    );
    return rawRows
      .filter((r) => {
        const empRec = r.employe_id ? empLookup[String(r.employe_id)] : null;
        const rSite = r.site_id ?? empRec?.site_id;
        if (allowedSiteSet && (!rSite || !allowedSiteSet.has(String(rSite)))) return false;
        if (selectedSiteId) {
          if (String(rSite || '') !== String(selectedSiteId)) return false;
        }
        if (selectedDeptId) {
          const rDept = r.departement_id ?? empRec?.departement_id;
          if (String(rDept || '') !== String(selectedDeptId)) return false;
        }
        return true;
      })
      .map((r) => {
        const empRec = r.employe_id ? empLookup[String(r.employe_id)] : null;
        const horaire = empRec?.horaire_id ? horairesById[String(empRec.horaire_id)] : null;
        const localPay = r.employe_id ? localPayrollMap[String(r.employe_id)] : null;
        const entIdForEmp = r.entreprise_id ?? empRec?.entreprise_id;
        const rh = entIdForEmp ? rhSettingsByEnt[String(entIdForEmp)] : null;
        const empForCalc = rh?.devise && empRec && !empRec.devise ? { ...empRec, devise: rh.devise } : empRec || {};
        const rowDate = r.date || date;
        const localJust = r.employe_id ? justificationsMap[`${r.employe_id}_${rowDate}`] : null;
        const estJustifie = localJust ? Boolean(localJust.est_justifie) : Boolean(r.est_justifie);
        const motifJust = localJust ? localJust.motif || '' : r.motif_justification || '';

        const hasWorked =
          (r.premiere_entree && r.premiere_entree !== '—') || parseWorkedHoursValue(r) > 0;
        let normalizedStatut = r.statut;
        if (estJustifie) {
          normalizedStatut = 'Justifié';
        } else if (ferieSet.has(rowDate)) {
          if (hasWorked) normalizedStatut = 'Férié travaillé';
          else if (r.statut === 'Absent') normalizedStatut = 'Férié';
        }
        const normalizedRow = {
          ...r,
          date: rowDate,
          statut: normalizedStatut,
          est_justifie: estJustifie,
          motif_justification: motifJust,
        };
        const tasksCount = tasksByEmpDate.get(`${r.employe_id}_${rowDate}`) || 0;
        const fin = computeRowFinancials(normalizedRow, empForCalc, horaire, {
          localPayroll: localPay,
          toleranceRule: payrollSettings.toleranceRule,
          holidayMultiplier: payrollSettings.holidayMultiplier,
          ferieSet,
          tasksCount,
        });
        return { ...normalizedRow, matricule: empRec?.matricule || '', devise: fin.devise, fin };
      });
  }, [
    report.data,
    empLookup,
    allowedSiteSet,
    selectedSiteId,
    selectedDeptId,
    horairesById,
    localPayrollMap,
    rhSettingsByEnt,
    date,
    justificationsMap,
    ferieSet,
    tasksByEmpDate,
    payrollSettings,
    employeeSelf,
    employeeSelfId,
  ]);

  const dailyFiltered = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    const list = dailyRowsAll.filter((r) => {
      if (q && !`${r.employe} ${r.matricule}`.toLowerCase().includes(q)) return false;
      if (statusFilter === 'present') {
        return ['Présent', 'Retard', 'Férié travaillé'].includes(r.statut);
      }
      if (statusFilter === 'retard') return r.statut === 'Retard' || r.retard_minutes > 0;
      if (statusFilter === 'absent') return r.statut === 'Absent';
      if (statusFilter === 'justifie') return r.statut === 'Justifié' || r.est_justifie;
      if (statusFilter === 'ferie_travaille') return r.fin?.isFerieTravaille;
      if (statusFilter === 'sortie_manquante') return r.fin?.sortieManquante;
      return true;
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'late') return Number(b.retard_minutes || 0) - Number(a.retard_minutes || 0);
      if (sortBy === 'retenue') return Number(b.fin?.retenue || 0) - Number(a.fin?.retenue || 0);
      if (sortBy === 'hours') return Number(b.fin?.workedHours || 0) - Number(a.fin?.workedHours || 0);
      return String(a.employe || '').localeCompare(String(b.employe || ''), 'fr');
    });
  }, [dailyRowsAll, empSearch, statusFilter, sortBy]);

  // Period summary rows
  const periodRowsAll = useMemo(() => {
    if (viewMode !== 'period') return [];
    const activeEmps = (empLookupQuery.data || []).filter((emp) => {
      if (emp.statut === 'inactif' || emp.statut === 'archive' || emp.archive) return false;
      if (entrepriseId && String(emp.entreprise_id) !== String(entrepriseId)) return false;
      if (allowedSiteSet && (!emp.site_id || !allowedSiteSet.has(String(emp.site_id)))) return false;
      if (selectedSiteId && String(emp.site_id || '') !== String(selectedSiteId)) return false;
      if (selectedDeptId && String(emp.departement_id || '') !== String(selectedDeptId)) return false;
      return true;
    });
    const localRows = buildPeriodPayrollSummary({
      dates: periodDates,
      employes: activeEmps,
      logs: periodLogsQuery.data || [],
      presences: periodPresencesQuery.data || [],
      justificationsMap,
      horairesById,
      ferieSet,
      localPayrollMap,
      tasksList,
      entMap,
      rhSettingsByEnt,
      toleranceRule: payrollSettings.toleranceRule,
      holidayMultiplier: payrollSettings.holidayMultiplier,
    });
    const serverItems = Array.isArray(serverPaieQuery.data)
      ? serverPaieQuery.data
      : serverPaieQuery.data?.items || serverPaieQuery.data?.employes || serverPaieQuery.data?.rows || [];
    if (!Array.isArray(serverItems) || serverItems.length === 0) return localRows;
    const srvById = new Map(
      serverItems
        .filter((sRow) => sRow?.employe_id != null || sRow?.id != null)
        .map((sRow) => [String(sRow.employe_id ?? sRow.id), sRow])
    );
    return localRows.map((row) => {
      const srv = srvById.get(String(row.employe_id));
      if (!srv) return row;
      return {
        ...row,
        joursPresents: srv.jours_presents ?? row.joursPresents,
        joursAbsents: srv.jours_absents ?? row.joursAbsents,
        joursRetard: srv.jours_retard ?? row.joursRetard,
        joursJustifies: srv.jours_justifies ?? row.joursJustifies,
        totalRetardMin: srv.retard_minutes ?? srv.total_retard_min ?? row.totalRetardMin,
        totalHeuresTravaillees: srv.heures_travaillees ?? row.totalHeuresTravaillees,
        overtimeHours: srv.heures_sup ?? row.overtimeHours,
        totalBonusFerie: srv.bonus_feries ?? srv.total_bonus_feries ?? row.totalBonusFerie,
        overtimeBonus: srv.bonus_heures_sup ?? row.overtimeBonus,
        totalRetenues: srv.total_retenues ?? row.totalRetenues,
        netEstime: srv.net_estime ?? srv.net_a_payer ?? srv.salaire_net ?? row.netEstime,
      };
    });
  }, [
    viewMode,
    empLookupQuery.data,
    entrepriseId,
    allowedSiteSet,
    selectedSiteId,
    selectedDeptId,
    periodDates,
    periodLogsQuery.data,
    periodPresencesQuery.data,
    serverPaieQuery.data,
    justificationsMap,
    horairesById,
    ferieSet,
    localPayrollMap,
    tasksList,
    entMap,
    rhSettingsByEnt,
    payrollSettings,
  ]);

  const periodFiltered = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    const list = periodRowsAll.filter((r) => {
      if (q && !`${r.employe} ${r.matricule}`.toLowerCase().includes(q)) return false;
      if (statusFilter === 'retenues') return r.totalRetenues > 0;
      if (statusFilter === 'overtime') return r.overtimeHours > 0;
      if (statusFilter === 'ferie_travaille') return r.joursFeriesTravailles > 0;
      if (statusFilter === 'sortie_manquante') return r.sortiesManquantes > 0;
      return true;
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'net') return Number(b.netEstime || 0) - Number(a.netEstime || 0);
      if (sortBy === 'late') return Number(b.totalRetardMin || 0) - Number(a.totalRetardMin || 0);
      if (sortBy === 'retenue') return Number(b.totalRetenues || 0) - Number(a.totalRetenues || 0);
      if (sortBy === 'overtime') return Number(b.overtimeHours || 0) - Number(a.overtimeHours || 0);
      return String(a.employe || '').localeCompare(String(b.employe || ''), 'fr');
    });
  }, [periodRowsAll, empSearch, statusFilter, sortBy]);

  const activeDetailEmp = useMemo(
    () => (detailEmpId ? periodRowsAll.find((r) => String(r.employe_id) === String(detailEmpId)) || null : null),
    [detailEmpId, periodRowsAll]
  );

  const isLoadingActive = viewMode === 'daily' ? report.isLoading : periodLogsQuery.isLoading || empLookupQuery.isLoading;
  const activeError = viewMode === 'daily' ? report.error : periodLogsQuery.error;
  const isRefetchingActive = viewMode === 'daily' ? report.isRefetching : periodLogsQuery.isRefetching;

  const refreshAll = () => {
    if (!employeeSelf) {
      setLocalPayrollMap(getLocalPayrollMap());
      setJustificationsMap(getLocalJustificationsMap());
      horairesQuery.refetch();
      feriesQuery.refetch();
      tasksQuery.refetch();
      if (entrepriseId) paieSettingsQuery.refetch();
    }
    empLookupQuery.refetch();
    if (viewMode === 'daily') report.refetch();
    else {
      periodLogsQuery.refetch();
      periodPresencesQuery.refetch();
      serverPaieQuery.refetch();
    }
  };

  if (isLoadingActive) return <Loading />;
  if (activeError) return <ErrorState message={activeError.message} onRetry={refreshAll} />;

  // Daily KPIs
  const dailyPresents = dailyFiltered.filter((r) => ['Présent', 'Retard', 'Férié travaillé'].includes(r.statut)).length;
  const dailyRetards = dailyFiltered.filter((r) => r.statut === 'Retard' || r.retard_minutes > 0).length;
  const dailyRetardMinTotal = dailyFiltered.reduce((acc, r) => acc + Number(r.retard_minutes || 0), 0);
  const dailyAbsents = dailyFiltered.filter((r) => r.statut === 'Absent').length;
  const dailyMissingExits = dailyRowsAll.filter((r) => r.fin?.sortieManquante).length;
  const dailyBonusStr = formatMultiCurrencyTotals(dailyFiltered, (r) => r.fin?.bonusFerie || 0, { prefix: '+' });
  const dailyRetenuesStr = formatMultiCurrencyTotals(dailyFiltered, (r) => r.fin?.retenue || 0, { prefix: '−' });

  // Period KPIs
  const periodTotalHours = Math.round(periodFiltered.reduce((a, r) => a + r.totalHeuresTravaillees, 0) * 10) / 10;
  const periodTotalOvertimeHours = Math.round(periodFiltered.reduce((a, r) => a + r.overtimeHours, 0) * 10) / 10;
  const periodMissingExits = periodRowsAll.reduce((a, r) => a + (r.sortiesManquantes || 0), 0);
  const periodBonusSupStr = formatMultiCurrencyTotals(
    periodFiltered,
    (r) => (r.totalBonusFerie || 0) + (r.overtimeBonus || 0),
    { prefix: '+' }
  );
  const periodRetenuesStr = formatMultiCurrencyTotals(periodFiltered, 'totalRetenues', { prefix: '−' });
  const periodNetStr = formatMultiCurrencyTotals(periodFiltered, 'netEstime');

  const exportDailyHeaders = [
    'Employé',
    'Entreprise',
    'Entrée',
    'Sortie',
    'Heures',
    'Retard',
    'Gravité',
    'Statut',
    'Bonus Férié',
    'Retenue',
    'Détail calcul',
  ];
  const exportDailyRows = dailyFiltered.map((r) => [
    r.employe,
    r.entreprise,
    r.premiere_entree,
    r.derniere_sortie,
    r.heures_travaillees,
    r.retard_minutes > 0 ? `${r.retard_minutes} min` : '0',
    r.gravite_retard ? (GRAVITE_LABELS[r.gravite_retard] || r.gravite_retard) : '—',
    r.motif_justification ? `${r.statut} (${r.motif_justification})` : r.statut,
    r.fin?.bonusFerie ? `+${formatCurrency(r.fin.bonusFerie, r.fin.devise)}` : '0',
    r.fin?.retenue ? `−${formatCurrency(r.fin.retenue, r.fin.devise)}` : '0',
    r.fin?.detailCalcul || '',
  ]);
  const exportDailyFooter = [
    `TOTAL (${dailyFiltered.length})`,
    '',
    '',
    '',
    '',
    `${dailyRetardMinTotal} min`,
    '',
    `${dailyPresents} prés. / ${dailyAbsents} abs.`,
    dailyBonusStr,
    dailyRetenuesStr,
    '',
  ];

  const exportPeriodHeaders = [
    'Employé',
    'Entreprise',
    'Mode',
    'Salaire Base',
    'Jours Prés.',
    'Heures Trav.',
    'H. Sup.',
    'Retards (min)',
    'Absences',
    'Justifiés',
    'Fériés Trav.',
    'Sorties Manq.',
    'Bonus Fériés + H.Sup.',
    'Retenues',
    'Net Estimé',
  ];
  const exportPeriodRows = periodFiltered.map((r) => [
    r.employe,
    r.entreprise,
    r.modeLabel,
    r.salaireBase > 0 ? formatCurrency(r.salaireBase, r.devise) : '—',
    r.joursPresents,
    `${r.totalHeuresTravaillees}h`,
    r.overtimeHours > 0 ? `${r.overtimeHours}h` : '0h',
    r.totalRetardMin,
    r.joursAbsents,
    r.joursJustifies,
    r.joursFeriesTravailles,
    r.sortiesManquantes,
    r.totalBonusFerie + r.overtimeBonus > 0
      ? `+${formatCurrency(r.totalBonusFerie + r.overtimeBonus, r.devise)}`
      : '0',
    r.totalRetenues > 0 ? `−${formatCurrency(r.totalRetenues, r.devise)}` : '0',
    r.salaireBase > 0 || r.netEstime > 0 ? formatCurrency(r.netEstime, r.devise) : '—',
  ]);
  const exportPeriodFooter = [
    `TOTAL (${periodFiltered.length})`,
    '',
    '',
    '',
    periodFiltered.reduce((a, r) => a + r.joursPresents, 0),
    `${periodTotalHours}h`,
    `${periodTotalOvertimeHours}h`,
    periodFiltered.reduce((a, r) => a + r.totalRetardMin, 0),
    periodFiltered.reduce((a, r) => a + r.joursAbsents, 0),
    periodFiltered.reduce((a, r) => a + r.joursJustifies, 0),
    periodFiltered.reduce((a, r) => a + r.joursFeriesTravailles, 0),
    periodFiltered.reduce((a, r) => a + r.sortiesManquantes, 0),
    periodBonusSupStr,
    periodRetenuesStr,
    periodNetStr,
  ];

  const handleExportXLSX = () => {
    if (viewMode === 'daily') {
      exportToXLSX({
        filename: `presences_${date}.xlsx`,
        sheetName: `Présences ${date}`,
        headers: exportDailyHeaders,
        rows: exportDailyRows,
        footerRow: exportDailyFooter,
      });
      return;
    }

    const detailHeaders = [
      'Date',
      'Employé',
      'Matricule',
      'Entreprise',
      'Entrée',
      'Sortie',
      'Heures',
      'Retard (min)',
      'Gravité',
      'Statut',
      'Motif',
      'Bonus Férié',
      'Retenue',
      'Détail calcul',
    ];
    const detailRows = [];
    const anomalyRows = [];
    for (const emp of periodFiltered) {
      for (const d of emp.dayDetails || []) {
        const rowArr = [
          d.date,
          emp.employe,
          emp.matricule || '—',
          emp.entreprise,
          d.premiere_entree,
          d.derniere_sortie,
          d.heures_travaillees,
          d.retard_minutes || 0,
          d.gravite_retard ? (GRAVITE_LABELS[d.gravite_retard] || d.gravite_retard) : '—',
          d.statut,
          d.motif_justification || '',
          d.bonusFerie > 0 ? `+${formatCurrency(d.bonusFerie, d.devise)}` : '0',
          d.retenue > 0 ? `−${formatCurrency(d.retenue, d.devise)}` : '0',
          d.detailCalcul || '',
        ];
        detailRows.push(rowArr);
        if (d.sortieManquante || d.statut === 'Absent' || d.retard_minutes > 0) {
          anomalyRows.push(rowArr);
        }
      }
    }

    const sheets = [
      {
        name: 'Synthèse Paie',
        headers: exportPeriodHeaders,
        rows: exportPeriodRows,
        footerRow: exportPeriodFooter,
      },
      {
        name: 'Détail Journalier',
        headers: detailHeaders,
        rows: detailRows,
      },
    ];
    if (anomalyRows.length > 0) {
      sheets.push({
        name: 'Anomalies',
        headers: detailHeaders,
        rows: anomalyRows,
      });
    }

    exportToXLSX({
      filename: `paie_${periodFrom}_${periodTo}.xlsx`,
      sheets,
    });
  };

  const activeRowsCount = viewMode === 'daily' ? dailyFiltered.length : periodFiltered.length;
  const activeFilterChips = viewMode === 'daily' ? DAILY_FILTERS : PERIOD_FILTERS;
  const activeSorts = viewMode === 'daily' ? DAILY_SORTS : PERIOD_SORTS;
  const activeMissingExits = viewMode === 'daily' ? dailyMissingExits : periodMissingExits;

  return (
    <div>
      {/* Export + Recalcul + Règles + Actualiser */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 6, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            disabled={activeRowsCount === 0}
            onClick={handleExportXLSX}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 12px',
              borderRadius: 8,
              border: `1px solid ${colors.border}`,
              backgroundColor: colors.card,
              color: colors.text,
              fontSize: 13,
              fontWeight: 600,
              cursor: activeRowsCount === 0 ? 'not-allowed' : 'pointer',
              opacity: activeRowsCount === 0 ? 0.5 : 1,
            }}
          >
            <Table2 size={16} color={colors.teal} />
            <span>{t('rapports.excel')}</span>
          </button>
          <button
            type="button"
            disabled={activeRowsCount === 0}
            onClick={() =>
              viewMode === 'daily'
                ? exportToCSV(`presences_${date}.csv`, exportDailyHeaders, exportDailyRows)
                : exportToCSV(`paie_${periodFrom}_${periodTo}.csv`, exportPeriodHeaders, exportPeriodRows)
            }
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 12px',
              borderRadius: 8,
              border: `1px solid ${colors.border}`,
              backgroundColor: colors.card,
              color: colors.text,
              fontSize: 13,
              fontWeight: 600,
              cursor: activeRowsCount === 0 ? 'not-allowed' : 'pointer',
              opacity: activeRowsCount === 0 ? 0.5 : 1,
            }}
          >
            <FileSpreadsheet size={16} color={colors.success} />
            <span>{t('rapports.csv')}</span>
          </button>
          <button
            type="button"
            disabled={activeRowsCount === 0}
            onClick={async () => {
              if (viewMode === 'daily') {
                try {
                  await downloadServerPdfEndpoint(
                    '/api/rapports/presences/pdf',
                    {
                      date,
                      entreprise_id: entrepriseId || undefined,
                      site_id: selectedSiteId || undefined,
                      departement_id: selectedDeptId || undefined,
                    },
                    `presences_${date}.pdf`
                  );
                  return;
                } catch {
                  // fallback to unified /api/rapports/pdf
                }
                exportToPDF({
                  title: `Rapport Présences & Retenues — ${date}`,
                  subtitle: `Présents : ${dailyPresents} | Retards : ${dailyRetards} (${dailyRetardMinTotal} min) | Absents : ${dailyAbsents} | Bonus fériés : ${dailyBonusStr} | Retenues : ${dailyRetenuesStr}`,
                  filename: `presences_${date}.pdf`,
                  headers: exportDailyHeaders,
                  rows: exportDailyRows,
                  footerRow: exportDailyFooter,
                });
              } else {
                try {
                  await downloadServerPdfEndpoint(
                    '/api/rapports/paie/pdf',
                    {
                      du: periodFrom,
                      au: periodTo,
                      entreprise_id: entrepriseId || undefined,
                      site_id: selectedSiteId || undefined,
                      departement_id: selectedDeptId || undefined,
                    },
                    `paie_${periodFrom}_${periodTo}.pdf`
                  );
                  return;
                } catch {
                  // fallback to unified /api/rapports/pdf
                }
                exportToPDF({
                  title: `Synthèse Paie & Présences — ${periodFrom} au ${periodTo}`,
                  subtitle: `Employés : ${periodFiltered.length} | Heures : ${periodTotalHours}h (sup. ${periodTotalOvertimeHours}h) | Bonus : ${periodBonusSupStr} | Retenues : ${periodRetenuesStr} | Net estimé : ${periodNetStr}`,
                  filename: `paie_${periodFrom}_${periodTo}.pdf`,
                  headers: exportPeriodHeaders,
                  rows: exportPeriodRows,
                  footerRow: exportPeriodFooter,
                  orientation: 'landscape',
                });
              }
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 12px',
              borderRadius: 8,
              border: `1px solid ${colors.border}`,
              backgroundColor: colors.card,
              color: colors.text,
              fontSize: 13,
              fontWeight: 600,
              cursor: activeRowsCount === 0 ? 'not-allowed' : 'pointer',
              opacity: activeRowsCount === 0 ? 0.5 : 1,
            }}
          >
            <FileText size={16} color={colors.danger} />
            <span>{t('rapports.pdf')}</span>
          </button>
          <button
            type="button"
            disabled={activeRowsCount === 0}
            onClick={() =>
              viewMode === 'daily'
                ? printTableDocument({
                    title: `Rapport Présences & Retenues — ${date}`,
                    subtitle: `Présents : ${dailyPresents} | Retards : ${dailyRetards} (${dailyRetardMinTotal} min) | Absents : ${dailyAbsents} | Bonus fériés : ${dailyBonusStr} | Retenues : ${dailyRetenuesStr}`,
                    headers: exportDailyHeaders,
                    rows: exportDailyRows,
                    footerRow: exportDailyFooter,
                  })
                : printTableDocument({
                    title: `Synthèse Paie & Présences — ${periodFrom} au ${periodTo}`,
                    subtitle: `Employés : ${periodFiltered.length} | Heures : ${periodTotalHours}h (sup. ${periodTotalOvertimeHours}h) | Bonus : ${periodBonusSupStr} | Retenues : ${periodRetenuesStr} | Net estimé : ${periodNetStr}`,
                    headers: exportPeriodHeaders,
                    rows: exportPeriodRows,
                    footerRow: exportPeriodFooter,
                    orientation: 'landscape',
                  })
            }
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 12px',
              borderRadius: 8,
              border: `1px solid ${colors.border}`,
              backgroundColor: colors.card,
              color: colors.text,
              fontSize: 13,
              fontWeight: 600,
              cursor: activeRowsCount === 0 ? 'not-allowed' : 'pointer',
              opacity: activeRowsCount === 0 ? 0.5 : 1,
            }}
          >
            <Printer size={16} color={colors.primary} />
            <span>{t('rapports.print')}</span>
          </button>
          {viewMode === 'daily' && canManagePresences && (
            <button
              type="button"
              disabled={recalcMutation.isPending}
              onClick={() => recalcMutation.mutate()}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 12px',
                borderRadius: 8,
                border: `1px solid ${colors.border}`,
                backgroundColor: colors.card,
                color: colors.text,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <Calculator size={15} color={colors.primary} />
              <span>{recalcMutation.isPending ? t('rapports.calculating') : t('rapports.recalculate')}</span>
            </button>
          )}
          {canManagePresences && (
            <button
              type="button"
              onClick={() => setShowRules((v) => !v)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 12px',
                borderRadius: 8,
                border: `1px solid ${showRules ? colors.primary : colors.border}`,
                backgroundColor: showRules ? colors.accentSurface : colors.card,
                color: showRules ? colors.primary : colors.text,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <SlidersHorizontal size={15} />
              <span>{t('rapports.rules')}</span>
            </button>
          )}
        </div>

        <button
          type="button"
          className="icon-btn"
          onClick={refreshAll}
          title={t('common.refresh')}
        >
          <RefreshCw
            size={18}
            style={isRefetchingActive ? { animation: 'spin 0.8s linear infinite' } : undefined}
          />
        </button>
      </div>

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

      {/* Mode Switch: Journalier vs Synthèse Paie */}
      {!employeeSelf && (
        <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
          {[
            ['daily', t('rapports.daily')],
            ['period', t('rapports.period')],
          ].map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                setViewMode(k);
                setStatusFilter('all');
                setSortBy('name');
              }}
              style={{
                flex: 1,
                padding: '8px 10px',
                borderRadius: 8,
                border: `1px solid ${viewMode === k ? colors.primary : colors.border}`,
                backgroundColor: viewMode === k ? colors.primary : colors.card,
                color: viewMode === k ? '#fff' : colors.text,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {lbl}
            </button>
          ))}
        </div>
      )}

      {/* Panneau Règles de calcul paie & jours fériés */}
      {canManagePresences && showRules && (
        <Card style={{ marginBottom: 10, backgroundColor: colors.surfaceMuted }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: colors.text, marginBottom: 6 }}>
            Règle de déduction des retards (après tolérance de l&apos;horaire)
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
            {TOLERANCE_RULES.map((rule) => {
              const active = payrollSettings.toleranceRule === rule.key;
              return (
                <button
                  key={rule.key}
                  type="button"
                  onClick={() => updateSettings({ toleranceRule: rule.key })}
                  style={{
                    padding: '6px 10px',
                    borderRadius: 8,
                    border: `1px solid ${active ? colors.primary : colors.border}`,
                    backgroundColor: active ? colors.accentSurface : colors.card,
                    color: active ? colors.primary : colors.text,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {rule.label}
                </button>
              );
            })}
          </div>
          <div style={{ fontSize: 12, fontWeight: 700, color: colors.text, marginBottom: 6 }}>
            Majoration des jours fériés travaillés
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
            {HOLIDAY_MULTIPLIERS.map((hm) => {
              const active = Number(payrollSettings.holidayMultiplier) === hm.value;
              return (
                <button
                  key={hm.value}
                  type="button"
                  onClick={() => updateSettings({ holidayMultiplier: hm.value })}
                  style={{
                    padding: '6px 10px',
                    borderRadius: 8,
                    border: `1px solid ${active ? colors.primary : colors.border}`,
                    backgroundColor: active ? colors.accentSurface : colors.card,
                    color: active ? colors.primary : colors.text,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {hm.label}
                </button>
              );
            })}
          </div>
          <div style={{ fontSize: 11, color: colors.textMuted }}>
            Paramètres RH actifs : cycle paie le <strong>{activeRhSettings.jour_debut_paie}</strong> du mois · heures sup. au-delà de{' '}
            <strong>{activeRhSettings.seuil_heures_sup}h/sem.</strong> (×{activeRhSettings.taux_heures_sup}) · devise par défaut{' '}
            <strong>{activeRhSettings.devise}</strong>.
          </div>
        </Card>
      )}

      {entList.length > 0 && (
        <ModuleScopeBar
          entreprises={entList}
          allowAllEnts
          showSite
          showDept
          style={{ marginBottom: 8 }}
        />
      )}

      {/* Dates + Recherche + Tri */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
        {viewMode === 'daily' ? (
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <button
              type="button"
              onClick={() => setDate((d) => shiftIsoDate(d, -1))}
              title="Jour précédent"
              style={{
                padding: '8px',
                borderRadius: 8,
                border: `1px solid ${colors.border}`,
                backgroundColor: colors.card,
                color: colors.text,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
              }}
            >
              <ChevronLeft size={16} />
            </button>
            <input
              type="date"
              className="input"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              style={{ marginBottom: 0, width: 150 }}
            />
            <button
              type="button"
              onClick={() => setDate((d) => shiftIsoDate(d, 1))}
              title="Jour suivant"
              style={{
                padding: '8px',
                borderRadius: 8,
                border: `1px solid ${colors.border}`,
                backgroundColor: colors.card,
                color: colors.text,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
              }}
            >
              <ChevronRight size={16} />
            </button>
            {date !== todayLocal && (
              <button
                type="button"
                onClick={() => setDate(todayLocal)}
                style={{
                  padding: '8px 10px',
                  borderRadius: 8,
                  border: `1px solid ${colors.primary}`,
                  backgroundColor: colors.accentSurface,
                  color: colors.primary,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {t('rapports.today')}
              </button>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              type="date"
              className="input"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              style={{ marginBottom: 0, width: 140 }}
            />
            <input
              type="date"
              className="input"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              style={{ marginBottom: 0, width: 140 }}
            />
            <button
              type="button"
              onClick={() => {
                const w = getWeekRange();
                setStartDate(w.start);
                setEndDate(w.end);
              }}
              style={{
                padding: '8px 10px',
                borderRadius: 8,
                border: `1px solid ${colors.border}`,
                backgroundColor: colors.card,
                color: colors.text,
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {t('rapports.thisWeek')}
            </button>
            <button
              type="button"
              onClick={() => {
                const m = getMonthRange();
                setStartDate(m.start);
                setEndDate(m.end);
              }}
              style={{
                padding: '8px 10px',
                borderRadius: 8,
                border: `1px solid ${colors.border}`,
                backgroundColor: colors.card,
                color: colors.text,
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {t('rapports.thisMonth')}
            </button>
            <button
              type="button"
              onClick={() => {
                const pm = getPrevMonthRange();
                setStartDate(pm.start);
                setEndDate(pm.end);
              }}
              style={{
                padding: '8px 10px',
                borderRadius: 8,
                border: `1px solid ${colors.border}`,
                backgroundColor: colors.card,
                color: colors.text,
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {t('rapports.prevMonth')}
            </button>
            <button
              type="button"
              onClick={() => {
                const cy = getPayCycleRange(activeRhSettings.jour_debut_paie);
                setStartDate(cy.start);
                setEndDate(cy.end);
              }}
              style={{
                padding: '8px 10px',
                borderRadius: 8,
                border: `1px solid ${colors.border}`,
                backgroundColor: colors.card,
                color: colors.text,
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {t('rapports.payCycle')} (J{activeRhSettings.jour_debut_paie})
            </button>
          </div>
        )}

        <div style={{ position: 'relative', flex: 1, minWidth: 180 }}>
          <Search
            size={14}
            color={colors.textMuted}
            style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }}
          />
          <input
            className="input"
            placeholder={t('rapports.searchEmployee')}
            value={empSearch}
            onChange={(e) => setEmpSearch(e.target.value)}
            style={{ marginBottom: 0, paddingLeft: 30 }}
          />
        </div>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <ArrowUpDown size={14} color={colors.textMuted} />
          <select
            className="input"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            style={{ marginBottom: 0, width: 'auto', minWidth: 145, paddingRight: 24 }}
          >
            {activeSorts.map((opt) => (
              <option key={opt.key} value={opt.key}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Filtres rapides */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
        {activeFilterChips.map((f) => {
          const active = statusFilter === f.key;
          return (
            <button
              key={f.key}
              type="button"
              onClick={() => setStatusFilter(f.key)}
              style={{
                padding: '5px 10px',
                borderRadius: 8,
                border: `1px solid ${active ? colors.primary : colors.border}`,
                backgroundColor: active ? colors.primary : colors.card,
                color: active ? '#fff' : colors.text,
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {f.label}
            </button>
          );
        })}
      </div>

      {/* Avertissements de données partielles ou plage > 31/62 jours */}
      {!employeeSelf && (horairesQuery.isError || feriesQuery.isError || (viewMode === 'period' && periodCalendarDays > 31)) && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '9px 12px',
            borderRadius: 8,
            border: `1px solid ${colors.warningBorder}`,
            backgroundColor: colors.warningSoft,
            color: colors.warningText,
            fontSize: 12.5,
            fontWeight: 600,
            marginBottom: 10,
          }}
        >
          <AlertTriangle size={16} color={colors.warning} style={{ flexShrink: 0 }} />
          <div>
            {(horairesQuery.isError || feriesQuery.isError) && (
              <div>
                Impossible de charger {[horairesQuery.isError && 'les horaires', feriesQuery.isError && 'les jours fériés'].filter(Boolean).join(' et ')} : les calculs de retards/fériés peuvent être incomplets.
              </div>
            )}
            {viewMode === 'period' && periodCalendarDays > 62 && (
              <div>
                Plage de {periodCalendarDays} jours sélectionnée : la synthèse est limitée à 62 jours maximum (du {periodFrom} au {periodTo}).
              </div>
            )}
            {viewMode === 'period' && periodCalendarDays > 31 && periodCalendarDays <= 62 && (
              <div>
                Plage de {periodCalendarDays} jours : les fiches de présence serveur étant limitées à 31 jours par requête, une partie de la synthèse repose sur les pointages bruts.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bandeau Anomalies sorties manquantes */}
      {activeMissingExits > 0 && statusFilter !== 'sortie_manquante' && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            padding: '9px 12px',
            borderRadius: 8,
            border: `1px solid ${colors.warningBorder}`,
            backgroundColor: colors.warningSoft,
            marginBottom: 12,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: colors.warningText, fontSize: 13, fontWeight: 600 }}>
            <AlertTriangle size={16} color={colors.warning} />
            <span>
              {activeMissingExits} sortie{activeMissingExits > 1 ? 's' : ''} manquante
              {activeMissingExits > 1 ? 's' : ''} détectée{activeMissingExits > 1 ? 's' : ''} (heures et primes incomplètes)
            </span>
          </div>
          <button
            type="button"
            onClick={() => setStatusFilter('sortie_manquante')}
            style={{
              padding: '5px 10px',
              borderRadius: 6,
              border: `1px solid ${colors.warningBorder}`,
              backgroundColor: colors.card,
              color: colors.warningText,
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Filtrer anomalies
          </button>
        </div>
      )}

      {/* KPI Strip */}
      {viewMode === 'daily' ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(115px, 1fr))', gap: 8, marginBottom: 14 }}>
          <Card style={{ marginBottom: 0, textAlign: 'center', padding: 10 }}>
            <div style={{ fontSize: 20, fontWeight: 700, color: colors.success, fontVariantNumeric: 'tabular-nums' }}>
              {dailyPresents}
            </div>
            <div style={{ fontSize: 11, color: colors.textMuted }}>{t('rapports.presents')}</div>
          </Card>
          <Card style={{ marginBottom: 0, textAlign: 'center', padding: 10 }}>
            <div style={{ fontSize: 20, fontWeight: 700, color: colors.warning, fontVariantNumeric: 'tabular-nums' }}>
              {dailyRetards}
            </div>
            <div style={{ fontSize: 11, color: colors.textMuted }}>{t('rapports.retards')} ({dailyRetardMinTotal} min)</div>
          </Card>
          <Card style={{ marginBottom: 0, textAlign: 'center', padding: 10 }}>
            <div style={{ fontSize: 20, fontWeight: 700, color: colors.danger, fontVariantNumeric: 'tabular-nums' }}>
              {dailyAbsents}
            </div>
            <div style={{ fontSize: 11, color: colors.textMuted }}>{t('rapports.absents')}</div>
          </Card>
          <Card style={{ marginBottom: 0, textAlign: 'center', padding: 10 }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: colors.successText, fontVariantNumeric: 'tabular-nums' }}>
              {dailyBonusStr}
            </div>
            <div style={{ fontSize: 11, color: colors.textMuted }}>{t('rapports.bonusFeries')}</div>
          </Card>
          <Card style={{ marginBottom: 0, textAlign: 'center', padding: 10 }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: colors.danger, fontVariantNumeric: 'tabular-nums' }}>
              {dailyRetenuesStr}
            </div>
            <div style={{ fontSize: 11, color: colors.textMuted }}>{t('rapports.retenues')}</div>
          </Card>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8, marginBottom: 14 }}>
          <Card style={{ marginBottom: 0, textAlign: 'center', padding: 10 }}>
            <div style={{ fontSize: 20, fontWeight: 700, color: colors.primary, fontVariantNumeric: 'tabular-nums' }}>
              {periodFiltered.length}
            </div>
            <div style={{ fontSize: 11, color: colors.textMuted }}>{t('rapports.employees')}</div>
          </Card>
          <Card style={{ marginBottom: 0, textAlign: 'center', padding: 10 }}>
            <div style={{ fontSize: 20, fontWeight: 700, color: colors.text, fontVariantNumeric: 'tabular-nums' }}>
              {periodTotalHours}h
            </div>
            <div style={{ fontSize: 11, color: colors.textMuted }}>
              {t('rapports.hoursWorked')}{periodTotalOvertimeHours > 0 ? ` (+${periodTotalOvertimeHours}h)` : ''}
            </div>
          </Card>
          <Card style={{ marginBottom: 0, textAlign: 'center', padding: 10 }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: colors.successText, fontVariantNumeric: 'tabular-nums' }}>
              {periodBonusSupStr}
            </div>
            <div style={{ fontSize: 11, color: colors.textMuted }}>{t('rapports.bonusPlusOt')}</div>
          </Card>
          <Card style={{ marginBottom: 0, textAlign: 'center', padding: 10 }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: colors.danger, fontVariantNumeric: 'tabular-nums' }}>
              {periodRetenuesStr}
            </div>
            <div style={{ fontSize: 11, color: colors.textMuted }}>{t('rapports.retenues')}</div>
          </Card>
          <Card style={{ marginBottom: 0, textAlign: 'center', padding: 10 }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: colors.success, fontVariantNumeric: 'tabular-nums' }}>
              {periodNetStr}
            </div>
            <div style={{ fontSize: 11, color: colors.textMuted }}>{t('rapports.netEstime')}</div>
          </Card>
        </div>
      )}

      {/* Liste des résultats */}
      {viewMode === 'daily' ? (
        dailyFiltered.length === 0 ? (
          <EmptyState message={t('rapports.noData')} />
        ) : (
          dailyFiltered.map((r) => {
            const tone = getToneForStatut(r.statut);
            const fin = r.fin || {};
            return (
              <Card key={r.id} style={{ marginBottom: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: 15, color: colors.text }}>
                      {r.employe}
                      {r.matricule ? (
                        <span style={{ fontWeight: 500, fontSize: 12, color: colors.textMuted, marginLeft: 8 }}>
                          {r.matricule}
                        </span>
                      ) : null}
                    </div>
                    <div style={{ fontSize: 12, color: colors.textMuted, marginTop: 3, fontVariantNumeric: 'tabular-nums' }}>
                      Entrée : {r.premiere_entree} • Sortie : {r.derniere_sortie} • Heures : {r.heures_travaillees}
                      {r.retard_minutes > 0
                        ? ` • Retard : ${r.retard_minutes} min${r.gravite_retard ? ` (${GRAVITE_LABELS[r.gravite_retard] || r.gravite_retard})` : ''}`
                        : ''}
                    </div>
                    {fin.sortieManquante && (
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, color: colors.warningText, fontWeight: 600, marginTop: 4 }}>
                        <AlertTriangle size={12} />
                        <span>Sortie manquante</span>
                      </div>
                    )}
                    {fin.detailCalcul && (
                      <div style={{ fontSize: 11, color: fin.retenue > 0 ? colors.danger : fin.bonusFerie > 0 ? colors.successText : colors.textMuted, marginTop: 3 }}>
                        {fin.detailCalcul}
                      </div>
                    )}
                    {r.motif_justification && (
                      <div style={{ fontSize: 12, color: colors.primary, marginTop: 4 }}>
                        Motif : {r.motif_justification}
                      </div>
                    )}
                    {r.demande_justification && (
                      <div style={{ fontSize: 12, color: colors.primary, marginTop: 4 }}>
                        Demande : {r.demande_justification}
                      </div>
                    )}
                    {r.heures_manquees_min > 0 && (
                      <div style={{ fontSize: 11, color: colors.danger, marginTop: 3 }}>
                        Heures manquantes : {formatMinutes(r.heures_manquees_min)}
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 5 }}>
                    <Badge label={r.statut} tone={tone} />
                    {employeeSelf && r.justification_statut === 'refusee' && (
                      <Badge label="Justification refusée" tone="danger" />
                    )}
                    {employeeSelf && r.justification_statut === 'acceptee' && (
                      <Badge label="Justification attestée" tone="success" />
                    )}
                    {employeeSelf &&
                      r.employe_id &&
                      ['Absent', 'Retard'].includes(r.statut) &&
                      (r.justification_statut === 'en_attente' ? (
                        <Badge label="Demande en attente" tone="warning" />
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setModalError('');
                            setRequestMotif('');
                            setRequestJustifRow(r);
                          }}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            padding: '4px 8px',
                            borderRadius: 6,
                            border: `1px solid ${colors.border}`,
                            backgroundColor: colors.card,
                            fontSize: 11,
                            fontWeight: 600,
                            color: colors.primary,
                            cursor: 'pointer',
                          }}
                        >
                          <CheckCircle2 size={12} />
                          <span>Justifier mon absence</span>
                        </button>
                      ))}
                    {fin.retenue > 0 && (
                      <Badge label={`−${formatCurrency(fin.retenue, fin.devise)}`} tone="danger" />
                    )}
                    {fin.bonusFerie > 0 && (
                      <Badge label={`+${formatCurrency(fin.bonusFerie, fin.devise)}`} tone="success" />
                    )}
                    {canManagePresences &&
                      r.employe_id &&
                      ['Absent', 'Retard', 'Justifié'].includes(r.statut) && (
                        <button
                          type="button"
                          onClick={() => {
                            setModalError('');
                            setMotif(r.demande_justification || r.motif_justification || '');
                            setJustifRow(r);
                          }}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            padding: '4px 8px',
                            borderRadius: 6,
                            border: `1px solid ${colors.border}`,
                            backgroundColor: colors.card,
                            fontSize: 11,
                            fontWeight: 600,
                            color: colors.primary,
                            cursor: 'pointer',
                          }}
                        >
                          <CheckCircle2 size={12} />
                          <span>
                            {r.justification_statut === 'en_attente'
                              ? 'Traiter la demande'
                              : r.est_justifie
                                ? 'Modifier motif'
                                : 'Justifier'}
                          </span>
                        </button>
                      )}
                  </div>
                </div>
              </Card>
            );
          })
        )
      ) : periodFiltered.length === 0 ? (
        <EmptyState message="Aucun employé trouvé sur cette période" />
      ) : (
        periodFiltered.map((row) => (
          <Card
            key={row.employe_id}
            style={{ marginBottom: 10, cursor: 'pointer' }}
            onClick={() => setDetailEmpId(row.employe_id)}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 700, fontSize: 15, color: colors.text }}>{row.employe}</span>
                  {row.matricule ? (
                    <span style={{ fontSize: 12, color: colors.textMuted }}>{row.matricule}</span>
                  ) : null}
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 11, color: colors.primary, fontWeight: 600 }}>
                    <Eye size={12} /> Détail jours
                  </span>
                </div>
                <div style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>
                  {row.entreprise} • {row.modeLabel}
                  {row.salaireBase > 0 ? ` (${formatCurrency(row.salaireBase, row.devise)})` : ' (salaire non défini)'}
                </div>
                <div style={{ fontSize: 12, color: colors.text, marginTop: 5, fontVariantNumeric: 'tabular-nums' }}>
                  Présents : <strong>{row.joursPresents}j</strong> • Heures : <strong>{row.totalHeuresTravaillees}h</strong> •{' '}
                  Retards : <strong>{row.joursRetard}j ({row.totalRetardMin} min)</strong> • Absences : <strong>{row.joursAbsents}j</strong>
                  {row.joursJustifies > 0 ? ` • Justifiés : ${row.joursJustifies}j` : ''}
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                  {row.overtimeHours > 0 && (
                    <Badge
                      label={`H. sup. : ${row.overtimeHours}h (+${formatCurrency(row.overtimeBonus, row.devise)})`}
                      tone="success"
                    />
                  )}
                  {row.joursFeriesTravailles > 0 && (
                    <Badge
                      label={`Fériés trav. : ${row.joursFeriesTravailles}j (${row.totalHeuresFeries}h)`}
                      tone="success"
                    />
                  )}
                  {row.mode === 'tache' && (
                    <Badge label={`Tâches : ${row.totalTaches}`} tone="neutral" />
                  )}
                  {row.sortiesManquantes > 0 && (
                    <Badge label={`Sorties manquantes : ${row.sortiesManquantes}`} tone="warning" />
                  )}
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4, fontVariantNumeric: 'tabular-nums' }}>
                {row.salaireBase > 0 || row.netEstime > 0 ? (
                  <>
                    <Badge label={`Net : ${formatCurrency(row.netEstime, row.devise)}`} tone="success" />
                    <span style={{ fontSize: 11, color: colors.textMuted }}>
                      Base : {formatCurrency(row.salairePeriode, row.devise)}
                    </span>
                  </>
                ) : (
                  <Badge label="Salaire non défini" tone="neutral" />
                )}
                {row.totalBonusFerie > 0 && (
                  <span style={{ fontSize: 11, fontWeight: 700, color: colors.successText }}>
                    Bonus férié : +{formatCurrency(row.totalBonusFerie, row.devise)}
                  </span>
                )}
                {row.totalRetenues > 0 && (
                  <span style={{ fontSize: 11, fontWeight: 700, color: colors.danger }}>
                    Retenues : −{formatCurrency(row.totalRetenues, row.devise)}
                  </span>
                )}
              </div>
            </div>
          </Card>
        ))
      )}

      {/* Modal Fiche détaillée employé (jour par jour sur la période) */}
      {activeDetailEmp && (
        <div className="modal-backdrop">
          <div className="modal-sheet" style={{ maxWidth: 680, maxHeight: '88vh', display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 10 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 18, color: colors.text }}>
                  {activeDetailEmp.employe}
                  {activeDetailEmp.matricule ? ` (${activeDetailEmp.matricule})` : ''}
                </h3>
                <div style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>
                  {activeDetailEmp.entreprise} • {activeDetailEmp.modeLabel} • Période du {periodFrom} au {periodTo}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailEmpId(null)}
                style={{
                  background: 'none',
                  border: `1px solid ${colors.border}`,
                  color: colors.text,
                  borderRadius: 8,
                  padding: 6,
                  cursor: 'pointer',
                  display: 'inline-flex',
                }}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 12, padding: '8px 10px', borderRadius: 8, backgroundColor: colors.surfaceMuted, color: colors.text, border: `1px solid ${colors.border}`, marginBottom: 12, fontVariantNumeric: 'tabular-nums' }}>
              <span>Présents : <strong>{activeDetailEmp.joursPresents}j</strong></span>
              <span>Heures : <strong>{activeDetailEmp.totalHeuresTravaillees}h</strong></span>
              {activeDetailEmp.overtimeHours > 0 && (
                <span style={{ color: colors.successText }}>H. sup. : <strong>{activeDetailEmp.overtimeHours}h</strong></span>
              )}
              <span>Retards : <strong>{activeDetailEmp.totalRetardMin} min</strong></span>
              <span>Absences : <strong>{activeDetailEmp.joursAbsents}j</strong></span>
              <span>Justifiés : <strong>{activeDetailEmp.joursJustifies}j</strong></span>
              <span style={{ color: colors.success }}>Net : <strong>{formatCurrency(activeDetailEmp.netEstime, activeDetailEmp.devise)}</strong></span>
            </div>

            <div style={{ overflowY: 'auto', flex: 1, paddingRight: 4 }}>
              {(activeDetailEmp.dayDetails || []).length === 0 ? (
                <EmptyState message="Aucun jour échu dans cette plage" />
              ) : (
                (activeDetailEmp.dayDetails || []).map((d) => {
                  const tone = getToneForStatut(d.statut);
                  return (
                    <div
                      key={d.date}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: 8,
                        padding: '10px 0',
                        borderBottom: `1px solid ${colors.border}`,
                      }}
                    >
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: colors.text, fontVariantNumeric: 'tabular-nums' }}>
                          {d.date}
                        </div>
                        <div style={{ fontSize: 12, color: colors.textMuted, marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
                          Entrée : {d.premiere_entree} • Sortie : {d.derniere_sortie} • Heures : {d.heures_travaillees}
                          {d.retard_minutes > 0
                            ? ` • Retard : ${d.retard_minutes} min${d.gravite_retard ? ` (${GRAVITE_LABELS[d.gravite_retard] || d.gravite_retard})` : ''}`
                            : ''}
                        </div>
                        {d.sortieManquante && (
                          <div style={{ fontSize: 11, color: colors.warningText, fontWeight: 600, marginTop: 2 }}>
                            Sortie manquante
                          </div>
                        )}
                        {d.detailCalcul && (
                          <div style={{ fontSize: 11, color: d.retenue > 0 ? colors.danger : d.bonusFerie > 0 ? colors.successText : colors.textMuted, marginTop: 2 }}>
                            {d.detailCalcul}
                          </div>
                        )}
                        {d.motif_justification && (
                          <div style={{ fontSize: 11, color: colors.primary, marginTop: 2 }}>
                            Motif : {d.motif_justification}
                          </div>
                        )}
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                        <Badge label={d.statut} tone={tone} />
                        {d.retenue > 0 && (
                          <Badge label={`−${formatCurrency(d.retenue, d.devise)}`} tone="danger" />
                        )}
                        {d.bonusFerie > 0 && (
                          <Badge label={`+${formatCurrency(d.bonusFerie, d.devise)}`} tone="success" />
                        )}
                        {canManagePresences && ['Absent', 'Retard', 'Justifié'].includes(d.statut) && (
                          <button
                            type="button"
                            onClick={() => {
                              setModalError('');
                              setMotif(d.motif_justification || '');
                              setJustifRow({
                                employe_id: activeDetailEmp.employe_id,
                                employe: activeDetailEmp.employe,
                                date: d.date,
                                est_justifie: d.est_justifie,
                                motif_justification: d.motif_justification,
                              });
                            }}
                            style={{
                              padding: '3px 8px',
                              borderRadius: 6,
                              border: `1px solid ${colors.border}`,
                              backgroundColor: colors.card,
                              fontSize: 11,
                              fontWeight: 600,
                              color: colors.primary,
                              cursor: 'pointer',
                            }}
                          >
                            {d.est_justifie ? 'Modifier motif' : 'Justifier'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Justification */}
      {justifRow && (
        <div className="modal-backdrop">
          <div className="modal-sheet">
            <h3 style={{ margin: '0 0 6px', fontSize: 19, color: colors.text }}>
              Justification d&apos;absence / retard
            </h3>
            <div style={{ fontSize: 13, color: colors.textMuted, marginBottom: 14 }}>
              {justifRow.employe} — {justifRow.date || date}
            </div>
            {justifRow.justification_statut === 'en_attente' && (
              <div style={{ fontSize: 13, color: colors.primary, marginBottom: 12, padding: '8px 10px', borderRadius: 8, backgroundColor: colors.accentSurface }}>
                Demande de l&apos;employé : <strong>{justifRow.demande_justification}</strong>
              </div>
            )}
            {!!modalError && (
              <div className="toast-banner toast-error">
                <span>{modalError}</span>
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setModalError('');
                if (!motif.trim()) {
                  setModalError('Veuillez saisir un motif de justification');
                  return;
                }
                justifMutation.mutate({
                  employeId: justifRow.employe_id,
                  targetDate: justifRow.date || date,
                  textMotif: motif.trim(),
                  estJustifie: true,
                  ...(justifRow.justification_statut === 'en_attente' ? { decision: 'attester' } : {}),
                });
              }}
            >
              <input
                className="input"
                placeholder="Motif (ex. Permission, Maladie, Mission) *"
                required
                value={motif}
                onChange={(e) => setMotif(e.target.value)}
              />
              <button
                type="submit"
                className="btn"
                style={{ backgroundColor: colors.primary }}
                disabled={justifMutation.isPending}
              >
                {justifMutation.isPending ? (
                  <span className="spinner-sm" />
                ) : justifRow.justification_statut === 'en_attente' ? (
                  'Attester la demande'
                ) : (
                  'Enregistrer la justification'
                )}
              </button>
              {justifRow.justification_statut === 'en_attente' && (
                <button
                  type="button"
                  disabled={justifMutation.isPending}
                  onClick={() =>
                    justifMutation.mutate({
                      employeId: justifRow.employe_id,
                      targetDate: justifRow.date || date,
                      textMotif: null,
                      estJustifie: false,
                      decision: 'refuser',
                    })
                  }
                  style={{
                    width: '100%',
                    padding: 10,
                    marginTop: 8,
                    borderRadius: 8,
                    border: `1px solid ${colors.danger}`,
                    backgroundColor: colors.card,
                    color: colors.danger,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Refuser la demande
                </button>
              )}
              {justifRow.est_justifie && justifRow.justification_statut !== 'en_attente' && (
                <button
                  type="button"
                  disabled={justifMutation.isPending}
                  onClick={() =>
                    justifMutation.mutate({
                      employeId: justifRow.employe_id,
                      targetDate: justifRow.date || date,
                      textMotif: null,
                      estJustifie: false,
                    })
                  }
                  style={{
                    width: '100%',
                    padding: 10,
                    marginTop: 8,
                    borderRadius: 8,
                    border: `1px solid ${colors.warning}`,
                    backgroundColor: colors.card,
                    color: colors.warning,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Annuler la justification
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setJustifRow(null);
                  setModalError('');
                }}
                style={{
                  width: '100%',
                  padding: 12,
                  background: 'none',
                  border: 'none',
                  color: colors.danger,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Fermer
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal Demande justification employé */}
      {requestJustifRow && (
        <div className="modal-backdrop">
          <div className="modal-sheet">
            <h3 style={{ margin: '0 0 6px', fontSize: 19, color: colors.text }}>
              Justifier mon absence
            </h3>
            <div style={{ fontSize: 13, color: colors.textMuted, marginBottom: 14 }}>
              {requestJustifRow.date || date}
            </div>
            {!!modalError && (
              <div className="toast-banner toast-error">
                <span>{modalError}</span>
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setModalError('');
                if (!requestMotif.trim()) {
                  setModalError('Expliquez la raison de votre absence.');
                  return;
                }
                requestJustifMutation.mutate({
                  employeId: requestJustifRow.employe_id,
                  targetDate: requestJustifRow.date || date,
                  textMotif: requestMotif.trim(),
                });
              }}
            >
              <textarea
                className="input"
                rows={3}
                placeholder="Expliquez le motif de votre absence *"
                required
                value={requestMotif}
                onChange={(e) => setRequestMotif(e.target.value)}
              />
              <button
                type="submit"
                className="btn"
                style={{ backgroundColor: colors.primary }}
                disabled={requestJustifMutation.isPending}
              >
                {requestJustifMutation.isPending ? <span className="spinner-sm" /> : 'Envoyer au gestionnaire'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setRequestJustifRow(null);
                  setModalError('');
                }}
                style={{
                  width: '100%',
                  padding: 12,
                  background: 'none',
                  border: 'none',
                  color: colors.danger,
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
