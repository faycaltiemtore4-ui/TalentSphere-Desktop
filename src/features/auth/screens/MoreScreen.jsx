import React, { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  KeyRound,
  ChevronRight,
  ChevronDown,
  RefreshCw,
  ShieldCheck,
  Eye,
  EyeOff,
  Trash2,
  Server,
  LogOut,
  Check,
  Compass,
  Sun,
  Moon,
  FileCheck2,
  Shield,
  UserX,
  Globe,
} from 'lucide-react';
import { useAuth } from '../../../hooks/useAuth';
import { useTheme } from '../../../context/ThemeContext';
import { useI18n } from '../../../context/I18nContext';
import { useScope } from '../../../hooks/useScope';
import { useEntreprises } from '../../entreprises/hooks';
import { pointeusesApi } from '../../pointeuses/api';
import { authApi } from '../api';
import client from '../../../services/http/client';
import { ROLES, ROLE_LABELS } from '../../../config/roles';
import { PERMISSIONS, NIVEAU } from '../../../config/permissions';
import { MODULE_REGISTRY } from '../../../modules/registry';
import Card from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import { colors } from '../../../theme/colors';
import { spacing } from '../../../theme/spacing';
import PWAInstallButton from '../../../components/PWAInstallButton';
import EmployeeConsentModal from '../../../components/EmployeeConsentModal';
import PrivacyPolicyModal from '../../../components/PrivacyPolicyModal';
import { getLocalEmployeeConsent, fetchEmployeeConsent } from '../../../utils/complianceStore';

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
  [PERMISSIONS.JUSTIFIER_MES_PRESENCES]: 'Demander une justification de mes absences',
};

