import React, { useState, useEffect, useMemo, useCallback } from 'react';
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
import { Ionicons } from '@expo/vector-icons';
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
import Button from '../../../components/ui/Button';
import { Loading, EmptyState, ErrorState } from '../../../components/feedback/States';
import { notify } from '../../../utils/notifyBus';
import { colors } from '../../../theme/colors';
import { spacing, radius } from '../../../theme/spacing';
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
import { useThemeStyles } from '../../../theme/useThemeStyles';

const STATUT_LABELS = {
  present: 'Présent',
  retard: 'Retard',
  absent: 'Absent',
  ferie: 'Férié',
  ferie_travaille: 'Férié travaillé',
  repos: 'Repos',
  justifie: 'Justifié',
};

const DAILY_FILTERS = [
  { key: 'all', label: 'Tous' },
  { key: 'present', label: 'Présents' },
  { key: 'retard', label: 'Retards' },
  { key: 'absent', label: 'Absents' },
  { key: 'justifie', label: 'Justifiés' },
  { key: 'ferie_travaille', label: 'Fériés trav.' },
  { key: 'sortie_manquante', label: 'Sortie manq.' },
];

const PERIOD_FILTERS = [
  { key: 'all', label: 'Tous' },
  { key: 'retenues', label: 'Avec retenues' },
  { key: 'overtime', label: 'Heures sup.' },
  { key: 'ferie_travaille', label: 'Fériés trav.' },
  { key: 'sortie_manquante', label: 'Sortie manq.' },
];

const DAILY_SORTS = [
  { key: 'name', label: 'Tri: Nom' },
  { key: 'late', label: 'Retards ↓' },
  { key: 'retenue', label: 'Retenues ↓' },
  { key: 'hours', label: 'Heures ↓' },
];

