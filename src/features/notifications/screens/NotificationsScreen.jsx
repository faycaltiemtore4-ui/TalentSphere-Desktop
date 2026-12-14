import React, { useState, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bell,
  WifiOff,
  Clock,
  ShieldAlert,
  RefreshCw,
  Volume2,
  Smartphone,
  ScrollText,
} from 'lucide-react';
import { pointeusesApi } from '../../pointeuses/api';
import { pointagesApi } from '../../pointages/api';
import { employesApi } from '../../employes/api';
import { useEntreprises } from '../../entreprises/hooks';
import { useAuth } from '../../../hooks/useAuth';
import { useScope as useAuthScope } from '../../../hooks/useScope';
import { usePermission } from '../../../hooks/usePermission';
import { useNotifications } from '../../../context/NotificationContext';
import { useScope, useResolvedEntId } from '../../../context/ScopeContext';
import { PERMISSIONS, NIVEAU } from '../../../config/permissions';
import { ROLES } from '../../../config/roles';
import { DEFAULT_NOTIF_PREFS, loadNotifPrefs, saveNotifPrefs } from '../../../utils/notificationPrefs';
import { emitPrefsUpdated, notify } from '../../../utils/notifyBus';
import Card from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import SearchableEnterpriseSelect from '../../../components/ui/SearchableEnterpriseSelect';
import { colors } from '../../../theme/colors';

function isTerminalOffline(p) {
  if (typeof p.en_ligne === 'boolean') return !p.en_ligne;
  if (typeof p.online === 'boolean') return !p.online;
  if (p.statut === 'en_ligne' || p.statut === 'online') return false;
  if (p.statut === 'hors_ligne' || p.statut === 'offline') return true;
  const seen = p.last_seen || p.derniere_connexion;
  if (seen) {
    return Date.now() - new Date(seen).getTime() >= 2 * 60 * 1000;
  }
  return true;
}

function getPointageTs(pt) {
  const raw = pt?.date_heure || pt?.horodatage || pt?.date || pt?.created_at;
  if (!raw) return null;
  const t = new Date(raw).getTime();
  return Number.isNaN(t) ? null : t;
}