export default function MoreScreen({ onOpenNotifications, onReopenGuide }) {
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
  const [modalErr, setModalErr] = useState('');

  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [accessOpen, setAccessOpen] = useState(false);
  const [refreshingProfile, setRefreshingProfile] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [consentOpen, setConsentOpen] = useState(false);
  const [consentRecord, setConsentRecord] = useState(() => (employeeSelf ? getLocalEmployeeConsent(user) : null));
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

  const grantedPermissions = useMemo(() => {
    const entries = Object.entries(PERM_LABELS).map(([key, label]) => {
      const level = isGlobal ? NIVEAU.ECRITURE : Number(permissions?.[key] || 0);
      return { key, label, level };
    });
    return entries;
  }, [permissions, isGlobal]);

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
      setFeedback({ type: 'success', message: 'Profil, portée et permissions actualisés.' });
    } catch (e) {
      setFeedback({ type: 'error', message: e.message || 'Impossible d’actualiser le profil' });
    } finally {
      setRefreshingProfile(false);
    }
  };

  const handleClearCache = async () => {
    setClearingCache(true);
    try {
      qc.clear();
      await refreshProfile?.();
      setFeedback({ type: 'success', message: 'Cache local vidé et session resynchronisée.' });
    } catch (e) {
      setFeedback({ type: 'error', message: e.message || 'Erreur lors de la resynchronisation' });
    } finally {
      setClearingCache(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setModalErr('');
    if (!oldPwd || !newPwd) {
      setModalErr('Ancien et nouveau mot de passe requis');
      return;
    }
    if (newPwd.length < 8) {
      setModalErr('Le nouveau mot de passe doit contenir au moins 8 caractères');
      return;
    }
    if (newPwd !== confirmPwd) {
      setModalErr('Les mots de passe ne correspondent pas');
      return;
    }
    setSavingPwd(true);
    try {
      await authApi.changePassword(oldPwd, newPwd);
      setPwdOpen(false);
      setOldPwd('');
      setNewPwd('');
      setConfirmPwd('');
      setShowOld(false);
      setShowNew(false);
      setShowConfirm(false);
      setFeedback({ type: 'success', message: 'Mot de passe mis à jour avec succès' });
    } catch (err) {
      setModalErr(err.message || 'Impossible de changer le mot de passe');
    } finally {
      setSavingPwd(false);
    }
  };

  const handleRequestAccountDeletion = async (e) => {
    e.preventDefault();
    setSendingDeleteReq(true);
    try {
      await client.post('/api/auth/delete-account-request', {
        raison: deleteReason.trim() || 'Demande depuis l’application',
      });
      setDeleteReqOpen(false);
      setDeleteReason('');
      setFeedback({
        type: 'success',
        message: 'Demande de suppression de compte envoyée à l’administration et aux RH.',
      });
    } catch (err) {
      setDeleteReqOpen(false);
      if (err?.status === 404 || err?.status === 405 || !err?.status) {
        setFeedback({
          type: 'error',
          message:
            'Service de suppression automatique indisponible sur le serveur. Contactez votre responsable RH ou l’administrateur.',
        });
      } else {
        setFeedback({
          type: 'error',
          message: err?.message || 'Impossible d’envoyer la demande de suppression.',
        });
      }
    } finally {
      setSendingDeleteReq(false);
    }
  };

  const serverUrl = client?.defaults?.baseURL || 'Serveur configuré';
  const pwdLenOk = newPwd.length >= 8;
  const pwdMatchOk = confirmPwd.length > 0 && newPwd === confirmPwd;

  return (
    <div>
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

      {/* Carte Profil */}
      <Card>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
          <div>
            <div style={{ color: colors.textMuted, fontSize: 12 }}>{t('more.connectedAs')}</div>
            <div style={{ fontSize: 16, fontWeight: 700, color: colors.text, marginTop: 2 }}>
              {employeeSelf
                ? [user?.employe_prenom, user?.employe_nom].filter(Boolean).join(' ') || t('more.empSpace')
                : user?.email}
            </div>
          </div>

          {!employeeSelf && (
            <button
              type="button"
              onClick={handleRefreshAccess}
              disabled={refreshingProfile}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 10px',
                borderRadius: 8,
                border: `1px solid ${colors.border}`,
                backgroundColor: colors.card,
                color: colors.primary,
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              <RefreshCw
                size={13}
                style={refreshingProfile ? { animation: 'spin 0.8s linear infinite' } : undefined}
              />
              <span>{t('more.refreshAccess')}</span>
            </button>
          )}
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
            gap: 12,
            marginTop: 14,
            paddingTop: 12,
            borderTop: `1px solid ${colors.border}`,
          }}
        >
          <div>
            <div style={{ color: colors.textMuted, fontSize: 12 }}>{employeeSelf ? t('more.post') : t('more.role')}</div>
            <div style={{ fontSize: 14, fontWeight: 600, color: colors.text, marginTop: 2 }}>
              {employeeSelf
                ? user?.employe_poste || t('more.postUnset')
                : ROLE_LABELS[user?.role] || user?.role}
            </div>
          </div>
          <div>
            <div style={{ color: colors.textMuted, fontSize: 12 }}>{t('more.enterprise')}</div>
            <div style={{ fontSize: 14, fontWeight: 600, color: colors.text, marginTop: 2 }}>
              {entLabel}
            </div>
          </div>
          {!employeeSelf && (
            <div>
              <div style={{ color: colors.textMuted, fontSize: 12 }}>{t('more.scope')}</div>
              <div style={{ fontSize: 14, fontWeight: 600, color: colors.text, marginTop: 2 }}>
                {perimetreDetail}
              </div>
            </div>
          )}
        </div>
      </Card>

      {/* Sélecteur Langue */}
      <Card>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Globe size={18} color={colors.primary} />
            <div>
              <div style={{ fontSize: 15, fontWeight: 600, color: colors.text }}>{t('more.languageTitle')}</div>
              <div style={{ fontSize: 12, color: colors.textMuted }}>{t('more.languageSub')}</div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            {languages.map((item) => (
              <button
                key={item.code}
                type="button"
                onClick={() => setLang(item.code)}
                style={{
                  padding: '6px 10px',
                  borderRadius: 8,
                  border: `1px solid ${lang === item.code ? colors.primary : colors.border}`,
                  backgroundColor: lang === item.code ? colors.accentSurface : colors.surfaceMuted,
                  color: lang === item.code ? colors.primary : colors.text,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </Card>

      {/* Sélecteur Thème Clair / Sombre */}
      <Card>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {theme === 'dark' ? <Moon size={18} color={colors.primary} /> : <Sun size={18} color={colors.warning} />}
            <div>
              <div style={{ fontSize: 15, fontWeight: 600, color: colors.text }}>{t('more.appearance')}</div>
              <div style={{ fontSize: 12, color: colors.textMuted }}>
                {theme === 'dark' ? t('more.darkActive') : t('more.lightActive')}
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            {[
              ['light', t('more.light')],
              ['dark', t('more.dark')],
            ].map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTheme(k)}
                style={{
                  padding: '6px 10px',
                  borderRadius: 8,
                  border: `1px solid ${theme === k ? colors.primary : colors.border}`,
                  backgroundColor: theme === k ? colors.accentSurface : colors.surfaceMuted,
                  color: theme === k ? colors.primary : colors.text,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
      </Card>

      {/* Section repliable : Mes modules & permissions */}
      {!employeeSelf && (
        <Card>
          <button
            type="button"
            onClick={() => setAccessOpen((v) => !v)}
            style={{
              width: '100%',
              background: 'none',
              border: 'none',
              padding: 0,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              cursor: 'pointer',
              textAlign: 'left',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <ShieldCheck size={18} color={colors.primary} />
              <div>
                <div style={{ fontSize: 15, fontWeight: 600, color: colors.text }}>
                  {t('more.modulesPerms')}
                </div>
                <div style={{ fontSize: 12, color: colors.textMuted }}>
                  {activeModulesMeta.length} module(s) • {activePermissionCount} permission(s)
                </div>
              </div>
            </div>
            {accessOpen ? (
              <ChevronDown size={18} color={colors.textMuted} />
            ) : (
              <ChevronRight size={18} color={colors.textMuted} />
            )}
          </button>

          {accessOpen && (
            <div style={{ marginTop: 12, paddingTop: 12, borderTop: `1px solid ${colors.border}` }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 6 }}>
                {t('more.activeModules')}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
                {activeModulesMeta.length === 0 ? (
                  <span style={{ fontSize: 12.5, color: colors.textMuted }}>{t('more.noActiveModules')}</span>
                ) : (
                  activeModulesMeta.map((m) => (
                    <Badge key={m.code} label={m.label} tone="info" />
                  ))
                )}
              </div>

              <div style={{ fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 6 }}>
                {t('more.permissions')}
              </div>
              <div>
                {grantedPermissions.map((p) => (
                  <div
                    key={p.key}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '6px 0',
                      borderTop: `1px solid ${colors.border}`,
                      gap: 8,
                    }}
                  >
                    <span style={{ fontSize: 13, color: p.level > 0 ? colors.text : colors.textMuted }}>
                      {p.label}
                    </span>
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
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      )}

      {!employeeSelf && onOpenNotifications && (
        <button
          type="button"
          onClick={onOpenNotifications}
          className="card"
          style={{
            width: '100%',
            border: 'none',
            textAlign: 'left',
            cursor: 'pointer',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 10,
          }}
        >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Bell size={18} color={colors.primary} />
            <span style={{ fontSize: 15, fontWeight: 500, color: colors.text }}>
              {t('more.notifications')}
            </span>
          </div>
          <ChevronRight size={18} color={colors.textMuted} />
        </button>
      )}

      {!employeeSelf && onReopenGuide && user?.role !== ROLES.SUPERADMIN && (
        <button
          type="button"
          onClick={onReopenGuide}
          className="card"
          style={{
            width: '100%',
            border: 'none',
            textAlign: 'left',
            cursor: 'pointer',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Compass size={18} color={colors.primary} />
            <span style={{ fontSize: 15, fontWeight: 500, color: colors.text }}>
              {t('more.reopenGuide')}
            </span>
          </div>
          <ChevronRight size={18} color={colors.textMuted} />
        </button>
      )}

      <PWAInstallButton variant="menu-row" />

      {employeeSelf && (
        <button
          type="button"
          onClick={() => setConsentOpen(true)}
          className="card"
          style={{
            width: '100%',
            border: 'none',
            textAlign: 'left',
            cursor: 'pointer',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 10,
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <FileCheck2 size={18} color={consentRecord ? colors.success : colors.warning} />
            <div>
              <div style={{ fontSize: 15, fontWeight: 600, color: colors.text }}>
                {t('more.consentSignature')}
              </div>
              <div style={{ fontSize: 12, color: colors.textMuted }}>
                {consentRecord?.signed_at
                  ? `${t('more.signedOn')} ${new Date(consentRecord.signed_at).toLocaleDateString(lang === 'en' ? 'en-US' : 'fr-FR')}`
                  : t('more.toSignHint')}
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Badge label={consentRecord ? t('more.signed') : t('more.toSign')} tone={consentRecord ? 'success' : 'warning'} />
            <ChevronRight size={18} color={colors.textMuted} />
          </div>
        </button>
      )}

      <button
        type="button"
        onClick={() => {
          setModalErr('');
          setPwdOpen(true);
        }}
        className="card"
        style={{
          width: '100%',
          border: 'none',
          textAlign: 'left',
          cursor: 'pointer',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <KeyRound size={18} color={colors.textMuted} />
          <span style={{ fontSize: 15, fontWeight: 500, color: colors.text }}>
            {t('more.changePassword')}
          </span>
        </div>
        <ChevronRight size={18} color={colors.textMuted} />
      </button>

      <button
        type="button"
        onClick={() => setPrivacyOpen(true)}
        className="card"
        style={{
          width: '100%',
          border: 'none',
          textAlign: 'left',
          cursor: 'pointer',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Shield size={18} color={colors.primary} />
          <span style={{ fontSize: 15, fontWeight: 500, color: colors.text }}>
            {t('more.privacyData')}
          </span>
        </div>
        <ChevronRight size={18} color={colors.textMuted} />
      </button>

      {user?.role !== ROLES.SUPERADMIN && (
        <button
          type="button"
          onClick={() => setDeleteReqOpen(true)}
          className="card"
          style={{
            width: '100%',
            border: 'none',
            textAlign: 'left',
            cursor: 'pointer',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <UserX size={18} color={colors.danger} />
            <span style={{ fontSize: 15, fontWeight: 500, color: colors.dangerText }}>
              {t('more.requestDeletion')}
            </span>
          </div>
          <ChevronRight size={18} color={colors.textMuted} />
        </button>
      )}

      {/* Maintenance & infos session */}
      {!employeeSelf && (
        <Card>
          <div style={{ fontSize: 14, fontWeight: 700, color: colors.text, marginBottom: 8 }}>
            {t('more.maintenance')}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: colors.textMuted, marginBottom: 4 }}>
            <Server size={13} />
            <span style={{ wordBreak: 'break-all' }}>{serverUrl}</span>
          </div>
          <div style={{ fontSize: 12, color: colors.textMuted, marginBottom: 12 }}>
            {t('more.appVersion')}
          </div>
          <button
            type="button"
            onClick={handleClearCache}
            disabled={clearingCache}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              padding: '9px 12px',
              borderRadius: 8,
              border: `1px solid ${colors.border}`,
              backgroundColor: colors.surfaceMuted,
              color: colors.text,
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <Trash2 size={14} color={colors.textMuted} />
            <span>{clearingCache ? t('more.clearingCache') : t('more.clearCache')}</span>
          </button>
        </Card>
      )}

      <button
        type="button"
        onClick={() => setLogoutConfirmOpen(true)}
        className="btn"
        style={{
          backgroundColor: colors.danger,
          marginTop: spacing.md,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
        }}
      >
        <LogOut size={16} />
        <span>{t('more.logout')}</span>
      </button>

      {/* Modal changement mot de passe */}
      {pwdOpen && (
        <div className="modal-backdrop">
          <div className="modal-sheet">
            <h3 style={{ margin: '0 0 14px', fontSize: 19, color: colors.primary, textAlign: 'center' }}>
              {t('more.changePassword')}
            </h3>
            {!!modalErr && (
              <div className="toast-banner toast-error">
                <span>{modalErr}</span>
              </div>
            )}
            <form onSubmit={handleChangePassword}>
              <div style={{ position: 'relative', marginBottom: 10 }}>
                <input
                  className="input"
                  type={showOld ? 'text' : 'password'}
                  placeholder={t('more.oldPwdPlaceholder')}
                  required
                  value={oldPwd}
                  onChange={(e) => setOldPwd(e.target.value)}
                  style={{ paddingRight: 40, marginBottom: 0 }}
                />
                <button
                  type="button"
                  onClick={() => setShowOld((v) => !v)}
                  style={{
                    position: 'absolute',
                    right: 10,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: colors.textMuted,
                    padding: 4,
                  }}
                >
                  {showOld ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>

              <div style={{ position: 'relative', marginBottom: 10 }}>
                <input
                  className="input"
                  type={showNew ? 'text' : 'password'}
                  placeholder={t('more.newPwdPlaceholder')}
                  required
                  minLength={8}
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)}
                  style={{ paddingRight: 40, marginBottom: 0 }}
                />
                <button
                  type="button"
                  onClick={() => setShowNew((v) => !v)}
                  style={{
                    position: 'absolute',
                    right: 10,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: colors.textMuted,
                    padding: 4,
                  }}
                >
                  {showNew ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>

              <div style={{ position: 'relative', marginBottom: 10 }}>
                <input
                  className="input"
                  type={showConfirm ? 'text' : 'password'}
                  placeholder={t('more.confirmPwdPlaceholder')}
                  required
                  value={confirmPwd}
                  onChange={(e) => setConfirmPwd(e.target.value)}
                  style={{ paddingRight: 40, marginBottom: 0 }}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((v) => !v)}
                  style={{
                    position: 'absolute',
                    right: 10,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: colors.textMuted,
                    padding: 4,
                  }}
                >
                  {showConfirm ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>

              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 12, fontSize: 12 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: pwdLenOk ? colors.successText : colors.textMuted }}>
                  <Check size={13} /> {t('more.minChars')}
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: pwdMatchOk ? colors.successText : colors.textMuted }}>
                  <Check size={13} /> {t('more.matchOk')}
                </span>
              </div>

              <button
                type="submit"
                className="btn"
                style={{ backgroundColor: colors.primary }}
                disabled={savingPwd}
              >
                {savingPwd ? <span className="spinner-sm" /> : t('more.updateBtn')}
              </button>
              <button
                type="button"
                onClick={() => setPwdOpen(false)}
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
                {t('common.cancel')}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal confirmation déconnexion */}
      {logoutConfirmOpen && (
        <div className="modal-backdrop">
          <div className="modal-sheet" style={{ maxWidth: 400 }}>
            <h3 style={{ margin: '0 0 8px', fontSize: 18, color: colors.text }}>
              {t('more.logoutTitle')}
            </h3>
            <p style={{ margin: '0 0 16px', fontSize: 13.5, color: colors.textMuted }}>
              {t('more.logoutConfirm')}
            </p>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                onClick={() => setLogoutConfirmOpen(false)}
                style={{
                  flex: 1,
                  padding: 11,
                  borderRadius: 10,
                  border: `1px solid ${colors.border}`,
                  backgroundColor: colors.surfaceMuted,
                  color: colors.text,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setLogoutConfirmOpen(false);
                  logout({ remote: true });
                }}
                style={{
                  flex: 1,
                  padding: 11,
                  borderRadius: 10,
                  border: 'none',
                  backgroundColor: colors.danger,
                  color: '#fff',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {t('common.confirm')}
              </button>
            </div>
          </div>
        </div>
      )}
      <EmployeeConsentModal
        visible={consentOpen}
        user={user}
        entLabel={entLabel}
        onClose={() => setConsentOpen(false)}
        onSigned={(saved) => {
          setConsentRecord(saved);
          setFeedback({ type: 'success', message: 'Votre consentement électronique a bien été signé.' });
        }}
      />

      <PrivacyPolicyModal visible={privacyOpen} onClose={() => setPrivacyOpen(false)} />

      {deleteReqOpen && (
        <div className="modal-backdrop">
          <div className="modal-sheet" style={{ maxWidth: 440 }}>
            <h3 style={{ margin: '0 0 8px', fontSize: 18, color: colors.danger }}>
              {t('more.deleteTitle')}
            </h3>
            <p style={{ margin: '0 0 12px', fontSize: 13, color: colors.textMuted, lineHeight: '19px' }}>
              {t('more.deleteDesc')}
            </p>
            <form onSubmit={handleRequestAccountDeletion}>
              <textarea
                className="input"
                rows={3}
                placeholder={t('more.deletePlaceholder')}
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                style={{ marginBottom: 12, resize: 'vertical' }}
              />
              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  type="button"
                  onClick={() => setDeleteReqOpen(false)}
                  style={{
                    flex: 1,
                    padding: 11,
                    borderRadius: 10,
                    border: `1px solid ${colors.border}`,
                    backgroundColor: colors.surfaceMuted,
                    color: colors.text,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={sendingDeleteReq}
                  style={{
                    flex: 1,
                    padding: 11,
                    borderRadius: 10,
                    border: 'none',
                    backgroundColor: colors.danger,
                    color: '#fff',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {sendingDeleteReq ? t('login.sending') : t('more.confirmRequest')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