const PERIOD_SORTS = [
  { key: 'name', label: 'Tri: Nom' },
  { key: 'net', label: 'Net ↓' },
  { key: 'late', label: 'Retards ↓' },
  { key: 'retenue', label: 'Retenues ↓' },
  { key: 'overtime', label: 'H. sup ↓' },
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
  const s = useThemeStyles(makeSForTheme);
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

  const isValidIsoDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '').trim());
  const dailyDateValid = isValidIsoDate(date);
  const periodDatesValid = isValidIsoDate(startDate) && isValidIsoDate(endDate) && startDate <= endDate;

  const [empSearch, setEmpSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('name');
  const [showRules, setShowRules] = useState(false);

  const [payrollSettings, setPayrollSettings] = useState({ toleranceRule: 'full', holidayMultiplier: 2 });
  const [localPayrollMap, setLocalPayrollMap] = useState({});
  const [justificationsMap, setJustificationsMap] = useState({});
  const [rhSettingsByEnt, setRhSettingsByEnt] = useState({});

  const [detailEmpId, setDetailEmpId] = useState(null);
  const [justifRow, setJustifRow] = useState(null);
  const [motif, setMotif] = useState('');
  const [requestJustifRow, setRequestJustifRow] = useState(null);
  const [requestMotif, setRequestMotif] = useState('');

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
<<<<<<< HEAD
    const raw = paieSettingsQuery.data;
    const d = { ...raw, ...(raw.settings_json || {}) };
=======
    const d = paieSettingsQuery.data;
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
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

  const loadLocalStores = useCallback(async () => {
    if (employeeSelf) {
      setPayrollSettings({ toleranceRule: 'full', holidayMultiplier: 2 });
      setLocalPayrollMap({});
      setJustificationsMap({});
      return;
    }
    const [settings, map, justMap] = await Promise.all([
      getPayrollSettings(),
      getLocalPayrollMap(),
      getLocalJustificationsMap(),
    ]);
    setPayrollSettings(settings || { toleranceRule: 'full', holidayMultiplier: 2 });
    setLocalPayrollMap(map || {});
    setJustificationsMap(justMap || {});
  }, [employeeSelf]);

  useEffect(() => {
    loadLocalStores();
  }, [loadLocalStores, viewMode, date, startDate, endDate, entrepriseId]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!entList.length) {
        if (active) setRhSettingsByEnt({});
        return;
      }
      const entries = await Promise.all(
        entList.map(async (ent) => {
          const base = await getEnterpriseRhSettings(ent.id, ent);
          if (entrepriseId && String(ent.id) === String(entrepriseId) && paieSettingsQuery.data) {
<<<<<<< HEAD
            const rawSrv = paieSettingsQuery.data;
            const srv = { ...rawSrv, ...(rawSrv.settings_json || {}) };
=======
            const srv = paieSettingsQuery.data;
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
            return [
              String(ent.id),
              {
                ...base,
                ...(srv.devise ? { devise: srv.devise } : {}),
                ...(srv.jour_debut_paie != null ? { jour_debut_paie: Number(srv.jour_debut_paie) } : {}),
                ...(srv.seuil_heures_sup != null ? { seuil_heures_sup: Number(srv.seuil_heures_sup) } : {}),
                ...(srv.taux_heures_sup != null ? { taux_heures_sup: Number(srv.taux_heures_sup) } : {}),
              },
            ];
          }
          return [String(ent.id), base];
        })
      );
      if (active) setRhSettingsByEnt(Object.fromEntries(entries));
    })();
    return () => {
      active = false;
    };
  }, [entList, entrepriseId, paieSettingsQuery.data]);

  const activeRhSettings = useMemo(() => {
    if (entrepriseId && rhSettingsByEnt[String(entrepriseId)]) {
      return rhSettingsByEnt[String(entrepriseId)];
    }
    if (entList[0] && rhSettingsByEnt[String(entList[0].id)]) {
      return rhSettingsByEnt[String(entList[0].id)];
    }
    return { devise: 'FCFA', jour_debut_paie: 1, seuil_heures_sup: 40, taux_heures_sup: 1.25 };
  }, [entrepriseId, rhSettingsByEnt, entList]);

  const updateSettings = async (patch) => {
    const next = { ...payrollSettings, ...patch };
    setPayrollSettings(next);
    await savePayrollSettings(next);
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
    enabled: viewMode === 'daily' && dailyDateValid,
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
      const [logsRes, empsRes, justMap] = await Promise.all([
        pointagesApi
          .listAll({
            du: `${shiftIsoDate(date, -1)}T00:00:00.000Z`,
            au: `${shiftIsoDate(date, 1)}T23:59:59.999Z`,
            entreprise_id: entrepriseId || undefined,
            ...(employeeSelf ? { employe_id: employeeSelfId || '__none__' } : {}),
            limit: 500,
          })
          .then((items) => ({
            ok: true,
            items: items.filter((item) => !employeeSelf || (employeeSelfId && String(item.employe_id) === String(employeeSelfId))),
          }))
          .catch((err) => ({ ok: false, err })),
        employesApi
          .list({ entreprise_id: entrepriseId || undefined, statut: 'actif', limit: 500 })
          .then((items) => ({
            ok: true,
            items: items.filter((item) => !employeeSelf || (employeeSelfId && String(item.id) === String(employeeSelfId))),
          }))
          .catch((err) => ({ ok: false, err })),
        getLocalJustificationsMap(),
      ]);
      if (!logsRes.ok && !empsRes.ok) {
        throw logsRes.err || new Error('Impossible de charger le rapport');
      }
      const logs = logsRes.ok ? logsRes.items : [];
      const emps = empsRes.ok ? empsRes.items : [];
      return computePresencesFromLogs(logs, emps, date, entMap, justMap);
    },
  });

  const periodDates = useMemo(() => enumerateDateRange(startDate, endDate), [startDate, endDate]);
  const periodFrom = periodDates[0] || startDate;
  const periodTo = periodDates[periodDates.length - 1] || endDate;

  const periodLogsQuery = useQuery({
    queryKey: ['rapports-period-logs', periodFrom, periodTo, entrepriseId, employeeSelfId],
    enabled: !employeeSelf && viewMode === 'period' && periodDatesValid && periodDates.length > 0,
    queryFn: async () =>
      pointagesApi.listAll({
        du: `${shiftIsoDate(periodFrom, -1)}T00:00:00.000Z`,
        au: `${shiftIsoDate(periodTo, 1)}T23:59:59.999Z`,
        entreprise_id: entrepriseId || undefined,
        ...(employeeSelf ? { employe_id: employeeSelfId || '__none__' } : {}),
        limit: 500,
      }).then((items) => items.filter((item) => !employeeSelf || (employeeSelfId && String(item.employe_id) === String(employeeSelfId)))),
  });

  const periodPresencesQuery = useQuery({
    queryKey: ['rapports-period-presences', periodFrom, periodTo, entrepriseId],
    enabled: !employeeSelf && viewMode === 'period' && periodDatesValid && periodDates.length > 0,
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

  const periodCalendarDays = useMemo(() => {
    if (!periodDatesValid) return 0;
    const sDate = new Date(`${startDate}T12:00:00`);
    const eDate = new Date(`${endDate}T12:00:00`);
    if (Number.isNaN(sDate.getTime()) || Number.isNaN(eDate.getTime())) return 0;
    return Math.abs(Math.round((eDate - sDate) / 86400000)) + 1;
  }, [periodDatesValid, startDate, endDate]);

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
    enabled: !employeeSelf && viewMode === 'period' && periodDatesValid && periodDates.length > 0 && periodCalendarDays <= 93,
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
      notify({
        nature: 'presence',
        tone: 'success',
        title: 'Recalcul terminé',
        message: `Présences recalculées (${res?.recalcules ?? 0} fiche(s))`,
      });
    },
    onError: (e) =>
      notify({
        nature: 'presence',
        tone: 'error',
        title: 'Échec du recalcul des présences',
        message: e.message,
      }),
  });

  const justifMutation = useMutation({
    mutationFn: ({ employeId, targetDate, textMotif, estJustifie, decision }) =>
      pointagesApi.justifierPresence(employeId, targetDate, {
        est_justifie: estJustifie,
        motif: textMotif,
        ...(decision ? { decision } : {}),
      }),
    onSuccess: async (_, vars) => {
      const updatedMap = await saveLocalJustification(vars.employeId, vars.targetDate, {
        est_justifie: vars.estJustifie,
        motif: vars.textMotif,
      });
      setJustificationsMap(updatedMap);
      qc.invalidateQueries({ queryKey: ['rapports-presences'] });
      qc.invalidateQueries({ queryKey: ['rapports-period-presences'] });
      setJustifRow(null);
      setMotif('');
      notify({
        nature: 'presence',
        tone: 'success',
        title: 'Justification enregistrée',
        message: 'Fiche de présence mise à jour',
      });
    },
    onError: (e) => {
      notify({
        nature: 'presence',
        tone: 'error',
        title: 'Échec de la justification',
        message: e.message,
      });
      Alert.alert('Erreur', e.message);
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
      notify({
        nature: 'presence',
        tone: 'success',
        title: 'Demande envoyée',
        message: `Votre justification du ${vars.targetDate} est en attente de validation.`,
      });
    },
    onError: (e) => {
      notify({ nature: 'presence', tone: 'error', title: 'Échec de la demande', message: e.message });
      Alert.alert('Erreur', e.message);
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

  const refreshAll = () => {
    loadLocalStores();
    if (!employeeSelf) {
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

  const isLoadingActive = viewMode === 'daily' ? report.isLoading : periodLogsQuery.isLoading || empLookupQuery.isLoading;
  const activeError = viewMode === 'daily' ? report.error : periodLogsQuery.error;
  const isRefetchingActive = viewMode === 'daily' ? report.isRefetching : periodLogsQuery.isRefetching;

  if (isLoadingActive) return <Loading />;
  if (activeError) return <ErrorState message={activeError.message} onRetry={refreshAll} />;

  const dailyPresents = dailyFiltered.filter((r) => ['Présent', 'Retard', 'Férié travaillé'].includes(r.statut)).length;
  const dailyRetards = dailyFiltered.filter((r) => r.statut === 'Retard' || r.retard_minutes > 0).length;
  const dailyRetardMinTotal = dailyFiltered.reduce((acc, r) => acc + Number(r.retard_minutes || 0), 0);
  const dailyAbsents = dailyFiltered.filter((r) => r.statut === 'Absent').length;
  const dailyMissingExits = dailyRowsAll.filter((r) => r.fin?.sortieManquante).length;
  const dailyBonusStr = formatMultiCurrencyTotals(dailyFiltered, (r) => r.fin?.bonusFerie || 0, { prefix: '+' });
  const dailyRetenuesStr = formatMultiCurrencyTotals(dailyFiltered, (r) => r.fin?.retenue || 0, { prefix: '−' });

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

  const hasEntList = entList.length > 0;
  const activeRowsCount = viewMode === 'daily' ? dailyFiltered.length : periodFiltered.length;
  const activeFilterChips = viewMode === 'daily' ? DAILY_FILTERS : PERIOD_FILTERS;
  const activeSorts = viewMode === 'daily' ? DAILY_SORTS : PERIOD_SORTS;
  const activeMissingExits = viewMode === 'daily' ? dailyMissingExits : periodMissingExits;

  return (
    <View style={s.container}>
      <View style={s.exportRow}>
        <TouchableOpacity
          style={[s.exportBtn, activeRowsCount === 0 && { opacity: 0.5 }]}
          disabled={activeRowsCount === 0}
          onPress={handleExportXLSX}
        >
          <Ionicons name="grid-outline" size={16} color={colors.teal} />
          <Text style={s.exportText}>{t('rapports.excel')}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[s.exportBtn, activeRowsCount === 0 && { opacity: 0.5 }]}
          disabled={activeRowsCount === 0}
          onPress={() =>
            viewMode === 'daily'
              ? exportToCSV(`presences_${date}.csv`, exportDailyHeaders, exportDailyRows)
              : exportToCSV(`paie_${periodFrom}_${periodTo}.csv`, exportPeriodHeaders, exportPeriodRows)
          }
        >
          <Ionicons name="document-text-outline" size={16} color={colors.success} />
          <Text style={s.exportText}>{t('rapports.csv')}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[s.exportBtn, activeRowsCount === 0 && { opacity: 0.5 }]}
          disabled={activeRowsCount === 0}
          onPress={async () => {
            if (viewMode === 'daily') {
              const ok = await downloadServerPdfEndpoint('/api/rapports/presences/pdf', {
                params: {
                  date,
                  entreprise_id: entrepriseId || undefined,
                  site_id: selectedSiteId || undefined,
                  departement_id: selectedDeptId || undefined,
                },
                filename: `presences_${date}.pdf`,
              });
              if (ok) return;
              exportToPDF({
                title: `Rapport Présences & Retenues — ${date}`,
                subtitle: `Présents : ${dailyPresents} | Retards : ${dailyRetards} (${dailyRetardMinTotal} min) | Absents : ${dailyAbsents} | Bonus fériés : ${dailyBonusStr} | Retenues : ${dailyRetenuesStr}`,
                filename: `presences_${date}.pdf`,
                headers: exportDailyHeaders,
                rows: exportDailyRows,
                footerRow: exportDailyFooter,
              });
            } else {
              const ok = await downloadServerPdfEndpoint('/api/rapports/paie/pdf', {
                params: {
                  du: periodFrom,
                  au: periodTo,
                  entreprise_id: entrepriseId || undefined,
                  site_id: selectedSiteId || undefined,
                  departement_id: selectedDeptId || undefined,
                },
                filename: `paie_${periodFrom}_${periodTo}.pdf`,
              });
              if (ok) return;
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
        >
          <Ionicons name="download-outline" size={16} color={colors.danger} />
          <Text style={s.exportText}>{t('rapports.pdf')}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[s.exportBtn, activeRowsCount === 0 && { opacity: 0.5 }]}
          disabled={activeRowsCount === 0}
          onPress={() =>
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
        >
          <Ionicons name="print-outline" size={16} color={colors.primary} />
          <Text style={s.exportText}>{t('rapports.print')}</Text>
        </TouchableOpacity>
        {viewMode === 'daily' && canManagePresences && (
          <TouchableOpacity
            style={s.exportBtn}
            disabled={recalcMutation.isPending}
            onPress={() => recalcMutation.mutate()}
          >
            <Ionicons name="calculator-outline" size={16} color={colors.primary} />
            <Text style={s.exportText}>
              {recalcMutation.isPending ? t('rapports.calculating') : t('rapports.recalculate')}
            </Text>
          </TouchableOpacity>
        )}
        {canManagePresences && (
          <TouchableOpacity
            style={[s.exportBtn, showRules && { borderColor: colors.primary, backgroundColor: colors.accentSurface }]}
            onPress={() => setShowRules((v) => !v)}
          >
            <Ionicons name="options-outline" size={16} color={showRules ? colors.primary : colors.text} />
            <Text style={[s.exportText, showRules && { color: colors.primary }]}>{t('rapports.rules')}</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Switch Journalier / Synthèse Paie */}
      <View style={s.modeRow}>
        {[
          ['daily', t('rapports.daily')],
          ...(!employeeSelf ? [['period', t('rapports.periodShort')]] : []),
        ].map(([k, lbl]) => (
          <TouchableOpacity
            key={k}
            style={[s.modeTab, viewMode === k && s.modeTabActive]}
            onPress={() => {
              setViewMode(k);
              setStatusFilter('all');
              setSortBy('name');
            }}
          >
            <Text style={[s.modeTabText, viewMode === k && s.modeTabTextActive]}>{lbl}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {canManagePresences && showRules && (
        <Card style={{ marginBottom: 10, backgroundColor: colors.surfaceMuted }}>
          <Text style={s.ruleTitle}>Règle de déduction des retards</Text>
          <View style={s.rulesWrap}>
            {TOLERANCE_RULES.map((rule) => {
              const active = payrollSettings.toleranceRule === rule.key;
              return (
                <TouchableOpacity
                  key={rule.key}
                  style={[s.chip, active && s.chipActive, { marginBottom: 6 }]}
                  onPress={() => updateSettings({ toleranceRule: rule.key })}
                >
                  <Text style={[s.chipText, active && s.chipTextActive]}>{rule.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <Text style={[s.ruleTitle, { marginTop: 6 }]}>Majoration jours fériés travaillés</Text>
          <View style={s.rulesWrap}>
            {HOLIDAY_MULTIPLIERS.map((hm) => {
              const active = Number(payrollSettings.holidayMultiplier) === hm.value;
              return (
                <TouchableOpacity
                  key={hm.value}
                  style={[s.chip, active && s.chipActive]}
                  onPress={() => updateSettings({ holidayMultiplier: hm.value })}
                >
                  <Text style={[s.chipText, active && s.chipTextActive]}>{hm.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <Text style={[s.muted, { marginTop: 8 }]}>
            RH : cycle paie J{activeRhSettings.jour_debut_paie} · sup. &gt;{activeRhSettings.seuil_heures_sup}h/sem. (×{activeRhSettings.taux_heures_sup}) · {activeRhSettings.devise}
          </Text>
        </Card>
      )}

      {viewMode === 'daily' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
          <TouchableOpacity
            style={s.dateNavBtn}
            onPress={() => setDate((d) => shiftIsoDate(d, -1))}
          >
            <Ionicons name="chevron-back" size={18} color={colors.text} />
          </TouchableOpacity>
          <TextInput
            style={[s.input, { flex: 1, marginBottom: 0 }]}
            placeholder="Date (AAAA-MM-JJ)"
            placeholderTextColor={colors.textMuted}
            value={date}
            onChangeText={setDate}
          />
          <TouchableOpacity
            style={s.dateNavBtn}
            onPress={() => setDate((d) => shiftIsoDate(d, 1))}
          >
            <Ionicons name="chevron-forward" size={18} color={colors.text} />
          </TouchableOpacity>
          {date !== todayLocal && (
            <TouchableOpacity
              style={[s.chip, { backgroundColor: colors.accentSurface, borderColor: colors.primary, marginRight: 0 }]}
              onPress={() => setDate(todayLocal)}
            >
              <Text style={[s.chipText, { color: colors.primary }]}>Auj.</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        <View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <TextInput
              style={[s.input, { flex: 1, minWidth: 125 }]}
              placeholder="Du (AAAA-MM-JJ)"
              placeholderTextColor={colors.textMuted}
              value={startDate}
              onChangeText={setStartDate}
            />
            <TextInput
              style={[s.input, { flex: 1, minWidth: 125 }]}
              placeholder="Au (AAAA-MM-JJ)"
              placeholderTextColor={colors.textMuted}
              value={endDate}
              onChangeText={setEndDate}
            />
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginBottom: 8, flexGrow: 0 }}
            contentContainerStyle={{ alignItems: 'center', paddingRight: 8 }}
          >
            <TouchableOpacity
              style={s.chip}
              onPress={() => {
                const w = getWeekRange();
                setStartDate(w.start);
                setEndDate(w.end);
              }}
            >
              <Text style={s.chipText}>{t('rapports.thisWeek')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={s.chip}
              onPress={() => {
                const m = getMonthRange();
                setStartDate(m.start);
                setEndDate(m.end);
              }}
            >
              <Text style={s.chipText}>{t('rapports.thisMonth')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={s.chip}
              onPress={() => {
                const pm = getPrevMonthRange();
                setStartDate(pm.start);
                setEndDate(pm.end);
              }}
            >
              <Text style={s.chipText}>{t('rapports.prevMonth')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={s.chip}
              onPress={() => {
                const cy = getPayCycleRange(activeRhSettings.jour_debut_paie);
                setStartDate(cy.start);
                setEndDate(cy.end);
              }}
            >
              <Text style={s.chipText}>{t('rapports.payCycle')} (J{activeRhSettings.jour_debut_paie})</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      )}

      {((viewMode === 'daily' && !dailyDateValid) || (viewMode === 'period' && !periodDatesValid)) && (
        <View style={s.anomalyBanner}>
          <Text style={s.anomalyText}>
            Format de date invalide (attendu : AAAA-MM-JJ{viewMode === 'period' ? ' et Début ≤ Fin' : ''}).
          </Text>
        </View>
      )}

      {viewMode === 'period' && periodDatesValid && periodDates.length >= 62 && (
        <View style={s.anomalyBanner}>
          <Text style={s.anomalyText}>
            Plage limitée à 62 jours maximum pour les calculs détaillés de paie.
          </Text>
        </View>
      )}

      {!employeeSelf && (horairesQuery.isError || feriesQuery.isError) && (
        <View style={s.anomalyBanner}>
          <Text style={s.anomalyText}>
            Horaires ou jours fériés indisponibles : certaines retenues ou majorations peuvent être partielles.
          </Text>
        </View>
      )}

      {hasEntList && (
        <ModuleScopeBar
          entreprises={entList}
          allowAllEnts
          showSite
          showDept
        />
      )}

      <TextInput
        style={s.input}
        placeholder={t('rapports.searchEmployee')}
        placeholderTextColor={colors.textMuted}
        value={empSearch}
        onChangeText={setEmpSearch}
      />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={s.horizList}
        contentContainerStyle={{ alignItems: 'center', paddingRight: 8 }}
      >
        {activeFilterChips.map((f) => {
          const active = statusFilter === f.key;
          return (
            <TouchableOpacity
              key={f.key}
              style={[s.chip, active && s.chipActive]}
              onPress={() => setStatusFilter(f.key)}
            >
              <Text style={[s.chipText, active && s.chipTextActive]}>{f.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Tri rapide */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginBottom: 10, flexGrow: 0 }}
        contentContainerStyle={{ alignItems: 'center', paddingRight: 8 }}
      >
        {activeSorts.map((opt) => {
          const active = sortBy === opt.key;
          return (
            <TouchableOpacity
              key={opt.key}
              style={[
                s.chip,
                { paddingVertical: 4, paddingHorizontal: 10 },
                active && { backgroundColor: colors.accentSurface, borderColor: colors.primary },
              ]}
              onPress={() => setSortBy(opt.key)}
            >
              <Text style={[s.chipText, { fontSize: 11 }, active && { color: colors.primary }]}>
                {opt.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Bandeau Anomalies sorties manquantes */}
      {activeMissingExits > 0 && statusFilter !== 'sortie_manquante' && (
        <View style={s.anomalyBanner}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
            <Ionicons name="warning-outline" size={16} color={colors.warningText} />
            <Text style={s.anomalyText}>
              {activeMissingExits} sortie{activeMissingExits > 1 ? 's' : ''} manquante
              {activeMissingExits > 1 ? 's' : ''}
            </Text>
          </View>
          <TouchableOpacity
            style={s.anomalyBtn}
            onPress={() => setStatusFilter('sortie_manquante')}
          >
            <Text style={s.anomalyBtnText}>Filtrer</Text>
          </TouchableOpacity>
        </View>
      )}

      {viewMode === 'daily' ? (
        <View style={s.statsRow}>
          <Card style={s.statBox}>
            <Text style={[s.statNum, { color: colors.success }]}>{dailyPresents}</Text>
            <Text style={s.muted}>{t('rapports.presents')}</Text>
          </Card>
          <Card style={s.statBox}>
            <Text style={[s.statNum, { color: colors.warning }]}>{dailyRetards}</Text>
            <Text style={s.muted}>{t('rapports.retards')} ({dailyRetardMinTotal} min)</Text>
          </Card>
          <Card style={s.statBox}>
            <Text style={[s.statNum, { color: colors.danger }]}>{dailyAbsents}</Text>
            <Text style={s.muted}>{t('rapports.absents')}</Text>
          </Card>
          <Card style={s.statBox}>
            <Text style={[s.statMoney, { color: colors.successText }]}>{dailyBonusStr}</Text>
            <Text style={s.muted}>{t('rapports.bonusFeries')}</Text>
          </Card>
          <Card style={s.statBox}>
            <Text style={[s.statMoney, { color: colors.danger }]}>{dailyRetenuesStr}</Text>
            <Text style={s.muted}>{t('rapports.retenues')}</Text>
          </Card>
        </View>
      ) : (
        <View style={s.statsRow}>
          <Card style={s.statBox}>
            <Text style={[s.statNum, { color: colors.primary }]}>{periodFiltered.length}</Text>
            <Text style={s.muted}>{t('rapports.employees')}</Text>
          </Card>
          <Card style={s.statBox}>
            <Text style={[s.statNum, { color: colors.text }]}>{periodTotalHours}h</Text>
            <Text style={s.muted}>
              {t('rapports.hoursWorked')}{periodTotalOvertimeHours > 0 ? ` (+${periodTotalOvertimeHours}h)` : ''}
            </Text>
          </Card>
          <Card style={s.statBox}>
            <Text style={[s.statMoney, { color: colors.successText }]}>{periodBonusSupStr}</Text>
            <Text style={s.muted}>{t('rapports.bonusPlusOt')}</Text>
          </Card>
          <Card style={s.statBox}>
            <Text style={[s.statMoney, { color: colors.danger }]}>{periodRetenuesStr}</Text>
            <Text style={s.muted}>{t('rapports.retenues')}</Text>
          </Card>
          <Card style={s.statBox}>
            <Text style={[s.statMoney, { color: colors.success }]}>{periodNetStr}</Text>
            <Text style={s.muted}>{t('rapports.netEstime')}</Text>
          </Card>
        </View>
      )}

      {viewMode === 'daily' ? (
        <FlatList
          data={dailyFiltered}
          keyExtractor={(item, idx) => String(item.id || idx)}
          contentContainerStyle={{ paddingBottom: 32 }}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={isRefetchingActive} onRefresh={refreshAll} />}
          ListEmptyComponent={<EmptyState message={t('rapports.noData')} />}
          renderItem={({ item: r }) => {
            const tone = getToneForStatut(r.statut);
            const fin = r.fin || {};
            return (
              <Card>
                <View style={s.rowBetween}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.empName}>
                      {r.employe}
                      {r.matricule ? ` (${r.matricule})` : ''}
                    </Text>
                    <Text style={s.muted}>
                      Entrée : {r.premiere_entree} • Sortie : {r.derniere_sortie} • Heures : {r.heures_travaillees}
                      {r.retard_minutes > 0 ? ` • Retard : ${r.retard_minutes} min` : ''}
                    </Text>
                    {fin.sortieManquante && (
                      <Text style={{ fontSize: 11, color: colors.warningText, fontWeight: '700', marginTop: 3 }}>
                        ⚠️ Sortie manquante
                      </Text>
                    )}
                    {!!fin.detailCalcul && (
                      <Text
                        style={{
                          fontSize: 11,
                          marginTop: 3,
                          color: fin.retenue > 0 ? colors.danger : fin.bonusFerie > 0 ? colors.successText : colors.textMuted,
                        }}
                      >
                        {fin.detailCalcul}
                      </Text>
                    )}
                    {!!r.motif_justification && (
                      <Text style={s.motifText}>Motif : {r.motif_justification}</Text>
                    )}
                    {!!r.demande_justification && (
                      <Text style={[s.motifText, { color: colors.primary }]}>Demande : {r.demande_justification}</Text>
                    )}
                    {r.heures_manquees_min > 0 && (
                      <Text style={{ fontSize: 11, color: colors.danger, marginTop: 3 }}>
                        Heures manquantes : {formatMinutes(r.heures_manquees_min)}
                      </Text>
                    )}
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 5, flexShrink: 0, maxWidth: '44%' }}>
                    <Badge label={r.statut} tone={tone} />
                    {employeeSelf && r.justification_statut === 'refusee' && (
                      <Badge label="Justification refusée" tone="danger" />
                    )}
                    {employeeSelf && r.justification_statut === 'acceptee' && (
                      <Badge label="Justification attestée" tone="success" />
                    )}
                    {employeeSelf && r.employe_id && ['Absent', 'Retard'].includes(r.statut) && (
                      r.justification_statut === 'en_attente' ? (
                        <Badge label="Demande en attente" tone="warning" />
                      ) : (
                        <TouchableOpacity
                          style={s.justifBtn}
                          onPress={() => {
                            setRequestMotif('');
                            setRequestJustifRow(r);
                          }}
                        >
                          <Text style={s.justifBtnText}>Justifier mon absence</Text>
                        </TouchableOpacity>
                      )
                    )}
                    {fin.retenue > 0 && (
                      <Badge label={`−${formatCurrency(fin.retenue, fin.devise)}`} tone="danger" />
                    )}
                    {fin.bonusFerie > 0 && (
                      <Badge label={`+${formatCurrency(fin.bonusFerie, fin.devise)}`} tone="success" />
                    )}
                    {canManagePresences &&
                      r.employe_id &&
                      ['Absent', 'Retard', 'Justifié'].includes(r.statut) && (
                        <TouchableOpacity
                          style={s.justifBtn}
                          onPress={() => {
                            setMotif(r.demande_justification || r.motif_justification || '');
                            setJustifRow(r);
                          }}
                        >
                          <Text style={s.justifBtnText}>
                            {r.justification_statut === 'en_attente'
                              ? 'Traiter la demande'
                              : r.est_justifie ? 'Modifier motif' : 'Justifier'}
                          </Text>
                        </TouchableOpacity>
                      )}
                  </View>
                </View>
              </Card>
            );
          }}
        />
      ) : (
        <FlatList
          data={periodFiltered}
          keyExtractor={(item) => String(item.employe_id)}
          contentContainerStyle={{ paddingBottom: 32 }}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={isRefetchingActive} onRefresh={refreshAll} />}
          ListEmptyComponent={<EmptyState message="Aucun employé trouvé sur cette période" />}
          renderItem={({ item: row }) => (
            <TouchableOpacity activeOpacity={0.8} onPress={() => setDetailEmpId(row.employe_id)}>
              <Card>
                <View style={s.rowBetween}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <Text style={s.empName}>{row.employe}</Text>
                      <Text style={{ fontSize: 11, fontWeight: '600', color: colors.primary }}>
                        Détail jours ›
                      </Text>
                    </View>
                    <Text style={s.muted}>
                      {row.entreprise} • {row.modeLabel}
                      {row.salaireBase > 0 ? ` (${formatCurrency(row.salaireBase, row.devise)})` : ''}
                    </Text>
                    <Text style={{ fontSize: 12, color: colors.text, marginTop: 4 }}>
                      Prés. {row.joursPresents}j • {row.totalHeuresTravaillees}h • Ret. {row.joursRetard}j ({row.totalRetardMin} min) • Abs. {row.joursAbsents}j
                      {row.joursJustifies > 0 ? ` • Just. ${row.joursJustifies}j` : ''}
                    </Text>
                    <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                      {row.overtimeHours > 0 && (
                        <Badge
                          label={`H. sup. ${row.overtimeHours}h (+${formatCurrency(row.overtimeBonus, row.devise)})`}
                          tone="success"
                        />
                      )}
                      {row.joursFeriesTravailles > 0 && (
                        <Badge label={`Fériés trav. ${row.joursFeriesTravailles}j`} tone="success" />
                      )}
                      {row.mode === 'tache' && (
                        <Badge label={`Tâches : ${row.totalTaches}`} tone="neutral" />
                      )}
                      {row.sortiesManquantes > 0 && (
                        <Badge label={`Sorties manq. : ${row.sortiesManquantes}`} tone="warning" />
                      )}
                    </View>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4, flexShrink: 0, maxWidth: '44%' }}>
                    {row.salaireBase > 0 || row.netEstime > 0 ? (
                      <Badge label={`Net : ${formatCurrency(row.netEstime, row.devise)}`} tone="success" />
                    ) : (
                      <Badge label="Non défini" tone="neutral" />
                    )}
                    {row.totalBonusFerie > 0 && (
                      <Text style={{ fontSize: 11, fontWeight: '700', color: colors.successText }}>
                        +{formatCurrency(row.totalBonusFerie, row.devise)}
                      </Text>
                    )}
                    {row.totalRetenues > 0 && (
                      <Text style={{ fontSize: 11, fontWeight: '700', color: colors.danger }}>
                        −{formatCurrency(row.totalRetenues, row.devise)}
                      </Text>
                    )}
                  </View>
                </View>
              </Card>
            </TouchableOpacity>
          )}
        />
      )}

      {/* Modal Fiche détaillée employé (jour par jour sur la période) */}
      <Modal
        visible={!!activeDetailEmp}
        animationType="slide"
        transparent
        onRequestClose={() => setDetailEmpId(null)}
      >
        <View style={s.modalBackdrop}>
          <View style={[s.modalSheet, { maxHeight: '85%' }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={s.modalTitle}>
                  {activeDetailEmp?.employe}
                  {activeDetailEmp?.matricule ? ` (${activeDetailEmp.matricule})` : ''}
                </Text>
                <Text style={s.muted}>
                  {activeDetailEmp?.entreprise} • {periodFrom} au {periodTo}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setDetailEmpId(null)} style={{ padding: 4 }}>
                <Ionicons name="close" size={22} color={colors.text} />
              </TouchableOpacity>
            </View>

            {activeDetailEmp && (
              <View style={s.detailSummaryBox}>
                <Text style={s.detailSummaryText}>
                  Prés. {activeDetailEmp.joursPresents}j • Heures {activeDetailEmp.totalHeuresTravaillees}h
                  {activeDetailEmp.overtimeHours > 0 ? ` (+${activeDetailEmp.overtimeHours}h sup)` : ''} • Retards {activeDetailEmp.totalRetardMin} min • Abs. {activeDetailEmp.joursAbsents}j • Net {formatCurrency(activeDetailEmp.netEstime, activeDetailEmp.devise)}
                </Text>
              </View>
            )}

            <FlatList
              data={activeDetailEmp?.dayDetails || []}
              keyExtractor={(item) => String(item.date)}
              style={{ marginTop: 8 }}
              ListEmptyComponent={<EmptyState message="Aucun jour échu dans cette plage" />}
              renderItem={({ item: d }) => {
                const tone = getToneForStatut(d.statut);
                return (
                  <View style={s.detailDayRow}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text }}>{d.date}</Text>
                      <Text style={s.muted}>
                        {d.premiere_entree} → {d.derniere_sortie} ({d.heures_travaillees})
                        {d.retard_minutes > 0 ? ` • Ret. ${d.retard_minutes}m` : ''}
                      </Text>
                      {d.sortieManquante && (
                        <Text style={{ fontSize: 11, color: colors.warningText, fontWeight: '600' }}>
                          Sortie manquante
                        </Text>
                      )}
                      {!!d.detailCalcul && (
                        <Text
                          style={{
                            fontSize: 11,
                            color: d.retenue > 0 ? colors.danger : d.bonusFerie > 0 ? colors.successText : colors.textMuted,
                          }}
                        >
                          {d.detailCalcul}
                        </Text>
                      )}
                      {!!d.motif_justification && (
                        <Text style={s.motifText}>Motif : {d.motif_justification}</Text>
                      )}
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 4 }}>
                      <Badge label={d.statut} tone={tone} />
                      {d.retenue > 0 && (
                        <Badge label={`−${formatCurrency(d.retenue, d.devise)}`} tone="danger" />
                      )}
                      {d.bonusFerie > 0 && (
                        <Badge label={`+${formatCurrency(d.bonusFerie, d.devise)}`} tone="success" />
                      )}
                      {canManagePresences && ['Absent', 'Retard', 'Justifié'].includes(d.statut) && (
                        <TouchableOpacity
                          style={s.justifBtn}
                          onPress={() => {
                            setMotif(d.motif_justification || '');
                            setJustifRow({
                              employe_id: activeDetailEmp.employe_id,
                              employe: activeDetailEmp.employe,
                              date: d.date,
                              est_justifie: d.est_justifie,
                              motif_justification: d.motif_justification,
                            });
                          }}
                        >
                          <Text style={s.justifBtnText}>
                            {d.est_justifie ? 'Modifier motif' : 'Justifier'}
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                );
              }}
            />
          </View>
        </View>
      </Modal>

      <Modal visible={!!justifRow} animationType="slide" transparent onRequestClose={() => setJustifRow(null)}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={s.modalBackdrop}>
            <View style={s.modalSheet}>
              <Text style={s.modalTitle}>Justification d&apos;absence / retard</Text>
              <Text style={s.muted}>
                {justifRow?.employe} — {justifRow?.date || date}
              </Text>
              {justifRow?.justification_statut === 'en_attente' && (
                <Text style={[s.motifText, { marginTop: 8, color: colors.primary }]}>
                  Demande de l’employé : {justifRow.demande_justification}
                </Text>
              )}
              <TextInput
                style={[s.input, { marginTop: 12 }]}
                placeholder="Motif (Permission, Maladie, Mission) *"
                placeholderTextColor={colors.textMuted}
                value={motif}
                onChangeText={setMotif}
              />
              <Button
                title={justifMutation.isPending ? 'Enregistrement...' : justifRow?.justification_statut === 'en_attente' ? 'Attester la demande' : 'Enregistrer'}
                onPress={() => {
                  if (!motif.trim()) {
                    Alert.alert('Erreur', 'Veuillez saisir un motif');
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
                disabled={justifMutation.isPending}
              />
              {justifRow?.justification_statut === 'en_attente' && (
                <Button
                  title="Refuser la demande"
                  variant="danger"
                  onPress={() => justifMutation.mutate({
                    employeId: justifRow.employe_id,
                    targetDate: justifRow.date || date,
                    textMotif: null,
                    estJustifie: false,
                    decision: 'refuser',
                  })}
                  disabled={justifMutation.isPending}
                  style={{ marginTop: 8 }}
                />
              )}
              {justifRow?.est_justifie && justifRow?.justification_statut !== 'en_attente' && (
                <Button
                  title="Annuler la justification"
                  variant="outline"
                  disabled={justifMutation.isPending}
                  onPress={() =>
                    justifMutation.mutate({
                      employeId: justifRow.employe_id,
                      targetDate: justifRow.date || date,
                      textMotif: null,
                      estJustifie: false,
                    })
                  }
                  style={{ marginTop: 8 }}
                />
              )}
              <Button
                title="Fermer"
                variant="ghost"
                onPress={() => setJustifRow(null)}
                style={{ marginTop: 4 }}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
      <Modal
        visible={!!requestJustifRow}
        animationType="slide"
        transparent
        onRequestClose={() => setRequestJustifRow(null)}
      >
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={s.modalBackdrop}>
            <View style={s.modalSheet}>
              <Text style={s.modalTitle}>Justifier mon absence</Text>
              <Text style={s.muted}>{requestJustifRow?.date || date}</Text>
              <TextInput
                style={[s.input, { marginTop: 12 }]}
                placeholder="Expliquez le motif de votre absence *"
                placeholderTextColor={colors.textMuted}
                value={requestMotif}
                onChangeText={setRequestMotif}
                multiline
              />
              <Button
                title={requestJustifMutation.isPending ? 'Envoi...' : 'Envoyer au gestionnaire'}
                disabled={requestJustifMutation.isPending}
                onPress={() => {
                  if (!requestMotif.trim()) {
                    Alert.alert('Motif requis', 'Expliquez la raison de votre absence.');
                    return;
                  }
                  requestJustifMutation.mutate({
                    employeId: requestJustifRow.employe_id,
                    targetDate: requestJustifRow.date || date,
                    textMotif: requestMotif.trim(),
                  });
                }}
              />
              <Button
                title="Annuler"
                variant="ghost"
                onPress={() => setRequestJustifRow(null)}
                style={{ marginTop: 6 }}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const makeSForTheme = () => StyleSheet.create({
  container: { flex: 1, padding: spacing.md, backgroundColor: colors.background },
  exportRow: { flexDirection: 'row', gap: 8, marginBottom: 10, flexWrap: 'wrap' },
  exportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  exportText: { fontWeight: '600', color: colors.text, fontSize: 13 },
  modeRow: { flexDirection: 'row', gap: 6, marginBottom: 10 },
  modeTab: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: 'center',
  },
  modeTabActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  modeTabText: { fontSize: 13, fontWeight: '600', color: colors.text },
  modeTabTextActive: { color: '#fff' },
  ruleTitle: { fontSize: 12, fontWeight: '700', color: colors.text, marginBottom: 6 },
  rulesWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  dateNavBtn: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    backgroundColor: colors.card,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 10,
    marginBottom: 8,
  },
  horizList: { marginBottom: 8, flexGrow: 0 },
  chip: {
    paddingHorizontal: 12,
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
  anomalyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    backgroundColor: colors.warningSoft,
    marginBottom: 10,
  },
  anomalyText: { fontSize: 12, fontWeight: '600', color: colors.warningText, flex: 1 },
  anomalyBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    backgroundColor: colors.card,
  },
  anomalyBtnText: { fontSize: 11, fontWeight: '700', color: colors.warningText },
  statsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  statBox: { flexBasis: '47%', flexGrow: 1, minWidth: 130, alignItems: 'center', marginBottom: 0, paddingVertical: 10, paddingHorizontal: 8 },
  statNum: { fontSize: 20, fontWeight: '700' },
  statMoney: { fontSize: 13, fontWeight: '700', textAlign: 'center' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  empName: { fontSize: 15, fontWeight: '700', color: colors.text },
  muted: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  motifText: { fontSize: 12, color: colors.primary, marginTop: 4 },
  justifBtn: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: colors.card,
  },
  justifBtnText: { fontSize: 11, fontWeight: '600', color: colors.primary },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: spacing.lg },
  modalSheet: { backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.lg },
  modalTitle: { fontSize: 18, fontWeight: '700', color: colors.text },
  detailSummaryBox: {
    marginTop: 10,
    padding: 8,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
  },
  detailSummaryText: { fontSize: 12, color: colors.text, lineHeight: 17 },
  detailDayRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
});
