import React, { useState, useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Building2, MapPin, Users, Cpu, Search } from 'lucide-react';
import { createEntreprise } from '../services/entreprises';
import { useEntreprisesWithModules } from '../features/entreprises/hooks';
import { useAuth } from '../hooks/useAuth';
import { ACCESS, isAllowed } from '../config/access';
import { useScope } from '../context/ScopeContext';
import { Loading } from '../components/feedback/States';
import Badge from '../components/ui/Badge';
import { notify, markLocalEntityMutation } from '../utils/notifyBus';
import { getEnterpriseRhSettings } from '../utils/payrollStore';
import { colors } from '../theme/colors';

const MODULE_LABELS = {
  biometrie: 'Biométrie',
  qrcode: 'QR Code',
  rfid: 'RFID',
};

export default function EntreprisesScreen({ navigation }) {
  const qc = useQueryClient();
  const authCtx = useAuth();
  const { token } = authCtx;
  const canCreateEntreprise = isAllowed(ACCESS.creerEntreprise, authCtx);
  const { selectEntreprise } = useScope();
  const entQuery = useEntreprisesWithModules();
  const entreprises = useMemo(() => entQuery.data || [], [entQuery.data]);
  const loading = entQuery.isLoading;

  const [search, setSearch] = useState('');
  const [modalVisible, setModalVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [nom, setNom] = useState('');
  const [adresse, setAdresse] = useState('');
  const [telephone, setTelephone] = useState('');
  const [contact, setContact] = useState('');
  const [feedback, setFeedback] = useState(null);

  const filteredEntreprises = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return entreprises;
    return entreprises.filter((ent) =>
      `${ent.nom || ''} ${ent.adresse || ''} ${ent.telephone || ''} ${ent.contact || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [entreprises, search]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!nom.trim()) {
      setFeedback({ type: 'error', message: 'Le nom est obligatoire' });
      return;
    }
    setSaving(true);
    try {
      const created = await createEntreprise({ nom, adresse, telephone, contact }, token);
      if (created?.id) selectEntreprise(String(created.id));
      markLocalEntityMutation('entreprise', created?.id);
      setFeedback({ type: 'success', message: 'Entreprise créée et sélectionnée par défaut !' });
      notify({
        nature: 'entreprise',
        tone: 'success',
        title: 'Entreprise créée',
        message: nom,
      });
      setModalVisible(false);
      setNom('');
      setAdresse('');
      setTelephone('');
      setContact('');
      qc.invalidateQueries({ queryKey: ['entreprises'] });
      entQuery.refetch();
    } catch (error) {
      const msg = error.response?.data?.error || 'Erreur de création';
      setFeedback({ type: 'error', message: msg });
      notify({
        nature: 'entreprise',
        tone: 'error',
        title: 'Échec création entreprise',
        message: msg,
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading />;

  return (
    <div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 14,
        }}
      >
        <div>
          <h2 style={{ fontSize: 24, fontWeight: 700, color: colors.text, margin: 0 }}>
            Entreprises
          </h2>
          <div style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>
            {filteredEntreprises.length} / {entreprises.length} entreprise(s)
          </div>
        </div>
        {canCreateEntreprise && (
          <button
            type="button"
            onClick={() => setModalVisible(true)}
            style={{
              backgroundColor: colors.primary,
              width: 40,
              height: 40,
              borderRadius: 20,
              border: 'none',
              color: '#fff',
              fontSize: 24,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              lineHeight: 1,
            }}
          >
            +
          </button>
        )}
      </div>

      <div style={{ position: 'relative', marginBottom: 14 }}>
        <Search
          size={15}
          color={colors.textMuted}
          style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }}
        />
        <input
          className="input"
          placeholder="Rechercher une entreprise (nom, adresse, contact)..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ paddingLeft: 34, marginBottom: 0 }}
        />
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

      {filteredEntreprises.length === 0 ? (
        <p style={{ textAlign: 'center', color: colors.textMuted, marginTop: 30 }}>
          {entreprises.length === 0
            ? 'Aucune entreprise. Cliquez sur + pour en créer une.'
            : 'Aucune entreprise ne correspond à votre recherche.'}
        </p>
      ) : (
        filteredEntreprises.map((item) => {
          const nbSites = item.compteurs?.sites ?? item.nb_sites;
          const nbEmps = item.compteurs?.employes ?? item.nb_employes;
          const nbTerminals = item.compteurs?.pointeuses ?? item.nb_pointeuses;
          const activeMods = Array.isArray(item.modules_actifs) ? item.modules_actifs : [];
          const rhCfg = getEnterpriseRhSettings(item.id, item);

          return (
            <div
              key={item.id}
              onClick={() => navigation.navigate('EntrepriseDetail', { entrepriseId: item.id })}
              style={{
                backgroundColor: colors.card,
                border: `1px solid ${colors.border}`,
                padding: 18,
                borderRadius: 12,
                marginBottom: 10,
                boxShadow: '0 2px 6px rgba(0,0,0,0.06)',
                cursor: 'pointer',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Building2 size={18} color={colors.primary} />
                  <div style={{ fontSize: 17, fontWeight: 700, color: colors.text }}>{item.nom}</div>
                </div>
                <Badge label={rhCfg.devise || 'FCFA'} tone="neutral" />
              </div>

              <div style={{ fontSize: 13, color: colors.textMuted, marginTop: 4 }}>
                {item.adresse || 'Adresse non renseignée'}
                {item.telephone ? ` • 📞 ${item.telephone}` : ''}
              </div>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
                {nbSites != null && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, color: colors.text, backgroundColor: colors.surfaceMuted, padding: '3px 8px', borderRadius: 6, fontWeight: 600 }}>
                    <MapPin size={12} color={colors.primary} />
                    {nbSites} site(s)
                  </span>
                )}
                {nbEmps != null && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, color: colors.text, backgroundColor: colors.surfaceMuted, padding: '3px 8px', borderRadius: 6, fontWeight: 600 }}>
                    <Users size={12} color={colors.primary} />
                    {nbEmps} employé(s)
                  </span>
                )}
                {nbTerminals != null && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, color: colors.text, backgroundColor: colors.surfaceMuted, padding: '3px 8px', borderRadius: 6, fontWeight: 600 }}>
                    <Cpu size={12} color={colors.primary} />
                    {nbTerminals} borne(s)
                  </span>
                )}
                {activeMods.map((code) => (
                  <Badge
                    key={code}
                    label={MODULE_LABELS[code] || code}
                    tone="success"
                  />
                ))}
              </div>
            </div>
          );
        })
      )}

      {modalVisible && (
        <div className="modal-backdrop">
          <div className="modal-sheet">
            <h3
              style={{
                fontSize: 22,
                fontWeight: 700,
                color: colors.primary,
                marginBottom: 20,
                marginTop: 0,
                textAlign: 'center',
              }}
            >
              Nouvelle Entreprise
            </h3>
            <form onSubmit={handleCreate}>
              <label style={{ display: 'block', fontSize: 14, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                Nom *
              </label>
              <input
                className="input"
                value={nom}
                onChange={(e) => setNom(e.target.value)}
                placeholder="Ex: TalentSphere SARL"
              />
              <label style={{ display: 'block', fontSize: 14, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                Adresse
              </label>
              <input
                className="input"
                value={adresse}
                onChange={(e) => setAdresse(e.target.value)}
                placeholder="Ex: Ouagadougou"
              />
              <label style={{ display: 'block', fontSize: 14, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                Téléphone
              </label>
              <input
                className="input"
                type="tel"
                value={telephone}
                onChange={(e) => setTelephone(e.target.value)}
                placeholder="Ex: +226 70 00 00 00"
              />
              <label style={{ display: 'block', fontSize: 14, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                Contact (email)
              </label>
              <input
                className="input"
                type="email"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="Ex: contact@entreprise.com"
              />
              <button
                type="submit"
                className="btn"
                style={{ backgroundColor: colors.primary, marginTop: 8 }}
                disabled={saving}
              >
                {saving ? <span className="spinner-sm" /> : "Créer l'entreprise"}
              </button>
              <button
                type="button"
                onClick={() => setModalVisible(false)}
                style={{
                  width: '100%',
                  padding: 14,
                  background: 'transparent',
                  border: 'none',
                  color: colors.danger,
                  fontSize: 16,
                  fontWeight: 700,
                  cursor: 'pointer',
                  marginTop: 4,
                }}
              >
                Annuler
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
