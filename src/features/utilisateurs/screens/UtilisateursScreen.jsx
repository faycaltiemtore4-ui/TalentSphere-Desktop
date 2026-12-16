import React, { useState, useMemo, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Shield,
  RotateCcw,
  RefreshCw,
  MapPin,
  Power,
  Search,
  Edit3,
  ChevronDown,
  ChevronRight,
  Building2,
  Users,
  KeyRound,
  FileText,
  Printer,
  Copy,
  Eye,
  EyeOff,
} from 'lucide-react';
import { utilisateursApi } from '../api';
import { employesApi } from '../../employes/api';
import {
  resolveEmployeeLoginEmail,
  getEmployeeLoginPreview,
  generateTempPassword,
  getSavedEmployeeCredentials,
  saveEmployeeCredential,
} from '../../../utils/employeeAccount';
import { exportCredentialsPdf, printCredentialsSheet } from '../utils/credentialsPdf';
import { pointeusesApi } from '../../pointeuses/api';
import { useEntreprises } from '../../entreprises/hooks';
import { useAuth } from '../../../hooks/useAuth';
import { usePermission } from '../../../hooks/usePermission';
import { ROLES, ROLE_LABELS } from '../../../config/roles';
import { ACCESS, isAllowed } from '../../../config/access';
import { PERMISSIONS, NIVEAU } from '../../../config/permissions';
import Card from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import { Loading, EmptyState, ErrorState } from '../../../components/feedback/States';
import { notify, markLocalEntityMutation } from '../../../utils/notifyBus';
import {
  PERM_LABELS,
  normalizePerms,
  extractIdsFromList,
  ROLE_ORDER,
  ROLE_SHORT_LABELS,
  ROLE_DESCRIPTIONS,
  ROLE_BADGE_STYLES,
  getUserDisplayName,
  sortUsersInGroup,
  formatRoleBreakdown,
} from '../utils/userHelpers';
import { colors } from '../../../theme/colors';

