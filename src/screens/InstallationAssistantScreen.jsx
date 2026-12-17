import { useState, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ClipboardCheck } from 'lucide-react';
import { entreprisesApi } from '../features/entreprises/api';
import { pointeusesApi } from '../features/pointeuses/api';
import { useAuth } from '../hooks/useAuth';
import { ROLES } from '../config/roles';
import { useScope } from '../context/ScopeContext';
import SearchableEnterpriseSelect from '../components/ui/SearchableEnterpriseSelect';
import InstallationPvModal from '../components/InstallationPvModal';
import { Loading } from '../components/feedback/States';
import { notify, markLocalEntityMutation } from '../utils/notifyBus';
import { colors } from '../theme/colors';

export default function InstallationAssistantScreen({ route, navigation }) {
  const qc = useQueryClient();
  const { entrepriseId: initialEntrepriseId } = route.params || {};
  const { user, permissions } = useAuth();
  const canSignPv = user?.role === ROLES.SUPERADMIN || user?.role === ROLES.TECHNICIEN;
  // Le code BIOS relève du superadmin : le technicien installe (sites,
  // départements, appairage, enrôlements) mais ne génère pas les codes.
  const canGenerateBios =
    user?.role === ROLES.SUPERADMIN || Number(permissions?.generer_bios ?? 0) >= 2;
  const { selectedEntId, selectEntreprise } = useScope();

  const [step, setStep] = useState(1);
  const [entreprises, setEntreprises] = useState([]);
  const [selectedEntreprise, setSelectedEntreprise] = useState(initialEntrepriseId || null);
  const [sites, setSites] = useState([]);
  const [selectedSite, setSelectedSite] = useState(null);
  const [departements, setDepartements] = useState([]);
  const [selectedDepartement, setSelectedDepartement] = useState(null);
  const [generatedCode, setGeneratedCode] = useState(null);

  const [modalSiteVisible, setModalSiteVisible] = useState(false);
  const [modalDeptVisible, setModalDeptVisible] = useState(false);
  const [nomSite, setNomSite] = useState('');
  const [adresseSite, setAdresseSite] = useState('');
  const [nomDept, setNomDept] = useState('');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [pvOpen, setPvOpen] = useState(false);

  useEffect(() => {
    const init = async () => {
      try {
        const data = await entreprisesApi.list();
        setEntreprises(Array.isArray(data) ? data : []);
        if (initialEntrepriseId) {
          const sitesData = await pointeusesApi.sitesForEntreprise(initialEntrepriseId);
          setSites(Array.isArray(sitesData) ? sitesData : []);
          setStep(2);
        }
      } catch {
        setFeedback({ type: 'error', message: 'Impossible de charger les données' });
      } finally {
        setLoading(false);
      }
    };
    init();
  }, [initialEntrepriseId]);

  const handleSelectEntreprise = async (id) => {
    if (!id) return;
    selectEntreprise(String(id));
    setSelectedEntreprise(id);
    setSelectedSite(null);
    setSelectedDepartement(null);
    setLoading(true);
    try {
      const sitesData = await pointeusesApi.sitesForEntreprise(id);
      setSites(Array.isArray(sitesData) ? sitesData : []);
      setStep(2);
    } catch {
      setFeedback({ type: 'error', message: 'Impossible de charger les sites' });
    } finally {
      setLoading(false);
    }
  };

  const handleCreateSite = async (e) => {
    e.preventDefault();
    if (!nomSite.trim()) {
      setFeedback({ type: 'error', message: 'Le nom du site est requis' });
      notify({
        nature: 'site',
        tone: 'error',
        title: 'Nom de site manquant',
        message: 'Le nom du site est requis',
      });
      return;
    }
    setSaving(true);
    try {
      const created = await pointeusesApi.createSite({
        entreprise_id: selectedEntreprise,
        nom: nomSite,
        adresse: adresseSite,
      });
      const createdName = nomSite.trim();
      markLocalEntityMutation('site', created?.id);
      notify({
        nature: 'site',
        tone: 'success',
        title: 'Site créé avec succès',
        message: createdName,
      });
      const sitesData = await pointeusesApi.sitesForEntreprise(selectedEntreprise);
      setSites(Array.isArray(sitesData) ? sitesData : []);
      qc.invalidateQueries({ queryKey: ['sites-org'] });
      qc.invalidateQueries({ queryKey: ['scope-sites'] });
      qc.invalidateQueries({ queryKey: ['eq-sites'] });
      qc.invalidateQueries({ queryKey: ['emp-form-sites'] });
      qc.invalidateQueries({ queryKey: ['entreprises'] });
      setModalSiteVisible(false);
      setNomSite('');
      setAdresseSite('');
    } catch {
      setFeedback({ type: 'error', message: 'Impossible de créer le site' });
      notify({
        nature: 'site',
        tone: 'error',
        title: 'Échec création site',
        message: 'Impossible de créer le site',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSelectSite = async (siteId) => {
    setSelectedSite(siteId);
    setSelectedDepartement(null);
    setLoading(true);
    try {
      const deptsData = await pointeusesApi.departementsForSite(siteId);
      setDepartements(Array.isArray(deptsData) ? deptsData : []);
      setStep(3);
    } catch {
      setFeedback({ type: 'error', message: 'Impossible de charger les départements' });
    } finally {
      setLoading(false);
    }
  };

  const handleCreateDept = async (e) => {
    e.preventDefault();
    if (!nomDept.trim()) {
      setFeedback({ type: 'error', message: 'Le nom du département est requis' });
      notify({
        nature: 'departement',
        tone: 'error',
        title: 'Nom de département manquant',
        message: 'Le nom du département est requis',
      });
      return;
    }
    setSaving(true);
    try {
      const createdDept = await pointeusesApi.createDepartement({
        site_id: selectedSite,
        nom: nomDept,
      });
      const createdName = nomDept.trim();
      markLocalEntityMutation('departement', createdDept?.id);
      notify({
        nature: 'departement',
        tone: 'success',
        title: 'Département créé avec succès',
        message: createdName,
      });
      const deptsData = await pointeusesApi.departementsForSite(selectedSite);
      setDepartements(Array.isArray(deptsData) ? deptsData : []);
      qc.invalidateQueries({ queryKey: ['depts-org'] });
      qc.invalidateQueries({ queryKey: ['scope-depts'] });
      qc.invalidateQueries({ queryKey: ['eq-depts'] });
      qc.invalidateQueries({ queryKey: ['emp-form-depts'] });
      setModalDeptVisible(false);
      setNomDept('');
    } catch {
      setFeedback({ type: 'error', message: 'Impossible de créer le département' });
      notify({
        nature: 'departement',
        tone: 'error',
        title: 'Échec création département',
        message: 'Impossible de créer le département',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateCode = async (deptId = null) => {
    setSelectedDepartement(deptId);
    setLoading(true);
    try {
      const payload = {
        site_id: selectedSite,
        ...(deptId ? { departement_id: deptId } : {}),
        nom: 'Pointeuse',
      };
      const createdPointeuse = await pointeusesApi.create(payload);
      setGeneratedCode(createdPointeuse);
      qc.invalidateQueries({ queryKey: ['pointeuses'] });
      qc.invalidateQueries({ queryKey: ['org-pointeuses'] });
      qc.invalidateQueries({ queryKey: ['pointeuses-for-enrol'] });
      qc.invalidateQueries({ queryKey: ['modules-all-pointeuses'] });
      qc.invalidateQueries({ queryKey: ['entreprises'] });
      markLocalEntityMutation('equipement', createdPointeuse?.id);
      notify({
        nature: 'equipement',
        tone: 'success',
        title: 'Pointeuse générée',
        message: createdPointeuse?.serial ? `BIOS ${createdPointeuse.serial}` : 'Code généré',
      });
      setStep(4);
    } catch (error) {
      const msg = error.response?.data?.error || 'Impossible de générer le code';
      setFeedback({
        type: 'error',
        message: msg,
      });
      notify({
        nature: 'equipement',
        tone: 'error',
        title: 'Échec génération pointeuse',
        message: msg,
      });
    } finally {
      setLoading(false);
    }
  };

  const copySerial = async () => {
    if (!generatedCode?.serial) return;
    try {
      await navigator.clipboard.writeText(generatedCode.serial);
      setFeedback({
        type: 'success',
        message: 'Le code BIOS a été copié dans le presse-papiers.',
      });
      notify({
        nature: 'equipement',
        tone: 'info',
        title: 'Code BIOS copié',
        message: generatedCode.serial,
      });
    } catch {
      setFeedback({ type: 'error', message: 'Copie impossible' });
    }
  };

  if (loading) return <Loading />;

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

      {canSignPv && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
          <button
            type="button"
            onClick={() => setPvOpen(true)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 12px',
              borderRadius: 8,
              border: `1px solid ${colors.primary}`,
              backgroundColor: colors.accentSurface,
              color: colors.primary,
              fontSize: 13,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <ClipboardCheck size={16} />
            <span>PV & Recette client (Gérant)</span>
          </button>
        </div>
      )}

      {/* Fil d'Ariane */}
      <div style={{ display: 'flex', justifyContent: 'space-around', marginBottom: 20 }}>
        {[1, 2, 3, 4].map((s) => (
          <div
            key={s}
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              backgroundColor: step >= s ? colors.primary : colors.surfaceMuted,
              border: `1px solid ${step >= s ? colors.primary : colors.border}`,
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              color: step >= s ? '#fff' : colors.textMuted,
              fontWeight: 700,
            }}
          >
            {s}
          </div>
        ))}
      </div>

      {/* Étape 1 : Entreprise */}
      {step === 1 && (
        <div>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: colors.text, marginBottom: 12, marginTop: 0 }}>
            1. Choisir l&apos;entreprise
          </h2>
          {entreprises.length > 0 && (
            <SearchableEnterpriseSelect
              entreprises={entreprises}
              value={selectedEntreprise || selectedEntId}
              allowAll={false}
              placeholder="Rechercher une entreprise par nom..."
              onChange={(val) => {
                if (val) handleSelectEntreprise(val);
              }}
              style={{ marginBottom: 12 }}
            />
          )}
          {entreprises.map((ent) => (
            <div
              key={ent.id}
              onClick={() => handleSelectEntreprise(ent.id)}
              style={{
                backgroundColor: colors.card,
                padding: 15,
                borderRadius: 8,
                marginBottom: 8,
                border: `2px solid ${String(selectedEntreprise || selectedEntId) === String(ent.id) ? colors.primary : colors.border}`,
                cursor: 'pointer',
              }}
            >
              <div style={{ fontSize: 16, fontWeight: 600, color: colors.text }}>{ent.nom}</div>
              <div style={{ fontSize: 13, color: colors.textMuted, marginTop: 4 }}>
                {ent.adresse || 'Adresse non renseignée'}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Étape 2 : Site */}
      {step === 2 && (
        <div>
          <button
            type="button"
            onClick={() => setStep(1)}
            style={{
              background: 'none',
              border: 'none',
              fontSize: 16,
              color: colors.primary,
              fontWeight: 700,
              cursor: 'pointer',
              marginBottom: 10,
              padding: 0,
            }}
          >
            ← Retour
          </button>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: colors.text, marginBottom: 15, marginTop: 0 }}>
            2. Choisir le site
          </h2>
          {sites.map((site) => (
            <div
              key={site.id}
              onClick={() => handleSelectSite(site.id)}
              style={{
                backgroundColor: colors.card,
                padding: 15,
                borderRadius: 8,
                marginBottom: 8,
                border: `2px solid ${selectedSite === site.id ? colors.primary : colors.border}`,
                cursor: 'pointer',
              }}
            >
              <div style={{ fontSize: 16, fontWeight: 600, color: colors.text }}>{site.nom}</div>
              <div style={{ fontSize: 13, color: colors.textMuted, marginTop: 4 }}>
                {site.adresse || 'Adresse non renseignée'}
              </div>
            </div>
          ))}
          <button
            type="button"
            onClick={() => setModalSiteVisible(true)}
            style={{
              width: '100%',
              backgroundColor: colors.success,
              color: '#fff',
              padding: 15,
              borderRadius: 8,
              border: 'none',
              fontSize: 16,
              fontWeight: 700,
              cursor: 'pointer',
              marginTop: 10,
            }}
          >
            + Créer un site
          </button>
        </div>
      )}

      {/* Étape 3 : Département (facultatif) */}
      {step === 3 && (
        <div>
          <button
            type="button"
            onClick={() => setStep(2)}
            style={{
              background: 'none',
              border: 'none',
              fontSize: 16,
              color: colors.primary,
              fontWeight: 700,
              cursor: 'pointer',
              marginBottom: 10,
              padding: 0,
            }}
          >
            ← Retour
          </button>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: colors.text, marginBottom: 8, marginTop: 0 }}>
            3. Département (facultatif)
          </h2>
          {canGenerateBios ? (
            <>
              <p style={{ fontSize: 13, color: colors.textMuted, marginTop: 0, marginBottom: 14 }}>
                Une pointeuse est prioritairement rattachée au site. Vous pouvez générer son code BIOS directement pour le site entier ou choisir un département précis.
              </p>
              <button
                type="button"
                onClick={() => handleGenerateCode(null)}
                style={{
                  width: '100%',
                  backgroundColor: colors.primary,
                  color: '#fff',
                  padding: 14,
                  borderRadius: 8,
                  border: 'none',
                  fontSize: 15,
                  fontWeight: 700,
                  cursor: 'pointer',
                  marginBottom: 14,
                }}
              >
                ⚡ Générer pour le site entier (sans département)
              </button>
              {departements.map((dept) => (
                <div
                  key={dept.id}
                  onClick={() => handleGenerateCode(dept.id)}
                  style={{
                    backgroundColor: colors.card,
                    padding: 15,
                    borderRadius: 8,
                    marginBottom: 8,
                    border: `2px solid ${selectedDepartement === dept.id ? colors.primary : colors.border}`,
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ fontSize: 16, fontWeight: 600, color: colors.text }}>{dept.nom}</div>
                </div>
              ))}
            </>
          ) : (
            <>
              <p style={{ fontSize: 13, color: colors.textMuted, marginTop: 0, marginBottom: 14 }}>
                Le code BIOS est généré par le superadmin : il a été informé de la création du site et génère le code de la pointeuse. Une fois le code reçu, saisissez-le dans la pointeuse pour poursuivre l&apos;installation (Wi-Fi, MQTT, appairage).
              </p>
              {departements.length > 0 && (
                <div style={{ marginBottom: 8 }}>
                  <div style={{ fontSize: 13, color: colors.textMuted, marginBottom: 6 }}>Départements du site :</div>
                  {departements.map((dept) => (
                    <div
                      key={dept.id}
                      style={{
                        backgroundColor: colors.card,
                        padding: 15,
                        borderRadius: 8,
                        marginBottom: 8,
                        border: `2px solid ${colors.border}`,
                      }}
                    >
                      <div style={{ fontSize: 16, fontWeight: 600, color: colors.text }}>{dept.nom}</div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
          <button
            type="button"
            onClick={() => setModalDeptVisible(true)}
            style={{
              width: '100%',
              backgroundColor: colors.success,
              color: '#fff',
              padding: 15,
              borderRadius: 8,
              border: 'none',
              fontSize: 16,
              fontWeight: 700,
              cursor: 'pointer',
              marginTop: 10,
            }}
          >
            + Créer un département
          </button>
        </div>
      )}

      {/* Étape 4 : Code BIOS */}
      {step === 4 && generatedCode && (
        <div style={{ backgroundColor: colors.card, border: `1px solid ${colors.border}`, padding: 20, borderRadius: 12 }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: colors.text, marginBottom: 15, marginTop: 0 }}>
            4. Code BIOS généré
          </h2>
          <div style={{ fontSize: 14, color: colors.textMuted, marginBottom: 10 }}>
            Code de la pointeuse :
          </div>
          <div
            style={{
              fontSize: 32,
              fontWeight: 700,
              color: colors.primary,
              textAlign: 'center',
              margin: '15px 0',
              letterSpacing: 2,
              wordBreak: 'break-all',
            }}
          >
            {generatedCode.serial}
          </div>
          <button
            type="button"
            onClick={copySerial}
            style={{
              width: '100%',
              backgroundColor: colors.primary,
              color: '#fff',
              padding: 15,
              borderRadius: 8,
              border: 'none',
              fontSize: 16,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            📋 Copier le code
          </button>

          <div
            style={{
              marginTop: 20,
              backgroundColor: colors.surfaceMuted,
              border: `1px solid ${colors.border}`,
              padding: 15,
              borderRadius: 8,
            }}
          >
            <div style={{ fontSize: 16, fontWeight: 700, color: colors.text, marginBottom: 10 }}>
              Instructions :
            </div>
            <div style={{ fontSize: 14, color: colors.textMuted, lineHeight: '22px' }}>
              1. Allumez la pointeuse.<br />
              2. Connectez-vous au Wi-Fi &quot;presense-fp&quot;.<br />
              3. Ouvrez le portail sur 192.168.4.1.<br />
              4. Saisissez le code BIOS : {generatedCode.serial}.<br />
              5. Remplissez le Wi-Fi et l&apos;accès MQTT.<br />
              6. La pointeuse se connectera automatiquement.
            </div>
          </div>

          {canSignPv && (
            <button
              type="button"
              onClick={() => setPvOpen(true)}
              style={{
                width: '100%',
                backgroundColor: colors.primary,
                color: '#fff',
                padding: 15,
                borderRadius: 8,
                border: 'none',
                fontSize: 16,
                fontWeight: 700,
                cursor: 'pointer',
                marginTop: 18,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
              }}
            >
              <ClipboardCheck size={18} />
              <span>Faire signer le PV client (Gérant)</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => navigation.goBack()}
            style={{
              width: '100%',
              backgroundColor: colors.success,
              color: '#fff',
              padding: 15,
              borderRadius: 8,
              border: 'none',
              fontSize: 16,
              fontWeight: 700,
              cursor: 'pointer',
              marginTop: 12,
            }}
          >
            ✅ Terminer
          </button>
        </div>
      )}

      {/* Modale création site */}
      {modalSiteVisible && (
        <div className="modal-backdrop">
          <div className="modal-sheet">
            <h3 style={{ fontSize: 22, fontWeight: 700, color: colors.text, marginBottom: 20, textAlign: 'center', marginTop: 0 }}>
              Nouveau Site
            </h3>
            <form onSubmit={handleCreateSite}>
              <input
                className="input"
                placeholder="Nom du site *"
                value={nomSite}
                onChange={(e) => setNomSite(e.target.value)}
              />
              <input
                className="input"
                placeholder="Adresse"
                value={adresseSite}
                onChange={(e) => setAdresseSite(e.target.value)}
              />
              <button
                type="submit"
                className="btn"
                style={{ backgroundColor: colors.primary, marginTop: 10 }}
                disabled={saving}
              >
                {saving ? <span className="spinner-sm" /> : 'Créer'}
              </button>
              <button
                type="button"
                onClick={() => setModalSiteVisible(false)}
                style={{
                  width: '100%',
                  padding: 14,
                  background: 'none',
                  border: 'none',
                  color: colors.danger,
                  fontSize: 16,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Annuler
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modale création département */}
      {modalDeptVisible && (
        <div className="modal-backdrop">
          <div className="modal-sheet">
            <h3 style={{ fontSize: 22, fontWeight: 700, color: colors.text, marginBottom: 20, textAlign: 'center', marginTop: 0 }}>
              Nouveau Département
            </h3>
            <form onSubmit={handleCreateDept}>
              <input
                className="input"
                placeholder="Nom du département *"
                value={nomDept}
                onChange={(e) => setNomDept(e.target.value)}
              />
              <button
                type="submit"
                className="btn"
                style={{ backgroundColor: colors.primary, marginTop: 10 }}
                disabled={saving}
              >
                {saving ? <span className="spinner-sm" /> : 'Créer'}
              </button>
              <button
                type="button"
                onClick={() => setModalDeptVisible(false)}
                style={{
                  width: '100%',
                  padding: 14,
                  background: 'none',
                  border: 'none',
                  color: colors.danger,
                  fontSize: 16,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Annuler
              </button>
            </form>
          </div>
        </div>
      )}

      {canSignPv && (
        <InstallationPvModal
          visible={pvOpen}
          onClose={() => setPvOpen(false)}
          initialEntrepriseId={selectedEntreprise || selectedEntId || ''}
          initialSiteId={selectedSite || ''}
          initialSiteNom={sites.find((s) => String(s.id) === String(selectedSite))?.nom || ''}
          initialSerial={generatedCode?.serial || ''}
          onSaved={() =>
            setFeedback({
              type: 'success',
              message: "PV d'installation client enregistré avec succès.",
            })
          }
        />
      )}
    </div>
  );
}
