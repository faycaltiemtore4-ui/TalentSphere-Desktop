import React, { useState, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ClipboardCheck,
  CheckSquare,
  Square,
  Download,
  Printer,
  History,
  FilePlus2,
  X,
  CheckCheck,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { ROLES, ROLE_LABELS } from '../config/roles';
import { useEntreprises } from '../features/entreprises/hooks';
import { pointeusesApi } from '../features/pointeuses/api';
import SearchableEnterpriseSelect from './ui/SearchableEnterpriseSelect';
import SignaturePad, { SignaturePreview } from './ui/SignaturePad';
import Badge from './ui/Badge';
import {
  CHECKLIST_VERSION,
  INSTALLATION_CHECKLIST_ITEMS,
  fetchInstallationCriteria,
  fetchInstallationPvs,
  saveInstallationPv,
  syncPendingComplianceRecords,
  exportInstallationPvPDF,
  printInstallationPv,
} from '../utils/complianceStore';
import { colors } from '../theme/colors';

export default function InstallationPvModal({
  visible,
  onClose,
  initialEntrepriseId = '',
  initialSiteId = '',
  initialSiteNom = '',
  initialSerial = '',
  onSaved,
}) {
  const { user } = useAuth();
  const canAccess = user?.role === ROLES.SUPERADMIN || user?.role === ROLES.TECHNICIEN;

  const [tab, setTab] = useState('new');
  const [entId, setEntId] = useState(initialEntrepriseId ? String(initialEntrepriseId) : '');
  const [siteId, setSiteId] = useState(initialSiteId ? String(initialSiteId) : '');
  const [siteNomManual, setSiteNomManual] = useState(initialSiteNom || '');
  const [serial, setSerial] = useState(initialSerial || '');
  const [clientNom, setClientNom] = useState('');
  const [clientFonction, setClientFonction] = useState("Gérant / Chef d'entreprise");
  const [commentaires, setCommentaires] = useState('');
  const [checklist, setChecklist] = useState(() =>
    Object.fromEntries(INSTALLATION_CHECKLIST_ITEMS.map((i) => [i.id, false]))
  );
  const [sigState, setSigState] = useState({ hasSignature: false, dataUrl: '' });
  const [saving, setSaving] = useState(false);
  const [syncingPending, setSyncingPending] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [lastSavedPv, setLastSavedPv] = useState(null);
  const [pvList, setPvList] = useState([]);
  const [loadingList, setLoadingList] = useState(false);

  const entreprisesQuery = useEntreprises();
  const entreprises = useMemo(() => entreprisesQuery.data || [], [entreprisesQuery.data]);

  const criteriaQuery = useQuery({
    queryKey: ['installation-criteres'],
    queryFn: fetchInstallationCriteria,
    enabled: Boolean(visible && canAccess),
    retry: false,
  });
  const checklistItems = useMemo(
    () => (Array.isArray(criteriaQuery.data) && criteriaQuery.data.length > 0 ? criteriaQuery.data : INSTALLATION_CHECKLIST_ITEMS),
    [criteriaQuery.data]
  );

  const sitesQuery = useQuery({
    queryKey: ['pv-sites', entId],
    queryFn: () => pointeusesApi.sitesForEntreprise(entId).catch(() => []),
    enabled: Boolean(visible && entId),
    retry: false,
  });
  const sites = useMemo(() => sitesQuery.data || [], [sitesQuery.data]);

  useEffect(() => {
    if (!visible) return;
    setTab('new');
    setFeedback(null);
    setLastSavedPv(null);
    setEntId(initialEntrepriseId ? String(initialEntrepriseId) : '');
    setSiteId(initialSiteId ? String(initialSiteId) : '');
    setSiteNomManual(initialSiteNom || '');
    setSerial(initialSerial || '');
    setClientNom('');
    setClientFonction("Gérant / Chef d'entreprise");
    setCommentaires('');
    setChecklist(Object.fromEntries(INSTALLATION_CHECKLIST_ITEMS.map((i) => [i.id, false])));
    setSigState({ hasSignature: false, dataUrl: '' });
  }, [visible, initialEntrepriseId, initialSiteId, initialSiteNom, initialSerial]);

  useEffect(() => {
    if (!visible || !canAccess) return;
    let active = true;
    setLoadingList(true);
    syncPendingComplianceRecords(user)
      .catch(() => {})
      .then(() => fetchInstallationPvs(entId || ''))
      .then((list) => {
        if (active) setPvList(list);
      })
      .finally(() => {
        if (active) setLoadingList(false);
      });
    return () => {
      active = false;
    };
  }, [visible, canAccess, entId, user]);

  if (!visible || !canAccess) return null;

  const selectedEnt = entreprises.find((e) => String(e.id) === String(entId));
  const selectedSite = sites.find((s) => String(s.id) === String(siteId));
  const checkedCount = checklistItems.filter((i) => Boolean(checklist[i.id])).length;
  const requiredMissing = checklistItems.some((i) => i.required && !checklist[i.id]);

  const toggleItem = (id) => {
    setChecklist((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const checkAll = () => {
    setChecklist(Object.fromEntries(checklistItems.map((i) => [i.id, true])));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setFeedback(null);
    if (!entId && !selectedEnt) {
      setFeedback({ type: 'error', message: "Veuillez sélectionner l'entreprise cliente." });
      return;
    }
    if (requiredMissing) {
      setFeedback({
        type: 'error',
        message: 'Veuillez faire cocher au minimum les vérifications essentielles marquées (*).',
      });
      return;
    }
    if (!clientNom.trim()) {
      setFeedback({
        type: 'error',
        message: "Veuillez saisir le nom du gérant / chef d'entreprise signataire.",
      });
      return;
    }
    if (!sigState.hasSignature || !sigState.dataUrl) {
      setFeedback({
        type: 'error',
        message: "La signature électronique du gérant / chef d'entreprise est requise.",
      });
      return;
    }

    setSaving(true);
    try {
      const installateurNom =
        [user?.employe_prenom, user?.employe_nom].filter(Boolean).join(' ') || user?.email || 'Technicien';
      const { record, synced, syncError } = await saveInstallationPv({
        entreprise_id: entId || selectedEnt?.id || null,
        entreprise_nom: selectedEnt?.nom || '',
        site_id: siteId || selectedSite?.id || null,
        site_nom: selectedSite?.nom || siteNomManual || 'Site principal',
        equipement_serial: serial.trim(),
        installateur_nom: installateurNom,
        installateur_role: ROLE_LABELS[user?.role] || user?.role,
        client_nom: clientNom.trim(),
        client_fonction: clientFonction.trim() || "Gérant / Chef d'entreprise",
        checklist,
        commentaires: commentaires.trim(),
        signature_data_url: sigState.dataUrl,
      });
      setLastSavedPv(record);
      setPvList((prev) => [record, ...prev.filter((p) => String(p.id) !== String(record.id))]);
      setFeedback({
        type: synced ? 'success' : 'warning',
        message: synced
          ? "PV d'installation signé et enregistré sur le serveur."
          : `PV signé et sauvegardé localement uniquement (synchro en attente${syncError ? ` : ${syncError}` : ''}).`,
      });
      onSaved?.(record);
    } catch (err) {
      setFeedback({ type: 'error', message: err.message || "Erreur lors de l'enregistrement du PV." });
    } finally {
      setSaving(false);
    }
  };

  const pendingPvCount = pvList.filter((p) => p?.synced === false).length;

  const handleRetrySyncPending = async () => {
    setSyncingPending(true);
    setFeedback(null);
    try {
      const res = await syncPendingComplianceRecords(user);
      const list = await fetchInstallationPvs(entId || '');
      setPvList(list);
      if (res.failedCount > 0) {
        setFeedback({
          type: 'warning',
          message: `Synchronisation partielle ou impossible (${res.lastError || 'erreur réseau'}).`,
        });
      } else {
        setFeedback({
          type: 'success',
          message: `${res.pvsSynced} PV synchronisé(s) avec le serveur.`,
        });
      }
    } finally {
      setSyncingPending(false);
    }
  };

  return (
    <div className="modal-backdrop">
      <div className="modal-sheet" style={{ maxWidth: 640, maxHeight: '92vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ClipboardCheck size={20} color={colors.primary} />
            <h3 style={{ margin: 0, fontSize: 18, color: colors.text }}>
              PV & Recette d&apos;installation client
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: colors.textMuted, padding: 4 }}
          >
            <X size={20} />
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
          <button
            type="button"
            onClick={() => setTab('new')}
            style={{
              flex: 1,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              padding: '9px 10px',
              borderRadius: 10,
              border: `1px solid ${tab === 'new' ? colors.primary : colors.border}`,
              backgroundColor: tab === 'new' ? colors.primary : colors.surfaceMuted,
              color: tab === 'new' ? '#fff' : colors.text,
              fontSize: 13,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <FilePlus2 size={15} />
            <span>Nouveau PV client</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            style={{
              flex: 1,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              padding: '9px 10px',
              borderRadius: 10,
              border: `1px solid ${tab === 'history' ? colors.primary : colors.border}`,
              backgroundColor: tab === 'history' ? colors.primary : colors.surfaceMuted,
              color: tab === 'history' ? '#fff' : colors.text,
              fontSize: 13,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <History size={15} />
            <span>Historique ({pvList.length})</span>
          </button>
        </div>

        {feedback && (
          <div
            className={`toast-banner ${
              feedback.type === 'error'
                ? 'toast-error'
                : feedback.type === 'warning'
                  ? 'toast-warning'
                  : 'toast-success'
            }`}
          >
            <span>{feedback.message}</span>
          </div>
        )}

        {tab === 'history' ? (
          <div>
            {pendingPvCount > 0 && !loadingList && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  padding: '9px 11px',
                  borderRadius: 9,
                  backgroundColor: colors.warningSoft,
                  border: `1px solid ${colors.warningBorder}`,
                  color: colors.warningText,
                  fontSize: 12.5,
                  marginBottom: 10,
                }}
              >
                <span>{pendingPvCount} PV en attente de synchronisation serveur</span>
                <button
                  type="button"
                  disabled={syncingPending}
                  onClick={handleRetrySyncPending}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '5px 10px',
                    borderRadius: 7,
                    border: `1px solid ${colors.warningBorder}`,
                    backgroundColor: colors.card,
                    color: colors.warningText,
                    fontWeight: 700,
                    fontSize: 12,
                    cursor: 'pointer',
                  }}
                >
                  <RefreshCw size={13} />
                  <span>{syncingPending ? 'Synchro...' : 'Synchroniser'}</span>
                </button>
              </div>
            )}
            {loadingList ? (
              <div style={{ padding: '24px 0', textAlign: 'center', color: colors.textMuted }}>
                Chargement des PV...
              </div>
            ) : pvList.length === 0 ? (
              <div
                style={{
                  padding: 24,
                  textAlign: 'center',
                  borderRadius: 10,
                  border: `1px dashed ${colors.border}`,
                  color: colors.textMuted,
                  fontSize: 13,
                }}
              >
                Aucun procès-verbal enregistré pour cette sélection.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {pvList.map((pv) => {
                  const okCount = checklistItems.filter((i) => Boolean(pv.checklist?.[i.id])).length;
                  return (
                    <div
                      key={pv.id}
                      style={{
                        border: `1px solid ${colors.border}`,
                        backgroundColor: colors.surfaceMuted,
                        borderRadius: 12,
                        padding: 12,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                        <div>
                          <div style={{ fontSize: 14, fontWeight: 700, color: colors.text }}>
                            {pv.entreprise_nom || 'Entreprise'} — {pv.site_nom || 'Site'}
                          </div>
                          <div style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>
                            Signé par <strong>{pv.client_nom}</strong> ({pv.client_fonction || 'Gérant'}) ·{' '}
                            {pv.signed_at ? new Date(pv.signed_at).toLocaleString('fr-FR') : '—'}
                          </div>
                          {pv.equipement_serial && (
                            <div style={{ fontSize: 12, color: colors.primary, fontWeight: 600, marginTop: 2 }}>
                              Équipement : {pv.equipement_serial}
                            </div>
                          )}
                          {pv.integrity_hash && (
                            <div style={{ fontSize: 11, color: colors.textMuted, marginTop: 3, fontFamily: 'monospace' }}>
                              SHA-256 : {String(pv.integrity_hash).slice(0, 18)}… (v{pv.checklist_version || CHECKLIST_VERSION})
                            </div>
                          )}
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                          <Badge
                            label={`${okCount}/${checklistItems.length} validés`}
                            tone={okCount === checklistItems.length ? 'success' : 'info'}
                          />
                          <Badge
                            label={pv.synced === false ? 'Synchro en attente' : 'Synchronisé'}
                            tone={pv.synced === false ? 'warning' : 'success'}
                          />
                        </div>
                      </div>

                      {pv.commentaires && (
                        <div style={{ fontSize: 12, color: colors.textMuted, marginTop: 6, fontStyle: 'italic' }}>
                          &laquo; {pv.commentaires} &raquo;
                        </div>
                      )}

                      {pv.signature_data_url && (
                        <div style={{ marginTop: 8 }}>
                          <SignaturePreview dataUrl={pv.signature_data_url} height={85} />
                        </div>
                      )}

                      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                        <button
                          type="button"
                          onClick={() => exportInstallationPvPDF(pv)}
                          style={{
                            flex: 1,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 6,
                            padding: '9px 12px',
                            borderRadius: 8,
                            border: `1px solid ${colors.primary}`,
                            backgroundColor: colors.card,
                            color: colors.primary,
                            fontSize: 13,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          <Download size={15} />
                          <span>Télécharger PDF</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => printInstallationPv(pv)}
                          style={{
                            flex: 1,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 6,
                            padding: '9px 12px',
                            borderRadius: 8,
                            border: `1px solid ${colors.border}`,
                            backgroundColor: colors.card,
                            color: colors.text,
                            fontSize: 13,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          <Printer size={15} />
                          <span>Imprimer</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : lastSavedPv ? (
          <div>
            <div
              style={{
                backgroundColor: colors.successSoft,
                border: `1px solid ${colors.successBorder}`,
                borderRadius: 10,
                padding: 14,
                marginBottom: 14,
              }}
            >
              <div style={{ fontSize: 15, fontWeight: 700, color: colors.successText }}>
                PV de réception validé et signé
              </div>
              <div style={{ fontSize: 13, color: colors.successText, marginTop: 4 }}>
                {lastSavedPv.entreprise_nom} • {lastSavedPv.site_nom}
              </div>
              <div style={{ fontSize: 12.5, color: colors.textMuted, marginTop: 4 }}>
                Signé par <strong>{lastSavedPv.client_nom}</strong> ({checkedCount}/{checklistItems.length} points validés)
              </div>
              {lastSavedPv.integrity_hash && (
                <div style={{ fontSize: 11, color: colors.textMuted, marginTop: 4, fontFamily: 'monospace' }}>
                  Empreinte SHA-256 : {String(lastSavedPv.integrity_hash).slice(0, 20)}…
                </div>
              )}
            </div>

            <SignaturePreview dataUrl={lastSavedPv.signature_data_url} height={125} />

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 14 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => exportInstallationPvPDF(lastSavedPv)}
                  className="btn"
                  style={{ flex: 1, minWidth: 160, backgroundColor: colors.primary }}
                >
                  <Download size={16} />
                  <span>Télécharger PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => printInstallationPv(lastSavedPv)}
                  className="btn"
                  style={{
                    flex: 1,
                    minWidth: 130,
                    backgroundColor: colors.card,
                    color: colors.primary,
                    border: `1px solid ${colors.primary}`,
                  }}
                >
                  <Printer size={16} />
                  <span>Imprimer</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setLastSavedPv(null);
                  setSigState({ hasSignature: false, dataUrl: '' });
                  setClientNom('');
                  setCommentaires('');
                  setChecklist(Object.fromEntries(checklistItems.map((i) => [i.id, false])));
                  setFeedback(null);
                }}
                className="btn"
                style={{ backgroundColor: colors.surfaceMuted, color: colors.text, border: `1px solid ${colors.border}` }}
              >
                <FilePlus2 size={15} />
                <span>Remplir un autre PV</span>
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSave}>
            <div style={{ fontSize: 12.5, color: colors.textMuted, marginBottom: 12, lineHeight: '18px' }}>
              À remplir avec le <strong>gérant ou chef d&apos;entreprise</strong> en fin d&apos;installation pour confirmer le bon fonctionnement devant lui et la prise en main.
            </div>

            <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
              Entreprise cliente *
            </label>
            <SearchableEnterpriseSelect
              entreprises={entreprises}
              value={entId}
              allowAll={false}
              placeholder="Choisir une entreprise..."
              onChange={(val) => {
                setEntId(val);
                setSiteId('');
              }}
              style={{ marginBottom: 10 }}
            />

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12 }}>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                  Site concerné
                </label>
                {sites.length > 0 ? (
                  <select
                    className="input"
                    value={siteId}
                    onChange={(e) => setSiteId(e.target.value)}
                    style={{ marginBottom: 0 }}
                  >
                    <option value="">Site principal / Tous</option>
                    {sites.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nom}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    className="input"
                    placeholder="Nom du site"
                    value={siteNomManual}
                    onChange={(e) => setSiteNomManual(e.target.value)}
                    style={{ marginBottom: 0 }}
                  />
                )}
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                  Code BIOS / Équipement
                </label>
                <input
                  className="input"
                  placeholder="Ex : BIOS-XXXXXX"
                  value={serial}
                  onChange={(e) => setSerial(e.target.value)}
                  style={{ marginBottom: 0 }}
                />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: colors.text }}>
                Cases de vérification client ({checkedCount}/{checklistItems.length})
              </span>
              <button
                type="button"
                onClick={checkAll}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '4px 9px',
                  borderRadius: 6,
                  border: `1px solid ${colors.border}`,
                  backgroundColor: colors.surfaceMuted,
                  color: colors.primary,
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <CheckCheck size={13} />
                <span>Tout cocher</span>
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginBottom: 14 }}>
              {checklistItems.map((item) => {
                const checked = Boolean(checklist[item.id]);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggleItem(item.id)}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 9,
                      padding: '9px 11px',
                      borderRadius: 9,
                      border: `1px solid ${checked ? colors.primary : colors.border}`,
                      backgroundColor: checked ? colors.accentSurface : colors.surfaceMuted,
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    {checked ? (
                      <CheckSquare size={18} color={colors.primary} style={{ flexShrink: 0, marginTop: 1 }} />
                    ) : (
                      <Square size={18} color={colors.textMuted} style={{ flexShrink: 0, marginTop: 1 }} />
                    )}
                    <span style={{ fontSize: 12.5, color: colors.text, fontWeight: checked ? 600 : 500, lineHeight: '18px' }}>
                      {item.label}
                      {item.required ? ' *' : ''}
                    </span>
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                  Nom du gérant / chef d&apos;entreprise *
                </label>
                <input
                  className="input"
                  placeholder="Ex : Ibrahim Koné"
                  value={clientNom}
                  onChange={(e) => setClientNom(e.target.value)}
                  style={{ marginBottom: 0 }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                  Fonction
                </label>
                <input
                  className="input"
                  placeholder="Gérant / Directeur"
                  value={clientFonction}
                  onChange={(e) => setClientFonction(e.target.value)}
                  style={{ marginBottom: 0 }}
                />
              </div>
            </div>

            <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
              Observations / réserves éventuelles du client
            </label>
            <textarea
              className="input"
              rows={2}
              placeholder="Ex : Tout fonctionne bien devant le gérant, formation terminée..."
              value={commentaires}
              onChange={(e) => setCommentaires(e.target.value)}
              style={{ marginBottom: 12, resize: 'vertical' }}
            />

            <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 6 }}>
              Signature du gérant / chef d&apos;entreprise *
            </label>
            <SignaturePad
              onChange={setSigState}
              disabled={saving}
              height={155}
              placeholder="Faire signer le gérant / chef d'entreprise ici"
            />

            <button
              type="submit"
              disabled={saving}
              className="btn"
              style={{ backgroundColor: colors.success, marginTop: 14 }}
            >
              {saving ? <span className="spinner-sm" /> : 'Enregistrer & faire valider le PV'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