function formatDateTime(raw) {
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function NotificationsScreen() {
  const { user } = useAuth();
  const { siteIds, isRestrictedToSites } = useAuthScope();
  const allowedSiteSet = useMemo(
    () => (isRestrictedToSites && Array.isArray(siteIds) ? new Set(siteIds.map(String)) : null),
    [isRestrictedToSites, siteIds]
  );
  const isSuperAdmin = user?.role === ROLES.SUPERADMIN;
  const isAdmin = user?.role === ROLES.ADMIN;
  const canViewAuditLogs = isSuperAdmin || isAdmin;
  const notifCtx = useNotifications();
  const { selectEntreprise } = useScope();
  const entreprises = useEntreprises();
  const entList = entreprises.data || [];
  const selectedEntId = useResolvedEntId(entList, { allowAll: true });

  const canViewTerminals = usePermission(PERMISSIONS.VOIR_POINTEUSES, NIVEAU.LECTURE);
  const canManageTerminals = usePermission(PERMISSIONS.GERER_POINTEUSES, NIVEAU.LECTURE);
  const canSeeTerminals = canViewTerminals || canManageTerminals;
  const canSeePointages = usePermission(PERMISSIONS.VOIR_POINTAGES, NIVEAU.LECTURE);

  const [alertWindow, setAlertWindow] = useState('48h');
  const [alertType, setAlertType] = useState('toutes');
  const [showAllLogs, setShowAllLogs] = useState(false);

  const userId = user?.id || 'default';
  const [localPrefs, setLocalPrefs] = useState(() => loadNotifPrefs(userId));
  const prefs = notifCtx?.prefs || localPrefs;

  const [browserPerm, setBrowserPerm] = useState(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? window.Notification.permission
      : 'unsupported'
  );

  useEffect(() => {
    if (!notifCtx) {
      setLocalPrefs(loadNotifPrefs(userId));
    }
  }, [userId, notifCtx]);

  const pointeuses = useQuery({
    queryKey: ['notif-pointeuses', selectedEntId || 'all'],
    queryFn: async () => {
      try {
        return await pointeusesApi.list(selectedEntId ? { entreprise_id: selectedEntId } : {});
      } catch {
        return [];
      }
    },
    enabled: canSeeTerminals,
  });

  const pointages = useQuery({
    queryKey: ['notif-pointages', selectedEntId || 'all'],
    queryFn: async () => {
      try {
        const res = await pointagesApi.list({
          limit: 120,
          ...(selectedEntId ? { entreprise_id: selectedEntId } : {}),
        });
        return res.items || [];
      } catch {
        return [];
      }
    },
    enabled: canSeePointages,
  });

  const employes = useQuery({
    queryKey: ['notif-employes-lookup', selectedEntId || 'all'],
    queryFn: async () => {
      try {
        return await employesApi.list({
          statut: 'tous',
          limit: 500,
          ...(selectedEntId ? { entreprise_id: selectedEntId } : {}),
        });
      } catch {
        return [];
      }
    },
    enabled: canSeePointages,
    retry: false,
  });

  const adminLogs = useQuery({
    queryKey: ['admin-audit-logs', user?.role, selectedEntId || 'all'],
    queryFn: async () => {
      try {
        return await pointagesApi.logs();
      } catch {
        return [];
      }
    },
    enabled: canViewAuditLogs,
    retry: false,
  });

  const empMap = useMemo(
    () =>
      Object.fromEntries(
        (employes.data || []).map((e) => [
          String(e.id),
          [e.prenom, e.nom].filter(Boolean).join(' '),
        ])
      ),
    [employes.data]
  );

  const empSiteMap = useMemo(
    () =>
      Object.fromEntries(
        (employes.data || [])
          .filter((e) => e.site_id != null)
          .map((e) => [String(e.id), String(e.site_id)])
      ),
    [employes.data]
  );

  const getEmpName = (pt) =>
    [pt.employe_prenom || pt.employe?.prenom, pt.employe_nom || pt.employe?.nom]
      .filter(Boolean)
      .join(' ') ||
    pt.nom ||
    empMap[String(pt.employe_id)] ||
    `Employé #${pt.employe_id}`;

  const cutoffTs = useMemo(() => {
    if (alertWindow === 'today') {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      return d.getTime();
    }
    if (alertWindow === '48h') {
      return Date.now() - 48 * 3600 * 1000;
    }
    return 0;
  }, [alertWindow]);

  const offlineTerminals = useMemo(() => {
    if (!canSeeTerminals) return [];
    return (pointeuses.data || []).filter((p) => {
      if (selectedEntId && p.entreprise_id && String(p.entreprise_id) !== String(selectedEntId)) {
        return false;
      }
      if (allowedSiteSet && (!p.site_id || !allowedSiteSet.has(String(p.site_id)))) {
        return false;
      }
      return isTerminalOffline(p);
    });
  }, [canSeeTerminals, pointeuses.data, selectedEntId, allowedSiteSet]);

  const scopedPointages = useMemo(() => {
    if (!canSeePointages) return [];
    return (pointages.data || []).filter((pt) => {
      if (selectedEntId && pt.entreprise_id && String(pt.entreprise_id) !== String(selectedEntId)) {
        return false;
      }
      if (allowedSiteSet) {
        const ptSite = pt.site_id ?? empSiteMap[String(pt.employe_id)];
        if (!ptSite || !allowedSiteSet.has(String(ptSite))) return false;
      }
      if (cutoffTs > 0) {
        const ts = getPointageTs(pt);
        if (ts !== null && ts < cutoffTs) return false;
      }
      return true;
    });
  }, [canSeePointages, pointages.data, selectedEntId, allowedSiteSet, empSiteMap, cutoffTs]);

  const recentLates = useMemo(
    () =>
      scopedPointages
        .filter(
          (pt) =>
            pt.statut_presence === 'retard' ||
            pt.en_retard ||
            (pt.retard_minutes && pt.retard_minutes > 0)
        )
        .slice(0, 10),
    [scopedPointages]
  );

  const unknownScans = useMemo(
    () =>
      scopedPointages
        .filter((pt) => pt.resultat === 'inconnu' || pt.resultat === 'refuse')
        .slice(0, 10),
    [scopedPointages]
  );

  const togglePref = (key) => {
    if (notifCtx?.updatePref) {
      notifCtx.updatePref(key);
      return;
    }
    setLocalPrefs((prev) => {
      const next = saveNotifPrefs(userId, { ...DEFAULT_NOTIF_PREFS, ...prev, [key]: !prev[key] });
      emitPrefsUpdated(next);
      return next;
    });
  };

  const requestPushPermission = async () => {
    if (!('Notification' in window)) return;
    const res = await window.Notification.requestPermission();
    setBrowserPerm(res);
  };

  const isRefreshing =
    pointeuses.isRefetching || pointages.isRefetching || adminLogs.isRefetching;
  const refreshAll = () => {
    if (canSeeTerminals) pointeuses.refetch();
    if (canSeePointages) pointages.refetch();
    if (canViewAuditLogs) adminLogs.refetch();
  };

  const prefItems = [
    [
      'live_banners_enabled',
      'Bannières en direct',
      'Notifications empilées en bas d’écran pendant 3 secondes (3 visibles max)',
    ],
    [
      'sound_enabled',
      'Sons de notification',
      'Tonalités distinctes entre un succès et un défaut/échec',
    ],
    [
      'vibration_enabled',
      'Vibrations d’alerte',
      'Retour tactile distinct selon la nature de l’événement',
    ],
    canSeeTerminals && [
      'pointeuse_hors_ligne',
      'Pointeuse hors ligne',
      'Alerte lorsqu’un terminal ESP32 ne répond plus',
    ],
    canSeePointages && [
      'retard_employe',
      'Retard employé',
      'Alerte lors d’un pointage en retard',
    ],
    canSeePointages && [
      'empreinte_inconnue',
      'Empreinte inconnue',
      'Alerte en cas d’échec ou empreinte non reconnue',
    ],
  ].filter(Boolean);

  const showOffline =
    (alertType === 'toutes' || alertType === 'offline') &&
    canSeeTerminals &&
    prefs.pointeuse_hors_ligne &&
    offlineTerminals.length > 0;
  const showLates =
    (alertType === 'toutes' || alertType === 'retards') &&
    canSeePointages &&
    prefs.retard_employe &&
    recentLates.length > 0;
  const showUnknowns =
    (alertType === 'toutes' || alertType === 'rejets') &&
    canSeePointages &&
    prefs.empreinte_inconnue &&
    unknownScans.length > 0;

  const hasAlerts = showOffline || showLates || showUnknowns;
  const logsList = adminLogs.data || [];
  const visibleLogs = showAllLogs ? logsList.slice(0, 40) : logsList.slice(0, 10);

  return (
    <div>
      <Card>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ fontWeight: 700, fontSize: 16, color: colors.text, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Bell size={18} color={colors.primary} />
            <span>Préférences d&apos;alertes</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {browserPerm !== 'unsupported' && (
              <Badge
                label={
                  browserPerm === 'granted'
                    ? 'Push Web actif'
                    : browserPerm === 'denied'
                      ? 'Bloqué'
                      : 'Non activé'
                }
                tone={browserPerm === 'granted' ? 'success' : browserPerm === 'denied' ? 'danger' : 'neutral'}
              />
            )}
            {(canSeeTerminals || canSeePointages || canViewAuditLogs) && (
              <button
                type="button"
                className="icon-btn"
                onClick={refreshAll}
                title="Actualiser"
                disabled={isRefreshing}
              >
                <RefreshCw
                  size={16}
                  style={isRefreshing ? { animation: 'spin 0.8s linear infinite' } : undefined}
                />
              </button>
            )}
          </div>
        </div>

        {browserPerm === 'default' && (
          <button
            type="button"
            className="btn"
            style={{ backgroundColor: colors.primary, marginBottom: 14, padding: 10, fontSize: 13 }}
            onClick={requestPushPermission}
          >
            Autoriser les notifications navigateur
          </button>
        )}

        {prefItems.map(([key, title, desc]) => {
          const isActive = prefs[key] !== false;
          return (
            <div
              key={key}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '10px 0',
                borderTop: `1px solid ${colors.border}`,
                gap: 10,
              }}
            >
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: colors.text }}>{title}</div>
                <div style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>{desc}</div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={isActive}
                className="switch-track"
                style={{ backgroundColor: isActive ? colors.primary : colors.secondary }}
                onClick={() => togglePref(key)}
              >
                <span
                  className="switch-thumb"
                  style={{ transform: isActive ? 'translateX(20px)' : 'translateX(0)' }}
                />
              </button>
            </div>
          );
        })}

        <div
          style={{
            display: 'flex',
            gap: 8,
            marginTop: 12,
            paddingTop: 12,
            borderTop: `1px solid ${colors.border}`,
          }}
        >
          <button
            type="button"
            onClick={() =>
              notify({
                nature: 'pointage',
                tone: 'success',
                title: 'Test de notification succès',
                message: 'Pointage validé • Retour sonore & visuel positif',
                dedupeKey: `test-ok-${Date.now()}`,
              })
            }
            style={{
              flex: 1,
              backgroundColor: colors.successSoft,
              color: colors.successText,
              border: `1px solid ${colors.successBorder}`,
              borderRadius: 8,
              padding: '8px 10px',
              fontSize: 12.5,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
            }}
          >
            <Volume2 size={14} />
            <span>Tester succès</span>
          </button>
          <button
            type="button"
            onClick={() =>
              notify({
                nature: 'erreur',
                tone: 'error',
                title: 'Test de notification défaut',
                message: 'Échec d’enregistrement • Tonalité & alerte défaut',
                dedupeKey: `test-err-${Date.now()}`,
              })
            }
            style={{
              flex: 1,
              backgroundColor: colors.dangerSoft,
              color: colors.dangerText,
              border: `1px solid ${colors.dangerBorder}`,
              borderRadius: 8,
              padding: '8px 10px',
              fontSize: 12.5,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
            }}
          >
            <Smartphone size={14} />
            <span>Tester défaut</span>
          </button>
        </div>
      </Card>

      {(canSeeTerminals || canSeePointages) && (
        <>
          <div style={{ margin: '16px 0 10px' }}>
            <h3 style={{ fontSize: 16, fontWeight: 700, color: colors.text, margin: '0 0 10px' }}>
              Alertes en cours
            </h3>

            <Card style={{ marginBottom: 10 }}>
              {entList.length > 1 && (
                <div style={{ marginBottom: 10 }}>
                  <SearchableEnterpriseSelect
                    entreprises={entList}
                    value={selectedEntId}
                    allowAll
                    onChange={(val) => selectEntreprise(val)}
                  />
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {[
                    { id: 'toutes', label: 'Toutes' },
                    ...(canSeeTerminals ? [{ id: 'offline', label: `Hors ligne (${offlineTerminals.length})` }] : []),
                    ...(canSeePointages ? [{ id: 'retards', label: `Retards (${recentLates.length})` }] : []),
                    ...(canSeePointages ? [{ id: 'rejets', label: `Rejets (${unknownScans.length})` }] : []),
                  ].map((t) => {
                    const active = alertType === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setAlertType(t.id)}
                        style={{
                          padding: '5px 10px',
                          borderRadius: 8,
                          border: `1px solid ${active ? colors.primary : colors.border}`,
                          backgroundColor: active ? colors.primary : colors.surfaceMuted,
                          color: active ? '#fff' : colors.text,
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {t.label}
                      </button>
                    );
                  })}
                </div>

                {canSeePointages && (
                  <div style={{ display: 'flex', gap: 6 }}>
                    {[
                      { id: 'today', label: "Aujourd'hui" },
                      { id: '48h', label: '48h' },
                      { id: 'all', label: 'Tout' },
                    ].map((w) => {
                      const active = alertWindow === w.id;
                      return (
                        <button
                          key={w.id}
                          type="button"
                          onClick={() => setAlertWindow(w.id)}
                          style={{
                            padding: '5px 9px',
                            borderRadius: 8,
                            border: `1px solid ${active ? colors.primary : colors.border}`,
                            backgroundColor: active ? colors.primary : colors.surfaceMuted,
                            color: active ? '#fff' : colors.textMuted,
                            fontSize: 11.5,
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          {w.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </Card>
          </div>

          {!hasAlerts ? (
            <Card>
              <div style={{ textAlign: 'center', color: colors.textMuted, fontSize: 14 }}>
                Aucune alerte active pour ce filtre.
              </div>
            </Card>
          ) : (
            <>
              {showOffline &&
                offlineTerminals.map((p) => (
                  <Card key={`off-${p.id}`} style={{ marginBottom: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <WifiOff size={18} color={colors.danger} />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 14, fontWeight: 700, color: colors.text }}>
                          Pointeuse hors ligne : {p.nom || p.serial}
                        </div>
                        <div style={{ fontSize: 12, color: colors.textMuted }}>
                          {p.serial || p.code_bios}
                          {p.last_seen || p.derniere_connexion
                            ? ` • Vue : ${formatDateTime(p.last_seen || p.derniere_connexion)}`
                            : ''}
                        </div>
                      </div>
                      <Badge label="Critique" tone="danger" />
                    </div>
                  </Card>
                ))}

              {showLates &&
                recentLates.map((pt, idx) => (
                  <Card key={`late-${pt.id || idx}`} style={{ marginBottom: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <Clock size={18} color={colors.warning} />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 14, fontWeight: 700, color: colors.text }}>
                          Retard : {getEmpName(pt)}
                        </div>
                        <div style={{ fontSize: 12, color: colors.textMuted, fontVariantNumeric: 'tabular-nums' }}>
                          {pt.retard_minutes ? `+${pt.retard_minutes} min` : 'Retard signalé'}
                          {pt.date_heure || pt.date || pt.horodatage
                            ? ` • ${formatDateTime(pt.date_heure || pt.date || pt.horodatage)}`
                            : ''}
                        </div>
                      </div>
                      <Badge label="Retard" tone="warning" />
                    </div>
                  </Card>
                ))}

              {showUnknowns &&
                unknownScans.map((pt, idx) => (
                  <Card key={`unk-${pt.id || idx}`} style={{ marginBottom: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <ShieldAlert size={18} color={colors.danger} />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 14, fontWeight: 700, color: colors.text }}>
                          Empreinte {pt.resultat === 'refuse' ? 'refusée' : 'inconnue'}
                        </div>
                        <div style={{ fontSize: 12, color: colors.textMuted, fontVariantNumeric: 'tabular-nums' }}>
                          {pt.serial_pointeuse || 'Pointeuse'} •{' '}
                          {formatDateTime(pt.date_heure || pt.date || pt.horodatage)}
                        </div>
                      </div>
                      <Badge label={pt.resultat || 'Inconnu'} tone="danger" />
                    </div>
                  </Card>
                ))}
            </>
          )}
        </>
      )}

      {(isSuperAdmin || (isAdmin && logsList.length > 0)) && (
        <Card style={{ marginTop: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <ScrollText size={17} color={colors.primary} />
              <span style={{ fontSize: 15, fontWeight: 700, color: colors.text }}>
                Journal d&apos;activité Admin
              </span>
            </div>
            {logsList.length > 10 && (
              <button
                type="button"
                onClick={() => setShowAllLogs((v) => !v)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: colors.primary,
                  fontWeight: 600,
                  fontSize: 12.5,
                  cursor: 'pointer',
                }}
              >
                {showAllLogs ? 'Réduire' : `Voir tout (${Math.min(40, logsList.length)})`}
              </button>
            )}
          </div>

          {adminLogs.isLoading ? (
            <div style={{ fontSize: 13, color: colors.textMuted }}>Chargement du journal...</div>
          ) : visibleLogs.length === 0 ? (
            <div style={{ fontSize: 13, color: colors.textMuted }}>
              Aucune action administrative enregistrée récemment.
            </div>
          ) : (
            visibleLogs.map((log, idx) => {
              const title = log.action || log.type || log.event || 'Action admin';
              const detail = log.description || log.details || log.message;
              const actor = log.utilisateur_email || log.user_email || log.auteur;
              const ts = formatDateTime(log.created_at || log.date || log.timestamp);

              return (
                <div
                  key={log.id || idx}
                  style={{
                    padding: '9px 0',
                    borderTop: `1px solid ${colors.border}`,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: 10,
                  }}
                >
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 600, color: colors.text }}>{title}</div>
                    {(detail || actor) && (
                      <div style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>
                        {[actor, detail].filter(Boolean).join(' • ')}
                      </div>
                    )}
                  </div>
                  {ts && (
                    <span style={{ fontSize: 11.5, color: colors.textMuted, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                      {ts}
                    </span>
                  )}
                </div>
              );
            })
          )}
        </Card>
      )}
    </div>
  );
}
