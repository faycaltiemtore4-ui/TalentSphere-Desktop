import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  RefreshCw,
  Wifi,
  WifiOff,
  Wrench,
  Plus,
  Cpu,
  AlertTriangle,
  RotateCcw,
  Radio,
  Trash2,
  ArrowRightLeft,
  Fingerprint,
  Copy,
  ClipboardCheck,
  Eye,
  EyeOff,
} from 'lucide-react';
import { pointeusesApi } from '../api';
import { employesApi } from '../../employes/api';
import { useEntreprisesWithModules } from '../../entreprises/hooks';
import { useAuth } from '../../../hooks/useAuth';
import { usePermission } from '../../../hooks/usePermission';
import { ROLES } from '../../../config/roles';
import { PERMISSIONS, NIVEAU } from '../../../config/permissions';
import client from '../../../services/http/client';
import Can from '../../../components/Can';
import { ACCESS } from '../../../config/access';
import { normalizeModuleCode } from '../../../modules/registry';
import { useScope, useResolvedEntId } from '../../../context/ScopeContext';
import { useScope as useAuthScope } from '../../../hooks/useScope';
import ModuleScopeBar from '../../../components/ModuleScopeBar';
import SearchableEnterpriseSelect from '../../../components/ui/SearchableEnterpriseSelect';
import Card from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import { Loading, EmptyState, ErrorState } from '../../../components/feedback/States';
import { notify, markLocalEntityMutation } from '../../../utils/notifyBus';
import { isTerminalOnline, getTerminalAnomalies } from '../../../utils/terminalUtils';
import InstallationPvModal from '../../../components/InstallationPvModal';
import { colors } from '../../../theme/colors';

