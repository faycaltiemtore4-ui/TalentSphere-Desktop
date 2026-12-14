import React, { useState, useMemo } from 'react';
import {
  ScrollView,
  Text,
  TouchableOpacity,
  StyleSheet,
  View,
  Modal,
  TextInput,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Switch,
} from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../../hooks/useAuth';
import { useScope } from '../../../hooks/useScope';
import { useEntreprises } from '../../entreprises/hooks';
import { pointeusesApi } from '../../pointeuses/api';
import client from '../../../services/http/client';
import { ROLES, ROLE_LABELS } from '../../../config/roles';
import { PERMISSIONS, NIVEAU } from '../../../config/permissions';
import { MODULE_REGISTRY } from '../../../modules/registry';
import Card from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import Button from '../../../components/ui/Button';
import { colors } from '../../../theme/colors';
import { useTheme, useThemeStyles } from '../../../theme/useThemeStyles';
import { spacing, radius } from '../../../theme/spacing';
import AsyncStorage from '@react-native-async-storage/async-storage';
import EmployeeConsentModal from '../../../components/EmployeeConsentModal';
import PrivacyPolicyModal from '../../../components/PrivacyPolicyModal';
import { fetchEmployeeConsent } from '../../../utils/complianceStore';

const PERM_LABELS = {
  [PERMISSIONS.CREER_SITES]: 'Créer des sites',
  [PERMISSIONS.CREER_ENTREPRISE]: 'Créer des entreprises',
  [PERMISSIONS.GERER_ENTREPRISES]: 'Voir / gérer les entreprises',
  [PERMISSIONS.GERER_MODULES]: 'Gérer les licences & modules',
  [PERMISSIONS.GERER_UTILISATEURS]: 'Gérer les utilisateurs',
  [PERMISSIONS.CREER_COMPTES]: 'Créer des comptes',
  [PERMISSIONS.GERER_SITES]: 'Gérer les sites',
  [PERMISSIONS.GERER_DEPARTEMENTS]: 'Gérer les départements',
  [PERMISSIONS.GERER_EMPLOYES]: 'Gérer les employés',
  [PERMISSIONS.GERER_HORAIRES]: 'Gérer les horaires',
  [PERMISSIONS.GERER_JOURS_FERIES]: 'Gérer les jours fériés',
  [PERMISSIONS.GENERER_BIOS]: 'Générer codes BIOS / équipements',
  [PERMISSIONS.VOIR_POINTEUSES]: 'Voir les pointeuses',
  [PERMISSIONS.GERER_POINTEUSES]: 'Gérer les pointeuses',
  [PERMISSIONS.VOIR_POINTAGES]: 'Voir les pointages',
  [PERMISSIONS.VOIR_PRESENCES]: 'Voir les présences & rapports',
  [PERMISSIONS.GERER_PRESENCES]: 'Justifier / recalculer les présences',
};