export default function UtilisateursScreen() {
  const qc = useQueryClient();
  const ctx = useAuth();
  const canCreateUser = isAllowed(ACCESS.creerUtilisateur, ctx);
  const canWriteUsers = usePermission(PERMISSIONS.GERER_UTILISATEURS, NIVEAU.ECRITURE);
  const isSuperadmin = ctx.user?.role === ROLES.SUPERADMIN;

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [entFilter, setEntFilter] = useState('');
  const [groupBy, setGroupBy] = useState(null); // null => auto ('entreprise' if multi-entreprise, else 'role')
  const [collapsedMap, setCollapsedMap] = useState({});

  const [modalCreate, setModalCreate] = useState(false);
  const [editUser, setEditUser] = useState(null);
  const [editRole, setEditRole] = useState(ROLES.ADMIN);
  const [editEntId, setEditEntId] = useState('');
  const [editPassword, setEditPassword] = useState('');

  const [permUser, setPermUser] = useState(null);
  const [permMap, setPermMap] = useState({});
  const [initialPermMap, setInitialPermMap] = useState({});
  const [permLoading, setPermLoading] = useState(false);

  const [scopeUser, setScopeUser] = useState(null);
  const [selectedScopeIds, setSelectedScopeIds] = useState([]);
  const [scopeLoading, setScopeLoading] = useState(false);
  const [scopeLoadError, setScopeLoadError] = useState(false);
  const [confirmToggleUserId, setConfirmToggleUserId] = useState(null);

  const [modalError, setModalError] = useState('');
  const [feedback, setFeedback] = useState(null);

  const [userSubTab, setUserSubTab] = useState('accounts'); // 'accounts' | 'credentials'
  const [credEntId, setCredEntId] = useState('');
  const [credSiteId, setCredSiteId] = useState('');
  const [credSearch, setCredSearch] = useState('');
  const [showCredPasswords, setShowCredPasswords] = useState(true);
  const [savedCredsMap, setSavedCredsMap] = useState(() => getSavedEmployeeCredentials());
  const [resettingEmpId, setResettingEmpId] = useState('');
  const [batchResetting, setBatchResetting] = useState(false);
  const [copiedCredKey, setCopiedCredKey] = useState('');

  const [email, setEmail] = useState('');
  const [motDePasse, setMotDePasse] = useState('');
  const [role, setRole] = useState(ROLES.ADMIN);
  const [entrepriseId, setEntrepriseId] = useState('');
  const [employeId, setEmployeId] = useState('');

  const users = useQuery({
    queryKey: ['utilisateurs'],
    queryFn: utilisateursApi.list,
  });

  const entreprises = useEntreprises();

  const entOptions = useMemo(() => entreprises.data || [], [entreprises.data]);
  useEffect(() => {
    if (credEntId && entOptions.some((e) => String(e.id) === String(credEntId))) return;
    if (entFilter && entOptions.some((e) => String(e.id) === String(entFilter))) {
      setCredEntId(String(entFilter));
    } else if (ctx.user?.entreprise_id && entOptions.some((e) => String(e.id) === String(ctx.user.entreprise_id))) {
      setCredEntId(String(ctx.user.entreprise_id));
    } else if (entOptions.length > 0) {
      setCredEntId(String(entOptions[0].id));
    }
  }, [entOptions, entFilter, credEntId, ctx.user?.entreprise_id]);

  const credSitesQuery = useQuery({
    queryKey: ['utilisateurs-cred-sites', credEntId],
    queryFn: () => pointeusesApi.sitesForEntreprise(credEntId),
    enabled: Boolean(userSubTab === 'credentials' && credEntId),
  });

  const credEmployesQuery = useQuery({
    queryKey: ['utilisateurs-cred-employes', credEntId],
    queryFn: () => employesApi.list({ entreprise_id: credEntId, statut: 'actif', limit: 500 }),
    enabled: Boolean(userSubTab === 'credentials' && credEntId),
  });

  const employeeChoices = useQuery({
    queryKey: ['utilisateurs-employes', entrepriseId],
    queryFn: () => employesApi.list({ entreprise_id: entrepriseId, statut: 'actif', limit: 500 }),
    enabled: Boolean(modalCreate && role === ROLES.EMPLOYE && entrepriseId),
    retry: false,
  });

  const scopeSitesQuery = useQuery({
    queryKey: ['user-scope-sites', scopeUser?.entreprise_id],
    queryFn: () => pointeusesApi.sitesForEntreprise(scopeUser.entreprise_id),
    enabled: Boolean(scopeUser && scopeUser.role !== ROLES.TECHNICIEN && scopeUser.entreprise_id),
  });

  const createMutation = useMutation({
    mutationFn: utilisateursApi.create,
    onSuccess: (created, vars) => {
      if (vars?.role === ROLES.EMPLOYE && vars?.password) {
        const linkedEmp = (employeeChoices.data || []).find(
          (emp) => String(emp.id) === String(vars.employe_id || created?.employe_id || '')
        );
        const nextMap = saveEmployeeCredential({
          employeId: vars.employe_id || created?.employe_id || null,
          entrepriseId: vars.entreprise_id || linkedEmp?.entreprise_id || null,
          siteId: linkedEmp?.site_id || null,
          matricule: linkedEmp?.matricule || '',
          fullName: linkedEmp
            ? [linkedEmp.prenom, linkedEmp.nom].filter(Boolean).join(' ')
            : '',
          email: created?.email || vars.email,
          shortAlias: String(vars.email || '').endsWith('@employe.local')
            ? String(vars.email).replace(/@employe\.local$/i, '')
            : null,
          password: vars.password,
        });
        setSavedCredsMap(nextMap);
      }
      qc.invalidateQueries({ queryKey: ['utilisateurs'] });
      setModalCreate(false);
      setModalError('');
      setEmail('');
      setMotDePasse('');
      setEntrepriseId('');
      setEmployeId('');
      setFeedback({ type: 'success', message: 'Utilisateur créé' });
      markLocalEntityMutation('utilisateur', created?.id);
      notify({
        nature: 'utilisateur',
        tone: 'success',
        title: 'Utilisateur créé',
        message: vars?.email || '',
      });
    },
    onError: (e) => {
      setModalError(e.message);
      notify({
        nature: 'utilisateur',
        tone: 'error',
        title: 'Échec création utilisateur',
        message: e.message,
      });
    },
  });

  const editUserMutation = useMutation({
    mutationFn: ({ id, payload }) => utilisateursApi.update(id, payload),
    onSuccess: (res, vars) => {
      if ((vars?.payload?.role === ROLES.EMPLOYE || editUser?.role === ROLES.EMPLOYE) && vars?.payload?.password) {
        const targetEmail = res?.email || editUser?.email || '';
        const nextMap = saveEmployeeCredential({
          employeId: res?.employe_id || editUser?.employe_id || null,
          entrepriseId: vars.payload.entreprise_id || res?.entreprise_id || editUser?.entreprise_id || null,
          matricule: editUser?.employe_matricule || '',
          fullName: [editUser?.employe_prenom, editUser?.employe_nom].filter(Boolean).join(' '),
          email: targetEmail,
          shortAlias: String(targetEmail).endsWith('@employe.local')
            ? String(targetEmail).replace(/@employe\.local$/i, '')
            : null,
          password: vars.payload.password,
        });
        setSavedCredsMap(nextMap);
      }
      qc.invalidateQueries({ queryKey: ['utilisateurs'] });
      setEditUser(null);
      setEditPassword('');
      setModalError('');
      setFeedback({ type: 'success', message: `Compte mis à jour (${res?.email || ''})` });
      notify({
        nature: 'utilisateur',
        tone: 'success',
        title: 'Compte mis à jour',
        message: res?.email || '',
      });
    },
    onError: (e) => {
      setModalError(e.message);
      notify({
        nature: 'utilisateur',
        tone: 'error',
        title: 'Échec modification compte',
        message: e.message,
      });
    },
  });

  const savePermsMutation = useMutation({
    mutationFn: async ({ id, currentMap, originalMap }) => {
      const updates = Object.entries(currentMap).filter(([code, entry]) => {
        const prev = originalMap[code];
        return !prev || Number(prev.niveau) !== Number(entry.niveau);
      });
      if (updates.length === 0) return 0;
      const batch = updates.map(([permission, entry]) => ({
        permission,
        actif: Number(entry.niveau),
      }));
      await utilisateursApi.setPermissionsBatch(id, batch);
      return updates.length;
    },
    onSuccess: (count) => {
      setPermUser(null);
      setModalError('');
      const msg = count > 0 ? `${count} permission(s) mise(s) à jour` : 'Aucune modification';
      setFeedback({ type: 'success', message: msg });
      notify({
        nature: 'utilisateur',
        tone: 'success',
        title: 'Permissions enregistrées',
        message: msg,
      });
    },
    onError: (e) => {
      setModalError(e.message);
      notify({
        nature: 'utilisateur',
        tone: 'error',
        title: 'Échec mise à jour des permissions',
        message: e.message,
      });
    },
  });

  const resetPermMutation = useMutation({
    mutationFn: ({ id, permission }) => utilisateursApi.resetPermission(id, permission),
    onSuccess: async (_, vars) => {
      const data = await utilisateursApi.getPermissions(vars.id);
      const normalized = normalizePerms(data?.permissions);
      setPermMap(normalized);
      setInitialPermMap(normalized);
      setModalError('');
      setFeedback({ type: 'success', message: 'Surcharge réinitialisée au niveau du rôle' });
      notify({
        nature: 'utilisateur',
        tone: 'info',
        title: 'Permission réinitialisée',
        message: 'Alignée sur le niveau du rôle',
      });
    },
    onError: (e) => {
      setModalError(e.message);
      notify({
        nature: 'utilisateur',
        tone: 'error',
        title: 'Échec réinitialisation permission',
        message: e.message,
      });
    },
  });

  const resetAllPermsMutation = useMutation({
    mutationFn: async ({ id, map }) => {
      const overrides = Object.entries(map).filter(([, entry]) => entry?.source === 'override');
      for (const [code] of overrides) {
        await utilisateursApi.resetPermission(id, code);
      }
      return overrides.length;
    },
    onSuccess: async (count, vars) => {
      const data = await utilisateursApi.getPermissions(vars.id);
      const normalized = normalizePerms(data?.permissions || {});
      setPermMap(normalized);
      setInitialPermMap(normalized);
      setModalError('');
      const msg = `${count} surcharge(s) réinitialisée(s) sur le rôle`;
      setFeedback({ type: 'success', message: msg });
      notify({
        nature: 'utilisateur',
        tone: 'info',
        title: 'Droits réinitialisés',
        message: msg,
      });
    },
    onError: (e) => setModalError(e.message),
  });

  const toggleStatutMutation = useMutation({
    mutationFn: ({ id, statut }) => utilisateursApi.update(id, { statut }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['utilisateurs'] });
      const msg = res?.statut === 'desactive' ? 'Compte désactivé' : 'Compte réactivé';
      setFeedback({ type: 'success', message: msg });
      notify({
        nature: 'utilisateur',
        tone: res?.statut === 'desactive' ? 'warning' : 'success',
        title: msg,
        message: res?.email || '',
      });
    },
    onError: (e) => {
      setFeedback({ type: 'error', message: e.message });
      notify({
        nature: 'utilisateur',
        tone: 'error',
        title: 'Échec changement de statut',
        message: e.message,
      });
    },
  });

  const saveScopeMutation = useMutation({
    mutationFn: async ({ userObj, ids }) => {
      if (userObj.role === ROLES.TECHNICIEN) {
        return utilisateursApi.setEntreprises(userObj.id, ids);
      }
      return utilisateursApi.setSites(userObj.id, ids);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['utilisateurs'] });
      setScopeUser(null);
      setModalError('');
      setFeedback({ type: 'success', message: 'Périmètre mis à jour' });
      notify({
        nature: 'utilisateur',
        tone: 'success',
        title: 'Périmètre mis à jour',
        message: 'Affectation enregistrée',
      });
    },
    onError: (e) => {
      setModalError(e.message);
      notify({
        nature: 'utilisateur',
        tone: 'error',
        title: 'Échec mise à jour périmètre',
        message: e.message,
      });
    },
  });

  const openScope = async (u) => {
    setScopeUser(u);
    setModalError('');
    setScopeLoadError(false);
    const inlineIds =
      u.role === ROLES.TECHNICIEN
        ? extractIdsFromList(u.entreprise_ids || u.entreprises)
        : extractIdsFromList(u.site_ids || u.sites);
    setSelectedScopeIds(inlineIds);
    setScopeLoading(true);
    try {
      const fetched =
        u.role === ROLES.TECHNICIEN
          ? await utilisateursApi.getEntreprises(u.id)
          : await utilisateursApi.getSites(u.id);
      const fetchedIds = extractIdsFromList(fetched);
      if (fetchedIds.length > 0 || inlineIds.length === 0) {
        setSelectedScopeIds(fetchedIds);
      }
    } catch {
      if (inlineIds.length === 0) {
        setScopeLoadError(true);
        setModalError("Impossible de charger la portée actuelle de cet utilisateur.");
      }
    } finally {
      setScopeLoading(false);
    }
  };

  const openEditUser = (u) => {
    setEditUser(u);
    setEditRole(u.role || ROLES.ADMIN);
    setEditEntId(u.entreprise_id ? String(u.entreprise_id) : '');
    setEditPassword('');
    setModalError('');
  };

  const toggleScopeId = (id) => {
    const strId = String(id);
    setSelectedScopeIds((prev) =>
      prev.includes(strId) ? prev.filter((item) => item !== strId) : [...prev, strId]
    );
  };

  const openPermissions = async (u) => {
    setPermUser(u);
    setModalError('');
    setPermLoading(true);
    try {
      const data = await utilisateursApi.getPermissions(u.id);
      const normalized = normalizePerms(data?.permissions || {});
      setPermMap(normalized);
      setInitialPermMap(normalized);
    } catch (e) {
      setModalError(e.message || 'Impossible de charger les permissions');
      const empty = normalizePerms({});
      setPermMap(empty);
      setInitialPermMap(empty);
    } finally {
      setPermLoading(false);
    }
  };

  const list = useMemo(() => users.data || [], [users.data]);

  const usersBeforeRoleFilter = useMemo(() => {
    const q = search.trim().toLowerCase();
    return list.filter((u) => {
      if (q) {
        const haystack = [
          u.email,
          u.employe_prenom,
          u.employe_nom,
          u.employe_matricule,
          u.entreprise_nom,
          ROLE_LABELS[u.role],
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      const isDesactive = u.statut === 'desactive';
      if (statusFilter === 'actif' && isDesactive) return false;
      if (statusFilter === 'desactive' && !isDesactive) return false;
      if (entFilter && String(u.entreprise_id || '') !== String(entFilter)) return false;
      return true;
    });
  }, [list, search, statusFilter, entFilter]);

  const roleCounts = useMemo(() => {
    const counts = { all: usersBeforeRoleFilter.length };
    for (const r of Object.keys(ROLE_LABELS)) counts[r] = 0;
    for (const u of usersBeforeRoleFilter) {
      counts[u.role] = (counts[u.role] || 0) + 1;
    }
    return counts;
  }, [usersBeforeRoleFilter]);

  const filteredUsers = useMemo(() => {
    if (roleFilter === 'all') return usersBeforeRoleFilter;
    return usersBeforeRoleFilter.filter((u) => u.role === roleFilter);
  }, [usersBeforeRoleFilter, roleFilter]);

  const distinctEntreprisesCount = useMemo(() => {
    const keys = new Set();
    for (const u of list) {
      if (u.entreprise_id) keys.add(`id:${u.entreprise_id}`);
      else if (u.entreprise_nom) keys.add(`nom:${u.entreprise_nom}`);
    }
    return keys.size;
  }, [list]);

  const effectiveGroupBy = groupBy ?? (distinctEntreprisesCount > 1 && !entFilter ? 'entreprise' : 'role');
  const hasActiveSearch = Boolean(search.trim());

  const sections = useMemo(() => {
    if (filteredUsers.length === 0) return [];

    if (effectiveGroupBy === 'role') {
      const buckets = new Map();
      for (const u of filteredUsers) {
        const r = u.role || 'autre';
        if (!buckets.has(r)) buckets.set(r, []);
        buckets.get(r).push(u);
      }
      const orderedRoles = [
        ...ROLE_ORDER.filter((r) => buckets.has(r)),
        ...[...buckets.keys()].filter((r) => !ROLE_ORDER.includes(r)),
      ];
      return orderedRoles.map((r) => {
        const items = sortUsersInGroup(buckets.get(r));
        const activeCount = items.filter((u) => u.statut !== 'desactive').length;
        const disabledCount = items.length - activeCount;
        const style = ROLE_BADGE_STYLES[r] || ROLE_BADGE_STYLES[ROLES.EMPLOYE];
        return {
          key: `role:${r}`,
          kind: 'role',
          roleKey: r,
          accentColor: style.accent,
          title: ROLE_LABELS[r] || r,
          subtitle: `${ROLE_DESCRIPTIONS[r] || 'Comptes utilisateurs'}${disabledCount > 0 ? ` • ${activeCount} actif(s), ${disabledCount} désactivé(s)` : ''}`,
          items,
          defaultCollapsed:
            r === ROLES.EMPLOYE &&
            filteredUsers.length > 15 &&
            roleFilter === 'all' &&
            !hasActiveSearch,
        };
      });
    }

    const globalUsers = [];
    const entMap = new Map();
    for (const u of filteredUsers) {
      const isGlobal = u.role === ROLES.SUPERADMIN || (u.role === ROLES.TECHNICIEN && !u.entreprise_id);
      if (isGlobal) {
        globalUsers.push(u);
        continue;
      }
      const entKey = u.entreprise_id
        ? `id:${u.entreprise_id}`
        : u.entreprise_nom
        ? `nom:${u.entreprise_nom}`
        : '__none__';
      if (!entMap.has(entKey)) {
        entMap.set(entKey, {
          entKey,
          name: u.entreprise_nom || 'Sans entreprise rattachée',
          isNone: entKey === '__none__',
          items: [],
        });
      }
      entMap.get(entKey).items.push(u);
    }

    const out = [];
    if (globalUsers.length > 0) {
      const sortedGlobal = sortUsersInGroup(globalUsers);
      out.push({
        key: 'ent:__global__',
        kind: 'global',
        accentColor: colors.violet,
        title: 'Direction & Support global',
        subtitle: formatRoleBreakdown(sortedGlobal),
        items: sortedGlobal,
        defaultCollapsed: false,
      });
    }

    const sortedEnterprises = [...entMap.values()].sort((a, b) => {
      if (a.isNone !== b.isNone) return a.isNone ? 1 : -1;
      return String(a.name).localeCompare(String(b.name), 'fr');
    });

    for (const ent of sortedEnterprises) {
      const sortedItems = sortUsersInGroup(ent.items);
      const managementItems = sortedItems.filter((u) => u.role !== ROLES.EMPLOYE);
      const employeeItems = sortedItems.filter((u) => u.role === ROLES.EMPLOYE);
      const hasSplitEmployees = managementItems.length > 0 && employeeItems.length > 0;
      const empSubKey = `emp-sub:ent:${ent.entKey}`;
      const empDefaultCollapsed =
        employeeItems.length > 4 && roleFilter === 'all' && !hasActiveSearch;

      out.push({
        key: `ent:${ent.entKey}`,
        kind: 'entreprise',
        accentColor: ent.isNone ? colors.secondary : colors.primary,
        title: ent.name,
        subtitle: formatRoleBreakdown(sortedItems),
        items: sortedItems,
        managementItems,
        employeeItems,
        hasSplitEmployees,
        empSubKey,
        empDefaultCollapsed,
        defaultCollapsed: false,
      });
    }
    return out;
  }, [filteredUsers, effectiveGroupBy, roleFilter, hasActiveSearch]);

  const isCollapsed = (key, defaultCollapsed = false) =>
    collapsedMap[key] !== undefined ? collapsedMap[key] : defaultCollapsed;

  const toggleSection = (key, defaultCollapsed = false) => {
    setCollapsedMap((prev) => ({
      ...prev,
      [key]: !(prev[key] !== undefined ? prev[key] : defaultCollapsed),
    }));
  };

  const collapsibleKeys = useMemo(() => {
    const keys = [];
    for (const sec of sections) {
      keys.push({ key: sec.key, defaultCollapsed: sec.defaultCollapsed });
      if (sec.hasSplitEmployees) {
        keys.push({ key: sec.empSubKey, defaultCollapsed: sec.empDefaultCollapsed });
      }
    }
    return keys;
  }, [sections]);

  const areAllExpanded =
    collapsibleKeys.length > 0 &&
    collapsibleKeys.every(({ key, defaultCollapsed }) => !isCollapsed(key, defaultCollapsed));

  const toggleAllSections = () => {
    const nextValue = areAllExpanded;
    const nextMap = {};
    for (const { key } of collapsibleKeys) {
      nextMap[key] = nextValue;
    }
    setCollapsedMap(nextMap);
  };

  const credSitesList = useMemo(() => credSitesQuery.data || [], [credSitesQuery.data]);
  const credSiteNameMap = useMemo(
    () => Object.fromEntries(credSitesList.map((s) => [String(s.id), s.nom])),
    [credSitesList]
  );
  const selectedCredEntObj = entOptions.find((e) => String(e.id) === String(credEntId)) || null;
  const selectedCredSiteObj = credSitesList.find((s) => String(s.id) === String(credSiteId)) || null;

  const userByEmpIdMap = useMemo(() => {
    const map = {};
    for (const u of list) {
      if (u.employe_id != null) map[String(u.employe_id)] = u;
    }
    return map;
  }, [list]);

  const credRows = useMemo(() => {
    const rawEmps = credEmployesQuery.data || [];
    const q = credSearch.trim().toLowerCase();
    return rawEmps
      .filter((emp) => {
        if (credSiteId && String(emp.site_id || '') !== String(credSiteId)) return false;
        return true;
      })
      .map((emp) => {
        const linkedUser = userByEmpIdMap[String(emp.id)] || null;
        const saved = savedCredsMap[String(emp.id)] || null;
        const preview = getEmployeeLoginPreview(emp);
        const fullName =
          [emp.prenom, emp.nom].filter(Boolean).join(' ') || `Employé #${emp.id}`;
        const fullEmail = linkedUser?.email || saved?.email || preview.loginEmail;
        const shortAlias =
          saved?.shortAlias ||
          (String(fullEmail).endsWith('@employe.local')
            ? String(fullEmail).replace(/@employe\.local$/i, '')
            : preview.shortAlias);
        const loginDisplay = shortAlias || fullEmail;
        const siteNom =
          emp.site_nom || credSiteNameMap[String(emp.site_id || '')] || 'Sans site';
        return {
          emp,
          linkedUser,
          fullName,
          matricule: emp.matricule || '',
          poste: emp.poste || '',
          siteNom,
          fullEmail,
          shortAlias,
          loginDisplay,
          password: saved?.password || '',
          hasAccount: Boolean(linkedUser?.id),
        };
      })
      .filter((row) => {
        if (!q) return true;
        return [row.fullName, row.matricule, row.poste, row.siteNom, row.loginDisplay, row.fullEmail]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName, 'fr'));
  }, [credEmployesQuery.data, credSiteId, credSearch, userByEmpIdMap, savedCredsMap, credSiteNameMap]);

  if (users.isLoading) return <Loading />;
  if (users.error) return <ErrorState message={users.error.message} onRetry={users.refetch} />;

  const needsEntreprise = ['admin', 'rh', 'employe'].includes(role);
  const isSuperadminTarget = role === ROLES.SUPERADMIN;
  const overrideCount = Object.values(permMap).filter((entry) => entry?.source === 'override').length;

  const renderUserCard = (u) => {
    const isDesactive = u.statut === 'desactive';
    const isSelf = String(u.id) === String(ctx.user?.id);
    const canManageScope =
      canWriteUsers &&
      ((u.role === ROLES.TECHNICIEN && isSuperadmin) ||
        (['admin', 'rh', 'employe'].includes(u.role) && Boolean(u.entreprise_id)));
    const displayName = getUserDisplayName(u);
    const roleStyle = ROLE_BADGE_STYLES[u.role] || ROLE_BADGE_STYLES[ROLES.EMPLOYE];

    return (
      <Card key={u.id} style={{ marginBottom: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontWeight: 700, fontSize: 15, color: colors.text, wordBreak: 'break-word' }}>
              {displayName || u.email}
            </div>
            {displayName && (
              <div style={{ fontSize: 12.5, color: colors.textMuted, marginTop: 2, wordBreak: 'break-word' }}>
                {u.email}
              </div>
            )}
            <div style={{ fontSize: 12.5, color: colors.textMuted, marginTop: 3 }}>
              {u.entreprise_nom || (u.role === ROLES.SUPERADMIN ? 'Plateforme globale' : 'Multi-entreprises')}
              {['admin', 'rh', 'employe'].includes(u.role)
                ? ` • ${u.portee === 'sites' ? 'Portée : sites' : 'Portée : entreprise'}`
                : ''}
            </div>
            {u.cree_le && (
              <div style={{ fontSize: 11, color: colors.textMuted, marginTop: 2 }}>
                Créé le {new Date(u.cree_le).toLocaleDateString('fr-FR')}
              </div>
            )}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4, flexShrink: 0 }}>
            <span
              style={{
                display: 'inline-block',
                padding: '3px 9px',
                borderRadius: 999,
                fontSize: 11,
                fontWeight: 700,
                backgroundColor: roleStyle.bg,
                border: `1px solid ${roleStyle.border}`,
                color: roleStyle.text,
                whiteSpace: 'nowrap',
              }}
            >
              {ROLE_LABELS[u.role] || u.role}
            </span>
            <Badge
              label={isDesactive ? 'Désactivé' : 'Actif'}
              tone={isDesactive ? 'danger' : 'success'}
            />
          </div>
        </div>

        {u.role !== ROLES.SUPERADMIN && canWriteUsers && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
            <button
              type="button"
              onClick={() => openEditUser(u)}
              style={{
                padding: '8px 10px',
                borderRadius: 8,
                border: `1px solid ${colors.border}`,
                backgroundColor: colors.surfaceMuted,
                color: colors.text,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 5,
              }}
            >
              <Edit3 size={14} color={colors.primary} />
              <span>Modifier</span>
            </button>
            <button
              type="button"
              onClick={() => openPermissions(u)}
              style={{
                flex: 1,
                minWidth: 120,
                padding: '8px 10px',
                borderRadius: 8,
                border: `1px solid ${colors.border}`,
                backgroundColor: colors.surfaceMuted,
                color: colors.text,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 5,
              }}
            >
              <Shield size={14} color={colors.primary} />
              <span>Droits (0/1/2)</span>
            </button>
            {canManageScope && (
              <button
                type="button"
                onClick={() => openScope(u)}
                style={{
                  padding: '8px 10px',
                  borderRadius: 8,
                  border: `1px solid ${colors.border}`,
                  backgroundColor: colors.surfaceMuted,
                  color: colors.text,
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 5,
                }}
              >
                <MapPin size={14} color={colors.primary} />
                <span>Portée</span>
              </button>
            )}
            {!isSelf && (
              confirmToggleUserId === u.id ? (
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <button
                    type="button"
                    disabled={toggleStatutMutation.isPending}
                    onClick={() => {
                      setConfirmToggleUserId(null);
                      toggleStatutMutation.mutate({
                        id: u.id,
                        statut: isDesactive ? 'actif' : 'desactive',
                      });
                    }}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 8,
                      border: 'none',
                      backgroundColor: isDesactive ? colors.success : colors.danger,
                      color: '#fff',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Confirmer
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmToggleUserId(null)}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 8,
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
                <button
                  type="button"
                  disabled={toggleStatutMutation.isPending}
                  onClick={() => setConfirmToggleUserId(u.id)}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 8,
                    border: `1px solid ${isDesactive ? colors.successBorder : colors.dangerBorder}`,
                    backgroundColor: isDesactive ? colors.successSoft : colors.dangerSoft,
                    color: isDesactive ? colors.successText : colors.dangerText,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                  }}
                >
                  <Power size={13} />
                  <span>{isDesactive ? 'Activer' : 'Désactiver'}</span>
                </button>
              )
            )}
          </div>
        )}
      </Card>
    );
  };

  const handleGenerateEmployeePassword = async (row, { silent = false } = {}) => {
    const emp = row.emp;
    const newPwd = generateTempPassword();
    if (!silent) setResettingEmpId(String(emp.id));
    try {
      let finalEmail = row.fullEmail;
      if (row.linkedUser?.id) {
        const updated = await utilisateursApi.update(row.linkedUser.id, { password: newPwd });
        if (updated?.email) finalEmail = updated.email;
      } else {
        const resolved = resolveEmployeeLoginEmail(emp);
        const created = await utilisateursApi.create({
          email: resolved.loginEmail,
          password: newPwd,
          role: ROLES.EMPLOYE,
          entreprise_id: emp.entreprise_id || credEntId || undefined,
          employe_id: emp.id,
        });
        finalEmail = created?.email || resolved.loginEmail;
      }
      const nextMap = saveEmployeeCredential({
        employeId: emp.id,
        entrepriseId: emp.entreprise_id || credEntId || null,
        siteId: emp.site_id || null,
        siteNom: row.siteNom,
        matricule: emp.matricule || '',
        fullName: row.fullName,
        email: finalEmail,
        shortAlias: String(finalEmail).endsWith('@employe.local')
          ? String(finalEmail).replace(/@employe\.local$/i, '')
          : row.shortAlias,
        password: newPwd,
      });
      setSavedCredsMap(nextMap);
      qc.invalidateQueries({ queryKey: ['utilisateurs'] });
      if (!silent) {
        setFeedback({ type: 'success', message: `Mot de passe généré pour ${row.fullName}` });
      }
      return true;
    } catch (err) {
      if (!silent) {
        setFeedback({
          type: 'error',
          message: err?.message || `Impossible de générer le mot de passe pour ${row.fullName}`,
        });
      }
      return false;
    } finally {
      if (!silent) setResettingEmpId('');
    }
  };

  const handleBatchGenerateMissingPasswords = async () => {
    const missing = credRows.filter((r) => !r.password);
    if (missing.length === 0) return;
    setBatchResetting(true);
    let okCount = 0;
    try {
      for (const row of missing) {
        const ok = await handleGenerateEmployeePassword(row, { silent: true });
        if (ok) okCount += 1;
      }
      setFeedback({
        type: okCount > 0 ? 'success' : 'error',
        message:
          okCount > 0
            ? `${okCount} mot(s) de passe temporaire(s) généré(s) et prêt(s) pour export PDF.`
            : 'Aucun mot de passe n’a pu être généré.',
      });
    } finally {
      setBatchResetting(false);
    }
  };

  const copyCredentialText = async (key, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCredKey(key);
      setTimeout(() => setCopiedCredKey(''), 1800);
    } catch {
      setFeedback({ type: 'error', message: 'Copie impossible dans ce navigateur' });
    }
  };

  return (
    <div>
      <div
        style={{
          display: 'flex',
          gap: 8,
          marginBottom: 14,
          padding: 4,
          borderRadius: 10,
          backgroundColor: colors.surfaceMuted,
          border: `1px solid ${colors.border}`,
        }}
      >
        {[
          ['accounts', 'Comptes utilisateurs'],
          ['credentials', 'Identifiants employés par site'],
        ].map(([tabKey, label]) => {
          const active = userSubTab === tabKey;
          return (
            <button
              key={tabKey}
              type="button"
              onClick={() => {
                setUserSubTab(tabKey);
                if (tabKey === 'credentials') {
                  setSavedCredsMap(getSavedEmployeeCredentials());
                }
              }}
              style={{
                flex: 1,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                padding: '9px 12px',
                borderRadius: 8,
                border: 'none',
                backgroundColor: active ? colors.primary : 'transparent',
                color: active ? '#fff' : colors.text,
                fontSize: 13,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {tabKey === 'accounts' ? <Users size={15} /> : <KeyRound size={15} />}
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {userSubTab === 'credentials' ? (
        <div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
            {entOptions.length > 0 && (
              <select
                className="input"
                value={credEntId}
                onChange={(e) => {
                  setCredEntId(e.target.value);
                  setCredSiteId('');
                }}
                style={{ marginBottom: 0, flex: 1, minWidth: 190 }}
              >
                {entOptions.map((ent) => (
                  <option key={ent.id} value={ent.id}>
                    {ent.nom}
                  </option>
                ))}
              </select>
            )}
            <select
              className="input"
              value={credSiteId}
              onChange={(e) => setCredSiteId(e.target.value)}
              style={{ marginBottom: 0, flex: 1, minWidth: 190 }}
            >
              <option value="">Tous les sites de l&apos;entreprise</option>
              {credSitesList.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.nom}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
            <div style={{ position: 'relative', flex: 1, minWidth: 200 }}>
              <Search
                size={14}
                color={colors.textMuted}
                style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }}
              />
              <input
                className="input"
                placeholder="Rechercher employé, matricule, identifiant..."
                value={credSearch}
                onChange={(e) => setCredSearch(e.target.value)}
                style={{ marginBottom: 0, paddingLeft: 30 }}
              />
            </div>
            <button
              type="button"
              onClick={() => setShowCredPasswords((v) => !v)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '9px 11px',
                borderRadius: 8,
                border: `1px solid ${colors.border}`,
                backgroundColor: colors.card,
                color: colors.text,
                fontSize: 12.5,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {showCredPasswords ? <EyeOff size={14} /> : <Eye size={14} />}
              <span>{showCredPasswords ? 'Masquer MdP' : 'Afficher MdP'}</span>
            </button>
            <button
              type="button"
              disabled={credRows.length === 0}
              onClick={() =>
                exportCredentialsPdf({
                  entrepriseNom: selectedCredEntObj?.nom || '',
                  siteNom: selectedCredSiteObj?.nom || 'Tous les sites',
                  rows: credRows,
                })
              }
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '9px 12px',
                borderRadius: 8,
                border: `1px solid ${colors.dangerBorder}`,
                backgroundColor: colors.dangerSoft,
                color: colors.dangerText,
                fontSize: 12.5,
                fontWeight: 700,
                cursor: credRows.length === 0 ? 'not-allowed' : 'pointer',
                opacity: credRows.length === 0 ? 0.5 : 1,
              }}
            >
              <FileText size={14} />
              <span>Exporter PDF</span>
            </button>
            <button
              type="button"
              disabled={credRows.length === 0}
              onClick={() =>
                printCredentialsSheet({
                  entrepriseNom: selectedCredEntObj?.nom || '',
                  siteNom: selectedCredSiteObj?.nom || 'Tous les sites',
                  rows: credRows,
                })
              }
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '9px 12px',
                borderRadius: 8,
                border: `1px solid ${colors.primary}`,
                backgroundColor: colors.accentSurface,
                color: colors.primary,
                fontSize: 12.5,
                fontWeight: 700,
                cursor: credRows.length === 0 ? 'not-allowed' : 'pointer',
                opacity: credRows.length === 0 ? 0.5 : 1,
              }}
            >
              <Printer size={14} />
              <span>Imprimer</span>
            </button>
          </div>

          <div
            style={{
              padding: '9px 12px',
              borderRadius: 10,
              backgroundColor: colors.infoSoft,
              border: `1px solid ${colors.infoBorder}`,
              color: colors.infoText,
              fontSize: 12,
              lineHeight: '17px',
              marginBottom: 12,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <span>
              Les identifiants et mots de passe créés ou réinitialisés durant votre session apparaissent directement devant chaque employé du site. Pour les comptes anciens (mot de passe chiffré sur le serveur), cliquez sur <strong>Nouveau MdP</strong>.
            </span>
            {canWriteUsers && credRows.some((r) => !r.password) && (
              <button
                type="button"
                disabled={batchResetting}
                onClick={handleBatchGenerateMissingPasswords}
                style={{
                  padding: '6px 10px',
                  borderRadius: 7,
                  border: 'none',
                  backgroundColor: colors.primary,
                  color: '#fff',
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: batchResetting ? 'wait' : 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {batchResetting
                  ? 'Génération...'
                  : `Générer MdP manquants (${credRows.filter((r) => !r.password).length})`}
              </button>
            )}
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

          {credEmployesQuery.isLoading ? (
            <Loading />
          ) : credRows.length === 0 ? (
            <EmptyState message="Aucun employé trouvé pour ce site." />
          ) : (
            <Card style={{ padding: 0, overflow: 'hidden' }}>
              <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
                <table
                  style={{
                    width: '100%',
                    borderCollapse: 'collapse',
                    minWidth: 660,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  <thead>
                    <tr
                      style={{
                        borderBottom: `1px solid ${colors.border}`,
                        backgroundColor: colors.surfaceMuted,
                        textAlign: 'left',
                        fontSize: 12,
                        fontWeight: 700,
                        color: colors.textMuted,
                      }}
                    >
                      <th style={{ padding: '10px 12px' }}>Employé</th>
                      <th style={{ padding: '10px 10px' }}>Site</th>
                      <th style={{ padding: '10px 10px' }}>Identifiant</th>
                      <th style={{ padding: '10px 10px' }}>Mot de passe</th>
                      <th style={{ padding: '10px 12px', textAlign: 'right' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {credRows.map((row) => {
                      const empKey = String(row.emp.id);
                      const isBusy = resettingEmpId === empKey;
                      return (
                        <tr
                          key={empKey}
                          style={{
                            borderBottom: `1px solid ${colors.border}`,
                            fontSize: 13,
                            color: colors.text,
                          }}
                        >
                          <td style={{ padding: '10px 12px' }}>
                            <div style={{ fontWeight: 700 }}>{row.fullName}</div>
                            <div style={{ fontSize: 11.5, color: colors.textMuted }}>
                              {[row.matricule || null, row.poste || null].filter(Boolean).join(' • ') || 'Employé'}
                            </div>
                          </td>
                          <td style={{ padding: '10px 10px', color: colors.textMuted, fontSize: 12.5 }}>
                            {row.siteNom}
                          </td>
                          <td style={{ padding: '10px 10px' }}>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                              <code
                                style={{
                                  fontSize: 12.5,
                                  fontWeight: 700,
                                  padding: '2px 6px',
                                  borderRadius: 5,
                                  backgroundColor: colors.surfaceMuted,
                                }}
                              >
                                {row.loginDisplay}
                              </code>
                              <button
                                type="button"
                                title="Copier l'identifiant"
                                onClick={() => copyCredentialText(`id-${empKey}`, row.loginDisplay)}
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  padding: 3,
                                  cursor: 'pointer',
                                  color: copiedCredKey === `id-${empKey}` ? colors.success : colors.textMuted,
                                }}
                              >
                                <Copy size={13} />
                              </button>
                            </div>
                            {row.shortAlias && row.fullEmail && row.shortAlias !== row.fullEmail && (
                              <div style={{ fontSize: 11, color: colors.textMuted, marginTop: 2 }}>
                                {row.fullEmail}
                              </div>
                            )}
                          </td>
                          <td style={{ padding: '10px 10px' }}>
                            {row.password ? (
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                <code
                                  style={{
                                    fontSize: 12.5,
                                    fontWeight: 700,
                                    padding: '2px 6px',
                                    borderRadius: 5,
                                    backgroundColor: colors.successSoft,
                                    color: colors.successText,
                                  }}
                                >
                                  {showCredPasswords ? row.password : '••••••••••'}
                                </code>
                                <button
                                  type="button"
                                  title="Copier le mot de passe"
                                  onClick={() => copyCredentialText(`pwd-${empKey}`, row.password)}
                                  style={{
                                    background: 'none',
                                    border: 'none',
                                    padding: 3,
                                    cursor: 'pointer',
                                    color: copiedCredKey === `pwd-${empKey}` ? colors.success : colors.textMuted,
                                  }}
                                >
                                  <Copy size={13} />
                                </button>
                              </div>
                            ) : (
                              <span style={{ fontSize: 12, color: colors.textMuted }}>
                                {row.hasAccount ? 'Chiffré (session antérieure)' : 'Compte non créé'}
                              </span>
                            )}
                          </td>
                          <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                            {canWriteUsers && (
                              <button
                                type="button"
                                disabled={isBusy || batchResetting}
                                onClick={() => handleGenerateEmployeePassword(row)}
                                style={{
                                  padding: '5px 9px',
                                  borderRadius: 6,
                                  border: `1px solid ${colors.border}`,
                                  backgroundColor: colors.surfaceMuted,
                                  color: colors.text,
                                  fontSize: 11.5,
                                  fontWeight: 700,
                                  cursor: isBusy ? 'wait' : 'pointer',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {isBusy
                                  ? '...'
                                  : row.hasAccount
                                    ? 'Nouveau MdP'
                                    : 'Créer accès'}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 14, color: colors.textMuted, fontVariantNumeric: 'tabular-nums' }}>
              {filteredUsers.length} / {list.length} utilisateur(s)
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="icon-btn"
                onClick={() => users.refetch()}
                title="Actualiser"
                disabled={users.isRefetching}
              >
                <RefreshCw
                  size={16}
                  style={users.isRefetching ? { animation: 'spin 0.8s linear infinite' } : undefined}
                />
              </button>
              {canCreateUser && (
                <button
                  type="button"
                  onClick={() => {
                    setModalError('');
                    setModalCreate(true);
                  }}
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
                  <span>Nouvel utilisateur</span>
                </button>
              )}
            </div>
          </div>

      {/* Barre Recherche & Filtres */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
        <div style={{ position: 'relative', flex: 1, minWidth: 200 }}>
          <Search
            size={14}
            color={colors.textMuted}
            style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }}
          />
          <input
            className="input"
            placeholder="Rechercher (nom, e-mail, entreprise, rôle)..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ marginBottom: 0, paddingLeft: 30 }}
          />
        </div>
        {(entreprises.data || []).length > 1 && (
          <select
            className="input"
            value={entFilter}
            onChange={(e) => setEntFilter(e.target.value)}
            style={{ marginBottom: 0, width: 'auto', minWidth: 165 }}
          >
            <option value="">Toutes les entreprises</option>
            {(entreprises.data || []).map((ent) => (
              <option key={ent.id} value={ent.id}>
                {ent.nom}
              </option>
            ))}
          </select>
        )}
        <select
          className="input"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          style={{ marginBottom: 0, width: 'auto', minWidth: 130 }}
        >
          <option value="all">Tous statuts</option>
          <option value="actif">Actifs</option>
          <option value="desactive">Désactivés</option>
        </select>
      </div>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
        {[['all', 'Tous rôles'], ...Object.entries(ROLE_LABELS)].map(([k, lbl]) => {
          const active = roleFilter === k;
          const count = roleCounts[k] ?? 0;
          return (
            <button
              key={k}
              type="button"
              onClick={() => setRoleFilter(k)}
              style={{
                padding: '5px 10px',
                borderRadius: 8,
                border: `1px solid ${active ? colors.primary : colors.border}`,
                backgroundColor: active ? colors.primary : colors.card,
                color: active ? '#fff' : colors.text,
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                opacity: !active && count === 0 && k !== 'all' ? 0.55 : 1,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {lbl} ({count})
            </button>
          );
        })}
      </div>

      {/* Barre de subdivision */}
      {filteredUsers.length > 0 && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
            padding: '8px 10px',
            marginBottom: 12,
            borderRadius: 10,
            backgroundColor: colors.card,
            border: `1px solid ${colors.border}`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: colors.textMuted }}>Subdiviser :</span>
            <button
              type="button"
              onClick={() => setGroupBy('entreprise')}
              style={{
                padding: '5px 9px',
                borderRadius: 7,
                border: `1px solid ${effectiveGroupBy === 'entreprise' ? colors.primary : colors.border}`,
                backgroundColor: effectiveGroupBy === 'entreprise' ? colors.accentSurface : colors.surfaceMuted,
                color: effectiveGroupBy === 'entreprise' ? colors.primary : colors.text,
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <Building2 size={13} />
              <span>Par entreprise</span>
            </button>
            <button
              type="button"
              onClick={() => setGroupBy('role')}
              style={{
                padding: '5px 9px',
                borderRadius: 7,
                border: `1px solid ${effectiveGroupBy === 'role' ? colors.primary : colors.border}`,
                backgroundColor: effectiveGroupBy === 'role' ? colors.accentSurface : colors.surfaceMuted,
                color: effectiveGroupBy === 'role' ? colors.primary : colors.text,
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <Users size={13} />
              <span>Par rôle</span>
            </button>
          </div>
          {collapsibleKeys.length > 0 && (
            <button
              type="button"
              onClick={toggleAllSections}
              style={{
                padding: '5px 9px',
                borderRadius: 7,
                border: `1px solid ${colors.border}`,
                backgroundColor: colors.surfaceMuted,
                color: colors.textMuted,
                fontSize: 11.5,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {areAllExpanded ? 'Tout replier' : 'Tout déplier'}
            </button>
          )}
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

      {filteredUsers.length === 0 ? (
        <EmptyState message="Aucun utilisateur ne correspond à ces critères" />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {sections.map((sec) => {
            const collapsed = isCollapsed(sec.key, sec.defaultCollapsed);
            const empSubCollapsed = sec.hasSplitEmployees
              ? isCollapsed(sec.empSubKey, sec.empDefaultCollapsed)
              : false;
            const SectionIcon = sec.kind === 'entreprise' ? Building2 : sec.kind === 'global' ? Shield : Users;

            return (
              <div key={sec.key}>
                <button
                  type="button"
                  onClick={() => toggleSection(sec.key, sec.defaultCollapsed)}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: `1px solid ${colors.border}`,
                    borderLeft: `4px solid ${sec.accentColor || colors.primary}`,
                    backgroundColor: colors.card,
                    color: colors.text,
                    cursor: 'pointer',
                    textAlign: 'left',
                    marginBottom: collapsed ? 0 : 8,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0, flex: 1 }}>
                    <SectionIcon size={16} color={sec.accentColor || colors.primary} style={{ flexShrink: 0 }} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: 700, fontSize: 14, color: colors.text, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {sec.title}
                      </div>
                      {sec.subtitle && (
                        <div style={{ fontSize: 11.5, color: colors.textMuted, marginTop: 2 }}>
                          {sec.subtitle}
                        </div>
                      )}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                    <span
                      style={{
                        padding: '2px 8px',
                        borderRadius: 999,
                        fontSize: 12,
                        fontWeight: 700,
                        backgroundColor: colors.accentSurface,
                        color: colors.primary,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {sec.items.length}
                    </span>
                    {collapsed ? (
                      <ChevronRight size={16} color={colors.textMuted} />
                    ) : (
                      <ChevronDown size={16} color={colors.textMuted} />
                    )}
                  </div>
                </button>

                {!collapsed && (
                  <div style={{ paddingLeft: 8, borderLeft: `2px solid ${colors.border}` }}>
                    {sec.hasSplitEmployees ? (
                      <>
                        {sec.managementItems.map(renderUserCard)}
                        <button
                          type="button"
                          onClick={() => toggleSection(sec.empSubKey, sec.empDefaultCollapsed)}
                          style={{
                            width: '100%',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            padding: '8px 10px',
                            borderRadius: 8,
                            border: `1px dashed ${colors.border}`,
                            backgroundColor: colors.surfaceMuted,
                            color: colors.text,
                            cursor: 'pointer',
                            marginBottom: empSubCollapsed ? 0 : 8,
                            fontSize: 12.5,
                            fontWeight: 700,
                          }}
                        >
                          <span>Comptes employés ({sec.employeeItems.length})</span>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: colors.primary, fontSize: 12 }}>
                            <span>{empSubCollapsed ? 'Afficher' : 'Masquer'}</span>
                            {empSubCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                          </span>
                        </button>
                        {!empSubCollapsed && sec.employeeItems.map(renderUserCard)}
                      </>
                    ) : (
                      sec.items.map(renderUserCard)
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
        </>
      )}

      {modalCreate && (
        <div className="modal-backdrop">
          <div className="modal-sheet">
            <h3 style={{ margin: '0 0 16px', fontSize: 20, color: colors.primary, textAlign: 'center' }}>
              Nouvel utilisateur
            </h3>
            {!!modalError && (
              <div className="toast-banner toast-error">
                <span>{modalError}</span>
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setModalError('');
                if ((role !== ROLES.EMPLOYE && !email.trim()) || motDePasse.length < 8) {
                  setModalError('E-mail et mot de passe (8 caractères min.) requis');
                  return;
                }
                if (needsEntreprise && !entrepriseId) {
                  setModalError('Veuillez sélectionner une entreprise pour ce rôle');
                  return;
                }
                if (role === ROLES.EMPLOYE && !employeId) {
                  setModalError('Sélectionnez un employé déjà enregistré pour lier son compte.');
                  return;
                }
                const selectedEmployee = (employeeChoices.data || []).find(
                  (employee) => String(employee.id) === String(employeId)
                );
                const employeeLogin = selectedEmployee
                  ? resolveEmployeeLoginEmail(selectedEmployee)
                  : null;
                const loginEmail =
                  role === ROLES.EMPLOYE
                    ? employeeLogin?.loginEmail || email.trim()
                    : email.trim();
                if (!loginEmail) {
                  setModalError('Renseignez un e-mail, téléphone ou matricule pour cet employé.');
                  return;
                }
                createMutation.mutate({
                  email: loginEmail,
                  password: motDePasse,
                  role,
                  entreprise_id: isSuperadminTarget ? undefined : entrepriseId || undefined,
                  ...(role === ROLES.EMPLOYE ? { employe_id: employeId } : {}),
                });
              }}
            >
              <input
                className="input"
                type={role === ROLES.EMPLOYE ? 'text' : 'email'}
                placeholder={role === ROLES.EMPLOYE ? 'Email / Identifiant (auto depuis employé si vide)' : 'Email *'}
                required={role !== ROLES.EMPLOYE}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <input
                className="input"
                type="password"
                placeholder="Mot de passe * (8 caractères min.)"
                required
                minLength={8}
                value={motDePasse}
                onChange={(e) => setMotDePasse(e.target.value)}
              />
              <select
                className="input"
                value={role}
                onChange={(e) => {
                  const nextRole = e.target.value;
                  setRole(nextRole);
                  setEmployeId('');
                  if (nextRole === ROLES.SUPERADMIN) setEntrepriseId('');
                }}
              >
                {Object.entries(ROLE_LABELS)
                  .filter(([k]) => isSuperadmin || ![ROLES.SUPERADMIN, ROLES.TECHNICIEN].includes(k))
                  .map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
              </select>
              {!isSuperadminTarget && (
                <select
                  className="input"
                  required={needsEntreprise}
                  value={entrepriseId}
                  onChange={(e) => {
                    setEntrepriseId(e.target.value);
                    setEmployeId('');
                  }}
                >
                  <option value="">
                    {needsEntreprise ? 'Entreprise * (obligatoire)...' : 'Entreprise (optionnel)...'}
                  </option>
                  {(entreprises.data || []).map((ent) => (
                    <option key={ent.id} value={ent.id}>
                      {ent.nom}
                    </option>
                  ))}
                </select>
              )}
              {role === ROLES.EMPLOYE && (
                <div style={{ marginBottom: 12 }}>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 6 }}>
                    Employé déjà enregistré * (e-mail, téléphone ou matricule)
                  </label>
                  <div
                    style={{
                      maxHeight: 190,
                      overflowY: 'auto',
                      border: `1px solid ${colors.border}`,
                      borderRadius: 8,
                      padding: 6,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 5,
                      backgroundColor: colors.surfaceMuted,
                    }}
                  >
                    {(employeeChoices.data || []).map((employee) => {
                      const selected = String(employeId || '') === String(employee.id);
                      const identifier =
                        employee.email || employee.telephone || employee.matricule || `#${employee.id}`;
                      const fullName =
                        [employee.prenom, employee.nom].filter(Boolean).join(' ') || `Employé #${employee.id}`;
                      return (
                        <button
                          key={employee.id}
                          type="button"
                          onClick={() => {
                            setEmployeId(String(employee.id));
                            if (employee.email) setEmail(employee.email);
                          }}
                          style={{
                            textAlign: 'left',
                            padding: '8px 10px',
                            borderRadius: 8,
                            border: `1px solid ${selected ? colors.primary : colors.border}`,
                            backgroundColor: selected ? colors.accentSurface : colors.card,
                            color: colors.text,
                            fontSize: 13,
                            fontWeight: selected ? 700 : 500,
                            cursor: 'pointer',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 8,
                          }}
                        >
                          <span>
                            {fullName} · {identifier}
                          </span>
                          {selected && <span style={{ color: colors.primary }}>✓</span>}
                        </button>
                      );
                    })}
                    {!employeeChoices.isLoading && !(employeeChoices.data || []).length && (
                      <div style={{ fontSize: 12, color: colors.textMuted, padding: 6 }}>
                        {entrepriseId
                          ? 'Aucun employé actif enregistré dans cette entreprise.'
                          : "Sélectionnez d'abord une entreprise."}
                      </div>
                    )}
                  </div>
                </div>
              )}
              <button
                type="submit"
                className="btn"
                style={{ backgroundColor: colors.primary }}
                disabled={createMutation.isPending}
              >
                {createMutation.isPending ? <span className="spinner-sm" /> : 'Créer'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setModalCreate(false);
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

      {/* Modal Modification rôle / entreprise / mot de passe */}
      {editUser && (
        <div className="modal-backdrop">
          <div className="modal-sheet">
            <h3 style={{ margin: '0 0 6px', fontSize: 19, color: colors.primary }}>
              Modifier le compte
            </h3>
            <div style={{ fontSize: 13, color: colors.textMuted, marginBottom: 14 }}>
              {editUser.email}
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
                if (editPassword && editPassword.length < 8) {
                  setModalError('Le nouveau mot de passe doit contenir au moins 8 caractères');
                  return;
                }
                const editNeedsEnt = ['admin', 'rh', 'employe'].includes(editRole);
                if (editNeedsEnt && !editEntId) {
                  setModalError('Veuillez sélectionner une entreprise pour ce rôle');
                  return;
                }
                const payload = {
                  role: editRole,
                  entreprise_id: editRole === ROLES.SUPERADMIN ? null : editEntId || null,
                  ...(editPassword ? { password: editPassword } : {}),
                };
                editUserMutation.mutate({ id: editUser.id, payload });
              }}
            >
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                Rôle
              </label>
              <select
                className="input"
                value={editRole}
                onChange={(e) => {
                  const next = e.target.value;
                  setEditRole(next);
                  if (next === ROLES.SUPERADMIN) setEditEntId('');
                }}
              >
                {Object.entries(ROLE_LABELS)
                  .filter(
                    ([k]) =>
                      isSuperadmin ||
                      ![ROLES.SUPERADMIN, ROLES.TECHNICIEN].includes(k) ||
                      k === editUser?.role
                  )
                  .map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
              </select>

              {editRole !== ROLES.SUPERADMIN && (
                <>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                    Entreprise
                  </label>
                  <select
                    className="input"
                    value={editEntId}
                    onChange={(e) => setEditEntId(e.target.value)}
                  >
                    <option value="">
                      {['admin', 'rh', 'employe'].includes(editRole)
                        ? 'Choisir une entreprise *...'
                        : 'Aucune / Multi-entreprises...'}
                    </option>
                    {(entreprises.data || []).map((ent) => (
                      <option key={ent.id} value={ent.id}>
                        {ent.nom}
                      </option>
                    ))}
                  </select>
                </>
              )}

              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                Réinitialiser le mot de passe (optionnel)
              </label>
              <input
                className="input"
                type="password"
                placeholder="Laisser vide pour conserver l’actuel (min. 8 car.)"
                value={editPassword}
                onChange={(e) => setEditPassword(e.target.value)}
              />

              <button
                type="submit"
                className="btn"
                style={{ backgroundColor: colors.primary }}
                disabled={editUserMutation.isPending}
              >
                {editUserMutation.isPending ? <span className="spinner-sm" /> : 'Enregistrer'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditUser(null);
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

      {permUser && (
        <div className="modal-backdrop">
          <div className="modal-sheet">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, marginBottom: 10 }}>
              <div>
                <h3 style={{ margin: '0 0 4px', fontSize: 19, color: colors.primary }}>
                  Permissions individuelles
                </h3>
                <div style={{ fontSize: 13, color: colors.textMuted }}>
                  {permUser.email} ({ROLE_LABELS[permUser.role] || permUser.role})
                </div>
              </div>
              {overrideCount > 0 && !permLoading && (
                <button
                  type="button"
                  disabled={resetAllPermsMutation.isPending}
                  onClick={() => resetAllPermsMutation.mutate({ id: permUser.id, map: permMap })}
                  style={{
                    padding: '6px 10px',
                    borderRadius: 8,
                    border: `1px solid ${colors.warningBorder}`,
                    backgroundColor: colors.warningSoft,
                    color: colors.warningText,
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <RotateCcw size={12} />
                  <span>Tout aligner sur le rôle ({overrideCount})</span>
                </button>
              )}
            </div>
            {!!modalError && (
              <div className="toast-banner toast-error">
                <span>{modalError}</span>
              </div>
            )}

            {permLoading ? (
              <Loading />
            ) : (
              Object.values(PERMISSIONS).map((code) => {
                const entry = permMap[code] || { niveau: 0, source: 'role' };
                const isOverride = entry.source === 'override';
                return (
                  <div
                    key={code}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '8px 0',
                      borderBottom: `1px solid ${colors.border}`,
                      gap: 8,
                    }}
                  >
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: colors.text }}>
                        {PERM_LABELS[code] || code}
                      </div>
                      <div style={{ fontSize: 11, color: isOverride ? colors.warning : colors.textMuted }}>
                        {isOverride ? 'Surcharge individuelle' : 'Hérité du rôle'}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      {isOverride && (
                        <button
                          type="button"
                          title="Réinitialiser au droit du rôle"
                          onClick={() =>
                            resetPermMutation.mutate({ id: permUser.id, permission: code })
                          }
                          style={{
                            background: 'none',
                            border: `1px solid ${colors.border}`,
                            borderRadius: 6,
                            padding: 5,
                            cursor: 'pointer',
                            color: colors.textMuted,
                          }}
                        >
                          <RotateCcw size={13} />
                        </button>
                      )}
                      <select
                        value={entry.niveau}
                        onChange={(e) =>
                          setPermMap((prev) => ({
                            ...prev,
                            [code]: { niveau: Number(e.target.value), source: 'override' },
                          }))
                        }
                        style={{
                          padding: '6px 8px',
                          borderRadius: 6,
                          border: `1px solid ${colors.border}`,
                          backgroundColor: colors.surfaceMuted,
                          color: colors.text,
                          fontSize: 13,
                        }}
                      >
                        <option value={NIVEAU.AUCUN}>0 - Aucun</option>
                        <option value={NIVEAU.LECTURE}>1 - Lecture</option>
                        <option value={NIVEAU.ECRITURE}>2 - Écriture</option>
                      </select>
                    </div>
                  </div>
                );
              })
            )}

            <button
              type="button"
              className="btn"
              style={{ backgroundColor: colors.primary, marginTop: 16 }}
              disabled={savePermsMutation.isPending || permLoading}
              onClick={() =>
                savePermsMutation.mutate({
                  id: permUser.id,
                  currentMap: permMap,
                  originalMap: initialPermMap,
                })
              }
            >
              {savePermsMutation.isPending ? <span className="spinner-sm" /> : 'Enregistrer les droits'}
            </button>
            <button
              type="button"
              onClick={() => {
                setPermUser(null);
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

      {scopeUser && (
        <div className="modal-backdrop">
          <div className="modal-sheet">
            <h3 style={{ margin: '0 0 6px', fontSize: 19, color: colors.primary }}>
              {scopeUser.role === ROLES.TECHNICIEN
                ? 'Entreprises confiées au technicien'
                : 'Sites autorisés (portée)'}
            </h3>
            <div style={{ fontSize: 13, color: colors.textMuted, marginBottom: 10 }}>
              {scopeUser.email} •{' '}
              {scopeUser.role === ROLES.TECHNICIEN
                ? 'Sélectionnez les entreprises accessibles'
                : "Aucun site sélectionné = accès à toute l'entreprise"}
            </div>
            {selectedScopeIds.length > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, fontSize: 12 }}>
                <span style={{ color: colors.primary, fontWeight: 600 }}>
                  {selectedScopeIds.length} élément(s) sélectionné(s)
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedScopeIds([])}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: colors.textMuted,
                    textDecoration: 'underline',
                    cursor: 'pointer',
                    fontSize: 12,
                  }}
                >
                  Tout décocher
                </button>
              </div>
            )}
            {!!modalError && (
              <div className="toast-banner toast-error">
                <span>{modalError}</span>
              </div>
            )}

            {scopeLoading ? (
              <Loading />
            ) : scopeUser.role === ROLES.TECHNICIEN ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 }}>
                {(entreprises.data || []).length === 0 ? (
                  <EmptyState message="Aucune entreprise disponible" />
                ) : (
                  (entreprises.data || []).map((ent) => {
                    const checked = selectedScopeIds.includes(String(ent.id));
                    return (
                      <button
                        key={ent.id}
                        type="button"
                        onClick={() => toggleScopeId(ent.id)}
                        style={{
                          textAlign: 'left',
                          padding: '10px 12px',
                          borderRadius: 8,
                          border: `1px solid ${checked ? colors.primary : colors.border}`,
                          backgroundColor: checked ? colors.accentSurface : colors.surfaceMuted,
                          color: colors.text,
                          fontWeight: 600,
                          fontSize: 14,
                          cursor: 'pointer',
                        }}
                      >
                        {checked ? '✓ ' : ''}
                        {ent.nom}
                      </button>
                    );
                  })
                )}
              </div>
            ) : scopeSitesQuery.isLoading ? (
              <Loading />
            ) : (scopeSitesQuery.data || []).length === 0 ? (
              <EmptyState message="Aucun site actif pour cette entreprise" />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 }}>
                {(scopeSitesQuery.data || []).map((st) => {
                  const checked = selectedScopeIds.includes(String(st.id));
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => toggleScopeId(st.id)}
                      style={{
                        textAlign: 'left',
                        padding: '10px 12px',
                        borderRadius: 8,
                        border: `1px solid ${checked ? colors.primary : colors.border}`,
                        backgroundColor: checked ? colors.accentSurface : colors.surfaceMuted,
                        color: colors.text,
                        fontWeight: 600,
                        fontSize: 14,
                        cursor: 'pointer',
                      }}
                    >
                      {checked ? '✓ ' : ''}
                      {st.nom}
                    </button>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              className="btn"
              style={{ backgroundColor: colors.primary }}
              disabled={saveScopeMutation.isPending || scopeLoading || scopeLoadError}
              onClick={() =>
                saveScopeMutation.mutate({
                  userObj: scopeUser,
                  ids: selectedScopeIds,
                })
              }
            >
              {saveScopeMutation.isPending ? <span className="spinner-sm" /> : 'Enregistrer la portée'}
            </button>
            <button
              type="button"
              onClick={() => {
                setScopeUser(null);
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
    </div>
  );
}
