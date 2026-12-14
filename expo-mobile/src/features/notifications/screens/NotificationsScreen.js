import React, { useState, useEffect, useMemo } from 'react';
import { ScrollView, View, Text, Switch, StyleSheet, RefreshControl, TouchableOpacity } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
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
import { spacing } from '../../../theme/spacing';
import { useThemeStyles } from '../../../theme/useThemeStyles';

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
  s = useThemeStyles(makeSForTheme);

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
  const [localPrefs, setLocalPrefs] = useState(DEFAULT_NOTIF_PREFS);
  const prefs = notifCtx?.prefs || localPrefs;

  useEffect(() => {
    if (notifCtx) return;
    loadNotifPrefs(userId).then(setLocalPrefs).catch(() => {});
  }, [userId, notifCtx]);

  const togglePref = (key) => {
    if (notifCtx?.updatePref) {
      notifCtx.updatePref(key);
      return;
    }
    setLocalPrefs((prev) => {
      const next = { ...DEFAULT_NOTIF_PREFS, ...prev, [key]: !prev[key] };
      saveNotifPrefs(userId, next).catch(() => {});
      emitPrefsUpdated(next);
      return next;
    });
  };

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

  const prefItems = [
    [
      'live_banners_enabled',
      'Bannières en direct',
      'Notifications empilées en bas d’écran pendant 3 secondes (3 visibles max)',
    ],
    [
      'vibration_enabled',
      'Vibrations d’alerte',
      'Vibration distincte entre un succès et un défaut/échec',
    ],
    [
      'sound_enabled',
      'Sons de notification',
      'Retour sonore distinct selon la nature de l’événement',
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

  const refreshAll = () => {
    if (canSeeTerminals) pointeuses.refetch();
    if (canSeePointages) pointages.refetch();
    if (canViewAuditLogs) adminLogs.refetch();
  };

  return (
    <ScrollView
      style={s.container}
      contentContainerStyle={{ paddingBottom: 32 }}
      refreshControl={
        <RefreshControl
          refreshing={
            pointeuses.isRefetching || pointages.isRefetching || adminLogs.isRefetching
          }
          onRefresh={refreshAll}
        />
      }
    >
      <Card>
        <View style={s.headerRow}>
          <Ionicons name="notifications" size={18} color={colors.primary} />
          <Text style={s.cardTitle}>Préférences d&apos;alertes</Text>
        </View>

        {prefItems.map(([key, title, desc]) => (
          <View key={key} style={s.prefRow}>
            <View style={{ flex: 1, minWidth: 0, marginRight: 10 }}>
              <Text style={s.prefTitle}>{title}</Text>
              <Text style={s.muted}>{desc}</Text>
            </View>
            <Switch
              value={prefs[key] !== false}
              onValueChange={() => togglePref(key)}
              trackColor={{ false: colors.border, true: colors.primary }}
              thumbColor={colors.card}
            />
          </View>
        ))}

        <View style={s.testRow}>
          <TouchableOpacity
            style={[s.testBtn, { backgroundColor: colors.successSoft, borderColor: colors.successBorder }]}
            onPress={() =>
              notify({
                nature: 'pointage',
                tone: 'success',
                title: 'Test de notification succès',
                message: 'Pointage validé • Impulsion courte de succès',
                dedupeKey: `test-ok-${Date.now()}`,
              })
            }
          >
            <Ionicons name="checkmark-circle-outline" size={15} color={colors.successText} />
            <Text style={[s.testBtnText, { color: colors.successText }]}>Tester succès</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.testBtn, { backgroundColor: colors.dangerSoft, borderColor: colors.dangerBorder }]}
            onPress={() =>
              notify({
                nature: 'erreur',
                tone: 'error',
                title: 'Test de notification défaut',
                message: 'Échec d’enregistrement • Double alerte défaut',
                dedupeKey: `test-err-${Date.now()}`,
              })
            }
          >
            <Ionicons name="alert-circle-outline" size={15} color={colors.dangerText} />
            <Text style={[s.testBtnText, { color: colors.dangerText }]}>Tester défaut</Text>
          </TouchableOpacity>
        </View>
      </Card>

      {(canSeeTerminals || canSeePointages) && (
        <>
          <Text style={s.sectionTitle}>Alertes en cours</Text>

          <Card style={{ marginBottom: 10 }}>
            {entList.length > 1 && (
              <SearchableEnterpriseSelect
                entreprises={entList}
                value={selectedEntId}
                allowAll
                onChange={(val) => selectEntreprise(val)}
                style={{ marginBottom: 10 }}
              />
            )}

            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: canSeePointages ? 8 : 0 }}>
              {[
                { id: 'toutes', label: 'Toutes' },
                ...(canSeeTerminals ? [{ id: 'offline', label: `Hors ligne (${offlineTerminals.length})` }] : []),
                ...(canSeePointages ? [{ id: 'retards', label: `Retards (${recentLates.length})` }] : []),
                ...(canSeePointages ? [{ id: 'rejets', label: `Rejets (${unknownScans.length})` }] : []),
              ].map((t) => {
                const active = alertType === t.id;
                return (
                  <TouchableOpacity
                    key={t.id}
                    style={[s.chip, active && s.chipActive]}
                    onPress={() => setAlertType(t.id)}
                  >
                    <Text style={[s.chipText, active && s.chipTextActive]}>{t.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {canSeePointages && (
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {[
                  { id: 'today', label: "Aujourd'hui" },
                  { id: '48h', label: '48h' },
                  { id: 'all', label: 'Tout' },
                ].map((w) => {
                  const active = alertWindow === w.id;
                  return (
                    <TouchableOpacity
                      key={w.id}
                      style={[s.winChip, active && s.winChipActive]}
                      onPress={() => setAlertWindow(w.id)}
                    >
                      <Text style={[s.winChipText, active && s.winChipTextActive]}>{w.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </Card>

          {!hasAlerts ? (
            <Card>
              <Text style={[s.muted, { textAlign: 'center' }]}>
                Aucune alerte active pour ce filtre.
              </Text>
            </Card>
          ) : (
            <>
              {showOffline &&
                offlineTerminals.map((p) => (
                  <Card key={`off-${p.id}`}>
                    <View style={s.alertRow}>
                      <Ionicons name="cloud-offline" size={18} color={colors.danger} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={s.prefTitle}>Pointeuse hors ligne : {p.nom || p.serial}</Text>
                        <Text style={s.muted}>
                          {p.serial || p.code_bios}
                          {p.last_seen || p.derniere_connexion
                            ? ` • Vue : ${formatDateTime(p.last_seen || p.derniere_connexion)}`
                            : ''}
                        </Text>
                      </View>
                      <View style={{ flexShrink: 0 }}>
                        <Badge label="Critique" tone="danger" />
                      </View>
                    </View>
                  </Card>
                ))}

              {showLates &&
                recentLates.map((pt, idx) => (
                  <Card key={`late-${pt.id || idx}`}>
                    <View style={s.alertRow}>
                      <Ionicons name="time" size={18} color={colors.warning} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={s.prefTitle}>Retard : {getEmpName(pt)}</Text>
                        <Text style={s.muted}>
                          {pt.retard_minutes ? `+${pt.retard_minutes} min` : 'Retard signalé'}
                          {pt.date_heure || pt.date || pt.horodatage
                            ? ` • ${formatDateTime(pt.date_heure || pt.date || pt.horodatage)}`
                            : ''}
                        </Text>
                      </View>
                      <View style={{ flexShrink: 0 }}>
                        <Badge label="Retard" tone="warning" />
                      </View>
                    </View>
                  </Card>
                ))}

              {showUnknowns &&
                unknownScans.map((pt, idx) => (
                  <Card key={`unk-${pt.id || idx}`}>
                    <View style={s.alertRow}>
                      <Ionicons name="alert-circle" size={18} color={colors.danger} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={s.prefTitle}>
                          Empreinte {pt.resultat === 'refuse' ? 'refusée' : 'inconnue'}
                        </Text>
                        <Text style={s.muted}>
                          {pt.serial_pointeuse || 'Pointeuse'} •{' '}
                          {formatDateTime(pt.date_heure || pt.date || pt.horodatage)}
                        </Text>
                      </View>
                      <View style={{ flexShrink: 0 }}>
                        <Badge label={pt.resultat || 'Inconnu'} tone="danger" />
                      </View>
                    </View>
                  </Card>
                ))}
            </>
          )}
        </>
      )}

      {(isSuperAdmin || (isAdmin && logsList.length > 0)) && (
        <Card style={{ marginTop: 12 }}>
          <View style={[s.headerRow, { justifyContent: 'space-between' }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="document-text-outline" size={18} color={colors.primary} />
              <Text style={s.cardTitle}>Journal d&apos;activité Admin</Text>
            </View>
            {logsList.length > 10 && (
              <TouchableOpacity onPress={() => setShowAllLogs((v) => !v)}>
                <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 12.5 }}>
                  {showAllLogs ? 'Réduire' : `Voir tout (${Math.min(40, logsList.length)})`}
                </Text>
              </TouchableOpacity>
            )}
          </View>

          {adminLogs.isLoading ? (
            <Text style={s.muted}>Chargement du journal...</Text>
          ) : visibleLogs.length === 0 ? (
            <Text style={s.muted}>Aucune action administrative enregistrée récemment.</Text>
          ) : (
            visibleLogs.map((log, idx) => {
              const title = log.action || log.type || log.event || 'Action admin';
              const detail = log.description || log.details || log.message;
              const actor = log.utilisateur_email || log.user_email || log.auteur;
              const ts = formatDateTime(log.created_at || log.date || log.timestamp);
              return (
                <View key={log.id || idx} style={s.logRow}>
                  <View style={{ flex: 1, minWidth: 0, marginRight: 8 }}>
                    <Text style={s.prefTitle}>{title}</Text>
                    {(detail || actor) && (
                      <Text style={s.muted}>{[actor, detail].filter(Boolean).join(' • ')}</Text>
                    )}
                  </View>
                  {ts ? <Text style={s.logTime}>{ts}</Text> : null}
                </View>
              );
            })
          )}
        </Card>
      )}
    </ScrollView>
  );
}

const makeSForTheme = () => StyleSheet.create({
  container: { flex: 1, padding: spacing.md, backgroundColor: colors.background },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  prefRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  prefTitle: { fontSize: 14, fontWeight: '600', color: colors.text },
  muted: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: colors.text, marginTop: 6, marginBottom: 10 },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    marginRight: 6,
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.text },
  chipTextActive: { color: '#fff' },
  winChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
  },
  winChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  winChipText: { fontSize: 11.5, fontWeight: '600', color: colors.textMuted },
  winChipTextActive: { color: '#fff' },
  alertRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingVertical: 9,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  logTime: { fontSize: 11.5, color: colors.textMuted },
  testRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  testBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  testBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
});
let s = makeSForTheme();
