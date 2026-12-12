import React, { useMemo, useState } from 'react';
import { ScrollView, View, Text, TouchableOpacity, StyleSheet, RefreshControl } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import client from '../../../services/http/client';
import { useEntreprises } from '../../entreprises/hooks';
import { pointeusesApi } from '../../pointeuses/api';
import { pointagesApi } from '../../pointages/api';
import { employesApi } from '../../employes/api';
import { useAuth } from '../../../hooks/useAuth';
import { useScope } from '../../../context/ScopeContext';
import { METHODE_LABELS } from '../../../modules/registry';
import Can from '../../../components/Can';
import { ACCESS } from '../../../config/access';
import SearchableEnterpriseSelect from '../../../components/ui/SearchableEnterpriseSelect';
import Card from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import { isTerminalOnline } from '../../../utils/terminalUtils';
import InstallationPvModal from '../../../components/InstallationPvModal';
import { colors } from '../../../theme/colors';
import { spacing, radius } from '../../../theme/spacing';
import { useThemeStyles } from '../../../theme/useThemeStyles';

function getLocalTodayStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isSameLocalDay(raw, todayStr) {
  if (!raw) return false;
  const s = String(raw);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s === todayStr;
  const dt = new Date(s);
  if (Number.isNaN(dt.getTime())) return s.startsWith(todayStr);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}` === todayStr;
}

function isRetardPointage(pt) {
  return Boolean(
    pt?.statut_presence === 'retard' ||
      pt?.en_retard ||
      (pt?.retard_minutes && Number(pt.retard_minutes) > 0)
  );
}

function formatScanTime(raw) {
  if (!raw) return '—';
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return String(raw);
  return dt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

export default function SuperAdminDashboard({ onNavigateSpace, onInstallTerminal }) {
  s = useThemeStyles(makeSForTheme);

  const { user } = useAuth();
  const { selectedEntId, selectEntreprise } = useScope();
  const [pvOpen, setPvOpen] = useState(false);
  const todayStr = getLocalTodayStr();
  const todayReadable = useMemo(
    () =>
      new Date().toLocaleDateString('fr-FR', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      }),
    []
  );

  const entreprises = useEntreprises();
  const entList = entreprises.data || [];
  const activeEntId =
    selectedEntId && entList.some((e) => String(e.id) === String(selectedEntId))
      ? String(selectedEntId)
      : '';
  const selectedEntObj = entList.find((e) => String(e.id) === activeEntId) || null;

  const entMap = useMemo(
    () => Object.fromEntries(entList.map((e) => [String(e.id), e.nom])),
    [entList]
  );

  const health = useQuery({
    queryKey: ['health'],
    queryFn: async () => {
      try {
        const { data } = await client.get('/health');
        return { state: 'ok', db: data?.db ?? true, mqtt: data?.mqtt ?? true };
      } catch (e) {
        if (e.status === 503) {
          return {
            state: 'degraded',
            db: e.data?.db ?? false,
            mqtt: e.data?.mqtt ?? false,
          };
        }
        throw e;
      }
    },
    retry: false,
    refetchInterval: 60000,
  });

  const pointeusesQuery = useQuery({
    queryKey: ['dashboard-pointeuses'],
    queryFn: () => pointeusesApi.list().catch(() => []),
    refetchInterval: 30000,
  });

  const todayPointagesQuery = useQuery({
    queryKey: ['dashboard-pointages-today', activeEntId, todayStr],
    queryFn: async () => {
      try {
        const res = await pointagesApi.list({
          entreprise_id: activeEntId || undefined,
          date: todayStr,
          limit: 200,
        });
        return res?.items || [];
      } catch {
        return [];
      }
    },
    refetchInterval: 30000,
  });

  const employesLookupQuery = useQuery({
    queryKey: ['dashboard-employes-lookup', activeEntId],
    queryFn: () =>
      employesApi
        .list({ entreprise_id: activeEntId || undefined, statut: 'tous', limit: 500 })
        .catch(() => []),
    retry: false,
  });

  const statsQuery = useQuery({
    queryKey: ['admin-stats-summary'],
    queryFn: async () => {
      try {
        return await pointagesApi.stats();
      } catch {
        return null;
      }
    },
    retry: false,
    refetchInterval: 60000,
  });

  const activityLogs = useQuery({
    queryKey: ['admin-logs'],
    queryFn: async () => {
      try {
        return await pointagesApi.logs();
      } catch {
        return [];
      }
    },
    retry: false,
  });

  const filteredPointeuses = useMemo(() => {
    const all = Array.isArray(pointeusesQuery.data) ? pointeusesQuery.data : [];
    if (!activeEntId) return all;
    return all.filter((p) => String(p.entreprise_id || '') === activeEntId);
  }, [pointeusesQuery.data, activeEntId]);

  const terminalStats = useMemo(() => {
    const online = filteredPointeuses.filter(isTerminalOnline);
    const offline = filteredPointeuses.filter((p) => !isTerminalOnline(p));
    const weakWifi = filteredPointeuses.filter(
      (p) => p.rssi != null && Number(p.rssi) < -80
    );
    const pendingSync = filteredPointeuses.filter(
      (p) => Number(p.offline_pending || 0) > 0
    );
    return {
      total: filteredPointeuses.length,
      onlineCount: online.length,
      offline,
      weakWifi,
      pendingSync,
    };
  }, [filteredPointeuses]);

  const empNameMap = useMemo(
    () =>
      Object.fromEntries(
        (employesLookupQuery.data || []).map((e) => [
          String(e.id),
          [e.prenom, e.nom].filter(Boolean).join(' '),
        ])
      ),
    [employesLookupQuery.data]
  );

  const todayScans = useMemo(() => {
    const raw = Array.isArray(todayPointagesQuery.data) ? todayPointagesQuery.data : [];
    const matching = raw.filter((pt) => {
      const ts = pt.date || pt.date_heure || pt.horodatage || pt.cree_le;
      return isSameLocalDay(ts, todayStr);
    });
    return [...matching].sort((a, b) => {
      const ta = new Date(a.date || a.date_heure || a.horodatage || a.cree_le || 0).getTime();
      const tb = new Date(b.date || b.date_heure || b.horodatage || b.cree_le || 0).getTime();
      return tb - ta;
    });
  }, [todayPointagesQuery.data, todayStr]);

  const retardsCount = useMemo(() => {
    if (!activeEntId && statsQuery.data?.retards_jour != null && todayScans.length === 0) {
      return Number(statsQuery.data.retards_jour);
    }
    return todayScans.filter(isRetardPointage).length;
  }, [activeEntId, statsQuery.data, todayScans]);

  const rejetsScans = useMemo(
    () =>
      todayScans.filter((pt) => {
        const res = String(pt.resultat || '').toLowerCase();
        return res === 'refuse' || res === 'inconnu';
      }),
    [todayScans]
  );

  const totalScansToday =
    !activeEntId && todayScans.length === 0 && statsQuery.data?.pointages_aujourd_hui != null
      ? Number(statsQuery.data.pointages_aujourd_hui)
      : todayScans.length;

  const refresh = () => {
    entreprises.refetch();
    health.refetch();
    pointeusesQuery.refetch();
    todayPointagesQuery.refetch();
    statsQuery.refetch();
    activityLogs.refetch();
  };

  const healthBadge = health.isLoading
    ? ['Test...', 'neutral']
    : health.isError
      ? ['Hors ligne', 'danger']
      : health.data?.state === 'degraded'
        ? ['Dégradé', 'warning']
        : ['En ligne', 'success'];

  const hasAlerts =
    terminalStats.offline.length > 0 ||
    terminalStats.weakWifi.length > 0 ||
    terminalStats.pendingSync.length > 0 ||
    rejetsScans.length > 0;

  return (
    <ScrollView
      style={s.container}
      contentContainerStyle={{ paddingBottom: 32 }}
      refreshControl={
        <RefreshControl
          refreshing={
            entreprises.isRefetching ||
            health.isRefetching ||
            pointeusesQuery.isRefetching ||
            todayPointagesQuery.isRefetching
          }
          onRefresh={refresh}
        />
      }
    >
      <Text style={s.hello}>Bienvenue 👋</Text>
      <Text style={s.muted} numberOfLines={1}>
        {user?.email} · {todayReadable}
      </Text>

      {entList.length > 0 && (
        <View style={{ marginTop: 12 }}>
          <SearchableEnterpriseSelect
            entreprises={entList}
            value={activeEntId}
            allowAll
            allLabel="— Toutes les entreprises —"
            onChange={(val) => selectEntreprise(val)}
          />
        </View>
      )}

      <View style={s.row}>
        <TouchableOpacity
          style={s.halfTouch}
          activeOpacity={0.75}
          onPress={() => onNavigateSpace?.('organisation', 'entreprises')}
        >
          <Card style={s.halfCard}>
            <Text style={s.big}>
              {selectedEntObj
                ? selectedEntObj.compteurs?.employes ?? '1'
                : statsQuery.data?.entreprises ?? entList.length ?? '–'}
            </Text>
            <Text style={s.kpiTitle}>{selectedEntObj ? 'Employés' : 'Entreprises'}</Text>
            <Text style={s.kpiSub} numberOfLines={1}>
              {selectedEntObj ? `${selectedEntObj.nom} →` : 'Voir organisation →'}
            </Text>
          </Card>
        </TouchableOpacity>

        <TouchableOpacity
          style={s.halfTouch}
          activeOpacity={0.75}
          onPress={() => onNavigateSpace?.('admin', 'equipements')}
        >
          <Card style={s.halfCard}>
            <Text style={s.big}>
              {pointeusesQuery.isLoading ? '–' : terminalStats.total}
            </Text>
            <Text style={s.kpiTitle}>Équipements</Text>
            <Text style={s.kpiSub} numberOfLines={1}>
              {pointeusesQuery.isLoading
                ? 'Chargement...'
                : terminalStats.total === 0
                  ? 'Aucune borne →'
                  : `${terminalStats.onlineCount} en ligne · ${terminalStats.offline.length} off`}
            </Text>
          </Card>
        </TouchableOpacity>
      </View>

      <View style={s.row}>
        <TouchableOpacity
          style={s.halfTouch}
          activeOpacity={0.75}
          onPress={() => onNavigateSpace?.('presences', 'historique')}
        >
          <Card style={s.halfCard}>
            <Text style={[s.big, { color: colors.success }]}>
              {todayPointagesQuery.isLoading ? '–' : totalScansToday}
            </Text>
            <Text style={s.kpiTitle}>Pointages du jour</Text>
            <Text
              style={[s.kpiSub, rejetsScans.length > 0 && { color: colors.danger }]}
              numberOfLines={1}
            >
              {rejetsScans.length > 0
                ? `${rejetsScans.length} rejet(s) →`
                : 'Voir historique →'}
            </Text>
          </Card>
        </TouchableOpacity>

        <TouchableOpacity
          style={s.halfTouch}
          activeOpacity={0.75}
          onPress={() => onNavigateSpace?.('presences', 'presences')}
        >
          <Card style={s.halfCard}>
            <Text style={[s.big, { color: colors.warning }]}>
              {todayPointagesQuery.isLoading ? '–' : retardsCount}
            </Text>
            <Text style={s.kpiTitle}>Retards du jour</Text>
            <Text style={s.kpiSub} numberOfLines={1}>
              Présences jour →
            </Text>
          </Card>
        </TouchableOpacity>
      </View>

      {/* À surveiller maintenant */}
      <Card style={{ marginTop: 12 }}>
        <View style={s.alertHeader}>
          <View style={s.alertTitleRow}>
            <Ionicons
              name={hasAlerts ? 'warning-outline' : 'checkmark-circle-outline'}
              size={17}
              color={hasAlerts ? colors.warning : colors.success}
            />
            <Text style={[s.sectionTitle, { marginBottom: 0 }]}>
              {hasAlerts ? 'À surveiller maintenant' : 'Parc opérationnel'}
            </Text>
          </View>
          {!hasAlerts && (
            <Text style={{ fontSize: 12, color: colors.success, fontWeight: '600' }}>
              Aucune alerte
            </Text>
          )}
        </View>

        {hasAlerts && (
          <View style={{ gap: 8, marginTop: 10 }}>
            {terminalStats.offline.length > 0 && (
              <TouchableOpacity
                style={s.alertBoxDanger}
                onPress={() => onNavigateSpace?.('mod_biometrie', 'pointeuses')}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.alertBoxDangerTitle}>
                    {terminalStats.offline.length} borne(s) hors ligne
                  </Text>
                  <Text style={s.alertBoxDangerSub} numberOfLines={2}>
                    {terminalStats.offline
                      .slice(0, 3)
                      .map((p) => p.nom || p.serial || p.code_bios)
                      .join(', ')}
                  </Text>
                </View>
                <Text style={s.alertActionDanger}>Diagnostiquer →</Text>
              </TouchableOpacity>
            )}

            {(terminalStats.weakWifi.length > 0 || terminalStats.pendingSync.length > 0) && (
              <TouchableOpacity
                style={s.alertBoxWarn}
                onPress={() => onNavigateSpace?.('mod_biometrie', 'pointeuses')}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.alertBoxWarnTitle}>Qualité réseau / synchronisation</Text>
                  <Text style={s.alertBoxWarnSub}>
                    {[
                      terminalStats.weakWifi.length > 0
                        ? `${terminalStats.weakWifi.length} Wi-Fi faible`
                        : null,
                      terminalStats.pendingSync.length > 0
                        ? `${terminalStats.pendingSync.length} avec attente`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                <Text style={s.alertActionWarn}>Ouvrir →</Text>
              </TouchableOpacity>
            )}

            {rejetsScans.length > 0 && (
              <TouchableOpacity
                style={s.alertBoxDanger}
                onPress={() => onNavigateSpace?.('presences', 'historique')}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.alertBoxDangerTitle}>
                    {rejetsScans.length} rejet(s) / empreinte(s) inconnue(s)
                  </Text>
                  <Text style={s.alertBoxDangerSub}>
                    Touchez pour vérifier les pointages d&apos;aujourd&apos;hui
                  </Text>
                </View>
                <Text style={s.alertActionDanger}>Voir →</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </Card>

      <Card>
        <Text style={s.sectionTitle}>État de l&apos;infrastructure</Text>
        <View style={s.badgesWrap}>
          <Badge label={`Serveur : ${healthBadge[0]}`} tone={healthBadge[1]} />
          <Badge
            label={`Base Turso : ${health.data?.db ? 'Connectée' : 'Vérification...'}`}
            tone={health.data?.db ? 'success' : 'neutral'}
          />
          <Badge
            label={`MQTT EMQX : ${health.data?.mqtt ? 'Connecté' : 'Vérification...'}`}
            tone={health.data?.mqtt ? 'success' : 'neutral'}
          />
        </View>
      </Card>

      {/* Raccourcis harmonisés Web & Mobile */}
      <View style={s.actionsRow}>
        <Can rule={ACCESS.equipements}>
          <TouchableOpacity
            style={[s.actionBtn, { backgroundColor: colors.primary }]}
            onPress={() => onNavigateSpace?.('admin', 'equipements')}
          >
            <Text style={s.actionBtnTextWhite}>Équipements & Licences</Text>
          </TouchableOpacity>
        </Can>
        <Can rule={ACCESS.genererBios}>
          <TouchableOpacity
            style={[s.actionBtn, { backgroundColor: colors.success }]}
            onPress={onInstallTerminal}
          >
            <Text style={s.actionBtnTextWhite}>Assistant BIOS</Text>
          </TouchableOpacity>
        </Can>
      </View>

      <View style={s.actionsRow}>
        <TouchableOpacity
          style={s.actionBtnOutline}
          onPress={() => onNavigateSpace?.('organisation', 'entreprises')}
        >
          <Text style={s.actionBtnText}>Organisation & RH</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={s.actionBtnOutline}
          onPress={() => onNavigateSpace?.('mod_biometrie', 'pointeuses')}
        >
          <Text style={s.actionBtnText}>Module Biométrie</Text>
        </TouchableOpacity>
      </View>

      <View style={s.actionsRow}>
        <TouchableOpacity
          style={s.actionBtnOutline}
          onPress={() => onNavigateSpace?.('mod_qrcode', 'sites_qr')}
        >
          <Text style={s.actionBtnText}>Module QR Code</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={s.actionBtnOutline}
          onPress={() => onNavigateSpace?.('mod_rfid', 'lecteurs')}
        >
          <Text style={s.actionBtnText}>Module RFID</Text>
        </TouchableOpacity>
      </View>

      <View style={s.actionsRow}>
        <TouchableOpacity
          style={s.actionBtnOutline}
          onPress={() => onNavigateSpace?.('presences', 'presences')}
        >
          <Text style={s.actionBtnText}>Présences & Exports</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={s.actionBtnOutline}
          onPress={() => onNavigateSpace?.('presences', 'historique')}
        >
          <Text style={s.actionBtnText}>Historique pointages</Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity
        style={[
          s.actionBtnOutline,
          {
            marginBottom: spacing.sm,
            backgroundColor: colors.accentSurface,
            borderColor: colors.primary,
          },
        ]}
        onPress={() => setPvOpen(true)}
      >
        <Text style={[s.actionBtnText, { color: colors.primary, fontWeight: '700' }]}>
          PV & Recette d&apos;installation client
        </Text>
      </TouchableOpacity>

      {/* Derniers pointages du jour */}
      <Card style={{ marginTop: 4 }}>
        <View style={s.alertHeader}>
          <Text style={[s.sectionTitle, { marginBottom: 0 }]}>Derniers pointages du jour</Text>
          <TouchableOpacity onPress={() => onNavigateSpace?.('presences', 'historique')}>
            <Text style={{ fontSize: 12, fontWeight: '700', color: colors.primary }}>
              Tout voir →
            </Text>
          </TouchableOpacity>
        </View>

        {todayScans.length === 0 ? (
          <Text style={[s.muted, { marginTop: 8, fontSize: 13 }]}>
            Aucun pointage enregistré aujourd&apos;hui{selectedEntObj ? ` pour ${selectedEntObj.nom}` : ''}.
          </Text>
        ) : (
          todayScans.slice(0, 5).map((pt, i) => {
            const empName =
              [pt.employe_prenom || pt.employe?.prenom, pt.employe_nom || pt.employe?.nom]
                .filter(Boolean)
                .join(' ') ||
              pt.nom ||
              empNameMap[String(pt.employe_id)] ||
              (pt.employe_id ? `Employé #${pt.employe_id}` : 'Empreinte inconnue');
            const meth =
              METHODE_LABELS[String(pt.methode || 'biometrie').toLowerCase()] ||
              pt.methode ||
              'Biométrie';
            const entNom = pt.entreprise_nom || entMap[String(pt.entreprise_id)] || '';
            const borne = pt.pointeuse_nom || pt.serial_pointeuse || pt.pointeuse_serial || '';
            const time = formatScanTime(pt.date || pt.date_heure || pt.horodatage || pt.cree_le);
            const isRetard = isRetardPointage(pt);
            const isReject = pt.resultat === 'refuse' || pt.resultat === 'inconnu';
            const isSortie = (pt.type_pointage || pt.type) === 'sortie';
            const statusText = isReject
              ? pt.resultat === 'inconnu'
                ? 'Inconnu'
                : 'Refusé'
              : isRetard
                ? `Retard${pt.retard_minutes ? ` (+${pt.retard_minutes}m)` : ''}`
                : isSortie
                  ? 'Sortie'
                  : 'Entrée';
            const statusColor = isReject
              ? colors.danger
              : isRetard
                ? colors.warning
                : isSortie
                  ? colors.textMuted
                  : colors.success;

            return (
              <View
                key={pt.id || i}
                style={[
                  s.scanRow,
                  i === Math.min(todayScans.length, 5) - 1 && { borderBottomWidth: 0 },
                ]}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.scanEmp} numberOfLines={1}>
                    {empName}
                  </Text>
                  <Text style={s.scanMeta} numberOfLines={1}>
                    {[time, meth, entNom || null, borne || null].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <Text style={[s.scanStatus, { color: statusColor }]}>{statusText}</Text>
              </View>
            );
          })
        )}
      </Card>

      {activityLogs.data?.length > 0 && (
        <Card>
          <Text style={s.sectionTitle}>Activité récente</Text>
          {activityLogs.data.slice(0, 5).map((log, i) => (
            <View key={log.id || i} style={s.logRow}>
              <Text style={s.logText}>{log.action || log.description || 'Événement'}</Text>
              {log.cree_le && (
                <Text style={s.logDate}>{new Date(log.cree_le).toLocaleString('fr-FR')}</Text>
              )}
            </View>
          ))}
        </Card>
      )}

      <InstallationPvModal
        visible={pvOpen}
        onClose={() => setPvOpen(false)}
        initialEntrepriseId={activeEntId || ''}
      />
    </ScrollView>
  );
}

