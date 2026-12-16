import React, { useState, useEffect, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Cpu,
  QrCode,
  CreditCard,
  Copy,
  CheckCircle2,
  Plus,
  Blocks,
  RefreshCw,
  Edit3,
  Wifi,
  Clock,
  AlertTriangle,
  X,
} from 'lucide-react';
import { useEntreprises } from '../../entreprises/hooks';
import { useEntrepriseModules, useToggleModule } from '../../modules/hooks';
import { pointeusesApi } from '../../pointeuses/api';
import { MODULE_REGISTRY, DEVICE_TYPE_LABELS, normalizeModuleCode, resolveDeviceModule } from '../../../modules/registry';
import { buildSiteQrPayload } from '../../../utils/deviceGeo';
import { useScope, useResolvedEntId, sortByLatest, pickLatestId } from '../../../context/ScopeContext';
import Card from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import SearchableEnterpriseSelect from '../../../components/ui/SearchableEnterpriseSelect';
import { Loading, EmptyState, ErrorState } from '../../../components/feedback/States';
import { notify, markLocalEntityMutation } from '../../../utils/notifyBus';
import { colors } from '../../../theme/colors';

const MODULE_ICONS = {
  biometrie: Cpu,
  qrcode: QrCode,
  rfid: CreditCard,
};