export default function PointeusesScreen({ navigation, moduleFilter = '', onNavigateAdmin }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const isSuperAdmin = user?.role === ROLES.SUPERADMIN;
<<<<<<< HEAD
  const isGlobal = [ROLES.SUPERADMIN, ROLES.TECHNICIEN].includes(user?.role);
=======
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
  const hasWritePointeuses = usePermission(PERMISSIONS.GERER_POINTEUSES, NIVEAU.ECRITURE);
  const canWritePointeuses = isSuperAdmin || hasWritePointeuses;
  const canSignPv = isSuperAdmin || user?.role === ROLES.TECHNICIEN;
  const isRfidMode = moduleFilter === 'rfid';
  const isRfidDevice = (dev) =>
    isRfidMode || String(dev?.device_type || dev?.type_appareil || '').toLowerCase() === 'rfid';
  const { selectedSiteId, selectedDeptId } = useScope();
  const { siteIds, isRestrictedToSites } = useAuthScope();
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);
  const [revealedPairingIds, setRevealedPairingIds] = useState({});
  const [renameVal, setRenameVal] = useState('');
  const [moveEntrepriseId, setMoveEntrepriseId] = useState('');
  const [moveSiteId, setMoveSiteId] = useState('');
  const [moveDeptId, setMoveDeptId] = useState('');
  const [syncTargetId, setSyncTargetId] = useState('');
  const [confirmAction, setConfirmAction] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [pvOpen, setPvOpen] = useState(false);

  const pointeuses = useQuery({
    queryKey: ['pointeuses'],
    queryFn: () => pointeusesApi.list(),
  });

  const entreprises = useEntreprisesWithModules();
  const allEnts = entreprises.data || [];
  const subscribedEnts = moduleFilter
    ? allEnts.filter((ent) => (ent.modules_actifs || []).includes(moduleFilter))
    : allEnts;
  const effectiveEntId = useResolvedEntId(subscribedEnts, { allowAll: !moduleFilter });

  const mqttHealth = useQuery({
    queryKey: ['health-detail'],
    queryFn: async () => {
      try {
        const { data } = await client.get('/health');
        return data;
      } catch (e) {
        if (e.status === 503) return { status: 'degraded', db: false, mqtt: false };
        throw e;
      }
    },
    retry: false,
  });

  const moveSites = useQuery({
    queryKey: ['sites-move', moveEntrepriseId],
    queryFn: () => pointeusesApi.sitesForEntreprise(moveEntrepriseId),
    enabled: !!moveEntrepriseId,
  });

  const moveDepts = useQuery({
    queryKey: ['depts-move', moveSiteId],
    queryFn: () => pointeusesApi.departementsForSite(moveSiteId),
    enabled: !!moveSiteId,
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }) => pointeusesApi.update(id, payload),
    onSuccess: (updated, vars) => {
      qc.invalidateQueries({ queryKey: ['pointeuses'] });
      qc.invalidateQueries({ queryKey: ['rfid-readers'] });
      qc.invalidateQueries({ queryKey: ['pointeuses-for-enrol'] });
      qc.invalidateQueries({ queryKey: ['modules-all-pointeuses'] });
      qc.invalidateQueries({ queryKey: ['org-pointeuses'] });
      qc.invalidateQueries({ queryKey: ['entreprises'] });
      setFeedback({ type: 'success', message: 'Pointeuse mise à jour' });
      if (selected) {
        setSelected((prev) => ({ ...prev, ...updated }));
      }
      markLocalEntityMutation('equipement', vars.id);
      notify({
        nature: 'equipement',
        tone: 'success',
        title: 'Équipement mis à jour',
        message: updated?.nom || selected?.nom || selected?.serial || '',
      });
    },
    onError: (e) => {
      setFeedback({ type: 'error', message: e.message });
      notify({
        nature: 'equipement',
        tone: 'error',
        title: 'Échec mise à jour équipement',
        message: e.message,
      });
    },
  });

  const terminalEmpreintes = useQuery({
    queryKey: ['pointeuse-empreintes', selected?.id],
    queryFn: () => pointeusesApi.empreintes(selected.id),
    enabled: Boolean(selected?.id && canWritePointeuses && !isRfidDevice(selected)),
    retry: false,
  });

  const commandMutation = useMutation({
    mutationFn: ({ id, action }) => pointeusesApi.sendCommand(id, action),
    onSuccess: (res, vars) => {
      const labels = {
        reboot: 'Redémarrage envoyé à la borne',
        sync: 'Synchronisation forcée déclenchée',
        test_led: 'Test bip / LED envoyé',
      };
      const msg = res?.message || labels[vars.action] || 'Commande envoyée';
      setFeedback({ type: 'success', message: msg });
      notify({
        nature: 'equipement',
        tone: 'success',
        title: 'Commande MQTT envoyée',
        message: `${selected?.nom || selected?.serial || ''} • ${msg}`,
      });
      qc.invalidateQueries({ queryKey: ['pointeuses'] });
    },
    onError: (e) => {
      setFeedback({ type: 'error', message: e.message });
      notify({
        nature: 'equipement',
        tone: 'error',
        title: 'Échec commande distante',
        message: e.message,
      });
    },
  });

  const resetBiosMutation = useMutation({
    mutationFn: (id) => pointeusesApi.resetBios(id),
    onSuccess: (res) => {
      setConfirmAction('');
      qc.invalidateQueries({ queryKey: ['pointeuses'] });
      if (res?.pointeuse || res?.serial) {
        setSelected((prev) => ({ ...prev, ...(res.pointeuse || res) }));
      }
      const nextSerial = res?.serial || res?.pointeuse?.serial || '';
      setFeedback({
        type: 'success',
        message: nextSerial ? `Nouveau code BIOS : ${nextSerial}` : 'Code BIOS régénéré',
      });
      notify({
        nature: 'equipement',
        tone: 'warning',
        title: 'Code BIOS régénéré',
        message: nextSerial || selected?.nom || '',
      });
    },
    onError: (e) => {
      setConfirmAction('');
      setFeedback({ type: 'error', message: e.message });
      notify({
        nature: 'equipement',
        tone: 'error',
        title: 'Échec réinitialisation BIOS',
        message: e.message,
      });
    },
  });

  const deletePointeuseMutation = useMutation({
    mutationFn: (id) => pointeusesApi.remove(id),
    onSuccess: (_, id) => {
      markLocalEntityMutation('equipement', id);
      qc.invalidateQueries({ queryKey: ['pointeuses'] });
      qc.invalidateQueries({ queryKey: ['rfid-readers'] });
      qc.invalidateQueries({ queryKey: ['pointeuses-for-enrol'] });
      qc.invalidateQueries({ queryKey: ['modules-all-pointeuses'] });
      qc.invalidateQueries({ queryKey: ['org-pointeuses'] });
      setConfirmAction('');
      const oldName = selected?.nom || selected?.serial || '';
      setSelected(null);
      setFeedback({ type: 'success', message: 'Pointeuse révoquée et supprimée' });
      notify({
        nature: 'equipement',
        tone: 'warning',
        title: 'Pointeuse supprimée',
        message: oldName,
      });
    },
    onError: (e) => {
      setConfirmAction('');
      setFeedback({ type: 'error', message: e.message });
      notify({
        nature: 'equipement',
        tone: 'error',
        title: 'Échec suppression pointeuse',
        message: e.message,
      });
    },
  });

  const purgeOrphansMutation = useMutation({
    mutationFn: (id) => pointeusesApi.purgeOrphans(id),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['pointeuse-empreintes', selected?.id] });
      qc.invalidateQueries({ queryKey: ['pointeuses'] });
      const msg = res?.message || `${res?.purged ?? 0} empreinte(s) orpheline(s) purgée(s)`;
      setFeedback({ type: 'success', message: msg });
      notify({
        nature: 'enrolement',
        tone: 'success',
        title: 'Purge capteur effectuée',
        message: msg,
      });
    },
    onError: (e) => {
      setFeedback({ type: 'error', message: e.message });
      notify({
        nature: 'enrolement',
        tone: 'error',
        title: 'Échec purge empreintes',
        message: e.message,
      });
    },
  });

  const deleteSingleFpMutation = useMutation({
    mutationFn: ({ employeId, serial, fingerId }) =>
      employesApi.deleteEmpreinte(employeId, serial, fingerId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['pointeuse-empreintes', selected?.id] });
      qc.invalidateQueries({ queryKey: ['pointeuses'] });
      notify({
        nature: 'enrolement',
        tone: 'warning',
        title: 'Empreinte retirée du capteur',
        message: selected?.serial || '',
      });
    },
    onError: (e) => {
      notify({
        nature: 'enrolement',
        tone: 'error',
        title: 'Échec suppression empreinte',
        message: e.message,
      });
    },
  });

  const syncEmpreintesMutation = useMutation({
    mutationFn: ({ id, targetId }) => pointeusesApi.syncEmpreintes(id, targetId),
    onSuccess: (res) => {
      const msg = res?.message || 'Synchronisation des empreintes lancée';
      setFeedback({ type: 'success', message: msg });
      notify({
        nature: 'enrolement',
        tone: 'success',
        title: 'Transfert empreintes lancé',
        message: msg,
      });
    },
    onError: (e) => {
      setFeedback({ type: 'error', message: e.message });
      notify({
        nature: 'enrolement',
        tone: 'error',
        title: 'Échec transfert empreintes',
        message: e.message,
      });
    },
  });

  if (
    pointeuses.isLoading ||
    (Boolean(moduleFilter) && (entreprises.isLoading || entreprises.isModulesLoading))
  ) {
    return <Loading />;
  }
  if (pointeuses.error) {
    return <ErrorState message={pointeuses.error.message} onRetry={pointeuses.refetch} />;
  }

  if (moduleFilter && subscribedEnts.length === 0) {
    return (
      <Card>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <Cpu size={22} color={colors.primary} />
          <div style={{ fontSize: 16, fontWeight: 700, color: colors.text }}>
            {moduleFilter === 'rfid' ? 'Lecteurs RFID' : 'Pointeuses biométriques'}
          </div>
        </div>
        <div style={{ fontSize: 14, color: colors.textMuted, lineHeight: '20px', marginBottom: 12 }}>
          {isGlobal
            ? "Aucune entreprise n'a encore activé ce module. Activez-le dans Administration > Équipements & Licences."
            : "Ce module n'est pas activé sur votre entreprise. Contactez votre administrateur."}
        </div>
        {isGlobal && onNavigateAdmin && (
          <button type="button" className="btn" onClick={onNavigateAdmin}>
            Ouvrir Équipements & Licences
          </button>
        )}
      </Card>
    );
  }

  const rawList = pointeuses.data || [];
  const subscribedEntIds = new Set(subscribedEnts.map((e) => String(e.id)));
  const allowedSiteSet =
    isRestrictedToSites && Array.isArray(siteIds) ? new Set(siteIds.map(String)) : null;

  const list = rawList.filter((p) => {
    if (moduleFilter) {
      const pMod = normalizeModuleCode(p.device_type || p.type_appareil || 'biometrie') || 'biometrie';
      if (pMod !== moduleFilter) return false;
      if (!entreprises.isModulesLoading && p.entreprise_id && !subscribedEntIds.has(String(p.entreprise_id))) {
        return false;
      }
    }
    if (effectiveEntId && String(p.entreprise_id) !== String(effectiveEntId)) return false;
    if (allowedSiteSet && (p.site_id == null || !allowedSiteSet.has(String(p.site_id)))) return false;
    if (selectedSiteId && String(p.site_id) !== String(selectedSiteId)) return false;
    if (selectedDeptId && String(p.departement_id) !== String(selectedDeptId)) return false;
    return true;
  });

  const onlineCount = list.filter((p) => isTerminalOnline(p)).length;
  const offlineCount = list.length - onlineCount;
  const anomaliesCount = list.filter((p) => getTerminalAnomalies(p).length > 0).length;

  const filtered = list.filter((p) => {
    const online = isTerminalOnline(p);
    const maint = Boolean(p.en_maintenance || p.statut === 'maintenance' || p.mode === 'maintenance');
    const issues = getTerminalAnomalies(p);
    if (filter === 'online' && !online) return false;
    if (filter === 'offline' && online) return false;
    if (filter === 'maintenance' && !maint) return false;
    if (filter === 'anomalies' && issues.length === 0) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      const hay = `${p.nom || ''} ${p.serial || p.code_bios || ''} ${p.pairing_code || ''} ${p.entreprise_nom || ''} ${p.site_nom || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const copyCode = async (value, label = 'Code') => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(String(value));
      setFeedback({ type: 'success', message: `${label} « ${value} » copié.` });
    } catch {
      setFeedback({ type: 'error', message: 'Copie impossible' });
    }
  };

  const openDetail = (p) => {
    setSelected(p);
    setRenameVal(p.nom || '');
    setMoveEntrepriseId(p.entreprise_id ? String(p.entreprise_id) : '');
    setMoveSiteId(p.site_id ? String(p.site_id) : '');
    setMoveDeptId(p.departement_id ? String(p.departement_id) : '');
    setSyncTargetId('');
    setConfirmAction('');
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Badge
            label={
              mqttHealth.data?.mqtt ? 'MQTT Connecté' : mqttHealth.isLoading ? 'MQTT...' : 'MQTT Hors ligne'
            }
            tone={mqttHealth.data?.mqtt ? 'success' : mqttHealth.isLoading ? 'neutral' : 'danger'}
          />
          <span style={{ fontSize: 13, color: colors.textMuted }}>
            {onlineCount} en ligne / {offlineCount} hors ligne
          </span>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {canSignPv && (
            <button
              type="button"
              className="icon-btn"
              title="PV & Recette d'installation client"
              onClick={() => setPvOpen(true)}
              style={{
                backgroundColor: colors.accentSurface,
                color: colors.primary,
                border: `1px solid ${colors.primary}`,
                borderRadius: 8,
                padding: '6px 10px',
                fontSize: 13,
                fontWeight: 600,
                gap: 4,
              }}
            >
              <ClipboardCheck size={15} />
              <span>PV Client</span>
            </button>
          )}
          <Can rule={isRfidMode && onNavigateAdmin ? ACCESS.equipements : ACCESS.genererBios}>
            <button
              type="button"
              className="icon-btn"
              title={isRfidMode ? 'Ajouter un lecteur RFID' : 'Installer une pointeuse'}
              onClick={() => {
                if (isRfidMode && onNavigateAdmin) {
                  onNavigateAdmin();
                } else {
                  navigation?.navigate('InstallationAssistant');
                }
              }}
              style={{
                backgroundColor: isRfidMode ? colors.violet : colors.primary,
                color: '#fff',
                borderRadius: 8,
                padding: '6px 10px',
                fontSize: 13,
                fontWeight: 600,
                gap: 4,
              }}
            >
              <Plus size={15} />
              <span>{isRfidMode ? 'Ajouter lecteur' : 'Installer'}</span>
            </button>
          </Can>
          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              pointeuses.refetch();
              mqttHealth.refetch();
            }}
            title="Actualiser"
          >
            <RefreshCw
              size={18}
              style={pointeuses.isRefetching ? { animation: 'spin 0.8s linear infinite' } : undefined}
            />
          </button>
        </div>
      </div>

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

      <ModuleScopeBar
        entreprises={subscribedEnts}
        allowAllEnts={!moduleFilter}
        showSite
        showDept
      />

      <input
        className="input"
        placeholder={
          isRfidMode
            ? "Rechercher par nom, numéro de série, code d'appairage, entreprise..."
            : 'Rechercher par nom, code BIOS, entreprise...'
        }
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        style={{ marginBottom: 10 }}
      />

      <div style={{ display: 'flex', gap: 6, marginBottom: 14, flexWrap: 'wrap' }}>
        {[
          ['all', `Toutes (${list.length})`],
          ['online', `En ligne (${onlineCount})`],
          ['offline', `Hors ligne (${offlineCount})`],
          ['anomalies', `Anomalies (${anomaliesCount})`],
          ['maintenance', 'Maintenance'],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            style={{
              padding: '6px 12px',
              borderRadius: 8,
              border: `1px solid ${filter === key ? (key === 'anomalies' ? colors.warning : colors.primary) : colors.border}`,
              backgroundColor: filter === key ? (key === 'anomalies' ? colors.warning : colors.primary) : colors.card,
              color: filter === key ? '#fff' : colors.text,
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          message={
            isRfidMode
              ? 'Aucun lecteur RFID configuré pour cette sélection'
              : 'Aucune pointeuse trouvée'
          }
        />
      ) : (
        filtered.map((p) => {
          const online = isTerminalOnline(p);
          const maint = Boolean(p.en_maintenance || p.statut === 'maintenance' || p.mode === 'maintenance');
          const lastSeen = p.last_seen || p.derniere_connexion;
          const weakWifi = p.rssi != null && Number(p.rssi) < -80;
          const pendingCount = Number(p.offline_pending || 0);
          const devIsRfid = isRfidDevice(p);
          const DeviceIcon = devIsRfid ? Radio : Cpu;
          const accent = devIsRfid ? colors.violet : colors.primary;
          return (
            <Card key={p.id} onClick={() => openDetail(p)} style={{ marginBottom: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <DeviceIcon size={17} color={accent} />
                    <span style={{ fontSize: 16, fontWeight: 700, color: colors.text }}>
                      {p.nom || (devIsRfid ? 'Lecteur RFID' : 'Pointeuse')}
                    </span>
                  </div>
                  <div style={{ fontSize: 13, color: accent, fontWeight: 600, marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
                    {p.serial || p.code_bios || (devIsRfid ? 'RFID-XXXXXX' : 'BIOS-XXXXXX')}
                    {p.pairing_code
                      ? ` • Appairage ${revealedPairingIds[String(p.id)] ? p.pairing_code : '••••••'}`
                      : ''}
                    {p.bios_statut ? ` • ${devIsRfid ? 'Statut' : 'BIOS'} ${p.bios_statut}` : ''}
                  </div>
                  {(p.entreprise_nom || p.site_nom || p.departement_nom) && (
                    <div style={{ fontSize: 13, color: colors.textMuted, marginTop: 4 }}>
                      {[p.entreprise_nom, p.site_nom, p.departement_nom].filter(Boolean).join(' • ')}
                    </div>
                  )}
                  <div style={{ fontSize: 12, color: colors.textMuted, marginTop: 4 }}>
                    Dernier signal :{' '}
                    {lastSeen ? new Date(lastSeen).toLocaleString('fr-FR') : 'Jamais'}
                    {!devIsRfid && p.templates != null ? ` • ${p.templates} empreinte(s)` : ''}
                    {p.rssi != null ? ` • Wi-Fi ${p.rssi} dBm` : ''}
                  </div>
                  {(weakWifi || pendingCount > 0) && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                      {weakWifi && <Badge label={`Wi-Fi faible (${p.rssi} dBm)`} tone="warning" />}
                      {pendingCount > 0 && <Badge label={`${pendingCount} pointage(s) en attente`} tone="warning" />}
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                  <Badge
                    label={online ? 'En ligne' : 'Hors ligne'}
                    tone={online ? 'success' : 'danger'}
                  />
                  {maint && <Badge label="Maintenance" tone="warning" />}
                </div>
              </div>
            </Card>
          );
        })
      )}

      {selected && (() => {
        const selectedIsRfid = isRfidDevice(selected);
        const serialVal = selected.serial || selected.code_bios;
        return (
        <div className="modal-backdrop">
          <div className="modal-sheet">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: 20, color: colors.primary }}>
                {selected.nom || (selectedIsRfid ? 'Lecteur RFID' : 'Pointeuse')}
              </h3>
              <Badge
                label={isTerminalOnline(selected) ? 'En ligne' : 'Hors ligne'}
                tone={isTerminalOnline(selected) ? 'success' : 'danger'}
              />
            </div>

            <div
              style={{
                backgroundColor: colors.background,
                padding: 12,
                borderRadius: 10,
                marginBottom: 16,
                fontSize: 13,
                lineHeight: '21px',
              }}
            >
              <div style={{ fontWeight: 700, color: colors.text, marginBottom: 6 }}>
                Diagnostic MQTT & Matériel
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {isTerminalOnline(selected) ? (
                    <Wifi size={15} color={colors.success} />
                  ) : (
                    <WifiOff size={15} color={colors.danger} />
                  )}
                  <span>
                    {selectedIsRfid ? 'Numéro de série' : 'Code BIOS'} : {serialVal || '—'} ({selected.bios_statut || '—'})
                  </span>
                </div>
                {serialVal && (
                  <button
                    type="button"
                    onClick={() => copyCode(serialVal, selectedIsRfid ? 'Numéro de série' : 'Code BIOS')}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      border: `1px solid ${colors.border}`,
                      backgroundColor: colors.surfaceMuted,
                      borderRadius: 6,
                      padding: '2px 8px',
                      fontSize: 11,
                      fontWeight: 600,
                      color: colors.text,
                      cursor: 'pointer',
                    }}
                  >
                    <Copy size={11} />
                    <span>Copier</span>
                  </button>
                )}
              </div>
              {selected.pairing_code && (() => {
                const isRevealed = Boolean(revealedPairingIds[String(selected.id)]);
                return (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
                    <span style={{ color: colors.violet, fontWeight: 600 }}>
                      Code d&apos;appairage : {isRevealed ? selected.pairing_code : '••••••'}
                    </span>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <button
                        type="button"
                        onClick={() =>
                          setRevealedPairingIds((prev) => ({
                            ...prev,
                            [String(selected.id)]: !prev[String(selected.id)],
                          }))
                        }
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          border: `1px solid ${colors.border}`,
                          backgroundColor: colors.surfaceMuted,
                          borderRadius: 6,
                          padding: '2px 8px',
                          fontSize: 11,
                          fontWeight: 600,
                          color: colors.text,
                          cursor: 'pointer',
                        }}
                      >
                        {isRevealed ? <EyeOff size={11} /> : <Eye size={11} />}
                        <span>{isRevealed ? 'Masquer' : 'Révéler'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => copyCode(selected.pairing_code, "Code d'appairage")}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          border: `1px solid ${colors.border}`,
                          backgroundColor: colors.surfaceMuted,
                          borderRadius: 6,
                          padding: '2px 8px',
                          fontSize: 11,
                          fontWeight: 600,
                          color: colors.violet,
                          cursor: 'pointer',
                        }}
                      >
                        <Copy size={11} />
                        <span>Copier</span>
                      </button>
                    </div>
                  </div>
                );
              })()}
              <div style={{ color: colors.textMuted }}>
                Broker EMQX : {mqttHealth.data?.mqtt ? 'Connecté' : 'Dégradé / Hors ligne'}
              </div>
              <div style={{ color: colors.textMuted }}>
                Dernier signal :{' '}
                {selected.last_seen || selected.derniere_connexion
                  ? new Date(selected.last_seen || selected.derniere_connexion).toLocaleString('fr-FR')
                  : 'Aucun signal reçu'}
              </div>
              {selected.version && (
                <div style={{ color: colors.textMuted }}>Firmware : v{selected.version}</div>
              )}
              {selected.rssi != null && (
                <div style={{ color: colors.textMuted }}>Signal Wi-Fi (RSSI) : {selected.rssi} dBm</div>
              )}
              {!selectedIsRfid && selected.templates != null && (
                <div style={{ color: colors.textMuted }}>Empreintes capteur : {selected.templates}</div>
              )}
              {selected.offline_pending != null && (
                <div style={{ color: colors.textMuted }}>
                  Pointages en attente hors ligne : {selected.offline_pending}
                </div>
              )}
            </div>

            {canWritePointeuses && (
              <>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                  {selectedIsRfid ? 'Renommer le lecteur RFID' : 'Renommer la pointeuse'}
                </label>
                <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
                  <input
                    className="input"
                    value={renameVal}
                    onChange={(e) => setRenameVal(e.target.value)}
                    style={{ marginBottom: 0, flex: 1 }}
                  />
                  <button
                    type="button"
                    className="btn"
                    style={{ width: 'auto', padding: '0 14px', backgroundColor: colors.primary }}
                    disabled={updateMutation.isPending}
                    onClick={() =>
                      updateMutation.mutate({ id: selected.id, payload: { nom: renameVal.trim() } })
                    }
                  >
                    OK
                  </button>
                </div>

                <button
                  type="button"
                  className="btn"
                  style={{
                    backgroundColor:
                      selected.en_maintenance || selected.statut === 'maintenance' || selected.mode === 'maintenance'
                        ? colors.success
                        : colors.warning,
                    marginBottom: 14,
                  }}
                  disabled={updateMutation.isPending}
                  onClick={() => {
                    const nextMaint = !(
                      selected.en_maintenance ||
                      selected.statut === 'maintenance' ||
                      selected.mode === 'maintenance'
                    );
                    updateMutation.mutate({
                      id: selected.id,
                      payload: {
                        en_maintenance: nextMaint,
                        mode: nextMaint ? 'maintenance' : 'normal',
                        ...(nextMaint ? {} : { statut: 'actif' }),
                      },
                    });
                  }}
                >
                  <Wrench size={16} />
                  <span>
                    {selected.en_maintenance || selected.statut === 'maintenance' || selected.mode === 'maintenance'
                      ? 'Désactiver le mode maintenance'
                      : 'Activer le mode maintenance'}
                  </span>
                </button>

                <label style={{ display: 'block', fontSize: 13, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                  Déplacer vers un autre site / département
                </label>
                <SearchableEnterpriseSelect
                  entreprises={allEnts}
                  value={moveEntrepriseId}
                  allowAll={false}
                  placeholder="Choisir une entreprise..."
                  onChange={(val) => {
                    setMoveEntrepriseId(val);
                    setMoveSiteId('');
                    setMoveDeptId('');
                  }}
                  style={{ marginBottom: 8 }}
                />

                {moveEntrepriseId && (
                  <select
                    className="input"
                    value={moveSiteId}
                    onChange={(e) => {
                      setMoveSiteId(e.target.value);
                      setMoveDeptId('');
                    }}
                    style={{ marginBottom: 8 }}
                  >
                    <option value="">Choisir un site *</option>
                    {(moveSites.data || []).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nom}
                      </option>
                    ))}
                  </select>
                )}

                {moveSiteId && (
                  <select
                    className="input"
                    value={moveDeptId}
                    onChange={(e) => setMoveDeptId(e.target.value)}
                    style={{ marginBottom: 8 }}
                  >
                    <option value="">Département (facultatif — site entier)</option>
                    {(moveDepts.data || []).map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.nom}
                      </option>
                    ))}
                  </select>
                )}

                {moveSiteId && (
                  <button
                    type="button"
                    className="btn"
                    style={{ backgroundColor: colors.primary, marginBottom: 8 }}
                    disabled={updateMutation.isPending}
                    onClick={() =>
                      updateMutation.mutate({
                        id: selected.id,
                        payload: {
                          ...(moveEntrepriseId ? { entreprise_id: moveEntrepriseId } : {}),
                          site_id: moveSiteId,
                          departement_id: moveDeptId || null,
                        },
                      })
                    }
                  >
                    {selectedIsRfid ? 'Déplacer le lecteur' : 'Déplacer la pointeuse'}
                  </button>
                )}

                <div
                  style={{
                    marginTop: 14,
                    paddingTop: 14,
                    borderTop: `1px solid ${colors.border}`,
                  }}
                >
                  <div style={{ fontSize: 13, fontWeight: 700, color: colors.primary, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Radio size={15} />
                    <span>SAV & Commandes à distance</span>
                  </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, marginBottom: 12 }}>
                  <button
                    type="button"
                    disabled={commandMutation.isPending}
                    onClick={() => commandMutation.mutate({ id: selected.id, action: 'reboot' })}
                    style={{
                      padding: '8px 6px',
                      borderRadius: 8,
                      border: `1px solid ${colors.border}`,
                      backgroundColor: colors.surfaceMuted,
                      color: colors.text,
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 4,
                    }}
                  >
                    <RotateCcw size={13} />
                    <span>Redémarrer</span>
                  </button>
                  <button
                    type="button"
                    disabled={commandMutation.isPending}
                    onClick={() => commandMutation.mutate({ id: selected.id, action: 'sync' })}
                    style={{
                      padding: '8px 6px',
                      borderRadius: 8,
                      border: `1px solid ${colors.border}`,
                      backgroundColor: colors.surfaceMuted,
                      color: colors.primary,
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Sync attente
                  </button>
                  <button
                    type="button"
                    disabled={commandMutation.isPending}
                    onClick={() => commandMutation.mutate({ id: selected.id, action: 'test_led' })}
                    style={{
                      padding: '8px 6px',
                      borderRadius: 8,
                      border: `1px solid ${colors.border}`,
                      backgroundColor: colors.surfaceMuted,
                      color: colors.tealText,
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Test Bip/LED
                  </button>
                </div>

                {selectedIsRfid ? (
                  <div style={{ backgroundColor: colors.violetSoft, border: `1px solid ${colors.violetBorder}`, borderRadius: 10, padding: 10, marginBottom: 12, fontSize: 12, color: colors.violetText, lineHeight: '18px' }}>
                    Lecteur RFID sans contact — les badges sont contrôlés par UID auprès du serveur et rattachés aux employés du site d&apos;affectation.
                  </div>
                ) : (
                  <>
                {/* Empreintes sur cette pointeuse */}
                <div style={{ backgroundColor: colors.background, borderRadius: 10, padding: 10, marginBottom: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: colors.text, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Fingerprint size={14} color={colors.primary} />
                      <span>Empreintes stockées sur cette borne</span>
                    </span>
                    {Array.isArray(terminalEmpreintes.data) &&
                      terminalEmpreintes.data.some((fp) => fp.orpheline || fp.employe_actif === false || !fp.employe_id) && (
                        <button
                          type="button"
                          disabled={purgeOrphansMutation.isPending}
                          onClick={() => purgeOrphansMutation.mutate(selected.id)}
                          style={{
                            padding: '4px 8px',
                            borderRadius: 6,
                            border: 'none',
                            backgroundColor: colors.warning,
                            color: '#fff',
                            fontSize: 11,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          Purger orphelines
                        </button>
                      )}
                  </div>
                  {terminalEmpreintes.isLoading ? (
                    <div style={{ fontSize: 12, color: colors.textMuted }}>Chargement des empreintes...</div>
                  ) : terminalEmpreintes.data?.unavailable ? (
                    <div style={{ fontSize: 12, color: colors.textMuted }}>
                      Liste détaillée par borne disponible après mise à jour de la route API dédiée ({selected.templates ?? 0} empreinte(s) signalée(s) par le capteur).
                    </div>
                  ) : !Array.isArray(terminalEmpreintes.data) || terminalEmpreintes.data.length === 0 ? (
                    <div style={{ fontSize: 12, color: colors.textMuted }}>
                      Aucune empreinte associée à cette borne.
                    </div>
                  ) : (
                    <div style={{ maxHeight: 150, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 5 }}>
                      {terminalEmpreintes.data.map((fp, i) => {
                        const isOrphan = Boolean(fp.orpheline || fp.employe_actif === false || !fp.employe_id);
                        const empLabel =
                          [fp.employe_prenom, fp.employe_nom].filter(Boolean).join(' ') ||
                          (fp.employe_id ? `Employé #${fp.employe_id}` : 'Empreinte orpheline');
                        return (
                          <div
                            key={`${fp.finger_id}-${i}`}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              backgroundColor: colors.card,
                              padding: '6px 8px',
                              borderRadius: 6,
                              fontSize: 12,
                            }}
                          >
                            <div>
                              <span style={{ fontWeight: 600, color: colors.text }}>{empLabel}</span>{' '}
                              <span style={{ color: colors.textMuted }}>• ID #{fp.finger_id}</span>
                              {isOrphan && (
                                <span style={{ color: colors.danger, fontWeight: 700, marginLeft: 4 }}>(Orpheline)</span>
                              )}
                            </div>
                            {fp.employe_id && fp.finger_id != null && (
                              <button
                                type="button"
                                onClick={() =>
                                  deleteSingleFpMutation.mutate({
                                    employeId: fp.employe_id,
                                    serial: selected.serial || selected.code_bios,
                                    fingerId: fp.finger_id,
                                  })
                                }
                                title="Retirer cette empreinte"
                                style={{
                                  border: 'none',
                                  background: 'none',
                                  color: colors.danger,
                                  cursor: 'pointer',
                                  padding: 2,
                                }}
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Transférer / Cloner vers une autre pointeuse */}
                {rawList.some(
                  (other) =>
                    String(other.id) !== String(selected.id) &&
                    String(other.entreprise_id || '') === String(selected.entreprise_id || '') &&
                    !isRfidDevice(other)
                ) && (
                  <div style={{ marginBottom: 12 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                      <ArrowRightLeft size={13} />
                      <span>Cloner / Synchroniser les empreintes vers une autre borne</span>
                    </label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <select
                        className="input"
                        value={syncTargetId}
                        onChange={(e) => setSyncTargetId(e.target.value)}
                        style={{ marginBottom: 0, flex: 1, fontSize: 12 }}
                      >
                        <option value="">Choisir une pointeuse cible...</option>
                        {rawList
                          .filter(
                            (other) =>
                              String(other.id) !== String(selected.id) &&
                              String(other.entreprise_id || '') === String(selected.entreprise_id || '') &&
                              !isRfidDevice(other)
                          )
                          .map((other) => (
                            <option key={other.id} value={other.id}>
                              {other.nom || other.serial} ({other.serial || other.code_bios})
                            </option>
                          ))}
                      </select>
                      <button
                        type="button"
                        disabled={!syncTargetId || syncEmpreintesMutation.isPending}
                        onClick={() =>
                          syncEmpreintesMutation.mutate({ id: selected.id, targetId: syncTargetId })
                        }
                        style={{
                          padding: '0 12px',
                          borderRadius: 8,
                          border: 'none',
                          backgroundColor: syncTargetId ? colors.teal : colors.border,
                          color: '#fff',
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: syncTargetId ? 'pointer' : 'not-allowed',
                        }}
                      >
                        Transférer
                      </button>
                    </div>
                  </div>
                )}
                  </>
                )}

                {/* Révocation / Regénération BIOS */}
                {confirmAction === 'reset_bios' ? (
                  <div style={{ backgroundColor: colors.warningSoft, border: `1px solid ${colors.warningBorder}`, borderRadius: 8, padding: 10, marginBottom: 8 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: colors.warningText, marginBottom: 6 }}>
                      {selectedIsRfid
                        ? 'Regénérer un nouveau code lecteur ? L’ancien code cessera de fonctionner.'
                        : 'Regénérer un nouveau code BIOS ? L’ancien code cessera de fonctionner.'}
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        disabled={resetBiosMutation.isPending}
                        onClick={() => resetBiosMutation.mutate(selected.id)}
                        style={{ flex: 1, padding: 8, borderRadius: 6, border: 'none', backgroundColor: colors.warning, color: '#fff', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}
                      >
                        Confirmer
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmAction('')}
                        style={{ flex: 1, padding: 8, borderRadius: 6, border: `1px solid ${colors.border}`, backgroundColor: colors.surfaceMuted, color: colors.text, fontWeight: 600, fontSize: 12, cursor: 'pointer' }}
                      >
                        Annuler
                      </button>
                    </div>
                  </div>
                ) : confirmAction === 'delete' ? (
                  <div style={{ backgroundColor: colors.dangerSoft, border: `1px solid ${colors.dangerBorder}`, borderRadius: 8, padding: 10, marginBottom: 8 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: colors.dangerText, marginBottom: 6, display: 'flex', alignItems: 'center', gap: 5 }}>
                      <AlertTriangle size={14} />
                      <span>
                        {selectedIsRfid
                          ? 'Archiver / désactiver ce lecteur RFID ?'
                          : 'Archiver / désactiver cette pointeuse ?'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        disabled={deletePointeuseMutation.isPending}
                        onClick={() => deletePointeuseMutation.mutate(selected.id)}
                        style={{ flex: 1, padding: 8, borderRadius: 6, border: 'none', backgroundColor: colors.danger, color: '#fff', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}
                      >
                        Archiver
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmAction('')}
                        style={{ flex: 1, padding: 8, borderRadius: 6, border: `1px solid ${colors.border}`, backgroundColor: colors.surfaceMuted, color: colors.text, fontWeight: 600, fontSize: 12, cursor: 'pointer' }}
                      >
                        Annuler
                      </button>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                    <button
                      type="button"
                      onClick={() => setConfirmAction('reset_bios')}
                      style={{
                        flex: 1,
                        padding: 9,
                        borderRadius: 8,
                        border: `1px solid ${colors.warningBorder}`,
                        backgroundColor: colors.warningSoft,
                        color: colors.warningText,
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      {selectedIsRfid ? 'Regénérer code' : 'Regénérer BIOS'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmAction('delete')}
                      style={{
                        flex: 1,
                        padding: 9,
                        borderRadius: 8,
                        border: `1px solid ${colors.dangerBorder}`,
                        backgroundColor: colors.dangerSoft,
                        color: colors.dangerText,
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      Révoquer / Archiver
                    </button>
                  </div>
                )}
              </div>
              </>
            )}

            <button
              type="button"
              onClick={() => setSelected(null)}
              style={{
                width: '100%',
                padding: 12,
                background: 'none',
                border: 'none',
                color: colors.danger,
                fontSize: 15,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Fermer
            </button>
          </div>
        </div>
        );
      })()}

      {canSignPv && (
        <InstallationPvModal
          visible={pvOpen}
          onClose={() => setPvOpen(false)}
          initialEntrepriseId={effectiveEntId || ''}
          initialSerial={selected?.serial || selected?.code_bios || ''}
        />
      )}
    </div>
  );
}
