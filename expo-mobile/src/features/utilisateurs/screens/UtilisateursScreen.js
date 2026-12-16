import React, { useState, useMemo } from 'react';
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
import Button from '../../../components/ui/Button';
import { Loading, EmptyState, ErrorState } from '../../../components/feedback/States';
import { notify, markLocalEntityMutation } from '../../../utils/notifyBus';
import { colors } from '../../../theme/colors';
import { spacing, radius } from '../../../theme/spacing';
import { useThemeStyles } from '../../../theme/useThemeStyles';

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

function getRoleBadgeStyle(role) {
  switch (role) {
    case ROLES.SUPERADMIN:
      return {
        bg: colors.violetSoft,
        border: colors.violetBorder,
        text: colors.violetText,
        accent: colors.violet,
      };
    case ROLES.ADMIN:
      return {
        bg: colors.infoSoft,
        border: colors.infoBorder,
        text: colors.infoText,
        accent: colors.primary,
      };
    case ROLES.RH:
      return {
        bg: colors.warningSoft,
        border: colors.warningBorder,
        text: colors.warningText,
        accent: colors.warning,
      };
    case ROLES.TECHNICIEN:
      return {
        bg: colors.tealSoft,
        border: colors.tealBorder,
        text: colors.tealText,
        accent: colors.teal,
      };
    default:
      return {
        bg: colors.surfaceMuted,
        border: colors.border,
        text: colors.textMuted,
        accent: colors.secondary,
      };
  }
}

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
  const s = useThemeStyles(makeSForTheme);

  const qc = useQueryClient();
  const ctx = useAuth();
  const canCreateUser = isAllowed(ACCESS.creerUtilisateur, ctx);
  const canWriteUsers = usePermission(PERMISSIONS.GERER_UTILISATEURS, NIVEAU.ECRITURE);
  const isSuperadmin = ctx.user?.role === ROLES.SUPERADMIN;

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [entFilter, setEntFilter] = useState('');
  const [groupBy, setGroupBy] = useState(null);
  const [collapsedMap, setCollapsedMap] = useState({});

  const [modalCreate, setModalCreate] = useState(false);
  const [editUser, setEditUser] = useState(null);
  const [editRole, setEditRole] = useState(ROLES.ADMIN);
  const [editEntId, setEditEntId] = useState(null);
  const [editPassword, setEditPassword] = useState('');

  const [permUser, setPermUser] = useState(null);
  const [permMap, setPermMap] = useState({});
  const [initialPermMap, setInitialPermMap] = useState({});
  const [permLoading, setPermLoading] = useState(false);

  const [scopeUser, setScopeUser] = useState(null);
  const [selectedScopeIds, setSelectedScopeIds] = useState([]);
  const [scopeLoading, setScopeLoading] = useState(false);
  const [scopeLoadError, setScopeLoadError] = useState(false);

  const [email, setEmail] = useState('');
  const [motDePasse, setMotDePasse] = useState('');
  const [role, setRole] = useState(ROLES.ADMIN);
  const [entrepriseId, setEntrepriseId] = useState(null);
  const [employeId, setEmployeId] = useState(null);

  const users = useQuery({ queryKey: ['utilisateurs'], queryFn: utilisateursApi.list });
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
      setEmail('');
      setMotDePasse('');
      setEntrepriseId(null);
      setEmployeId(null);
      markLocalEntityMutation('utilisateur', created?.id);
      notify({
        nature: 'utilisateur',
        tone: 'success',
        title: 'Utilisateur créé',
        message: vars?.email || '',
      });
    },
    onError: (e) => {
      notify({
        nature: 'utilisateur',
        tone: 'error',
        title: 'Échec création utilisateur',
        message: e.message,
      });
      Alert.alert('Erreur', e.message);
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
      notify({
        nature: 'utilisateur',
        tone: 'success',
        title: 'Compte mis à jour',
        message: res?.email || '',
      });
    },
    onError: (e) => {
      notify({
        nature: 'utilisateur',
        tone: 'error',
        title: 'Échec modification compte',
        message: e.message,
      });
      Alert.alert('Erreur', e.message);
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
      notify({
        nature: 'utilisateur',
        tone: 'success',
        title: 'Permissions enregistrées',
        message: count > 0 ? `${count} permission(s) mise(s) à jour` : 'Aucune modification',
      });
    },
    onError: (e) => {
      notify({
        nature: 'utilisateur',
        tone: 'error',
        title: 'Échec mise à jour des permissions',
        message: e.message,
      });
      Alert.alert('Erreur', e.message);
    },
  });

  const resetPermMutation = useMutation({
    mutationFn: ({ id, permission }) => utilisateursApi.resetPermission(id, permission),
    onSuccess: async (_, vars) => {
      const data = await utilisateursApi.getPermissions(vars.id);
      const normalized = normalizePerms(data?.permissions || {});
      setPermMap(normalized);
      setInitialPermMap(normalized);
      notify({
        nature: 'utilisateur',
        tone: 'info',
        title: 'Permission réinitialisée',
        message: 'Alignée sur le niveau du rôle',
      });
    },
    onError: (e) =>
      notify({
        nature: 'utilisateur',
        tone: 'error',
        title: 'Échec réinitialisation permission',
        message: e.message,
      }),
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
      notify({
        nature: 'utilisateur',
        tone: 'info',
        title: 'Droits réinitialisés',
        message: `${count} surcharge(s) réinitialisée(s)`,
      });
    },
    onError: (e) => Alert.alert('Erreur', e.message),
  });

  const toggleStatutMutation = useMutation({
    mutationFn: ({ id, statut }) => utilisateursApi.update(id, { statut }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['utilisateurs'] });
      const msg = res?.statut === 'desactive' ? 'Compte désactivé' : 'Compte réactivé';
      notify({
        nature: 'utilisateur',
        tone: res?.statut === 'desactive' ? 'warning' : 'success',
        title: msg,
        message: res?.email || '',
      });
    },
    onError: (e) =>
      notify({
        nature: 'utilisateur',
        tone: 'error',
        title: 'Échec changement de statut',
        message: e.message,
      }),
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
      notify({
        nature: 'utilisateur',
        tone: 'success',
        title: 'Périmètre mis à jour',
        message: 'Affectation enregistrée',
      });
    },
    onError: (e) => {
      notify({
        nature: 'utilisateur',
        tone: 'error',
        title: 'Échec mise à jour périmètre',
        message: e.message,
      });
      Alert.alert('Erreur', e.message);
    },
  });

  const openScope = async (u) => {
    setScopeUser(u);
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
      setScopeLoadError(true);
    } finally {
      setScopeLoading(false);
    }
  };

  const openEditUser = (u) => {
    setEditUser(u);
    setEditRole(u.role || ROLES.ADMIN);
    setEditEntId(u.entreprise_id ?? null);
    setEditPassword('');
  };

  const toggleScopeId = (id) => {
    const strId = String(id);
    setSelectedScopeIds((prev) =>
      prev.includes(strId) ? prev.filter((item) => item !== strId) : [...prev, strId]
    );
  };

  const openPermissions = async (u) => {
    setPermUser(u);
    setPermLoading(true);
    try {
      const data = await utilisateursApi.getPermissions(u.id);
      const normalized = normalizePerms(data?.permissions || {});
      setPermMap(normalized);
      setInitialPermMap(normalized);
    } catch (e) {
      Alert.alert('Erreur', e.message || 'Impossible de charger les permissions');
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
        const style = getRoleBadgeStyle(r);
        return {
          key: `role:${r}`,
          kind: 'role',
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

  const displayRows = useMemo(() => {
    const rows = [];
    for (const sec of sections) {
      const secCollapsed = collapsedMap[sec.key] !== undefined ? collapsedMap[sec.key] : sec.defaultCollapsed;
      rows.push({
        key: `hdr:${sec.key}`,
        type: 'header',
        section: sec,
        collapsed: secCollapsed,
      });
      if (secCollapsed) continue;
      if (sec.hasSplitEmployees) {
        for (const u of sec.managementItems) {
          rows.push({ key: `usr:${u.id}`, type: 'user', user: u });
        }
        const subCollapsed =
          collapsedMap[sec.empSubKey] !== undefined ? collapsedMap[sec.empSubKey] : sec.empDefaultCollapsed;
        rows.push({
          key: `sub:${sec.empSubKey}`,
          type: 'subHeader',
          subKey: sec.empSubKey,
          defaultCollapsed: sec.empDefaultCollapsed,
          count: sec.employeeItems.length,
          collapsed: subCollapsed,
        });
        if (!subCollapsed) {
          for (const u of sec.employeeItems) {
            rows.push({ key: `usr:${u.id}`, type: 'user', user: u });
          }
        }
      } else {
        for (const u of sec.items) {
          rows.push({ key: `usr:${u.id}`, type: 'user', user: u });
        }
      }
    }
    return rows;
  }, [sections, collapsedMap]);

  if (users.isLoading) return <Loading />;
  if (users.error) return <ErrorState message={users.error.message} onRetry={users.refetch} />;

  const needsEntreprise = ['admin', 'rh', 'employe'].includes(role);
  const isSuperadminTarget = role === ROLES.SUPERADMIN;
  const overrideCount = Object.values(permMap).filter((entry) => entry?.source === 'override').length;

  return (
    <View style={s.container}>
      <View style={s.topRow}>
        <Text style={s.muted}>
          {filteredUsers.length} / {list.length} utilisateur(s)
        </Text>
        {canCreateUser && (
          <TouchableOpacity style={s.addBtn} onPress={() => setModalCreate(true)}>
            <Ionicons name="add" size={16} color="#fff" />
            <Text style={s.addBtnText}>Nouvel utilisateur</Text>
          </TouchableOpacity>
        )}
      </View>

      <TextInput
        style={s.input}
        placeholder="Rechercher (nom, e-mail, entreprise, rôle)..."
        placeholderTextColor={colors.textMuted}
        autoCapitalize="none"
        value={search}
        onChangeText={setSearch}
      />

      {(entreprises.data || []).length > 1 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={s.horizList}
          contentContainerStyle={{ alignItems: 'center', paddingRight: 8 }}
        >
          <TouchableOpacity
            style={[s.chip, !entFilter && { backgroundColor: colors.accentSurface, borderColor: colors.primary }]}
            onPress={() => setEntFilter('')}
          >
            <Text style={[s.chipText, !entFilter && { color: colors.primary }]}>Toutes entreprises</Text>
          </TouchableOpacity>
          {(entreprises.data || []).map((ent) => {
            const active = String(entFilter) === String(ent.id);
            return (
              <TouchableOpacity
                key={`ent-${ent.id}`}
                style={[s.chip, active && { backgroundColor: colors.accentSurface, borderColor: colors.primary }]}
                onPress={() => setEntFilter(active ? '' : String(ent.id))}
              >
                <Text style={[s.chipText, active && { color: colors.primary }]}>{ent.nom}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={s.horizList}
        contentContainerStyle={{ alignItems: 'center', paddingRight: 8 }}
      >
        {[
          ['all', 'Tous'],
          ['actif', 'Actifs'],
          ['desactive', 'Désactivés'],
        ].map(([k, lbl]) => {
          const active = statusFilter === k;
          return (
            <TouchableOpacity
              key={`st-${k}`}
              style={[s.chip, active && { backgroundColor: colors.accentSurface, borderColor: colors.primary }]}
              onPress={() => setStatusFilter(k)}
            >
              <Text style={[s.chipText, active && { color: colors.primary }]}>{lbl}</Text>
            </TouchableOpacity>
          );
        })}
        {[['all', 'Tous rôles'], ...Object.entries(ROLE_LABELS)].map(([k, lbl]) => {
          const active = roleFilter === k;
          const count = roleCounts[k] ?? 0;
          return (
            <TouchableOpacity
              key={`rl-${k}`}
              style={[s.chip, active && s.chipActive, !active && count === 0 && k !== 'all' && { opacity: 0.55 }]}
              onPress={() => setRoleFilter(k)}
            >
              <Text style={[s.chipText, active && s.chipTextActive]}>
                {lbl} ({count})
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {filteredUsers.length > 0 && (
        <View style={s.subdivBar}>
          <View style={s.subdivLeft}>
            <TouchableOpacity
              style={[s.subdivBtn, effectiveGroupBy === 'entreprise' && s.subdivBtnActive]}
              onPress={() => setGroupBy('entreprise')}
            >
              <Ionicons
                name="business-outline"
                size={13}
                color={effectiveGroupBy === 'entreprise' ? colors.primary : colors.textMuted}
              />
              <Text style={[s.subdivBtnText, effectiveGroupBy === 'entreprise' && { color: colors.primary }]}>
                Entreprise
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.subdivBtn, effectiveGroupBy === 'role' && s.subdivBtnActive]}
              onPress={() => setGroupBy('role')}
            >
              <Ionicons
                name="people-outline"
                size={13}
                color={effectiveGroupBy === 'role' ? colors.primary : colors.textMuted}
              />
              <Text style={[s.subdivBtnText, effectiveGroupBy === 'role' && { color: colors.primary }]}>
                Rôle
              </Text>
            </TouchableOpacity>
          </View>
          {collapsibleKeys.length > 0 && (
            <TouchableOpacity style={s.collapseAllBtn} onPress={toggleAllSections}>
              <Text style={s.collapseAllText}>
                {areAllExpanded ? 'Tout replier' : 'Tout déplier'}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      <FlatList
        data={displayRows}
        keyExtractor={(row) => row.key}
        contentContainerStyle={{ paddingBottom: 32 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={users.isRefetching} onRefresh={users.refetch} />}
        ListEmptyComponent={<EmptyState message="Aucun utilisateur" />}
        renderItem={({ item: row }) => {
          if (row.type === 'header') {
            const sec = row.section;
            const iconName =
              sec.kind === 'entreprise'
                ? 'business-outline'
                : sec.kind === 'global'
                ? 'shield-checkmark-outline'
                : 'people-outline';
            return (
              <TouchableOpacity
                style={[s.sectionHeader, { borderLeftColor: sec.accentColor || colors.primary }]}
                onPress={() => toggleSection(sec.key, sec.defaultCollapsed)}
              >
                <View style={s.sectionHeaderLeft}>
                  <Ionicons name={iconName} size={16} color={sec.accentColor || colors.primary} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.sectionTitle} numberOfLines={1}>
                      {sec.title}
                    </Text>
                    {!!sec.subtitle && (
                      <Text style={s.sectionSubtitle} numberOfLines={2}>
                        {sec.subtitle}
                      </Text>
                    )}
                  </View>
                </View>
                <View style={s.sectionHeaderRight}>
                  <View style={s.sectionCountBadge}>
                    <Text style={s.sectionCountText}>{sec.items.length}</Text>
                  </View>
                  <Ionicons
                    name={row.collapsed ? 'chevron-forward' : 'chevron-down'}
                    size={16}
                    color={colors.textMuted}
                  />
                </View>
              </TouchableOpacity>
            );
          }

          if (row.type === 'subHeader') {
            return (
              <TouchableOpacity
                style={s.empSubHeader}
                onPress={() => toggleSection(row.subKey, row.defaultCollapsed)}
              >
                <Text style={s.empSubTitle}>Comptes employés ({row.count})</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Text style={s.empSubAction}>{row.collapsed ? 'Afficher' : 'Masquer'}</Text>
                  <Ionicons
                    name={row.collapsed ? 'chevron-forward' : 'chevron-down'}
                    size={14}
                    color={colors.primary}
                  />
                </View>
              </TouchableOpacity>
            );
          }

          const u = row.user;
          const isDesactive = u.statut === 'desactive';
          const isSelf = String(u.id) === String(ctx.user?.id);
          const canManageScope =
            canWriteUsers &&
            ((u.role === ROLES.TECHNICIEN && isSuperadmin) ||
              (['admin', 'rh', 'employe'].includes(u.role) && Boolean(u.entreprise_id)));
          const displayName = getUserDisplayName(u);
          const roleStyle = getRoleBadgeStyle(u.role);

          return (
            <View style={s.sectionCardWrap}>
              <Card>
                <View style={s.cardHeader}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.email}>{displayName || u.email}</Text>
                    {!!displayName && <Text style={s.muted}>{u.email}</Text>}
                    <Text style={s.muted}>
                      {u.entreprise_nom || (u.role === ROLES.SUPERADMIN ? 'Plateforme globale' : 'Multi-entreprises')}
                      {['admin', 'rh', 'employe'].includes(u.role)
                        ? ` • ${u.portee === 'sites' ? 'Portée : sites' : 'Portée : entreprise'}`
                        : ''}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4, flexShrink: 0 }}>
                    <View
                      style={[
                        s.rolePill,
                        { backgroundColor: roleStyle.bg, borderColor: roleStyle.border },
                      ]}
                    >
                      <Text style={[s.rolePillText, { color: roleStyle.text }]}>
                        {ROLE_LABELS[u.role] || u.role}
                      </Text>
                    </View>
                    <Badge
                      label={isDesactive ? 'Désactivé' : 'Actif'}
                      tone={isDesactive ? 'danger' : 'success'}
                    />
                  </View>
                </View>

                {u.role !== ROLES.SUPERADMIN && canWriteUsers && (
                  <View style={s.actionsRow}>
                    <TouchableOpacity style={s.actionBtn} onPress={() => openEditUser(u)}>
                      <Ionicons name="create-outline" size={15} color={colors.primary} />
                      <Text style={s.actionText}>Modifier</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={s.actionBtn} onPress={() => openPermissions(u)}>
                      <Ionicons name="shield-checkmark-outline" size={15} color={colors.primary} />
                      <Text style={s.actionText}>Droits</Text>
                    </TouchableOpacity>
                    {canManageScope && (
                      <TouchableOpacity style={s.actionBtn} onPress={() => openScope(u)}>
                        <Ionicons name="location-outline" size={15} color={colors.primary} />
                        <Text style={s.actionText}>Portée</Text>
                      </TouchableOpacity>
                    )}
                    {!isSelf && (
                      <TouchableOpacity
                        style={[
                          s.actionBtn,
                          {
                            borderColor: isDesactive ? colors.successBorder : colors.dangerBorder,
                            backgroundColor: isDesactive ? colors.successSoft : colors.dangerSoft,
                          },
                        ]}
                        onPress={() =>
                          Alert.alert(
                            isDesactive ? 'Réactiver le compte ?' : 'Désactiver le compte ?',
                            `${u.email}`,
                            [
                              { text: 'Annuler', style: 'cancel' },
                              {
                                text: isDesactive ? 'Activer' : 'Désactiver',
                                style: isDesactive ? 'default' : 'destructive',
                                onPress: () =>
                                  toggleStatutMutation.mutate({
                                    id: u.id,
                                    statut: isDesactive ? 'actif' : 'desactive',
                                  }),
                              },
                            ]
                          )
                        }
                      >
                        <Ionicons
                          name="power-outline"
                          size={15}
                          color={isDesactive ? colors.successText : colors.dangerText}
                        />
                        <Text
                          style={[
                            s.actionText,
                            { color: isDesactive ? colors.successText : colors.dangerText },
                          ]}
                        >
                          {isDesactive ? 'Activer' : 'Désactiver'}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}
              </Card>
            </View>
          );
        }}
      />

      <Modal visible={modalCreate} animationType="slide" transparent onRequestClose={() => setModalCreate(false)}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={s.modalBackdrop}>
            <View style={s.modalSheet}>
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 16 }}>
              <Text style={s.modalTitle}>Nouvel utilisateur</Text>
              <TextInput
                style={s.input}
                placeholder="Email *"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                keyboardType="email-address"
                value={email}
                onChangeText={setEmail}
              />
              <TextInput
                style={s.input}
                placeholder="Mot de passe * (8 caractères min.)"
                placeholderTextColor={colors.textMuted}
                secureTextEntry
                value={motDePasse}
                onChangeText={setMotDePasse}
              />

              <Text style={s.label}>Rôle</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.horizList}>
                {Object.entries(ROLE_LABELS)
                  .filter(([k]) => isSuperadmin || ![ROLES.SUPERADMIN, ROLES.TECHNICIEN].includes(k))
                  .map(([k, lbl]) => (
                  <TouchableOpacity
                    key={k}
                    style={[s.chip, role === k && s.chipActive]}
                    onPress={() => {
                      setRole(k);
                      setEmployeId(null);
                      if (k === ROLES.SUPERADMIN) setEntrepriseId(null);
                    }}
                  >
                    <Text style={[s.chipText, role === k && s.chipTextActive]}>{lbl}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              {!isSuperadminTarget && (
                <>
                  <Text style={[s.label, { marginTop: 6 }]}>
                    {needsEntreprise ? 'Entreprise * (obligatoire)' : 'Entreprise (optionnel)'}
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.horizList}>
                    {(entreprises.data || []).map((ent) => (
                      <TouchableOpacity
                        key={ent.id}
                        style={[s.chip, entrepriseId === ent.id && s.chipActive]}
                        onPress={() => {
                          setEntrepriseId(entrepriseId === ent.id ? null : ent.id);
                          setEmployeId(null);
                        }}
                      >
                        <Text style={[s.chipText, entrepriseId === ent.id && s.chipTextActive]}>
                          {ent.nom}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </>
              )}

              {role === ROLES.EMPLOYE && (
                <>
                  <Text style={s.label}>Employé déjà enregistré * (e-mail, téléphone ou matricule)</Text>
                  <ScrollView style={{ maxHeight: 190 }} nestedScrollEnabled keyboardShouldPersistTaps="handled">
                    {(employeeChoices.data || []).map((employee) => {
                      const selected = String(employeId || '') === String(employee.id);
                      const identifier = employee.email || employee.telephone || employee.matricule || `#${employee.id}`;
                      const fullName = [employee.prenom, employee.nom].filter(Boolean).join(' ') || `Employé #${employee.id}`;
                      return (
                        <TouchableOpacity
                          key={employee.id}
                          style={[s.scopeRow, selected && { backgroundColor: colors.accentSurface, borderColor: colors.primary }]}
                          onPress={() => {
                            setEmployeId(employee.id);
                            if (employee.email) setEmail(employee.email);
                          }}
                        >
                          <Text style={s.scopeRowText}>{fullName} · {identifier}</Text>
                          {selected && <Ionicons name="checkmark-circle" size={18} color={colors.primary} />}
                        </TouchableOpacity>
                      );
                    })}
                    {!employeeChoices.isLoading && !(employeeChoices.data || []).length && (
                      <Text style={s.muted}>Aucun employé actif enregistré dans cette entreprise.</Text>
                    )}
                  </ScrollView>
                </>
              )}

              <Button
                title="Créer"
                loading={createMutation.isPending}
                onPress={() => {
                  if ((role !== ROLES.EMPLOYE && !email.trim()) || motDePasse.length < 8) {
                    return Alert.alert('Erreur', 'E-mail et mot de passe (8 caractères min.) requis');
                  }
                  if (needsEntreprise && !entrepriseId) {
                    return Alert.alert('Erreur', 'Veuillez sélectionner une entreprise pour ce rôle');
                  }
                  if (role === ROLES.EMPLOYE && !employeId) {
                    return Alert.alert('Employé requis', 'Sélectionnez un employé déjà enregistré pour lier son compte.');
                  }
                  const selectedEmployee = (employeeChoices.data || []).find((employee) => String(employee.id) === String(employeId));
                  const employeeLogin = selectedEmployee
                    ? resolveEmployeeLoginEmail(selectedEmployee)
                    : null;
                  const loginEmail = role === ROLES.EMPLOYE
                    ? (employeeLogin?.loginEmail || email.trim())
                    : email.trim();
                  if (!loginEmail) return Alert.alert('Identifiant requis', 'Renseignez un e-mail, téléphone ou matricule pour cet employé.');
                  createMutation.mutate({
                    email: loginEmail,
                    password: motDePasse,
                    role,
                    entreprise_id: isSuperadminTarget ? undefined : entrepriseId || undefined,
                    ...(role === ROLES.EMPLOYE ? { employe_id: employeId } : {}),
                  });
                }}
              />
              <TouchableOpacity style={s.closeBtn} onPress={() => setModalCreate(false)}>
                <Text style={s.closeBtnText}>Annuler</Text>
              </TouchableOpacity>
              </ScrollView>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal Modification rôle / entreprise / mot de passe */}
      <Modal visible={!!editUser} animationType="slide" transparent onRequestClose={() => setEditUser(null)}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={s.modalBackdrop}>
            <View style={s.modalSheet}>
              {editUser && (
                <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 16 }}>
                  <Text style={s.modalTitle}>Modifier le compte</Text>
                  <Text style={[s.muted, { textAlign: 'center', marginBottom: 12 }]}>{editUser.email}</Text>

                  <Text style={s.label}>Rôle</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.horizList}>
                    {Object.entries(ROLE_LABELS)
                      .filter(([k]) => isSuperadmin || ![ROLES.SUPERADMIN, ROLES.TECHNICIEN].includes(k))
                      .map(([k, lbl]) => (
                      <TouchableOpacity
                        key={k}
                        style={[s.chip, editRole === k && s.chipActive]}
                        onPress={() => {
                          setEditRole(k);
                          if (k === ROLES.SUPERADMIN) setEditEntId(null);
                        }}
                      >
                        <Text style={[s.chipText, editRole === k && s.chipTextActive]}>{lbl}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>

                  {editRole !== ROLES.SUPERADMIN && (
                    <>
                      <Text style={[s.label, { marginTop: 4 }]}>Entreprise</Text>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.horizList}>
                        {(entreprises.data || []).map((ent) => {
                          const active = String(editEntId || '') === String(ent.id);
                          return (
                            <TouchableOpacity
                              key={ent.id}
                              style={[s.chip, active && s.chipActive]}
                              onPress={() => setEditEntId(active ? null : ent.id)}
                            >
                              <Text style={[s.chipText, active && s.chipTextActive]}>{ent.nom}</Text>
                            </TouchableOpacity>
                          );
                        })}
                      </ScrollView>
                    </>
                  )}

                  <Text style={[s.label, { marginTop: 4 }]}>Nouveau mot de passe (optionnel)</Text>
                  <TextInput
                    style={s.input}
                    placeholder="Laisser vide pour conserver (8 car. min.)"
                    placeholderTextColor={colors.textMuted}
                    secureTextEntry
                    value={editPassword}
                    onChangeText={setEditPassword}
                  />

                  <Button
                    title="Enregistrer"
                    loading={editUserMutation.isPending}
                    onPress={() => {
                      if (editPassword && editPassword.length < 8) {
                        return Alert.alert('Erreur', 'Le mot de passe doit contenir au moins 8 caractères');
                      }
                      if (['admin', 'rh', 'employe'].includes(editRole) && !editEntId) {
                        return Alert.alert('Erreur', 'Veuillez sélectionner une entreprise pour ce rôle');
                      }
                      editUserMutation.mutate({
                        id: editUser.id,
                        payload: {
                          role: editRole,
                          entreprise_id: editRole === ROLES.SUPERADMIN ? null : editEntId || null,
                          ...(editPassword ? { password: editPassword } : {}),
                        },
                      });
                    }}
                  />
                  <TouchableOpacity style={s.closeBtn} onPress={() => setEditUser(null)}>
                    <Text style={s.closeBtnText}>Annuler</Text>
                  </TouchableOpacity>
                </ScrollView>
              )}
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={!!permUser} animationType="slide" transparent onRequestClose={() => setPermUser(null)}>
        <View style={s.modalBackdrop}>
          <View style={s.modalSheet}>
            {permUser && (
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 16 }}>
                <Text style={s.modalTitle}>Permissions individuelles</Text>
                <Text style={[s.muted, { marginBottom: 10 }]}>
                  {permUser.email} ({ROLE_LABELS[permUser.role] || permUser.role})
                </Text>

                {overrideCount > 0 && !permLoading && (
                  <TouchableOpacity
                    style={s.resetAllBtn}
                    disabled={resetAllPermsMutation.isPending}
                    onPress={() => resetAllPermsMutation.mutate({ id: permUser.id, map: permMap })}
                  >
                    <Ionicons name="refresh" size={14} color={colors.warningText} />
                    <Text style={s.resetAllText}>
                      Tout aligner sur le rôle ({overrideCount})
                    </Text>
                  </TouchableOpacity>
                )}

                {permLoading ? (
                  <Loading />
                ) : (
                  Object.values(PERMISSIONS).map((code) => {
                    const entry = permMap[code] || { niveau: 0, source: 'role' };
                    const isOverride = entry.source === 'override';
                    return (
                      <View key={code} style={s.permRow}>
                        <View style={{ flex: 1, minWidth: 0, marginRight: 6 }}>
                          <Text style={s.permLabel}>{PERM_LABELS[code] || code}</Text>
                          <Text style={[s.sourceHint, isOverride && { color: colors.warning }]}>
                            {isOverride ? 'Surcharge' : 'Rôle'}
                          </Text>
                        </View>
                        <View style={[s.rowGap, { flexShrink: 0 }]}>
                          {isOverride && (
                            <TouchableOpacity
                              style={s.resetBtn}
                              onPress={() =>
                                resetPermMutation.mutate({ id: permUser.id, permission: code })
                              }
                            >
                              <Ionicons name="refresh" size={14} color={colors.textMuted} />
                            </TouchableOpacity>
                          )}
                          {[
                            [NIVEAU.AUCUN, '0'],
                            [NIVEAU.LECTURE, '1'],
                            [NIVEAU.ECRITURE, '2'],
                          ].map(([lvl, txt]) => (
                            <TouchableOpacity
                              key={lvl}
                              style={[s.lvlBtn, entry.niveau === lvl && s.chipActive]}
                              onPress={() =>
                                setPermMap((p) => ({
                                  ...p,
                                  [code]: { niveau: lvl, source: 'override' },
                                }))
                              }
                            >
                              <Text style={[s.chipText, entry.niveau === lvl && s.chipTextActive]}>
                                {txt}
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      </View>
                    );
                  })
                )}

                <Button
                  title="Enregistrer les droits"
                  loading={savePermsMutation.isPending}
                  disabled={permLoading}
                  style={{ marginTop: 16 }}
                  onPress={() =>
                    savePermsMutation.mutate({
                      id: permUser.id,
                      currentMap: permMap,
                      originalMap: initialPermMap,
                    })
                  }
                />
                <TouchableOpacity style={s.closeBtn} onPress={() => setPermUser(null)}>
                  <Text style={s.closeBtnText}>Fermer</Text>
                </TouchableOpacity>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      <Modal visible={!!scopeUser} animationType="slide" transparent onRequestClose={() => setScopeUser(null)}>
        <View style={s.modalBackdrop}>
          <View style={s.modalSheet}>
            {scopeUser && (
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 16 }}>
                <Text style={s.modalTitle}>
                  {scopeUser.role === ROLES.TECHNICIEN
                    ? 'Entreprises confiées'
                    : 'Sites autorisés (portée)'}
                </Text>
                <Text style={[s.muted, { marginBottom: 10 }]}>
                  {scopeUser.email} •{' '}
                  {scopeUser.role === ROLES.TECHNICIEN
                    ? 'Entreprises accessibles au technicien'
                    : "Aucun site = accès à toute l'entreprise"}
                </Text>

                {selectedScopeIds.length > 0 && (
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 }}>
                    <Text style={{ fontSize: 12, fontWeight: '600', color: colors.primary }}>
                      {selectedScopeIds.length} sélectionné(s)
                    </Text>
                    <TouchableOpacity onPress={() => setSelectedScopeIds([])}>
                      <Text style={{ fontSize: 12, color: colors.textMuted, textDecorationLine: 'underline' }}>
                        Tout décocher
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}

                {scopeLoading ? (
                  <Loading />
                ) : scopeUser.role === ROLES.TECHNICIEN ? (
                  (entreprises.data || []).length === 0 ? (
                    <EmptyState message="Aucune entreprise disponible" />
                  ) : (
                    (entreprises.data || []).map((ent) => {
                      const checked = selectedScopeIds.includes(String(ent.id));
                      return (
                        <TouchableOpacity
                          key={ent.id}
                          style={[s.scopeRow, checked && s.scopeRowActive]}
                          onPress={() => toggleScopeId(ent.id)}
                        >
                          <Text style={[s.scopeRowText, checked && { color: colors.primary }]}>
                            {checked ? '✓ ' : ''}
                            {ent.nom}
                          </Text>
                        </TouchableOpacity>
                      );
                    })
                  )
                ) : scopeSitesQuery.isLoading ? (
                  <Loading />
                ) : (scopeSitesQuery.data || []).length === 0 ? (
                  <EmptyState message="Aucun site actif pour cette entreprise" />
                ) : (
                  (scopeSitesQuery.data || []).map((st) => {
                    const checked = selectedScopeIds.includes(String(st.id));
                    return (
                      <TouchableOpacity
                        key={st.id}
                        style={[s.scopeRow, checked && s.scopeRowActive]}
                        onPress={() => toggleScopeId(st.id)}
                      >
                        <Text style={[s.scopeRowText, checked && { color: colors.primary }]}>
                          {checked ? '✓ ' : ''}
                          {st.nom}
                        </Text>
                      </TouchableOpacity>
                    );
                  })
                )}

                {scopeLoadError && (
                  <View
                    style={{
                      backgroundColor: colors.dangerSoft,
                      borderColor: colors.dangerBorder,
                      borderWidth: 1,
                      borderRadius: radius.sm,
                      padding: 10,
                      marginBottom: 10,
                    }}
                  >
                    <Text style={{ fontSize: 12, color: colors.dangerText, fontWeight: '600' }}>
                      Impossible de charger la portée actuelle depuis le serveur. Réessayez avant d&apos;enregistrer.
                    </Text>
                  </View>
                )}

                <Button
                  title="Enregistrer la portée"
                  loading={saveScopeMutation.isPending}
                  disabled={scopeLoading || (scopeLoadError && selectedScopeIds.length === 0)}
                  style={{ marginTop: 14 }}
                  onPress={() =>
                    saveScopeMutation.mutate({
                      userObj: scopeUser,
                      ids: selectedScopeIds,
                    })
                  }
                />
                <TouchableOpacity style={s.closeBtn} onPress={() => setScopeUser(null)}>
                  <Text style={s.closeBtnText}>Fermer</Text>
                </TouchableOpacity>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const makeSForTheme = () => StyleSheet.create({
  container: { flex: 1, padding: spacing.md, backgroundColor: colors.background },
  topRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: radius.sm,
  },
  addBtnText: { color: '#fff', fontWeight: '600', fontSize: 13 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  email: { fontSize: 15, fontWeight: '700', color: colors.text },
  muted: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  actionBtn: {
    flexGrow: 1,
    minWidth: '28%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  actionText: { fontSize: 12, fontWeight: '600', color: colors.text },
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
  input: {
    backgroundColor: colors.surfaceMuted,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 10,
    marginBottom: 8,
  },
  label: { fontSize: 13, fontWeight: '700', color: colors.textMuted, marginBottom: 6 },
  horizList: { marginBottom: 10, flexGrow: 0 },
  rowGap: { flexDirection: 'row', gap: 5, alignItems: 'center' },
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
  resetAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    backgroundColor: colors.warningSoft,
    marginBottom: 10,
  },
  resetAllText: { fontSize: 12, fontWeight: '700', color: colors.warningText },
  permRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  permLabel: { fontSize: 13, fontWeight: '600', color: colors.text },
  sourceHint: { fontSize: 11, color: colors.textMuted },
  resetBtn: {
    padding: 6,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  lvlBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  closeBtn: { padding: 14, alignItems: 'center' },
  closeBtnText: { color: colors.danger, fontSize: 15, fontWeight: '700' },
  scopeRow: {
    padding: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    marginBottom: 8,
  },
  scopeRowActive: {
    borderColor: colors.primary,
    backgroundColor: colors.accentSurface,
  },
  scopeRowText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  subdivBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 8,
    paddingVertical: 6,
    marginBottom: 10,
    gap: 8,
  },
  subdivLeft: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  subdivBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
  },
  subdivBtnActive: {
    borderColor: colors.primary,
    backgroundColor: colors.accentSurface,
  },
  subdivBtnText: { fontSize: 12, fontWeight: '700', color: colors.text },
  collapseAllBtn: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
  },
  collapseAllText: { fontSize: 11, fontWeight: '700', color: colors.textMuted },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderLeftWidth: 4,
    borderRadius: radius.md,
    paddingHorizontal: 11,
    paddingVertical: 9,
    marginTop: 6,
    marginBottom: 8,
  },
  sectionHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  sectionHeaderRight: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0 },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: colors.text },
  sectionSubtitle: { fontSize: 11, color: colors.textMuted, marginTop: 1 },
  sectionCountBadge: {
    backgroundColor: colors.accentSurface,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  sectionCountText: { fontSize: 12, fontWeight: '700', color: colors.primary },
  sectionCardWrap: {
    paddingLeft: 8,
    borderLeftWidth: 2,
    borderLeftColor: colors.border,
  },
  empSubHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginLeft: 8,
    marginBottom: 8,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
  },
  empSubTitle: { fontSize: 12, fontWeight: '700', color: colors.text },
  empSubAction: { fontSize: 12, fontWeight: '700', color: colors.primary },
  rolePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  rolePillText: { fontSize: 11, fontWeight: '700' },
});