function formatLastSeen(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function EquipementsScreen({ onNavigateSpace }) {
  const qc = useQueryClient();
  const { selectEntreprise } = useScope();
  const entreprises = useEntreprises();
  const entList = entreprises.data || [];

  const selectedEntId = useResolvedEntId(entList, { allowAll: false });
  const [selectedModCode, setSelectedModCode] = useState('biometrie');
  const [siteId, setSiteId] = useState('');
  const [deptId, setDeptId] = useState('');
  const [deviceNom, setDeviceNom] = useState('');
  const [provisionResult, setProvisionResult] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [showAllFleet, setShowAllFleet] = useState(false);

  const [editDevice, setEditDevice] = useState(null);
  const [editForm, setEditForm] = useState({ nom: '', site_id: '', departement_id: '' });

  const modulesQuery = useEntrepriseModules(selectedEntId);
  const toggleModule = useToggleModule(selectedEntId);

  const sitesQuery = useQuery({
    queryKey: ['eq-sites', selectedEntId],
    queryFn: () => pointeusesApi.sitesForEntreprise(selectedEntId),
    enabled: Boolean(selectedEntId),
  });

  const allDeptsQuery = useQuery({
    queryKey: ['eq-all-depts', selectedEntId],
    queryFn: () => pointeusesApi.departementsForEntreprise(selectedEntId),
    enabled: Boolean(selectedEntId),
  });

  const deptsQuery = useQuery({
    queryKey: ['eq-depts', siteId],
    queryFn: () => pointeusesApi.departementsForSite(siteId),
    enabled: Boolean(siteId),
  });

  const editDeptsQuery = useQuery({
    queryKey: ['eq-edit-depts', editForm.site_id],
    queryFn: () => pointeusesApi.departementsForSite(editForm.site_id),
    enabled: Boolean(editDevice && editForm.site_id),
  });

  const devicesQuery = useQuery({
    queryKey: ['pointeuses', selectedEntId],
    queryFn: () => pointeusesApi.list({ entreprise_id: selectedEntId, tous: 1 }),
    enabled: Boolean(selectedEntId),
  });

  const allDevicesQuery = useQuery({
    queryKey: ['pointeuses', 'all'],
    queryFn: () => pointeusesApi.list({ tous: 1 }),
  });

  const provisionMutation = useMutation({
    mutationFn: (payload) => pointeusesApi.create(payload),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['pointeuses'] });
      qc.invalidateQueries({ queryKey: ['rfid-readers'] });
      qc.invalidateQueries({ queryKey: ['pointeuses-for-enrol'] });
      qc.invalidateQueries({ queryKey: ['modules-all-pointeuses'] });
      qc.invalidateQueries({ queryKey: ['org-pointeuses'] });
      setProvisionResult({
        type: selectedModCode,
        serial: data.serial,
        pairing_code: data.pairing_code || data.code_appairage,
        nom: deviceNom || 'Équipement',
      });
      setDeviceNom('');
      setFeedback({
        type: 'success',
        message: 'Équipement rattaché à l’entreprise avec succès.',
      });
      markLocalEntityMutation('equipement', data?.id);
      notify({
        nature: 'equipement',
        tone: 'success',
        title: 'Équipement rattaché',
        message: `${deviceNom || 'Équipement'} • ${data?.serial || ''}`,
      });
    },
    onError: (e) => {
      setFeedback({ type: 'error', message: e.message });
      notify({
        nature: 'equipement',
        tone: 'error',
        title: 'Échec provisionnement équipement',
        message: e.message,
      });
    },
  });

  const updateDeviceMutation = useMutation({
    mutationFn: ({ id, payload }) => pointeusesApi.update(id, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['pointeuses'] });
      qc.invalidateQueries({ queryKey: ['rfid-readers'] });
      qc.invalidateQueries({ queryKey: ['pointeuses-for-enrol'] });
      qc.invalidateQueries({ queryKey: ['modules-all-pointeuses'] });
      qc.invalidateQueries({ queryKey: ['org-pointeuses'] });
      setEditDevice(null);
      setFeedback({ type: 'success', message: 'Équipement mis à jour.' });
    },
    onError: (e) => {
      setFeedback({ type: 'error', message: e.message });
    },
  });

  const rawSites = useMemo(() => sitesQuery.data || [], [sitesQuery.data]);
  const sites = sortByLatest(rawSites);

  const siteMap = useMemo(
    () => Object.fromEntries(sites.map((s) => [String(s.id), s])),
    [sites]
  );

  const deptMap = useMemo(
    () => Object.fromEntries((allDeptsQuery.data || []).map((d) => [String(d.id), d])),
    [allDeptsQuery.data]
  );

  useEffect(() => {
    setDeptId('');
    const latest = pickLatestId(rawSites);
    setSiteId((prev) => {
      if (prev && rawSites.some((s) => String(s.id) === String(prev))) return prev;
      return latest;
    });
  }, [selectedEntId, rawSites]);

  if (entreprises.isLoading) return <Loading />;
  if (entreprises.error) {
    return <ErrorState message={entreprises.error.message} onRetry={entreprises.refetch} />;
  }

  const catalogue = modulesQuery.data || [];
  const depts = deptsQuery.data || [];
  const editDepts = editDeptsQuery.data || [];
  const allFleetDevices = (allDevicesQuery.data || []).filter((d) => d.statut !== 'archive');
  const selectedEntDevices = (devicesQuery.data || []).filter((d) => d.statut !== 'archive');
  const devices = showAllFleet ? allFleetDevices : selectedEntDevices;
  const otherEntSummary = (() => {
    const map = new Map();
    for (const d of allFleetDevices) {
      if (String(d.entreprise_id || '') === String(selectedEntId || '')) continue;
      const eid = String(d.entreprise_id || '');
      if (!eid) continue;
      const existing = map.get(eid) || {
        id: eid,
        nom: d.entreprise_nom || entList.find((e) => String(e.id) === eid)?.nom || `Entreprise #${eid}`,
        count: 0,
      };
      existing.count += 1;
      map.set(eid, existing);
    }
    return Array.from(map.values());
  })();
  const selectedSiteObj = sites.find((s) => String(s.id) === String(siteId));

  const resolveModuleItem = (code) => {
    const target = normalizeModuleCode(code) || code;
    return catalogue.find((c) => (normalizeModuleCode(c.code) || c.code) === target);
  };

  const isModuleEnabled = (code) => Boolean(resolveModuleItem(code)?.active);

  const handleActivateAndJump = async (code) => {
    const item = resolveModuleItem(code);
    const apiCode = item?.code || code;
    try {
      await toggleModule.mutateAsync({ code: apiCode, enable: !isModuleEnabled(code) });
      const msg = `Module ${code.toUpperCase()} mis à jour pour cette entreprise.`;
      setFeedback({ type: 'success', message: msg });
      notify({
        nature: 'module',
        tone: 'success',
        title: 'Module mis à jour',
        message: msg,
      });
    } catch (e) {
      setFeedback({ type: 'error', message: e.message });
      notify({
        nature: 'module',
        tone: 'error',
        title: 'Échec modification module',
        message: e.message,
      });
    }
  };

  const handleProvision = async (e) => {
    e.preventDefault();
    setProvisionResult(null);
    setFeedback(null);

    if (!selectedEntId) {
      setFeedback({ type: 'error', message: 'Veuillez choisir une entreprise.' });
      return;
    }

    if (!isModuleEnabled(selectedModCode)) {
      try {
        const apiCode = resolveModuleItem(selectedModCode)?.code || selectedModCode;
        await toggleModule.mutateAsync({ code: apiCode, enable: true });
      } catch {
        // Continue even if user lacks module toggle perm and only has generer_bios
      }
    }

    if (selectedModCode === 'qrcode') {
      if (!siteId || !selectedSiteObj) {
        setFeedback({ type: 'error', message: 'Choisissez un site pour générer sa borne QR.' });
        return;
      }
      if (deptId) {
        provisionMutation.mutate({
          entreprise_id: selectedEntId,
          site_id: siteId,
          departement_id: deptId,
          nom: deviceNom.trim() || `QR ${selectedSiteObj.nom}`,
          device_type: 'qrcode_site',
          type_appareil: 'qrcode_site',
        });
      } else {
        setProvisionResult({
          type: 'qrcode',
          qrPayload: buildSiteQrPayload(selectedSiteObj),
          siteNom: selectedSiteObj.nom,
          hasGps: selectedSiteObj.latitude != null && selectedSiteObj.longitude != null,
        });
        setFeedback({
          type: 'success',
          message: `Module QR Code activé pour ${selectedSiteObj.nom}.`,
        });
      }
      return;
    }

    if (!siteId) {
      setFeedback({ type: 'error', message: 'Veuillez choisir un site (le département est facultatif).' });
      return;
    }

    provisionMutation.mutate({
      entreprise_id: selectedEntId,
      site_id: siteId,
      ...(deptId ? { departement_id: deptId } : {}),
      nom:
        deviceNom.trim() ||
        (selectedModCode === 'rfid' ? 'Lecteur RFID' : 'Pointeuse Biométrique'),
      device_type: selectedModCode,
      type_appareil: selectedModCode,
    });
  };

  const copyText = async (txt, label = 'Code') => {
    if (!txt) return;
    try {
      await navigator.clipboard.writeText(String(txt));
      setFeedback({ type: 'success', message: `${label} « ${txt} » copié.` });
    } catch {
      setFeedback({ type: 'error', message: 'Copie impossible' });
    }
  };

  const openEditDevice = (d) => {
    setEditDevice(d);
    setEditForm({
      nom: d.nom || '',
      site_id: d.site_id ? String(d.site_id) : '',
      departement_id: d.departement_id ? String(d.departement_id) : '',
    });
  };

  const handleSaveDevice = (e) => {
    e.preventDefault();
    if (!editDevice) return;
    if (!editForm.nom.trim()) {
      setFeedback({ type: 'error', message: 'Le nom de l’équipement est requis.' });
      return;
    }
    updateDeviceMutation.mutate({
      id: editDevice.id,
      payload: {
        nom: editForm.nom.trim(),
        ...(editForm.site_id ? { site_id: editForm.site_id } : {}),
        departement_id: editForm.departement_id || null,
      },
    });
  };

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

      {/* 1. Choix de l'entreprise cliente */}
      <Card>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: colors.text }}>
            1. Entreprise cliente
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              entreprises.refetch();
              modulesQuery.refetch();
              devicesQuery.refetch();
              allDevicesQuery.refetch();
              sitesQuery.refetch();
              allDeptsQuery.refetch();
            }}
            title="Actualiser"
          >
            <RefreshCw size={16} />
          </button>
        </div>

        {entList.length === 0 ? (
          <EmptyState message="Aucune entreprise disponible" />
        ) : (
          <SearchableEnterpriseSelect
            entreprises={entList}
            value={selectedEntId}
            allowAll={false}
            onChange={(val) => {
              selectEntreprise(val);
              setSiteId('');
              setDeptId('');
              setProvisionResult(null);
            }}
          />
        )}
      </Card>

      {/* 2. Licences / Modules payés */}
      {selectedEntId && (
        <Card>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <Blocks size={17} color={colors.primary} />
            <span style={{ fontSize: 15, fontWeight: 700, color: colors.text }}>
              2. Modules souscrits (licences)
            </span>
          </div>
          <div style={{ fontSize: 12, color: colors.textMuted, marginBottom: 10 }}>
            Les entreprises n&apos;apparaissent dans un module que si celui-ci est activé.
          </div>

          {MODULE_REGISTRY.map((mod) => {
            const active = isModuleEnabled(mod.code);
            const Icon = MODULE_ICONS[mod.code] || Cpu;
            return (
              <div
                key={mod.code}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '10px 0',
                  borderTop: `1px solid ${colors.border}`,
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1 }}>
                  <Icon size={18} color={active ? mod.color : colors.textMuted} />
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 600, color: colors.text }}>{mod.label}</div>
                    <div style={{ fontSize: 12, color: colors.textMuted }}>{mod.description}</div>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={active}
                  className="switch-track"
                  disabled={toggleModule.isPending}
                  style={{ backgroundColor: active ? mod.color : colors.secondary }}
                  onClick={() => handleActivateAndJump(mod.code)}
                >
                  <span
                    className="switch-thumb"
                    style={{ transform: active ? 'translateX(20px)' : 'translateX(0)' }}
                  />
                </button>
              </div>
            );
          })}
        </Card>
      )}

      {/* 3. Provisionner / Ajouter un appareil */}
      {selectedEntId && (
        <Card>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <Plus size={17} color={colors.primary} />
            <span style={{ fontSize: 15, fontWeight: 700, color: colors.text }}>
              3. Ajouter un équipement / appareil
            </span>
          </div>

          <div style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
            {MODULE_REGISTRY.map((mod) => {
              const selected = selectedModCode === mod.code;
              return (
                <button
                  key={mod.code}
                  type="button"
                  onClick={() => {
                    setSelectedModCode(mod.code);
                    setProvisionResult(null);
                  }}
                  style={{
                    flex: 1,
                    minWidth: 95,
                    padding: '8px 10px',
                    borderRadius: 8,
                    border: `1px solid ${selected ? mod.color : colors.border}`,
                    backgroundColor: selected ? mod.color : colors.surfaceMuted,
                    color: selected ? '#fff' : colors.text,
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {mod.shortLabel}
                </button>
              );
            })}
          </div>

          <form onSubmit={handleProvision}>
            <select
              className="input"
              value={siteId}
              onChange={(e) => {
                setSiteId(e.target.value);
                setDeptId('');
              }}
              style={{ marginBottom: 10 }}
            >
              <option value="">Choisir un site *</option>
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nom}
                </option>
              ))}
            </select>

            {siteId && (
              <select
                className="input"
                value={deptId}
                onChange={(e) => setDeptId(e.target.value)}
                style={{ marginBottom: 10 }}
              >
                <option value="">Département (facultatif)...</option>
                {depts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nom}
                  </option>
                ))}
              </select>
            )}

            <input
              className="input"
              placeholder={
                selectedModCode === 'biometrie'
                  ? 'Nom (ex: Pointeuse Accueil)'
                  : selectedModCode === 'qrcode'
                    ? 'Nom de la borne QR (ex: Entrée Siège)'
                    : 'Nom du lecteur RFID'
              }
              value={deviceNom}
              onChange={(e) => setDeviceNom(e.target.value)}
            />

            {selectedModCode === 'qrcode' && selectedSiteObj && (
              <div
                style={{
                  backgroundColor: colors.background,
                  padding: 10,
                  borderRadius: 8,
                  marginBottom: 12,
                  fontSize: 12,
                  color: colors.textMuted,
                }}
              >
                {selectedSiteObj.latitude != null && selectedSiteObj.longitude != null
                  ? `GPS configuré : ${selectedSiteObj.latitude}, ${selectedSiteObj.longitude} (rayon ${selectedSiteObj.rayon_metres || 100}m)`
                  : '⚠️ Coordonnées GPS absentes sur ce site — configurez-les dans Organisation > Sites & Dépts pour verrouiller le pointage sur site.'}
              </div>
            )}

            <button
              type="submit"
              className="btn"
              style={{ backgroundColor: colors.primary }}
              disabled={provisionMutation.isPending}
            >
              {provisionMutation.isPending ? (
                <span className="spinner-sm" />
              ) : selectedModCode === 'qrcode' ? (
                'Activer & Générer le QR Code Site'
              ) : (
                'Créer l’appareil & Générer le code'
              )}
            </button>
          </form>

          {provisionResult && (
            <div
              style={{
                marginTop: 14,
                padding: 14,
                borderRadius: 10,
                backgroundColor: colors.infoSoft,
                border: `1px solid ${colors.infoBorder}`,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: colors.infoText, fontWeight: 700 }}>
                <CheckCircle2 size={18} />
                <span>Équipement prêt</span>
              </div>

              {provisionResult.serial && (
                <div style={{ marginTop: 10 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: colors.infoText, textTransform: 'uppercase' }}>
                    Numéro de série (BIOS)
                  </div>
                  <div
                    style={{
                      fontSize: 22,
                      fontWeight: 800,
                      color: colors.primary,
                      margin: '4px 0 8px',
                      letterSpacing: 1,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {provisionResult.serial}
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => copyText(provisionResult.serial, 'Code BIOS')}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '8px 12px',
                        borderRadius: 8,
                        border: 'none',
                        backgroundColor: colors.primary,
                        color: '#fff',
                        fontWeight: 600,
                        fontSize: 12.5,
                        cursor: 'pointer',
                      }}
                    >
                      <Copy size={14} />
                      <span>Copier le code BIOS</span>
                    </button>

                    {provisionResult.pairing_code && (
                      <button
                        type="button"
                        onClick={() => copyText(provisionResult.pairing_code, "Code d'appairage")}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '8px 12px',
                          borderRadius: 8,
                          border: `1px solid ${colors.infoBorder}`,
                          backgroundColor: colors.card,
                          color: colors.infoText,
                          fontWeight: 700,
                          fontSize: 12.5,
                          cursor: 'pointer',
                        }}
                      >
                        <Copy size={14} />
                        <span>Appairage : {provisionResult.pairing_code}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {provisionResult.qrPayload && (
                <div style={{ marginTop: 10 }}>
                  <div style={{ fontSize: 13, color: colors.text, marginBottom: 6 }}>
                    Jeton QR du site <strong>{provisionResult.siteNom}</strong> :{' '}
                    <code style={{ fontWeight: 700 }}>{provisionResult.qrPayload}</code>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText(provisionResult.qrPayload, 'Jeton QR')}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '6px 10px',
                      borderRadius: 8,
                      border: `1px solid ${colors.border}`,
                      backgroundColor: colors.card,
                      color: colors.text,
                      fontWeight: 600,
                      fontSize: 12,
                      cursor: 'pointer',
                    }}
                  >
                    <Copy size={13} />
                    <span>Copier le jeton QR</span>
                  </button>
                </div>
              )}

              {onNavigateSpace && (
                <button
                  type="button"
                  onClick={() => onNavigateSpace(`mod_${selectedModCode}`)}
                  style={{
                    display: 'block',
                    marginTop: 12,
                    background: 'none',
                    border: 'none',
                    color: colors.primary,
                    fontWeight: 700,
                    padding: 0,
                    cursor: 'pointer',
                    fontSize: 13,
                  }}
                >
                  Ouvrir l&apos;espace {selectedModCode.toUpperCase()} →
                </button>
              )}
            </div>
          )}
        </Card>
      )}

      {/* 4. Appareils existants de cette entreprise (ou parc complet) */}
      {selectedEntId && (
        <Card>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 8, flexWrap: 'wrap' }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: colors.text }}>
              {showAllFleet
                ? `Tout le parc d’équipements (${devices.length})`
                : `Équipements de l’entreprise (${devices.length})`}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, color: colors.textMuted, fontVariantNumeric: 'tabular-nums' }}>
                {devices.filter((d) => d.en_ligne).length} en ligne
              </span>
              {allFleetDevices.length > selectedEntDevices.length && (
                <button
                  type="button"
                  onClick={() => setShowAllFleet((v) => !v)}
                  style={{
                    border: `1px solid ${colors.primary}`,
                    backgroundColor: showAllFleet ? colors.primary : colors.accentSurface,
                    color: showAllFleet ? '#fff' : colors.primary,
                    borderRadius: 6,
                    padding: '4px 10px',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {showAllFleet
                    ? 'Entreprise sélectionnée'
                    : `Voir tout le parc (${allFleetDevices.length})`}
                </button>
              )}
            </div>
          </div>

          {!showAllFleet && otherEntSummary.length > 0 && (
            <div
              style={{
                backgroundColor: colors.infoSoft,
                border: `1px solid ${colors.infoBorder}`,
                borderRadius: 8,
                padding: '8px 10px',
                marginBottom: 10,
                fontSize: 12,
                color: colors.infoText,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                flexWrap: 'wrap',
              }}
            >
              <span>Équipements installés dans d&apos;autres entreprises :</span>
              {otherEntSummary.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    selectEntreprise(item.id);
                    setSiteId('');
                    setDeptId('');
                    setProvisionResult(null);
                  }}
                  style={{
                    border: `1px solid ${colors.infoBorder}`,
                    backgroundColor: colors.card,
                    color: colors.primary,
                    borderRadius: 6,
                    padding: '2px 8px',
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {item.nom} ({item.count})
                </button>
              ))}
            </div>
          )}

          {devices.length === 0 ? (
            <div style={{ fontSize: 13, color: colors.textMuted }}>
              Aucun équipement encore enregistré pour cette entreprise.
            </div>
          ) : (
            devices.map((d) => {
              const typeKey = d.device_type || d.type_appareil || resolveDeviceModule(d);
              const siteObj = siteMap[String(d.site_id)];
              const siteNom = d.site_nom || siteObj?.nom;
              const deptNom = d.departement_nom || deptMap[String(d.departement_id)]?.nom;
              const entNom = d.entreprise_nom || entList.find((e) => String(e.id) === String(d.entreprise_id))?.nom;
              const lastSeen = formatLastSeen(d.last_seen || d.derniere_connexion);
              const pendingSync = Number(d.pending_sync ?? d.file_attente ?? 0);
              const isQrSite = typeKey === 'qrcode_site' || typeKey === 'qrcode';

              return (
                <div
                  key={d.id}
                  style={{
                    padding: '12px 0',
                    borderTop: `1px solid ${colors.border}`,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: 10,
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ flex: 1, minWidth: 220 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 14, fontWeight: 700, color: colors.text }}>
                        {d.nom || 'Équipement'}
                      </span>
                      <Badge
                        label={d.en_ligne ? 'En ligne' : d.bios_statut || 'Hors ligne'}
                        tone={d.en_ligne ? 'success' : 'neutral'}
                      />
                      {d.statut === 'maintenance' && (
                        <Badge label="Maintenance" tone="warning" />
                      )}
                      {pendingSync > 0 && (
                        <Badge label={`${pendingSync} en attente`} tone="warning" />
                      )}
                    </div>

                    <div
                      style={{
                        fontSize: 12,
                        color: colors.textMuted,
                        marginTop: 4,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {d.serial} • {DEVICE_TYPE_LABELS[typeKey] || typeKey}
                      {showAllFleet && entNom ? ` • ${entNom}` : ''}
                      {siteNom ? ` • ${siteNom}` : ''}
                      {deptNom ? ` / ${deptNom}` : ''}
                    </div>

                    {(lastSeen || d.rssi != null || d.pairing_code) && (
                      <div
                        style={{
                          display: 'flex',
                          gap: 12,
                          flexWrap: 'wrap',
                          marginTop: 4,
                          fontSize: 11.5,
                          color: colors.textMuted,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {lastSeen && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <Clock size={12} />
                            {lastSeen}
                          </span>
                        )}
                        {d.rssi != null && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <Wifi size={12} />
                            {d.rssi} dBm
                          </span>
                        )}
                        {d.pairing_code && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <AlertTriangle size={12} color={colors.primary} />
                            Appairage : {d.pairing_code}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                    {d.serial && (
                      <button
                        type="button"
                        onClick={() => copyText(d.serial, 'BIOS')}
                        title="Copier le code BIOS"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          padding: '6px 10px',
                          borderRadius: 8,
                          border: `1px solid ${colors.border}`,
                          backgroundColor: colors.surfaceMuted,
                          color: colors.text,
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        <Copy size={13} />
                        <span>BIOS</span>
                      </button>
                    )}

                    {isQrSite && siteObj && (
                      <button
                        type="button"
                        onClick={() => {
                          const payload = buildSiteQrPayload(siteObj);
                          setProvisionResult({
                            type: 'qrcode',
                            qrPayload: payload,
                            siteNom: siteObj.nom,
                            hasGps: siteObj.latitude != null && siteObj.longitude != null,
                          });
                          copyText(payload, 'Jeton QR');
                        }}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          padding: '6px 10px',
                          borderRadius: 8,
                          border: `1px solid ${colors.border}`,
                          backgroundColor: colors.surfaceMuted,
                          color: colors.primary,
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        <QrCode size={13} />
                        <span>QR Site</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => openEditDevice(d)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        padding: '6px 10px',
                        borderRadius: 8,
                        border: `1px solid ${colors.border}`,
                        backgroundColor: colors.surfaceMuted,
                        color: colors.text,
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      <Edit3 size={13} />
                      <span>Modifier</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </Card>
      )}

      {/* Modal modification rapide équipement */}
      {editDevice && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
            zIndex: 1000,
          }}
        >
          <div
            style={{
              backgroundColor: colors.card,
              border: `1px solid ${colors.border}`,
              borderRadius: 14,
              padding: 20,
              width: '100%',
              maxWidth: 440,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: colors.text }}>
                Modifier l&apos;équipement
              </div>
              <button type="button" className="icon-btn" onClick={() => setEditDevice(null)}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveDevice}>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: colors.textMuted, marginBottom: 4 }}>
                Nom de l&apos;équipement *
              </label>
              <input
                className="input"
                value={editForm.nom}
                onChange={(e) => setEditForm((f) => ({ ...f, nom: e.target.value }))}
                style={{ marginBottom: 10 }}
              />

              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: colors.textMuted, marginBottom: 4 }}>
                Site affecté
              </label>
              <select
                className="input"
                value={editForm.site_id}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, site_id: e.target.value, departement_id: '' }))
                }
                style={{ marginBottom: 10 }}
              >
                <option value="">Sélectionner un site...</option>
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nom}
                  </option>
                ))}
              </select>

              {editForm.site_id && (
                <>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: colors.textMuted, marginBottom: 4 }}>
                    Département (facultatif)
                  </label>
                  <select
                    className="input"
                    value={editForm.departement_id}
                    onChange={(e) => setEditForm((f) => ({ ...f, departement_id: e.target.value }))}
                    style={{ marginBottom: 14 }}
                  >
                    <option value="">Site entier</option>
                    {editDepts.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.nom}
                      </option>
                    ))}
                  </select>
                </>
              )}

              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 8 }}>
                <button
                  type="button"
                  onClick={() => setEditDevice(null)}
                  style={{
                    padding: '9px 14px',
                    borderRadius: 8,
                    border: `1px solid ${colors.border}`,
                    backgroundColor: colors.surfaceMuted,
                    color: colors.text,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="btn"
                  style={{ width: 'auto', padding: '9px 18px', backgroundColor: colors.primary }}
                  disabled={updateDeviceMutation.isPending}
                >
                  {updateDeviceMutation.isPending ? <span className="spinner-sm" /> : 'Enregistrer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
