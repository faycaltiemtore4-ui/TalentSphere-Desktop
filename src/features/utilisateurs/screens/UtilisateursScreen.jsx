import React, { useState, useMemo } from 'react';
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
} from 'lucide-react';
import { utilisateursApi } from '../api';
import { employesApi } from '../../employes/api';
import { resolveEmployeeLoginEmail, saveEmployeeCredential } from '../../../utils/employeeAccount';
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
import { colors } from '../../../theme/colors';

const PERM_LABELS = {
  [PERMISSIONS.CREER_ENTREPRISE]: 'Créer une entreprise',
  [PERMISSIONS.GERER_ENTREPRISES]: 'Gérer entreprises',
  [PERMISSIONS.GERER_MODULES]: 'Gérer modules entreprise',
  [PERMISSIONS.GERER_UTILISATEURS]: 'Gérer utilisateurs & droits',
  [PERMISSIONS.CREER_COMPTES]: 'Créer des comptes',
  [PERMISSIONS.CREER_SITES]: 'Créer des sites',
  [PERMISSIONS.GERER_SITES]: 'Gérer sites',
  [PERMISSIONS.GERER_DEPARTEMENTS]: 'Gérer départements',
  [PERMISSIONS.GERER_EMPLOYES]: 'Gérer employés & enrôlement',
  [PERMISSIONS.GERER_HORAIRES]: 'Gérer horaires',
  [PERMISSIONS.GERER_JOURS_FERIES]: 'Gérer jours fériés',
  [PERMISSIONS.GENERER_BIOS]: 'Générer codes BIOS',
  [PERMISSIONS.VOIR_POINTEUSES]: 'Voir pointeuses',
  [PERMISSIONS.GERER_POINTEUSES]: 'Gérer pointeuses',
  [PERMISSIONS.VOIR_POINTAGES]: 'Voir pointages',
  [PERMISSIONS.VOIR_PRESENCES]: 'Voir présences quotidiennes',
  [PERMISSIONS.GERER_PRESENCES]: 'Gérer / justifier présences',
  [PERMISSIONS.JUSTIFIER_MES_PRESENCES]: 'Demander une justification de mes absences',
};

function normalizePerms(raw = {}) {
  const out = {};
  for (const code of Object.values(PERMISSIONS)) {
    const entry = raw[code];
    if (entry && typeof entry === 'object') {
      out[code] = { niveau: Number(entry.niveau ?? 0), source: entry.source || 'role' };
    } else {
      out[code] = { niveau: Number(entry ?? 0), source: 'role' };
    }
  }
  return out;
}

function extractIdsFromList(arr = []) {
  if (!Array.isArray(arr)) return [];
  return arr
    .map((item) => {
      if (item && typeof item === 'object') {
        return item.id ?? item.site_id ?? item.entreprise_id ?? null;
      }
      return item;
    })
    .filter((v) => v !== null && v !== undefined && v !== '')
    .map(String);
}

const ROLE_ORDER = [
  ROLES.SUPERADMIN,
  ROLES.ADMIN,
  ROLES.RH,
  ROLES.TECHNICIEN,
  ROLES.EMPLOYE,
];

const ROLE_SHORT_LABELS = {
  [ROLES.SUPERADMIN]: 'Superadmin',
  [ROLES.ADMIN]: 'Admin',
  [ROLES.RH]: 'RH',
  [ROLES.TECHNICIEN]: 'Tech.',
  [ROLES.EMPLOYE]: 'Employé',
};

const ROLE_DESCRIPTIONS = {
  [ROLES.SUPERADMIN]: 'Accès complet à toute la plateforme',
  [ROLES.ADMIN]: 'Administration et gestion des entreprises',
  [ROLES.RH]: 'Gestion RH, présences et employés',
  [ROLES.TECHNICIEN]: 'Installation, pointeuses et support multi-sites',
  [ROLES.EMPLOYE]: 'Portail personnel et pointage employé',
};

const ROLE_BADGE_STYLES = {
  [ROLES.SUPERADMIN]: {
    bg: colors.violetSoft,
    border: colors.violetBorder,
    text: colors.violetText,
    accent: colors.violet,
  },
  [ROLES.ADMIN]: {
    bg: colors.infoSoft,
    border: colors.infoBorder,
    text: colors.infoText,
    accent: colors.primary,
  },
  [ROLES.RH]: {
    bg: colors.warningSoft,
    border: colors.warningBorder,
    text: colors.warningText,
    accent: colors.warning,
  },
  [ROLES.TECHNICIEN]: {
    bg: colors.tealSoft,
    border: colors.tealBorder,
    text: colors.tealText,
    accent: colors.teal,
  },
  [ROLES.EMPLOYE]: {
    bg: colors.surfaceMuted,
    border: colors.border,
    text: colors.textMuted,
    accent: colors.secondary,
  },
};

function getUserDisplayName(u) {
  return [u?.employe_prenom, u?.employe_nom].filter(Boolean).join(' ').trim();
}

function getRoleRank(role) {
  const idx = ROLE_ORDER.indexOf(role);
  return idx === -1 ? ROLE_ORDER.length : idx;
}

function sortUsersInGroup(items = []) {
  return [...items].sort((a, b) => {
    const roleDiff = getRoleRank(a.role) - getRoleRank(b.role);
    if (roleDiff !== 0) return roleDiff;
    const aDisabled = a.statut === 'desactive' ? 1 : 0;
    const bDisabled = b.statut === 'desactive' ? 1 : 0;
    if (aDisabled !== bDisabled) return aDisabled - bDisabled;
    const entCmp = String(a.entreprise_nom || '').localeCompare(String(b.entreprise_nom || ''), 'fr');
    if (entCmp !== 0) return entCmp;
    const aLabel = getUserDisplayName(a) || a.email || '';
    const bLabel = getUserDisplayName(b) || b.email || '';
    return String(aLabel).localeCompare(String(bLabel), 'fr');
  });
}

function formatRoleBreakdown(items = []) {
  const counts = {};
  for (const u of items) {
    const r = u.role || 'autre';
    counts[r] = (counts[r] || 0) + 1;
  }
  const parts = [];
  for (const r of ROLE_ORDER) {
    if (!counts[r]) continue;
    const short = ROLE_SHORT_LABELS[r] || ROLE_LABELS[r] || r;
    const label = counts[r] > 1 && r === ROLES.EMPLOYE ? 'Employés' : short;
    parts.push(`${counts[r]} ${label}`);
  }
  return parts.join(' · ');
}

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
        saveEmployeeCredential({
          employeId: vars.employe_id || created?.employe_id || null,
          entrepriseId: vars.entreprise_id || linkedEmp?.entreprise_id || null,
          fullName: linkedEmp
            ? [linkedEmp.prenom, linkedEmp.nom].filter(Boolean).join(' ')
            : '',
          email: created?.email || vars.email,
          shortAlias: String(vars.email || '').endsWith('@employe.local')
            ? String(vars.email).replace(/@employe\.local$/i, '')
            : null,
          password: vars.password,
        });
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
        saveEmployeeCredential({
          employeId: res?.employe_id || editUser?.employe_id || null,
          entrepriseId: vars.payload.entreprise_id || res?.entreprise_id || editUser?.entreprise_id || null,
          fullName: [editUser?.employe_prenom, editUser?.employe_nom].filter(Boolean).join(' '),
          email: targetEmail,
          shortAlias: String(targetEmail).endsWith('@employe.local')
            ? String(targetEmail).replace(/@employe\.local$/i, '')
            : null,
          password: vars.payload.password,
        });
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

  return (
    <div>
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