export default function MoreScreen({ onOpenNotifications, onReopenGuide }) {
  s = useThemeStyles(makeSForTheme);

  const qc = useQueryClient();
  const { user, permissions = {}, modules = [], scope = {}, logout, refreshProfile } = useAuth();
  const { theme, setTheme } = useTheme();
  const employeeSelf = user?.role === ROLES.EMPLOYE;
  const { isGlobal, portee, siteIds, entrepriseIds } = useScope();

  const [pwdOpen, setPwdOpen] = useState(false);
  const [oldPwd, setOldPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [showOld, setShowOld] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [savingPwd, setSavingPwd] = useState(false);

  const [accessOpen, setAccessOpen] = useState(false);
  const [refreshingProfile, setRefreshingProfile] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const [consentOpen, setConsentOpen] = useState(false);
  const [consentRecord, setConsentRecord] = useState(null);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [deleteReqOpen, setDeleteReqOpen] = useState(false);
  const [deleteReason, setDeleteReason] = useState('');
  const [sendingDeleteReq, setSendingDeleteReq] = useState(false);

  React.useEffect(() => {
    if (!employeeSelf) return;
    fetchEmployeeConsent(user).then((res) => {
      if (res) setConsentRecord(res);
    });
  }, [employeeSelf, user]);

  const entreprises = useEntreprises();
  const sitesQuery = useQuery({
    queryKey: ['compte-sites', user?.entreprise_id || 'none'],
    queryFn: async () => {
      try {
        return await pointeusesApi.sitesForEntreprise(user?.entreprise_id);
      } catch {
        return [];
      }
    },
    enabled: Boolean(user?.entreprise_id && portee === 'sites' && siteIds?.length > 0),
    retry: false,
  });

  const entMap = useMemo(
    () => Object.fromEntries((entreprises.data || []).map((e) => [String(e.id), e.nom])),
    [entreprises.data]
  );

  const siteMap = useMemo(
    () => Object.fromEntries((sitesQuery.data || []).map((s) => [String(s.id), s.nom])),
    [sitesQuery.data]
  );

  const entLabel = useMemo(() => {
    if (isGlobal) return 'Toutes les entreprises';
    if (user?.role === ROLES.TECHNICIEN) {
      const rawList = scope.entreprises || entrepriseIds || [];
      if (rawList.length === 0) return 'Aucune entreprise confiée';
      const names = rawList
        .map((item) => (typeof item === 'object' ? item.nom : entMap[String(item)]))
        .filter(Boolean);
      return names.length > 0 ? names.join(', ') : `${rawList.length} entreprise(s) confiée(s)`;
    }
    return (
      user?.entreprise_nom ||
      entMap[String(user?.entreprise_id)] ||
      (user?.entreprise_id ? `Entreprise #${user.entreprise_id}` : 'Entreprise rattachée')
    );
  }, [isGlobal, user, scope.entreprises, entrepriseIds, entMap]);

  const perimetreDetail = useMemo(() => {
    if (isGlobal) return 'Accès global plateforme';
    if (user?.role === ROLES.TECHNICIEN) return `${(entrepriseIds || []).length} entreprise(s) confiée(s)`;
    if (portee === 'sites') {
      const rawSites = scope.sites || siteIds || [];
      const names = rawSites
        .map((item) => (typeof item === 'object' ? item.nom : siteMap[String(item)]))
        .filter(Boolean);
      return names.length > 0 ? names.join(', ') : `${rawSites.length} site(s) autorisé(s)`;
    }
    return 'Toute votre entreprise';
  }, [isGlobal, user?.role, entrepriseIds, portee, scope.sites, siteIds, siteMap]);

  const grantedPermissions = useMemo(
    () =>
      Object.entries(PERM_LABELS).map(([key, label]) => ({
        key,
        label,
        level: isGlobal ? NIVEAU.ECRITURE : Number(permissions?.[key] || 0),
      })),
    [permissions, isGlobal]
  );

  const activePermissionCount = grantedPermissions.filter((p) => p.level > 0).length;

  const activeModulesMeta = useMemo(() => {
    if (isGlobal) return MODULE_REGISTRY;
    const set = new Set(Array.isArray(modules) ? modules : []);
    return MODULE_REGISTRY.filter((m) => set.has(m.code));
  }, [isGlobal, modules]);

  const handleRefreshAccess = async () => {
    setRefreshingProfile(true);
    try {
      await refreshProfile?.();
      await qc.invalidateQueries();
      Alert.alert('Succès', 'Profil, portée et permissions actualisés.');
    } catch (e) {
      Alert.alert('Erreur', e.message || 'Impossible d’actualiser le profil');
    } finally {
      setRefreshingProfile(false);
    }
  };

  const handleClearCache = async () => {
    setClearingCache(true);
    try {
      qc.clear();
      await refreshProfile?.();
      Alert.alert('Succès', 'Cache local vidé et session resynchronisée.');
    } catch (e) {
      Alert.alert('Erreur', e.message || 'Erreur lors de la resynchronisation');
    } finally {
      setClearingCache(false);
    }
  };

  const handleChangePassword = async () => {
    if (!oldPwd || !newPwd) {
      return Alert.alert('Erreur', 'Ancien et nouveau mot de passe requis');
    }
    if (newPwd.length < 8) {
      return Alert.alert('Erreur', 'Le nouveau mot de passe doit contenir au moins 8 caractères');
    }
    if (newPwd !== confirmPwd) {
      return Alert.alert('Erreur', 'Les mots de passe ne correspondent pas');
    }
    setSavingPwd(true);
    try {
      await client.put('/api/auth/change-password', {
        old_password: oldPwd,
        new_password: newPwd,
      });
      setPwdOpen(false);
      setOldPwd('');
      setNewPwd('');
      setConfirmPwd('');
      setShowOld(false);
      setShowNew(false);
      setShowConfirm(false);
      Alert.alert('Succès', 'Mot de passe mis à jour');
    } catch (err) {
      Alert.alert('Erreur', err.message || 'Impossible de changer le mot de passe');
    } finally {
      setSavingPwd(false);
    }
  };

  const handleRequestAccountDeletion = async () => {
    setSendingDeleteReq(true);
    try {
      await client.post('/api/auth/delete-account-request', {
        raison: deleteReason.trim() || 'Demande depuis l’application mobile',
      });
      setDeleteReqOpen(false);
      setDeleteReason('');
      Alert.alert(
        'Demande envoyée',
        'Votre demande de suppression de compte a été transmise à l’administration et aux RH.'
      );
    } catch (err) {
      await AsyncStorage.setItem(
        'talentsphere_delete_account_req',
        JSON.stringify({
          user_id: user?.id || null,
          email: user?.email || '',
          raison: deleteReason.trim(),
          requested_at: new Date().toISOString(),
        })
      ).catch(() => {});
      setDeleteReqOpen(false);
      setDeleteReason('');
      if (err?.status === 404 || err?.status === 405 || !err?.status) {
        Alert.alert(
          'Demande enregistrée',
          'Votre demande a été enregistrée. Veuillez prévenir votre responsable RH pour finaliser la suppression.'
        );
      } else {
        Alert.alert('Erreur', err?.message || 'Impossible d’envoyer la demande.');
      }
    } finally {
      setSendingDeleteReq(false);
    }
  };

  const confirmLogout = () => {
    Alert.alert('Déconnexion', 'Voulez-vous vraiment vous déconnecter ?', [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Se déconnecter', style: 'destructive', onPress: () => logout({ remote: true }) },
    ]);
  };

  const serverUrl = client?.defaults?.baseURL || 'Serveur configuré';
  const pwdLenOk = newPwd.length >= 8;
  const pwdMatchOk = confirmPwd.length > 0 && newPwd === confirmPwd;

  return (
    <ScrollView style={s.container} contentContainerStyle={{ paddingBottom: 32 }}>
      <Card>
        <View style={s.profileHeader}>
          <View style={{ flex: 1, minWidth: 0, marginRight: 8 }}>
            <Text style={s.label}>Connecté en tant que</Text>
            <Text style={s.value}>
              {employeeSelf
                ? [user?.employe_prenom, user?.employe_nom].filter(Boolean).join(' ') || 'Mon espace employé'
                : user?.email}
            </Text>
          </View>
          {!employeeSelf && (
            <TouchableOpacity
              style={s.refreshBtn}
              onPress={handleRefreshAccess}
              disabled={refreshingProfile}
            >
              {refreshingProfile ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Ionicons name="refresh" size={14} color={colors.primary} />
              )}
              <Text style={s.refreshBtnText}>Actualiser</Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={s.metaRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.label}>{employeeSelf ? 'Poste' : 'Rôle'}</Text>
            <Text style={s.metaVal}>
              {employeeSelf
                ? user?.employe_poste || 'Poste non renseigné'
                : ROLE_LABELS[user?.role] || user?.role}
            </Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.label}>Entreprise</Text>
            <Text style={s.metaVal}>{entLabel}</Text>
          </View>
        </View>
        {employeeSelf && (
          <View style={{ marginTop: 10 }}>
            <Text style={s.label}>Site</Text>
            <Text style={s.metaVal}>{user?.employe_site_nom || 'Aucun site affecté'}</Text>
          </View>
        )}
        {!employeeSelf && <View style={{ marginTop: 10 }}>
          <Text style={s.label}>Périmètre</Text>
          <Text style={s.metaVal}>{perimetreDetail}</Text>
        </View>}
      </Card>

      <Card style={s.menuCard}>
        <View style={s.row}>
          <View style={s.leftRow}>
            <Ionicons name={theme === 'dark' ? 'moon-outline' : 'sunny-outline'} size={18} color={colors.primary} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.item}>Apparence</Text>
              <Text style={s.subMuted}>{theme === 'dark' ? 'Mode sombre' : 'Mode clair'}</Text>
            </View>
          </View>
          <Switch
            value={theme === 'dark'}
            onValueChange={(enabled) => setTheme(enabled ? 'dark' : 'light')}
            trackColor={{ false: colors.border, true: colors.primary }}
            thumbColor={colors.card}
            accessibilityLabel="Activer le mode sombre"
          />
        </View>
      </Card>

      {!employeeSelf && <Card style={s.menuCard}>
        <TouchableOpacity style={s.row} onPress={() => setAccessOpen((v) => !v)}>
          <View style={s.leftRow}>
            <Ionicons name="shield-checkmark-outline" size={18} color={colors.primary} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.item}>Mes modules & permissions</Text>
              <Text style={s.subMuted}>
                {activeModulesMeta.length} module(s) • {activePermissionCount} droit(s)
              </Text>
            </View>
          </View>
          <Ionicons
            name={accessOpen ? 'chevron-down' : 'chevron-forward'}
            size={18}
            color={colors.textMuted}
          />
        </TouchableOpacity>

        {accessOpen && (
          <View style={s.accessBody}>
            <Text style={s.sectionMini}>Modules actifs</Text>
            <View style={s.badgeWrap}>
              {activeModulesMeta.length === 0 ? (
                <Text style={s.subMuted}>Aucun module actif</Text>
              ) : (
                activeModulesMeta.map((m) => <Badge key={m.code} label={m.label} tone="info" />)
              )}
            </View>

            <Text style={[s.sectionMini, { marginTop: 10 }]}>Permissions effectives</Text>
            {grantedPermissions.map((p) => (
              <View key={p.key} style={s.permRow}>
                <Text
                  style={[s.permLabel, p.level === 0 && { color: colors.textMuted }]}
                  numberOfLines={1}
                >
                  {p.label}
                </Text>
                <Badge
                  label={
                    p.level === NIVEAU.ECRITURE
                      ? 'Écriture'
                      : p.level === NIVEAU.LECTURE
                        ? 'Lecture'
                        : 'Aucun'
                  }
                  tone={
                    p.level === NIVEAU.ECRITURE
                      ? 'success'
                      : p.level === NIVEAU.LECTURE
                        ? 'info'
                        : 'neutral'
                  }
                />
              </View>
            ))}
          </View>
        )}
      </Card>}

      {!employeeSelf && onOpenNotifications && (
        <TouchableOpacity onPress={onOpenNotifications}>
          <Card style={s.menuCard}>
            <View style={s.row}>
              <View style={s.leftRow}>
                <Ionicons name="notifications-outline" size={18} color={colors.primary} />
                <Text style={s.item}>Notifications & Alertes</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </View>
          </Card>
        </TouchableOpacity>
      )}

      {!employeeSelf && onReopenGuide && user?.role !== ROLES.SUPERADMIN && (
        <TouchableOpacity onPress={onReopenGuide}>
          <Card style={s.menuCard}>
            <View style={s.row}>
              <View style={s.leftRow}>
                <Ionicons name="compass-outline" size={18} color={colors.primary} />
                <Text style={s.item}>Revoir le guide de prise en main</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </View>
          </Card>
        </TouchableOpacity>
      )}

      {employeeSelf && (
        <TouchableOpacity onPress={() => setConsentOpen(true)}>
          <Card style={s.menuCard}>
            <View style={s.row}>
              <View style={s.leftRow}>
                <Ionicons
                  name="document-text-outline"
                  size={18}
                  color={consentRecord ? colors.success : colors.warning}
                />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.item}>Consentement & Signature</Text>
                  <Text style={s.subMuted}>
                    {consentRecord?.signed_at
                      ? `Signé le ${new Date(consentRecord.signed_at).toLocaleDateString('fr-FR')}`
                      : 'À lire et signer électroniquement'}
                  </Text>
                </View>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Badge
                  label={consentRecord ? 'Signé' : 'À signer'}
                  tone={consentRecord ? 'success' : 'warning'}
                />
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </View>
            </View>
          </Card>
        </TouchableOpacity>
      )}

      <TouchableOpacity onPress={() => setPwdOpen(true)}>
        <Card style={s.menuCard}>
          <View style={s.row}>
            <View style={s.leftRow}>
              <Ionicons name="key-outline" size={18} color={colors.textMuted} />
              <Text style={s.item}>Changer mon mot de passe</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </View>
        </Card>
      </TouchableOpacity>

      <TouchableOpacity onPress={() => setPrivacyOpen(true)}>
        <Card style={s.menuCard}>
          <View style={s.row}>
            <View style={s.leftRow}>
              <Ionicons name="shield-checkmark-outline" size={18} color={colors.primary} />
              <Text style={s.item}>Confidentialité &amp; données</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </View>
        </Card>
      </TouchableOpacity>

      {user?.role !== ROLES.SUPERADMIN && (
        <TouchableOpacity onPress={() => setDeleteReqOpen(true)}>
          <Card style={s.menuCard}>
            <View style={s.row}>
              <View style={s.leftRow}>
                <Ionicons name="person-remove-outline" size={18} color={colors.danger} />
                <Text style={[s.item, { color: colors.dangerText }]}>
                  Demander la suppression de mon compte
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </View>
          </Card>
        </TouchableOpacity>
      )}

      {!employeeSelf && <Card style={s.menuCard}>
        <Text style={s.maintTitle}>Maintenance & session</Text>
        <Text style={s.subMuted} numberOfLines={2}>
          Serveur : {serverUrl}
        </Text>
        <Text style={[s.subMuted, { marginBottom: 10 }]}>Version application : 1.0.0</Text>
        <TouchableOpacity
          style={s.cacheBtn}
          onPress={handleClearCache}
          disabled={clearingCache}
        >
          <Ionicons name="trash-outline" size={15} color={colors.text} />
          <Text style={s.cacheBtnText}>
            {clearingCache ? 'Resynchronisation...' : 'Vider le cache local et resynchroniser'}
          </Text>
        </TouchableOpacity>
      </Card>}

      <Button
        title="Se déconnecter"
        variant="danger"
        onPress={confirmLogout}
        style={{ marginTop: spacing.md, marginBottom: spacing.xl }}
      />

      <Modal visible={pwdOpen} animationType="slide" transparent onRequestClose={() => setPwdOpen(false)}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={s.modalBackdrop}>
            <View style={s.modalSheet}>
              <ScrollView keyboardShouldPersistTaps="handled">
                <Text style={s.modalTitle}>Changer mon mot de passe</Text>

                <View style={s.pwdWrap}>
                  <TextInput
                    style={s.pwdInput}
                    placeholder="Ancien mot de passe *"
                    placeholderTextColor={colors.textMuted}
                    secureTextEntry={!showOld}
                    value={oldPwd}
                    onChangeText={setOldPwd}
                  />
                  <TouchableOpacity style={s.eyeBtn} onPress={() => setShowOld((v) => !v)}>
                    <Ionicons name={showOld ? 'eye-off-outline' : 'eye-outline'} size={18} color={colors.textMuted} />
                  </TouchableOpacity>
                </View>

                <View style={s.pwdWrap}>
                  <TextInput
                    style={s.pwdInput}
                    placeholder="Nouveau mot de passe * (8 caractères min.)"
                    placeholderTextColor={colors.textMuted}
                    secureTextEntry={!showNew}
                    value={newPwd}
                    onChangeText={setNewPwd}
                  />
                  <TouchableOpacity style={s.eyeBtn} onPress={() => setShowNew((v) => !v)}>
                    <Ionicons name={showNew ? 'eye-off-outline' : 'eye-outline'} size={18} color={colors.textMuted} />
                  </TouchableOpacity>
                </View>

                <View style={s.pwdWrap}>
                  <TextInput
                    style={s.pwdInput}
                    placeholder="Confirmer le nouveau mot de passe *"
                    placeholderTextColor={colors.textMuted}
                    secureTextEntry={!showConfirm}
                    value={confirmPwd}
                    onChangeText={setConfirmPwd}
                  />
                  <TouchableOpacity style={s.eyeBtn} onPress={() => setShowConfirm((v) => !v)}>
                    <Ionicons name={showConfirm ? 'eye-off-outline' : 'eye-outline'} size={18} color={colors.textMuted} />
                  </TouchableOpacity>
                </View>

                <View style={s.checksRow}>
                  <Text style={[s.checkText, pwdLenOk && { color: colors.successText }]}>
                    ✓ 8 caractères min.
                  </Text>
                  <Text style={[s.checkText, pwdMatchOk && { color: colors.successText }]}>
                    ✓ Correspondance
                  </Text>
                </View>

                <Button
                  title="Mettre à jour"
                  loading={savingPwd}
                  onPress={handleChangePassword}
                />
                <TouchableOpacity style={s.closeBtn} onPress={() => setPwdOpen(false)}>
                  <Text style={s.closeBtnText}>Annuler</Text>
                </TouchableOpacity>
              </ScrollView>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <EmployeeConsentModal
        visible={consentOpen}
        user={user}
        entLabel={entLabel}
        onClose={() => setConsentOpen(false)}
        onSigned={(saved) => setConsentRecord(saved)}
      />

      <PrivacyPolicyModal visible={privacyOpen} onClose={() => setPrivacyOpen(false)} />

      <Modal
        visible={deleteReqOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setDeleteReqOpen(false)}
      >
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={s.modalBackdrop}>
            <View style={s.modalSheet}>
              <Text style={[s.modalTitle, { color: colors.danger }]}>
                Demander la suppression du compte
              </Text>
              <Text style={[s.subMuted, { marginBottom: 12, lineHeight: 18 }]}>
                Votre demande d&apos;effacement de compte sera transmise à l&apos;administration de votre entreprise et au support.
              </Text>
              <TextInput
                style={[s.pwdWrap, { padding: 12, minHeight: 82, textAlignVertical: 'top', color: colors.text }]}
                placeholder="Motif éventuel (départ, retrait du consentement...)"
                placeholderTextColor={colors.textMuted}
                multiline
                value={deleteReason}
                onChangeText={setDeleteReason}
              />
              <Button
                title="Confirmer la demande"
                variant="danger"
                loading={sendingDeleteReq}
                onPress={handleRequestAccountDeletion}
              />
              <TouchableOpacity style={s.closeBtn} onPress={() => setDeleteReqOpen(false)}>
                <Text style={[s.closeBtnText, { color: colors.textMuted }]}>Annuler</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </ScrollView>
  );
}

