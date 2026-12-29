import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { RefreshCw, ShieldOff, Check, X } from 'lucide-react';
import client from '../../../services/http/client';
import Card from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import { Loading, EmptyState, ErrorState } from '../../../components/feedback/States';
import { colors } from '../../../theme/colors';

const FILTRES = [
  { key: 'en_attente', label: 'En attente' },
  { key: 'traitee', label: 'Traitées' },
  { key: 'rejetee', label: 'Rejetées' },
  { key: '', label: 'Toutes' },
];

const STATUT_LABELS = {
  en_attente: 'En attente',
  traitee: 'Traitées (compte anonymisé)',
  rejetee: 'Rejetées',
};

function statutTone(statut) {
  if (statut === 'traitee') return 'success';
  if (statut === 'rejetee') return 'danger';
  return 'warning';
}

function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString('fr-FR');
}

export default function DemandesSuppressionScreen() {
  const queryClient = useQueryClient();
  const [filtre, setFiltre] = useState('en_attente');
  const [notes, setNotes] = useState({});
  const [erreurAction, setErreurAction] = useState('');

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ['admin', 'demandes-suppression', filtre],
    queryFn: async () => {
      const { data: res } = await client.get('/api/admin/demandes-suppression', {
        params: filtre ? { statut: filtre } : {},
      });
      return Array.isArray(res) ? res : res?.items || [];
    },
  });

  const actionMutation = useMutation({
    mutationFn: async ({ id, action, note }) => {
      const { data: res } = await client.put(`/api/admin/demandes-suppression/${id}`, {
        action,
        note: note || '',
      });
      return res;
    },
    onSuccess: (_res, variables) => {
      setErreurAction('');
      setNotes((prev) => ({ ...prev, [variables.id]: '' }));
      queryClient.invalidateQueries({ queryKey: ['admin', 'demandes-suppression'] });
    },
    onError: (err) => {
      setErreurAction(
        err?.response?.data?.error || "Erreur lors du traitement de la demande.",
      );
    },
  });

  const demandes = data || [];
  const enCours = actionMutation.isPending;

  return (
    <div style={{ padding: 24, maxWidth: 1100, margin: '0 auto' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
        <ShieldOff size={22} color={colors.danger} />
        <h1 style={{ margin: 0, fontSize: 22 }}>Demandes de suppression (RGPD)</h1>
        <button
          type="button"
          onClick={() => refetch()}
          disabled={isFetching}
          style={{ marginLeft: 'auto', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}
          title="Rafraîchir"
        >
          <RefreshCw size={15} /> Actualiser
        </button>
      </div>
      <p style={{ color: '#64748b', marginTop: 4 }}>
        Les utilisateurs demandent la suppression de leur compte (conformité Google
        Play / RGPD). « Traiter » anonymise le compte : email et mot de passe sont
        détruits, les sessions et affectations supprimées. L&apos;historique des
        pointages et journaux d&apos;audit reste conservé, sans donnée personnelle
        lisible.
      </p>

      <div style={{ display: 'flex', gap: 8, margin: '16px 0' }}>
        {FILTRES.map((f) => (
          <button
            key={f.key || 'toutes'}
            type="button"
            onClick={() => setFiltre(f.key)}
            style={{
              padding: '6px 14px',
              borderRadius: 8,
              border: `1px solid ${filtre === f.key ? colors.danger : '#cbd5e1'}`,
              backgroundColor: filtre === f.key ? '#fee2e2' : 'transparent',
              cursor: 'pointer',
              fontWeight: filtre === f.key ? 700 : 400,
            }}
          >
            {f.label}
          </button>
        ))}
      </div>

      {erreurAction ? (
        <div style={{ color: colors.danger, marginBottom: 12 }}>{erreurAction}</div>
      ) : null}

      {isLoading ? (
        <Loading />
      ) : error ? (
        <ErrorState message="Impossible de charger les demandes." onRetry={() => refetch()} />
      ) : demandes.length === 0 ? (
        <EmptyState message="Aucune demande de suppression pour ce filtre." />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {demandes.map((d) => (
            <Card key={d.id} style={{ padding: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <strong style={{ fontSize: 15 }}>{d.email || d.user_id || 'Utilisateur inconnu'}</strong>
                <Badge label={STATUT_LABELS[d.statut] || d.statut} tone={statutTone(d.statut)} />
                {d.entreprise_nom ? <span style={{ color: '#64748b' }}>· {d.entreprise_nom}</span> : null}
                {d.role ? <span style={{ color: '#64748b' }}>· rôle : {d.role}</span> : null}
              </div>
              <div style={{ color: '#64748b', fontSize: 13, marginTop: 6 }}>
                Demande du {formatDate(d.created_at)}
                {d.traitee_le ? ` · traitée le ${formatDate(d.traitee_le)}` : ''}
              </div>
              {d.raison ? (
                <div style={{ marginTop: 8, fontStyle: 'italic' }}>Motif : « {d.raison} »</div>
              ) : null}
              {d.note ? (
                <div style={{ marginTop: 8, color: '#475569' }}>Note admin : {d.note}</div>
              ) : null}

              {d.statut === 'en_attente' ? (
                <div style={{ marginTop: 12, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <input
                    type="text"
                    value={notes[d.id] || ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [d.id]: e.target.value }))}
                    placeholder="Note optionnelle (motif du refus, contexte…)"
                    maxLength={500}
                    style={{ flex: '1 1 260px', padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1' }}
                  />
                  <button
                    type="button"
                    disabled={enCours}
                    onClick={() =>
                      actionMutation.mutate({ id: d.id, action: 'traiter', note: notes[d.id] })
                    }
                    style={{
                      display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer',
                      padding: '8px 14px', borderRadius: 8, border: 'none',
                      backgroundColor: colors.success, color: '#fff', fontWeight: 700,
                    }}
                  >
                    <Check size={15} /> Traiter (anonymiser)
                  </button>
                  <button
                    type="button"
                    disabled={enCours}
                    onClick={() =>
                      actionMutation.mutate({ id: d.id, action: 'rejeter', note: notes[d.id] })
                    }
                    style={{
                      display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer',
                      padding: '8px 14px', borderRadius: 8, border: '1px solid #cbd5e1',
                      backgroundColor: 'transparent', fontWeight: 700,
                    }}
                  >
                    <X size={15} /> Rejeter
                  </button>
                </div>
              ) : null}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}