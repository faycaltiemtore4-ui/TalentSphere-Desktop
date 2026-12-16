import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  Modal,
  Switch,
  Alert,
  StyleSheet,
  RefreshControl,
  KeyboardAvoidingView,
  ScrollView,
  Platform,
} from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { pointagesApi } from '../api';
import { pointeusesApi } from '../../pointeuses/api';
import { employesApi } from '../../employes/api';
import { useEntreprisesWithModules } from '../../entreprises/hooks';
import { useAuth } from '../../../hooks/useAuth';
import { ROLES } from '../../../config/roles';
import { METHODE_LABELS, normalizeModuleCode } from '../../../modules/registry';
import { exportToCSV, exportToPDF, printTableDocument } from '../../../utils/exportReports';
import { clearLocalTasksForEmployees } from '../../../utils/payrollStore';
import { notify } from '../../../utils/notifyBus';
import { useScope, useResolvedEntId } from '../../../context/ScopeContext';
import { useScope as useAuthScope } from '../../../hooks/useScope';
import ModuleScopeBar from '../../../components/ModuleScopeBar';
import PairedPointagesTable from '../../../components/PairedPointagesTable';
import {
  isPtRetard as isPairedPtRetard,
  pairPointagesIntoSessions,
  sortPairedSessions,
} from '../../../utils/pointagePairing';
import Card from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import Button from '../../../components/ui/Button';
import { Loading, EmptyState, ErrorState } from '../../../components/feedback/States';
import { colors } from '../../../theme/colors';
import { spacing, radius } from '../../../theme/spacing';
import { useThemeStyles } from '../../../theme/useThemeStyles';
import { useI18n } from '../../../context/I18nContext';

function formatDateTime(raw) {
  if (!raw) return { date: '—', time: '—' };
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return { date: String(raw), time: '' };
  return {
    date: d.toLocaleDateString('fr-FR'),
    time: d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
  };
}

function getPointeuseSerial(p) {
  return String(p?.serial || p?.code_bios || '').trim();
}

function getPointeuseKey(p) {
  return String(p?.id ?? getPointeuseSerial(p));
}

