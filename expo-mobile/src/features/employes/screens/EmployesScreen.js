import React, { useState, useEffect, useRef, useMemo } from 'react';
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
  Share,
} from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { employesApi } from '../api';
import { pointeusesApi } from '../../pointeuses/api';
import { utilisateursApi } from '../../utilisateurs/api';
import { useEntreprisesWithModules } from '../../entreprises/hooks';
import { useAuth } from '../../../hooks/useAuth';
import { useScope as useAuthScope } from '../../../hooks/useScope';
import { usePermission } from '../../../hooks/usePermission';
import { useModule } from '../../../hooks/useModule';
import { ROLES } from '../../../config/roles';
import { ACCESS, isAllowed } from '../../../config/access';
import { PERMISSIONS, NIVEAU } from '../../../config/permissions';
import { normalizeModuleCode } from '../../../modules/registry';
import {
  generateTempPassword,
  resolveEmployeeLoginEmail,
  getEmployeeLoginPreview,
  getSavedEmployeeCredentials,
  saveEmployeeCredential,
  saveEmployeeCredentialsBatch,
} from '../../../utils/employeeAccount';
import { useScope, useResolvedEntId, sortByLatest, pickLatestId } from '../../../context/ScopeContext';
import ModuleScopeBar from '../../../components/ModuleScopeBar';
import SearchableEnterpriseSelect from '../../../components/ui/SearchableEnterpriseSelect';
import CalendarPickerModal from '../../../components/ui/CalendarPickerModal';
import Card from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import Button from '../../../components/ui/Button';
import { Loading, EmptyState, ErrorState } from '../../../components/feedback/States';
import { notify, markLocalEntityMutation } from '../../../utils/notifyBus';
import { isTerminalOnline } from '../../../utils/terminalUtils';
import { exportToCSV, exportToPDF, printTableDocument } from '../../../utils/exportReports';
import { colors } from '../../../theme/colors';
import { spacing, radius } from '../../../theme/spacing';
import {
  REMUN_MODES,
  formatCurrency,
  getRemunModeMeta,
  resolveEmployeePayroll,
  generateCompanyMatricule,
  computeHoraireMetrics,
} from '../../../utils/payrollCalc';
import {
  getLocalPayrollMap,
  saveEmployeeLocalPayroll,
  getLocalHoraireScopeMap,
  saveHoraireLocalScope,
  enrichHorairesWithLocalScope,
  getEnterpriseRhSettings,
} from '../../../utils/payrollStore';
import {
  pickAndParseSpreadsheet,
  parseSpreadsheetText,
  downloadEmployeeTemplateXlsx,
  MAX_IMPORT_ROWS,
} from '../../../utils/spreadsheetImport';
import { useThemeStyles } from '../../../theme/useThemeStyles';

const FINGER_SLOTS = [
  { num: 1, label: 'Empreinte 1 — Principale', hint: 'Doigt principal (ex: index droit)' },
  { num: 2, label: 'Empreinte 2 — Secours 1', hint: 'Doigt de secours' },
  { num: 3, label: 'Empreinte 3 — Secours 2', hint: 'Doigt de secours' },
  { num: 4, label: 'Empreinte 4 — Secours 3', hint: 'Doigt de secours' },
  { num: 5, label: 'Empreinte 5 — Secours 4', hint: 'Doigt de secours' },
];

const WEEK_DAYS = [
  { num: '1', label: 'Lun' },
  { num: '2', label: 'Mar' },
  { num: '3', label: 'Mer' },
  { num: '4', label: 'Jeu' },
  { num: '5', label: 'Ven' },
  { num: '6', label: 'Sam' },
  { num: '7', label: 'Dim' },
];

const CONTRAT_TYPES = ['CDI', 'CDD', 'Stage', 'Intérim', 'Prestataire'];

function isEmpArchived(emp) {
  return Boolean(
    emp?.actif === false ||
      emp?.archive === true ||
      emp?.archived === true ||
      emp?.statut === 'inactif' ||
      emp?.statut === 'archive'
  );
}

function isOvernightHoraire(startStr, endStr) {
  if (!startStr || !endStr) return false;
  const [sh, sm] = String(startStr).split(':').map(Number);
  const [eh, em] = String(endStr).split(':').map(Number);
  if (!Number.isFinite(sh) || !Number.isFinite(eh)) return false;
  return eh * 60 + (em || 0) <= sh * 60 + (sm || 0);
}

function findMatchingHoraire(list = [], siteId, deptId, deptNom = '') {
  if (!Array.isArray(list) || list.length === 0) return { horaire: null, reason: '' };
  const sorted = sortByLatest(list);
  if (deptId) {
    const exactDept = sorted.find(
      (h) => String(h.departement_id ?? h.dept_id ?? h.departement?.id ?? '') === String(deptId)
    );
    if (exactDept) return { horaire: exactDept, reason: 'dept' };
    if (deptNom) {
      const normDept = String(deptNom).trim().toLowerCase();
      const byName = sorted.find((h) => {
        const hDeptNom = h.departement_nom ?? h.departement?.nom ?? '';
        const hSiteId = h.site_id ?? h.site?.id ?? '';
        return (
          hDeptNom &&
          String(hDeptNom).trim().toLowerCase() === normDept &&
          (!siteId || !hSiteId || String(hSiteId) === String(siteId))
        );
      });
      if (byName) return { horaire: byName, reason: 'dept' };
    }
  }
  if (siteId) {
    const exactSite = sorted.find(
      (h) =>
        String(h.site_id ?? h.site?.id ?? '') === String(siteId) &&
        !(h.departement_id ?? h.dept_id ?? h.departement?.id)
    );
    if (exactSite) return { horaire: exactSite, reason: 'site' };
  }
  return { horaire: null, reason: '' };
}