const makeSForTheme = () => StyleSheet.create({
  container: { flex: 1, padding: spacing.md, backgroundColor: colors.background },
  profileHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 5,
    backgroundColor: colors.card,
  },
  refreshBtnText: { fontSize: 12, fontWeight: '600', color: colors.primary },
  label: { color: colors.textMuted, fontSize: 12 },
  value: { fontSize: 16, fontWeight: '700', color: colors.text, marginTop: 2 },
  metaRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  metaVal: { fontSize: 14, fontWeight: '600', color: colors.text, marginTop: 2 },
  menuCard: { marginBottom: 10 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  leftRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0, marginRight: 8 },
  item: { fontSize: 15, fontWeight: '600', color: colors.text, flexShrink: 1 },
  subMuted: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  accessBody: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  sectionMini: { fontSize: 12, fontWeight: '700', color: colors.textMuted, marginBottom: 6 },
  badgeWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  permRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: 8,
  },
  permLabel: { fontSize: 12.5, color: colors.text, flex: 1, minWidth: 0 },
  maintTitle: { fontSize: 14, fontWeight: '700', color: colors.text, marginBottom: 4 },
  cacheBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
  },
  cacheBtnText: { fontSize: 13, fontWeight: '600', color: colors.text },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  modalSheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: Platform.OS === 'android' ? 28 : 20,
    maxHeight: '90%',
  },
  modalTitle: { fontSize: 19, fontWeight: '700', color: colors.primary, marginBottom: 14, textAlign: 'center' },
  pwdWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    marginBottom: 10,
    paddingRight: 8,
  },
  pwdInput: { flex: 1, padding: 12, fontSize: 14, color: colors.text },
  eyeBtn: { padding: 6 },
  checksRow: { flexDirection: 'row', gap: 14, marginBottom: 12 },
  checkText: { fontSize: 12, color: colors.textMuted, fontWeight: '600' },
  closeBtn: { padding: 14, alignItems: 'center' },
  closeBtnText: { color: colors.danger, fontSize: 15, fontWeight: '700' },
});
let s = makeSForTheme();