<<<<<<< HEAD
export default function PointagesScreen({ defaultMethode = '', onNavigateAdmin }) {
=======
export default function PointagesScreen({ defaultMethode = '' }) {
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
  const s = useThemeStyles(makeSForTheme);
  const { t } = useI18n();

  const qc = useQueryClient();
  const { user } = useAuth();
  const employeeSelf = user?.role === ROLES.EMPLOYE;
  const employeeSelfId = user?.employe_id ?? user?.employee_id ?? null;
  const isSuperAdmin = user?.role === ROLES.SUPERADMIN;
  const isGlobal = [ROLES.SUPERADMIN, ROLES.TECHNICIEN].includes(user?.role);
  const { selectedSiteId, selectedDeptId } = useScope();
  const { siteIds, isRestrictedToSites } = useAuthScope();
  const [dateFilter, setDateFilter] = useState('');
  const [dateDraft, setDateDraft] = useState('');
  const [resultatFilter, setResultatFilter] = useState('');
  const [methodeFilter, setMethodeFilter] = useState(defaultMethode);
  const [retardOnly, setRetardOnly] = useState(false);
  const [viewMode, setViewMode] = useState('paired');
  const [sortKey, setSortKey] = useState('date');
  const [sortDir, setSortDir] = useState('desc');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [serverSkip, setServerSkip] = useState(0);
  const serverLimit = 200;
  const [selected, setSelected] = useState(null);
  const [selectedSession, setSelectedSession] = useState(null);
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
  const rawEnts = entreprises.data || [];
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
    queryKey: ['employes-lookup', entrepriseId],
    queryFn: () =>
      employesApi.list({
        entreprise_id: entrepriseId || undefined,
        statut: 'tous',
        limit: 500,
        ...(employeeSelf ? { employe_id: employeeSelfId || '__none__' } : {}),
      }),
    retry: false,
  });

  const pointages = useQuery({
    queryKey: ['pointages', entrepriseId, dateFilter, resultatFilter, serverSkip],
    queryFn: () =>
      pointagesApi.list({
        entreprise_id: entrepriseId || undefined,
        date: dateFilter.trim() || undefined,
        resultat: resultatFilter === 'rejets' ? undefined : resultatFilter || undefined,
        limit: serverLimit,
        skip: serverSkip,
        ...(employeeSelf ? { employe_id: employeeSelfId || '__none__' } : {}),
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
    onSuccess: async (res, vars) => {
      if (resetIncludeTasks) {
        const empIds = (employes.data || []).map((e) => e.id);
        await clearLocalTasksForEmployees(empIds, vars?.depuisDate || '');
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
      Alert.alert('Erreur', e.message);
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
      <View style={s.container}>
        <Card>
          <Text style={s.cardTitle}>Pointages {modTitle}</Text>
          <Text style={s.muted}>
            {isGlobal
              ? `Aucune entreprise n'a encore activé le module ${modTitle}. Activez-le dans Administration > Équipements & Licences.`
              : `Le module ${modTitle} n'est pas activé sur votre entreprise.`}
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
  const allItems = rawItems.filter((pt) =>
    !employeeSelf || (employeeSelfId && String(pt.employe_id) === String(employeeSelfId))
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

  const sortedPaired = useMemo(() => {
    const sessions = pairPointagesIntoSessions(filtered, {
      getEmpName,
      getEntName,
    });
    return sortPairedSessions(sessions, sortKey, sortDir);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered, sortKey, sortDir]);

  const activeTotalCount = viewMode === 'paired' ? sortedPaired.length : filtered.length;
  const totalPages = Math.max(1, Math.ceil(activeTotalCount / pageSize));
  const safePage = Math.min(page, totalPages);
  const visible = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
  const visiblePaired = sortedPaired.slice((safePage - 1) * pageSize, safePage * pageSize);

  const retardsCount = filtered.filter((pt) => isPtRetard(pt) || isPairedPtRetard(pt)).length;

  const handleSortChange = (key) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
    setPage(1);
  };

  const buildHeaders = () =>
    viewMode === 'paired'
      ? ['Date', 'Employé', 'Entrée', 'Sortie', 'Durée', 'Site / Pointeuse', 'Statut']
      : ['Date', 'Heure', 'Employé', 'Entreprise', 'Pointeuse', 'Type', 'Statut'];

  const buildRows = () =>
    viewMode === 'paired'
      ? sortedPaired.map((row) => {
          const statut = row.rejected
            ? row.resultat === 'inconnu'
              ? 'Inconnu'
              : 'Refusé'
            : row.isRetard
              ? `Retard${row.retardMinutes ? ` (${row.retardMinutes}m)` : ''}`
              : row.entreePt && !row.sortiePt
                ? 'En cours'
                : 'Présent';
          return [
            row.dateKey,
            row.empName,
            row.entreeTime,
            row.sortiePt ? row.sortieTime : '-',
            row.durationLabel || '—',
            row.siteNom && row.siteNom !== '—' ? row.siteNom : row.pointeuse,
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

  return (
    <View style={s.container}>
      <View style={s.exportRow}>
        <TouchableOpacity
          style={[s.exportBtn, activeTotalCount === 0 && { opacity: 0.5 }]}
          disabled={activeTotalCount === 0}
          onPress={() =>
            exportToCSV(
              `pointages_${dateFilter || 'tous'}.csv`,
              buildHeaders(),
              buildRows()
            )
          }
        >
          <Ionicons name="document-text-outline" size={16} color={colors.success} />
          <Text style={s.exportText}>CSV</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[s.exportBtn, activeTotalCount === 0 && { opacity: 0.5 }]}
          disabled={activeTotalCount === 0}
          onPress={() =>
            exportToPDF({
              title: 'Historique des Pointages',
              subtitle: `Généré le ${new Date().toLocaleString('fr-FR')} — ${activeTotalCount} enregistrement(s)`,
              filename: `pointages_${dateFilter || 'tous'}.pdf`,
              headers: buildHeaders(),
              rows: buildRows(),
            })
          }
        >
          <Ionicons name="download-outline" size={16} color={colors.danger} />
          <Text style={s.exportText}>PDF</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[s.exportBtn, activeTotalCount === 0 && { opacity: 0.5 }]}
          disabled={activeTotalCount === 0}
          onPress={() =>
            printTableDocument({
              title: 'Historique des Pointages',
              subtitle: `Généré le ${new Date().toLocaleString('fr-FR')} — ${activeTotalCount} enregistrement(s)`,
              headers: buildHeaders(),
              rows: buildRows(),
            })
          }
        >
          <Ionicons name="print-outline" size={16} color={colors.primary} />
          <Text style={s.exportText}>{t('common.print')}</Text>
        </TouchableOpacity>
        {isSuperAdmin && !!entrepriseId && (
          <TouchableOpacity
            style={[s.exportBtn, { borderColor: colors.danger, backgroundColor: colors.dangerSoft }]}
            onPress={() => {
              setResetConfirmText('');
              setResetTarget('');
              setResetPeriodMode('all');
              setResetDepuisDate(new Date().toISOString().slice(0, 10));
              setResetIncludePresences(false);
              setResetModalOpen(true);
            }}
          >
            <Ionicons name="refresh-outline" size={16} color={colors.danger} />
            <Text style={[s.exportText, { color: colors.dangerText }]}>{t('pointages.resetTestBtn')}</Text>
          </TouchableOpacity>
        )}
      </View>

      <TextInput
        style={s.input}
        placeholder={t('pointages.searchPlaceholder')}
        placeholderTextColor={colors.textMuted}
        value={search}
        onChangeText={(txt) => {
          setSearch(txt);
          setPage(1);
        }}
      />

<<<<<<< HEAD
      <View style={s.dateFilterRow}>
        <TextInput
          style={[s.input, { flex: 1, marginBottom: 0 }]}
          placeholder="Date (AAAA-MM-JJ)"
          placeholderTextColor={colors.textMuted}
          value={dateDraft}
          onChangeText={setDateDraft}
          onSubmitEditing={() => {
            setDateFilter(dateDraft.trim());
            setPage(1);
          }}
        />
        <TouchableOpacity
          style={s.filterBtn}
          onPress={() => {
            setDateFilter(dateDraft.trim());
            setPage(1);
          }}
        >
          <Text style={s.filterBtnText}>Filtrer</Text>
        </TouchableOpacity>
        {Boolean(dateFilter || dateDraft) && (
          <TouchableOpacity
            style={s.clearDateBtn}
            onPress={() => {
              setDateDraft('');
              setDateFilter('');
              setPage(1);
            }}
          >
            <Ionicons name="close-outline" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        )}
      </View>
=======
      <TextInput
        style={s.input}
        placeholder="YYYY-MM-DD"
        placeholderTextColor={colors.textMuted}
        value={dateFilter}
        onChangeText={(txt) => {
          setDateFilter(txt);
          setPage(1);
        }}
      />
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c

      <ModuleScopeBar
        entreprises={entList}
        allowAllEnts
        showSite
        showDept
      />

      {!defaultMethode && (
        <View style={s.resRow}>
          {[
            ['', t('pointages.allMethods')],
            ['biometrie', t('pointages.biometrie')],
            ['qrcode', t('pointages.qrcode')],
            ['rfid', t('pointages.rfid')],
          ].map(([k, lbl]) => (
            <TouchableOpacity
              key={k || 'all-m'}
              style={[s.chip, methodeFilter === k && { backgroundColor: colors.teal, borderColor: colors.teal }]}
              onPress={() => {
                setMethodeFilter(k);
                setPage(1);
              }}
            >
              <Text style={[s.chipText, methodeFilter === k && s.chipTextActive]}>{lbl}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      <View style={s.resRow}>
        {[
          ['', t('pointages.all')],
          ['accepte', t('pointages.accepted')],
          ['rejets', t('pointages.rejectionsAndUnknown')],
          ['refuse', t('pointages.refused')],
          ['inconnu', t('pointages.unknown')],
        ].map(([k, lbl]) => (
          <TouchableOpacity
            key={k || 'all'}
            style={[
              s.chip,
              resultatFilter === k && {
                backgroundColor: k === 'rejets' ? colors.danger : colors.primary,
                borderColor: k === 'rejets' ? colors.danger : colors.primary,
              },
            ]}
            onPress={() => {
              setResultatFilter(k);
              setPage(1);
            }}
          >
            <Text style={[s.chipText, resultatFilter === k && s.chipTextActive]}>{lbl}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={s.subRow}>
<<<<<<< HEAD
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <TouchableOpacity
            style={[s.chip, retardOnly && { backgroundColor: colors.warning, borderColor: colors.warning }]}
            onPress={() => {
              setRetardOnly((v) => !v);
              setPage(1);
            }}
          >
            <Text style={[s.chipText, retardOnly && { color: '#fff' }]}>
              {t('pointages.lateOnly')} ({retardsCount})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.chip, viewMode === 'paired' && { backgroundColor: colors.teal, borderColor: colors.teal }]}
            onPress={() => {
              setViewMode('paired');
              setPage(1);
            }}
          >
            <Text style={[s.chipText, viewMode === 'paired' && { color: '#fff' }]}>
              Entrée / Sortie
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.chip, viewMode === 'raw' && { backgroundColor: colors.primary, borderColor: colors.primary }]}
            onPress={() => {
              setViewMode('raw');
              setPage(1);
            }}
          >
            <Text style={[s.chipText, viewMode === 'raw' && { color: '#fff' }]}>
              Flux brut
            </Text>
          </TouchableOpacity>
        </View>
        <Text style={s.muted}>{activeTotalCount}</Text>
=======
        <TouchableOpacity
          style={[s.chip, retardOnly && { backgroundColor: colors.warning, borderColor: colors.warning }]}
          onPress={() => {
            setRetardOnly((v) => !v);
            setPage(1);
          }}
        >
          <Text style={[s.chipText, retardOnly && { color: '#fff' }]}>
            {t('pointages.lateOnly')} ({retardsCount})
          </Text>
        </TouchableOpacity>
        <Text style={s.muted}>{filtered.length}</Text>
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
      </View>

      {hasServerPagination && (
        <View
          style={{
            backgroundColor: colors.accentSurface,
            borderColor: colors.border,
            borderWidth: 1,
            borderRadius: radius.sm,
            paddingHorizontal: 10,
            paddingVertical: 7,
            marginBottom: 8,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
          }}
        >
          <Text style={{ fontSize: 12, color: colors.text, fontWeight: '600' }}>
            {serverRangeStart}–{serverRangeEnd} / {totalServerPointages}
          </Text>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <TouchableOpacity
              disabled={!canPrevServerBatch || pointages.isFetching}
              onPress={() => {
                setServerSkip((prev) => Math.max(0, prev - serverLimit));
                setPage(1);
              }}
              style={[s.pageBtn, (!canPrevServerBatch || pointages.isFetching) && { opacity: 0.4 }]}
            >
              <Text style={s.chipText}>{t('pointages.batchPrev')}</Text>
<<<<<<< HEAD
=======
            </TouchableOpacity>
            <TouchableOpacity
              disabled={!canNextServerBatch || pointages.isFetching}
              onPress={() => {
                setServerSkip((prev) => prev + serverLimit);
                setPage(1);
              }}
              style={[s.pageBtn, (!canNextServerBatch || pointages.isFetching) && { opacity: 0.4 }]}
            >
              <Text style={s.chipText}>{t('pointages.batchNext')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      <FlatList
        data={visible}
        keyExtractor={(item, idx) => String(item.id || idx)}
        contentContainerStyle={{ paddingBottom: 32 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={pointages.isRefetching} onRefresh={pointages.refetch} />
        }
        ListEmptyComponent={<EmptyState message={t('pointages.noScans')} />}
        renderItem={({ item: pt, index }) => {
          const { date, time } = formatDateTime(pt.date || pt.date_heure || pt.horodatage || pt.cree_le);
          const empName = getEmpName(pt, index + 1);
          const entName = getEntName(pt);
          const serial = pt.serial_pointeuse || pt.pointeuse_serial || pt.pointeuse_nom;
          const isRetard = isPtRetard(pt);
          const isSortie = (pt.type_pointage || pt.type) === 'sortie';
          const resTone =
            pt.resultat === 'refuse' || pt.resultat === 'inconnu' ? 'danger' : isSortie ? 'neutral' : 'success';

          return (
            <TouchableOpacity onPress={() => setSelected(pt)}>
              <Card>
                <View style={s.cardRow}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.cardTitle}>{empName}</Text>
                    <Text style={s.muted}>
                      {date} à {time}
                    </Text>
                    <Text style={s.smallMuted}>
                      {[
                        METHODE_LABELS[String(pt.methode || 'biometrie').toLowerCase()] || pt.methode || 'Biométrie',
                        entName !== '—' ? entName : null,
                        serial,
                      ]
                        .filter(Boolean)
                        .join(' • ')}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4, flexShrink: 0, marginLeft: 8 }}>
                    <Badge
                      label={pt.resultat === 'inconnu' ? 'Inconnu' : pt.resultat === 'refuse' ? 'Refusé' : isSortie ? 'Sortie' : 'Entrée'}
                      tone={resTone}
                    />
                    <Badge
                      label={isRetard ? `Retard${pt.retard_minutes ? ` ${pt.retard_minutes}m` : ''}` : 'Normal'}
                      tone={isRetard ? 'warning' : 'neutral'}
                    />
                  </View>
                </View>
              </Card>
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
            </TouchableOpacity>
            <TouchableOpacity
              disabled={!canNextServerBatch || pointages.isFetching}
              onPress={() => {
                setServerSkip((prev) => prev + serverLimit);
                setPage(1);
              }}
              style={[s.pageBtn, (!canNextServerBatch || pointages.isFetching) && { opacity: 0.4 }]}
            >
              <Text style={s.chipText}>{t('pointages.batchNext')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {viewMode === 'paired' ? (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingBottom: 32 }}
          refreshControl={
            <RefreshControl refreshing={pointages.isRefetching} onRefresh={pointages.refetch} />
          }
        >
          <PairedPointagesTable
            sessions={visiblePaired}
            showEmployee={!employeeSelf}
            sortKey={sortKey}
            sortDir={sortDir}
            onSortChange={handleSortChange}
            onSelectSession={setSelectedSession}
            emptyMessage={t('pointages.noScans')}
          />
          {totalPages > 1 && (
            <View style={s.pager}>
              <TouchableOpacity
                disabled={safePage <= 1}
                onPress={() => setPage((p) => Math.max(1, p - 1))}
                style={[s.pageBtn, safePage <= 1 && { opacity: 0.4 }]}
              >
                <Text style={s.chipText}>← Précédent</Text>
              </TouchableOpacity>
              <Text style={s.muted}>
                Page {safePage} / {totalPages}
              </Text>
              <TouchableOpacity
                disabled={safePage >= totalPages}
                onPress={() => setPage((p) => Math.min(totalPages, p + 1))}
                style={[s.pageBtn, safePage >= totalPages && { opacity: 0.4 }]}
              >
                <Text style={s.chipText}>Suivant →</Text>
              </TouchableOpacity>
            </View>
          )}
        </ScrollView>
      ) : (
        <FlatList
          data={visible}
          keyExtractor={(item, idx) => String(item.id || idx)}
          contentContainerStyle={{ paddingBottom: 32 }}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl refreshing={pointages.isRefetching} onRefresh={pointages.refetch} />
          }
          ListEmptyComponent={<EmptyState message={t('pointages.noScans')} />}
          renderItem={({ item: pt, index }) => {
            const { date, time } = formatDateTime(pt.date || pt.date_heure || pt.horodatage || pt.cree_le);
            const empName = getEmpName(pt, index + 1);
            const entName = getEntName(pt);
            const serial = pt.serial_pointeuse || pt.pointeuse_serial || pt.pointeuse_nom;
            const isRetard = isPtRetard(pt);
            const isSortie = (pt.type_pointage || pt.type) === 'sortie';
            const resTone =
              pt.resultat === 'refuse' || pt.resultat === 'inconnu' ? 'danger' : isSortie ? 'neutral' : 'success';

            return (
              <TouchableOpacity onPress={() => setSelected(pt)}>
                <Card>
                  <View style={s.cardRow}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={s.cardTitle}>{empName}</Text>
                      <Text style={s.muted}>
                        {date} à {time}
                      </Text>
                      <Text style={s.smallMuted}>
                        {[
                          METHODE_LABELS[String(pt.methode || 'biometrie').toLowerCase()] || pt.methode || 'Biométrie',
                          entName !== '—' ? entName : null,
                          serial,
                        ]
                          .filter(Boolean)
                          .join(' • ')}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 4, flexShrink: 0, marginLeft: 8 }}>
                      <Badge
                        label={pt.resultat === 'inconnu' ? 'Inconnu' : pt.resultat === 'refuse' ? 'Refusé' : isSortie ? 'Sortie' : 'Entrée'}
                        tone={resTone}
                      />
                      <Badge
                        label={isRetard ? `Retard${pt.retard_minutes ? ` ${pt.retard_minutes}m` : ''}` : 'Normal'}
                        tone={isRetard ? 'warning' : 'neutral'}
                      />
                    </View>
                  </View>
                </Card>
              </TouchableOpacity>
            );
          }}
          ListFooterComponent={
            totalPages > 1 ? (
              <View style={s.pager}>
                <TouchableOpacity
                  disabled={safePage <= 1}
                  onPress={() => setPage((p) => Math.max(1, p - 1))}
                  style={[s.pageBtn, safePage <= 1 && { opacity: 0.4 }]}
                >
                  <Text style={s.chipText}>← Précédent</Text>
                </TouchableOpacity>
                <Text style={s.muted}>
                  Page {safePage} / {totalPages}
                </Text>
                <TouchableOpacity
                  disabled={safePage >= totalPages}
                  onPress={() => setPage((p) => Math.min(totalPages, p + 1))}
                  style={[s.pageBtn, safePage >= totalPages && { opacity: 0.4 }]}
                >
                  <Text style={s.chipText}>Suivant →</Text>
                </TouchableOpacity>
              </View>
            ) : null
          }
        />
      )}

      <Modal visible={!!selectedSession} animationType="slide" transparent onRequestClose={() => setSelectedSession(null)}>
        <View style={s.modalBackdrop}>
          <View style={s.modalSheet}>
            {selectedSession && (
              <>
                <Text style={s.modalTitle}>Détail présence</Text>
                <Text style={s.detailLine}>Date : {selectedSession.dateKey}</Text>
                <Text style={s.detailLine}>Employé : {selectedSession.empName}</Text>
                <Text style={s.detailLine}>Entrée : {selectedSession.entreeTime}</Text>
                <Text style={s.detailLine}>
                  Sortie : {selectedSession.sortiePt ? selectedSession.sortieTime : 'En attente de sortie'}
                </Text>
                {!!selectedSession.durationLabel && (
                  <Text style={s.detailLine}>Durée : {selectedSession.durationLabel}</Text>
                )}
                {selectedSession.totalPassagesDay > 1 && (
                  <Text style={s.detailLine}>
                    Passage : #{selectedSession.passageIndex} / {selectedSession.totalPassagesDay}
                  </Text>
                )}
                <Text style={s.detailLine}>
                  Statut :{' '}
                  {selectedSession.rejected
                    ? selectedSession.resultat === 'inconnu'
                      ? 'Inconnu'
                      : 'Refusé'
                    : selectedSession.isRetard
                      ? `En retard${selectedSession.retardMinutes ? ` (${selectedSession.retardMinutes} min)` : ''}`
                      : selectedSession.sortiePt
                        ? 'Présent'
                        : 'En cours'}
                </Text>
                <Text style={s.detailLine}>Site / Pointeuse : {selectedSession.siteNom !== '—' ? selectedSession.siteNom : selectedSession.pointeuse}</Text>
                <Button title="Fermer" onPress={() => setSelectedSession(null)} style={{ marginTop: 16 }} />
              </>
            )}
          </View>
        </View>
      </Modal>

      <Modal visible={!!selected} animationType="slide" transparent onRequestClose={() => setSelected(null)}>
        <View style={s.modalBackdrop}>
          <View style={s.modalSheet}>
            {selected && (
              <>
                <Text style={s.modalTitle}>Détail du pointage</Text>
                <Text style={s.detailLine}>Employé : {getEmpName(selected)}</Text>
                <Text style={s.detailLine}>
                  Date / Heure :{' '}
                  {(() => {
                    const dt = formatDateTime(selected.date || selected.date_heure || selected.horodatage || selected.cree_le);
                    return `${dt.date} ${dt.time}`;
                  })()}
                </Text>
                <Text style={s.detailLine}>Résultat : {selected.resultat || 'accepte'}</Text>
                <Text style={s.detailLine}>
                  Type : {(selected.type_pointage || selected.type) === 'sortie' ? 'Sortie' : 'Entrée'}
                </Text>
                <Text style={s.detailLine}>
                  Statut :{' '}
                  {isPtRetard(selected)
                    ? `En retard${selected.retard_minutes ? ` (${selected.retard_minutes} min)` : ''}`
                    : selected.statut_presence || 'Normal'}
                </Text>
                <Text style={s.detailLine}>Entreprise : {getEntName(selected)}</Text>
                <Text style={s.detailLine}>
                  Pointeuse : {selected.serial_pointeuse || selected.pointeuse_nom || selected.pointeuse_serial || '—'}
                </Text>
                <Button title="Fermer" onPress={() => setSelected(null)} style={{ marginTop: 16 }} />
              </>
            )}
          </View>
        </View>
      </Modal>

      <Modal
        visible={resetModalOpen && isSuperAdmin && !!entrepriseId}
        animationType="slide"
        transparent
        onRequestClose={() => setResetModalOpen(false)}
      >
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={s.modalBackdrop}>
            <View style={s.modalSheet}>
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 12 }}>
                <Text style={[s.modalTitle, { color: colors.danger }]}>
                  Réinitialiser les pointages de test
                </Text>
                <Text style={{ fontSize: 13, color: colors.text, marginBottom: 12, lineHeight: 19 }}>
                  Entreprise : {entMap[String(entrepriseId)] || `#${entrepriseId}`}. Les sites, départements, employés, horaires, pointeuses BIOS et empreintes enrôlées sont conservés.
                </Text>

                <Text style={s.resetLabel}>Pointeuse ciblée</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.horizList}>
                  {entPointeuses.map((p) => {
                    const key = getPointeuseKey(p);
                    const serial = getPointeuseSerial(p);
                    const active = resetTarget === key;
                    return (
                      <TouchableOpacity
                        key={key}
                        style={[s.chip, active && s.chipActive]}
                        onPress={() => handleSelectResetTarget(key)}
                      >
                        <Text style={[s.chipText, active && s.chipTextActive]}>
                          {p.nom || serial}{serial ? ` (${serial})` : ''}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                  <TouchableOpacity
                    style={[
                      s.chip,
                      isResetAllTargets && { backgroundColor: colors.danger, borderColor: colors.danger },
                    ]}
                    onPress={() => handleSelectResetTarget('__ALL__')}
                  >
                    <Text style={[s.chipText, isResetAllTargets && s.chipTextActive]}>
                      ⚠️ Toute l&apos;entreprise ({entPointeuses.length})
                    </Text>
                  </TouchableOpacity>
                </ScrollView>

                <Text style={s.resetLabel}>Période à effacer</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.horizList}>
                  {[
                    ['all', "Tout l'historique"],
                    ['today', "Aujourd'hui"],
                    ['custom', 'À partir du...'],
                  ].map(([k, lbl]) => (
                    <TouchableOpacity
                      key={k}
                      style={[s.chip, resetPeriodMode === k && s.chipActive]}
                      onPress={() => setResetPeriodMode(k)}
                    >
                      <Text style={[s.chipText, resetPeriodMode === k && s.chipTextActive]}>{lbl}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
                {resetPeriodMode === 'custom' && (
                  <TextInput
                    style={s.input}
                    placeholder="Date début (AAAA-MM-JJ)"
                    placeholderTextColor={colors.textMuted}
                    value={resetDepuisDate}
                    onChangeText={setResetDepuisDate}
                  />
                )}

                {entPointeuses.length > 1 && isResetAllTargets && resetPeriodMode === 'all' && (
                  <View style={s.warnNoticeBox}>
                    <Text style={s.warnNoticeText}>
                      ⚠️ Cette entreprise a {entPointeuses.length} pointeuses. En laissant « Toute l&apos;entreprise », les anciennes pointeuses seront aussi effacées. Sélectionnez uniquement la nouvelle pointeuse pour les préserver.
                    </Text>
                  </View>
                )}

                {!!selectedResetPointeuse && (
                  <View style={s.safeNoticeBox}>
                    <Text style={s.safeNoticeText}>
                      ✓ Seuls les pointages/logs de {selectedResetPointeuse.nom || selectedResetSerial}{selectedResetSerial ? ` (${selectedResetSerial})` : ''} seront effacés. Les autres pointeuses restent intactes.
                    </Text>
                  </View>
                )}

                <View style={s.switchRow}>
                  <Text style={s.switchLabel}>Effacer les présences calculées / justifications</Text>
                  <Switch
                    value={resetIncludePresences}
                    onValueChange={setResetIncludePresences}
                    trackColor={{ false: colors.border, true: colors.primary }}
                    thumbColor={colors.card}
                  />
                </View>
                <View style={s.switchRow}>
                  <Text style={s.switchLabel}>Effacer les rejets / empreintes inconnues</Text>
                  <Switch
                    value={resetIncludeLogs}
                    onValueChange={setResetIncludeLogs}
                    trackColor={{ false: colors.border, true: colors.primary }}
                    thumbColor={colors.card}
                  />
                </View>
                <View style={s.switchRow}>
                  <Text style={s.switchLabel}>Effacer les tâches locales de test</Text>
                  <Switch
                    value={resetIncludeTasks}
                    onValueChange={setResetIncludeTasks}
                    trackColor={{ false: colors.border, true: colors.primary }}
                    thumbColor={colors.card}
                  />
                </View>

                <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textMuted, marginTop: 8, marginBottom: 4 }}>
                  Tapez REINITIALISER pour confirmer
                </Text>
                <TextInput
                  style={s.input}
                  placeholder="REINITIALISER"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="characters"
                  value={resetConfirmText}
                  onChangeText={setResetConfirmText}
                />
                <Button
                  title="Confirmer la remise à zéro"
                  loading={resetMutation.isPending}
                  disabled={
                    resetConfirmText.trim().toUpperCase() !== 'REINITIALISER' ||
                    (!resetTarget && entPointeuses.length > 0)
                  }
                  style={{
                    backgroundColor:
                      resetConfirmText.trim().toUpperCase() === 'REINITIALISER' &&
                      (Boolean(resetTarget) || entPointeuses.length === 0)
                        ? colors.danger
                        : colors.border,
                    marginTop: 4,
                  }}
                  onPress={() => {
                    const resolvedDepuis =
                      resetPeriodMode === 'today'
                        ? new Date().toISOString().slice(0, 10)
                        : resetPeriodMode === 'custom'
                          ? resetDepuisDate.trim()
                          : '';
                    if (resetPeriodMode === 'custom' && !/^\d{4}-\d{2}-\d{2}$/.test(resolvedDepuis)) {
                      return Alert.alert('Erreur', 'Format de date attendu : AAAA-MM-JJ');
                    }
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
                />
                <TouchableOpacity
                  style={{ padding: 12, alignItems: 'center' }}
                  onPress={() => setResetModalOpen(false)}
                >
                  <Text style={{ color: colors.textMuted, fontWeight: '700' }}>Annuler</Text>
                </TouchableOpacity>
              </ScrollView>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const makeSForTheme = () => StyleSheet.create({
  container: { flex: 1, padding: spacing.md, backgroundColor: colors.background },
  exportRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  exportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  exportText: { fontWeight: '600', color: colors.text, fontSize: 13 },
  input: {
    backgroundColor: colors.card,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 10,
    marginBottom: 8,
  },
  dateFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  filterBtn: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  filterBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
  },
  clearDateBtn: {
    padding: 8,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  horizList: { marginBottom: 8, flexGrow: 0 },
  resRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.text },
  chipTextActive: { color: '#fff' },
  subRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 10 },
  cardRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  muted: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  smallMuted: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  pager: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingVertical: 12 },
  pageBtn: { paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.card, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  modalSheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: Platform.OS === 'android' ? 28 : 20,
  },
  modalTitle: { fontSize: 20, fontWeight: '700', color: colors.primary, marginBottom: 12 },
  detailLine: { fontSize: 14, color: colors.text, marginBottom: 6 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 6,
  },
  switchLabel: { flex: 1, minWidth: 0, fontSize: 13, color: colors.text },
  resetLabel: { fontSize: 12, fontWeight: '700', color: colors.textMuted, marginBottom: 6 },
  warnNoticeBox: {
    padding: 10,
    borderRadius: 8,
    backgroundColor: colors.warningSoft,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    marginBottom: 10,
  },
  warnNoticeText: { fontSize: 12, color: colors.warningText, lineHeight: 17 },
  safeNoticeBox: {
    padding: 10,
    borderRadius: 8,
    backgroundColor: colors.successSoft,
    borderWidth: 1,
    borderColor: colors.successBorder,
    marginBottom: 10,
  },
  safeNoticeText: { fontSize: 12, color: colors.successText, lineHeight: 17, fontWeight: '600' },
});
