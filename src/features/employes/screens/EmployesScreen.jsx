import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Fingerprint,
  Clock,
  Calendar,
  RefreshCw,
  Trash2,
  Edit2,
  ClipboardList,
  Coins,
  Upload,
  Download,
  CheckSquare,
  Square,
  Copy,
  Moon,
  RotateCcw,
  KeyRound,
  Printer,
  FileSpreadsheet,
  FileText,
} from 'lucide-react';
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
import Card from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import SearchableEnterpriseSelect from '../../../components/ui/SearchableEnterpriseSelect';
import { Loading, EmptyState, ErrorState } from '../../../components/feedback/States';
import { notify, markLocalEntityMutation } from '../../../utils/notifyBus';
import { isTerminalOnline } from '../../../utils/terminalUtils';
import { exportToCSV, exportToPDF, printTableDocument } from '../../../utils/exportReports';
import { colors } from '../../../theme/colors';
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
  parseSpreadsheetFile,
  parseSpreadsheetText,
  downloadEmployeeTemplateXlsx,
} from '../../../utils/spreadsheetImport';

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

export default function EmployesScreen({ sectionMode = 'all', onNavigateAdmin }) {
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
  const [selectedSerial, setSelectedSerial] = useState('');
  const [enrolInfo, setEnrolInfo] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [modalError, setModalError] = useState('');
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [confirmDeleteHoraireId, setConfirmDeleteHoraireId] = useState(null);
  const [confirmDeleteFpKey, setConfirmDeleteFpKey] = useState(null);
  const [confirmDeleteTaskId, setConfirmDeleteTaskId] = useState(null);
  const [bioFilter, setBioFilter] = useState('all');
  const [hrFilter, setHrFilter] = useState('all');
  const [empFpOverrides, setEmpFpOverrides] = useState({});

  // Sélection multiple & actions groupées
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

  // Import Excel / CSV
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

  // Rétroactivité horaire
  const [applyHoraireExisting, setApplyHoraireExisting] = useState(false);

  const dateEmbaucheRef = useRef(null);

  // Employé form (aligné avec POST/PUT /api/employes + POST /api/employes/:id/horaire)
  const [nom, setNom] = useState('');
  const [prenom, setPrenom] = useState('');
  const [matricule, setMatricule] = useState('');
  const [poste, setPoste] = useState('');
  const [telephone, setTelephone] = useState('');
  const [email, setEmail] = useState('');
  const [dateEmbauche, setDateEmbauche] = useState('');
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
  const [credsCopied, setCredsCopied] = useState(false);
  const [savedCredsMap, setSavedCredsMap] = useState(() => getSavedEmployeeCredentials());
  const [credsDirectoryOpen, setCredsDirectoryOpen] = useState(false);
  const [credsSearch, setCredsSearch] = useState('');
  const [credsDirCopiedId, setCredsDirCopiedId] = useState('');
  const [resettingCredEmpId, setResettingCredEmpId] = useState('');

  // Rémunération locale, portée horaire & Tâches effectuées (serveur)
  const [localPayrollMap, setLocalPayrollMap] = useState(() => getLocalPayrollMap());
  const [localHoraireScopeMap, setLocalHoraireScopeMap] = useState(() => getLocalHoraireScopeMap());
  const [taskEmp, setTaskEmp] = useState(null);
  const [taskTitre, setTaskTitre] = useState('');
  const [taskQuantite, setTaskQuantite] = useState('1');
  const [taskDate, setTaskDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Horaire form (aligné avec POST/PUT /api/horaires)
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

  // Jour férié form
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
      setFeedback({ type: 'error', message: e.message || 'Impossible d’enregistrer la tâche' });
    },
  });

  const deleteTaskMutation = useMutation({
    mutationFn: ({ employeId, taskId }) => employesApi.deleteTask(employeId, taskId),
    onSuccess: () => {
      setConfirmDeleteTaskId(null);
      qc.invalidateQueries({ queryKey: ['emp-tasks'] });
      qc.invalidateQueries({ queryKey: ['emp-tasks-detail', taskEmp?.id] });
      qc.invalidateQueries({ queryKey: ['rapports-tasks'] });
    },
    onError: (e) => {
      setFeedback({ type: 'error', message: e.message || 'Impossible de supprimer la tâche' });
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
    setConfirmArchive(false);
    setModalError('');
    setNom('');
    setPrenom('');
    setMatricule('');
    setPoste('');
    setTelephone('');
    setEmail('');
    setDateEmbauche('');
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
    setModalError('');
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
    setModalError('');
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
    setConfirmArchive(false);
    setModalError('');
    setNom(emp.nom || '');
    setPrenom(emp.prenom || '');
    setMatricule(emp.matricule || '');
    setPoste(emp.poste || '');
    setTelephone(emp.telephone || '');
    setEmail(emp.email || '');
    setDateEmbauche(emp.date_embauche ? String(emp.date_embauche).slice(0, 10) : '');
    setTypeContrat(emp.type_contrat || '');
    setEntrepriseId(emp.entreprise_id ? String(emp.entreprise_id) : '');
    setSiteId(emp.site_id ? String(emp.site_id) : '');
    setSiteAutoInit(true);
    setDeptId(emp.departement_id ? String(emp.departement_id) : '');
    setHoraireId(emp.horaire_id ? String(emp.horaire_id) : '');
    setAutoMatchedHoraireId('');
    setAutoMatchKind('');
    const localPay = localPayrollMap[String(emp.id)] || null;
    setModeRemun(
      emp.type_remuneration || emp.mode_remuneration || localPay?.type_remuneration || localPay?.mode_remuneration || ''
    );
    const initSal = emp.salaire_base ?? localPay?.salaire_base ?? '';
    setSalaireBase(initSal ? String(initSal) : '');
    const initPen = emp.taux_penalite_retard ?? localPay?.taux_penalite_retard ?? '';
    setPenaliteRetard(initPen ? String(initPen) : '');
    setModalOpen(true);
  };

  const openEditHoraireModal = (h) => {
    setEditingHoraire(h);
    setModalError('');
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
        saveEmployeeLocalPayroll(targetId, localPayroll);
        setLocalPayrollMap(getLocalPayrollMap());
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
          setSavedCredsMap(saveEmployeeCredential(createdAccount));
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
      const baseMsg = vars.id ? 'Employé mis à jour' : 'Employé enregistré';
      const msg = result?.createdAccount
        ? `${baseMsg} et compte Employé créé`
        : result?.accountError
          ? `${baseMsg} (compte non créé : ${result.accountError})`
          : baseMsg;
      setFeedback({ type: result?.accountError ? 'error' : 'success', message: msg });
      markLocalEntityMutation('employe', saved?.id || vars.id);
      notify({
        nature: 'employe',
        tone: result?.accountError ? 'warning' : 'success',
        title: msg,
        message: [vars.payload?.prenom, vars.payload?.nom].filter(Boolean).join(' '),
      });
      if (result?.createdAccount) {
        setCredsCopied(false);
        setCreatedCredsModal(result.createdAccount);
      }
    },
    onError: (e) => {
      setModalError(e.message);
      notify({
        nature: 'employe',
        tone: 'error',
        title: 'Échec de l’enregistrement employé',
        message: e.message,
      });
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
      setFeedback({ type: 'success', message: 'Employé réactivé avec succès' });
      markLocalEntityMutation('employe', id);
      notify({
        nature: 'employe',
        tone: 'success',
        title: 'Employé réactivé',
        message: `Employé #${id} remis en service`,
      });
    },
    onError: (e) => {
      setFeedback({ type: 'error', message: e.message });
      notify({
        nature: 'employe',
        tone: 'error',
        title: 'Échec de réactivation',
        message: e.message,
      });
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
      setFeedback({ type: 'success', message: 'Employé archivé (empreintes et mobile nettoyés)' });
      markLocalEntityMutation('employe', id);
      notify({
        nature: 'employe',
        tone: 'warning',
        title: 'Employé archivé',
        message: `Employé #${id} retiré de la liste active`,
      });
    },
    onError: (e) => {
      setModalError(e.message);
      notify({
        nature: 'employe',
        tone: 'error',
        title: 'Échec de l’archivage employé',
        message: e.message,
      });
    },
  });

  const enroler = useMutation({
    mutationFn: ({ id, payload }) => employesApi.enroll(id, payload),
    onSuccess: (data, vars) => {
      setModalError('');
      setEnrolInfo(data);
      qc.invalidateQueries({ queryKey: ['empreintes', enrolEmp?.id] });
      markLocalEntityMutation('enrolement', vars.id);
      notify({
        nature: 'enrolement',
        tone: 'info',
        title: 'Commande d’enrôlement envoyée',
        message: `Posez le doigt sur ${vars.payload?.serial || selectedSerial || 'le capteur'}`,
      });
    },
    onError: (e) => {
      if (e.data?.enrollment_id) {
        setModalError('');
        setEnrolInfo({
          enrollment_id: e.data.enrollment_id,
          expire_le: e.data.expire_le,
          serial: selectedSerial,
          message: e.message,
        });
      } else {
        setModalError(e.message);
        notify({
          nature: 'enrolement',
          tone: 'error',
          title: 'Échec de la commande d’enrôlement',
          message: e.message,
        });
      }
    },
  });

  const deleteEmpreinte = useMutation({
    mutationFn: ({ employeId, serial, fingerId }) =>
      employesApi.deleteEmpreinte(employeId, serial, fingerId),
    onSuccess: (_, vars) => {
      setModalError('');
      qc.invalidateQueries({ queryKey: ['empreintes', enrolEmp?.id] });
      notify({
        nature: 'enrolement',
        tone: 'warning',
        title: 'Empreinte supprimée',
        message: `Capteur #${vars.fingerId} retiré (${vars.serial})`,
      });
    },
    onError: (e) => {
      setModalError(e.message);
      notify({
        nature: 'enrolement',
        tone: 'error',
        title: 'Échec de suppression d’empreinte',
        message: e.message,
      });
    },
  });

  const saveHoraire = useMutation({
    mutationFn: async ({ id, payload, localScope, targetEmployeeIds = [] }) => {
      const saved = id
        ? await employesApi.updateHoraire(id, payload)
        : await employesApi.createHoraire(payload);
      const savedId = id || saved?.id || saved?.horaire?.id;
      if (savedId && localScope) {
        saveHoraireLocalScope(savedId, localScope);
        setLocalHoraireScopeMap(getLocalHoraireScopeMap());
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
      setModalError('');
      setEditingHoraire(null);
      setHoraireNom('');
      setHoraireDateDebut('');
      setHoraireDateFin('');
      setApplyHoraireExisting(false);
      const baseMsg = vars.id ? 'Horaire modifié avec succès' : 'Horaire créé';
      const msg =
        assignedCount > 0 ? `${baseMsg} et appliqué à ${assignedCount} employé(s)` : baseMsg;
      setFeedback({ type: 'success', message: msg });
      markLocalEntityMutation('horaire', saved?.id || saved?.horaire?.id || vars.id);
      notify({
        nature: 'horaire',
        tone: 'success',
        title: msg,
        message: vars.payload?.nom || `${vars.payload?.heure_debut || ''} - ${vars.payload?.heure_fin || ''}`,
      });
    },
    onError: (e) => {
      setModalError(e.message);
      notify({
        nature: 'horaire',
        tone: 'error',
        title: 'Échec de l’enregistrement horaire',
        message: e.message,
      });
    },
  });

  const deleteHoraire = useMutation({
    mutationFn: employesApi.deleteHoraire,
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: ['horaires'] });
      setConfirmDeleteHoraireId(null);
      setFeedback({ type: 'success', message: 'Horaire archivé' });
      markLocalEntityMutation('horaire', id);
      notify({
        nature: 'horaire',
        tone: 'warning',
        title: 'Horaire archivé',
        message: `Horaire #${id} retiré`,
      });
    },
    onError: (e) => {
      setConfirmDeleteHoraireId(null);
      setFeedback({ type: 'error', message: e.message });
      notify({
        nature: 'horaire',
        tone: 'error',
        title: 'Échec de l’archivage horaire',
        message: e.message,
      });
    },
  });

  const createFerie = useMutation({
    mutationFn: employesApi.createJourFerie,
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ['jours-feries'] });
      setModalOpen(false);
      setModalError('');
      setFerieNom('');
      setFerieDate('');
      setFeedback({ type: 'success', message: 'Jour férié ajouté' });
      notify({
        nature: 'horaire',
        tone: 'success',
        title: 'Jour férié ajouté',
        message: vars?.nom || vars?.date || '',
      });
    },
    onError: (e) => {
      setModalError(e.message);
      notify({
        nature: 'horaire',
        tone: 'error',
        title: 'Échec d’ajout du jour férié',
        message: e.message,
      });
    },
  });

  const generateFeries = useMutation({
    mutationFn: employesApi.generateJoursFeries,
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['jours-feries'] });
      const added = res?.ajoutes ?? 0;
      const msg = `${added} jour(s) férié(s) ajouté(s) pour ${res?.annee || new Date().getFullYear()}`;
      setFeedback({ type: 'success', message: msg });
      notify({
        nature: 'horaire',
        tone: 'success',
        title: 'Jours fériés générés',
        message: msg,
      });
    },
    onError: (e) => {
      setFeedback({ type: 'error', message: e.message });
      notify({
        nature: 'horaire',
        tone: 'error',
        title: 'Échec génération jours fériés',
        message: e.message,
      });
    },
  });

  const deleteFerie = useMutation({
    mutationFn: employesApi.deleteJourFerie,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['jours-feries'] });
      setFeedback({ type: 'success', message: 'Jour férié supprimé' });
      notify({
        nature: 'horaire',
        tone: 'warning',
        title: 'Jour férié supprimé',
        message: '',
      });
    },
    onError: (e) => {
      setFeedback({ type: 'error', message: e.message });
      notify({
        nature: 'horaire',
        tone: 'error',
        title: 'Échec suppression jour férié',
        message: e.message,
      });
    },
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
      setFeedback({ type: 'error', message: 'Choisissez un horaire à attribuer' });
      return;
    }
    if (bulkActionTab === 'affectation' && !bulkSiteId && !bulkDeptId) {
      setFeedback({ type: 'error', message: 'Choisissez au moins un site ou département' });
      return;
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
    setFeedback({ type: errCount > 0 ? 'error' : 'success', message: msg });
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
    const validRows = importRows.filter((r) => String(r.nom || '').trim());
    if (validRows.length === 0) {
      setImportErr('Aucune ligne valide avec un Nom trouvé');
      return;
    }
    if (validRows.length > 500) {
      setImportErr('Import limité à 500 lignes maximum par lot. Découpez votre fichier.');
      return;
    }
    const targetEnt = entById[String(importEntId)];
    const sitesList = (sitesForImport.data || []).filter(
      (st) => !allowedSiteSet || allowedSiteSet.has(String(st.id))
    );
    const deptsList = deptsForImportEnt.data || [];
    const horList = enrichHorairesWithLocalScope(
      horairesForImport.data || [],
      localHoraireScopeMap
    ).filter((h) => !allowedSiteSet || !h.site_id || allowedSiteSet.has(String(h.site_id)));
    const rhDefaults = getEnterpriseRhSettings(importEntId, targetEnt);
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

      const normMat = String(row.matricule || '').trim().toLowerCase();
      const normEmail = String(row.email || '').trim().toLowerCase();
      if ((normMat && existingMatricules.has(normMat)) || (normEmail && existingEmails.has(normEmail))) {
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
          saveEmployeeLocalPayroll(targetId, {
            mode_remuneration: row.mode_remuneration,
            type_remuneration: row.mode_remuneration,
            salaire_base: payVal,
            taux_penalite_retard: 0,
            devise: rhDefaults.devise || 'FCFA',
          });
        }
        runningEmployees.push({ ...payload, id: targetId || `tmp_${i}` });
        if (matriculeVal) existingMatricules.add(String(matriculeVal).trim().toLowerCase());
        if (normEmail) existingEmails.add(normEmail);
        createdCount += 1;
      } catch (e) {
        errCount += 1;
        errors.push(`Ligne ${row._rowNumber || i + 1} (${row.nom}) : ${e.message}`);
      }
    }

    setLocalPayrollMap(getLocalPayrollMap());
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
      setSavedCredsMap(saveEmployeeCredentialsBatch(importedCredentials));
      qc.invalidateQueries({ queryKey: ['utilisateurs'] });
      setCredsCopied(false);
      setCreatedCredsModal({
        ...importedCredentials[0],
        fullName: `${importedCredentials.length} compte(s) employé créé(s)`,
        entries: importedCredentials,
      });
    }

    const skipSuffix = skippedCount > 0 ? ` • ${skippedCount} doublon(s) ignoré(s)` : '';
    if (errCount === 0) {
      setImportModalOpen(false);
      const msg = `${createdCount} employé(s) importé(s) avec succès${skipSuffix}`;
      setFeedback({ type: 'success', message: msg });
      notify({
        nature: 'employe',
        tone: 'success',
        title: 'Import Excel / CSV terminé',
        message: msg,
      });
    } else {
      setImportErr(`${createdCount} importé(s)${skipSuffix}, ${errCount} erreur(s) :\n${errors.slice(0, 4).join('\n')}`);
      notify({
        nature: 'employe',
        tone: 'warning',
        title: 'Import partiel',
        message: `${createdCount} importé(s)${skipSuffix} • ${errCount} erreur(s)`,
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

  const refreshActiveTab = () => {
    if (subTab === 'employes') employes.refetch();
    else if (subTab === 'horaires') horairesList.refetch();
    else feries.refetch();
  };

  const isTabRefreshing =
    (subTab === 'employes' && employes.isRefetching) ||
    (subTab === 'horaires' && horairesList.isRefetching) ||
    (subTab === 'feries' && feries.isRefetching);

  if (isBioEnroll && (entreprises.isLoading || entreprises.isModulesLoading)) {
    return <Loading />;
  }

  if (isBioEnroll && entList.length === 0) {
    return (
      <Card>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <Fingerprint size={22} color={colors.primary} />
          <div style={{ fontSize: 16, fontWeight: 700, color: colors.text }}>
            Enrôlement Biométrique
          </div>
        </div>
        <div style={{ fontSize: 14, color: colors.textMuted, lineHeight: '20px', marginBottom: 12 }}>
          {isGlobal
            ? "Aucune entreprise n'a encore activé le module Biométrie. Activez-le dans Administration > Équipements & Licences."
            : "Le module Biométrie n'est pas activé sur votre entreprise."}
        </div>
        {isGlobal && onNavigateAdmin && (
          <button type="button" className="btn" onClick={onNavigateAdmin}>
            Ouvrir Équipements & Licences
          </button>
        )}
      </Card>
    );
  }

  return (
    <div>
      {allowedSubTabs.length > 1 && (
        <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
          {allowedSubTabs.map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setSubTab(k)}
              style={{
                flex: 1,
                padding: '8px 6px',
                borderRadius: 8,
                border: `1px solid ${subTab === k ? colors.primary : colors.border}`,
                backgroundColor: subTab === k ? colors.primary : colors.card,
                color: subTab === k ? '#fff' : colors.text,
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

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
        <span style={{ fontSize: 13, color: colors.textMuted, fontWeight: 600 }}>
          {subTab === 'employes'
            ? `${filteredEmployes.length} employé(s)`
            : subTab === 'horaires'
              ? `${filteredHoraires.length} horaire(s)`
              : feriesUnavailable
                ? 'Burkina Faso (automatique)'
                : `${feriesItems.length} jour(s) férié(s)`}
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="icon-btn"
            onClick={refreshActiveTab}
            title="Actualiser"
            disabled={isTabRefreshing}
          >
            <RefreshCw
              size={16}
              style={isTabRefreshing ? { animation: 'spin 0.8s linear infinite' } : undefined}
            />
          </button>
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
                <button
                  type="button"
                  onClick={() =>
                    exportToCSV(
                      `employes_${new Date().toISOString().slice(0, 10)}.csv`,
                      empHeaders,
                      buildEmpRows()
                    )
                  }
                  style={{
                    backgroundColor: colors.card,
                    color: colors.text,
                    border: `1px solid ${colors.border}`,
                    borderRadius: 8,
                    padding: '8px 10px',
                    fontWeight: 600,
                    fontSize: 12,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    cursor: 'pointer',
                  }}
                >
                  <FileSpreadsheet size={14} />
                  <span>CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportToPDF({
                      title: 'Liste des employés',
                      subtitle: subInfo,
                      filename: `employes_${new Date().toISOString().slice(0, 10)}.pdf`,
                      headers: empHeaders,
                      rows: buildEmpRows(),
                    })
                  }
                  style={{
                    backgroundColor: colors.primary,
                    color: '#fff',
                    border: 'none',
                    borderRadius: 8,
                    padding: '8px 10px',
                    fontWeight: 600,
                    fontSize: 12,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    cursor: 'pointer',
                  }}
                >
                  <FileText size={14} />
                  <span>PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    printTableDocument({
                      title: 'Liste des employés',
                      subtitle: subInfo,
                      headers: empHeaders,
                      rows: buildEmpRows(),
                    })
                  }
                  style={{
                    backgroundColor: colors.surfaceMuted,
                    color: colors.text,
                    border: `1px solid ${colors.border}`,
                    borderRadius: 8,
                    padding: '8px 10px',
                    fontWeight: 600,
                    fontSize: 12,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    cursor: 'pointer',
                  }}
                >
                  <Printer size={14} />
                  <span>Imprimer</span>
                </button>
              </>
            );
          })()}
          {!isBioEnroll && subTab === 'employes' && (canWriteEmployes || canCreateAccount) && (
            <button
              type="button"
              onClick={() => {
                setSavedCredsMap(getSavedEmployeeCredentials());
                setCredsSearch('');
                setCredsDirCopiedId('');
                setCredsDirectoryOpen(true);
              }}
              style={{
                backgroundColor: colors.infoSoft,
                color: colors.infoText,
                border: `1px solid ${colors.infoBorder}`,
                borderRadius: 8,
                padding: '8px 10px',
                fontWeight: 600,
                fontSize: 12,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                cursor: 'pointer',
              }}
            >
              <KeyRound size={14} />
              <span>Identifiants</span>
            </button>
          )}
          {!isBioEnroll && subTab === 'employes' && canWriteEmployes && (
            <>
              <button
                type="button"
                onClick={() => {
                  setBulkMode((v) => !v);
                  setSelectedEmpIds([]);
                }}
                style={{
                  backgroundColor: bulkMode ? colors.accentSurface : colors.card,
                  color: bulkMode ? colors.primary : colors.text,
                  border: `1px solid ${bulkMode ? colors.primary : colors.border}`,
                  borderRadius: 8,
                  padding: '8px 10px',
                  fontWeight: 600,
                  fontSize: 12,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  cursor: 'pointer',
                }}
              >
                <CheckSquare size={14} />
                <span>{bulkMode ? 'Fin sélection' : 'Sélection'}</span>
              </button>
              <button
                type="button"
                onClick={openImportModal}
                style={{
                  backgroundColor: colors.tealSoft,
                  color: colors.tealText,
                  border: `1px solid ${colors.tealBorder}`,
                  borderRadius: 8,
                  padding: '8px 10px',
                  fontWeight: 600,
                  fontSize: 12,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  cursor: 'pointer',
                }}
              >
                <Upload size={14} />
                <span>Importer Excel/CSV</span>
              </button>
            </>
          )}
          {canAddCurrentTab && (
            <button
              type="button"
              onClick={openCreateModal}
              style={{
                backgroundColor: colors.primary,
                color: '#fff',
                border: 'none',
                borderRadius: 8,
                padding: '8px 12px',
                fontWeight: 600,
                fontSize: 13,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                cursor: 'pointer',
              }}
            >
              <Plus size={15} />
              <span>Ajouter</span>
            </button>
          )}
        </div>
      </div>

      {subTab === 'employes' && canReadEmployes && (
        <>
          <ModuleScopeBar
            entreprises={entList}
            allowAllEnts={!isBioEnroll}
            showSite
            showDept
            style={{ marginBottom: 8 }}
          />
          <input
            className="input"
            placeholder="Rechercher un employé (nom, matricule, poste)..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ marginBottom: 10 }}
          />
          {(employes.data || []).length >= 500 && (
            <div
              style={{
                backgroundColor: colors.warningSoft,
                border: `1px solid ${colors.warningBorder}`,
                color: colors.warningText,
                borderRadius: 8,
                padding: '7px 10px',
                fontSize: 12,
                marginBottom: 10,
              }}
            >
              Affichage limité aux 500 premiers employés. Filtrez par entreprise ou recherche pour affiner la liste.
            </div>
          )}

          {!isBioEnroll && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
              {[
                ['all', `Actifs${hrFilter === 'archived' ? '' : ` (${bioScopedEmployes.length})`}`],
                ['no_horaire', `Sans horaire${hrFilter !== 'archived' ? ` (${hrNoHoraireCount})` : ''}`],
                ['no_pay', `Sans paie${hrFilter !== 'archived' ? ` (${hrNoPayCount})` : ''}`],
                ['no_contract', `Sans contrat${hrFilter !== 'archived' ? ` (${hrNoContractCount})` : ''}`],
                ['archived', 'Archivés'],
              ].map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setHrFilter(k);
                    setSelectedEmpIds([]);
                  }}
                  style={{
                    padding: '5px 10px',
                    borderRadius: 6,
                    border: `1px solid ${hrFilter === k ? (k === 'archived' ? colors.danger : colors.primary) : colors.border}`,
                    backgroundColor: hrFilter === k ? (k === 'archived' ? colors.danger : colors.primary) : colors.card,
                    color: hrFilter === k ? '#fff' : colors.text,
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

          {bulkMode && !isBioEnroll && (
            <Card style={{ marginBottom: 10, border: `1px solid ${colors.primary}`, backgroundColor: colors.accentSurface }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: colors.primary }}>
                  {selectedEmpIds.length} employé(s) sélectionné(s)
                </span>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => setSelectedEmpIds(filteredEmployes.map((e) => String(e.id)))}
                    style={{ padding: '5px 9px', borderRadius: 6, border: `1px solid ${colors.border}`, backgroundColor: colors.card, color: colors.text, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
                  >
                    Tout cocher ({filteredEmployes.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedEmpIds([])}
                    style={{ padding: '5px 9px', borderRadius: 6, border: `1px solid ${colors.border}`, backgroundColor: colors.card, color: colors.text, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
                  >
                    Décocher
                  </button>
                  <button
                    type="button"
                    disabled={selectedEmpIds.length === 0}
                    onClick={() => {
                      setBulkActionTab('horaire');
                      setBulkHoraireId('');
                      setBulkSiteId('');
                      setBulkDeptId('');
                      setBulkModalOpen(true);
                    }}
                    style={{
                      padding: '6px 12px',
                      borderRadius: 6,
                      border: 'none',
                      backgroundColor: selectedEmpIds.length === 0 ? colors.secondary : colors.primary,
                      color: '#fff',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: selectedEmpIds.length === 0 ? 'not-allowed' : 'pointer',
                    }}
                  >
                    Actions groupées ({selectedEmpIds.length})
                  </button>
                </div>
              </div>
            </Card>
          )}

          {isBioEnroll && bioScopedEmployes.length > 0 && (
            <Card style={{ marginBottom: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: colors.text }}>
                  Avancement des enrôlements
                </span>
                <span style={{ fontSize: 13, fontWeight: 700, color: colors.primary }}>
                  {bioCountsAvailable
                    ? `${bioEnrolledAnyCount} / ${bioScopedEmployes.length} enrôlé(s)`
                    : `${bioScopedEmployes.length} employé(s)`}
                </span>
              </div>
              {bioCountsAvailable ? (
                <>
                  <div style={{ height: 8, backgroundColor: colors.surfaceMuted, borderRadius: 99, overflow: 'hidden', marginBottom: 10 }}>
                    <div
                      style={{
                        height: '100%',
                        width: `${Math.round((bioEnrolledAnyCount / Math.max(1, bioScopedEmployes.length)) * 100)}%`,
                        backgroundColor: bioEnrolledAnyCount === bioScopedEmployes.length ? colors.success : colors.primary,
                      }}
                    />
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {[
                      ['all', `Tous (${bioScopedEmployes.length})`],
                      ['none', `Sans empreinte (${bioNoFpCount})`],
                      ['partial', `Partiels (${bioPartialCount})`],
                      ['full', `Complets (${bioFullCount})`],
                    ].map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setBioFilter(k)}
                        style={{
                          padding: '5px 10px',
                          borderRadius: 6,
                          border: `1px solid ${bioFilter === k ? colors.primary : colors.border}`,
                          backgroundColor: bioFilter === k ? colors.primary : colors.card,
                          color: bioFilter === k ? '#fff' : colors.text,
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <div style={{ fontSize: 12, color: colors.textMuted }}>
                  Cliquez sur « Empreintes » d’un employé pour consulter ou ajouter ses doigts.
                </div>
              )}
            </Card>
          )}

          {employes.isLoading ? (
            <Loading />
          ) : employes.error ? (
            <ErrorState message={employes.error.message} onRetry={employes.refetch} />
          ) : filteredEmployes.length === 0 ? (
            <EmptyState message="Aucun employé enregistré" />
          ) : (
            filteredEmployes.map((emp) => {
              const entNom = emp.entreprise_nom || entrepriseNameById[String(emp.entreprise_id)];
              const payInfo = resolveEmployeePayroll(emp, localPayrollMap[String(emp.id)] || null, null);
              const modeMeta = getRemunModeMeta(payInfo.mode);
              const empTasksCount = tasksList.filter((t) => String(t.employe_id) === String(emp.id)).length;
              const fpCount = getEmpFpCount(emp);
              const empMaxF = getEmpMaxFingers(emp);
              const isSelectedBulk = bulkMode && selectedEmpIds.includes(String(emp.id));
              const archived = isEmpArchived(emp);
              return (
                <Card
                  key={emp.id}
                  style={{
                    marginBottom: 10,
                    border: isSelectedBulk ? `2px solid ${colors.primary}` : undefined,
                  }}
                >
                  <div
                    onClick={bulkMode ? () => toggleSelectEmp(emp.id) : undefined}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: 10,
                      cursor: bulkMode ? 'pointer' : 'default',
                    }}
                  >
                    {bulkMode && (
                      <div style={{ paddingTop: 2, color: isSelectedBulk ? colors.primary : colors.textMuted }}>
                        {isSelectedBulk ? <CheckSquare size={18} /> : <Square size={18} />}
                      </div>
                    )}
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 700, fontSize: 15, color: colors.text }}>
                        {[emp.prenom, emp.nom].filter(Boolean).join(' ')}
                      </div>
                      <div style={{ fontSize: 12, color: colors.textMuted, marginTop: 3 }}>
                        {[
                          emp.matricule ? `Matricule : ${emp.matricule}` : null,
                          emp.poste || null,
                          emp.date_embauche ? `Embauche : ${String(emp.date_embauche).slice(0, 10)}` : null,
                        ]
                          .filter(Boolean)
                          .join(' • ')}
                      </div>
                      {(entNom || emp.site_nom || emp.departement_nom) && (
                        <div style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>
                          {[entNom, emp.site_nom, emp.departement_nom].filter(Boolean).join(' • ')}
                        </div>
                      )}
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                        {archived && <Badge label="Archivé" tone="danger" />}
                        {isBioEnroll && fpCount != null && (
                          <Badge
                            label={`${fpCount}/${empMaxF} empreinte(s)`}
                            tone={fpCount === 0 ? 'danger' : fpCount >= empMaxF ? 'success' : 'neutral'}
                          />
                        )}
                        {emp.type_contrat ? (
                          <Badge label={`Contrat : ${emp.type_contrat}`} tone="neutral" />
                        ) : (
                          <Badge label="Contrat non précisé" tone="warning" />
                        )}
                        {payInfo.mode && payInfo.salaireBase > 0 ? (
                          <>
                            <Badge
                              label={`${formatCurrency(payInfo.salaireBase, payInfo.devise)}${modeMeta?.unit || ''}`}
                              tone="success"
                            />
                            <span style={{ fontSize: 11, color: colors.textMuted }}>
                              {modeMeta?.label}
                            </span>
                          </>
                        ) : (
                          <Badge label="Rémunération non définie" tone="warning" />
                        )}
                        {!emp.horaire_id && (
                          <Badge label="Horaire non attribué" tone="danger" />
                        )}
                      </div>
                    </div>
                    {canWriteEmployes && !bulkMode && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {archived ? (
                          <button
                            type="button"
                            onClick={() => reactivateEmploye.mutate(emp.id)}
                            disabled={reactivateEmploye.isPending}
                            style={{
                              padding: '7px 10px',
                              borderRadius: 8,
                              border: `1px solid ${colors.successBorder}`,
                              backgroundColor: colors.successSoft,
                              color: colors.successText,
                              fontSize: 12,
                              fontWeight: 600,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            <RotateCcw size={13} />
                            <span>Réactiver</span>
                          </button>
                        ) : (
                          <>
                            {!isHrEmployes && canUseBiometrie && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEnrolEmp(emp);
                                  setSelectedSerial('');
                                  setEnrolInfo(null);
                                  setModalError('');
                                }}
                                style={{
                                  padding: '7px 10px',
                                  borderRadius: 8,
                                  border: `1px solid ${colors.primary}`,
                                  backgroundColor: colors.accentSurface,
                                  color: colors.primary,
                                  fontSize: 12,
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                }}
                              >
                                <Fingerprint size={14} />
                                <span>Empreintes</span>
                              </button>
                            )}
                            {!isBioEnroll && payInfo.mode === 'tache' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setTaskEmp(emp);
                                  setTaskTitre('');
                                  setTaskQuantite('1');
                                  setTaskDate(new Date().toISOString().slice(0, 10));
                                }}
                                style={{
                                  padding: '6px 10px',
                                  borderRadius: 8,
                                  border: `1px solid ${colors.tealBorder}`,
                                  backgroundColor: colors.tealSoft,
                                  color: colors.tealText,
                                  fontSize: 12,
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  gap: 4,
                                }}
                              >
                                <ClipboardList size={13} />
                                <span>Tâches ({empTasksCount})</span>
                              </button>
                            )}
                            {!isBioEnroll && (
                              <button
                                type="button"
                                onClick={() => openEditModal(emp)}
                                style={{
                                  padding: '6px 10px',
                                  borderRadius: 8,
                                  border: `1px solid ${colors.border}`,
                                  backgroundColor: colors.surfaceMuted,
                                  color: colors.text,
                                  fontSize: 12,
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  gap: 4,
                                }}
                              >
                                <Edit2 size={13} />
                                <span>Modifier</span>
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </Card>
              );
            })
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
          ) : filteredHoraires.length === 0 ? (
            <EmptyState message="Aucun horaire configuré pour cette sélection" />
          ) : (
            filteredHoraires.map((h) => {
              const sLabel = h.site_nom || (h.site_id ? siteNameMap[String(h.site_id)] : '');
              const dLabel = h.departement_nom || (h.departement_id ? deptNameMap[String(h.departement_id)] : '');
              const scopeLabel = [sLabel, dLabel].filter(Boolean).join(' • ') || 'Global entreprise';
              const overnight = isOvernightHoraire(h.heure_debut, h.heure_fin);
              const metrics = computeHoraireMetrics(h);
              return (
                <Card key={h.id} style={{ marginBottom: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 700, fontSize: 15, color: colors.text, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <Clock size={15} color={colors.primary} />
                        <span>{h.nom}</span>
                        <Badge
                          label={scopeLabel}
                          tone={sLabel || dLabel ? 'success' : 'neutral'}
                        />
                        {overnight && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 700, backgroundColor: colors.violetSoft, color: colors.violetText, border: `1px solid ${colors.violetBorder}`, padding: '2px 7px', borderRadius: 6 }}>
                            <Moon size={11} />
                            Shift de nuit
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 13, color: colors.textMuted, marginTop: 4 }}>
                        {h.heure_debut} – {h.heure_fin}
                        {overnight ? ' (+1j)' : ''}
                        {h.pause_debut && h.pause_fin ? ` (pause ${h.pause_debut}–${h.pause_fin})` : ''}
                        {' • '}
                        <strong>{metrics.dailyHours}h/j</strong> ({metrics.weeklyHours}h/sem.)
                      </div>
                      <div style={{ fontSize: 12, color: colors.textMuted, marginTop: 3 }}>
                        Tolérance retard : {h.tolerance_retard_min ?? 15} min • Jours :{' '}
                        {String(h.jours_semaine || '1,2,3,4,5')
                          .split(',')
                          .map((d) => WEEK_DAYS.find((w) => w.num === d)?.label || d)
                          .join(', ')}
                      </div>
                      {(h.date_debut || h.date_fin) && (
                        <div style={{ fontSize: 11.5, color: colors.primary, fontWeight: 600, marginTop: 3 }}>
                          Validité :{' '}
                          {h.date_debut && h.date_fin
                            ? `du ${String(h.date_debut).slice(0, 10)} au ${String(h.date_fin).slice(0, 10)}`
                            : h.date_debut
                              ? `à partir du ${String(h.date_debut).slice(0, 10)}`
                              : `jusqu'au ${String(h.date_fin).slice(0, 10)}`}
                        </div>
                      )}
                    </div>
                    {canWriteHoraires && (
                      confirmDeleteHoraireId === h.id ? (
                        <div style={{ display: 'flex', gap: 4 }}>
                          <button
                            type="button"
                            onClick={() => deleteHoraire.mutate(h.id)}
                            disabled={deleteHoraire.isPending}
                            style={{
                              padding: '5px 8px',
                              borderRadius: 6,
                              border: 'none',
                              backgroundColor: colors.danger,
                              color: '#fff',
                              fontSize: 11,
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            Archiver
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteHoraireId(null)}
                            style={{
                              padding: '5px 8px',
                              borderRadius: 6,
                              border: `1px solid ${colors.border}`,
                              backgroundColor: colors.surfaceMuted,
                              color: colors.textMuted,
                              fontSize: 11,
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            Non
                          </button>
                        </div>
                      ) : (
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            onClick={() => openDuplicateHoraireModal(h)}
                            title="Dupliquer cet horaire"
                            style={{
                              background: colors.surfaceMuted,
                              border: `1px solid ${colors.border}`,
                              borderRadius: 8,
                              color: colors.tealText,
                              cursor: 'pointer',
                              padding: 6,
                            }}
                          >
                            <Copy size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditHoraireModal(h)}
                            title="Modifier cet horaire"
                            style={{
                              background: colors.surfaceMuted,
                              border: `1px solid ${colors.border}`,
                              borderRadius: 8,
                              color: colors.primary,
                              cursor: 'pointer',
                              padding: 6,
                            }}
                          >
                            <Edit2 size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteHoraireId(h.id)}
                            title="Archiver cet horaire"
                            style={{
                              background: 'none',
                              border: `1px solid ${colors.border}`,
                              borderRadius: 8,
                              color: colors.danger,
                              cursor: 'pointer',
                              padding: 6,
                            }}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      )
                    )}
                  </div>
                </Card>
              );
            })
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
            <button
              type="button"
              onClick={() =>
                generateFeries.mutate({
                  entreprise_id: activeEntrepriseForHoraires,
                  annee: new Date().getFullYear(),
                })
              }
              disabled={generateFeries.isPending}
              style={{
                width: '100%',
                marginBottom: 12,
                padding: '9px 12px',
                borderRadius: 8,
                border: `1px solid ${colors.primary}`,
                backgroundColor: colors.accentSurface,
                color: colors.primary,
                fontWeight: 600,
                fontSize: 13,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
              }}
            >
              <Calendar size={14} />
              <span>
                {generateFeries.isPending
                  ? 'Génération...'
                  : `Générer les jours fériés ${new Date().getFullYear()} (Burkina Faso)`}
              </span>
            </button>
          )}

          {feries.isLoading ? (
            <Loading />
          ) : feriesUnavailable ? (
            <Card>
              <div style={{ fontWeight: 700, fontSize: 15, color: colors.text, marginBottom: 6 }}>
                Jours fériés automatiques (Burkina Faso)
              </div>
              <div style={{ fontSize: 13, color: colors.textMuted, lineHeight: '20px' }}>
                Les jours fériés légaux du Burkina Faso sont enregistrés automatiquement à la création de chaque entreprise pour le calcul des retards et absences.
              </div>
            </Card>
          ) : feries.error ? (
            <ErrorState message={feries.error.message} onRetry={feries.refetch} />
          ) : feriesItems.length === 0 ? (
            <EmptyState message="Aucun jour férié configuré" />
          ) : (
            feriesItems.map((jf) => (
              <Card key={jf.id} style={{ marginBottom: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1 }}>
                    <Calendar size={16} color={colors.primary} />
                    <span style={{ fontWeight: 700, fontSize: 15, color: colors.text }}>{jf.nom}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Badge label={jf.date} tone="neutral" />
                    {canWriteJoursFeries && (
                      <button
                        type="button"
                        onClick={() => deleteFerie.mutate(jf.id)}
                        disabled={deleteFerie.isPending}
                        title="Supprimer ce jour férié"
                        style={{
                          background: 'none',
                          border: 'none',
                          color: colors.danger,
                          cursor: 'pointer',
                          padding: 4,
                        }}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>
              </Card>
            ))
          )}
        </>
      )}

      {/* Modal Création / Modification Employé / Horaire / Férié */}
      {modalOpen && (
        <div className="modal-backdrop">
          <div className="modal-sheet">
            <h3 style={{ margin: '0 0 16px', fontSize: 20, color: colors.text, textAlign: 'center' }}>
              {subTab === 'employes'
                ? editingEmp
                  ? "Modifier l'employé"
                  : 'Nouvel employé'
                : subTab === 'horaires'
                  ? editingHoraire
                    ? "Modifier l'horaire"
                    : 'Nouvel horaire'
                  : 'Nouveau jour férié'}
            </h3>
            {!!modalError && (
              <div className="toast-banner toast-error">
                <span>{modalError}</span>
              </div>
            )}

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
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setModalError('');
                  if (!nom.trim()) {
                    setModalError("Le nom de l'employé est obligatoire");
                    return;
                  }
                  if (!editingEmp && !entrepriseId) {
                    setModalError('Veuillez choisir une entreprise');
                    return;
                  }
                  if (canReadHoraires && (!editingEmp || formHoraires.length > 0) && !horaireId) {
                    setModalError(
                      "L'horaire de travail est obligatoire pour calculer les présences, retards et salaires."
                    );
                    return;
                  }
                  if (!editingEmp && canCreateAccount && accountPassword.trim().length < 8) {
                    setModalError(
                      'Le mot de passe du compte Employé doit contenir au moins 8 caractères.'
                    );
                    return;
                  }
                  const resolvedMatricule = matricule.trim() || (!editingEmp ? autoMatriculePreview : '');
                  const payNumeric = Number(salaireBase || 0);
                  const penNumeric = Number(penaliteRetard || 0);
                  const entRh = getEnterpriseRhSettings(
                    editingEmp?.entreprise_id || entrepriseId,
                    entById[String(editingEmp?.entreprise_id || entrepriseId)]
                  );
                  const empDevise = entRh?.devise || 'FCFA';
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
                        date_embauche: dateEmbauche || null,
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
                        date_embauche: dateEmbauche || undefined,
                        type_contrat: typeContrat || undefined,
                        ...payrollFields,
                      };
                  saveEmploye.mutate({
                    id: editingEmp?.id,
                    payload,
                    horaireToAssign: horaireId || null,
                    localPayroll: {
                      mode_remuneration: modeRemun || '',
                      type_remuneration: modeRemun || '',
                      salaire_base: payNumeric > 0 ? payNumeric : 0,
                      taux_penalite_retard: modeRemun === 'tache' && penNumeric > 0 ? penNumeric : 0,
                      devise: 'FCFA',
                    },
                    accountConfig:
                      !editingEmp && canCreateAccount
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
              >
                {!editingEmp && entList.length > 0 && (
                  <>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                      Entreprise *
                    </label>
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

                {entrepriseId && (
                  <>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                      Site d&apos;affectation
                    </label>
                    {sortedSites.length === 0 ? (
                      <div style={{ fontSize: 12, color: colors.textMuted, marginBottom: 10 }}>
                        Aucun site configuré pour cette entreprise
                      </div>
                    ) : (
                      <select
                        className="input"
                        value={siteId || (allowedSiteSet && sortedSites.length > 0 ? String(sortedSites[0].id) : '')}
                        onChange={(e) => {
                          const nextSite = e.target.value;
                          setSiteAutoInit(true);
                          setSiteId(nextSite);
                          setDeptId('');
                          const { horaire: matched, reason } = findMatchingHoraire(formHoraires, nextSite, '');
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
                        {!allowedSiteSet && <option value="">Aucun site spécifique</option>}
                        {sortedSites.map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.nom}
                          </option>
                        ))}
                      </select>
                    )}

                    <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                      Département (facultatif)
                    </label>
                    {!siteId ? (
                      <div style={{ fontSize: 12, color: colors.textMuted, marginBottom: 10 }}>
                        Sélectionnez d&apos;abord un site pour choisir un département
                      </div>
                    ) : (
                      <select
                        className="input"
                        value={deptId}
                        onChange={(e) => {
                          const nextDept = e.target.value;
                          setDeptId(nextDept);
                          const deptObj = (deptsForForm.data || []).find(
                            (d) => String(d.id) === String(nextDept)
                          );
                          const { horaire: matched, reason } = findMatchingHoraire(
                            formHoraires,
                            siteId,
                            nextDept,
                            deptObj?.nom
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
                        <option value="">Aucun département spécifique (facultatif)</option>
                        {(deptsForForm.data || []).map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.nom}
                          </option>
                        ))}
                      </select>
                    )}
                  </>
                )}

                <input
                  className="input"
                  placeholder="Prénom"
                  value={prenom}
                  onChange={(e) => setPrenom(e.target.value)}
                />

                <input
                  className="input"
                  placeholder="Nom *"
                  required
                  value={nom}
                  onChange={(e) => setNom(e.target.value)}
                />

                <input
                  className="input"
                  placeholder="Poste / Fonction"
                  value={poste}
                  onChange={(e) => setPoste(e.target.value)}
                />

                {canReadHoraires && (
                  <>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                      Horaire de travail * (obligatoire — base des calculs retards &amp; paie)
                    </label>
                    {horairesForForm.isLoading ? (
                      <div style={{ fontSize: 12, color: colors.textMuted, marginBottom: 10 }}>
                        Chargement des horaires...
                      </div>
                    ) : formHoraires.length === 0 ? (
                      <div
                        style={{
                          padding: 10,
                          borderRadius: 8,
                          backgroundColor: colors.warningSoft,
                          border: `1px solid ${colors.warningBorder}`,
                          color: colors.warningText,
                          fontSize: 12,
                          marginBottom: 12,
                          lineHeight: '18px',
                        }}
                      >
                        Aucun horaire configuré pour cette entreprise. Créez d&apos;abord un horaire pour pouvoir enregistrer un employé.
                        {canWriteHoraires && (
                          <button
                            type="button"
                            onClick={() => {
                              setModalOpen(false);
                              setSubTab('horaires');
                            }}
                            style={{
                              display: 'block',
                              marginTop: 6,
                              background: 'none',
                              border: 'none',
                              padding: 0,
                              color: colors.primary,
                              fontWeight: 700,
                              cursor: 'pointer',
                              textDecoration: 'underline',
                            }}
                          >
                            Aller à l&apos;onglet Horaires →
                          </button>
                        )}
                      </div>
                    ) : (
                      <>
                        <select
                          className="input"
                          required
                          value={horaireId}
                          onChange={(e) => {
                            setHoraireId(e.target.value);
                            setAutoMatchedHoraireId('');
                            setAutoMatchKind('manual');
                          }}
                        >
                          <option value="">Sélectionner un horaire obligatoire *</option>
                          {formHoraires.map((h) => (
                            <option key={h.id} value={h.id}>
                              {h.nom} ({h.heure_debut} – {h.heure_fin})
                            </option>
                          ))}
                        </select>
                        {autoMatchedHoraireId && String(horaireId) === String(autoMatchedHoraireId) && (
                          <div style={{ fontSize: 11, color: colors.successText, fontWeight: 600, marginTop: -6, marginBottom: 10 }}>
                            {autoMatchKind === 'dept'
                              ? '✓ Horaire affilié au département sélectionné automatiquement.'
                              : '✓ Horaire attribué automatiquement selon le site.'}
                          </div>
                        )}
                      </>
                    )}
                  </>
                )}

                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    color: colors.textMuted,
                    marginTop: 6,
                    marginBottom: 8,
                    paddingTop: 10,
                    borderTop: `1px solid ${colors.border}`,
                  }}
                >
                  Informations facultatives
                </div>

                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                  Matricule (facultatif)
                </label>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 4 }}>
                  <input
                    className="input"
                    placeholder={`Auto : ${autoMatriculePreview} (si vide)`}
                    value={matricule}
                    onChange={(e) => setMatricule(e.target.value)}
                    style={{ flex: 1, marginBottom: 0 }}
                  />
                  {!matricule.trim() && (
                    <button
                      type="button"
                      onClick={() => setMatricule(autoMatriculePreview)}
                      style={{
                        padding: '10px 12px',
                        borderRadius: 8,
                        border: `1px solid ${colors.primary}`,
                        backgroundColor: colors.accentSurface,
                        color: colors.primary,
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      Générer
                    </button>
                  )}
                </div>
                <div style={{ fontSize: 11, color: colors.textMuted, marginBottom: 10 }}>
                  {!editingEmp && !matricule.trim()
                    ? `Sera généré automatiquement selon l'entreprise : ${autoMatriculePreview}`
                    : 'Personnalisable ou généré automatiquement selon le nom de l’entreprise.'}
                </div>

                <input
                  className="input"
                  type="tel"
                  placeholder="Téléphone / Numéro (facultatif)"
                  value={telephone}
                  onChange={(e) => setTelephone(e.target.value)}
                />
                <input
                  className="input"
                  type="email"
                  placeholder="Email (facultatif)"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                  <div style={{ flex: 1, minWidth: 165 }}>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: colors.textMuted, marginBottom: 3 }}>
                      Date d&apos;embauche (facultatif)
                    </label>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <input
                        ref={dateEmbaucheRef}
                        className="input"
                        type="date"
                        value={dateEmbauche}
                        onChange={(e) => setDateEmbauche(e.target.value)}
                        style={{ flex: 1, marginBottom: 0 }}
                      />
                      <button
                        type="button"
                        title="Ouvrir le calendrier"
                        onClick={() => {
                          if (dateEmbaucheRef.current?.showPicker) {
                            dateEmbaucheRef.current.showPicker();
                          } else {
                            dateEmbaucheRef.current?.focus();
                          }
                        }}
                        style={{
                          padding: '10px',
                          borderRadius: 8,
                          border: `1px solid ${colors.border}`,
                          backgroundColor: colors.surfaceMuted,
                          color: colors.primary,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Calendar size={16} />
                      </button>
                      {dateEmbauche && (
                        <button
                          type="button"
                          onClick={() => setDateEmbauche('')}
                          title="Effacer la date"
                          style={{
                            padding: '10px',
                            borderRadius: 8,
                            border: `1px solid ${colors.border}`,
                            backgroundColor: colors.surfaceMuted,
                            color: colors.danger,
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  </div>

                  <div style={{ flex: 1, minWidth: 150 }}>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: colors.textMuted, marginBottom: 3 }}>
                      Type de contrat (facultatif)
                    </label>
                    <select
                      className="input"
                      value={typeContrat}
                      onChange={(e) => setTypeContrat(e.target.value)}
                      style={{ marginBottom: 0 }}
                    >
                      <option value="">Non précisé (facultatif)</option>
                      {CONTRAT_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div
                  style={{
                    border: `1px solid ${colors.border}`,
                    borderRadius: 10,
                    padding: 12,
                    marginBottom: 14,
                    backgroundColor: colors.surfaceMuted,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: colors.text, marginBottom: 8 }}>
                    <Coins size={14} color={colors.primary} />
                    <span>Rémunération &amp; Paie (facultatif — calcul auto des retenues)</span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 10 }}>
                    {REMUN_MODES.map((m) => {
                      const active = modeRemun === m.key;
                      return (
                        <button
                          key={m.key}
                          type="button"
                          onClick={() => setModeRemun(active ? '' : m.key)}
                          style={{
                            padding: '8px 6px',
                            borderRadius: 8,
                            border: `1px solid ${active ? colors.primary : colors.border}`,
                            backgroundColor: active ? colors.accentSurface : colors.card,
                            color: active ? colors.primary : colors.text,
                            fontSize: 12,
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          {m.label}
                        </button>
                      );
                    })}
                  </div>
                  {modeRemun && (
                    <>
                      <input
                        className="input"
                        type="number"
                        min="0"
                        step="1"
                        placeholder={
                          modeRemun === 'mensuel'
                            ? 'Salaire mensuel de base (FCFA)'
                            : modeRemun === 'hebdomadaire'
                              ? 'Salaire hebdomadaire (FCFA)'
                              : modeRemun === 'horaire'
                                ? 'Taux horaire (FCFA / heure)'
                                : 'Tarif unitaire par tâche (FCFA)'
                        }
                        value={salaireBase}
                        onChange={(e) => setSalaireBase(e.target.value)}
                      />
                      {modeRemun === 'tache' && (
                        <input
                          className="input"
                          type="number"
                          min="0"
                          step="1"
                          placeholder="Pénalité forfaitaire si retard (FCFA, optionnel)"
                          value={penaliteRetard}
                          onChange={(e) => setPenaliteRetard(e.target.value)}
                        />
                      )}
                      {Number(salaireBase) > 0 && (() => {
                        const selectedHor =
                          formHoraires.find((h) => String(h.id) === String(horaireId)) || null;
                        const prev = resolveEmployeePayroll(
                          {
                            mode_remuneration: modeRemun,
                            type_remuneration: modeRemun,
                            salaire_base: Number(salaireBase),
                            taux_penalite_retard: Number(penaliteRetard || 0),
                          },
                          null,
                          selectedHor
                        );
                        return (
                          <div style={{ fontSize: 11, color: colors.successText, backgroundColor: colors.successSoft, border: `1px solid ${colors.successBorder}`, padding: '7px 9px', borderRadius: 6, lineHeight: '17px' }}>
                            {modeRemun === 'tache' ? (
                              <>
                                Tarif : <strong>{formatCurrency(prev.taskRate)} / tâche</strong>
                                {prev.penaliteRetardTache > 0
                                  ? ` • Pénalité retard : −${formatCurrency(prev.penaliteRetardTache)}`
                                  : ' • Aucune retenue horaire sur retard'}
                              </>
                            ) : (
                              <>
                                Taux horaire estimé : <strong>{formatCurrency(prev.hourlyRate)}/h</strong> •{' '}
                                Retenue retard : <strong>{prev.minuteRate.toFixed(1)} FCFA/min</strong> ({prev.metrics.dailyHours}h/j)
                              </>
                            )}
                          </div>
                        );
                      })()}
                    </>
                  )}
                </div>

                {!editingEmp && canCreateAccount && (
                  <div
                    style={{
                      border: `1px solid ${colors.primary}`,
                      borderRadius: 10,
                      padding: 12,
                      marginBottom: 14,
                      backgroundColor: colors.accentSurface,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: 12.5,
                        fontWeight: 700,
                        color: colors.text,
                      }}
                    >
                      <CheckSquare size={15} color={colors.primary} />
                      <KeyRound size={14} color={colors.primary} />
                      <span>Création automatique du compte Employé</span>
                    </div>
                    <div style={{ fontSize: 11, color: colors.textMuted, marginTop: 4, lineHeight: '16px' }}>
                      Le compte avec le rôle Employé est créé en même temps. Les comptes Gérant / Admin restent créés séparément dans Utilisateurs.
                    </div>
                    <div style={{ marginTop: 10 }}>
                      <div
                        style={{
                          fontSize: 11.5,
                          color: colors.text,
                          backgroundColor: colors.card,
                          border: `1px solid ${colors.border}`,
                          borderRadius: 8,
                          padding: '7px 10px',
                          marginBottom: 8,
                        }}
                      >
                        <div>
                          Identifiant : <strong>{autoLoginPreview.loginEmail}</strong>
                        </div>
                        {autoLoginPreview.shortAlias && (
                          <div style={{ fontSize: 11, color: colors.textMuted, marginTop: 2 }}>
                            Connexion simplifiée possible avec : <strong>{autoLoginPreview.shortAlias}</strong>
                          </div>
                        )}
                      </div>
                      <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                        Mot de passe provisoire (8 caractères min.)
                      </label>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <input
                          className="input"
                          type="text"
                          minLength={8}
                          value={accountPassword}
                          onChange={(e) => setAccountPassword(e.target.value)}
                          style={{ flex: 1, marginBottom: 0, backgroundColor: colors.card }}
                        />
                        <button
                          type="button"
                          onClick={() => setAccountPassword(generateTempPassword())}
                          style={{
                            padding: '10px 10px',
                            borderRadius: 8,
                            border: `1px solid ${colors.primary}`,
                            backgroundColor: colors.card,
                            color: colors.primary,
                            fontSize: 11.5,
                            fontWeight: 700,
                            cursor: 'pointer',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          Régénérer
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  className="btn"
                  style={{ backgroundColor: colors.primary }}
                  disabled={saveEmploye.isPending}
                >
                  {saveEmploye.isPending ? <span className="spinner-sm" /> : editingEmp ? 'Enregistrer' : "Créer l'employé"}
                </button>

                {editingEmp && (
                  !confirmArchive ? (
                    <button
                      type="button"
                      onClick={() => setConfirmArchive(true)}
                      style={{
                        width: '100%',
                        padding: 10,
                        marginTop: 8,
                        borderRadius: 8,
                        border: `1px solid ${colors.dangerBorder}`,
                        backgroundColor: colors.dangerSoft,
                        color: colors.dangerText,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      Archiver cet employé
                    </button>
                  ) : (
                    <div style={{ marginTop: 8, padding: 10, borderRadius: 8, backgroundColor: colors.dangerSoft, border: `1px solid ${colors.dangerBorder}`, textAlign: 'center' }}>
                      <div style={{ fontSize: 13, color: colors.dangerText, fontWeight: 600, marginBottom: 8 }}>
                        Confirmer l&apos;archivage de {[editingEmp.prenom, editingEmp.nom].filter(Boolean).join(' ')} ?
                      </div>
                      <button
                        type="button"
                        className="btn"
                        style={{ backgroundColor: colors.danger }}
                        disabled={archiveEmploye.isPending}
                        onClick={() => archiveEmploye.mutate(editingEmp.id)}
                      >
                        Confirmer l&apos;archivage
                      </button>
                    </div>
                  )
                )}
              </form>
              );
            })()}

            {subTab === 'horaires' && (() => {
              const entTarget = horaireModalEntId || activeEntrepriseForHoraires;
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
                if (entTarget && String(emp.entreprise_id || '') !== String(entTarget)) return false;
                if (horaireDeptId) return String(emp.departement_id || '') === String(horaireDeptId);
                if (effectiveHoraireSiteId) return String(emp.site_id || '') === String(effectiveHoraireSiteId);
                return false;
              });

              return (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setModalError('');
                  if (!entTarget) {
                    setModalError('Veuillez choisir une entreprise');
                    return;
                  }
                  if (selectedDays.length === 0) {
                    setModalError('Sélectionnez au moins un jour');
                    return;
                  }
                  const HM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
                  if (!HM_RE.test(heureDebut) || !HM_RE.test(heureFin)) {
                    setModalError("Les heures d'arrivée et de départ doivent être au format HH:MM (ex: 08:00).");
                    return;
                  }
                  if ((pauseDebut && !HM_RE.test(pauseDebut)) || (pauseFin && !HM_RE.test(pauseFin))) {
                    setModalError('Les heures de pause doivent être au format HH:MM.');
                    return;
                  }
                  if (horaireDateDebut && horaireDateFin && horaireDateFin < horaireDateDebut) {
                    setModalError("La date de fin d'horaire doit être postérieure ou égale à la date de début.");
                    return;
                  }
                  const payload = {
                    entreprise_id: entTarget,
                    site_id: effectiveHoraireSiteId || null,
                    departement_id: horaireDeptId || null,
                    nom: horaireNom.trim(),
                    heure_debut: heureDebut,
                    heure_fin: heureFin,
                    pause_debut: pauseDebut || undefined,
                    pause_fin: pauseFin || undefined,
                    jours_semaine: selectedDays.join(','),
                    tolerance_retard_min: Math.max(0, Number(tolerance) || 15),
                    date_debut: horaireDateDebut || null,
                    date_fin: horaireDateFin || null,
                  };
                  const siteObj = horaireFormSites.find(
                    (st) => String(st.id) === String(effectiveHoraireSiteId)
                  );
                  const deptObj = (deptsForHoraireForm.data || []).find(
                    (d) => String(d.id) === String(horaireDeptId)
                  );
                  saveHoraire.mutate({
                    id: editingHoraire?.id,
                    payload,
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
              >
                {!editingHoraire && entList.length > 0 && (
                  <>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                      Entreprise *
                    </label>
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
                {horaireEntTarget && (
                  <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
                    <select
                      className="input"
                      value={effectiveHoraireSiteId}
                      onChange={(e) => {
                        setHoraireSiteId(e.target.value);
                        setHoraireDeptId('');
                      }}
                      style={{ marginBottom: 0, flex: 1 }}
                    >
                      {!allowedSiteSet && <option value="">Site (facultatif — toute l&apos;entreprise)</option>}
                      {horaireFormSites.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.nom}
                        </option>
                      ))}
                    </select>
                    {effectiveHoraireSiteId && (
                      <select
                        className="input"
                        value={horaireDeptId}
                        onChange={(e) => setHoraireDeptId(e.target.value)}
                        style={{ marginBottom: 0, flex: 1 }}
                      >
                        <option value="">Département (facultatif)</option>
                        {(deptsForHoraireForm.data || []).map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.nom}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}
                <input
                  className="input"
                  placeholder="Nom de l'horaire * (ex: Bureau Standard)"
                  required
                  value={horaireNom}
                  onChange={(e) => setHoraireNom(e.target.value)}
                />
                <div style={{ display: 'flex', gap: 8 }}>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: colors.textMuted, marginBottom: 3 }}>
                      Début *
                    </label>
                    <input
                      className="input"
                      type="time"
                      required
                      value={heureDebut}
                      onChange={(e) => setHeureDebut(e.target.value)}
                    />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: colors.textMuted, marginBottom: 3 }}>
                      Fin *
                    </label>
                    <input
                      className="input"
                      type="time"
                      required
                      value={heureFin}
                      onChange={(e) => setHeureFin(e.target.value)}
                    />
                  </div>
                </div>
                <div
                  style={{
                    padding: '7px 10px',
                    borderRadius: 8,
                    marginBottom: 10,
                    fontSize: 12,
                    fontWeight: 600,
                    backgroundColor: overnight ? colors.violetSoft : colors.accentSurface,
                    color: overnight ? colors.violetText : colors.primary,
                    border: `1px solid ${overnight ? colors.violetBorder : colors.border}`,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  {overnight && <Moon size={13} />}
                  <span>
                    {overnight
                      ? `Shift de nuit (passage minuit) • ${previewMetrics.dailyHours}h/j (${previewMetrics.weeklyHours}h/sem.)`
                      : `Amplitude calculée : ${previewMetrics.dailyHours}h/jour • ${previewMetrics.weeklyHours}h/semaine`}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: colors.textMuted, marginBottom: 3 }}>
                      Début pause
                    </label>
                    <input
                      className="input"
                      type="time"
                      value={pauseDebut}
                      onChange={(e) => setPauseDebut(e.target.value)}
                    />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: colors.textMuted, marginBottom: 3 }}>
                      Fin pause
                    </label>
                    <input
                      className="input"
                      type="time"
                      value={pauseFin}
                      onChange={(e) => setPauseFin(e.target.value)}
                    />
                  </div>
                </div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 6 }}>
                  Jours travaillés *
                </label>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 10 }}>
                  {WEEK_DAYS.map((d) => {
                    const active = selectedDays.includes(d.num);
                    return (
                      <button
                        key={d.num}
                        type="button"
                        onClick={() => toggleDay(d.num)}
                        style={{
                          padding: '6px 10px',
                          borderRadius: 6,
                          border: `1px solid ${active ? colors.primary : colors.border}`,
                          backgroundColor: active ? colors.primary : colors.surfaceMuted,
                          color: active ? '#fff' : colors.text,
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
                <input
                  className="input"
                  type="number"
                  placeholder="Tolérance retard (minutes)"
                  value={tolerance}
                  onChange={(e) => setTolerance(e.target.value)}
                />

                <div style={{ display: 'flex', gap: 8, marginBottom: 4 }}>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: colors.textMuted, marginBottom: 3 }}>
                      Date début (facultatif)
                    </label>
                    <input
                      className="input"
                      type="date"
                      value={horaireDateDebut}
                      onChange={(e) => setHoraireDateDebut(e.target.value)}
                    />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: colors.textMuted, marginBottom: 3 }}>
                      Date fin (facultatif)
                    </label>
                    <input
                      className="input"
                      type="date"
                      value={horaireDateFin}
                      onChange={(e) => setHoraireDateFin(e.target.value)}
                    />
                  </div>
                </div>

                {matchingExistingEmps.length > 0 && (
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '9px 10px',
                      borderRadius: 8,
                      backgroundColor: colors.successSoft,
                      border: `1px solid ${colors.successBorder}`,
                      fontSize: 12,
                      fontWeight: 600,
                      color: colors.successText,
                      marginBottom: 12,
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={applyHoraireExisting}
                      onChange={(e) => setApplyHoraireExisting(e.target.checked)}
                    />
                    <span>
                      Appliquer aussi aux {matchingExistingEmps.length} employé(s) déjà existant(s) de ce{' '}
                      {horaireDeptId ? 'département' : 'site'}
                    </span>
                  </label>
                )}

                <button
                  type="submit"
                  className="btn"
                  style={{ backgroundColor: colors.primary }}
                  disabled={saveHoraire.isPending}
                >
                  {saveHoraire.isPending ? (
                    <span className="spinner-sm" />
                  ) : editingHoraire ? (
                    'Enregistrer les modifications'
                  ) : (
                    'Créer'
                  )}
                </button>
              </form>
              );
            })()}

            {subTab === 'feries' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setModalError('');
                  createFerie.mutate({
                    entreprise_id: activeEntrepriseForHoraires || undefined,
                    nom: ferieNom.trim(),
                    date: ferieDate,
                  });
                }}
              >
                <input
                  className="input"
                  placeholder="Libellé *"
                  required
                  value={ferieNom}
                  onChange={(e) => setFerieNom(e.target.value)}
                />
                <input
                  className="input"
                  type="date"
                  required
                  value={ferieDate}
                  onChange={(e) => setFerieDate(e.target.value)}
                />
                <button type="submit" className="btn" style={{ backgroundColor: colors.primary }}>
                  Créer
                </button>
              </form>
            )}

            <button
              type="button"
              onClick={() => {
                setModalOpen(false);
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
          </div>
        </div>
      )}

      {/* Modal Enrôlement Biométrique (5 doigts : 1 principal + 4 secours) */}
      {enrolEmp && (
        <div className="modal-backdrop">
          <div className="modal-sheet">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <h3 style={{ margin: 0, fontSize: 19, color: colors.text }}>
                Enrôlement biométrique
              </h3>
              <button
                type="button"
                className="icon-btn"
                onClick={() => empreintesQuery.refetch()}
                title="Rafraîchir les empreintes"
              >
                <RefreshCw
                  size={16}
                  style={empreintesQuery.isRefetching ? { animation: 'spin 0.8s linear infinite' } : undefined}
                />
              </button>
            </div>
            <div style={{ fontSize: 14, fontWeight: 600, color: colors.text, marginBottom: 4 }}>
              {[enrolEmp.prenom, enrolEmp.nom].filter(Boolean).join(' ')}
            </div>
            <div style={{ fontSize: 12, color: colors.textMuted, marginBottom: 14 }}>
              {enrolledList.length}/{maxFingers} empreinte(s) enregistrée(s)
            </div>

            {!!modalError && (
              <div className="toast-banner toast-error">
                <span>{modalError}</span>
              </div>
            )}

            <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
              1. Choisir la pointeuse ESP32 cible
            </label>
            <select
              className="input"
              value={selectedSerial}
              onChange={(e) => setSelectedSerial(e.target.value)}
              style={{ marginBottom: 8 }}
            >
              <option value="">Sélectionner une pointeuse...</option>
              {availablePointeuses.map((p) => {
                const online = isTerminalOnline(p);
                return (
                  <option key={p.id} value={p.serial}>
                    {p.nom || p.serial} ({p.serial}) — {online ? '🟢 En ligne' : '🔴 Hors ligne'}
                  </option>
                );
              })}
            </select>
            {selectedSerial && (() => {
              const term = availablePointeuses.find((p) => p.serial === selectedSerial);
              const online = term ? isTerminalOnline(term) : false;
              if (!online) {
                return (
                  <div style={{ padding: 8, backgroundColor: colors.dangerSoft, border: `1px solid ${colors.dangerBorder}`, borderRadius: 6, color: colors.dangerText, fontSize: 12, marginBottom: 10, fontWeight: 600 }}>
                    ⚠️ Cette pointeuse est hors ligne. L&apos;enrôlement biométrique nécessite une pointeuse active et connectée au réseau.
                  </div>
                );
              }
              return null;
            })()}
            {pointeuses.isError && (
              <div style={{ padding: 10, backgroundColor: colors.dangerSoft, border: `1px solid ${colors.dangerBorder}`, borderRadius: 6, color: colors.dangerText, fontSize: 12, marginBottom: 12, fontWeight: 600 }}>
                {pointeuses.error?.status === 403
                  ? "Droits insuffisants (voir_pointeuses) : votre compte n'a pas accès à la liste des pointeuses. Demandez à l'administrateur d'activer « Voir pointeuses » dans vos droits."
                  : pointeuses.error?.message || 'Impossible de charger les pointeuses.'}
              </div>
            )}
            {!pointeuses.isLoading && !pointeuses.isError && availablePointeuses.length === 0 && (
              <div style={{ fontSize: 12, color: colors.warning, marginBottom: 12 }}>
                Aucune pointeuse enregistrée pour l&apos;entreprise de cet employé.
              </div>
            )}

            <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 6 }}>
              2. Empreintes de l&apos;employé ({maxFingers} emplacements)
            </label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 }}>
              {dynamicFingerSlots.map((slot, idx) => {
                const fp = enrolledList[idx];
                return (
                  <div
                    key={slot.num}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '10px 12px',
                      borderRadius: 8,
                      border: `1px solid ${fp ? colors.successBorder : colors.border}`,
                      backgroundColor: fp ? colors.successSoft : colors.surfaceMuted,
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 600, color: colors.text }}>
                        {fp?.est_principal ? 'Empreinte principale' : slot.label}
                      </div>
                      <div style={{ fontSize: 11, color: colors.textMuted }}>
                        {fp
                          ? `Capteur #${fp.finger_id} • Pointeuse ${fp.serial}`
                          : slot.hint}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Badge
                        label={fp ? 'Enregistrée' : 'Disponible'}
                        tone={fp ? 'success' : 'neutral'}
                      />
                      {fp && fp.serial && fp.finger_id != null && (() => {
                        const fpKey = `${fp.serial}:${fp.finger_id}`;
                        return confirmDeleteFpKey === fpKey ? (
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteFpKey(null);
                                deleteEmpreinte.mutate({
                                  employeId: enrolEmp.id,
                                  serial: fp.serial,
                                  fingerId: fp.finger_id,
                                });
                              }}
                              style={{
                                backgroundColor: colors.danger,
                                color: '#fff',
                                border: 'none',
                                borderRadius: 6,
                                padding: '3px 7px',
                                fontSize: 11,
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              Confirmer
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteFpKey(null)}
                              style={{
                                background: 'none',
                                border: `1px solid ${colors.border}`,
                                color: colors.textMuted,
                                borderRadius: 6,
                                padding: '3px 6px',
                                fontSize: 11,
                                cursor: 'pointer',
                              }}
                            >
                              Annuler
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteFpKey(fpKey)}
                            title="Supprimer cette empreinte"
                            style={{
                              background: 'none',
                              border: 'none',
                              color: colors.danger,
                              cursor: 'pointer',
                              padding: 4,
                            }}
                          >
                            <Trash2 size={14} />
                          </button>
                        );
                      })()}
                    </div>
                  </div>
                );
              })}
            </div>

            {enrolInfo && (
              <div
                style={{
                  backgroundColor:
                    liveEnrolStatus === 'done'
                      ? colors.successSoft
                      : liveEnrolStatus === 'failed' || liveEnrolStatus === 'expired'
                        ? colors.dangerSoft
                        : colors.accentSurface,
                  border: `1px solid ${
                    liveEnrolStatus === 'done'
                      ? colors.successBorder
                      : liveEnrolStatus === 'failed' || liveEnrolStatus === 'expired'
                        ? colors.dangerBorder
                        : colors.primary
                  }`,
                  borderRadius: 8,
                  padding: 12,
                  fontSize: 13,
                  color: colors.text,
                  marginBottom: 12,
                  lineHeight: '20px',
                }}
              >
                {liveEnrolStatus === 'done' ? (
                  <>
                    <strong>Empreinte enregistrée avec succès !</strong>
                    <br />
                    Capteur #{liveEnrol?.finger_id ?? enrolInfo.finger_id} sur {liveEnrol?.serial || enrolInfo.serial}.
                  </>
                ) : liveEnrolStatus === 'failed' || liveEnrolStatus === 'expired' ? (
                  <>
                    <strong>Échec de l&apos;enrôlement ({liveEnrolStatus === 'expired' ? 'expiré' : 'erreur'})</strong>
                    <br />
                    {liveEnrol?.error || 'La capture a échoué ou expiré. Vous pouvez relancer.'}
                  </>
                ) : (
                  <>
                    <strong>En attente du doigt sur le capteur... (ID #{enrolInfo.finger_id || liveEnrol?.finger_id || '?'})</strong>
                    <br />
                    1. Posez le doigt sur la pointeuse <strong>{enrolInfo.serial || liveEnrol?.serial}</strong>.
                    <br />
                    2. Le capteur effectue 2 captures successives (suivi en direct actif).
                  </>
                )}
              </div>
            )}

            <button
              type="button"
              className="btn"
              style={{ backgroundColor: colors.primary }}
              disabled={
                enroler.isPending ||
                !selectedSerial ||
                enrolledList.length >= maxFingers ||
                liveEnrolStatus === 'pending' ||
                !(() => {
                  const t = availablePointeuses.find((p) => p.serial === selectedSerial);
                  return t ? isTerminalOnline(t) : false;
                })()
              }
              onClick={() => {
                setModalError('');
                enroler.mutate({
                  id: enrolEmp.id,
                  payload: {
                    serial: selectedSerial,
                    entreprise_id: enrolEmp.entreprise_id,
                  },
                });
              }}
            >
              {enroler.isPending ? (
                <span className="spinner-sm" />
              ) : enrolledList.length >= maxFingers ? (
                `Maximum ${maxFingers} empreintes atteint`
              ) : liveEnrolStatus === 'pending' ? (
                'Capture en cours sur la pointeuse...'
              ) : (
                `Enrôler une nouvelle empreinte (${enrolledList.length + 1}/${maxFingers})`
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setEnrolEmp(null);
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
          </div>
        </div>
      )}

      {/* Modal Tâches effectuées (pour employés rémunérés à la tâche) */}
      {taskEmp && (() => {
        const payInfo = resolveEmployeePayroll(taskEmp, localPayrollMap[String(taskEmp.id)] || null, null);
        const empTasks = taskEmpDetailQuery.data || tasksList.filter((t) => String(t.employe_id) === String(taskEmp.id));
        return (
          <div className="modal-backdrop">
            <div className="modal-sheet">
              <h3 style={{ margin: '0 0 4px', fontSize: 19, color: colors.text }}>
                Tâches effectuées
              </h3>
              <div style={{ fontSize: 13, color: colors.textMuted, marginBottom: 12 }}>
                {[taskEmp.prenom, taskEmp.nom].filter(Boolean).join(' ')} •{' '}
                {payInfo.taskRate > 0 ? `${formatCurrency(payInfo.taskRate, payInfo.devise)} / tâche` : 'Tarif tâche non défini'}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!taskTitre.trim()) return;
                  createTaskMutation.mutate({
                    employeId: taskEmp.id,
                    payload: {
                      titre: taskTitre.trim(),
                      quantite: Math.max(1, Number(taskQuantite) || 1),
                      date: taskDate || new Date().toISOString().slice(0, 10),
                    },
                  });
                }}
                style={{ marginBottom: 14 }}
              >
                <input
                  className="input"
                  placeholder="Libellé de la tâche * (ex: Livraison, Montage)"
                  required
                  value={taskTitre}
                  onChange={(e) => setTaskTitre(e.target.value)}
                />
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="input"
                    type="number"
                    min="1"
                    placeholder="Qté"
                    value={taskQuantite}
                    onChange={(e) => setTaskQuantite(e.target.value)}
                    style={{ width: 90 }}
                  />
                  <input
                    className="input"
                    type="date"
                    value={taskDate}
                    onChange={(e) => setTaskDate(e.target.value)}
                    style={{ flex: 1 }}
                  />
                </div>
                <button
                  type="submit"
                  className="btn"
                  disabled={createTaskMutation.isPending}
                  style={{ backgroundColor: colors.teal }}
                >
                  {createTaskMutation.isPending ? <span className="spinner-sm" /> : 'Enregistrer la tâche'}
                </button>
              </form>

              <div style={{ maxHeight: 220, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
                {taskEmpDetailQuery.isLoading ? (
                  <div style={{ fontSize: 12, color: colors.textMuted, textAlign: 'center', padding: 12 }}>
                    Chargement...
                  </div>
                ) : empTasks.length === 0 ? (
                  <div style={{ fontSize: 12, color: colors.textMuted, textAlign: 'center', padding: 12 }}>
                    Aucune tâche enregistrée pour cet employé.
                  </div>
                ) : (
                  empTasks.map((t) => (
                    <div
                      key={t.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '8px 10px',
                        border: `1px solid ${colors.border}`,
                        borderRadius: 8,
                        backgroundColor: colors.surfaceMuted,
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 600, color: colors.text }}>
                          {t.titre} × {t.quantite}
                        </div>
                        <div style={{ fontSize: 11, color: colors.textMuted }}>
                          {String(t.date || '').slice(0, 10)}
                          {payInfo.taskRate > 0 ? ` • ${formatCurrency(t.quantite * payInfo.taskRate, payInfo.devise)}` : ''}
                        </div>
                      </div>
                      {confirmDeleteTaskId === t.id ? (
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <button
                            type="button"
                            disabled={deleteTaskMutation.isPending}
                            onClick={() => deleteTaskMutation.mutate({ employeId: taskEmp.id, taskId: t.id })}
                            style={{
                              backgroundColor: colors.danger,
                              color: '#fff',
                              border: 'none',
                              borderRadius: 6,
                              padding: '3px 7px',
                              fontSize: 11,
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            Supprimer ?
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteTaskId(null)}
                            style={{
                              background: 'none',
                              border: `1px solid ${colors.border}`,
                              color: colors.textMuted,
                              borderRadius: 6,
                              padding: '3px 6px',
                              fontSize: 11,
                              cursor: 'pointer',
                            }}
                          >
                            Annuler
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteTaskId(t.id)}
                          style={{ background: 'none', border: 'none', color: colors.danger, cursor: 'pointer', padding: 4 }}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>

              <button
                type="button"
                onClick={() => setTaskEmp(null)}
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
            </div>
          </div>
        );
      })()}

      {/* Modal Actions Groupées (en lot) */}
      {bulkModalOpen && (
        <div className="modal-backdrop">
          <div className="modal-sheet">
            <h3 style={{ margin: '0 0 6px', fontSize: 19, color: colors.text, textAlign: 'center' }}>
              Actions groupées ({selectedEmpIds.length} employé{selectedEmpIds.length > 1 ? 's' : ''})
            </h3>
            <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
              {[
                ['horaire', 'Horaire'],
                ['affectation', 'Site / Dépt'],
                ['contrat', 'Contrat'],
              ].map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setBulkActionTab(k)}
                  style={{
                    flex: 1,
                    padding: '8px 6px',
                    borderRadius: 8,
                    border: `1px solid ${bulkActionTab === k ? colors.primary : colors.border}`,
                    backgroundColor: bulkActionTab === k ? colors.primary : colors.surfaceMuted,
                    color: bulkActionTab === k ? '#fff' : colors.text,
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {bulkActionTab === 'horaire' && (
              <>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                  Horaire à attribuer
                </label>
                <select
                  className="input"
                  value={bulkHoraireId}
                  onChange={(e) => setBulkHoraireId(e.target.value)}
                >
                  <option value="">Sélectionner un horaire...</option>
                  {(horairesForBulk.data || [])
                    .filter((h) => !allowedSiteSet || !h.site_id || allowedSiteSet.has(String(h.site_id)))
                    .map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.nom} ({h.heure_debut} – {h.heure_fin})
                      </option>
                    ))}
                </select>
              </>
            )}

            {bulkActionTab === 'affectation' && (() => {
              const bulkSites = (sitesForBulk.data || []).filter(
                (st) => !allowedSiteSet || allowedSiteSet.has(String(st.id))
              );
              return (
              <>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                  Nouveau site d&apos;affectation
                </label>
                <select
                  className="input"
                  value={bulkSiteId}
                  onChange={(e) => {
                    setBulkSiteId(e.target.value);
                    setBulkDeptId('');
                  }}
                >
                  {!allowedSiteSet && <option value="">Aucun site spécifique</option>}
                  {bulkSites.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.nom}
                    </option>
                  ))}
                </select>
                {bulkSiteId && (
                  <>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                      Nouveau département (facultatif)
                    </label>
                    <select
                      className="input"
                      value={bulkDeptId}
                      onChange={(e) => setBulkDeptId(e.target.value)}
                    >
                      <option value="">Aucun département</option>
                      {(deptsForBulk.data || []).map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.nom}
                        </option>
                      ))}
                    </select>
                  </>
                )}
              </>
              );
            })()}

            {bulkActionTab === 'contrat' && (
              <>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                  Type de contrat à appliquer
                </label>
                <select
                  className="input"
                  value={bulkContrat}
                  onChange={(e) => setBulkContrat(e.target.value)}
                >
                  {CONTRAT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </>
            )}

            <button
              type="button"
              className="btn"
              style={{ backgroundColor: colors.primary }}
              disabled={bulkBusy}
              onClick={handleBulkSubmit}
            >
              {bulkBusy
                ? `Traitement ${bulkProgress}...`
                : `Appliquer à ${selectedEmpIds.length} employé(s)`}
            </button>
            <button
              type="button"
              onClick={() => setBulkModalOpen(false)}
              disabled={bulkBusy}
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
          </div>
        </div>
      )}

      {/* Modal Import Excel (.xlsx / .xls) & CSV */}
      {importModalOpen && (
        <div className="modal-backdrop">
          <div className="modal-sheet">
            <h3 style={{ margin: '0 0 6px', fontSize: 19, color: colors.text, textAlign: 'center' }}>
              Importer des employés (Excel / CSV)
            </h3>
            <p style={{ fontSize: 12, color: colors.textMuted, textAlign: 'center', margin: '0 0 12px' }}>
              Formats acceptés : .xlsx, .xls, .csv. Les matricules vides sont générés automatiquement selon l&apos;entreprise.
            </p>

            {importErr && (
              <div className="toast-banner toast-error" style={{ whiteSpace: 'pre-line' }}>
                <span>{importErr}</span>
              </div>
            )}

            {entList.length > 0 && (
              <>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                  Entreprise cible *
                </label>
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

            {importEntId && (() => {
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
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                    <select
                      className="input"
                      value={activeImportSiteId}
                      onChange={(e) => {
                        setImportSiteId(e.target.value);
                        setImportDeptId('');
                      }}
                      style={{ flex: 1, minWidth: 140, marginBottom: 0 }}
                    >
                      {!allowedSiteSet && <option value="">Site par défaut (facultatif)</option>}
                      {importSites.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.nom}
                        </option>
                      ))}
                    </select>
                    {activeImportSiteId && (
                      <select
                        className="input"
                        value={importDeptId}
                        onChange={(e) => setImportDeptId(e.target.value)}
                        style={{ flex: 1, minWidth: 140, marginBottom: 0 }}
                      >
                        <option value="">Dépt par défaut (facultatif)</option>
                        {(deptsForImportSite.data || []).map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.nom}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <select
                    className="input"
                    value={importHoraireId}
                    onChange={(e) => setImportHoraireId(e.target.value)}
                    style={{ marginBottom: 10 }}
                  >
                    <option value="">Horaire de repli si non précisé (auto par dépt/site)</option>
                    {importHoraires.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.nom} ({h.heure_debut} – {h.heure_fin})
                      </option>
                    ))}
                  </select>
                </>
              );
            })()}

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
              <button
                type="button"
                onClick={async () => {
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
                    setModalError(err?.message || 'Impossible de générer le modèle Excel');
                  }
                }}
                style={{
                  flex: 1,
                  padding: '9px 10px',
                  borderRadius: 8,
                  border: `1px solid ${colors.primary}`,
                  backgroundColor: colors.accentSurface,
                  color: colors.primary,
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
              >
                <Download size={14} />
                <span>Modèle Excel (.xlsx)</span>
              </button>
              <label
                style={{
                  flex: 1,
                  padding: '9px 10px',
                  borderRadius: 8,
                  border: `1px solid ${colors.tealBorder}`,
                  backgroundColor: colors.tealSoft,
                  color: colors.tealText,
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
              >
                <Upload size={14} />
                <span>Choisir Excel / CSV</span>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv,.ods"
                  style={{ display: 'none' }}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setImportErr('');
                    try {
                      const res = await parseSpreadsheetFile(file);
                      setImportRows(res.rows || []);
                      setImportSourceLabel(`${file.name} (${res.rows?.length || 0} ligne(s))`);
                    } catch (err) {
                      setImportErr(err.message || 'Impossible de lire le fichier');
                    }
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

            <button
              type="button"
              onClick={() => setImportPasteOpen((v) => !v)}
              style={{
                background: 'none',
                border: 'none',
                color: colors.primary,
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                padding: 0,
                marginBottom: 10,
                textDecoration: 'underline',
              }}
            >
              {importPasteOpen ? 'Masquer la zone de collage' : 'Ou coller directement depuis Excel / CSV'}
            </button>

            {importPasteOpen && (
              <div style={{ marginBottom: 10 }}>
                <textarea
                  className="input"
                  rows={4}
                  placeholder={'Prénom\tNom\tPoste\tTéléphone\nAminata\tOuédraogo\tRH\t+22670000001'}
                  value={importPasteText}
                  onChange={(e) => setImportPasteText(e.target.value)}
                  style={{ fontFamily: 'monospace', fontSize: 12, marginBottom: 6 }}
                />
                <button
                  type="button"
                  onClick={() => {
                    const res = parseSpreadsheetText(importPasteText);
                    setImportRows(res.rows || []);
                    setImportSourceLabel(`Texte collé (${res.rows?.length || 0} ligne(s))`);
                  }}
                  style={{
                    padding: '6px 10px',
                    borderRadius: 6,
                    border: `1px solid ${colors.primary}`,
                    backgroundColor: colors.card,
                    color: colors.primary,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Analyser le texte collé
                </button>
              </div>
            )}

            {importSourceLabel && (
              <div style={{ fontSize: 12, fontWeight: 700, color: colors.successText, marginBottom: 8 }}>
                ✓ {importSourceLabel}
              </div>
            )}

            {importRows.length > 0 && (
              <div
                style={{
                  maxHeight: 200,
                  overflowY: 'auto',
                  border: `1px solid ${colors.border}`,
                  borderRadius: 8,
                  padding: 8,
                  marginBottom: 12,
                  backgroundColor: colors.surfaceMuted,
                }}
              >
                {importRows.slice(0, 50).map((r, idx) => (
                  <div
                    key={idx}
                    style={{
                      padding: '6px 8px',
                      borderBottom: idx < importRows.length - 1 ? `1px solid ${colors.border}` : 'none',
                      fontSize: 12,
                      color: colors.text,
                    }}
                  >
                    <strong>{[r.prenom, r.nom].filter(Boolean).join(' ') || '(Sans nom)'}</strong>
                    {r.poste ? ` • ${r.poste}` : ''}
                    {r.departement ? ` • ${r.departement}` : ''}
                    {r.type_contrat ? ` • ${r.type_contrat}` : ''}
                    {r.salaire_base ? ` • ${r.salaire_base}` : ''}
                  </div>
                ))}
                {importRows.length > 50 && (
                  <div style={{ fontSize: 11, color: colors.textMuted, padding: 6 }}>
                    ... et {importRows.length - 50} autre(s) ligne(s)
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              className="btn"
              style={{ backgroundColor: colors.teal }}
              disabled={importBusy || importRows.length === 0 || !importEntId}
              onClick={handleRunImport}
            >
              {importBusy
                ? importStatusMsg || 'Import en cours...'
                : `Importer ${importRows.filter((r) => String(r.nom || '').trim()).length} employé(s)`}
            </button>
            <button
              type="button"
              onClick={() => setImportModalOpen(false)}
              disabled={importBusy}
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
          </div>
        </div>
      )}

      {createdCredsModal && (
        <div className="modal-backdrop">
          <div className="modal-sheet" style={{ maxWidth: 420 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <KeyRound size={20} color={colors.success} />
              <h3 style={{ margin: 0, fontSize: 18, color: colors.text }}>
                Compte Employé créé
              </h3>
            </div>
            <p style={{ margin: '0 0 12px', fontSize: 13, color: colors.textMuted, lineHeight: '19px' }}>
              Transmettez ces identifiants à <strong>{createdCredsModal.fullName || 'l’employé'}</strong> pour sa première connexion à l&apos;application.
            </p>
            <div
              style={{
                borderRadius: 10,
                border: `1px solid ${colors.border}`,
                backgroundColor: colors.surfaceMuted,
                padding: 12,
                fontSize: 13,
                marginBottom: 14,
              }}
            >
              <div style={{ marginBottom: 6 }}>
                <span style={{ color: colors.textMuted, fontSize: 11.5 }}>Identifiant (Email)</span>
                <div style={{ fontWeight: 700, color: colors.text, wordBreak: 'break-all' }}>
                  {createdCredsModal.email}
                </div>
              </div>
              {createdCredsModal.shortAlias && (
                <div style={{ marginBottom: 6 }}>
                  <span style={{ color: colors.textMuted, fontSize: 11.5 }}>Ou numéro / matricule</span>
                  <div style={{ fontWeight: 700, color: colors.primary }}>
                    {createdCredsModal.shortAlias}
                  </div>
                </div>
              )}
              <div>
                <span style={{ color: colors.textMuted, fontSize: 11.5 }}>Mot de passe provisoire</span>
                <div style={{ fontWeight: 700, color: colors.text, fontFamily: 'monospace', fontSize: 14 }}>
                  {createdCredsModal.password}
                </div>
              </div>
            </div>
            {createdCredsModal.entries?.length > 1 && (
              <div
                style={{
                  maxHeight: 180,
                  overflowY: 'auto',
                  borderRadius: 10,
                  border: `1px solid ${colors.border}`,
                  padding: '6px 10px',
                  marginBottom: 12,
                  backgroundColor: colors.card,
                }}
              >
                {createdCredsModal.entries.map((entry, idx) => (
                  <div
                    key={`${entry.email}-${idx}`}
                    style={{
                      padding: '7px 0',
                      borderBottom: idx < createdCredsModal.entries.length - 1 ? `1px solid ${colors.border}` : 'none',
                      fontSize: 12,
                    }}
                  >
                    <div style={{ fontWeight: 700, color: colors.text }}>{entry.fullName || entry.email}</div>
                    <div style={{ color: colors.primary, fontWeight: 600 }}>{entry.shortAlias || entry.email}</div>
                    <div style={{ color: colors.textMuted, fontFamily: 'monospace' }}>Mot de passe : {entry.password}</div>
                  </div>
                ))}
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn"
                style={{ flex: 1, minWidth: 150, backgroundColor: colors.primary }}
                onClick={() => {
                  const text =
                    createdCredsModal.entries?.length > 1
                      ? createdCredsModal.entries
                          .map(
                            (entry) =>
                              `${entry.fullName || entry.email}\nIdentifiant : ${entry.shortAlias || entry.email}\nMot de passe : ${entry.password}`
                          )
                          .join('\n\n')
                      : [
                          `Accès TalentSphere (${createdCredsModal.fullName || 'Employé'})`,
                          `Identifiant : ${createdCredsModal.shortAlias || createdCredsModal.email}`,
                          createdCredsModal.shortAlias ? `Email complet : ${createdCredsModal.email}` : null,
                          `Mot de passe : ${createdCredsModal.password}`,
                        ]
                          .filter(Boolean)
                          .join('\n');
                  navigator.clipboard?.writeText(text).then(() => setCredsCopied(true)).catch(() => {});
                }}
              >
                {credsCopied ? 'Identifiants copiés ✓' : 'Copier'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const list = createdCredsModal.entries?.length
                    ? createdCredsModal.entries
                    : [createdCredsModal];
                  exportToPDF({
                    title: 'Fiche identifiants de connexion',
                    subtitle: `${list.length} compte(s) employé • Document confidentiel`,
                    filename: `identifiants-${new Date().toISOString().slice(0, 10)}.pdf`,
                    headers: ['Nom complet', 'Identifiant', 'Email technique', 'Mot de passe provisoire'],
                    rows: list.map((it) => [
                      it.fullName || '-',
                      it.shortAlias || it.email || '-',
                      it.email || '-',
                      it.password || '-',
                    ]),
                  });
                }}
                style={{
                  padding: '0 12px',
                  height: 44,
                  borderRadius: 10,
                  border: `1px solid ${colors.tealBorder}`,
                  backgroundColor: colors.tealSoft,
                  color: colors.tealText,
                  fontWeight: 700,
                  fontSize: 12.5,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <Download size={14} />
                <span>PDF</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const list = createdCredsModal.entries?.length
                    ? createdCredsModal.entries
                    : [createdCredsModal];
                  printTableDocument({
                    title: 'Fiche identifiants de connexion',
                    subtitle: `${list.length} compte(s) employé • Document confidentiel`,
                    headers: ['Nom complet', 'Identifiant', 'Email technique', 'Mot de passe provisoire'],
                    rows: list.map((it) => [
                      it.fullName || '-',
                      it.shortAlias || it.email || '-',
                      it.email || '-',
                      it.password || '-',
                    ]),
                  });
                }}
                style={{
                  padding: '0 12px',
                  height: 44,
                  borderRadius: 10,
                  border: `1px solid ${colors.border}`,
                  backgroundColor: colors.surfaceMuted,
                  color: colors.text,
                  fontWeight: 700,
                  fontSize: 12.5,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <Printer size={14} />
                <span>Imprimer</span>
              </button>
              <button
                type="button"
                onClick={() => setCreatedCredsModal(null)}
                style={{
                  padding: '0 14px',
                  height: 44,
                  borderRadius: 10,
                  border: `1px solid ${colors.border}`,
                  backgroundColor: colors.card,
                  color: colors.text,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {credsDirectoryOpen && (() => {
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
            const nextMap = saveEmployeeCredential({
              employeId: emp.id,
              entrepriseId: emp.entreprise_id || null,
              fullName,
              email: finalEmail,
              shortAlias: String(finalEmail).endsWith('@employe.local')
                ? String(finalEmail).replace(/@employe\.local$/i, '')
                : preview.shortAlias,
              password: newPwd,
            });
            setSavedCredsMap(nextMap);
            qc.invalidateQueries({ queryKey: ['utilisateurs'] });
            setFeedback({
              type: 'success',
              message: `Nouveau mot de passe enregistré pour ${fullName}`,
            });
          } catch (err) {
            setFeedback({
              type: 'error',
              message: err?.message || `Impossible de réinitialiser l’accès de ${fullName}`,
            });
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
          <div className="modal-backdrop" onClick={() => setCredsDirectoryOpen(false)}>
            <div className="modal-sheet" style={{ maxWidth: 640 }} onClick={(e) => e.stopPropagation()}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <KeyRound size={20} color={colors.primary} />
                  <h3 style={{ margin: 0, fontSize: 18, color: colors.text }}>
                    Identifiants de connexion employés
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setCredsDirectoryOpen(false)}
                  style={{
                    background: 'none',
                    border: 'none',
                    fontSize: 18,
                    color: colors.textMuted,
                    cursor: 'pointer',
                  }}
                >
                  ✕
                </button>
              </div>
              <p style={{ margin: '0 0 10px', fontSize: 12.5, color: colors.textMuted, lineHeight: '18px' }}>
                Liste des identifiants de connexion pour chaque employé. Par sécurité, les mots de passe générés ne sont conservés qu&apos;en mémoire pour la session en cours et ne figurent pas dans les exports groupés.
              </p>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                <input
                  className="input"
                  placeholder="Rechercher employé, téléphone, matricule..."
                  value={credsSearch}
                  onChange={(e) => setCredsSearch(e.target.value)}
                  style={{ flex: 1, minWidth: 180, marginBottom: 0 }}
                />
                {dirRows.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        exportToCSV(
                          `identifiants_employes_${new Date().toISOString().slice(0, 10)}.csv`,
                          ['Nom complet', 'Poste', 'Nom de connexion', 'Email technique'],
                          dirRows.map((r) => [
                            r.fullName,
                            r.emp?.poste || '-',
                            r.loginName,
                            r.fullEmail,
                          ])
                        )
                      }
                      style={{
                        padding: '9px 10px',
                        borderRadius: 10,
                        border: `1px solid ${colors.border}`,
                        backgroundColor: colors.card,
                        color: colors.text,
                        fontWeight: 600,
                        fontSize: 12,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <FileSpreadsheet size={13} />
                      <span>CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        exportToPDF({
                          title: 'Identifiants de connexion employés',
                          subtitle: `${dirRows.length} employé(s) • Sans mots de passe`,
                          filename: `identifiants_employes_${new Date().toISOString().slice(0, 10)}.pdf`,
                          headers: ['Nom complet', 'Poste', 'Identifiant', 'Email technique'],
                          rows: dirRows.map((r) => [
                            r.fullName,
                            r.emp?.poste || '-',
                            r.loginName,
                            r.fullEmail,
                          ]),
                        })
                      }
                      style={{
                        padding: '9px 10px',
                        borderRadius: 10,
                        border: 'none',
                        backgroundColor: colors.primary,
                        color: '#fff',
                        fontWeight: 700,
                        fontSize: 12,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <FileText size={13} />
                      <span>PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        printTableDocument({
                          title: 'Identifiants de connexion employés',
                          subtitle: `${dirRows.length} employé(s) • Sans mots de passe`,
                          headers: ['Nom complet', 'Poste', 'Identifiant', 'Email technique'],
                          rows: dirRows.map((r) => [
                            r.fullName,
                            r.emp?.poste || '-',
                            r.loginName,
                            r.fullEmail,
                          ]),
                        })
                      }
                      style={{
                        padding: '9px 10px',
                        borderRadius: 10,
                        border: `1px solid ${colors.border}`,
                        backgroundColor: colors.surfaceMuted,
                        color: colors.text,
                        fontWeight: 600,
                        fontSize: 12,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <Printer size={13} />
                      <span>Imprimer</span>
                    </button>
                  </>
                )}
              </div>

              <div style={{ maxHeight: '55vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
                {dirRows.length === 0 ? (
                  <div style={{ padding: 20, textAlign: 'center', color: colors.textMuted, fontSize: 13 }}>
                    Aucun employé correspondant dans ce périmètre.
                  </div>
                ) : (
                  dirRows.map(({ emp, fullName, loginName, fullEmail, passwordVal }) => {
                    const isBusy = resettingCredEmpId === String(emp.id);
                    const isCopied = credsDirCopiedId === String(emp.id);
                    return (
                      <div
                        key={emp.id}
                        style={{
                          borderRadius: 10,
                          border: `1px solid ${colors.border}`,
                          backgroundColor: colors.surfaceMuted,
                          padding: 10,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, flexWrap: 'wrap' }}>
                          <div style={{ flex: 1, minWidth: 180 }}>
                            <div style={{ fontWeight: 700, fontSize: 14, color: colors.text }}>
                              {fullName}
                            </div>
                            {emp.poste && (
                              <div style={{ fontSize: 11.5, color: colors.textMuted }}>
                                {emp.poste}
                              </div>
                            )}
                            <div style={{ marginTop: 6, fontSize: 12.5, display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                              <span style={{ color: colors.primary, fontWeight: 700 }}>
                                {loginName}
                              </span>
                              <span style={{ color: colors.textMuted }}>||</span>
                              {passwordVal ? (
                                <span style={{ fontFamily: 'monospace', fontWeight: 700, color: colors.text }}>
                                  {passwordVal}
                                </span>
                              ) : (
                                <span style={{ fontSize: 11.5, color: colors.textMuted, fontStyle: 'italic' }}>
                                  Mot de passe non enregistré ici
                                </span>
                              )}
                            </div>
                            {fullEmail && fullEmail !== loginName && (
                              <div style={{ fontSize: 11, color: colors.textMuted, marginTop: 2 }}>
                                Email technique : {fullEmail}
                              </div>
                            )}
                          </div>

                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {passwordVal && (
                              <button
                                type="button"
                                onClick={() => {
                                  const txt = `${fullName}\nNom de connexion : ${loginName}\nMot de passe : ${passwordVal}`;
                                  navigator.clipboard?.writeText(txt).then(() => setCredsDirCopiedId(String(emp.id))).catch(() => {});
                                }}
                                style={{
                                  padding: '6px 10px',
                                  borderRadius: 8,
                                  border: `1px solid ${colors.border}`,
                                  backgroundColor: colors.card,
                                  color: isCopied ? colors.successText : colors.text,
                                  fontSize: 12,
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                }}
                              >
                                <Copy size={13} />
                                <span>{isCopied ? 'Copié ✓' : 'Copier'}</span>
                              </button>
                            )}
                            {canCreateAccount && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleResetEmpPassword(emp)}
                                style={{
                                  padding: '6px 10px',
                                  borderRadius: 8,
                                  border: `1px solid ${colors.primary}`,
                                  backgroundColor: colors.accentSurface,
                                  color: colors.primary,
                                  fontSize: 12,
                                  fontWeight: 600,
                                  cursor: isBusy ? 'wait' : 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                }}
                              >
                                <RotateCcw size={13} />
                                <span>
                                  {isBusy
                                    ? 'En cours...'
                                    : passwordVal
                                      ? 'Réinitialiser'
                                      : 'Générer'}
                                </span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
