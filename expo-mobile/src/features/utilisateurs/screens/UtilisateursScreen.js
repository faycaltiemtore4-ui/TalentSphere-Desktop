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

export default function UtilisateursScreen() {
  s = useThemeStyles(makeSForTheme);

  const qc = useQueryClient();
  const ctx = useAuth();
  const canCreateUser = isAllowed(ACCESS.creerUtilisateur, ctx);
  const canWriteUsers = usePermission(PERMISSIONS.GERER_UTILISATEURS, NIVEAU.ECRITURE);
  const isSuperadmin = ctx.user?.role === ROLES.SUPERADMIN;

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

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
      for (const [permission, entry] of updates) {
        await utilisateursApi.setPermission(id, permission, Number(entry.niveau));
      }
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
      // keep inlineIds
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

  const list = users.data || [];
  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return list.filter((u) => {
      if (q && !`${u.email || ''} ${u.entreprise_nom || ''}`.toLowerCase().includes(q)) return false;
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      const isDesactive = u.statut === 'desactive';
      if (statusFilter === 'actif' && isDesactive) return false;
      if (statusFilter === 'desactive' && !isDesactive) return false;
      return true;
    });
  }, [list, search, roleFilter, statusFilter]);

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
        placeholder="Rechercher par e-mail ou entreprise..."
        placeholderTextColor={colors.textMuted}
        autoCapitalize="none"
        value={search}
        onChangeText={setSearch}
      />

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
          return (
            <TouchableOpacity
              key={`rl-${k}`}
              style={[s.chip, active && s.chipActive]}
              onPress={() => setRoleFilter(k)}
            >
              <Text style={[s.chipText, active && s.chipTextActive]}>{lbl}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <FlatList
        data={filteredUsers}
        keyExtractor={(u) => String(u.id)}
        contentContainerStyle={{ paddingBottom: 32 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={users.isRefetching} onRefresh={users.refetch} />}
        ListEmptyComponent={<EmptyState message="Aucun utilisateur" />}
        renderItem={({ item: u }) => {
          const isDesactive = u.statut === 'desactive';
          const isSelf = String(u.id) === String(ctx.user?.id);
          const canManageScope =
            canWriteUsers &&
            ((u.role === ROLES.TECHNICIEN && isSuperadmin) ||
              (['admin', 'rh', 'employe'].includes(u.role) && Boolean(u.entreprise_id)));

          return (
            <Card>
              <View style={s.cardHeader}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.email}>{u.email}</Text>
                  <Text style={s.muted}>
                    {ROLE_LABELS[u.role] || u.role}
                    {u.entreprise_nom ? ` • ${u.entreprise_nom}` : ''}
                    {['admin', 'rh', 'employe'].includes(u.role)
                      ? ` • ${u.portee === 'sites' ? 'Portée : sites' : 'Portée : entreprise'}`
                      : ''}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 4, flexShrink: 0 }}>
                  <Badge label={ROLE_LABELS[u.role] || u.role} tone="neutral" />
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
                        toggleStatutMutation.mutate({
                          id: u.id,
                          statut: isDesactive ? 'actif' : 'desactive',
                        })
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
                {Object.entries(ROLE_LABELS).map(([k, lbl]) => (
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
                    {Object.entries(ROLE_LABELS).map(([k, lbl]) => (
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

                <Button
                  title="Enregistrer la portée"
                  loading={saveScopeMutation.isPending}
                  disabled={scopeLoading}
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
});
let s = makeSForTheme();
