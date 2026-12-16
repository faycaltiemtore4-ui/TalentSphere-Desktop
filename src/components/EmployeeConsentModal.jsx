import React, { useState, useEffect } from 'react';
import { FileCheck2, CheckSquare, Square, Download, Printer, RefreshCw, X } from 'lucide-react';
import SignaturePad, { SignaturePreview } from './ui/SignaturePad';
import Badge from './ui/Badge';
import {
  CLAUSES_VERSION,
  EMPLOYEE_CONSENT_CLAUSES,
  fetchEmployeeConsent,
  saveEmployeeConsent,
  syncPendingComplianceRecords,
  exportEmployeeConsentPDF,
  printEmployeeConsent,
} from '../utils/complianceStore';
import { colors } from '../theme/colors';

export default function EmployeeConsentModal({ visible, user, entLabel = '', onClose, onSigned }) {
  const defaultName = [user?.employe_prenom, user?.employe_nom].filter(Boolean).join(' ') || '';

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncingPending, setSyncingPending] = useState(false);
  const [record, setRecord] = useState(null);
  const [editing, setEditing] = useState(false);
  const [fullName, setFullName] = useState(defaultName);
  const [accepted, setAccepted] = useState(false);
  const [sigState, setSigState] = useState({ hasSignature: false, dataUrl: '' });
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    setFeedback(null);
    setLoading(true);
    syncPendingComplianceRecords(user)
      .catch(() => {})
      .then(() => fetchEmployeeConsent(user))
      .then((res) => {
        if (!active) return;
        setRecord(res);
        setEditing(!res);
        setFullName(res?.nom_complet || defaultName);
        setAccepted(false);
        setSigState({ hasSignature: false, dataUrl: '' });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [visible, user, defaultName]);

  if (!visible) return null;

  const canSubmit = Boolean(fullName.trim() && accepted && sigState.hasSignature && !saving);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!fullName.trim()) {
      setFeedback({ type: 'error', message: 'Veuillez saisir votre nom complet.' });
      return;
    }
    if (!accepted) {
      setFeedback({ type: 'error', message: 'Veuillez cocher la case de consentement.' });
      return;
    }
    if (!sigState.hasSignature || !sigState.dataUrl) {
      setFeedback({ type: 'error', message: 'Veuillez apposer votre signature dans le cadre.' });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const { record: saved, synced, syncError } = await saveEmployeeConsent(user, {
        nom_complet: fullName.trim(),
        entreprise_nom: entLabel || user?.entreprise_nom || '',
        signature_data_url: sigState.dataUrl,
      });
      setRecord(saved);
      setEditing(false);
      setFeedback({
        type: synced ? 'success' : 'warning',
        message: synced
          ? 'Consentement signé et enregistré sur le serveur.'
          : `Consentement sauvegardé localement uniquement (synchro serveur en attente${syncError ? ` : ${syncError}` : ''}).`,
      });
      onSigned?.(saved);
    } catch (err) {
      setFeedback({ type: 'error', message: err.message || 'Impossible de sauvegarder le consentement.' });
    } finally {
      setSaving(false);
    }
  };

  const handleRetrySync = async () => {
    setSyncingPending(true);
    setFeedback(null);
    try {
      const res = await syncPendingComplianceRecords(user);
      const updated = await fetchEmployeeConsent(user);
      if (updated) setRecord(updated);
      if (res.failedCount > 0) {
        setFeedback({
          type: 'warning',
          message: `Synchronisation serveur impossible (${res.lastError || 'erreur réseau'}).`,
        });
      } else {
        setFeedback({
          type: 'success',
          message: 'Consentement synchronisé avec le serveur.',
        });
      }
    } finally {
      setSyncingPending(false);
    }
  };

  return (
    <div className="modal-backdrop">
      <div className="modal-sheet" style={{ maxWidth: 560, maxHeight: '90vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FileCheck2 size={20} color={colors.primary} />
            <h3 style={{ margin: 0, fontSize: 18, color: colors.text }}>
              Consentement & Signature Employé
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: colors.textMuted, padding: 4 }}
            title="Fermer"
          >
            <X size={20} />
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

        {loading ? (
          <div style={{ padding: '24px 0', textAlign: 'center', color: colors.textMuted }}>
            Chargement...
          </div>
        ) : record && !editing ? (
          <div>
            <div
              style={{
                backgroundColor: colors.successSoft,
                border: `1px solid ${colors.successBorder}`,
                borderRadius: 10,
                padding: 12,
                marginBottom: 14,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 700, fontSize: 14, color: colors.successText }}>
                  Consentement validé et signé
                </span>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <Badge
                    label={record.synced === false ? 'Synchro en attente' : 'Synchronisé serveur'}
                    tone={record.synced === false ? 'warning' : 'info'}
                  />
                  <Badge label="Signé" tone="success" />
                </div>
              </div>
              <div style={{ fontSize: 12.5, color: colors.successText, marginTop: 6 }}>
                Signataire : <strong>{record.nom_complet}</strong>
              </div>
              <div style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>
                Date : {record.signed_at ? new Date(record.signed_at).toLocaleString('fr-FR') : '—'} • Clauses v{record.clauses_version || CLAUSES_VERSION}
              </div>
              {record.integrity_hash && (
                <div style={{ fontSize: 11, color: colors.textMuted, marginTop: 4, fontFamily: 'monospace' }}>
                  Empreinte SHA-256 : {String(record.integrity_hash).slice(0, 18)}…
                </div>
              )}
            </div>

            <div style={{ fontSize: 12.5, fontWeight: 700, color: colors.textMuted, marginBottom: 6 }}>
              Signature enregistrée
            </div>
            <SignaturePreview dataUrl={record.signature_data_url} height={130} />

            <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => exportEmployeeConsentPDF(record)}
                  className="btn"
                  style={{ flex: 1, minWidth: 160, backgroundColor: colors.primary }}
                >
                  <Download size={16} />
                  <span>Télécharger PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => printEmployeeConsent(record)}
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

              {record.synced === false && (
                <button
                  type="button"
                  onClick={handleRetrySync}
                  disabled={syncingPending}
                  className="btn"
                  style={{
                    backgroundColor: colors.warningSoft,
                    color: colors.warningText,
                    border: `1px solid ${colors.warningBorder}`,
                  }}
                >
                  <RefreshCw size={15} />
                  <span>
                    {syncingPending ? 'Synchronisation...' : 'Synchroniser vers le serveur maintenant'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setEditing(true);
                  setAccepted(false);
                  setSigState({ hasSignature: false, dataUrl: '' });
                  setFeedback(null);
                }}
                className="btn"
                style={{ backgroundColor: colors.surfaceMuted, color: colors.text, border: `1px solid ${colors.border}` }}
              >
                <RefreshCw size={15} />
                <span>Mettre à jour / Re-signer</span>
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div style={{ fontSize: 13, color: colors.textMuted, marginBottom: 12, lineHeight: '19px' }}>
              Veuillez lire attentivement les engagements suivants relatifs à l&apos;utilisation de la pointeuse et du pointage mobile :
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
              {EMPLOYEE_CONSENT_CLAUSES.map((clause, idx) => (
                <div
                  key={clause.id}
                  style={{
                    backgroundColor: colors.surfaceMuted,
                    border: `1px solid ${colors.border}`,
                    borderRadius: 10,
                    padding: '10px 12px',
                  }}
                >
                  <div style={{ fontSize: 13, fontWeight: 700, color: colors.text }}>
                    {idx + 1}. {clause.title}
                  </div>
                  <div style={{ fontSize: 12, color: colors.textMuted, marginTop: 3, lineHeight: '17px' }}>
                    {clause.body}
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setAccepted((v) => !v)}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 10,
                padding: 12,
                borderRadius: 10,
                border: `1.5px solid ${accepted ? colors.primary : colors.border}`,
                backgroundColor: accepted ? colors.accentSurface : colors.card,
                cursor: 'pointer',
                textAlign: 'left',
                marginBottom: 12,
              }}
            >
              {accepted ? (
                <CheckSquare size={20} color={colors.primary} style={{ flexShrink: 0, marginTop: 1 }} />
              ) : (
                <Square size={20} color={colors.textMuted} style={{ flexShrink: 0, marginTop: 1 }} />
              )}
              <span style={{ fontSize: 12.5, fontWeight: 600, color: colors.text, lineHeight: '18px' }}>
                Je confirme avoir lu et j&apos;accepte librement les conditions ci-dessus pour mon suivi de présence et l&apos;authentification sur site.
              </span>
            </button>

            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
              Nom et prénom du signataire *
            </label>
            <input
              className="input"
              placeholder="Ex : Moussa Diallo"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              style={{ marginBottom: 12 }}
            />

            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, color: colors.textMuted, marginBottom: 6 }}>
              Signature électronique *
            </label>
            <SignaturePad
              onChange={setSigState}
              disabled={saving}
              height={160}
            />

            <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
              {record && (
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  style={{
                    flex: 1,
                    padding: 12,
                    borderRadius: 10,
                    border: `1px solid ${colors.border}`,
                    backgroundColor: colors.surfaceMuted,
                    color: colors.text,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Annuler
                </button>
              )}
              <button
                type="submit"
                disabled={!canSubmit}
                className="btn"
                style={{
                  flex: 2,
                  backgroundColor: canSubmit ? colors.success : colors.border,
                  color: canSubmit ? '#fff' : colors.textMuted,
                  cursor: canSubmit ? 'pointer' : 'not-allowed',
                }}
              >
                {saving ? <span className="spinner-sm" /> : 'Valider et signer électroniquement'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