const makeSForTheme = () => StyleSheet.create({
  container: { flex: 1, padding: spacing.md, backgroundColor: colors.background },
  hello: { fontSize: 22, fontWeight: '700', color: colors.text },
  muted: { color: colors.textMuted, flexShrink: 1 },
  big: { fontSize: 26, fontWeight: '700', color: colors.primary },
  row: { flexDirection: 'row', gap: 10, marginTop: spacing.sm },
  halfTouch: { flex: 1, minWidth: 0 },
  halfCard: { marginBottom: 0 },
  kpiTitle: { fontSize: 13, fontWeight: '600', color: colors.text, marginTop: 2 },
  kpiSub: { fontSize: 11, color: colors.textMuted, marginTop: 2 },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: colors.text, marginBottom: 10 },
  badgesWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  alertHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  alertTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, minWidth: 0 },
  alertBoxDanger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    padding: 10,
    borderRadius: 8,
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
  },
  alertBoxDangerTitle: { fontSize: 12, fontWeight: '700', color: colors.dangerText },
  alertBoxDangerSub: { fontSize: 11, color: colors.dangerText, marginTop: 2 },
  alertActionDanger: { fontSize: 11, fontWeight: '700', color: colors.danger, flexShrink: 0 },
  alertBoxWarn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    padding: 10,
    borderRadius: 8,
    backgroundColor: colors.warningSoft,
    borderWidth: 1,
    borderColor: colors.warningBorder,
  },
  alertBoxWarnTitle: { fontSize: 12, fontWeight: '700', color: colors.warningText },
  alertBoxWarnSub: { fontSize: 11, color: colors.warningText, marginTop: 2 },
  alertActionWarn: { fontSize: 11, fontWeight: '700', color: colors.warning, flexShrink: 0 },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: spacing.sm },
  actionBtn: {
    flex: 1,
    minWidth: '46%',
    minHeight: 44,
    paddingHorizontal: 10,
    paddingVertical: 11,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnOutline: {
    flex: 1,
    minWidth: '46%',
    minHeight: 44,
    paddingHorizontal: 10,
    paddingVertical: 11,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  actionBtnTextWhite: { color: '#fff', fontWeight: '600', fontSize: 13, textAlign: 'center' },
  actionBtnText: { color: colors.text, fontWeight: '600', fontSize: 13, textAlign: 'center' },
  scanRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  scanEmp: { fontSize: 13, fontWeight: '600', color: colors.text },
  scanMeta: { fontSize: 11, color: colors.textMuted, marginTop: 2 },
  scanStatus: { fontSize: 12, fontWeight: '700', flexShrink: 0 },
  logRow: { paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.border },
  logText: { color: colors.text, fontWeight: '500', fontSize: 13, flexShrink: 1 },
  logDate: { color: colors.textMuted, fontSize: 11 },
});
let s = makeSForTheme();
