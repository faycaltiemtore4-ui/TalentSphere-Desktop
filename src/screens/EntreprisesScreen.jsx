import React, { useState, useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Building2, MapPin, Users, Cpu, Search, CheckSquare, Square } from 'lucide-react';
import { createEntreprise, activerModule } from '../services/entreprises';
import { useEntreprisesWithModules } from '../features/entreprises/hooks';
import { useAuth } from '../hooks/useAuth';
import { ACCESS, isAllowed } from '../config/access';
import { MODULE_REGISTRY } from '../modules/registry';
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
  const [selectedModules, setSelectedModules] = useState([]);
  const [feedback, setFeedback] = useState(null);

  const toggleSelectedModule = (code) => {
    setSelectedModules((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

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
      const created = await createEntreprise(
        {
          nom: nom.trim(),
          adresse: adresse.trim(),
          telephone: telephone.trim(),
          contact: contact.trim(),
        },
        token
      );
      let activatedCodes = [];
      let failedCodes = [];
      if (created?.id && selectedModules.length > 0) {
        const results = await Promise.allSettled(
          selectedModules.map((code) => activerModule(created.id, code, token))
        );
        results.forEach((res, idx) => {
          const code = selectedModules[idx];
          if (res.status === 'fulfilled') activatedCodes.push(code);
          else failedCodes.push(code);
        });
      }
      if (created?.id) {
        const keyId = String(created.id);
        selectEntreprise(keyId);
        const activeSet = new Set(activatedCodes);
        qc.setQueryData(
          ['entreprise-modules', keyId],
          MODULE_REGISTRY.map((m) => ({
            code: m.code,
            nom: m.label,
            description: m.description,
            active: activeSet.has(m.code),
          }))
        );
        qc.setQueryData(['entreprises'], (old) => {
          const entry = { ...created, modules_actifs: activatedCodes };
          if (!Array.isArray(old)) return [entry];
          const exists = old.some((item) => String(item.id) === keyId);
          return exists
            ? old.map((item) => (String(item.id) === keyId ? { ...item, ...entry } : item))
            : [entry, ...old];
        });
      }
      markLocalEntityMutation('entreprise', created?.id);
      if (failedCodes.length > 0) {
        const failedLabels = failedCodes.map((c) => MODULE_LABELS[c] || c).join(', ');
        setFeedback({
          type: 'error',
          message: `Entreprise créée, mais échec d'activation pour : ${failedLabels}`,
        });
        notify({
          nature: 'entreprise',
          tone: 'warning',
          title: 'Entreprise créée (activation partielle)',
          message: `Modules non activés : ${failedLabels}`,
        });
      } else {
        setFeedback({
          type: 'success',
          message:
            activatedCodes.length > 0
              ? `Entreprise créée avec ${activatedCodes.length} module(s) activé(s) !`
              : 'Entreprise créée et sélectionnée par défaut !',
        });
        notify({
          nature: 'entreprise',
          tone: 'success',
          title: 'Entreprise créée',
          message: nom.trim(),
        });
      }
      setModalVisible(false);
      setNom('');
      setAdresse('');
      setTelephone('');
      setContact('');
      setSelectedModules([]);
      qc.invalidateQueries({ queryKey: ['entreprises'] });
      qc.invalidateQueries({ queryKey: ['entreprise-modules'] });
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
              <label style={{ display: 'block', fontSize: 14, fontWeight: 700, color: colors.textMuted, marginBottom: 6, marginTop: 4 }}>
                Modules à activer
              </label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 12 }}>
                {MODULE_REGISTRY.map((mod) => {
                  const checked = selectedModules.includes(mod.code);
                  return (
                    <button
                      key={mod.code}
                      type="button"
                      onClick={() => toggleSelectedModule(mod.code)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        padding: '10px 12px',
                        borderRadius: 8,
                        border: `1px solid ${checked ? mod.color : colors.border}`,
                        backgroundColor: checked ? `${mod.color}14` : colors.surfaceMuted,
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      {checked ? (
                        <CheckSquare size={18} color={mod.color} style={{ flexShrink: 0 }} />
                      ) : (
                        <Square size={18} color={colors.textMuted} style={{ flexShrink: 0 }} />
                      )}
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 700, color: colors.text }}>
                          {mod.label}
                        </div>
                        <div style={{ fontSize: 11.5, color: colors.textMuted, marginTop: 1 }}>
                          {mod.description}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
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
                onClick={() => {
                  setModalVisible(false);
                  setSelectedModules([]);
                }}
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