<<<<<<< HEAD
export default function EmployesScreen({ sectionMode = 'all', onNavigateAdmin }) {
=======
export default function EmployesScreen({ sectionMode = 'all' }) {
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
  const s = useThemeStyles(makeSForTheme);

  const qc = useQueryClient();
  const authCtx = useAuth();
  const { user } = authCtx;
  const isGlobal = [ROLES.SUPERADMIN, ROLES.TECHNICIEN].includes(user?.role);
  const { siteIds, isRestrictedToSites } = useAuthScope();
  const allowedSiteSet = useMemo(
    () => (isRestrictedToSites && Array.isArray(siteIds) ? new Set(siteIds.map(String)) : null),
    [isRestrictedToSites, siteIds]
  );
  const { selectedSiteId, selectedDeptId, selectEntreprise } = useScope();

  const canReadEmployes = usePermission(PERMISSIONS.GERER_EMPLOYES, NIVEAU.LECTURE);
  const canWriteEmployes = usePermission(PERMISSIONS.GERER_EMPLOYES, NIVEAU.ECRITURE);
  const canReadHoraires = usePermission(PERMISSIONS.GERER_HORAIRES, NIVEAU.LECTURE);
  const canWriteHoraires = usePermission(PERMISSIONS.GERER_HORAIRES, NIVEAU.ECRITURE);
  const canWriteJoursFeries = usePermission(PERMISSIONS.GERER_JOURS_FERIES, NIVEAU.ECRITURE);
  const canUseBiometrie = useModule('biometrie');
  const canCreateAccount = isAllowed(ACCESS.creerUtilisateur, authCtx);

  const isHrEmployes = sectionMode === 'hr_employes';
  const isHrHoraires = sectionMode === 'hr_horaires';
  const isBioEnroll = sectionMode === 'biometrie_enroll';

  const allowedSubTabs = [
    !isHrHoraires && canReadEmployes && ['employes', 'Employés'],
    !isHrEmployes && !isBioEnroll && canReadHoraires && ['horaires', 'Horaires'],
    !isHrEmployes &&
      !isBioEnroll &&
      (canReadEmployes || canReadHoraires || canWriteJoursFeries) && ['feries', 'Jours fériés'],
  ].filter(Boolean);

  const [subTab, setSubTab] = useState(allowedSubTabs[0]?.[0] || 'employes');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState(null);
  const [editingHoraire, setEditingHoraire] = useState(null);
  const [enrolEmp, setEnrolEmp] = useState(null);
  const [selectedSerial, setSelectedSerial] = useState(null);
  const [enrolInfo, setEnrolInfo] = useState(null);
  const [bioFilter, setBioFilter] = useState('all');
  const [hrFilter, setHrFilter] = useState('all');
  const [empFpOverrides, setEmpFpOverrides] = useState({});

  const [bulkMode, setBulkMode] = useState(false);
  const [selectedEmpIds, setSelectedEmpIds] = useState([]);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkActionTab, setBulkActionTab] = useState('horaire');
  const [bulkHoraireId, setBulkHoraireId] = useState('');
  const [bulkSiteId, setBulkSiteId] = useState('');
  const [bulkDeptId, setBulkDeptId] = useState('');
  const [bulkContrat, setBulkContrat] = useState('CDI');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkProgress, setBulkProgress] = useState('');

  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importEntId, setImportEntId] = useState('');
  const [importSiteId, setImportSiteId] = useState('');
  const [importDeptId, setImportDeptId] = useState('');
  const [importHoraireId, setImportHoraireId] = useState('');
  const [importRows, setImportRows] = useState([]);
  const [importSourceLabel, setImportSourceLabel] = useState('');
  const [importPasteOpen, setImportPasteOpen] = useState(false);
  const [importPasteText, setImportPasteText] = useState('');
  const [importBusy, setImportBusy] = useState(false);
  const [importStatusMsg, setImportStatusMsg] = useState('');
  const [importErr, setImportErr] = useState('');

  const [applyHoraireExisting, setApplyHoraireExisting] = useState(false);

  const [nom, setNom] = useState('');
  const [prenom, setPrenom] = useState('');
  const [matricule, setMatricule] = useState('');
  const [poste, setPoste] = useState('');
  const [telephone, setTelephone] = useState('');
  const [email, setEmail] = useState('');
  const [dateEmbauche, setDateEmbauche] = useState('');
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [typeContrat, setTypeContrat] = useState('');
  const [entrepriseId, setEntrepriseId] = useState('');
  const [siteId, setSiteId] = useState('');
  const [siteAutoInit, setSiteAutoInit] = useState(false);
  const [deptId, setDeptId] = useState('');
  const [horaireId, setHoraireId] = useState('');
  const [autoMatchedHoraireId, setAutoMatchedHoraireId] = useState('');
  const [autoMatchKind, setAutoMatchKind] = useState('');
  const [modeRemun, setModeRemun] = useState('');
  const [salaireBase, setSalaireBase] = useState('');
  const [penaliteRetard, setPenaliteRetard] = useState('');
  const [accountPassword, setAccountPassword] = useState(() => generateTempPassword());
  const [createdCredsModal, setCreatedCredsModal] = useState(null);
  const [savedCredsMap, setSavedCredsMap] = useState({});
  const [credsDirectoryOpen, setCredsDirectoryOpen] = useState(false);
  const [credsSearch, setCredsSearch] = useState('');
  const [credsDirCopiedId, setCredsDirCopiedId] = useState('');
  const [resettingCredEmpId, setResettingCredEmpId] = useState('');

  const [localPayrollMap, setLocalPayrollMap] = useState({});
  const [localHoraireScopeMap, setLocalHoraireScopeMap] = useState({});
  const [taskEmp, setTaskEmp] = useState(null);
  const [taskTitre, setTaskTitre] = useState('');
  const [taskQuantite, setTaskQuantite] = useState('1');
  const [taskDate, setTaskDate] = useState(() => new Date().toISOString().slice(0, 10));

  const [horaireModalEntId, setHoraireModalEntId] = useState('');
  const [horaireSiteId, setHoraireSiteId] = useState('');
  const [horaireDeptId, setHoraireDeptId] = useState('');
  const [horaireNom, setHoraireNom] = useState('');
  const [heureDebut, setHeureDebut] = useState('08:00');
  const [heureFin, setHeureFin] = useState('17:00');
  const [pauseDebut, setPauseDebut] = useState('12:00');
  const [pauseFin, setPauseFin] = useState('13:00');
  const [selectedDays, setSelectedDays] = useState(['1', '2', '3', '4', '5']);
  const [tolerance, setTolerance] = useState('15');
  const [horaireDateDebut, setHoraireDateDebut] = useState('');
  const [horaireDateFin, setHoraireDateFin] = useState('');

  const [ferieNom, setFerieNom] = useState('');
  const [ferieDate, setFerieDate] = useState('');

  const entreprises = useEntreprisesWithModules();
  const rawEntList = entreprises.data || [];
  const entList = isBioEnroll
    ? rawEntList.filter((e) => (e.modules_actifs || []).includes('biometrie'))
    : rawEntList;
  const filterEntrepriseId = useResolvedEntId(entList, { allowAll: !isBioEnroll });
  const activeEntrepriseForHoraires =
    useResolvedEntId(entList, { allowAll: false }) ||
    (user?.entreprise_id ? String(user.entreprise_id) : '');

  useEffect(() => {
    const valid = [
      !isHrHoraires && canReadEmployes && 'employes',
      !isHrEmployes && !isBioEnroll && canReadHoraires && 'horaires',
      !isHrEmployes && !isBioEnroll && (canReadEmployes || canReadHoraires || canWriteJoursFeries) && 'feries',
    ].filter(Boolean);
    if (valid.length > 0 && !valid.includes(subTab)) {
      setSubTab(valid[0]);
    }
  }, [canReadEmployes, canReadHoraires, canWriteJoursFeries, subTab, isHrHoraires, isHrEmployes, isBioEnroll]);

  useEffect(() => {
    let mounted = true;
    Promise.all([
      getLocalPayrollMap(),
      getLocalHoraireScopeMap(),
      getSavedEmployeeCredentials(),
    ]).then(([map, horaireScope, credsMap]) => {
      if (!mounted) return;
      setLocalPayrollMap(map || {});
      setLocalHoraireScopeMap(horaireScope || {});
      setSavedCredsMap(credsMap || {});
    });
    return () => {
      mounted = false;
    };
  }, []);

  const serverTasksQuery = useQuery({
    queryKey: ['emp-tasks', filterEntrepriseId],
    queryFn: () => employesApi.listTasks({ entreprise_id: filterEntrepriseId || undefined }),
    enabled: canReadEmployes && !isBioEnroll,
    retry: false,
  });
  const tasksList = useMemo(() => serverTasksQuery.data || [], [serverTasksQuery.data]);

  const taskEmpDetailQuery = useQuery({
    queryKey: ['emp-tasks-detail', taskEmp?.id],
    queryFn: () => employesApi.listEmployeeTasks(taskEmp.id),
    enabled: Boolean(taskEmp?.id),
    retry: false,
  });

  const createTaskMutation = useMutation({
    mutationFn: ({ employeId, payload }) => employesApi.createTask(employeId, payload),
    onSuccess: () => {
      setTaskTitre('');
      setTaskQuantite('1');
      qc.invalidateQueries({ queryKey: ['emp-tasks'] });
      qc.invalidateQueries({ queryKey: ['emp-tasks-detail', taskEmp?.id] });
      qc.invalidateQueries({ queryKey: ['rapports-tasks'] });
    },
    onError: (e) => {
      Alert.alert('Erreur', e.message || 'Impossible d’enregistrer la tâche');
    },
  });

  const deleteTaskMutation = useMutation({
    mutationFn: ({ employeId, taskId }) => employesApi.deleteTask(employeId, taskId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['emp-tasks'] });
      qc.invalidateQueries({ queryKey: ['emp-tasks-detail', taskEmp?.id] });
      qc.invalidateQueries({ queryKey: ['rapports-tasks'] });
    },
    onError: (e) => {
      Alert.alert('Erreur', e.message || 'Impossible de supprimer la tâche');
    },
  });

  const sitesForForm = useQuery({
    queryKey: ['emp-form-sites', entrepriseId],
    queryFn: () => pointeusesApi.sitesForEntreprise(entrepriseId),
    enabled: !!entrepriseId,
  });

  const deptsForForm = useQuery({
    queryKey: ['emp-form-depts', siteId],
    queryFn: () => pointeusesApi.departementsForSite(siteId),
    enabled: !!siteId,
  });

  const horaireEntTarget = horaireModalEntId || activeEntrepriseForHoraires;
  const sitesForHoraireForm = useQuery({
    queryKey: ['horaire-form-sites', horaireEntTarget],
    queryFn: () => pointeusesApi.sitesForEntreprise(horaireEntTarget),
    enabled: !!horaireEntTarget,
  });

  const deptsForHoraireForm = useQuery({
    queryKey: ['horaire-form-depts', horaireSiteId],
    queryFn: () => pointeusesApi.departementsForSite(horaireSiteId),
    enabled: !!horaireSiteId,
  });

  const deptsForEnt = useQuery({
    queryKey: ['horaire-ent-depts', activeEntrepriseForHoraires],
    queryFn: () => pointeusesApi.departementsForEntreprise(activeEntrepriseForHoraires),
    enabled: subTab === 'horaires' && Boolean(activeEntrepriseForHoraires),
  });

  const employes = useQuery({
    queryKey: ['employes', filterEntrepriseId, hrFilter === 'archived' ? 'tous' : 'actif'],
    queryFn: () =>
      employesApi.list({
        entreprise_id: filterEntrepriseId || undefined,
        statut: hrFilter === 'archived' ? 'tous' : undefined,
        limit: 500,
      }),
    enabled: canReadEmployes,
  });

  const bulkEntTarget = filterEntrepriseId || activeEntrepriseForHoraires || '';
  const sitesForBulk = useQuery({
    queryKey: ['bulk-sites', bulkEntTarget],
    queryFn: () => pointeusesApi.sitesForEntreprise(bulkEntTarget),
    enabled: bulkModalOpen && Boolean(bulkEntTarget),
  });
  const deptsForBulk = useQuery({
    queryKey: ['bulk-depts', bulkSiteId],
    queryFn: () => pointeusesApi.departementsForSite(bulkSiteId),
    enabled: bulkModalOpen && Boolean(bulkSiteId),
  });
  const horairesForBulk = useQuery({
    queryKey: ['horaires', bulkEntTarget],
    queryFn: () => employesApi.horaires({ entreprise_id: bulkEntTarget }),
    enabled: (bulkModalOpen || subTab === 'employes') && Boolean(bulkEntTarget),
  });

  const sitesForImport = useQuery({
    queryKey: ['import-sites', importEntId],
    queryFn: () => pointeusesApi.sitesForEntreprise(importEntId),
    enabled: importModalOpen && Boolean(importEntId),
  });
  const deptsForImportSite = useQuery({
    queryKey: ['import-site-depts', importSiteId],
    queryFn: () => pointeusesApi.departementsForSite(importSiteId),
    enabled: importModalOpen && Boolean(importSiteId),
  });
  const deptsForImportEnt = useQuery({
    queryKey: ['import-ent-depts', importEntId],
    queryFn: () => pointeusesApi.departementsForEntreprise(importEntId),
    enabled: importModalOpen && Boolean(importEntId),
  });
  const horairesForImport = useQuery({
    queryKey: ['horaires', importEntId],
    queryFn: () => employesApi.horaires({ entreprise_id: importEntId }),
    enabled: importModalOpen && Boolean(importEntId),
  });

  const horairesForForm = useQuery({
    queryKey: ['horaires', entrepriseId || activeEntrepriseForHoraires],
    queryFn: () =>
      employesApi.horaires({
        entreprise_id: entrepriseId || activeEntrepriseForHoraires,
      }),
    enabled: canReadHoraires && Boolean(entrepriseId || activeEntrepriseForHoraires),
  });

  const horairesList = useQuery({
    queryKey: ['horaires', activeEntrepriseForHoraires],
    queryFn: () => employesApi.horaires({ entreprise_id: activeEntrepriseForHoraires }),
    enabled: canReadHoraires && subTab === 'horaires' && Boolean(activeEntrepriseForHoraires),
  });

  const feries = useQuery({
    queryKey: ['jours-feries', activeEntrepriseForHoraires],
    queryFn: async () => {
      try {
        return await employesApi.joursFeries({
          entreprise_id: activeEntrepriseForHoraires || undefined,
        });
      } catch (e) {
        if (e.status === 404) return { unavailable: true, items: [] };
        throw e;
      }
    },
    enabled: subTab === 'feries',
    retry: false,
  });

  const pointeuses = useQuery({
    queryKey: ['pointeuses-for-enrol', enrolEmp?.entreprise_id],
    queryFn: () =>
      pointeusesApi.list(
        enrolEmp?.entreprise_id ? { entreprise_id: enrolEmp.entreprise_id } : {}
      ),
    enabled: !!enrolEmp,
  });

  const empreintesQuery = useQuery({
    queryKey: ['empreintes', enrolEmp?.id],
    queryFn: () => employesApi.empreintes(enrolEmp.id),
    enabled: !!enrolEmp,
  });

  const enrolId = enrolInfo?.enrollment_id;
  const enrolStatusQuery = useQuery({
    queryKey: ['enrollment-status', enrolId],
    queryFn: () => employesApi.getEnrollmentStatus(enrolId),
    enabled: Boolean(enrolEmp && enrolId),
    refetchInterval: (query) => {
      const st = query.state.data?.status;
      return !st || st === 'pending' ? 2500 : false;
    },
  });

  const liveEnrol = enrolStatusQuery.data;
  const liveEnrolStatus = liveEnrol?.status || (enrolId ? 'pending' : null);
  const lastEnrolNotifRef = useRef('');

  useEffect(() => {
    if (enrolEmp?.id && Array.isArray(empreintesQuery.data)) {
      setEmpFpOverrides((prev) => ({
        ...prev,
        [String(enrolEmp.id)]: empreintesQuery.data.length,
      }));
    }
  }, [enrolEmp?.id, empreintesQuery.data]);

  useEffect(() => {
    if (!enrolId || !liveEnrolStatus || liveEnrolStatus === 'pending') return;
    const key = `${enrolId}:${liveEnrolStatus}`;
    if (lastEnrolNotifRef.current === key) return;
    lastEnrolNotifRef.current = key;
    const empLabel = [enrolEmp?.prenom, enrolEmp?.nom].filter(Boolean).join(' ') || `Employé #${enrolEmp?.id || ''}`;
    if (liveEnrolStatus === 'done') {
      if (enrolEmp?.id) {
        qc.invalidateQueries({ queryKey: ['empreintes', enrolEmp.id] });
        qc.invalidateQueries({ queryKey: ['employes'] });
        markLocalEntityMutation('enrolement', enrolEmp.id);
      }
      notify({
        nature: 'enrolement',
        tone: 'success',
        title: 'Enrôlement biométrique réussi',
        message: `${empLabel} • Empreinte #${liveEnrol?.finger_id ?? enrolInfo?.finger_id ?? '?'}`,
      });
    } else if (liveEnrolStatus === 'failed' || liveEnrolStatus === 'expired') {
      notify({
        nature: 'enrolement',
        tone: 'error',
        title: liveEnrolStatus === 'expired' ? 'Enrôlement expiré' : 'Enrôlement biométrique échoué',
        message: liveEnrol?.error || `${empLabel} • Veuillez relancer la capture`,
      });
    }
  }, [liveEnrolStatus, enrolId, enrolEmp?.id, enrolEmp?.prenom, enrolEmp?.nom, liveEnrol?.finger_id, liveEnrol?.error, enrolInfo?.finger_id, qc]);

  const resetForm = () => {
    setEditingEmp(null);
    setEditingHoraire(null);
    setNom('');
    setPrenom('');
    setMatricule('');
    setPoste('');
    setTelephone('');
    setEmail('');
    setDateEmbauche('');
    setCalendarOpen(false);
    setTypeContrat('');
    setEntrepriseId(
      filterEntrepriseId ||
        activeEntrepriseForHoraires ||
        (user?.entreprise_id ? String(user.entreprise_id) : pickLatestId(entList))
    );
    setSiteId(selectedSiteId || '');
    setSiteAutoInit(false);
    setDeptId(selectedDeptId || '');
    setHoraireId('');
    setAutoMatchedHoraireId('');
    setAutoMatchKind('');
    setModeRemun('');
    setSalaireBase('');
    setPenaliteRetard('');
    setAccountPassword(generateTempPassword());
  };

  const resetHoraireForm = () => {
    setEditingHoraire(null);
    setHoraireModalEntId(activeEntrepriseForHoraires || '');
    setHoraireSiteId(selectedSiteId || '');
    setHoraireDeptId(selectedDeptId || '');
    setHoraireNom('');
    setHeureDebut('08:00');
    setHeureFin('17:00');
    setPauseDebut('12:00');
    setPauseFin('13:00');
    setSelectedDays(['1', '2', '3', '4', '5']);
    setTolerance('15');
    setHoraireDateDebut('');
    setHoraireDateFin('');
    setApplyHoraireExisting(false);
  };

  const openCreateModal = () => {
    resetForm();
    if (subTab === 'horaires') {
      resetHoraireForm();
    }
    setModalOpen(true);
  };

  const openDuplicateHoraireModal = (h) => {
    setEditingHoraire(null);
    setHoraireModalEntId(String(h.entreprise_id || activeEntrepriseForHoraires || ''));
    setHoraireSiteId(h.site_id ? String(h.site_id) : '');
    setHoraireDeptId(h.departement_id ? String(h.departement_id) : '');
    setHoraireNom(`${h.nom || 'Horaire'} (copie)`);
    setHeureDebut(String(h.heure_debut || '08:00').slice(0, 5));
    setHeureFin(String(h.heure_fin || '17:00').slice(0, 5));
    setPauseDebut(h.pause_debut ? String(h.pause_debut).slice(0, 5) : '');
    setPauseFin(h.pause_fin ? String(h.pause_fin).slice(0, 5) : '');
    setSelectedDays(
      String(h.jours_semaine || '1,2,3,4,5')
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean)
    );
    setTolerance(String(h.tolerance_retard_min ?? 15));
    setHoraireDateDebut(h.date_debut ? String(h.date_debut).slice(0, 10) : '');
    setHoraireDateFin(h.date_fin ? String(h.date_fin).slice(0, 10) : '');
    setApplyHoraireExisting(false);
    setModalOpen(true);
  };

  const openEditModal = (emp) => {
    setEditingEmp(emp);
    setNom(emp.nom || '');
    setPrenom(emp.prenom || '');
    setMatricule(emp.matricule || '');
    setPoste(emp.poste || '');
    setTelephone(emp.telephone || '');
    setEmail(emp.email || '');
    setDateEmbauche(emp.date_embauche ? String(emp.date_embauche).slice(0, 10) : '');
    setCalendarOpen(false);
    setTypeContrat(emp.type_contrat || '');
    setEntrepriseId(emp.entreprise_id ? String(emp.entreprise_id) : '');
    setSiteId(emp.site_id ? String(emp.site_id) : '');
    setSiteAutoInit(true);
    setDeptId(emp.departement_id ? String(emp.departement_id) : '');
    setHoraireId(emp.horaire_id ? String(emp.horaire_id) : '');
    setAutoMatchedHoraireId('');
    setAutoMatchKind('');
    const localPay = localPayrollMap[String(emp.id)] || null;
    setModeRemun(emp.type_remuneration || emp.mode_remuneration || localPay?.type_remuneration || localPay?.mode_remuneration || '');
    const initSal = emp.salaire_base ?? localPay?.salaire_base ?? '';
    setSalaireBase(initSal ? String(initSal) : '');
    const initPen = emp.taux_penalite_retard ?? localPay?.taux_penalite_retard ?? '';
    setPenaliteRetard(initPen ? String(initPen) : '');
    setModalOpen(true);
  };

  const openEditHoraireModal = (h) => {
    setEditingHoraire(h);
    setHoraireModalEntId(String(h.entreprise_id || activeEntrepriseForHoraires || ''));
    setHoraireSiteId(h.site_id ? String(h.site_id) : '');
    setHoraireDeptId(h.departement_id ? String(h.departement_id) : '');
    setHoraireNom(h.nom || '');
    setHeureDebut(String(h.heure_debut || '08:00').slice(0, 5));
    setHeureFin(String(h.heure_fin || '17:00').slice(0, 5));
    setPauseDebut(h.pause_debut ? String(h.pause_debut).slice(0, 5) : '');
    setPauseFin(h.pause_fin ? String(h.pause_fin).slice(0, 5) : '');
    setSelectedDays(
      String(h.jours_semaine || '1,2,3,4,5')
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean)
    );
    setTolerance(String(h.tolerance_retard_min ?? 15));
    setHoraireDateDebut(h.date_debut ? String(h.date_debut).slice(0, 10) : '');
    setHoraireDateFin(h.date_fin ? String(h.date_fin).slice(0, 10) : '');
    setApplyHoraireExisting(false);
    setModalOpen(true);
  };

  // Auto-sélection du dernier site créé à l'ouverture / changement d'entreprise en création
  useEffect(() => {
    if (!modalOpen || subTab !== 'employes' || editingEmp) return;
    if (siteAutoInit) return;
    const rawSites = sitesForForm.data;
    if (!Array.isArray(rawSites)) return;
    const sites = allowedSiteSet
      ? rawSites.filter((st) => allowedSiteSet.has(String(st.id)))
      : rawSites;
    if (selectedSiteId && sites.some((st) => String(st.id) === String(selectedSiteId))) {
      setSiteId(String(selectedSiteId));
    } else {
      const latestSiteId = pickLatestId(sites);
      setSiteId(latestSiteId || '');
    }
    setSiteAutoInit(true);
  }, [modalOpen, subTab, editingEmp, siteAutoInit, sitesForForm.data, selectedSiteId, allowedSiteSet]);

  // Auto-sélection de l'horaire affilié au département sélectionné (ou au site en repli)
  useEffect(() => {
    if (!modalOpen || subTab !== 'employes' || editingEmp) return;
    const list = enrichHorairesWithLocalScope(horairesForForm.data || [], localHoraireScopeMap);
    if (list.length === 0) return;
    const deptObj = (deptsForForm.data || []).find((d) => String(d.id) === String(deptId));
    const { horaire: match, reason } = findMatchingHoraire(list, siteId, deptId, deptObj?.nom);
    const canOverride =
      !horaireId ||
      String(horaireId) === String(autoMatchedHoraireId) ||
      (reason === 'dept' && autoMatchKind !== 'manual');
    if (match && canOverride && String(horaireId) !== String(match.id)) {
      setHoraireId(String(match.id));
      setAutoMatchedHoraireId(String(match.id));
      setAutoMatchKind(reason);
    }
  }, [
    modalOpen,
    subTab,
    editingEmp,
    siteId,
    deptId,
    deptsForForm.data,
    horairesForForm.data,
    localHoraireScopeMap,
    horaireId,
    autoMatchedHoraireId,
    autoMatchKind,
  ]);

  const saveEmploye = useMutation({
    mutationFn: async ({ id, payload, horaireToAssign, localPayroll, accountConfig }) => {
      const saved = id
        ? await employesApi.update(id, payload)
        : await employesApi.create({
            ...payload,
            ...(accountConfig?.enabled ? { compte_password: accountConfig.password } : {}),
          });
      const targetId = id || saved?.id;
      if (horaireToAssign && targetId) {
        await employesApi.assignHoraire(targetId, horaireToAssign);
      }
      if (targetId && localPayroll) {
        await saveEmployeeLocalPayroll(targetId, localPayroll);
        const nextMap = await getLocalPayrollMap();
        setLocalPayrollMap(nextMap || {});
      }

      let createdAccount = null;
      let accountError = '';
      if (!id && accountConfig?.enabled) {
        const backendUser = saved?.user || saved?.compte || null;
        if (backendUser?.id || backendUser?.email) {
          createdAccount = {
            employeId: targetId,
            entrepriseId: payload.entreprise_id || null,
            fullName: accountConfig.fullName,
            email: backendUser.email || accountConfig.email,
            shortAlias: accountConfig.shortAlias,
            password: saved?.account_password || accountConfig.password,
          };
        } else {
          try {
            await utilisateursApi.create({
              email: accountConfig.email,
              password: accountConfig.password,
              role: ROLES.EMPLOYE,
              entreprise_id: payload.entreprise_id || undefined,
              employe_id: targetId,
            });
            createdAccount = {
              employeId: targetId,
              entrepriseId: payload.entreprise_id || null,
              fullName: accountConfig.fullName,
              email: accountConfig.email,
              shortAlias: accountConfig.shortAlias,
              password: saved?.account_password || accountConfig.password,
            };
          } catch (accErr) {
            accountError = accErr?.message || 'Impossible de créer le compte utilisateur';
          }
        }
        if (createdAccount) {
          const nextCreds = await saveEmployeeCredential(createdAccount);
          setSavedCredsMap(nextCreds || {});
        }
      }

      return { saved, createdAccount, accountError };
    },
    onSuccess: (result, vars) => {
      const saved = result?.saved || result;
      qc.invalidateQueries({ queryKey: ['employes'] });
      qc.invalidateQueries({ queryKey: ['rapports-emp-lookup'] });
      qc.invalidateQueries({ queryKey: ['mobile-enroll-emps'] });
      qc.invalidateQueries({ queryKey: ['rfid-badges-employes'] });
      qc.invalidateQueries({ queryKey: ['employes-lookup'] });
      qc.invalidateQueries({ queryKey: ['org-employes'] });
      qc.invalidateQueries({ queryKey: ['utilisateurs-employes'] });
      if (result?.createdAccount) {
        qc.invalidateQueries({ queryKey: ['utilisateurs'] });
      }
      setModalOpen(false);
      resetForm();
      markLocalEntityMutation('employe', saved?.id || vars.id);
      const baseTitle = vars.id ? 'Employé mis à jour' : 'Employé enregistré';
      notify({
        nature: 'employe',
        tone: result?.accountError ? 'warning' : 'success',
        title: result?.createdAccount
          ? `${baseTitle} + compte Employé créé`
          : result?.accountError
            ? `${baseTitle} (compte non créé)`
            : baseTitle,
        message: result?.accountError
          ? result.accountError
          : [vars.payload?.prenom, vars.payload?.nom].filter(Boolean).join(' '),
      });
      if (result?.createdAccount) {
        setCreatedCredsModal(result.createdAccount);
      } else if (result?.accountError) {
        Alert.alert(
          'Employé créé',
          `La fiche employé est enregistrée, mais le compte d’accès n’a pas pu être créé :\n${result.accountError}`
        );
      }
    },
    onError: (e) => {
      notify({
        nature: 'employe',
        tone: 'error',
        title: 'Échec de l’enregistrement employé',
        message: e.message,
      });
      Alert.alert('Erreur', e.message);
    },
  });

  const reactivateEmploye = useMutation({
    mutationFn: (id) => employesApi.reactivate(id),
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: ['employes'] });
      qc.invalidateQueries({ queryKey: ['rapports-emp-lookup'] });
      qc.invalidateQueries({ queryKey: ['mobile-enroll-emps'] });
      qc.invalidateQueries({ queryKey: ['rfid-badges-employes'] });
      qc.invalidateQueries({ queryKey: ['employes-lookup'] });
      qc.invalidateQueries({ queryKey: ['org-employes'] });
      qc.invalidateQueries({ queryKey: ['utilisateurs-employes'] });
      markLocalEntityMutation('employe', id);
      notify({
        nature: 'employe',
        tone: 'success',
        title: 'Employé réactivé',
        message: `Employé #${id} remis en service`,
      });
    },
    onError: (e) => {
      notify({
        nature: 'employe',
        tone: 'error',
        title: 'Échec de réactivation',
        message: e.message,
      });
      Alert.alert('Erreur', e.message);
    },
  });

  const archiveEmploye = useMutation({
    mutationFn: (id) => employesApi.remove(id),
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: ['employes'] });
      qc.invalidateQueries({ queryKey: ['empreintes', id] });
      qc.invalidateQueries({ queryKey: ['mobile-enroll-emps'] });
      qc.invalidateQueries({ queryKey: ['rfid-badges-employes'] });
      qc.invalidateQueries({ queryKey: ['employes-lookup'] });
      qc.invalidateQueries({ queryKey: ['pointeuses'] });
      qc.invalidateQueries({ queryKey: ['pointeuses-for-enrol'] });
      qc.invalidateQueries({ queryKey: ['pointeuse-empreintes'] });
      if (enrolEmp && String(enrolEmp.id) === String(id)) {
        setEnrolEmp(null);
        setEnrolInfo(null);
      }
      setModalOpen(false);
      resetForm();
      markLocalEntityMutation('employe', id);
      notify({
        nature: 'employe',
        tone: 'warning',
        title: 'Employé archivé',
        message: `Employé #${id} retiré de la liste active`,
      });
    },
    onError: (e) => {
      notify({
        nature: 'employe',
        tone: 'error',
        title: 'Échec de l’archivage employé',
        message: e.message,
      });
      Alert.alert('Erreur', e.message);
    },
  });

  const enroler = useMutation({
    mutationFn: ({ id, payload }) => employesApi.enroll(id, payload),
    onSuccess: (data, vars) => {
      setEnrolInfo(data);
      qc.invalidateQueries({ queryKey: ['empreintes', enrolEmp?.id] });
      markLocalEntityMutation('enrolement', vars.id);
      notify({
        nature: 'enrolement',
        tone: 'info',
        title: 'Commande d’enrôlement envoyée',
        message: data?.message || "Demandez à l'employé de poser son doigt sur le capteur.",
      });
    },
    onError: (e) => {
      if (e.data?.enrollment_id) {
        setEnrolInfo({
          enrollment_id: e.data.enrollment_id,
          expire_le: e.data.expire_le,
          serial: selectedSerial,
          message: e.message,
        });
      } else {
        notify({
          nature: 'enrolement',
          tone: 'error',
          title: 'Échec de la commande d’enrôlement',
          message: e.message,
        });
        Alert.alert('Erreur', e.message);
      }
    },
  });

  const deleteEmpreinte = useMutation({
    mutationFn: ({ employeId, serial, fingerId }) =>
      employesApi.deleteEmpreinte(employeId, serial, fingerId),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ['empreintes', enrolEmp?.id] });
      notify({
        nature: 'enrolement',
        tone: 'warning',
        title: 'Empreinte supprimée',
        message: `Capteur #${vars.fingerId} retiré (${vars.serial})`,
      });
    },
    onError: (e) => {
      notify({
        nature: 'enrolement',
        tone: 'error',
        title: 'Échec de suppression d’empreinte',
        message: e.message,
      });
      Alert.alert('Erreur', e.message);
    },
  });

  const saveHoraire = useMutation({
    mutationFn: async ({ id, payload, localScope, targetEmployeeIds = [] }) => {
      const saved = id
        ? await employesApi.updateHoraire(id, payload)
        : await employesApi.createHoraire(payload);
      const savedId = id || saved?.id || saved?.horaire?.id;
      if (savedId && localScope) {
        await saveHoraireLocalScope(savedId, localScope);
        const nextScopeMap = await getLocalHoraireScopeMap();
        setLocalHoraireScopeMap(nextScopeMap || {});
      }
      let assignedCount = 0;
      if (savedId && targetEmployeeIds.length > 0) {
        for (const empId of targetEmployeeIds) {
          try {
            await employesApi.assignHoraire(empId, savedId);
            assignedCount += 1;
          } catch {
            // continue with remaining employees
          }
        }
      }
      return { saved, assignedCount };
    },
    onSuccess: ({ saved, assignedCount }, vars) => {
      qc.invalidateQueries({ queryKey: ['horaires'] });
      qc.invalidateQueries({ queryKey: ['employes'] });
      setModalOpen(false);
      setEditingHoraire(null);
      setHoraireNom('');
      setHoraireDateDebut('');
      setHoraireDateFin('');
      setApplyHoraireExisting(false);
      const baseTitle = vars.id ? 'Horaire modifié' : 'Horaire créé';
      const title =
        assignedCount > 0 ? `${baseTitle} (${assignedCount} emp.)` : baseTitle;
      markLocalEntityMutation('horaire', saved?.id || saved?.horaire?.id || vars.id);
      notify({
        nature: 'horaire',
        tone: 'success',
        title,
        message: vars.payload?.nom || `${vars.payload?.heure_debut || ''} - ${vars.payload?.heure_fin || ''}`,
      });
    },
    onError: (e) => {
      notify({
        nature: 'horaire',
        tone: 'error',
        title: 'Échec de l’enregistrement horaire',
        message: e.message,
      });
      Alert.alert('Erreur', e.message);
    },
  });

  const deleteHoraire = useMutation({
    mutationFn: employesApi.deleteHoraire,
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: ['horaires'] });
      markLocalEntityMutation('horaire', id);
      notify({
        nature: 'horaire',
        tone: 'warning',
        title: 'Horaire archivé',
        message: `Horaire #${id} retiré`,
      });
    },
    onError: (e) =>
      notify({
        nature: 'horaire',
        tone: 'error',
        title: 'Échec de l’archivage horaire',
        message: e.message,
      }),
  });

  const createFerie = useMutation({
    mutationFn: employesApi.createJourFerie,
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ['jours-feries'] });
      setModalOpen(false);
      setFerieNom('');
      setFerieDate('');
      notify({
        nature: 'horaire',
        tone: 'success',
        title: 'Jour férié ajouté',
        message: vars?.nom || vars?.date || '',
      });
    },
    onError: (e) => {
      notify({
        nature: 'horaire',
        tone: 'error',
        title: 'Échec d’ajout du jour férié',
        message: e.message,
      });
      Alert.alert('Erreur', e.message);
    },
  });

  const generateFeries = useMutation({
    mutationFn: employesApi.generateJoursFeries,
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['jours-feries'] });
      const added = res?.ajoutes ?? 0;
      notify({
        nature: 'horaire',
        tone: 'success',
        title: 'Jours fériés générés',
        message: `${added} jour(s) férié(s) ajouté(s) pour ${res?.annee || new Date().getFullYear()}`,
      });
    },
    onError: (e) =>
      notify({
        nature: 'horaire',
        tone: 'error',
        title: 'Échec génération jours fériés',
        message: e.message,
      }),
  });

  const deleteFerie = useMutation({
    mutationFn: employesApi.deleteJourFerie,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['jours-feries'] });
      notify({
        nature: 'horaire',
        tone: 'warning',
        title: 'Jour férié supprimé',
        message: '',
      });
    },
    onError: (e) =>
      notify({
        nature: 'horaire',
        tone: 'error',
        title: 'Échec suppression jour férié',
        message: e.message,
      }),
  });

  const entrepriseNameById = Object.fromEntries(
    entList.map((ent) => [String(ent.id), ent.nom])
  );

  const bioEntIds = new Set(entList.map((e) => String(e.id)));
  const entById = Object.fromEntries(entList.map((ent) => [String(ent.id), ent]));

  const getEmpFpCount = (emp) => {
    if (!emp) return null;
    if (empFpOverrides[String(emp.id)] != null) return empFpOverrides[String(emp.id)];
    if (emp.nb_empreintes != null) return Number(emp.nb_empreintes);
    if (emp.empreintes_count != null) return Number(emp.empreintes_count);
    if (Array.isArray(emp.empreintes)) return emp.empreintes.length;
    return null;
  };

  const getEmpMaxFingers = (emp) =>
    Math.max(1, Number(entById[String(emp?.entreprise_id)]?.max_fingers_per_employe || 5));

  const bioScopedEmployes = (employes.data || []).filter((emp) => {
    if (!isBioEnroll && hrFilter === 'archived') {
      if (!isEmpArchived(emp)) return false;
    } else if (isEmpArchived(emp)) {
      return false;
    }
    if (isBioEnroll && !entreprises.isModulesLoading && !bioEntIds.has(String(emp.entreprise_id))) {
      return false;
    }
    if (filterEntrepriseId && String(emp.entreprise_id) !== String(filterEntrepriseId)) {
      return false;
    }
    if (allowedSiteSet && (!emp.site_id || !allowedSiteSet.has(String(emp.site_id)))) {
      return false;
    }
    if (selectedSiteId && String(emp.site_id || '') !== String(selectedSiteId)) {
      return false;
    }
    if (selectedDeptId && String(emp.departement_id || '') !== String(selectedDeptId)) {
      return false;
    }
    return true;
  });

  const hrNoHoraireCount = bioScopedEmployes.filter((e) => !e.horaire_id).length;
  const hrNoPayCount = bioScopedEmployes.filter((e) => {
    const payInfo = resolveEmployeePayroll(e, localPayrollMap[String(e.id)] || null, null);
    return !payInfo.mode || !(payInfo.salaireBase > 0);
  }).length;
  const hrNoContractCount = bioScopedEmployes.filter((e) => !e.type_contrat).length;

  const bioCountsAvailable = bioScopedEmployes.some((e) => getEmpFpCount(e) != null);
  const bioNoFpCount = bioScopedEmployes.filter((e) => getEmpFpCount(e) === 0).length;
  const bioPartialCount = bioScopedEmployes.filter((e) => {
    const c = getEmpFpCount(e);
    return c != null && c > 0 && c < getEmpMaxFingers(e);
  }).length;
  const bioFullCount = bioScopedEmployes.filter((e) => {
    const c = getEmpFpCount(e);
    return c != null && c >= getEmpMaxFingers(e);
  }).length;
  const bioEnrolledAnyCount = bioScopedEmployes.filter((e) => {
    const c = getEmpFpCount(e);
    return c != null && c > 0;
  }).length;

  const filteredEmployes = bioScopedEmployes.filter((emp) => {
    if (!isBioEnroll && hrFilter !== 'all' && hrFilter !== 'archived') {
      if (hrFilter === 'no_horaire' && emp.horaire_id) return false;
      if (hrFilter === 'no_pay') {
        const payInfo = resolveEmployeePayroll(emp, localPayrollMap[String(emp.id)] || null, null);
        if (payInfo.mode && payInfo.salaireBase > 0) return false;
      }
      if (hrFilter === 'no_contract' && emp.type_contrat) return false;
    }
    if (isBioEnroll && bioFilter !== 'all') {
      const c = getEmpFpCount(emp);
      const maxF = getEmpMaxFingers(emp);
      if (bioFilter === 'none' && c !== 0) return false;
      if (bioFilter === 'partial' && !(c != null && c > 0 && c < maxF)) return false;
      if (bioFilter === 'full' && !(c != null && c >= maxF)) return false;
    }
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    const entNom = emp.entreprise_nom || entrepriseNameById[String(emp.entreprise_id)] || '';
    const hay = `${emp.prenom || ''} ${emp.nom || ''} ${emp.matricule || ''} ${emp.poste || ''} ${entNom}`.toLowerCase();
    return hay.includes(q);
  });

  const toggleSelectEmp = (empId) => {
    const idStr = String(empId);
    setSelectedEmpIds((prev) =>
      prev.includes(idStr) ? prev.filter((x) => x !== idStr) : [...prev, idStr]
    );
  };

  const openImportModal = () => {
    setImportEntId(
      filterEntrepriseId ||
        activeEntrepriseForHoraires ||
        (user?.entreprise_id ? String(user.entreprise_id) : pickLatestId(entList))
    );
    setImportSiteId(selectedSiteId || '');
    setImportDeptId(selectedDeptId || '');
    setImportHoraireId('');
    setImportRows([]);
    setImportSourceLabel('');
    setImportPasteOpen(false);
    setImportPasteText('');
    setImportStatusMsg('');
    setImportErr('');
    setImportModalOpen(true);
  };

  const handleBulkSubmit = async () => {
    if (selectedEmpIds.length === 0) return;
    if (bulkActionTab === 'horaire' && !bulkHoraireId) {
      return Alert.alert('Erreur', 'Choisissez un horaire à attribuer');
    }
    if (bulkActionTab === 'affectation' && !bulkSiteId && !bulkDeptId) {
      return Alert.alert('Erreur', 'Choisissez au moins un site ou département');
    }
    setBulkBusy(true);
    let okCount = 0;
    let errCount = 0;
    for (let i = 0; i < selectedEmpIds.length; i += 1) {
      const id = selectedEmpIds[i];
      setBulkProgress(`${i + 1} / ${selectedEmpIds.length}`);
      try {
        if (bulkActionTab === 'horaire') {
          await employesApi.assignHoraire(id, bulkHoraireId);
        } else if (bulkActionTab === 'affectation') {
          await employesApi.update(id, {
            site_id: bulkSiteId || null,
            departement_id: bulkDeptId || null,
          });
        } else if (bulkActionTab === 'contrat') {
          await employesApi.update(id, { type_contrat: bulkContrat || null });
        }
        okCount += 1;
      } catch {
        errCount += 1;
      }
    }
    setBulkBusy(false);
    setBulkProgress('');
    setBulkModalOpen(false);
    setBulkMode(false);
    setSelectedEmpIds([]);
    qc.invalidateQueries({ queryKey: ['employes'] });
    qc.invalidateQueries({ queryKey: ['rapports-emp-lookup'] });
    qc.invalidateQueries({ queryKey: ['mobile-enroll-emps'] });
    qc.invalidateQueries({ queryKey: ['rfid-badges-employes'] });
    qc.invalidateQueries({ queryKey: ['employes-lookup'] });
    qc.invalidateQueries({ queryKey: ['org-employes'] });
    const msg =
      errCount > 0
        ? `${okCount} employé(s) mis à jour, ${errCount} erreur(s)`
        : `${okCount} employé(s) mis à jour en lot`;
    notify({
      nature: 'employe',
      tone: errCount > 0 ? 'warning' : 'success',
      title: 'Action groupée terminée',
      message: msg,
    });
  };

  const handleRunImport = async () => {
    if (!importEntId) {
      setImportErr('Veuillez choisir une entreprise cible');
      return;
    }
    const allValidRows = importRows.filter((r) => String(r.nom || '').trim());
    if (allValidRows.length === 0) {
      setImportErr('Aucune ligne valide avec un Nom trouvé');
      return;
    }
    const validRows = allValidRows.slice(0, MAX_IMPORT_ROWS);
    const targetEnt = entById[String(importEntId)];
    const sitesList = (sitesForImport.data || []).filter(
      (st) => !allowedSiteSet || allowedSiteSet.has(String(st.id))
    );
    const deptsList = deptsForImportEnt.data || [];
    const horList = enrichHorairesWithLocalScope(
      horairesForImport.data || [],
      localHoraireScopeMap
    ).filter((h) => !allowedSiteSet || !h.site_id || allowedSiteSet.has(String(h.site_id)));
    const rhDefaults = await getEnterpriseRhSettings(importEntId, targetEnt);
    const runningEmployees = [...(employes.data || [])];
    const existingMatricules = new Set(
      runningEmployees.map((e) => String(e.matricule || '').trim().toLowerCase()).filter(Boolean)
    );
    const existingEmails = new Set(
      runningEmployees.map((e) => String(e.email || '').trim().toLowerCase()).filter(Boolean)
    );

    setImportBusy(true);
    setImportErr('');
    let createdCount = 0;
    let skippedCount = 0;
    let errCount = 0;
    const errors = [];

    const importedCredentials = [];
    for (let i = 0; i < validRows.length; i += 1) {
      const row = validRows[i];
      setImportStatusMsg(`Import ${i + 1} / ${validRows.length}...`);

      const rawMatNorm = String(row.matricule || '').trim().toLowerCase();
      const rawEmailNorm = String(row.email || '').trim().toLowerCase();
      if ((rawMatNorm && existingMatricules.has(rawMatNorm)) || (rawEmailNorm && existingEmails.has(rawEmailNorm))) {
        skippedCount += 1;
        continue;
      }

      const siteMatch = row.site
        ? sitesList.find(
            (st) => String(st.nom || '').trim().toLowerCase() === row.site.trim().toLowerCase()
          )
        : null;
      const fallbackSiteId =
        importSiteId && (!allowedSiteSet || allowedSiteSet.has(String(importSiteId)))
          ? importSiteId
          : allowedSiteSet && sitesList[0]
            ? String(sitesList[0].id)
            : '';
      const rowSiteId = siteMatch ? String(siteMatch.id) : fallbackSiteId;

      const deptMatch = row.departement
        ? deptsList.find(
            (d) =>
              String(d.nom || '').trim().toLowerCase() === row.departement.trim().toLowerCase() &&
              (!rowSiteId || !d.site_id || String(d.site_id) === String(rowSiteId))
          )
        : null;
      const rowDeptId = deptMatch ? String(deptMatch.id) : importDeptId || '';

      let rowHoraireId = '';
      if (row.horaire) {
        const byName = horList.find(
          (h) => String(h.nom || '').trim().toLowerCase() === row.horaire.trim().toLowerCase()
        );
        if (byName) rowHoraireId = String(byName.id);
      }
      if (!rowHoraireId) {
        const { horaire: autoH } = findMatchingHoraire(
          horList,
          rowSiteId,
          rowDeptId,
          deptMatch?.nom || row.departement || ''
        );
        if (autoH) rowHoraireId = String(autoH.id);
      }
      if (!rowHoraireId) {
        rowHoraireId = importHoraireId || (horList[0] ? String(horList[0].id) : '');
      }

      const matriculeVal =
        String(row.matricule || '').trim() ||
        generateCompanyMatricule(targetEnt?.nom || '', runningEmployees, importEntId);

      const payVal = Number(row.salaire_base || 0);
      const hasPay = Boolean(row.mode_remuneration && payVal > 0);
      const payrollFields = hasPay
        ? {
            mode_remuneration: row.mode_remuneration,
            type_remuneration: row.mode_remuneration,
            salaire_base: payVal,
            devise: rhDefaults.devise || 'FCFA',
          }
        : {};

      const payload = {
        entreprise_id: importEntId,
        site_id: rowSiteId || undefined,
        departement_id: rowDeptId || undefined,
        nom: String(row.nom).trim(),
        prenom: String(row.prenom || '').trim() || undefined,
        matricule: matriculeVal,
        poste: String(row.poste || '').trim() || undefined,
        telephone: String(row.telephone || '').trim() || undefined,
        email: String(row.email || '').trim() || undefined,
        compte_password: generateTempPassword(),
        date_embauche: row.date_embauche || undefined,
        type_contrat: row.type_contrat || undefined,
        ...payrollFields,
      };

      try {
        const saved = await employesApi.create(payload);
        const targetId = saved?.id;
        if (matriculeVal) existingMatricules.add(matriculeVal.toLowerCase());
        if (rawEmailNorm) existingEmails.add(rawEmailNorm);
        if (saved?.user?.email && saved?.account_password) {
          importedCredentials.push({
            employeId: targetId || null,
            entrepriseId: importEntId || null,
            fullName: [row.prenom, row.nom].filter(Boolean).join(' '),
            email: saved.user.email,
            shortAlias: saved.short_alias || null,
            password: saved.account_password,
          });
        }
        if (targetId && rowHoraireId) {
          await employesApi.assignHoraire(targetId, rowHoraireId);
        }
        if (targetId && hasPay) {
          await saveEmployeeLocalPayroll(targetId, {
            mode_remuneration: row.mode_remuneration,
            type_remuneration: row.mode_remuneration,
            salaire_base: payVal,
            taux_penalite_retard: 0,
            devise: rhDefaults.devise || 'FCFA',
          });
        }
        runningEmployees.push({ ...payload, id: targetId || `tmp_${i}` });
        createdCount += 1;
      } catch (e) {
        errCount += 1;
        errors.push(`Ligne ${row._rowNumber || i + 1} (${row.nom}) : ${e.message}`);
      }
    }

    const refreshedMap = await getLocalPayrollMap();
    setLocalPayrollMap(refreshedMap || {});
    setImportBusy(false);
    setImportStatusMsg('');
    qc.invalidateQueries({ queryKey: ['employes'] });
    qc.invalidateQueries({ queryKey: ['rapports-emp-lookup'] });
    qc.invalidateQueries({ queryKey: ['mobile-enroll-emps'] });
    qc.invalidateQueries({ queryKey: ['rfid-badges-employes'] });
    qc.invalidateQueries({ queryKey: ['employes-lookup'] });
    qc.invalidateQueries({ queryKey: ['org-employes'] });
    qc.invalidateQueries({ queryKey: ['utilisateurs-employes'] });
    if (importedCredentials.length) {
      const nextCreds = await saveEmployeeCredentialsBatch(importedCredentials);
      setSavedCredsMap(nextCreds || {});
      qc.invalidateQueries({ queryKey: ['utilisateurs'] });
      setCreatedCredsModal({
        ...importedCredentials[0],
        fullName: `${importedCredentials.length} compte(s) employé créé(s)`,
        entries: importedCredentials,
      });
    }

    const skippedMsg = skippedCount > 0 ? `, ${skippedCount} doublon(s) ignoré(s)` : '';
    if (errCount === 0) {
      setImportModalOpen(false);
      notify({
        nature: 'employe',
        tone: 'success',
        title: 'Import Excel / CSV terminé',
        message: `${createdCount} employé(s) importé(s)${skippedMsg}`,
      });
    } else {
      setImportErr(`${createdCount} importé(s)${skippedMsg}, ${errCount} erreur(s) :\n${errors.slice(0, 4).join('\n')}`);
      notify({
        nature: 'employe',
        tone: 'warning',
        title: 'Import partiel',
        message: `${createdCount} importé(s)${skippedMsg} • ${errCount} erreur(s)`,
      });
    }
  };

  const siteNameMap = Object.fromEntries(
    (sitesForHoraireForm.data || [])
      .filter((st) => !allowedSiteSet || allowedSiteSet.has(String(st.id)))
      .map((st) => [String(st.id), st.nom])
  );
  const deptNameMap = Object.fromEntries(
    (deptsForEnt.data || []).map((d) => [String(d.id), d.nom])
  );

  const filteredHoraires = enrichHorairesWithLocalScope(
    horairesList.data || [],
    localHoraireScopeMap
  ).filter((h) => {
    if (allowedSiteSet && h.site_id && !allowedSiteSet.has(String(h.site_id))) return false;
    if (selectedSiteId && h.site_id && String(h.site_id) !== String(selectedSiteId)) return false;
    if (selectedDeptId && h.departement_id && String(h.departement_id) !== String(selectedDeptId)) return false;
    return true;
  });

  const enrolledList = [...(empreintesQuery.data || [])].sort(
    (a, b) => (b.est_principal ? 1 : 0) - (a.est_principal ? 1 : 0)
  );

  const availablePointeuses = (pointeuses.data || []).filter(
    (p) =>
      (normalizeModuleCode(p.device_type || p.type_appareil || 'biometrie') || 'biometrie') === 'biometrie' &&
      (!enrolEmp?.entreprise_id || String(p.entreprise_id) === String(enrolEmp.entreprise_id)) &&
      (!allowedSiteSet || (p.site_id != null && allowedSiteSet.has(String(p.site_id))))
  );

  const enrolEnt = entList.find((ent) => String(ent.id) === String(enrolEmp?.entreprise_id));
  const maxFingers = Math.max(1, Number(enrolEnt?.max_fingers_per_employe || 5));
  const dynamicFingerSlots = Array.from({ length: maxFingers }, (_, idx) => {
    const preset = FINGER_SLOTS[idx];
    return (
      preset || {
        num: idx + 1,
        label: `Empreinte ${idx + 1} — Secours ${idx}`,
        hint: 'Doigt de secours',
      }
    );
  });

  const feriesUnavailable = Boolean(feries.data && !Array.isArray(feries.data) && feries.data.unavailable);
  const feriesItems = Array.isArray(feries.data) ? feries.data : [];

  const canAddCurrentTab =
    (!isBioEnroll && subTab === 'employes' && canWriteEmployes) ||
    (subTab === 'horaires' && canWriteHoraires) ||
    (subTab === 'feries' && !feriesUnavailable && canWriteJoursFeries);

  const toggleDay = (dayNum) => {
    setSelectedDays((prev) => {
      const next = prev.includes(dayNum)
        ? prev.filter((d) => d !== dayNum)
        : [...prev, dayNum];
      return next.sort((a, b) => Number(a) - Number(b));
    });
  };

  if (isBioEnroll && (entreprises.isLoading || entreprises.isModulesLoading)) {
    return <Loading />;
  }

  if (isBioEnroll && entList.length === 0) {
    return (
      <View style={s.container}>
        <Card>
          <Text style={s.title}>Enrôlement Biométrique</Text>
          <Text style={s.muted}>
            {isGlobal
              ? "Aucune entreprise n'a encore activé le module Biométrie. Activez-le dans Administration > Équipements & Licences."
              : "Le module Biométrie n'est pas activé sur votre entreprise."}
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

  return (
    <View style={s.container}>
      {allowedSubTabs.length > 1 && (
        <View style={s.tabsRow}>
          {allowedSubTabs.map(([k, lbl]) => (
            <TouchableOpacity
              key={k}
              style={[s.tabChip, subTab === k && s.tabChipActive]}
              onPress={() => setSubTab(k)}
            >
              <Text style={[s.tabText, subTab === k && s.tabTextActive]} numberOfLines={1}>
                {lbl}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {(canAddCurrentTab || (!isBioEnroll && subTab === 'employes' && (canWriteEmployes || canCreateAccount || filteredEmployes.length > 0))) && (
        <View style={s.addRow}>
          {!isBioEnroll && subTab === 'employes' && filteredEmployes.length > 0 && (() => {
            const empHeaders = ['Nom complet', 'Matricule', 'Poste', 'Site', 'Contrat', 'Téléphone', 'Statut'];
            const buildEmpRows = () =>
              filteredEmployes.map((e) => [
                [e.prenom, e.nom].filter(Boolean).join(' ') || `Employé #${e.id}`,
                e.matricule || '-',
                e.poste || '-',
                e.site_nom || '-',
                e.type_contrat || '-',
                e.telephone || '-',
                isEmpArchived(e) ? 'Archivé' : 'Actif',
              ]);
            const subInfo = `${filteredEmployes.length} employé(s) • Exporté le ${new Date().toLocaleDateString('fr-FR')}`;
            return (
              <>
                <TouchableOpacity
                  style={s.toolBtn}
                  onPress={() =>
                    exportToCSV(
                      `employes_${new Date().toISOString().slice(0, 10)}.csv`,
                      empHeaders,
                      buildEmpRows()
                    )
                  }
                >
                  <Ionicons name="document-text-outline" size={14} color={colors.text} />
                  <Text style={s.toolBtnText}>CSV</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[s.toolBtn, { borderColor: colors.primary, backgroundColor: colors.primary }]}
                  onPress={() =>
                    exportToPDF({
                      title: 'Liste des employés',
                      subtitle: subInfo,
                      filename: `employes_${new Date().toISOString().slice(0, 10)}.pdf`,
                      headers: empHeaders,
                      rows: buildEmpRows(),
                    })
                  }
                >
                  <Ionicons name="download-outline" size={14} color="#fff" />
                  <Text style={[s.toolBtnText, { color: '#fff' }]}>PDF</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={s.toolBtn}
                  onPress={() =>
                    printTableDocument({
                      title: 'Liste des employés',
                      subtitle: subInfo,
                      headers: empHeaders,
                      rows: buildEmpRows(),
                    })
                  }
                >
                  <Ionicons name="print-outline" size={14} color={colors.text} />
                  <Text style={s.toolBtnText}>Imprimer</Text>
                </TouchableOpacity>
              </>
            );
          })()}
          {!isBioEnroll && subTab === 'employes' && (canWriteEmployes || canCreateAccount) && (
            <TouchableOpacity
              style={[s.toolBtn, { borderColor: colors.infoBorder, backgroundColor: colors.infoSoft }]}
              onPress={async () => {
                const map = await getSavedEmployeeCredentials();
                setSavedCredsMap(map || {});
                setCredsSearch('');
                setCredsDirCopiedId('');
                setCredsDirectoryOpen(true);
              }}
            >
              <Ionicons name="key-outline" size={15} color={colors.infoText} />
              <Text style={[s.toolBtnText, { color: colors.infoText }]}>Identifiants</Text>
            </TouchableOpacity>
          )}
          {!isBioEnroll && subTab === 'employes' && canWriteEmployes && (
            <>
              <TouchableOpacity
                style={[s.toolBtn, bulkMode && s.toolBtnActive]}
                onPress={() => {
                  setBulkMode((v) => !v);
                  setSelectedEmpIds([]);
                }}
              >
                <Ionicons
                  name={bulkMode ? 'checkbox' : 'checkbox-outline'}
                  size={15}
                  color={bulkMode ? colors.primary : colors.text}
                />
                <Text style={[s.toolBtnText, bulkMode && { color: colors.primary }]}>
                  {bulkMode ? 'Fin sélection' : 'Sélection'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.toolBtn, { borderColor: colors.tealBorder, backgroundColor: colors.tealSoft }]}
                onPress={openImportModal}
              >
                <Ionicons name="cloud-upload-outline" size={15} color={colors.tealText} />
                <Text style={[s.toolBtnText, { color: colors.tealText }]}>Importer Excel</Text>
              </TouchableOpacity>
            </>
          )}
          {canAddCurrentTab && (
            <TouchableOpacity style={s.addBtn} onPress={openCreateModal}>
              <Ionicons name="add" size={16} color="#fff" />
              <Text style={s.addBtnText}>Ajouter</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {subTab === 'employes' && canReadEmployes && (
        <>
          <ModuleScopeBar
            entreprises={entList}
            allowAllEnts={!isBioEnroll}
            showSite
            showDept
          />
          <TextInput
            style={s.input}
            placeholder="Rechercher (nom, matricule, poste)..."
            placeholderTextColor={colors.textMuted}
            value={search}
            onChangeText={setSearch}
          />

          {!isBioEnroll && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.horizFilter}>
              {[
                ['all', `Actifs${hrFilter === 'archived' ? '' : ` (${bioScopedEmployes.length})`}`],
                ['no_horaire', `Sans horaire${hrFilter !== 'archived' ? ` (${hrNoHoraireCount})` : ''}`],
                ['no_pay', `Sans paie${hrFilter !== 'archived' ? ` (${hrNoPayCount})` : ''}`],
                ['no_contract', `Sans contrat${hrFilter !== 'archived' ? ` (${hrNoContractCount})` : ''}`],
                ['archived', 'Archivés'],
              ].map(([k, lbl]) => {
                const active = hrFilter === k;
                const activeBg = k === 'archived' ? colors.danger : colors.primary;
                return (
                  <TouchableOpacity
                    key={k}
                    style={[
                      s.chip,
                      active && { backgroundColor: activeBg, borderColor: activeBg },
                    ]}
                    onPress={() => {
                      setHrFilter(k);
                      setSelectedEmpIds([]);
                    }}
                  >
                    <Text style={[s.tabText, active && s.tabTextActive]}>{lbl}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}

          {bulkMode && !isBioEnroll && (
            <Card style={{ borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.accentSurface }}>
              <View style={s.rowBetween}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.primary }}>
                  {selectedEmpIds.length} sélectionné(s)
                </Text>
                <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                  <TouchableOpacity
                    style={s.editBtn}
                    onPress={() => setSelectedEmpIds(filteredEmployes.map((e) => String(e.id)))}
                  >
                    <Text style={s.editBtnText}>Tout ({filteredEmployes.length})</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={s.editBtn}
                    onPress={() => setSelectedEmpIds([])}
                  >
                    <Text style={s.editBtnText}>Aucun</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    disabled={selectedEmpIds.length === 0}
                    style={[
                      s.addBtn,
                      selectedEmpIds.length === 0 && { backgroundColor: colors.border },
                    ]}
                    onPress={() => {
                      setBulkActionTab('horaire');
                      setBulkHoraireId('');
                      setBulkSiteId('');
                      setBulkDeptId('');
                      setBulkModalOpen(true);
                    }}
                  >
                    <Text style={s.addBtnText}>Actions ({selectedEmpIds.length})</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </Card>
          )}

          {isBioEnroll && bioScopedEmployes.length > 0 && (
            <Card>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 6 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text }}>
                  Avancement des enrôlements
                </Text>
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.primary }}>
                  {bioCountsAvailable
                    ? `${bioEnrolledAnyCount} / ${bioScopedEmployes.length} enrôlé(s)`
                    : `${bioScopedEmployes.length} employé(s)`}
                </Text>
              </View>
              {bioCountsAvailable ? (
                <>
                  <View style={{ height: 8, backgroundColor: colors.border, borderRadius: 99, overflow: 'hidden', marginBottom: 10 }}>
                    <View
                      style={{
                        height: '100%',
                        width: `${Math.round((bioEnrolledAnyCount / Math.max(1, bioScopedEmployes.length)) * 100)}%`,
                        backgroundColor: bioEnrolledAnyCount === bioScopedEmployes.length ? colors.success : colors.primary,
                      }}
                    />
                  </View>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {[
                      ['all', `Tous (${bioScopedEmployes.length})`],
                      ['none', `Sans empreinte (${bioNoFpCount})`],
                      ['partial', `Partiels (${bioPartialCount})`],
                      ['full', `Complets (${bioFullCount})`],
                    ].map(([k, lbl]) => (
                      <TouchableOpacity
                        key={k}
                        onPress={() => setBioFilter(k)}
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 5,
                          borderRadius: 6,
                          borderWidth: 1,
                          borderColor: bioFilter === k ? colors.primary : colors.border,
                          backgroundColor: bioFilter === k ? colors.primary : colors.card,
                        }}
                      >
                        <Text style={{ fontSize: 12, fontWeight: '600', color: bioFilter === k ? '#fff' : colors.text }}>
                          {lbl}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </>
              ) : (
                <Text style={{ fontSize: 12, color: colors.textMuted }}>
                  Appuyez sur « Empreintes » pour consulter ou ajouter les doigts d’un employé.
                </Text>
              )}
            </Card>
          )}

          {employes.isLoading ? (
            <Loading />
          ) : employes.error ? (
            <ErrorState message={employes.error.message} onRetry={employes.refetch} />
          ) : (
            <>
              {(employes.data || []).length >= 500 && (
                <View
                  style={{
                    backgroundColor: colors.warningSoft,
                    borderColor: colors.warningBorder,
                    borderWidth: 1,
                    borderRadius: radius.sm,
                    paddingHorizontal: 10,
                    paddingVertical: 7,
                    marginBottom: 8,
                  }}
                >
                  <Text style={{ fontSize: 12, color: colors.warningText, fontWeight: '600' }}>
                    Liste limitée aux 500 premiers employés. Filtrez par entreprise ou recherche pour cibler un dossier précis.
                  </Text>
                </View>
              )}
            <FlatList
              data={filteredEmployes}
              keyExtractor={(e) => String(e.id)}
              contentContainerStyle={{ paddingBottom: 32 }}
              keyboardShouldPersistTaps="handled"
              refreshControl={
                <RefreshControl refreshing={employes.isRefetching} onRefresh={employes.refetch} />
              }
              ListEmptyComponent={<EmptyState message="Aucun employé enregistré" />}
              renderItem={({ item: emp }) => {
                const entNom = emp.entreprise_nom || entrepriseNameById[String(emp.entreprise_id)];
                const payInfo = resolveEmployeePayroll(emp, localPayrollMap[String(emp.id)] || null, null);
                const modeMeta = getRemunModeMeta(payInfo.mode);
                const empTasksCount = tasksList.filter((t) => String(t.employe_id) === String(emp.id)).length;
                const fpCount = getEmpFpCount(emp);
                const empMaxF = getEmpMaxFingers(emp);
                const isSelectedBulk = bulkMode && selectedEmpIds.includes(String(emp.id));
                const archived = isEmpArchived(emp);
                return (
                  <Card style={isSelectedBulk ? { borderWidth: 2, borderColor: colors.primary } : undefined}>
                    <TouchableOpacity
                      activeOpacity={bulkMode ? 0.7 : 1}
                      disabled={!bulkMode}
                      onPress={() => toggleSelectEmp(emp.id)}
                      style={s.rowBetween}
                    >
                      {bulkMode && (
                        <Ionicons
                          name={isSelectedBulk ? 'checkbox' : 'square-outline'}
                          size={20}
                          color={isSelectedBulk ? colors.primary : colors.textMuted}
                        />
                      )}
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={s.title}>
                          {[emp.prenom, emp.nom].filter(Boolean).join(' ')}
                        </Text>
                        <Text style={s.muted}>
                          {[
                            emp.matricule ? `Matricule : ${emp.matricule}` : null,
                            emp.poste || null,
                            emp.date_embauche ? `Embauche : ${String(emp.date_embauche).slice(0, 10)}` : null,
                          ]
                            .filter(Boolean)
                            .join(' • ')}
                        </Text>
                        {(entNom || emp.site_nom || emp.departement_nom) && (
                          <Text style={s.muted}>
                            {[entNom, emp.site_nom, emp.departement_nom].filter(Boolean).join(' • ')}
                          </Text>
                        )}
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                          {archived && <Badge label="Archivé" tone="danger" />}
                          {isBioEnroll && fpCount != null && (
                            <Badge
                              label={`${fpCount}/${empMaxF} empreinte(s)`}
                              tone={fpCount === 0 ? 'danger' : fpCount >= empMaxF ? 'success' : 'neutral'}
                            />
                          )}
                          <Badge
                            label={emp.type_contrat ? `Contrat : ${emp.type_contrat}` : 'Contrat non précisé'}
                            tone={emp.type_contrat ? 'neutral' : 'warning'}
                          />
                          {payInfo.mode && payInfo.salaireBase > 0 ? (
                            <>
                              <Badge
                                label={`${formatCurrency(payInfo.salaireBase, payInfo.devise)}${modeMeta?.unit || ''}`}
                                tone="success"
                              />
                              <Text style={{ fontSize: 11, color: colors.textMuted }}>
                                {modeMeta?.label}
                              </Text>
                            </>
                          ) : (
                            <Badge label="Rémunération non définie" tone="warning" />
                          )}
                          {!emp.horaire_id && (
                            <Badge label="Horaire non attribué" tone="danger" />
                          )}
                        </View>
                      </View>
                      {canWriteEmployes && !bulkMode && (
                        <View style={{ gap: 6, flexShrink: 0, alignItems: 'flex-end' }}>
                          {archived ? (
                            <TouchableOpacity
                              style={[s.editBtn, { borderColor: colors.successBorder, backgroundColor: colors.successSoft, flexDirection: 'row', alignItems: 'center', gap: 4 }]}
                              disabled={reactivateEmploye.isPending}
                              onPress={() => reactivateEmploye.mutate(emp.id)}
                            >
                              <Ionicons name="refresh" size={14} color={colors.successText} />
                              <Text style={[s.editBtnText, { color: colors.successText }]}>Réactiver</Text>
                            </TouchableOpacity>
                          ) : (
                            <>
                              {!isHrEmployes && canUseBiometrie && (
                                <TouchableOpacity
                                  style={s.enrolBtn}
                                  onPress={() => {
                                    setEnrolEmp(emp);
                                    setSelectedSerial(null);
                                    setEnrolInfo(null);
                                  }}
                                >
                                  <Ionicons name="finger-print" size={15} color={colors.primary} />
                                  <Text style={s.enrolText}>Empreintes</Text>
                                </TouchableOpacity>
                              )}
                              {!isBioEnroll && payInfo.mode === 'tache' && (
                                <TouchableOpacity
                                  style={[s.editBtn, { borderColor: colors.tealBorder, backgroundColor: colors.tealSoft }]}
                                  onPress={() => {
                                    setTaskEmp(emp);
                                    setTaskTitre('');
                                    setTaskQuantite('1');
                                    setTaskDate(new Date().toISOString().slice(0, 10));
                                  }}
                                >
                                  <Text style={[s.editBtnText, { color: colors.tealText }]}>
                                    Tâches ({empTasksCount})
                                  </Text>
                                </TouchableOpacity>
                              )}
                              {!isBioEnroll && (
                                <TouchableOpacity style={s.editBtn} onPress={() => openEditModal(emp)}>
                                  <Text style={s.editBtnText}>Modifier</Text>
                                </TouchableOpacity>
                              )}
                            </>
                          )}
                        </View>
                      )}
                    </TouchableOpacity>
                  </Card>
                );
              }}
            />
            </>
          )}
        </>
      )}

      {subTab === 'horaires' && canReadHoraires && (
        <>
          <ModuleScopeBar
            entreprises={entList}
            allowAllEnts={false}
            showSite
            showDept
          />

          {horairesList.isLoading ? (
            <Loading />
          ) : horairesList.error ? (
            <ErrorState message={horairesList.error.message} onRetry={horairesList.refetch} />
          ) : (
            <FlatList
              data={filteredHoraires}
              keyExtractor={(h) => String(h.id)}
              contentContainerStyle={{ paddingBottom: 32 }}
              keyboardShouldPersistTaps="handled"
              refreshControl={
                <RefreshControl refreshing={horairesList.isRefetching} onRefresh={horairesList.refetch} />
              }
              ListEmptyComponent={<EmptyState message="Aucun horaire configuré pour cette sélection" />}
              renderItem={({ item: h }) => {
                const sLabel = h.site_nom || (h.site_id ? siteNameMap[String(h.site_id)] : '');
                const dLabel = h.departement_nom || (h.departement_id ? deptNameMap[String(h.departement_id)] : '');
                const scopeLabel = [sLabel, dLabel].filter(Boolean).join(' • ') || 'Global entreprise';
                const overnight = isOvernightHoraire(h.heure_debut, h.heure_fin);
                const metrics = computeHoraireMetrics(h);
                return (
                  <Card>
                    <View style={s.rowBetween}>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <Text style={s.title}>{h.nom}</Text>
                          <Badge label={scopeLabel} tone={sLabel || dLabel ? 'success' : 'neutral'} />
                          {overnight && (
                            <View style={s.nightBadge}>
                              <Ionicons name="moon" size={10} color="#fff" />
                              <Text style={s.nightBadgeText}>Shift de nuit</Text>
                            </View>
                          )}
                        </View>
                        <Text style={s.muted}>
                          {h.heure_debut} – {h.heure_fin}
                          {overnight ? ' (+1j)' : ''}
                          {h.pause_debut && h.pause_fin ? ` (pause ${h.pause_debut}–${h.pause_fin})` : ''}
                          {` • ${metrics.dailyHours}h/j (${metrics.weeklyHours}h/sem.)`}
                        </Text>
                        <Text style={s.muted}>
                          Tolérance : {h.tolerance_retard_min ?? 15} min • Jours :{' '}
                          {String(h.jours_semaine || '1,2,3,4,5')
                            .split(',')
                            .map((d) => WEEK_DAYS.find((w) => w.num === d)?.label || d)
                            .join(', ')}
                        </Text>
                        {(h.date_debut || h.date_fin) && (
                          <Text style={[s.muted, { color: colors.primary, fontWeight: '600', marginTop: 2 }]}>
                            Validité :{' '}
                            {h.date_debut && h.date_fin
                              ? `du ${String(h.date_debut).slice(0, 10)} au ${String(h.date_fin).slice(0, 10)}`
                              : h.date_debut
                                ? `à partir du ${String(h.date_debut).slice(0, 10)}`
                                : `jusqu'au ${String(h.date_fin).slice(0, 10)}`}
                          </Text>
                        )}
                      </View>
                      {canWriteHoraires && (
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                          <TouchableOpacity onPress={() => openDuplicateHoraireModal(h)}>
                            <Ionicons name="copy-outline" size={18} color={colors.teal} />
                          </TouchableOpacity>
                          <TouchableOpacity onPress={() => openEditHoraireModal(h)}>
                            <Ionicons name="create-outline" size={20} color={colors.primary} />
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={() =>
                              Alert.alert('Confirmation', `Archiver l'horaire "${h.nom}" ?`, [
                                { text: 'Annuler', style: 'cancel' },
                                {
                                  text: 'Archiver',
                                  style: 'destructive',
                                  onPress: () => deleteHoraire.mutate(h.id),
                                },
                              ])
                            }
                          >
                            <Ionicons name="trash-outline" size={18} color={colors.danger} />
                          </TouchableOpacity>
                        </View>
                      )}
                    </View>
                  </Card>
                );
              }}
            />
          )}
        </>
      )}

      {subTab === 'feries' && (
        <>
          {entList.length > 0 && (
            <SearchableEnterpriseSelect
              entreprises={entList}
              value={activeEntrepriseForHoraires}
              allowAll={false}
              onChange={(val) => selectEntreprise(val)}
              style={{ marginBottom: 10 }}
            />
          )}

          {canWriteJoursFeries && !feriesUnavailable && activeEntrepriseForHoraires && (
            <Button
              title={`Générer jours fériés ${new Date().getFullYear()} (Burkina)`}
              variant="secondary"
              loading={generateFeries.isPending}
              style={{ marginBottom: 10 }}
              onPress={() =>
                generateFeries.mutate({
                  entreprise_id: activeEntrepriseForHoraires,
                  annee: new Date().getFullYear(),
                })
              }
            />
          )}

          {feries.isLoading ? (
            <Loading />
          ) : feriesUnavailable ? (
            <Card>
              <Text style={s.title}>Jours fériés automatiques (Burkina Faso)</Text>
              <Text style={[s.muted, { marginTop: 6, lineHeight: 19 }]}>
                Les jours fériés légaux du Burkina Faso sont enregistrés automatiquement à la création de chaque entreprise pour le calcul des retards et absences.
              </Text>
            </Card>
          ) : feries.error ? (
            <ErrorState message={feries.error.message} onRetry={feries.refetch} />
          ) : (
            <FlatList
              data={feriesItems}
              keyExtractor={(jf) => String(jf.id)}
              contentContainerStyle={{ paddingBottom: 32 }}
              refreshControl={<RefreshControl refreshing={feries.isRefetching} onRefresh={feries.refetch} />}
              ListEmptyComponent={<EmptyState message="Aucun jour férié configuré" />}
              renderItem={({ item: jf }) => (
                <Card>
                  <View style={s.rowBetween}>
                    <Text style={[s.title, { flex: 1, minWidth: 0 }]}>{jf.nom}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                      <Badge label={jf.date} tone="neutral" />
                      {canWriteJoursFeries && (
                        <TouchableOpacity
                          onPress={() =>
                            Alert.alert('Confirmation', `Supprimer "${jf.nom}" ?`, [
                              { text: 'Annuler', style: 'cancel' },
                              {
                                text: 'Supprimer',
                                style: 'destructive',
                                onPress: () => deleteFerie.mutate(jf.id),
                              },
                            ])
                          }
                        >
                          <Ionicons name="trash-outline" size={18} color={colors.danger} />
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                </Card>
              )}
            />
          )}
        </>
      )}

      {/* Modal Création / Modification Employé / Horaire / Férié */}
      <Modal visible={modalOpen} animationType="slide" transparent onRequestClose={() => setModalOpen(false)}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={s.modalBackdrop}>
            <View style={s.modalSheet}>
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 16 }}>
              <Text style={s.modalTitle}>
                {subTab === 'employes'
                  ? editingEmp
                    ? "Modifier l'employé"
                    : 'Nouvel employé'
                  : subTab === 'horaires'
                    ? editingHoraire
                      ? "Modifier l'horaire"
                      : 'Nouvel horaire'
                    : 'Nouveau jour férié'}
              </Text>

              {subTab === 'employes' && (() => {
                const targetEntObj = entList.find((item) => String(item.id) === String(entrepriseId));
                const autoMatriculePreview = generateCompanyMatricule(
                  targetEntObj?.nom || editingEmp?.entreprise_nom || '',
                  employes.data || [],
                  entrepriseId
                );
                const formHoraires = enrichHorairesWithLocalScope(
                  horairesForForm.data || [],
                  localHoraireScopeMap
                ).filter((h) => !allowedSiteSet || !h.site_id || allowedSiteSet.has(String(h.site_id)));
                const sortedSites = sortByLatest(
                  (sitesForForm.data || []).filter(
                    (st) => !allowedSiteSet || allowedSiteSet.has(String(st.id))
                  )
                );
                const autoLoginPreview = resolveEmployeeLoginEmail({
                  email,
                  telephone,
                  matricule: matricule.trim() || autoMatriculePreview,
                  nom,
                  prenom,
                });

                return (
                <>
                  {!editingEmp && entList.length > 0 && (
                    <>
                      <Text style={s.label}>Entreprise *</Text>
                      <SearchableEnterpriseSelect
                        entreprises={entList}
                        value={entrepriseId}
                        allowAll={false}
                        placeholder="Choisir une entreprise..."
                        onChange={(val) => {
                          setEntrepriseId(val);
                          setSiteId('');
                          setSiteAutoInit(false);
                          setDeptId('');
                          setHoraireId('');
                          setAutoMatchedHoraireId('');
                          setAutoMatchKind('');
                        }}
                        style={{ marginBottom: 10 }}
                      />
                    </>
                  )}

                  {!!entrepriseId && (
                    <>
                      <Text style={s.label}>Site d&apos;affectation</Text>
                      {sortedSites.length === 0 ? (
                        <Text style={[s.muted, { marginBottom: 10 }]}>
                          Aucun site configuré pour cette entreprise
                        </Text>
                      ) : (
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.horizList}>
                          {!allowedSiteSet && (
                            <TouchableOpacity
                              style={[s.chip, !siteId && s.tabChipActive]}
                              onPress={() => {
                                setSiteAutoInit(true);
                                setSiteId('');
                                setDeptId('');
                                if (!editingEmp) {
                                  setHoraireId('');
                                  setAutoMatchedHoraireId('');
                                  setAutoMatchKind('');
                                }
                              }}
                            >
                              <Text style={[s.tabText, !siteId && s.tabTextActive]}>Aucun</Text>
                            </TouchableOpacity>
                          )}
                          {sortedSites.map((st) => (
                            <TouchableOpacity
                              key={st.id}
                              style={[s.chip, String(siteId) === String(st.id) && s.tabChipActive]}
                              onPress={() => {
                                setSiteAutoInit(true);
                                const next =
                                  String(siteId) === String(st.id)
                                    ? allowedSiteSet
                                      ? String(st.id)
                                      : ''
                                    : String(st.id);
                                setSiteId(next);
                                setDeptId('');
                                const { horaire: matched, reason } = findMatchingHoraire(formHoraires, next, '');
                                if (matched) {
                                  setHoraireId(String(matched.id));
                                  setAutoMatchedHoraireId(String(matched.id));
                                  setAutoMatchKind(reason);
                                } else if (!editingEmp && (!horaireId || String(horaireId) === String(autoMatchedHoraireId))) {
                                  setHoraireId('');
                                  setAutoMatchedHoraireId('');
                                  setAutoMatchKind('');
                                }
                              }}
                            >
                              <Text style={[s.tabText, String(siteId) === String(st.id) && s.tabTextActive]}>
                                {st.nom}
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </ScrollView>
                      )}

                      <Text style={s.label}>Département (facultatif)</Text>
                      {!siteId ? (
                        <Text style={[s.muted, { marginBottom: 10 }]}>
                          Sélectionnez d&apos;abord un site pour choisir un département
                        </Text>
                      ) : (
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.horizList}>
                          <TouchableOpacity
                            style={[s.chip, !deptId && s.tabChipActive]}
                            onPress={() => {
                              setDeptId('');
                              const { horaire: matched, reason } = findMatchingHoraire(formHoraires, siteId, '');
                              if (matched) {
                                setHoraireId(String(matched.id));
                                setAutoMatchedHoraireId(String(matched.id));
                                setAutoMatchKind(reason);
                              } else if (String(horaireId) === String(autoMatchedHoraireId)) {
                                setHoraireId('');
                                setAutoMatchedHoraireId('');
                                setAutoMatchKind('');
                              }
                            }}
                          >
                            <Text style={[s.tabText, !deptId && s.tabTextActive]}>Aucun</Text>
                          </TouchableOpacity>
                          {(deptsForForm.data || []).map((d) => (
                            <TouchableOpacity
                              key={d.id}
                              style={[s.chip, String(deptId) === String(d.id) && s.tabChipActive]}
                              onPress={() => {
                                const next = String(deptId) === String(d.id) ? '' : String(d.id);
                                setDeptId(next);
                                const { horaire: matched, reason } = findMatchingHoraire(
                                  formHoraires,
                                  siteId,
                                  next,
                                  next ? d.nom : ''
                                );
                                if (matched) {
                                  setHoraireId(String(matched.id));
                                  setAutoMatchedHoraireId(String(matched.id));
                                  setAutoMatchKind(reason);
                                } else if (String(horaireId) === String(autoMatchedHoraireId)) {
                                  setHoraireId('');
                                  setAutoMatchedHoraireId('');
                                  setAutoMatchKind('');
                                }
                              }}
                            >
                              <Text style={[s.tabText, String(deptId) === String(d.id) && s.tabTextActive]}>
                                {d.nom}
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </ScrollView>
                      )}
                    </>
                  )}

                  <TextInput style={s.input} placeholder="Prénom" placeholderTextColor={colors.textMuted} value={prenom} onChangeText={setPrenom} />
                  <TextInput style={s.input} placeholder="Nom *" placeholderTextColor={colors.textMuted} value={nom} onChangeText={setNom} />
                  <TextInput style={s.input} placeholder="Poste / Fonction" placeholderTextColor={colors.textMuted} value={poste} onChangeText={setPoste} />

                  {canReadHoraires && (
                    <>
                      <Text style={s.label}>Horaire de travail * (obligatoire — base des calculs retards &amp; paie)</Text>
                      {horairesForForm.isLoading ? (
                        <Text style={[s.muted, { marginBottom: 10 }]}>Chargement des horaires...</Text>
                      ) : formHoraires.length === 0 ? (
                        <View style={s.horaireWarnBox}>
                          <Text style={s.horaireWarnText}>
                            Aucun horaire configuré pour cette entreprise. Créez d&apos;abord un horaire pour pouvoir enregistrer un employé.
                          </Text>
                          {canWriteHoraires && (
                            <TouchableOpacity
                              onPress={() => {
                                setModalOpen(false);
                                setSubTab('horaires');
                              }}
                              style={{ marginTop: 6 }}
                            >
                              <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 12 }}>
                                Aller à l&apos;onglet Horaires →
                              </Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      ) : (
                        <>
                          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.horizList}>
                            {formHoraires.map((h) => {
                              const active = String(horaireId) === String(h.id);
                              return (
                                <TouchableOpacity
                                  key={h.id}
                                  style={[s.chip, active && s.tabChipActive]}
                                  onPress={() => {
                                    setAutoMatchedHoraireId('');
                                    setAutoMatchKind('manual');
                                    setHoraireId(String(h.id));
                                  }}
                                >
                                  <Text style={[s.tabText, active && s.tabTextActive]}>
                                    {h.nom} ({h.heure_debut})
                                  </Text>
                                </TouchableOpacity>
                              );
                            })}
                          </ScrollView>
                          {Boolean(autoMatchedHoraireId && String(autoMatchedHoraireId) === String(horaireId)) && (
                            <Text style={{ fontSize: 11, color: colors.successText, fontWeight: '600', marginBottom: 10 }}>
                              {autoMatchKind === 'dept'
                                ? '✓ Horaire affilié au département sélectionné automatiquement.'
                                : '✓ Horaire présélectionné automatiquement selon le site.'}
                            </Text>
                          )}
                        </>
                      )}
                    </>
                  )}

                  <View style={s.sectionDivider}>
                    <Text style={s.sectionTagMuted}>Informations facultatives</Text>
                  </View>

                  <Text style={s.label}>Matricule (facultatif)</Text>
                  <View style={s.inlineRow}>
                    <TextInput
                      style={[s.input, { flex: 1, minWidth: 0, marginBottom: 0 }]}
                      placeholder={`Auto : ${autoMatriculePreview} (si vide)`}
                      placeholderTextColor={colors.textMuted}
                      value={matricule}
                      onChangeText={setMatricule}
                    />
                    {!matricule.trim() && (
                      <TouchableOpacity
                        style={s.inlineActionBtn}
                        onPress={() => setMatricule(autoMatriculePreview)}
                      >
                        <Text style={s.inlineActionText}>Générer</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                  <Text style={[s.muted, { marginTop: 2, marginBottom: 10 }]}>
                    {!editingEmp && !matricule.trim()
                      ? `Sera généré selon l'entreprise : ${autoMatriculePreview}`
                      : 'Personnalisable ou généré automatiquement selon le nom de l’entreprise.'}
                  </Text>

                  <TextInput style={s.input} placeholder="Téléphone / Numéro (facultatif)" placeholderTextColor={colors.textMuted} keyboardType="phone-pad" value={telephone} onChangeText={setTelephone} />
                  <TextInput style={s.input} placeholder="Email (facultatif)" placeholderTextColor={colors.textMuted} keyboardType="email-address" autoCapitalize="none" value={email} onChangeText={setEmail} />

                  <Text style={s.label}>Date d&apos;embauche (facultatif)</Text>
                  <View style={[s.inlineRow, { marginBottom: 10 }]}>
                    <TextInput
                      style={[s.input, { flex: 1, minWidth: 0, marginBottom: 0 }]}
                      placeholder="AAAA-MM-JJ ou calendrier"
                      placeholderTextColor={colors.textMuted}
                      value={dateEmbauche}
                      onChangeText={setDateEmbauche}
                    />
                    <TouchableOpacity
                      style={s.calendarBtn}
                      onPress={() => setCalendarOpen(true)}
                    >
                      <Ionicons name="calendar-outline" size={18} color={colors.primary} />
                      <Text style={s.inlineActionText}>Calendrier</Text>
                    </TouchableOpacity>
                    {!!dateEmbauche && (
                      <TouchableOpacity
                        style={s.clearDateBtn}
                        onPress={() => setDateEmbauche('')}
                      >
                        <Ionicons name="close" size={16} color={colors.danger} />
                      </TouchableOpacity>
                    )}
                  </View>

                  <Text style={s.label}>Type de contrat (facultatif)</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.horizList}>
                    <TouchableOpacity
                      style={[s.chip, !typeContrat && s.tabChipActive]}
                      onPress={() => setTypeContrat('')}
                    >
                      <Text style={[s.tabText, !typeContrat && s.tabTextActive]}>Non précisé</Text>
                    </TouchableOpacity>
                    {CONTRAT_TYPES.map((t) => {
                      const active = typeContrat === t;
                      return (
                        <TouchableOpacity
                          key={t}
                          style={[s.chip, active && s.tabChipActive]}
                          onPress={() => setTypeContrat(active ? '' : t)}
                        >
                          <Text style={[s.tabText, active && s.tabTextActive]}>{t}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>

                  <View style={s.payrollBox}>
                    <Text style={[s.label, { marginBottom: 8 }]}>
                      Rémunération &amp; Paie (facultatif — calcul auto des retenues)
                    </Text>
                    <View style={s.remunGrid}>
                      {REMUN_MODES.map((m) => {
                        const active = modeRemun === m.key;
                        return (
                          <TouchableOpacity
                            key={m.key}
                            style={[s.remunChip, active && s.tabChipActive]}
                            onPress={() => setModeRemun(active ? '' : m.key)}
                          >
                            <Text style={[s.tabText, active && s.tabTextActive]} numberOfLines={1}>
                              {m.label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                    {!!modeRemun && (
                      <>
                        <TextInput
                          style={s.input}
                          keyboardType="numeric"
                          placeholder={
                            modeRemun === 'mensuel'
                              ? 'Salaire mensuel de base (FCFA)'
                              : modeRemun === 'hebdomadaire'
                                ? 'Salaire hebdomadaire (FCFA)'
                                : modeRemun === 'horaire'
                                  ? 'Taux horaire (FCFA / heure)'
                                  : 'Tarif unitaire par tâche (FCFA)'
                          }
                          placeholderTextColor={colors.textMuted}
                          value={salaireBase}
                          onChangeText={setSalaireBase}
                        />
                        {modeRemun === 'tache' && (
                          <TextInput
                            style={s.input}
                            keyboardType="numeric"
                            placeholder="Pénalité forfaitaire si retard (FCFA, optionnel)"
                            placeholderTextColor={colors.textMuted}
                            value={penaliteRetard}
                            onChangeText={setPenaliteRetard}
                          />
                        )}
                        {Number(salaireBase) > 0 && (() => {
                          const selectedHor =
                            formHoraires.find((h) => String(h.id) === String(horaireId)) || null;
                          const prev = resolveEmployeePayroll(
                            {
                              mode_remuneration: modeRemun,
                              salaire_base: Number(salaireBase),
                              taux_penalite_retard: Number(penaliteRetard || 0),
                            },
                            null,
                            selectedHor
                          );
                          return (
                            <View style={s.previewBox}>
                              <Text style={s.previewText}>
                                {modeRemun === 'tache'
                                  ? `Tarif : ${formatCurrency(prev.taskRate)} / tâche${prev.penaliteRetardTache > 0 ? ` • Pénalité retard : −${formatCurrency(prev.penaliteRetardTache)}` : ''}`
                                  : `Taux horaire : ${formatCurrency(prev.hourlyRate)}/h • Retenue : ${prev.minuteRate.toFixed(1)} FCFA/min (${prev.metrics.dailyHours}h/j)`}
                              </Text>
                            </View>
                          );
                        })()}
                      </>
                    )}
                  </View>

                  {!editingEmp && (
                    <View
                      style={[
                        s.payrollBox,
                        { borderColor: colors.infoBorder, backgroundColor: colors.infoSoft },
                      ]}
                    >
                      <View
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
                      >
                        <Ionicons
                          name="checkbox"
                          size={19}
                          color={colors.primary}
                        />
                        <Text style={{ flex: 1, fontSize: 13, fontWeight: '700', color: colors.text }}>
                          Créer automatiquement le compte Employé
                        </Text>
                      </View>
                      <Text style={{ fontSize: 11, color: colors.textMuted, marginTop: 4, lineHeight: 16 }}>
                        Le compte avec le rôle Employé est créé en même temps. Les comptes Gérant / Admin restent créés séparément dans Utilisateurs.
                      </Text>

                      {true && (
                        <View style={{ marginTop: 10 }}>
                          <View
                            style={{
                              backgroundColor: colors.card,
                              borderWidth: 1,
                              borderColor: colors.infoBorder,
                              borderRadius: radius.sm,
                              padding: 8,
                              marginBottom: 8,
                            }}
                          >
                            <Text style={{ fontSize: 12, color: colors.infoText }}>
                              Identifiant : <Text style={{ fontWeight: '700' }}>{autoLoginPreview.loginEmail}</Text>
                            </Text>
                            {!!autoLoginPreview.shortAlias && (
                              <Text style={{ fontSize: 11, color: colors.textMuted, marginTop: 2 }}>
                                Connexion simplifiée : <Text style={{ fontWeight: '700' }}>{autoLoginPreview.shortAlias}</Text>
                              </Text>
                            )}
                          </View>
                          <Text style={s.label}>Mot de passe provisoire (8 caractères min.)</Text>
                          <View style={s.inlineRow}>
                            <TextInput
                              style={[s.input, { flex: 1, minWidth: 0, marginBottom: 0, backgroundColor: colors.card }]}
                              placeholder="Mot de passe provisoire"
                              placeholderTextColor={colors.textMuted}
                              value={accountPassword}
                              onChangeText={setAccountPassword}
                              autoCapitalize="none"
                            />
                            <TouchableOpacity
                              style={s.inlineActionBtn}
                              onPress={() => setAccountPassword(generateTempPassword())}
                            >
                              <Text style={s.inlineActionText}>Régénérer</Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      )}
                    </View>
                  )}

                  <Button
                    title={editingEmp ? 'Enregistrer' : "Créer l'employé"}
                    loading={saveEmploye.isPending}
                    onPress={() => {
                      if (!nom.trim()) return Alert.alert('Erreur', 'Le nom est requis');
                      if (!editingEmp && !entrepriseId) {
                        return Alert.alert('Erreur', 'Veuillez choisir une entreprise');
                      }
                      if (canReadHoraires && (!editingEmp || formHoraires.length > 0) && !horaireId) {
                        return Alert.alert(
                          'Horaire obligatoire',
                          "Veuillez sélectionner un horaire de travail (nécessaire pour calculer les retards et la paie)."
                        );
                      }
                      if (!editingEmp && accountPassword.trim().length < 8) {
                        return Alert.alert(
                          'Mot de passe requis',
                          'Le mot de passe du compte Employé doit contenir au moins 8 caractères.'
                        );
                      }
                      const resolvedMatricule = matricule.trim() || (!editingEmp ? autoMatriculePreview : '');
                      const payNumeric = Number(salaireBase || 0);
                      const penNumeric = Number(penaliteRetard || 0);
                      const empDevise = entById[String(editingEmp?.entreprise_id || entrepriseId)]?.devise || 'FCFA';
                      const payrollFields = {
                        mode_remuneration: modeRemun || undefined,
                        type_remuneration: modeRemun || undefined,
                        salaire_base: payNumeric > 0 ? payNumeric : undefined,
                        taux_horaire: modeRemun === 'horaire' && payNumeric > 0 ? payNumeric : undefined,
                        taux_penalite_retard: penNumeric > 0 ? penNumeric : 0,
                        devise: modeRemun ? empDevise : undefined,
                      };
                      const payload = editingEmp
                        ? {
                            nom: nom.trim(),
                            prenom: prenom.trim(),
                            matricule: resolvedMatricule || null,
                            poste: poste.trim() || null,
                            telephone: telephone.trim() || null,
                            email: email.trim() || null,
                            date_embauche: dateEmbauche.trim() || null,
                            type_contrat: typeContrat || null,
                            site_id: siteId || null,
                            departement_id: deptId || null,
                            ...payrollFields,
                          }
                        : {
                            entreprise_id: entrepriseId,
                            site_id: siteId || undefined,
                            departement_id: deptId || undefined,
                            nom: nom.trim(),
                            prenom: prenom.trim() || undefined,
                            matricule: resolvedMatricule || undefined,
                            poste: poste.trim() || undefined,
                            telephone: telephone.trim() || undefined,
                            email: email.trim() || undefined,
                            date_embauche: dateEmbauche.trim() || undefined,
                            type_contrat: typeContrat || undefined,
                            ...payrollFields,
                          };
                      saveEmploye.mutate({
                        id: editingEmp?.id,
                        payload,
                        horaireToAssign: horaireId || null,
                        localPayroll: {
                          mode_remuneration: modeRemun || '',
                          salaire_base: payNumeric > 0 ? payNumeric : 0,
                          taux_penalite_retard: modeRemun === 'tache' && penNumeric > 0 ? penNumeric : 0,
                          devise: 'FCFA',
                        },
                        accountConfig:
                          !editingEmp
                            ? {
                                enabled: true,
                                email: autoLoginPreview.loginEmail,
                                shortAlias: autoLoginPreview.shortAlias,
                                password: accountPassword.trim(),
                                fullName: [prenom.trim(), nom.trim()].filter(Boolean).join(' '),
                              }
                            : null,
                      });
                    }}
                  />

                  {editingEmp && (
                    <Button
                      title="Archiver cet employé"
                      variant="danger"
                      loading={archiveEmploye.isPending}
                      style={{ marginTop: 10 }}
                      onPress={() =>
                        Alert.alert(
                          'Confirmation',
                          `Archiver ${[editingEmp.prenom, editingEmp.nom].filter(Boolean).join(' ')} ?`,
                          [
                            { text: 'Annuler', style: 'cancel' },
                            {
                              text: 'Archiver',
                              style: 'destructive',
                              onPress: () => archiveEmploye.mutate(editingEmp.id),
                            },
                          ]
                        )
                      }
                    />
                  )}
                </>
                );
              })()}

              {subTab === 'horaires' && (() => {
                const overnight = isOvernightHoraire(heureDebut, heureFin);
                const previewMetrics = computeHoraireMetrics({
                  heure_debut: heureDebut,
                  heure_fin: heureFin,
                  pause_debut: pauseDebut,
                  pause_fin: pauseFin,
                  jours_semaine: selectedDays.join(','),
                  tolerance_retard_min: tolerance,
                });
                const horaireFormSites = (sitesForHoraireForm.data || []).filter(
                  (st) => !allowedSiteSet || allowedSiteSet.has(String(st.id))
                );
                const effectiveHoraireSiteId =
                  horaireSiteId || (allowedSiteSet && horaireFormSites.length > 0 ? String(horaireFormSites[0].id) : '');
                const matchingExistingEmps = (employes.data || []).filter((emp) => {
                  if (isEmpArchived(emp)) return false;
                  if (allowedSiteSet && (!emp.site_id || !allowedSiteSet.has(String(emp.site_id)))) return false;
                  if (horaireEntTarget && String(emp.entreprise_id || '') !== String(horaireEntTarget)) return false;
                  if (horaireDeptId) return String(emp.departement_id || '') === String(horaireDeptId);
                  if (effectiveHoraireSiteId) return String(emp.site_id || '') === String(effectiveHoraireSiteId);
                  return false;
                });

                return (
                <>
                  {!editingHoraire && entList.length > 0 && (
                    <>
                      <Text style={s.label}>Entreprise *</Text>
                      <SearchableEnterpriseSelect
                        entreprises={entList}
                        value={horaireEntTarget}
                        allowAll={false}
                        onChange={(val) => {
                          setHoraireModalEntId(val);
                          setHoraireSiteId('');
                          setHoraireDeptId('');
                        }}
                        style={{ marginBottom: 10 }}
                      />
                    </>
                  )}
                  {Boolean(horaireEntTarget) && (
                    <>
                      <Text style={s.label}>Site (facultatif — toute l&apos;entreprise)</Text>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.horizList}>
                        {!allowedSiteSet && (
                          <TouchableOpacity
                            style={[s.chip, !effectiveHoraireSiteId && s.tabChipActive]}
                            onPress={() => {
                              setHoraireSiteId('');
                              setHoraireDeptId('');
                            }}
                          >
                            <Text style={[s.tabText, !effectiveHoraireSiteId && s.tabTextActive]}>Global</Text>
                          </TouchableOpacity>
                        )}
                        {horaireFormSites.map((st) => (
                          <TouchableOpacity
                            key={st.id}
                            style={[s.chip, String(effectiveHoraireSiteId) === String(st.id) && s.tabChipActive]}
                            onPress={() => {
                              setHoraireSiteId(String(st.id));
                              setHoraireDeptId('');
                            }}
                          >
                            <Text style={[s.tabText, String(effectiveHoraireSiteId) === String(st.id) && s.tabTextActive]}>
                              {st.nom}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </ScrollView>
                    </>
                  )}
                  {Boolean(effectiveHoraireSiteId) && (
                    <>
                      <Text style={s.label}>Département (facultatif)</Text>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.horizList}>
                        <TouchableOpacity
                          style={[s.chip, !horaireDeptId && s.tabChipActive]}
                          onPress={() => setHoraireDeptId('')}
                        >
                          <Text style={[s.tabText, !horaireDeptId && s.tabTextActive]}>Tout le site</Text>
                        </TouchableOpacity>
                        {(deptsForHoraireForm.data || []).map((d) => (
                          <TouchableOpacity
                            key={d.id}
                            style={[s.chip, String(horaireDeptId) === String(d.id) && s.tabChipActive]}
                            onPress={() => setHoraireDeptId(String(d.id))}
                          >
                            <Text style={[s.tabText, String(horaireDeptId) === String(d.id) && s.tabTextActive]}>
                              {d.nom}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </ScrollView>
                    </>
                  )}
                  <TextInput style={s.input} placeholder="Nom de l'horaire *" placeholderTextColor={colors.textMuted} value={horaireNom} onChangeText={setHoraireNom} />
                  <TextInput style={s.input} placeholder="Heure début (HH:MM)" placeholderTextColor={colors.textMuted} value={heureDebut} onChangeText={setHeureDebut} />
                  <TextInput style={s.input} placeholder="Heure fin (HH:MM)" placeholderTextColor={colors.textMuted} value={heureFin} onChangeText={setHeureFin} />
                  <View
                    style={[
                      s.shiftPreviewBox,
                      overnight && { backgroundColor: colors.secondary },
                    ]}
                  >
                    {overnight && <Ionicons name="moon" size={13} color="#fff" />}
                    <Text style={[s.shiftPreviewText, overnight && { color: '#fff' }]}>
                      {overnight
                        ? `Shift de nuit (passage minuit) • ${previewMetrics.dailyHours}h/j (${previewMetrics.weeklyHours}h/sem.)`
                        : `Amplitude : ${previewMetrics.dailyHours}h/jour • ${previewMetrics.weeklyHours}h/semaine`}
                    </Text>
                  </View>
                  <TextInput style={s.input} placeholder="Début pause (HH:MM)" placeholderTextColor={colors.textMuted} value={pauseDebut} onChangeText={setPauseDebut} />
                  <TextInput style={s.input} placeholder="Fin pause (HH:MM)" placeholderTextColor={colors.textMuted} value={pauseFin} onChangeText={setPauseFin} />
                  <Text style={s.label}>Jours travaillés *</Text>
                  <View style={s.daysRow}>
                    {WEEK_DAYS.map((d) => {
                      const active = selectedDays.includes(d.num);
                      return (
                        <TouchableOpacity
                          key={d.num}
                          style={[s.dayChip, active && s.tabChipActive]}
                          onPress={() => toggleDay(d.num)}
                        >
                          <Text style={[s.tabText, active && s.tabTextActive]}>{d.label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  <TextInput style={s.input} placeholder="Tolérance retard (minutes)" placeholderTextColor={colors.textMuted} keyboardType="numeric" value={tolerance} onChangeText={setTolerance} />
                  <TextInput style={s.input} placeholder="Date début validité (AAAA-MM-JJ, facultatif)" placeholderTextColor={colors.textMuted} value={horaireDateDebut} onChangeText={setHoraireDateDebut} />
                  <TextInput style={s.input} placeholder="Date fin validité (AAAA-MM-JJ, facultatif)" placeholderTextColor={colors.textMuted} value={horaireDateFin} onChangeText={setHoraireDateFin} />

                  {matchingExistingEmps.length > 0 && (
                    <TouchableOpacity
                      style={s.retroRow}
                      onPress={() => setApplyHoraireExisting((v) => !v)}
                    >
                      <Ionicons
                        name={applyHoraireExisting ? 'checkbox' : 'square-outline'}
                        size={18}
                        color={colors.successText}
                      />
                      <Text style={s.retroText}>
                        Appliquer aussi aux {matchingExistingEmps.length} employé(s) déjà existant(s) de ce{' '}
                        {horaireDeptId ? 'département' : 'site'}
                      </Text>
                    </TouchableOpacity>
                  )}

                  <Button
                    title={editingHoraire ? 'Enregistrer les modifications' : 'Créer'}
                    loading={saveHoraire.isPending}
                    onPress={() => {
                      const entTarget = horaireEntTarget;
                      if (!horaireNom.trim() || !entTarget) {
                        return Alert.alert('Erreur', 'Nom et entreprise requis');
                      }
                      if (selectedDays.length === 0) {
                        return Alert.alert('Erreur', 'Sélectionnez au moins un jour');
                      }
                      const hhmmRegex = /^([01]\d|2[0-3]):[0-5]\d$/;
                      if (!hhmmRegex.test(heureDebut.trim()) || !hhmmRegex.test(heureFin.trim())) {
                        return Alert.alert('Erreur', 'Les heures de début et de fin doivent être au format HH:MM (ex: 08:00)');
                      }
                      if (pauseDebut.trim() && !hhmmRegex.test(pauseDebut.trim())) {
                        return Alert.alert('Erreur', 'Le début de pause doit être au format HH:MM');
                      }
                      if (pauseFin.trim() && !hhmmRegex.test(pauseFin.trim())) {
                        return Alert.alert('Erreur', 'La fin de pause doit être au format HH:MM');
                      }
                      const debutClean = horaireDateDebut.trim();
                      const finClean = horaireDateFin.trim();
                      if (debutClean && finClean && finClean < debutClean) {
                        return Alert.alert('Erreur', "La date de fin d'horaire doit être postérieure ou égale à la date de début.");
                      }
                      const siteObj = horaireFormSites.find(
                        (st) => String(st.id) === String(effectiveHoraireSiteId)
                      );
                      const deptObj = (deptsForHoraireForm.data || []).find(
                        (d) => String(d.id) === String(horaireDeptId)
                      );
                      saveHoraire.mutate({
                        id: editingHoraire?.id,
                        payload: {
                          entreprise_id: entTarget,
                          site_id: effectiveHoraireSiteId || null,
                          departement_id: horaireDeptId || null,
                          nom: horaireNom.trim(),
                          heure_debut: heureDebut.trim(),
                          heure_fin: heureFin.trim(),
                          pause_debut: pauseDebut.trim() || undefined,
                          pause_fin: pauseFin.trim() || undefined,
                          jours_semaine: selectedDays.join(','),
                          tolerance_retard_min: Math.max(0, Number(tolerance) || 15),
                          date_debut: debutClean || null,
                          date_fin: finClean || null,
                        },
                        localScope: {
                          site_id: effectiveHoraireSiteId || null,
                          departement_id: horaireDeptId || null,
                          site_nom: siteObj?.nom || null,
                          departement_nom: deptObj?.nom || null,
                        },
                        targetEmployeeIds: applyHoraireExisting
                          ? matchingExistingEmps.map((em) => em.id)
                          : [],
                      });
                    }}
                  />
                </>
                );
              })()}

              {subTab === 'feries' && (
                <>
                  <TextInput style={s.input} placeholder="Libellé *" placeholderTextColor={colors.textMuted} value={ferieNom} onChangeText={setFerieNom} />
                  <TextInput style={s.input} placeholder="Date (AAAA-MM-JJ) *" placeholderTextColor={colors.textMuted} value={ferieDate} onChangeText={setFerieDate} />
                  <Button
                    title="Créer"
                    loading={createFerie.isPending}
                    onPress={() => {
                      if (!ferieNom.trim() || !ferieDate.trim()) return Alert.alert('Erreur', 'Libellé et date requis');
                      createFerie.mutate({
                        entreprise_id: activeEntrepriseForHoraires || undefined,
                        nom: ferieNom.trim(),
                        date: ferieDate.trim(),
                      });
                    }}
                  />
                </>
              )}

              <TouchableOpacity style={s.closeBtn} onPress={() => setModalOpen(false)}>
                <Text style={s.closeBtnText}>Annuler</Text>
              </TouchableOpacity>
              </ScrollView>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal Enrôlement Biométrique 5 doigts */}
      <Modal visible={!!enrolEmp} animationType="slide" transparent onRequestClose={() => setEnrolEmp(null)}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={s.modalBackdrop}>
            <View style={s.modalSheet}>
              {enrolEmp && (
                <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 16 }}>
                  <View style={s.rowBetween}>
                    <Text style={[s.modalTitle, { flex: 1, minWidth: 0, textAlign: 'left', marginBottom: 0 }]}>
                      Enrôlement biométrique
                    </Text>
                    <TouchableOpacity onPress={() => empreintesQuery.refetch()} style={{ flexShrink: 0 }}>
                      <Ionicons name="refresh" size={20} color={colors.primary} />
                    </TouchableOpacity>
                  </View>
                <Text style={s.empHighlight}>
                  {[enrolEmp.prenom, enrolEmp.nom].filter(Boolean).join(' ')}
                </Text>
                <Text style={[s.muted, { marginBottom: 12 }]}>
                  {enrolledList.length}/{maxFingers} empreinte(s) enregistrée(s)
                </Text>

                <Text style={s.label}>1. Choisir la pointeuse ESP32 cible</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.horizList}>
                  {availablePointeuses.map((p) => {
                    const online = isTerminalOnline(p);
                    return (
                      <TouchableOpacity
                        key={p.id}
                        style={[s.chip, selectedSerial === p.serial && s.tabChipActive]}
                        onPress={() => setSelectedSerial(p.serial)}
                      >
                        <Text style={[s.tabText, selectedSerial === p.serial && s.tabTextActive]}>
                          {p.nom || p.serial} — {online ? '🟢 En ligne' : '🔴 Hors ligne'}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
                {selectedSerial && (() => {
                  const term = availablePointeuses.find((p) => p.serial === selectedSerial);
                  const online = term ? isTerminalOnline(term) : false;
                  if (!online) {
                    return (
                      <View style={{ padding: 10, backgroundColor: colors.dangerSoft, borderWidth: 1, borderColor: colors.dangerBorder, borderRadius: 8, marginBottom: 10 }}>
                        <Text style={{ color: colors.dangerText, fontSize: 12, fontWeight: '700' }}>
                          ⚠️ Cette pointeuse est hors ligne. L&apos;enrôlement biométrique est bloqué tant que l&apos;appareil n&apos;est pas connecté.
                        </Text>
                      </View>
                    );
                  }
                  return null;
                })()}
                {pointeuses.isError && (
                  <View style={{ padding: 10, backgroundColor: colors.dangerSoft, borderWidth: 1, borderColor: colors.dangerBorder, borderRadius: 8, marginBottom: 10 }}>
                    <Text style={{ color: colors.dangerText, fontSize: 12, fontWeight: '700' }}>
                      {pointeuses.error?.status === 403
                        ? "Droits insuffisants (voir_pointeuses) : votre compte n'a pas accès à la liste des pointeuses. Demandez à l'administrateur d'activer « Voir pointeuses » dans vos droits."
                        : pointeuses.error?.message || 'Impossible de charger les pointeuses.'}
                    </Text>
                  </View>
                )}
                {!pointeuses.isLoading && !pointeuses.isError && availablePointeuses.length === 0 && (
                  <Text style={[s.muted, { color: colors.warning, marginBottom: 10 }]}>
                    Aucune pointeuse rattachée à l&apos;entreprise de cet employé.
                  </Text>
                )}

                <Text style={s.label}>2. Empreintes de l&apos;employé ({maxFingers} emplacements)</Text>
                {dynamicFingerSlots.map((slot, idx) => {
                  const fp = enrolledList[idx];
                  return (
                    <View
                      key={slot.num}
                      style={[s.fingerSlot, fp && { borderColor: colors.successBorder, backgroundColor: colors.successSoft }]}
                    >
                      <View style={{ flex: 1, minWidth: 0, marginRight: 8 }}>
                        <Text style={s.fingerTitle}>
                          {fp?.est_principal ? 'Empreinte principale' : slot.label}
                        </Text>
                        <Text style={s.fingerHint}>
                          {fp ? `Capteur #${fp.finger_id} • ${fp.serial}` : slot.hint}
                        </Text>
                      </View>
                      <View style={{ flexShrink: 0 }}>
                        <Badge
                          label={fp ? 'Enregistrée' : 'Disponible'}
                          tone={fp ? 'success' : 'neutral'}
                        />
                      </View>
                      {fp && fp.serial && fp.finger_id != null && (
                        <TouchableOpacity
                          style={{ marginLeft: 8 }}
                          onPress={() =>
                            Alert.alert(
                              "Supprimer l'empreinte ?",
                              `Capteur #${fp.finger_id} (${fp.serial})`,
                              [
                                { text: 'Annuler', style: 'cancel' },
                                {
                                  text: 'Supprimer',
                                  style: 'destructive',
                                  onPress: () =>
                                    deleteEmpreinte.mutate({
                                      employeId: enrolEmp.id,
                                      serial: fp.serial,
                                      fingerId: fp.finger_id,
                                    }),
                                },
                              ]
                            )
                          }
                        >
                          <Ionicons name="trash-outline" size={18} color={colors.danger} />
                        </TouchableOpacity>
                      )}
                    </View>
                  );
                })}

                {enrolInfo && (
                  <View
                    style={[
                      s.enrolNotice,
                      liveEnrolStatus === 'done' && { borderColor: colors.successBorder, backgroundColor: colors.successSoft },
                      (liveEnrolStatus === 'failed' || liveEnrolStatus === 'expired') && {
                        borderColor: colors.dangerBorder,
                        backgroundColor: colors.dangerSoft,
                      },
                    ]}
                  >
                    <Text style={s.enrolNoticeText}>
                      {liveEnrolStatus === 'done'
                        ? `Empreinte enregistrée avec succès ! (Capteur #${liveEnrol?.finger_id ?? enrolInfo.finger_id} sur ${liveEnrol?.serial || enrolInfo.serial})`
                        : liveEnrolStatus === 'failed' || liveEnrolStatus === 'expired'
                          ? `Échec de l'enrôlement (${liveEnrolStatus}) : ${liveEnrol?.error || 'délai dépassé'}.`
                          : `En attente du doigt sur le capteur... (ID #${enrolInfo.finger_id || liveEnrol?.finger_id || '?'})\n1. Posez le doigt sur la pointeuse ${enrolInfo.serial || liveEnrol?.serial}.\n2. Suivi automatique en cours...`}
                    </Text>
                  </View>
                )}

                <Button
                  title={
                    enrolledList.length >= maxFingers
                      ? `Maximum ${maxFingers} empreintes atteint`
                      : liveEnrolStatus === 'pending'
                        ? 'Capture en cours sur la pointeuse...'
                        : `Enrôler une nouvelle empreinte (${enrolledList.length + 1}/${maxFingers})`
                  }
                  disabled={
                    !selectedSerial ||
                    enrolledList.length >= maxFingers ||
                    liveEnrolStatus === 'pending' ||
                    !(() => {
                      const t = availablePointeuses.find((p) => p.serial === selectedSerial);
                      return t ? isTerminalOnline(t) : false;
                    })()
                  }
                  loading={enroler.isPending}
                  style={{ marginTop: 12 }}
                  onPress={() =>
                    enroler.mutate({
                      id: enrolEmp.id,
                      payload: {
                        serial: selectedSerial,
                        entreprise_id: enrolEmp.entreprise_id,
                      },
                    })
                  }
                />

                <TouchableOpacity style={s.closeBtn} onPress={() => setEnrolEmp(null)}>
                  <Text style={s.closeBtnText}>Fermer</Text>
                </TouchableOpacity>
                </ScrollView>
              )}
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal Tâches effectuées (pour employés rémunérés à la tâche) */}
      <Modal visible={!!taskEmp} animationType="slide" transparent onRequestClose={() => setTaskEmp(null)}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={s.modalBackdrop}>
            <View style={s.modalSheet}>
              {taskEmp && (() => {
                const payInfo = resolveEmployeePayroll(taskEmp, localPayrollMap[String(taskEmp.id)] || null, null);
                const empTasks = taskEmpDetailQuery.data || tasksList.filter((t) => String(t.employe_id) === String(taskEmp.id));
                return (
                  <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 16 }}>
                    <Text style={s.modalTitle}>Tâches effectuées</Text>
                    <Text style={[s.muted, { textAlign: 'center', marginBottom: 12 }]}>
                      {[taskEmp.prenom, taskEmp.nom].filter(Boolean).join(' ')} •{' '}
                      {payInfo.taskRate > 0 ? `${formatCurrency(payInfo.taskRate, payInfo.devise)} / tâche` : 'Tarif tâche non défini'}
                    </Text>
                    <TextInput
                      style={s.input}
                      placeholder="Libellé de la tâche * (ex: Livraison, Montage)"
                      placeholderTextColor={colors.textMuted}
                      value={taskTitre}
                      onChangeText={setTaskTitre}
                    />
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      <TextInput
                        style={[s.input, { width: 84 }]}
                        keyboardType="numeric"
                        placeholder="Qté"
                        placeholderTextColor={colors.textMuted}
                        value={taskQuantite}
                        onChangeText={setTaskQuantite}
                      />
                      <TextInput
                        style={[s.input, { flex: 1, minWidth: 140 }]}
                        placeholder="Date (AAAA-MM-JJ)"
                        placeholderTextColor={colors.textMuted}
                        value={taskDate}
                        onChangeText={setTaskDate}
                      />
                    </View>
                    <Button
                      title="Enregistrer la tâche"
                      loading={createTaskMutation.isPending}
                      style={{ marginBottom: 12, backgroundColor: colors.teal }}
                      onPress={() => {
                        if (!taskTitre.trim()) return Alert.alert('Erreur', 'Libellé requis');
                        createTaskMutation.mutate({
                          employeId: taskEmp.id,
                          payload: {
                            titre: taskTitre.trim(),
                            quantite: Math.max(1, Number(taskQuantite) || 1),
                            date: taskDate.trim() || new Date().toISOString().slice(0, 10),
                          },
                        });
                      }}
                    />
                    {taskEmpDetailQuery.isLoading ? (
                      <ActivityIndicator size="small" color={colors.primary} style={{ marginVertical: 12 }} />
                    ) : empTasks.length === 0 ? (
                      <Text style={[s.muted, { textAlign: 'center', paddingVertical: 12 }]}>
                        Aucune tâche enregistrée pour cet employé.
                      </Text>
                    ) : (
                      empTasks.map((t) => (
                        <View key={t.id} style={s.fingerSlot}>
                          <View style={{ flex: 1, minWidth: 0, marginRight: 8 }}>
                            <Text style={s.fingerTitle}>{t.titre} × {t.quantite}</Text>
                            <Text style={s.fingerHint}>
                              {String(t.date || '').slice(0, 10)}
                              {payInfo.taskRate > 0 ? ` • ${formatCurrency(t.quantite * payInfo.taskRate, payInfo.devise)}` : ''}
                            </Text>
                          </View>
                          <TouchableOpacity
                            style={{ flexShrink: 0 }}
                            disabled={deleteTaskMutation.isPending}
                            onPress={() =>
                              Alert.alert(
                                'Supprimer cette tâche ?',
                                `${t.titre} × ${t.quantite}`,
                                [
                                  { text: 'Annuler', style: 'cancel' },
                                  {
                                    text: 'Supprimer',
                                    style: 'destructive',
                                    onPress: () => deleteTaskMutation.mutate({ employeId: taskEmp.id, taskId: t.id }),
                                  },
                                ]
                              )
                            }
                          >
                            <Ionicons name="trash-outline" size={18} color={colors.danger} />
                          </TouchableOpacity>
                        </View>
                      ))
                    )}
                    <TouchableOpacity style={s.closeBtn} onPress={() => setTaskEmp(null)}>
                      <Text style={s.closeBtnText}>Fermer</Text>
                    </TouchableOpacity>
                  </ScrollView>
                );
              })()}
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal Actions Groupées (en lot) */}
      <Modal visible={bulkModalOpen} animationType="slide" transparent onRequestClose={() => !bulkBusy && setBulkModalOpen(false)}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={s.modalBackdrop}>
            <View style={s.modalSheet}>
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 16 }}>
                <Text style={s.modalTitle}>
                  Actions groupées ({selectedEmpIds.length})
                </Text>
                <View style={s.tabsRow}>
                  {[
                    ['horaire', 'Horaire'],
                    ['affectation', 'Site / Dépt'],
                    ['contrat', 'Contrat'],
                  ].map(([k, lbl]) => (
                    <TouchableOpacity
                      key={k}
                      style={[s.tabChip, bulkActionTab === k && s.tabChipActive]}
                      onPress={() => setBulkActionTab(k)}
                    >
                      <Text style={[s.tabText, bulkActionTab === k && s.tabTextActive]}>{lbl}</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {bulkActionTab === 'horaire' && (
                  <>
                    <Text style={s.label}>Horaire à attribuer</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.horizList}>
                      {(horairesForBulk.data || [])
                        .filter((h) => !allowedSiteSet || !h.site_id || allowedSiteSet.has(String(h.site_id)))
                        .map((h) => (
                          <TouchableOpacity
                            key={h.id}
                            style={[s.chip, String(bulkHoraireId) === String(h.id) && s.tabChipActive]}
                            onPress={() => setBulkHoraireId(String(h.id))}
                          >
                            <Text style={[s.tabText, String(bulkHoraireId) === String(h.id) && s.tabTextActive]}>
                              {h.nom} ({h.heure_debut})
                            </Text>
                          </TouchableOpacity>
                        ))}
                    </ScrollView>
                  </>
                )}

                {bulkActionTab === 'affectation' && (() => {
                  const bulkSites = (sitesForBulk.data || []).filter(
                    (st) => !allowedSiteSet || allowedSiteSet.has(String(st.id))
                  );
                  return (
                  <>
                    <Text style={s.label}>Nouveau site</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.horizList}>
                      {!allowedSiteSet && (
                        <TouchableOpacity
                          style={[s.chip, !bulkSiteId && s.tabChipActive]}
                          onPress={() => {
                            setBulkSiteId('');
                            setBulkDeptId('');
                          }}
                        >
                          <Text style={[s.tabText, !bulkSiteId && s.tabTextActive]}>Aucun</Text>
                        </TouchableOpacity>
                      )}
                      {bulkSites.map((st) => (
                        <TouchableOpacity
                          key={st.id}
                          style={[s.chip, String(bulkSiteId) === String(st.id) && s.tabChipActive]}
                          onPress={() => {
                            setBulkSiteId(String(st.id));
                            setBulkDeptId('');
                          }}
                        >
                          <Text style={[s.tabText, String(bulkSiteId) === String(st.id) && s.tabTextActive]}>
                            {st.nom}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                    {!!bulkSiteId && (
                      <>
                        <Text style={s.label}>Nouveau département (facultatif)</Text>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.horizList}>
                          <TouchableOpacity
                            style={[s.chip, !bulkDeptId && s.tabChipActive]}
                            onPress={() => setBulkDeptId('')}
                          >
                            <Text style={[s.tabText, !bulkDeptId && s.tabTextActive]}>Aucun</Text>
                          </TouchableOpacity>
                          {(deptsForBulk.data || []).map((d) => (
                            <TouchableOpacity
                              key={d.id}
                              style={[s.chip, String(bulkDeptId) === String(d.id) && s.tabChipActive]}
                              onPress={() => setBulkDeptId(String(d.id))}
                            >
                              <Text style={[s.tabText, String(bulkDeptId) === String(d.id) && s.tabTextActive]}>
                                {d.nom}
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </ScrollView>
                      </>
                    )}
                  </>
                  );
                })()}

                {bulkActionTab === 'contrat' && (
                  <>
                    <Text style={s.label}>Type de contrat</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.horizList}>
                      {CONTRAT_TYPES.map((t) => (
                        <TouchableOpacity
                          key={t}
                          style={[s.chip, bulkContrat === t && s.tabChipActive]}
                          onPress={() => setBulkContrat(t)}
                        >
                          <Text style={[s.tabText, bulkContrat === t && s.tabTextActive]}>{t}</Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </>
                )}

                <Button
                  title={bulkBusy ? `Traitement ${bulkProgress}...` : `Appliquer à ${selectedEmpIds.length} employé(s)`}
                  loading={bulkBusy}
                  onPress={handleBulkSubmit}
                />
                <TouchableOpacity style={s.closeBtn} disabled={bulkBusy} onPress={() => setBulkModalOpen(false)}>
                  <Text style={s.closeBtnText}>Annuler</Text>
                </TouchableOpacity>
              </ScrollView>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal Import Excel (.xlsx / .xls) & CSV */}
      <Modal visible={importModalOpen} animationType="slide" transparent onRequestClose={() => !importBusy && setImportModalOpen(false)}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={s.modalBackdrop}>
            <View style={s.modalSheet}>
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 16 }}>
                <Text style={s.modalTitle}>Importer Excel / CSV</Text>
                <Text style={[s.muted, { textAlign: 'center', marginBottom: 12 }]}>
                  Formats acceptés : .xlsx, .xls, .csv. Les matricules vides sont générés automatiquement.
                </Text>

                {!!importErr && (
                  <View style={s.importErrorBox}>
                    <Text style={s.importErrorText}>{importErr}</Text>
                  </View>
                )}

                {entList.length > 0 && (
                  <>
                    <Text style={s.label}>Entreprise cible *</Text>
                    <SearchableEnterpriseSelect
                      entreprises={entList}
                      value={importEntId}
                      allowAll={false}
                      onChange={(val) => {
                        setImportEntId(val);
                        setImportSiteId('');
                        setImportDeptId('');
                        setImportHoraireId('');
                      }}
                      style={{ marginBottom: 10 }}
                    />
                  </>
                )}

                {!!importEntId && (() => {
                  const importSites = (sitesForImport.data || []).filter(
                    (st) => !allowedSiteSet || allowedSiteSet.has(String(st.id))
                  );
                  const importHoraires = (horairesForImport.data || []).filter(
                    (h) => !allowedSiteSet || !h.site_id || allowedSiteSet.has(String(h.site_id))
                  );
                  const activeImportSiteId =
                    importSiteId || (allowedSiteSet && importSites[0] ? String(importSites[0].id) : '');
                  return (
                  <>
                    <Text style={s.label}>Site par défaut (facultatif)</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.horizList}>
                      {!allowedSiteSet && (
                        <TouchableOpacity
                          style={[s.chip, !activeImportSiteId && s.tabChipActive]}
                          onPress={() => {
                            setImportSiteId('');
                            setImportDeptId('');
                          }}
                        >
                          <Text style={[s.tabText, !activeImportSiteId && s.tabTextActive]}>Aucun</Text>
                        </TouchableOpacity>
                      )}
                      {importSites.map((st) => (
                        <TouchableOpacity
                          key={st.id}
                          style={[s.chip, String(activeImportSiteId) === String(st.id) && s.tabChipActive]}
                          onPress={() => {
                            setImportSiteId(String(st.id));
                            setImportDeptId('');
                          }}
                        >
                          <Text style={[s.tabText, String(activeImportSiteId) === String(st.id) && s.tabTextActive]}>
                            {st.nom}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>

                    {!!activeImportSiteId && (
                      <>
                        <Text style={s.label}>Département par défaut (facultatif)</Text>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.horizList}>
                          <TouchableOpacity
                            style={[s.chip, !importDeptId && s.tabChipActive]}
                            onPress={() => setImportDeptId('')}
                          >
                            <Text style={[s.tabText, !importDeptId && s.tabTextActive]}>Aucun</Text>
                          </TouchableOpacity>
                          {(deptsForImportSite.data || []).map((d) => (
                            <TouchableOpacity
                              key={d.id}
                              style={[s.chip, String(importDeptId) === String(d.id) && s.tabChipActive]}
                              onPress={() => setImportDeptId(String(d.id))}
                            >
                              <Text style={[s.tabText, String(importDeptId) === String(d.id) && s.tabTextActive]}>
                                {d.nom}
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </ScrollView>
                      </>
                    )}

                    <Text style={s.label}>Horaire de repli (auto par dépt/site sinon)</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.horizList}>
                      <TouchableOpacity
                        style={[s.chip, !importHoraireId && s.tabChipActive]}
                        onPress={() => setImportHoraireId('')}
                      >
                        <Text style={[s.tabText, !importHoraireId && s.tabTextActive]}>Auto</Text>
                      </TouchableOpacity>
                      {importHoraires.map((h) => (
                        <TouchableOpacity
                          key={h.id}
                          style={[s.chip, String(importHoraireId) === String(h.id) && s.tabChipActive]}
                          onPress={() => setImportHoraireId(String(h.id))}
                        >
                          <Text style={[s.tabText, String(importHoraireId) === String(h.id) && s.tabTextActive]}>
                            {h.nom}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </>
                  );
                })()}

                <View style={[s.inlineRow, { marginBottom: 10 }]}>
                  <TouchableOpacity
                    style={[s.inlineActionBtn, { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 }]}
                    onPress={async () => {
                      try {
                        const entObj = entById[String(importEntId)];
                        const stObj = (sitesForImport.data || []).find((x) => String(x.id) === String(importSiteId));
                        const dpObj = (deptsForImportSite.data || []).find((x) => String(x.id) === String(importDeptId));
                        const horObj = (horairesForImport.data || []).find((x) => String(x.id) === String(importHoraireId));
                        await downloadEmployeeTemplateXlsx(entObj?.nom || 'entreprise', {
                          siteNom: stObj?.nom || '',
                          deptNom: dpObj?.nom || '',
                          horaireNom: horObj?.nom || '',
                        });
                      } catch (err) {
                        setImportErr(err.message || 'Impossible de générer le modèle Excel');
                      }
                    }}
                  >
                    <Ionicons name="download-outline" size={15} color={colors.primary} />
                    <Text style={s.inlineActionText}>Modèle (.xlsx)</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[s.inlineActionBtn, { flex: 1, borderColor: colors.tealBorder, backgroundColor: colors.tealSoft, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 }]}
                    onPress={async () => {
                      setImportErr('');
                      try {
                        const res = await pickAndParseSpreadsheet();
                        if (!res) return;
                        setImportRows(res.rows || []);
                        setImportSourceLabel(`${res.fileName} (${res.rows?.length || 0} ligne(s))`);
                      } catch (err) {
                        setImportErr(err.message || 'Impossible de lire ce fichier Excel/CSV');
                      }
                    }}
                  >
                    <Ionicons name="cloud-upload-outline" size={15} color={colors.tealText} />
                    <Text style={[s.inlineActionText, { color: colors.tealText }]}>Choisir fichier</Text>
                  </TouchableOpacity>
                </View>

                <TouchableOpacity
                  onPress={() => setImportPasteOpen((v) => !v)}
                  style={{ marginBottom: 10 }}
                >
                  <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '600', textDecorationLine: 'underline' }}>
                    {importPasteOpen ? 'Masquer la zone de collage' : 'Ou coller directement depuis Excel / CSV'}
                  </Text>
                </TouchableOpacity>

                {importPasteOpen && (
                  <View style={{ marginBottom: 10 }}>
                    <TextInput
                      style={[s.input, { minHeight: 80, textAlignVertical: 'top', fontSize: 12 }]}
                      multiline
                      placeholder={'Prénom\tNom\tPoste\tTéléphone\nAminata\tOuédraogo\tRH\t+22670000001'}
                      placeholderTextColor={colors.textMuted}
                      value={importPasteText}
                      onChangeText={setImportPasteText}
                    />
                    <TouchableOpacity
                      style={s.editBtn}
                      onPress={() => {
                        const res = parseSpreadsheetText(importPasteText);
                        setImportRows(res.rows || []);
                        setImportSourceLabel(`Texte collé (${res.rows?.length || 0} ligne(s))`);
                      }}
                    >
                      <Text style={s.editBtnText}>Analyser le texte collé</Text>
                    </TouchableOpacity>
                  </View>
                )}

                {!!importSourceLabel && (
                  <Text style={{ fontSize: 12, fontWeight: '700', color: colors.successText, marginBottom: 8 }}>
                    ✓ {importSourceLabel}
                  </Text>
                )}

                {importRows.length >= MAX_IMPORT_ROWS && (
                  <View style={[s.importErrorBox, { backgroundColor: colors.warningSoft, borderColor: colors.warningBorder }]}>
                    <Text style={[s.importErrorText, { color: colors.warningText }]}>
                      Import plafonné à {MAX_IMPORT_ROWS} lignes par lot. Découpez votre fichier si nécessaire.
                    </Text>
                  </View>
                )}

                {importRows.length > 0 && (
                  <View style={s.importPreviewBox}>
                    {importRows.slice(0, 25).map((r, idx) => (
                      <View
                        key={idx}
                        style={[
                          s.importPreviewRow,
                          idx === Math.min(importRows.length, 25) - 1 && { borderBottomWidth: 0 },
                        ]}
                      >
                        <Text style={{ fontSize: 12, fontWeight: '700', color: colors.text }}>
                          {[r.prenom, r.nom].filter(Boolean).join(' ') || '(Sans nom)'}
                        </Text>
                        <Text style={{ fontSize: 11, color: colors.textMuted }}>
                          {[r.poste, r.departement, r.type_contrat, r.salaire_base]
                            .filter(Boolean)
                            .join(' • ') || 'Aucune métadonnée'}
                        </Text>
                      </View>
                    ))}
                    {importRows.length > 25 && (
                      <Text style={[s.muted, { padding: 6 }]}>
                        + {importRows.length - 25} autre(s) ligne(s)...
                      </Text>
                    )}
                  </View>
                )}

                <Button
                  title={
                    importBusy
                      ? importStatusMsg || 'Import en cours...'
                      : `Importer ${importRows.filter((r) => String(r.nom || '').trim()).length} employé(s)`
                  }
                  style={{ backgroundColor: colors.teal }}
                  disabled={importBusy || importRows.filter((r) => String(r.nom || '').trim()).length === 0}
                  loading={importBusy}
                  onPress={handleRunImport}
                />
                <TouchableOpacity style={s.closeBtn} disabled={importBusy} onPress={() => setImportModalOpen(false)}>
                  <Text style={s.closeBtnText}>Fermer</Text>
                </TouchableOpacity>
              </ScrollView>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <CalendarPickerModal
        visible={calendarOpen}
        value={dateEmbauche}
        title="Date d'embauche (facultatif)"
        onSelect={setDateEmbauche}
        onClose={() => setCalendarOpen(false)}
      />

      <Modal
        visible={!!createdCredsModal}
        animationType="fade"
        transparent
        onRequestClose={() => setCreatedCredsModal(null)}
      >
        <View style={s.modalBackdrop}>
          <View style={[s.modalSheet, { borderRadius: 20, margin: 16 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <Ionicons name="key-outline" size={22} color={colors.success} />
              <Text style={[s.modalTitle, { marginBottom: 0, textAlign: 'left' }]}>
                Compte Employé créé
              </Text>
            </View>
            <Text style={{ fontSize: 13, color: colors.textMuted, marginBottom: 12, lineHeight: 19 }}>
              Transmettez ces identifiants à{' '}
              <Text style={{ fontWeight: '700', color: colors.text }}>
                {createdCredsModal?.fullName || 'l’employé'}
              </Text>{' '}
              pour sa connexion à l&apos;application.
            </Text>
            <View
              style={{
                borderRadius: 10,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.surfaceMuted,
                padding: 12,
                marginBottom: 14,
              }}
            >
              <Text style={s.label}>Identifiant (Email)</Text>
              <Text selectable style={{ fontSize: 13.5, fontWeight: '700', color: colors.text, marginBottom: 8 }}>
                {createdCredsModal?.email}
              </Text>
              {!!createdCredsModal?.shortAlias && (
                <>
                  <Text style={s.label}>Ou numéro / matricule</Text>
                  <Text selectable style={{ fontSize: 13.5, fontWeight: '700', color: colors.primary, marginBottom: 8 }}>
                    {createdCredsModal.shortAlias}
                  </Text>
                </>
              )}
              <Text style={s.label}>Mot de passe provisoire</Text>
              <Text selectable style={{ fontSize: 15, fontWeight: '700', color: colors.text }}>
                {createdCredsModal?.password}
              </Text>
            </View>
            {!!createdCredsModal?.entries?.length && createdCredsModal.entries.length > 1 && (
              <ScrollView style={{ maxHeight: 180, marginBottom: 10 }}>
                {createdCredsModal.entries.map((entry, index) => (
                  <View key={`${entry.email}-${index}`} style={{ paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: colors.text }}>{entry.fullName || entry.email}</Text>
                    <Text selectable style={{ fontSize: 12, color: colors.primary }}>{entry.shortAlias || entry.email}</Text>
                    <Text selectable style={{ fontSize: 12, color: colors.textMuted }}>Mot de passe : {entry.password}</Text>
                  </View>
                ))}
              </ScrollView>
            )}
            <Button
              title="Partager les identifiants"
              onPress={() => {
                if (!createdCredsModal) return;
                if (createdCredsModal.entries?.length > 1) {
                  const batchMessage = createdCredsModal.entries
                    .map((entry) => `${entry.fullName || entry.email}\nIdentifiant : ${entry.shortAlias || entry.email}\nMot de passe : ${entry.password}`)
                    .join('\n\n');
                  Share.share({ message: batchMessage }).catch(() => {});
                  return;
                }
                const msg = [
                  `Accès TalentSphere (${createdCredsModal.fullName || 'Employé'})`,
                  `Identifiant : ${createdCredsModal.shortAlias || createdCredsModal.email}`,
                  createdCredsModal.shortAlias ? `Email complet : ${createdCredsModal.email}` : null,
                  `Mot de passe : ${createdCredsModal.password}`,
                ]
                  .filter(Boolean)
                  .join('\n');
                Share.share({ message: msg }).catch(() => {});
              }}
            />
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
              <TouchableOpacity
                style={[s.toolBtn, { flex: 1, justifyContent: 'center', borderColor: colors.tealBorder, backgroundColor: colors.tealSoft }]}
                onPress={() => {
                  if (!createdCredsModal) return;
                  const list = createdCredsModal.entries?.length
                    ? createdCredsModal.entries
                    : [createdCredsModal];
                  exportToPDF({
                    title: 'Fiche identifiants de connexion',
                    subtitle: `${list.length} compte(s) employé • Document confidentiel`,
                    filename: `identifiants-${new Date().toISOString().slice(0, 10)}.pdf`,
                    headers: ['Nom complet', 'Identifiant', 'Email technique', 'Mot de passe'],
                    rows: list.map((it) => [
                      it.fullName || '-',
                      it.shortAlias || it.email || '-',
                      it.email || '-',
                      it.password || '-',
                    ]),
                  });
                }}
              >
                <Ionicons name="download-outline" size={15} color={colors.tealText} />
                <Text style={[s.toolBtnText, { color: colors.tealText }]}>Télécharger PDF</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.toolBtn, { flex: 1, justifyContent: 'center' }]}
                onPress={() => {
                  if (!createdCredsModal) return;
                  const list = createdCredsModal.entries?.length
                    ? createdCredsModal.entries
                    : [createdCredsModal];
                  printTableDocument({
                    title: 'Fiche identifiants de connexion',
                    subtitle: `${list.length} compte(s) employé • Document confidentiel`,
                    headers: ['Nom complet', 'Identifiant', 'Email technique', 'Mot de passe'],
                    rows: list.map((it) => [
                      it.fullName || '-',
                      it.shortAlias || it.email || '-',
                      it.email || '-',
                      it.password || '-',
                    ]),
                  });
                }}
              >
                <Ionicons name="print-outline" size={15} color={colors.text} />
                <Text style={s.toolBtnText}>Imprimer</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity style={s.closeBtn} onPress={() => setCreatedCredsModal(null)}>
              <Text style={[s.closeBtnText, { color: colors.primary }]}>Fermer</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal
        visible={credsDirectoryOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setCredsDirectoryOpen(false)}
      >
        <View style={s.modalBackdrop}>
          <View style={s.modalSheet}>
            {(() => {
              const handleResetEmpPassword = async (emp) => {
                const preview = getEmployeeLoginPreview(emp);
                const newPwd = generateTempPassword();
                const fullName = [emp.prenom, emp.nom].filter(Boolean).join(' ') || `Employé #${emp.id}`;
                setResettingCredEmpId(String(emp.id));
                try {
                  let usersList = [];
                  try {
                    usersList = await utilisateursApi.list();
                  } catch {
                    usersList = [];
                  }
                  const existingUser = (usersList || []).find(
                    (u) =>
                      (u.employe_id != null && String(u.employe_id) === String(emp.id)) ||
                      String(u.email || '').toLowerCase() === String(preview.loginEmail).toLowerCase()
                  );
                  let finalEmail = existingUser?.email || preview.loginEmail;
                  if (existingUser?.id) {
                    const updated = await utilisateursApi.update(existingUser.id, {
                      password: newPwd,
                    });
                    if (updated?.email) finalEmail = updated.email;
                  } else {
                    const created = await utilisateursApi.create({
                      email: preview.loginEmail,
                      password: newPwd,
                      role: ROLES.EMPLOYE,
                      entreprise_id: emp.entreprise_id || undefined,
                      employe_id: emp.id,
                    });
                    if (created?.email) finalEmail = created.email;
                  }
                  const nextMap = await saveEmployeeCredential({
                    employeId: emp.id,
                    entrepriseId: emp.entreprise_id || null,
                    fullName,
                    email: finalEmail,
                    shortAlias: String(finalEmail).endsWith('@employe.local')
                      ? String(finalEmail).replace(/@employe\.local$/i, '')
                      : preview.shortAlias,
                    password: newPwd,
                  });
                  setSavedCredsMap(nextMap || {});
                  qc.invalidateQueries({ queryKey: ['utilisateurs'] });
                  Alert.alert('Mot de passe mis à jour', `${fullName}\nIdentifiant : ${preview.displayLogin}\nMot de passe : ${newPwd}`);
                } catch (err) {
                  Alert.alert('Erreur', err?.message || `Impossible de réinitialiser l’accès de ${fullName}`);
                } finally {
                  setResettingCredEmpId('');
                }
              };

              const qCred = credsSearch.trim().toLowerCase();
              const dirRows = bioScopedEmployes
                .map((emp) => {
                  const saved = savedCredsMap[String(emp.id)] || null;
                  const preview = getEmployeeLoginPreview(emp);
                  const fullName =
                    [emp.prenom, emp.nom].filter(Boolean).join(' ') || `Employé #${emp.id}`;
                  const loginName = saved?.shortAlias || saved?.email || preview.displayLogin;
                  const fullEmail = saved?.email || preview.loginEmail;
                  const passwordVal = saved?.password || '';
                  return { emp, fullName, loginName, fullEmail, passwordVal };
                })
                .filter((item) => {
                  if (!qCred) return true;
                  const hay = `${item.fullName} ${item.loginName} ${item.fullEmail} ${item.emp.poste || ''} ${item.emp.telephone || ''} ${item.emp.matricule || ''}`.toLowerCase();
                  return hay.includes(qCred);
                });

              return (
                <>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                      <Ionicons name="key-outline" size={20} color={colors.primary} />
                      <Text style={[s.modalTitle, { marginBottom: 0, textAlign: 'left', fontSize: 17 }]}>
                        Identifiants employés
                      </Text>
                    </View>
                    <TouchableOpacity onPress={() => setCredsDirectoryOpen(false)}>
                      <Ionicons name="close" size={22} color={colors.textMuted} />
                    </TouchableOpacity>
                  </View>
                  <Text style={{ fontSize: 12, color: colors.textMuted, marginBottom: 10, lineHeight: 17 }}>
                    Liste « Nom de connexion || Mot de passe » de la session courante (les exports en masse de mots de passe en clair sont désactivés par sécurité).
                  </Text>
                  <TextInput
                    style={s.input}
                    placeholder="Rechercher employé, téléphone, matricule..."
                    placeholderTextColor={colors.textMuted}
                    value={credsSearch}
                    onChangeText={setCredsSearch}
                  />
                  <ScrollView style={{ maxHeight: 360 }}>
                    {dirRows.length === 0 ? (
                      <Text style={{ textAlign: 'center', color: colors.textMuted, paddingVertical: 18 }}>
                        Aucun employé correspondant dans ce périmètre.
                      </Text>
                    ) : (
                      dirRows.map(({ emp, fullName, loginName, fullEmail, passwordVal }) => {
                        const isBusy = resettingCredEmpId === String(emp.id);
                        const isCopied = credsDirCopiedId === String(emp.id);
                        return (
                          <View
                            key={emp.id}
                            style={{
                              borderRadius: 10,
                              borderWidth: 1,
                              borderColor: colors.border,
                              backgroundColor: colors.surfaceMuted,
                              padding: 10,
                              marginBottom: 8,
                            }}
                          >
                            <Text style={{ fontWeight: '700', fontSize: 14, color: colors.text }}>
                              {fullName}
                            </Text>
                            {!!emp.poste && (
                              <Text style={{ fontSize: 11.5, color: colors.textMuted }}>{emp.poste}</Text>
                            )}
                            <Text selectable style={{ fontSize: 12.5, marginTop: 4, color: colors.primary, fontWeight: '700' }}>
                              {loginName}{' '}
                              <Text style={{ color: colors.textMuted, fontWeight: '400' }}>||</Text>{' '}
                              <Text style={{ color: passwordVal ? colors.text : colors.textMuted, fontWeight: passwordVal ? '700' : '400' }}>
                                {passwordVal || 'Mot de passe non enregistré ici'}
                              </Text>
                            </Text>
                            {!!fullEmail && fullEmail !== loginName && (
                              <Text selectable style={{ fontSize: 11, color: colors.textMuted, marginTop: 2 }}>
                                Email technique : {fullEmail}
                              </Text>
                            )}
                            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                              {!!passwordVal && (
                                <TouchableOpacity
                                  style={s.toolBtn}
                                  onPress={async () => {
                                    const txt = `${fullName}\nNom de connexion : ${loginName}\nMot de passe : ${passwordVal}`;
                                    await Clipboard.setStringAsync(txt);
                                    setCredsDirCopiedId(String(emp.id));
                                  }}
                                >
                                  <Ionicons name="copy-outline" size={14} color={isCopied ? colors.successText : colors.text} />
                                  <Text style={[s.toolBtnText, isCopied && { color: colors.successText }]}>
                                    {isCopied ? 'Copié ✓' : 'Copier'}
                                  </Text>
                                </TouchableOpacity>
                              )}
                              {canCreateAccount && (
                                <TouchableOpacity
                                  style={[s.toolBtn, { borderColor: colors.primary, backgroundColor: colors.accentSurface }]}
                                  disabled={isBusy}
                                  onPress={() => handleResetEmpPassword(emp)}
                                >
                                  <Ionicons name="refresh-outline" size={14} color={colors.primary} />
                                  <Text style={[s.toolBtnText, { color: colors.primary }]}>
                                    {isBusy ? 'En cours...' : passwordVal ? 'Réinitialiser' : 'Générer'}
                                  </Text>
                                </TouchableOpacity>
                              )}
                            </View>
                          </View>
                        );
                      })
                    )}
                  </ScrollView>
                  <TouchableOpacity style={s.closeBtn} onPress={() => setCredsDirectoryOpen(false)}>
                    <Text style={[s.closeBtnText, { color: colors.primary }]}>Fermer</Text>
                  </TouchableOpacity>
                </>
              );
            })()}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const makeSForTheme = () => StyleSheet.create({
  container: { flex: 1, padding: spacing.md, backgroundColor: colors.background },
  tabsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  tabChip: {
    flex: 1,
    minWidth: 88,
    paddingHorizontal: 6,
    paddingVertical: 8,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  tabText: { fontSize: 12, fontWeight: '600', color: colors.text, textAlign: 'center' },
  tabTextActive: { color: '#fff' },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.sm,
  },
  addBtnText: { color: '#fff', fontWeight: '600', fontSize: 13 },
  horizFilter: { marginBottom: 10, flexGrow: 0 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  title: { fontSize: 15, fontWeight: '700', color: colors.text },
  muted: { fontSize: 12, color: colors.textMuted, marginTop: 3 },
  enrolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.accentSurface,
  },
  enrolText: { fontSize: 12, fontWeight: '600', color: colors.primary },
  editBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  editBtnText: { fontSize: 12, fontWeight: '600', color: colors.text },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  modalSheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: Platform.OS === 'android' ? 28 : 20,
    maxHeight: '90%',
  },
  modalTitle: { fontSize: 20, fontWeight: '700', color: colors.primary, marginBottom: 12, textAlign: 'center' },
  empHighlight: { fontSize: 15, fontWeight: '700', color: colors.text },
  label: { fontSize: 12, fontWeight: '700', color: colors.textMuted, marginBottom: 6 },
  input: {
    backgroundColor: colors.surfaceMuted,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 12,
    marginBottom: 10,
  },
  horizList: { marginBottom: 12, flexGrow: 0 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    marginRight: 6,
  },
  daysRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  dayChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  remunGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  remunChip: {
    flexBasis: '47%',
    flexGrow: 1,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: 'center',
  },
  fingerSlot: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 8,
  },
  fingerTitle: { fontSize: 14, fontWeight: '600', color: colors.text },
  fingerHint: { fontSize: 11, color: colors.textMuted },
  enrolNotice: {
    backgroundColor: colors.accentSurface,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radius.md,
    padding: 12,
    marginTop: 6,
  },
  enrolNoticeText: { fontSize: 13, color: colors.text, lineHeight: 20 },
  closeBtn: { padding: 14, alignItems: 'center' },
  closeBtnText: { color: colors.danger, fontSize: 15, fontWeight: '700' },
  payrollBox: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 10,
    backgroundColor: colors.surfaceMuted,
    marginBottom: 12,
  },
  previewBox: {
    backgroundColor: colors.successSoft,
    borderWidth: 1,
    borderColor: colors.successBorder,
    borderRadius: radius.sm,
    padding: 8,
  },
  previewText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.successText,
  },
  sectionTag: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    color: colors.primary,
    marginBottom: 8,
  },
  sectionDivider: {
    marginTop: 6,
    marginBottom: 8,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  sectionTagMuted: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    color: colors.textMuted,
  },
  horaireWarnBox: {
    padding: 10,
    borderRadius: radius.md,
    backgroundColor: colors.warningSoft,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    marginBottom: 12,
  },
  horaireWarnText: {
    fontSize: 12,
    color: colors.warningText,
    lineHeight: 17,
  },
  inlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  inlineActionBtn: {
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.accentSurface,
    flexShrink: 0,
  },
  inlineActionText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  calendarBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 11,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.accentSurface,
    flexShrink: 0,
  },
  clearDateBtn: {
    padding: 10,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    flexShrink: 0,
  },
  addRow: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  toolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  toolBtnActive: {
    borderColor: colors.primary,
    backgroundColor: colors.accentSurface,
  },
  toolBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.text,
  },
  nightBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.secondary,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  nightBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#fff',
  },
  shiftPreviewBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radius.sm,
    backgroundColor: colors.accentSurface,
    marginBottom: 10,
  },
  shiftPreviewText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
    flex: 1,
  },
  retroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: radius.sm,
    backgroundColor: colors.successSoft,
    borderWidth: 1,
    borderColor: colors.successBorder,
    marginBottom: 12,
  },
  retroText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.successText,
    flex: 1,
  },
  importErrorBox: {
    padding: 10,
    borderRadius: radius.sm,
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    marginBottom: 10,
  },
  importErrorText: {
    fontSize: 12,
    color: colors.dangerText,
    fontWeight: '600',
  },
  importPreviewBox: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginBottom: 12,
  },
  importPreviewRow: {
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
});
