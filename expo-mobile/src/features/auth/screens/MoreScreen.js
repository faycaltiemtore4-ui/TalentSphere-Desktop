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
import { useI18n } from '../../../context/I18nContext';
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
  const s = useThemeStyles(makeSForTheme);

  const qc = useQueryClient();
  const { user, permissions = {}, modules = [], scope = {}, logout, refreshProfile } = useAuth();
  const { theme, setTheme } = useTheme();
  const { lang, setLang, t, languages } = useI18n();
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
      setDeleteReqOpen(false);
      if (err?.status === 404 || err?.status === 405 || !err?.status) {
        Alert.alert(
          'Service indisponible',
          'La demande automatique n’est pas disponible sur le serveur. Veuillez contacter directement votre responsable RH ou l’administrateur.'
        );
      } else {
        Alert.alert('Erreur', err?.message || 'Impossible d’envoyer la demande.');
      }
    } finally {
      setSendingDeleteReq(false);
    }
  };

  const confirmLogout = () => {
    Alert.alert(t('more.logoutTitle'), t('more.logoutConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('more.logout'), style: 'destructive', onPress: () => logout({ remote: true }) },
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
            <Text style={s.label}>{t('more.connectedAs')}</Text>
            <Text style={s.value}>
              {employeeSelf
                ? [user?.employe_prenom, user?.employe_nom].filter(Boolean).join(' ') || t('more.empSpace')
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
              <Text style={s.refreshBtnText}>{t('more.refreshShort')}</Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={s.metaRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.label}>{employeeSelf ? t('more.post') : t('more.role')}</Text>
            <Text style={s.metaVal}>
              {employeeSelf
                ? user?.employe_poste || t('more.postUnset')
                : ROLE_LABELS[user?.role] || user?.role}
            </Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.label}>{t('more.enterprise')}</Text>
            <Text style={s.metaVal}>{entLabel}</Text>
          </View>
        </View>
        {employeeSelf && (
          <View style={{ marginTop: 10 }}>
            <Text style={s.label}>{t('more.site')}</Text>
            <Text style={s.metaVal}>{user?.employe_site_nom || t('more.noSite')}</Text>
          </View>
        )}
        {!employeeSelf && <View style={{ marginTop: 10 }}>
          <Text style={s.label}>{t('more.scope')}</Text>
          <Text style={s.metaVal}>{perimetreDetail}</Text>
        </View>}
      </Card>

      <Card style={s.menuCard}>
        <View style={s.row}>
          <View style={s.leftRow}>
            <Ionicons name="language-outline" size={18} color={colors.primary} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.item}>{t('more.languageTitle')}</Text>
              <Text style={s.subMuted}>{t('more.languageSub')}</Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {languages.map((item) => {
              const active = lang === item.code;
              return (
                <TouchableOpacity
                  key={item.code}
                  onPress={() => setLang(item.code)}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: active ? colors.primary : colors.border,
                    backgroundColor: active ? colors.accentSurface : colors.surfaceMuted,
                  }}
                >
                  <Text style={{ fontSize: 12, fontWeight: '700', color: active ? colors.primary : colors.text }}>
                    {item.short}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </Card>

      <Card style={s.menuCard}>
        <View style={s.row}>
          <View style={s.leftRow}>
            <Ionicons name={theme === 'dark' ? 'moon-outline' : 'sunny-outline'} size={18} color={colors.primary} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.item}>{t('more.appearance')}</Text>
              <Text style={s.subMuted}>{theme === 'dark' ? t('more.darkActive') : t('more.lightActive')}</Text>
            </View>
          </View>
          <Switch
            value={theme === 'dark'}
            onValueChange={(enabled) => setTheme(enabled ? 'dark' : 'light')}
            trackColor={{ false: colors.border, true: colors.primary }}
            thumbColor={colors.card}
            accessibilityLabel={t('more.appearance')}
          />
        </View>
      </Card>

      {!employeeSelf && <Card style={s.menuCard}>
        <TouchableOpacity style={s.row} onPress={() => setAccessOpen((v) => !v)}>
          <View style={s.leftRow}>
            <Ionicons name="shield-checkmark-outline" size={18} color={colors.primary} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.item}>{t('more.modulesPerms')}</Text>
              <Text style={s.subMuted}>
                {activeModulesMeta.length} module(s) • {activePermissionCount} permission(s)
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
            <Text style={s.sectionMini}>{t('more.activeModules')}</Text>
            <View style={s.badgeWrap}>
              {activeModulesMeta.length === 0 ? (
                <Text style={s.subMuted}>{t('more.noActiveModules')}</Text>
              ) : (
                activeModulesMeta.map((m) => <Badge key={m.code} label={m.label} tone="info" />)
              )}
            </View>

            <Text style={[s.sectionMini, { marginTop: 10 }]}>{t('more.permissions')}</Text>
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
                      ? t('more.write')
                      : p.level === NIVEAU.LECTURE
                        ? t('more.read')
                        : t('more.none')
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
                <Text style={s.item}>{t('more.notifications')}</Text>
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
                <Text style={s.item}>{t('more.reopenGuide')}</Text>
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
                  <Text style={s.item}>{t('more.consentSignature')}</Text>
                  <Text style={s.subMuted}>
                    {consentRecord?.signed_at
                      ? `${t('more.signedOn')} ${new Date(consentRecord.signed_at).toLocaleDateString(lang === 'en' ? 'en-US' : 'fr-FR')}`
                      : t('more.toSignHint')}
                  </Text>
                </View>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Badge
                  label={consentRecord ? t('more.signed') : t('more.toSign')}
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
              <Text style={s.item}>{t('more.changePassword')}</Text>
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
              <Text style={s.item}>{t('more.privacyData')}</Text>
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
                  {t('more.requestDeletion')}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </View>
          </Card>
        </TouchableOpacity>
      )}

      {!employeeSelf && <Card style={s.menuCard}>
        <Text style={s.maintTitle}>{t('more.maintenance')}</Text>
        <Text style={s.subMuted} numberOfLines={2}>
          {serverUrl}
        </Text>
        <Text style={[s.subMuted, { marginBottom: 10 }]}>{t('more.appVersion')}</Text>
        <TouchableOpacity
          style={s.cacheBtn}
          onPress={handleClearCache}
          disabled={clearingCache}
        >
          <Ionicons name="trash-outline" size={15} color={colors.text} />
          <Text style={s.cacheBtnText}>
            {clearingCache ? t('more.clearingCache') : t('more.clearCache')}
          </Text>
        </TouchableOpacity>
      </Card>}

      <Button
        title={t('more.logout')}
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
                <Text style={s.modalTitle}>{t('more.changePassword')}</Text>

                <View style={s.pwdWrap}>
                  <TextInput
                    style={s.pwdInput}
                    placeholder={t('more.oldPwdPlaceholder')}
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
                    placeholder={t('more.newPwdPlaceholder')}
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
                    placeholder={t('more.confirmPwdPlaceholder')}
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
                    {t('more.minChars')}
                  </Text>
                  <Text style={[s.checkText, pwdMatchOk && { color: colors.successText }]}>
                    {t('more.matchOk')}
                  </Text>
                </View>

                <Button
                  title={t('more.updateBtn')}
                  loading={savingPwd}
                  onPress={handleChangePassword}
                />
                <TouchableOpacity style={s.closeBtn} onPress={() => setPwdOpen(false)}>
                  <Text style={s.closeBtnText}>{t('common.cancel')}</Text>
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
                {t('more.deleteTitle')}
              </Text>
              <Text style={[s.subMuted, { marginBottom: 12, lineHeight: 18 }]}>
                {t('more.deleteDesc')}
              </Text>
              <TextInput
                style={[s.pwdWrap, { padding: 12, minHeight: 82, textAlignVertical: 'top', color: colors.text }]}
                placeholder={t('more.deletePlaceholder')}
                placeholderTextColor={colors.textMuted}
                multiline
                value={deleteReason}
                onChangeText={setDeleteReason}
              />
              <Button
                title={t('more.confirmRequest')}
                variant="danger"
                loading={sendingDeleteReq}
                onPress={handleRequestAccountDeletion}
              />
              <TouchableOpacity style={s.closeBtn} onPress={() => setDeleteReqOpen(false)}>
                <Text style={[s.closeBtnText, { color: colors.textMuted }]}>{t('common.cancel')}</Text>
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
