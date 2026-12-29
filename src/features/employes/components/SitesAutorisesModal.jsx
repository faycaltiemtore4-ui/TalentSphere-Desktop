// Modal « Sites autorisés » — autorisations multi-sites d'un employé
// (table employe_sites côté backend, routes/employeSites.js).
// Ouvert depuis EmployesScreen (bouton « Sites » de chaque employé).
// Le site principal (employes.site_id) est toujours autorisé et non modifiable
// ici ; les sites secondaires sont accordés/révoqués avec validité + motif.
import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { MapPin, X, Plus, ShieldOff } from 'lucide-react';
import { employesApi } from '../api';
import { pointeusesApi } from '../../pointeuses/api';
import { colors } from '../../../theme/colors';

function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString('fr-FR');
}

export default function SitesAutorisesModal({ employe, onClose }) {
  const qc = useQueryClient();
  const [ajoutSiteId, setAjoutSiteId] = useState('');
  const [valideDepuis, setValideDepuis] = useState('');
  const [valideJusqu, setValideJusqu] = useState('');
  const [motif, setMotif] = useState('');
  const [erreur, setErreur] = useState('');

  const autorisationsQuery = useQuery({
    queryKey: ['employe-sites', employe?.id],
    queryFn: () => employesApi.getSitesAutorises(employe.id),
    enabled: Boolean(employe?.id),
  });

  const sitesQuery = useQuery({
    queryKey: ['employe-sites-sites', employe?.entreprise_id],
    queryFn: () => pointeusesApi.sitesForEntreprise(employe.entreprise_id),
    enabled: Boolean(employe?.entreprise_id),
  });

  const invalidate = () =>
    qc.invalidateQueries({ queryKey: ['employe-sites', employe?.id] });

  const accorderMutation = useMutation({
    mutationFn: (payload) => employesApi.acorderSite(employe.id, payload),
    onSuccess: () => {
      setErreur('');
      setAjoutSiteId('');
      setValideDepuis('');
      setValideJusqu('');
      setMotif('');
      invalidate();
    },
    onError: (err) =>
      setErreur(err?.response?.data?.error || "Erreur lors de l'accord d'autorisation."),
  });

  const revoquerMutation = useMutation({
    mutationFn: (siteId) => employesApi.revoquerSite(employe.id, siteId),
    onSuccess: () => {
      setErreur('');
      invalidate();
    },
    onError: (err) =>
      setErreur(err?.response?.data?.error || 'Erreur lors de la révocation.'),
  });

  if (!employe) return null;

  const data = autorisationsQuery.data;
  const autorisations = data?.autorisations || [];
  const sitePrincipal = data?.site_principal || null;
  const sites = Array.isArray(sitesQuery.data) ? sitesQuery.data : [];
  const nomSite = (id) =>
    sites.find((s) => String(s.id) === String(id))?.nom || 'Site inconnu';

  const actifs = autorisations.filter((a) => !a.revoque_le);
  const revoques = autorisations.filter((a) => a.revoque_le);
  const idsActifs = new Set(actifs.map((a) => String(a.site_id)));
  const disponibles = sites.filter(
    (s) => String(s.id) !== String(sitePrincipal) && !idsActifs.has(String(s.id)),
  );

  const busy = accorderMutation.isPending || revoquerMutation.isPending;

  const submitAccord = (e) => {
    e.preventDefault();
    if (!ajoutSiteId) {
      setErreur('Choisissez un site à autoriser.');
      return;
    }
    accorderMutation.mutate({
      site_id: ajoutSiteId,
      ...(valideDepuis ? { valide_depuis: valideDepuis } : {}),
      ...(valideJusqu ? { valide_jusqu: valideJusqu } : {}),
      ...(motif.trim() ? { motif: motif.trim() } : {}),
    });
  };

  const inputStyle = {
    padding: '8px 10px',
    borderRadius: 8,
    border: `1px solid ${colors.border}`,
    backgroundColor: colors.surfaceMuted,
    color: colors.text,
    fontSize: 13,
    width: '100%',
    boxSizing: 'border-box',
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0,0,0,0.45)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        style={{
          backgroundColor: colors.card,
          borderRadius: 12,
          padding: 20,
          width: '100%',
          maxWidth: 560,
          maxHeight: '85vh',
          overflowY: 'auto',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
          <MapPin size={18} color={colors.primary} />
          <strong style={{ fontSize: 16, color: colors.text }}>Sites autorisés</strong>
          <button
            type="button"
            onClick={onClose}
            style={{
              marginLeft: 'auto',
              cursor: 'pointer',
              border: 'none',
              background: 'none',
              color: colors.textMuted,
            }}
            title="Fermer"
          >
            <X size={18} />
          </button>
        </div>
        <div style={{ fontSize: 12.5, color: colors.textMuted, marginBottom: 12 }}>
          {employe.prenom ? `${employe.prenom} ${employe.nom}` : employe.nom} • Site
          principal :{' '}
          <strong style={{ color: colors.text }}>
            {sitePrincipal ? nomSite(sitePrincipal) : '—'}
          </strong>{' '}
          (toujours autorisé)
        </div>

        {erreur ? (
          <div style={{ color: colors.danger, fontSize: 13, marginBottom: 10 }}>{erreur}</div>
        ) : null}

        {autorisationsQuery.isLoading ? (
          <div style={{ color: colors.textMuted, fontSize: 13 }}>Chargement…</div>
        ) : (
          <>
            <div style={{ fontSize: 13, fontWeight: 700, color: colors.text, marginBottom: 6 }}>
              Autorisations actives ({actifs.length})
            </div>
            {actifs.length === 0 ? (
              <div style={{ fontSize: 12.5, color: colors.textMuted, marginBottom: 10 }}>
                Aucune autorisation secondaire — cet employé ne peut pointer que sur son
                site principal.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 12 }}>
                {actifs.map((a) => (
                  <div
                    key={a.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      flexWrap: 'wrap',
                      border: `1px solid ${colors.border}`,
                      borderRadius: 8,
                      padding: '8px 10px',
                    }}
                  >
                    <div style={{ flex: '1 1 200px' }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: colors.text }}>
                        {a.site_nom || nomSite(a.site_id)}
                      </div>
                      <div style={{ fontSize: 11.5, color: colors.textMuted }}>
                        {a.valide_depuis || a.valide_jusqu
                          ? `Valable du ${formatDate(a.valide_depuis)} au ${formatDate(a.valide_jusqu)}`
                          : 'Valable sans limite de date'}
                        {a.motif ? ` • ${a.motif}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => revoquerMutation.mutate(a.site_id)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        padding: '5px 10px',
                        borderRadius: 8,
                        border: `1px solid ${colors.danger}`,
                        backgroundColor: 'transparent',
                        color: colors.danger,
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: busy ? 'wait' : 'pointer',
                      }}
                    >
                      <ShieldOff size={13} /> Révoquer
                    </button>
                  </div>
                ))}
              </div>
            )}
            <form
              onSubmit={submitAccord}
              style={{ borderTop: `1px solid ${colors.border}`, paddingTop: 12 }}
            >
              <div style={{ fontSize: 13, fontWeight: 700, color: colors.text, marginBottom: 6 }}>
                Autoriser un site supplémentaire
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                <select
                  value={ajoutSiteId}
                  onChange={(e) => setAjoutSiteId(e.target.value)}
                  style={{ ...inputStyle, flex: '1 1 180px' }}
                >
                  <option value="">— Choisir un site —</option>
                  {disponibles.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nom}
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  value={valideDepuis}
                  onChange={(e) => setValideDepuis(e.target.value)}
                  style={{ ...inputStyle, flex: '1 1 140px' }}
                  title="Valide à partir du (optionnel)"
                />
                <input
                  type="date"
                  value={valideJusqu}
                  onChange={(e) => setValideJusqu(e.target.value)}
                  style={{ ...inputStyle, flex: '1 1 140px' }}
                  title="Valide jusqu'au (optionnel — sinon illimité)"
                />
              </div>
              <input
                type="text"
                value={motif}
                onChange={(e) => setMotif(e.target.value)}
                placeholder="Motif (optionnel) — ex. remplace l'intérimaire sur le site B"
                maxLength={200}
                style={{ ...inputStyle, marginBottom: 8 }}
              />
              <button
                type="submit"
                disabled={busy || disponibles.length === 0}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '8px 14px',
                  borderRadius: 8,
                  border: 'none',
                  backgroundColor: colors.primary,
                  color: '#fff',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: busy || disponibles.length === 0 ? 'not-allowed' : 'pointer',
                }}
              >
                <Plus size={14} /> Accorder l'autorisation
              </button>
              {disponibles.length === 0 ? (
                <span style={{ fontSize: 12, color: colors.textMuted, marginLeft: 8 }}>
                  Tous les sites (hors principal) sont déjà autorisés.
                </span>
              ) : null}
            </form>

            {revoques.length > 0 ? (
              <div
                style={{
                  marginTop: 14,
                  borderTop: `1px solid ${colors.border}`,
                  paddingTop: 10,
                }}
              >
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color: colors.textMuted,
                    marginBottom: 4,
                  }}
                >
                  Historique (révocations)
                </div>
                {revoques.map((a) => (
                  <div
                    key={a.id}
                    style={{ fontSize: 11.5, color: colors.textMuted, marginBottom: 2 }}
                  >
                    {a.site_nom || nomSite(a.site_id)} — révoqué le {formatDate(a.revoque_le)}
                    {a.motif ? ` (${a.motif})` : ''}
                  </div>
                ))}
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}