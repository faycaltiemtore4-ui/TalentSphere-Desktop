import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  RefreshCw,
  Cpu,
  Clock,
  FileText,
  Wrench,
  Building2,
  QrCode,
  CreditCard,
  Blocks,
  AlertTriangle,
  WifiOff,
  CheckCircle2,
  ArrowRight,
  ClipboardCheck,
} from 'lucide-react';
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
import { spacing } from '../../../theme/spacing';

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
  const entList = useMemo(() => entreprises.data || [], [entreprises.data]);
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
    refetchInterval: 120000,
    refetchIntervalInBackground: false,
  });

  const pointeusesQuery = useQuery({
    queryKey: ['dashboard-pointeuses'],
    queryFn: () => pointeusesApi.list().catch(() => []),
    refetchInterval: 120000,
    refetchIntervalInBackground: false,
  });

  const todayPointagesQuery = useQuery({
    queryKey: ['dashboard-pointages-today', activeEntId, todayStr],
    queryFn: async () => {
      try {
        const res = await pointagesApi.list({
          entreprise_id: activeEntId || undefined,
          date: todayStr,
          limit: 500,
        });
        return res?.items || [];
      } catch {
        return [];
      }
    },
    refetchInterval: 120000,
    refetchIntervalInBackground: false,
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
    refetchInterval: 120000,
    refetchIntervalInBackground: false,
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

  const isRefreshing =
    entreprises.isRefetching ||
    health.isRefetching ||
    pointeusesQuery.isRefetching ||
    todayPointagesQuery.isRefetching;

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

  const failed = [entreprises, statsQuery, pointeusesQuery, todayPointagesQuery, employesLookupQuery].some((query) => query.isError);
  return (
    <div>
      {failed && <div role="alert" style={{marginBottom: 12, color: '#9a3412'}}>Certaines données n’ont pas pu être chargées. Les totaux affichés peuvent être incomplets. Actualisez pour réessayer.</div>}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 700, color: colors.text }}>Bienvenue 👋</div>
          <div style={{ color: colors.textMuted, marginTop: 2, fontSize: 13 }}>
            {user?.email} · {todayReadable}
          </div>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={refresh}
          title="Actualiser"
          disabled={isRefreshing}
        >
          <RefreshCw
            size={18}
            style={isRefreshing ? { animation: 'spin 0.8s linear infinite' } : undefined}
          />
        </button>
      </div>

      {/* Filtre rapide entreprise */}
      {entList.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <SearchableEnterpriseSelect
            entreprises={entList}
            value={activeEntId}
            allowAll
            allLabel="— Toutes les entreprises —"
            onChange={(val) => selectEntreprise(val)}
          />
        </div>
      )}

      {/* Compteurs KPI cliquables */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 12,
          marginTop: spacing.md,
        }}
      >
        <Card
          style={{ marginBottom: 0 }}
          onClick={() => onNavigateSpace?.('organisation', 'entreprises')}
        >
          <div
            style={{
              fontSize: 28,
              fontWeight: 700,
              color: colors.primary,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {selectedEntObj
              ? selectedEntObj.compteurs?.employes ?? '1'
              : statsQuery.data?.entreprises ?? entList.length ?? '–'}
          </div>
          <div style={{ color: colors.text, fontWeight: 600, fontSize: 13, marginTop: 4 }}>
            {selectedEntObj ? 'Employés' : 'Entreprises'}
          </div>
          <div style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>
            {selectedEntObj
              ? `${selectedEntObj.nom} · Voir fiche →`
              : 'Voir l’organisation →'}
          </div>
        </Card>

        <Card
          style={{ marginBottom: 0 }}
          onClick={() => onNavigateSpace?.('admin', 'equipements')}
        >
          <div
            style={{
              fontSize: 28,
              fontWeight: 700,
              color: colors.primary,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {pointeusesQuery.isLoading ? '–' : terminalStats.total}
          </div>
          <div style={{ color: colors.text, fontWeight: 600, fontSize: 13, marginTop: 4 }}>
            Équipements
          </div>
          <div style={{ color: colors.textMuted, fontSize: 11, marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
            {pointeusesQuery.isLoading
              ? 'Chargement...'
              : terminalStats.total === 0
                ? 'Aucune borne →'
                : `${terminalStats.onlineCount} en ligne · ${terminalStats.offline.length} hors ligne`}
          </div>
        </Card>

        <Card
          style={{ marginBottom: 0 }}
          onClick={() => onNavigateSpace?.('presences', 'historique')}
        >
          <div
            style={{
              fontSize: 28,
              fontWeight: 700,
              color: colors.success,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {todayPointagesQuery.isLoading ? '–' : totalScansToday}
          </div>
          <div style={{ color: colors.text, fontWeight: 600, fontSize: 13, marginTop: 4 }}>
            Pointages du jour
          </div>
          <div style={{ color: rejetsScans.length > 0 ? colors.danger : colors.textMuted, fontSize: 11, marginTop: 2 }}>
            {rejetsScans.length > 0
              ? `${rejetsScans.length} rejet(s) · Historique →`
              : 'Voir l’historique →'}
          </div>
        </Card>

        <Card
          style={{ marginBottom: 0 }}
          onClick={() => onNavigateSpace?.('presences', 'presences')}
        >
          <div
            style={{
              fontSize: 28,
              fontWeight: 700,
              color: colors.warning,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {todayPointagesQuery.isLoading ? '–' : retardsCount}
          </div>
          <div style={{ color: colors.text, fontWeight: 600, fontSize: 13, marginTop: 4 }}>
            Retards du jour
          </div>
          <div style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>
            Feuille de présences →
          </div>
        </Card>
      </div>

      {/* Bloc À surveiller maintenant */}
      <Card style={{ marginTop: 12 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: hasAlerts ? 10 : 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14, fontWeight: 700, color: colors.text }}>
            {hasAlerts ? (
              <AlertTriangle size={16} color={colors.warning} />
            ) : (
              <CheckCircle2 size={16} color={colors.success} />
            )}
            <span>{hasAlerts ? 'À surveiller maintenant' : 'Parc opérationnel'}</span>
          </div>
          {!hasAlerts && (
            <span style={{ fontSize: 12, color: colors.success, fontWeight: 600 }}>
              Aucune alerte active
            </span>
          )}
        </div>

        {hasAlerts && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {terminalStats.offline.length > 0 && (
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 10px',
                  borderRadius: 8,
                  backgroundColor: colors.dangerSoft,
                  border: `1px solid ${colors.dangerBorder}`,
                }}
              >
                <div style={{ fontSize: 12, color: colors.dangerText, flex: 1 }}>
                  <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5 }}>
                    <WifiOff size={13} />
                    <span>{terminalStats.offline.length} borne(s) hors ligne</span>
                  </div>
                  <div style={{ marginTop: 2, color: colors.dangerText, opacity: 0.9 }}>
                    {terminalStats.offline
                      .slice(0, 3)
                      .map((p) => p.nom || p.serial || p.code_bios)
                      .join(', ')}
                    {terminalStats.offline.length > 3 ? ` +${terminalStats.offline.length - 3}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateSpace?.('mod_biometrie', 'pointeuses')}
                  style={{
                    border: 'none',
                    backgroundColor: colors.danger,
                    color: '#fff',
                    borderRadius: 6,
                    padding: '6px 10px',
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  Diagnostiquer
                </button>
              </div>
            )}

            {(terminalStats.weakWifi.length > 0 || terminalStats.pendingSync.length > 0) && (
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 10px',
                  borderRadius: 8,
                  backgroundColor: colors.warningSoft,
                  border: `1px solid ${colors.warningBorder}`,
                }}
              >
                <div style={{ fontSize: 12, color: colors.warningText, flex: 1 }}>
                  <div style={{ fontWeight: 700 }}>Qualité réseau / synchronisation</div>
                  <div style={{ marginTop: 2 }}>
                    {[
                      terminalStats.weakWifi.length > 0
                        ? `${terminalStats.weakWifi.length} Wi-Fi faible`
                        : null,
                      terminalStats.pendingSync.length > 0
                        ? `${terminalStats.pendingSync.length} borne(s) avec pointages en attente`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateSpace?.('mod_biometrie', 'pointeuses')}
                  style={{
                    border: 'none',
                    backgroundColor: colors.warning,
                    color: '#fff',
                    borderRadius: 6,
                    padding: '6px 10px',
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  Ouvrir
                </button>
              </div>
            )}

            {rejetsScans.length > 0 && (
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 10px',
                  borderRadius: 8,
                  backgroundColor: colors.dangerSoft,
                  border: `1px solid ${colors.dangerBorder}`,
                }}
              >
                <div style={{ fontSize: 12, color: colors.dangerText, flex: 1 }}>
                  <div style={{ fontWeight: 700 }}>
                    {rejetsScans.length} rejet(s) ou empreinte(s) inconnue(s) aujourd&apos;hui
                  </div>
                  <div style={{ marginTop: 2, color: colors.dangerText, opacity: 0.9 }}>
                    Vérifiez les enrôlements ou tentatives non reconnues.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateSpace?.('presences', 'historique')}
                  style={{
                    border: 'none',
                    backgroundColor: colors.danger,
                    color: '#fff',
                    borderRadius: 6,
                    padding: '6px 10px',
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  Voir rejets
                </button>
              </div>
            )}
          </div>
        )}
      </Card>

      {/* État de l'infrastructure */}
      <Card style={{ marginTop: 12 }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: colors.text, marginBottom: 10 }}>
          État de l&apos;infrastructure
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <Badge label={`Serveur : ${healthBadge[0]}`} tone={healthBadge[1]} />
          <Badge
            label={`Base Turso : ${health.data?.db ? 'Connectée' : 'Vérification...'}`}
            tone={health.data?.db ? 'success' : 'neutral'}
          />
          <Badge
            label={`MQTT EMQX : ${health.data?.mqtt ? 'Connecté' : 'Vérification...'}`}
            tone={health.data?.mqtt ? 'success' : 'neutral'}
          />
        </div>
      </Card>

      {/* Accès directs par espace */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 16 }}>
        <Can rule={ACCESS.equipements}>
          <button
            type="button"
            onClick={() => onNavigateSpace?.('admin', 'equipements')}
            style={{
              backgroundColor: colors.primary,
              color: '#fff',
              border: 'none',
              borderRadius: 10,
              padding: 12,
              fontWeight: 600,
              fontSize: 13,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
            }}
          >
            <Blocks size={16} />
            <span>Équipements & Licences</span>
          </button>
        </Can>
        <Can rule={ACCESS.genererBios}>
          <button
            type="button"
            onClick={onInstallTerminal}
            style={{
              backgroundColor: colors.success,
              color: '#fff',
              border: 'none',
              borderRadius: 10,
              padding: 12,
              fontWeight: 600,
              fontSize: 13,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
            }}
          >
            <Wrench size={16} />
            <span>Assistant BIOS</span>
          </button>
        </Can>
        <button
          type="button"
          onClick={() => onNavigateSpace?.('organisation', 'entreprises')}
          style={{
            backgroundColor: colors.card,
            color: colors.text,
            border: `1px solid ${colors.border}`,
            borderRadius: 10,
            padding: 12,
            fontWeight: 600,
            fontSize: 13,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
          }}
        >
          <Building2 size={16} color={colors.primary} />
          <span>Organisation & RH</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigateSpace?.('mod_biometrie', 'pointeuses')}
          style={{
            backgroundColor: colors.card,
            color: colors.text,
            border: `1px solid ${colors.border}`,
            borderRadius: 10,
            padding: 12,
            fontWeight: 600,
            fontSize: 13,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
          }}
        >
          <Cpu size={16} color={colors.primary} />
          <span>Module Biométrie</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigateSpace?.('mod_qrcode', 'sites_qr')}
          style={{
            backgroundColor: colors.card,
            color: colors.text,
            border: `1px solid ${colors.border}`,
            borderRadius: 10,
            padding: 12,
            fontWeight: 600,
            fontSize: 13,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
          }}
        >
          <QrCode size={16} color={colors.teal} />
          <span>Module QR Code</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigateSpace?.('mod_rfid', 'lecteurs')}
          style={{
            backgroundColor: colors.card,
            color: colors.text,
            border: `1px solid ${colors.border}`,
            borderRadius: 10,
            padding: 12,
            fontWeight: 600,
            fontSize: 13,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
          }}
        >
          <CreditCard size={16} color={colors.violet} />
          <span>Module RFID</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigateSpace?.('presences', 'presences')}
          style={{
            backgroundColor: colors.card,
            color: colors.text,
            border: `1px solid ${colors.border}`,
            borderRadius: 10,
            padding: 12,
            fontWeight: 600,
            fontSize: 13,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
          }}
        >
          <FileText size={16} color={colors.primary} />
          <span>Présences & Exports</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigateSpace?.('presences', 'historique')}
          style={{
            backgroundColor: colors.card,
            color: colors.text,
            border: `1px solid ${colors.border}`,
            borderRadius: 10,
            padding: 12,
            fontWeight: 600,
            fontSize: 13,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
          }}
        >
          <Clock size={16} color={colors.primary} />
          <span>Historique pointages</span>
        </button>
        <button
          type="button"
          onClick={() => setPvOpen(true)}
          style={{
            gridColumn: '1 / -1',
            backgroundColor: colors.accentSurface,
            color: colors.primary,
            border: `1px solid ${colors.primary}`,
            borderRadius: 10,
            padding: 12,
            fontWeight: 700,
            fontSize: 13,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
          }}
        >
          <ClipboardCheck size={16} color={colors.primary} />
          <span>PV & Recette d&apos;installation client</span>
        </button>
      </div>

      {/* Derniers pointages du jour */}
      <Card style={{ marginBottom: 12 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 8,
          }}
        >
          <div style={{ fontSize: 14, fontWeight: 700, color: colors.text }}>
            Derniers pointages du jour
          </div>
          <button
            type="button"
            onClick={() => onNavigateSpace?.('presences', 'historique')}
            style={{
              background: 'none',
              border: 'none',
              color: colors.primary,
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <span>Tout voir</span>
            <ArrowRight size={13} />
          </button>
        </div>

        {todayScans.length === 0 ? (
          <div style={{ fontSize: 13, color: colors.textMuted, padding: '6px 0' }}>
            Aucun pointage enregistré aujourd&apos;hui{selectedEntObj ? ` pour ${selectedEntObj.nom}` : ''}.
          </div>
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
              <div
                key={pt.id || i}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  padding: '8px 0',
                  borderBottom:
                    i < Math.min(todayScans.length, 5) - 1
                      ? `1px solid ${colors.border}`
                      : 'none',
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 600,
                      color: colors.text,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {empName}
                  </div>
                  <div
                    style={{
                      fontSize: 11,
                      color: colors.textMuted,
                      marginTop: 2,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {[time, meth, entNom || null, borne || null].filter(Boolean).join(' · ')}
                  </div>
                </div>
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color: statusColor,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {statusText}
                </span>
              </div>
            );
          })
        )}
      </Card>

      {/* Journal d'activité */}
      {activityLogs.data?.length > 0 && (
        <Card>
          <div style={{ fontSize: 14, fontWeight: 700, color: colors.text, marginBottom: 8 }}>
            Activité récente
          </div>
          {activityLogs.data.slice(0, 5).map((log, i) => (
            <div
              key={log.id || i}
              style={{
                padding: '6px 0',
                borderBottom: i < 4 ? `1px solid ${colors.border}` : 'none',
                fontSize: 13,
              }}
            >
              <div style={{ color: colors.text, fontWeight: 500 }}>
                {log.action || log.description || 'Événement'}
              </div>
              {log.cree_le && (
                <div style={{ color: colors.textMuted, fontSize: 11, fontVariantNumeric: 'tabular-nums' }}>
                  {new Date(log.cree_le).toLocaleString('fr-FR')}
                </div>
              )}
            </div>
          ))}
        </Card>
      )}

      <InstallationPvModal
        visible={pvOpen}
        onClose={() => setPvOpen(false)}
        initialEntrepriseId={activeEntId || ''}
      />
    </div>
  );
}
