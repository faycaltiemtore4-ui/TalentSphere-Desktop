import React, { useState, useEffect, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { pointagesApi } from '../features/pointages/api';
import { pointeusesApi } from '../features/pointeuses/api';
import { employesApi } from '../features/employes/api';
import { entreprisesApi } from '../features/entreprises/api';
import { rapportsPlanifiesApi } from '../features/rapports/apiPlanifies';
import { modulesApi } from '../features/modules/api';
import {
  clearLocalTasksForEmployees,
  getEnterpriseRhSettings,
  saveEnterpriseRhSettings,
} from '../utils/payrollStore';
import { useAuth } from '../hooks/useAuth';
import { ROLES } from '../config/roles';
import { normalizeModuleCode, normalizeModuleList } from '../modules/registry';
import { Loading, ErrorState } from '../components/feedback/States';
import { notify, markLocalEntityMutation } from '../utils/notifyBus';
import { colors } from '../theme/colors';

function getPointeuseSerial(p) {
  return String(p?.serial || p?.code_bios || '').trim();
}

function getPointeuseKey(p) {
  return String(p?.id ?? getPointeuseSerial(p));
}

export default function EntrepriseDetailScreen({ route, navigation }) {
  const { entrepriseId } = route.params;
  const qc = useQueryClient();
  const { user, refreshProfile } = useAuth();
  const isSuperAdmin = user?.role === ROLES.SUPERADMIN;
  const [entreprise, setEntreprise] = useState(null);
  const [sites, setSites] = useState([]);
  const [modules, setModules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [modalSiteVisible, setModalSiteVisible] = useState(false);
  const [modalEditVisible, setModalEditVisible] = useState(false);
  const [confirmArchiveVisible, setConfirmArchiveVisible] = useState(false);
  const [resetModalVisible, setResetModalVisible] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resetIncludePresences, setResetIncludePresences] = useState(true);
  const [resetIncludeLogs, setResetIncludeLogs] = useState(true);
  const [resetIncludeTasks, setResetIncludeTasks] = useState(true);
  const [resetTarget, setResetTarget] = useState('');
  const [resetPeriodMode, setResetPeriodMode] = useState('all');
  const [resetDepuisDate, setResetDepuisDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [entPointeuses, setEntPointeuses] = useState([]);
  const [maxFingers, setMaxFingers] = useState('5');
  const [antiPassbackSec, setAntiPassbackSec] = useState('60');
  const [rhDevise, setRhDevise] = useState('FCFA');
  const [rhJourDebutPaie, setRhJourDebutPaie] = useState('1');
  const [rhSeuilHeuresSup, setRhSeuilHeuresSup] = useState('40');
  const [rhTauxHeuresSup, setRhTauxHeuresSup] = useState('1.25');
  const [retardTolerance, setRetardTolerance] = useState('15');
  const [retardSeuilLeger, setRetardSeuilLeger] = useState('30');
  const [retardSeuilMoyen, setRetardSeuilMoyen] = useState('120');
  const [retardActif, setRetardActif] = useState(true);
  const [plansRapport, setPlansRapport] = useState([]);
  const [planType, setPlanType] = useState('hebdomadaire');
  const [planJourSemaine, setPlanJourSemaine] = useState('1');
  const [planJourMois, setPlanJourMois] = useState('1');
  const [planHeure, setPlanHeure] = useState('08:00');
  const [planDestinataires, setPlanDestinataires] = useState('');
  const JOURS_SEMAINE_LABELS = {
    1: 'Lundi',
    2: 'Mardi',
    3: 'Mercredi',
    4: 'Jeudi',
    5: 'Vendredi',
    6: 'Samedi',
    7: 'Dimanche',
  };
  const [nomSite, setNomSite] = useState('');
  const [adresseSite, setAdresseSite] = useState('');
  const [nomEntreprise, setNomEntreprise] = useState('');
  const [adresseEntreprise, setAdresseEntreprise] = useState('');
  const [telephoneEntreprise, setTelephoneEntreprise] = useState('');
  const [contactEntreprise, setContactEntreprise] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const chargerDonnees = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [ent, sitesData, modulesList, pointeusesData, paieCfg, retardCfg, plansData] =
        await Promise.all([
          entreprisesApi.get(entrepriseId),
          pointeusesApi.sitesForEntreprise(entrepriseId),
          modulesApi.forEntreprise(entrepriseId),
          pointeusesApi.list({ entreprise_id: entrepriseId }).catch(() => []),
          entreprisesApi.getPaieSettings(entrepriseId).catch(() => null),
          entreprisesApi.getRetardSettings(entrepriseId).catch(() => null),
          rapportsPlanifiesApi.list(entrepriseId).catch(() => []),
        ]);
      setPlansRapport(Array.isArray(plansData) ? plansData : []);
      const allPts = Array.isArray(pointeusesData) ? pointeusesData : [];
      const filteredPts = allPts.filter(
        (p) => p.entreprise_id == null || String(p.entreprise_id) === String(entrepriseId)
      );
      setEntreprise(ent);
      setSites(Array.isArray(sitesData) ? sitesData : []);
      setModules(Array.isArray(modulesList) ? modulesList : []);
      setEntPointeuses(filteredPts);
      setResetTarget((prev) => {
        if (prev === '__ALL__') return prev;
        if (prev && filteredPts.some((p) => getPointeuseKey(p) === prev)) return prev;
        if (filteredPts.length === 1) return getPointeuseKey(filteredPts[0]);
        if (filteredPts.length === 0) return '__ALL__';
        return '';
      });
      setNomEntreprise(ent.nom || '');
      setAdresseEntreprise(ent.adresse || '');
      setTelephoneEntreprise(ent.telephone || '');
      setContactEntreprise(ent.contact || '');
      setMaxFingers(String(ent.max_fingers_per_employe ?? 5));
      setAntiPassbackSec(String(ent.anti_passback_sec ?? ent.cooldown_pointage_sec ?? 60));
      const rhCfg = getEnterpriseRhSettings(entrepriseId, {
        ...ent,
        ...(paieCfg?.devise ? { devise: paieCfg.devise } : {}),
        ...(paieCfg?.settings_json || {}),
      });
      setRhDevise(rhCfg.devise);
      setRhJourDebutPaie(String(rhCfg.jour_debut_paie));
      setRhSeuilHeuresSup(String(rhCfg.seuil_heures_sup));
      setRhTauxHeuresSup(String(rhCfg.taux_heures_sup));
      if (retardCfg) {
        setRetardActif(retardCfg.actif !== 0);
        setRetardTolerance(String(retardCfg.tolerance_min ?? 15));
        setRetardSeuilLeger(String(retardCfg.seuil_leger_min ?? 30));
        setRetardSeuilMoyen(String(retardCfg.seuil_moyen_min ?? 120));
      }
    } catch {
      setLoadError('Impossible de charger les données');
    } finally {
      setLoading(false);
    }
  }, [entrepriseId]);

  useEffect(() => {
    chargerDonnees();
  }, [chargerDonnees]);

  const toggleModule = async (moduleCode, isActive) => {
    try {
      if (isActive) {
        await modulesApi.deactivate(entrepriseId, moduleCode);
      } else {
        await modulesApi.activate(entrepriseId, moduleCode);
      }
      const nextActive = !isActive;
      const normCode = normalizeModuleCode(moduleCode) || moduleCode;
      const keyId = entrepriseId != null && entrepriseId !== '' ? String(entrepriseId) : '';
      setModules((prev) =>
        prev.map((m) => (m.code === moduleCode ? { ...m, active: nextActive } : m))
      );
      qc.setQueryData(['entreprise-modules', keyId], (old) => {
        if (!Array.isArray(old)) return old;
        let found = false;
        const next = old.map((m) => {
          if ((normalizeModuleCode(m?.code) || m?.code) === normCode) {
            found = true;
            return { ...m, active: nextActive };
          }
          return m;
        });
        if (!found) {
          next.push({ code: normCode, active: nextActive });
        }
        return next;
      });
      qc.setQueryData(['entreprises'], (old) => {
        if (!Array.isArray(old)) return old;
        return old.map((ent) => {
          if (String(ent.id) !== keyId) return ent;
          const current = new Set(normalizeModuleList(ent.modules_actifs || ent.modules || []));
          if (nextActive) current.add(normCode);
          else current.delete(normCode);
          return { ...ent, modules_actifs: Array.from(current) };
        });
      });
      qc.invalidateQueries({ queryKey: ['entreprise-modules'] });
      qc.invalidateQueries({ queryKey: ['entreprises'] });
      if (user?.entreprise_id && String(user.entreprise_id) === keyId && refreshProfile) {
        refreshProfile().catch(() => {});
      }
      notify({
        nature: 'module',
        tone: isActive ? 'warning' : 'success',
        title: isActive ? 'Module désactivé' : 'Module activé',
        message: moduleCode,
      });
    } catch {
      setFeedback({ type: 'error', message: 'Impossible de modifier le module' });
      notify({
        nature: 'module',
        tone: 'error',
        title: 'Échec modification module',
        message: 'Impossible de modifier le module',
      });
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
        entreprise_id: entrepriseId,
        nom: nomSite,
        adresse: adresseSite,
      });
      const createdName = nomSite.trim();
      setFeedback({ type: 'success', message: 'Site créé !' });
      markLocalEntityMutation('site', created?.id);
      notify({
        nature: 'site',
        tone: 'success',
        title: 'Site créé avec succès',
        message: createdName,
      });
      qc.invalidateQueries({ queryKey: ['sites-org'] });
      qc.invalidateQueries({ queryKey: ['sites-move'] });
      qc.invalidateQueries({ queryKey: ['scope-sites'] });
      qc.invalidateQueries({ queryKey: ['eq-sites'] });
      qc.invalidateQueries({ queryKey: ['emp-form-sites'] });
      qc.invalidateQueries({ queryKey: ['horaire-form-sites'] });
      qc.invalidateQueries({ queryKey: ['qr-sites'] });
      qc.invalidateQueries({ queryKey: ['pv-sites'] });
      qc.invalidateQueries({ queryKey: ['user-scope-sites'] });
      qc.invalidateQueries({ queryKey: ['bulk-sites'] });
      qc.invalidateQueries({ queryKey: ['import-sites'] });
      setModalSiteVisible(false);
      setNomSite('');
      setAdresseSite('');
      await chargerDonnees();
    } catch (error) {
      const msg = error.response?.data?.error || 'Erreur de création';
      setFeedback({
        type: 'error',
        message: msg,
      });
      notify({
        nature: 'site',
        tone: 'error',
        title: 'Échec création site',
        message: msg,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateEntreprise = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await entreprisesApi.update(entrepriseId, {
        nom: nomEntreprise,
        adresse: adresseEntreprise,
        telephone: telephoneEntreprise,
        contact: contactEntreprise,
      });
      setFeedback({ type: 'success', message: 'Entreprise mise à jour !' });
      markLocalEntityMutation('entreprise', entrepriseId);
      notify({
        nature: 'entreprise',
        tone: 'success',
        title: 'Entreprise mise à jour',
        message: nomEntreprise.trim(),
      });
      qc.invalidateQueries({ queryKey: ['entreprises'] });
      setModalEditVisible(false);
      await chargerDonnees();
    } catch (error) {
      const msg = error.response?.data?.error || 'Erreur de mise à jour';
      setFeedback({
        type: 'error',
        message: msg,
      });
      notify({
        nature: 'entreprise',
        tone: 'error',
        title: 'Échec mise à jour entreprise',
        message: msg,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmArchive = async () => {
    setSaving(true);
    try {
      await entreprisesApi.archive(entrepriseId);
      qc.invalidateQueries({ queryKey: ['entreprises'] });
      markLocalEntityMutation('entreprise', entrepriseId);
      notify({
        nature: 'entreprise',
        tone: 'warning',
        title: 'Entreprise archivée',
        message: entreprise?.nom || '',
      });
      setConfirmArchiveVisible(false);
      navigation.goBack();
    } catch {
      setFeedback({ type: 'error', message: "Impossible d'archiver" });
      notify({
        nature: 'entreprise',
        tone: 'error',
        title: "Échec de l'archivage",
        message: "Impossible d'archiver l'entreprise",
      });
      setConfirmArchiveVisible(false);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveBioConfig = async (e) => {
    e.preventDefault();
    const parsedMax = Math.min(10, Math.max(1, Number(maxFingers || 5)));
    const parsedCooldown = Math.max(0, Number(antiPassbackSec || 0));
    setSaving(true);
    try {
      await entreprisesApi.update(entrepriseId, {
        max_fingers_per_employe: parsedMax,
        anti_passback_sec: parsedCooldown,
        cooldown_pointage_sec: parsedCooldown,
      });
      qc.invalidateQueries({ queryKey: ['entreprises'] });
      setFeedback({ type: 'success', message: 'Règles biométriques enregistrées' });
      notify({
        nature: 'entreprise',
        tone: 'success',
        title: 'Paramètres biométriques enregistrés',
        message: `${entreprise?.nom || ''} • Max ${parsedMax} doigts • Cooldown ${parsedCooldown}s`,
      });
      await chargerDonnees();
    } catch (error) {
      const msg = error.response?.data?.error || 'Impossible de sauvegarder la config biométrique';
      setFeedback({ type: 'error', message: msg });
      notify({
        nature: 'entreprise',
        tone: 'error',
        title: 'Échec config biométrique',
        message: msg,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRhConfig = async (e) => {
    e.preventDefault();
    const payload = {
      devise: rhDevise.trim() || 'FCFA',
      jour_debut_paie: Math.min(28, Math.max(1, Number(rhJourDebutPaie || 1))),
      seuil_heures_sup: Math.max(1, Number(rhSeuilHeuresSup || 40)),
      taux_heures_sup: Math.max(1, Number(rhTauxHeuresSup || 1.25)),
    };
    saveEnterpriseRhSettings(entrepriseId, payload);
    setSaving(true);
    try {
      await Promise.all([
        entreprisesApi.updatePaieSettings(entrepriseId, {
          devise: payload.devise,
          settings_json: {
            jour_debut_paie: payload.jour_debut_paie,
            seuil_heures_sup: payload.seuil_heures_sup,
            taux_heures_sup: payload.taux_heures_sup,
          },
        }),
        entreprisesApi.update(entrepriseId, payload).catch(() => null),
      ]);
      qc.invalidateQueries({ queryKey: ['entreprises'] });
      qc.invalidateQueries({ queryKey: ['ent-paie-settings', entrepriseId] });
      await chargerDonnees();
      setFeedback({ type: 'success', message: 'Paramètres RH & Paie enregistrés sur le serveur.' });
      notify({
        nature: 'entreprise',
        tone: 'success',
        title: 'Paramètres RH & Paie enregistrés',
        message: `${entreprise?.nom || ''} • ${payload.devise} • Cycle le ${payload.jour_debut_paie}`,
      });
    } catch (err) {
      const reason = err?.response?.data?.error || err?.message || 'Erreur réseau';
      setFeedback({
        type: 'warning',
        message: `Enregistré en cache local uniquement — synchronisation serveur impossible (${reason}).`,
      });
      notify({
        nature: 'entreprise',
        tone: 'warning',
        title: 'Synchro serveur RH échouée',
        message: `Sauvegardé localement (${reason})`,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRetardConfig = async (e) => {
    e.preventDefault();
    const tolerance = Math.min(480, Math.max(0, Math.round(Number(retardTolerance || 15))));
    const seuilLeger = Math.min(1440, Math.max(1, Math.round(Number(retardSeuilLeger || 30))));
    const seuilMoyen = Math.min(
      1440,
      Math.max(seuilLeger, Math.round(Number(retardSeuilMoyen || 120))),
    );
    setSaving(true);
    try {
      await entreprisesApi.updateRetardSettings(entrepriseId, {
        tolerance_min: tolerance,
        seuil_leger_min: seuilLeger,
        seuil_moyen_min: seuilMoyen,
        actif: retardActif ? 1 : 0,
      });
      await chargerDonnees();
      setFeedback({ type: 'success', message: 'Règles de retard enregistrées sur le serveur.' });
      notify({
        nature: 'entreprise',
        tone: 'success',
        title: 'Règles de retard enregistrées',
        message: `${entreprise?.nom || ''} • Tolérance ${tolerance} min • ${
          retardActif ? 'Actives' : 'Désactivées'
        }`,
      });
    } catch (err) {
      const reason = err?.response?.data?.error || err?.message || 'Erreur réseau';
      setFeedback({ type: 'error', message: `Règles de retard non enregistrées (${reason}).` });
      notify({
        nature: 'entreprise',
        tone: 'error',
        title: 'Échec règles de retard',
        message: reason,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCreatePlan = async (e) => {
    e.preventDefault();
    const destinataires = planDestinataires
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (destinataires.length === 0) {
      setFeedback({ type: 'error', message: 'Au moins un email destinataire est requis.' });
      return;
    }
    setSaving(true);
    try {
      await rapportsPlanifiesApi.create(entrepriseId, {
        type: planType,
        heure: planHeure || '08:00',
        ...(planType === 'mensuel'
          ? { jour_du_mois: Number(planJourMois) }
          : { jour_semaine: Number(planJourSemaine) }),
        destinataires,
      });
      setPlanDestinataires('');
      await chargerDonnees();
      setFeedback({ type: 'success', message: 'Rapport planifié créé.' });
      notify({
        nature: 'entreprise',
        tone: 'success',
        title: 'Rapport planifié',
        message: `${entreprise?.nom || ''} • ${
          planType === 'mensuel' ? 'Mensuel' : 'Hebdomadaire'
        } à ${planHeure}`,
      });
    } catch (err) {
      const reason = err?.response?.data?.error || err?.message || 'Erreur réseau';
      setFeedback({ type: 'error', message: `Plan non créé (${reason}).` });
      notify({
        nature: 'entreprise',
        tone: 'error',
        title: 'Échec rapport planifié',
        message: reason,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePlan = async (plan) => {
    setSaving(true);
    try {
      await rapportsPlanifiesApi.update(plan.id, {
        actif: Number(plan.actif) === 1 ? 0 : 1,
      });
      await chargerDonnees();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err?.response?.data?.error || 'Modification impossible.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRemovePlan = async (plan) => {
    setSaving(true);
    try {
      await rapportsPlanifiesApi.remove(plan.id);
      await chargerDonnees();
      setFeedback({ type: 'success', message: 'Rapport planifié désactivé.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err?.response?.data?.error || 'Suppression impossible.',
      });
    } finally {
      setSaving(false);
    }
  };

  const selectedResetPointeuse =
    resetTarget && resetTarget !== '__ALL__'
      ? entPointeuses.find((p) => getPointeuseKey(p) === resetTarget) || null
      : null;
  const selectedResetSerial = selectedResetPointeuse
    ? getPointeuseSerial(selectedResetPointeuse)
    : '';
  const isResetAllTargets = resetTarget === '__ALL__';

  const handleSelectResetTarget = (nextTarget) => {
    setResetTarget(nextTarget);
    setResetIncludePresences(nextTarget === '__ALL__');
  };

  const handleResetPointages = async () => {
    if (!resetTarget && entPointeuses.length > 0) {
      setFeedback({ type: 'error', message: 'Veuillez sélectionner une pointeuse à réinitialiser' });
      return;
    }
    const resolvedDepuis =
      resetPeriodMode === 'today'
        ? new Date().toISOString().slice(0, 10)
        : resetPeriodMode === 'custom'
          ? resetDepuisDate.trim()
          : '';
    if (resetPeriodMode === 'custom' && !/^\d{4}-\d{2}-\d{2}$/.test(resolvedDepuis)) {
      setFeedback({ type: 'error', message: 'Format de date attendu : AAAA-MM-JJ' });
      return;
    }
    setSaving(true);
    try {
      const res = await pointagesApi.resetEntreprisePointages(entrepriseId, {
        include_presences: resetIncludePresences,
        include_logs: resetIncludeLogs,
        ...(selectedResetPointeuse
          ? {
              pointeuse_id: selectedResetPointeuse.id,
              ...(selectedResetSerial
                ? { serial_pointeuse: selectedResetSerial, pointeuse_serial: selectedResetSerial }
                : {}),
            }
          : {}),
        ...(resolvedDepuis
          ? { depuis: `${resolvedDepuis}T00:00:00.000Z`, date_debut: resolvedDepuis }
          : {}),
      });
      if (resetIncludeTasks) {
        try {
          const entEmps = await employesApi.list({
            entreprise_id: entrepriseId,
            statut: 'tous',
            limit: 500,
          });
          clearLocalTasksForEmployees(
            (entEmps || []).map((em) => em.id),
            resolvedDepuis
          );
        } catch {
          // ignore local task cleanup errors
        }
      }
      qc.invalidateQueries({ queryKey: ['pointages'] });
      qc.invalidateQueries({ queryKey: ['presences'] });
      qc.invalidateQueries({ queryKey: ['admin-stats'] });
      qc.invalidateQueries({ queryKey: ['admin-logs'] });
      qc.invalidateQueries({ queryKey: ['entreprises'] });
      setResetModalVisible(false);
      setResetConfirmText('');
      const scopeDesc = selectedResetPointeuse
        ? `Pointeuse ${selectedResetPointeuse.nom || selectedResetSerial}${resolvedDepuis ? ` depuis ${resolvedDepuis}` : ''}`
        : resolvedDepuis
          ? `Depuis ${resolvedDepuis}`
          : 'Toute l’entreprise';
      const msg = res?.message || `Pointages de test remis à zéro (${scopeDesc}).`;
      setFeedback({ type: 'success', message: msg });
      notify({
        nature: 'entreprise',
        tone: 'warning',
        title: selectedResetPointeuse ? 'Pointeuse réinitialisée (tests)' : 'Entreprise remise à zéro (tests)',
        message: `${entreprise?.nom || ''} • ${msg}`,
      });
      await chargerDonnees();
    } catch (error) {
      const msg = error.message || 'Impossible de réinitialiser les pointages';
      setFeedback({ type: 'error', message: msg });
      notify({
        nature: 'entreprise',
        tone: 'error',
        title: 'Échec de réinitialisation',
        message: msg,
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading />;
  if (loadError || !entreprise) {
    return <ErrorState message={loadError || 'Entreprise introuvable'} onRetry={chargerDonnees} />;
  }

  return (
    <div>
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
          <button
            type="button"
            onClick={() => setFeedback(null)}
            style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', fontWeight: 700 }}
          >
            ✕
          </button>
        </div>
      )}

      <h2 style={{ fontSize: 26, fontWeight: 700, color: colors.text, margin: '0 0 6px' }}>
        {entreprise.nom}
      </h2>
      {entreprise.adresse && (
        <div style={{ fontSize: 14, color: colors.textMuted, marginTop: 4 }}>{entreprise.adresse}</div>
      )}
      {entreprise.telephone && (
        <div style={{ fontSize: 14, color: colors.textMuted, marginTop: 4 }}>📞 {entreprise.telephone}</div>
      )}
      {entreprise.contact && (
        <div style={{ fontSize: 14, color: colors.textMuted, marginTop: 4 }}>✉️ {entreprise.contact}</div>
      )}
      {entreprise.cree_le && (
        <div style={{ fontSize: 14, color: colors.textMuted, marginTop: 4 }}>
          📅 Créée le : {new Date(entreprise.cree_le).toLocaleDateString()}
        </div>
      )}

      {/* Compteurs */}
      <div style={{ display: 'flex', gap: 8, margin: '20px 0' }}>
        <div
          style={{
            flex: 1,
            backgroundColor: colors.card,
            border: `1px solid ${colors.border}`,
            padding: 15,
            borderRadius: 12,
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: 24, fontWeight: 700, color: colors.primary }}>
            {entreprise.compteurs?.sites || 0}
          </div>
          <div style={{ fontSize: 12, color: colors.textMuted }}>Sites</div>
        </div>
        <div
          style={{
            flex: 1,
            backgroundColor: colors.card,
            border: `1px solid ${colors.border}`,
            padding: 15,
            borderRadius: 12,
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: 24, fontWeight: 700, color: colors.primary }}>
            {entreprise.compteurs?.employes || 0}
          </div>
          <div style={{ fontSize: 12, color: colors.textMuted }}>Employés</div>
        </div>
        <div
          style={{
            flex: 1,
            backgroundColor: colors.card,
            border: `1px solid ${colors.border}`,
            padding: 15,
            borderRadius: 12,
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: 24, fontWeight: 700, color: colors.primary }}>
            {entreprise.compteurs?.pointeuses || 0}
          </div>
          <div style={{ fontSize: 12, color: colors.textMuted }}>Pointeuses</div>
        </div>
      </div>

      {/* Boutons d'action */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 15 }}>
        <button
          type="button"
          onClick={() => setModalEditVisible(true)}
          style={{
            flex: 1,
            backgroundColor: colors.primary,
            color: '#fff',
            padding: 12,
            borderRadius: 8,
            border: 'none',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          ✏️ Modifier
        </button>
        <button
          type="button"
          onClick={() => setConfirmArchiveVisible(true)}
          style={{
            flex: 1,
            backgroundColor: colors.danger,
            color: '#fff',
            padding: 12,
            borderRadius: 8,
            border: 'none',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          🗑️ Archiver
        </button>
      </div>

      {/* Assistant d'installation */}
      <button
        type="button"
        onClick={() => navigation.navigate('InstallationAssistant', { entrepriseId })}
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
          marginBottom: 20,
        }}
      >
        🔧 Installer une pointeuse
      </button>

      {/* Sites */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginTop: 20,
          marginBottom: 10,
        }}
      >
        <h3 style={{ fontSize: 18, fontWeight: 700, color: colors.text, margin: 0 }}>
          Sites ({sites.length})
        </h3>
        <button
          type="button"
          onClick={() => setModalSiteVisible(true)}
          style={{
            background: 'none',
            border: 'none',
            fontSize: 14,
            color: colors.primary,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          + Ajouter
        </button>
      </div>
      {sites.length === 0 ? (
        <p style={{ textAlign: 'center', color: colors.textMuted, margin: '10px 0 20px' }}>
          Aucun site pour cette entreprise
        </p>
      ) : (
        sites.map((site) => (
          <div
            key={site.id}
            style={{
              backgroundColor: colors.card,
              border: `1px solid ${colors.border}`,
              padding: 15,
              borderRadius: 8,
              marginBottom: 8,
            }}
          >
            <div style={{ fontSize: 16, fontWeight: 600, color: colors.text }}>{site.nom}</div>
            <div style={{ fontSize: 13, color: colors.textMuted, marginTop: 2 }}>
              {site.adresse || 'Adresse non renseignée'}
            </div>
          </div>
        ))
      )}

      {/* Modules */}
      <h3 style={{ fontSize: 18, fontWeight: 700, color: colors.text, marginTop: 20, marginBottom: 10 }}>
        Modules
      </h3>
      {modules.map((mod) => (
        <div
          key={mod.code}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: colors.card,
            border: `1px solid ${colors.border}`,
            padding: 15,
            borderRadius: 8,
            marginBottom: 8,
            gap: 10,
          }}
        >
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 16, fontWeight: 600, color: colors.text }}>{mod.nom}</div>
            {mod.description && (
              <div style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>{mod.description}</div>
            )}
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={mod.active}
            className="switch-track"
            style={{ backgroundColor: mod.active ? colors.primary : colors.secondary }}
            onClick={() => toggleModule(mod.code, mod.active)}
          >
            <span
              className="switch-thumb"
              style={{ transform: mod.active ? 'translateX(20px)' : 'translateX(0)' }}
            />
          </button>
        </div>
      ))}

      <h3 style={{ fontSize: 18, fontWeight: 700, color: colors.text, marginTop: 24, marginBottom: 10 }}>
        Paramètres RH &amp; Paie
      </h3>
      <form
        onSubmit={handleSaveRhConfig}
        style={{
          backgroundColor: colors.card,
          border: `1px solid ${colors.border}`,
          padding: 15,
          borderRadius: 10,
          marginBottom: 14,
        }}
      >
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 140 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
              Devise par défaut
            </label>
            <select
              className="input"
              value={rhDevise}
              onChange={(e) => setRhDevise(e.target.value)}
            >
              <option value="FCFA">FCFA (XOF / XAF)</option>
              <option value="EUR">EUR (€)</option>
              <option value="USD">USD ($)</option>
              <option value="MAD">MAD</option>
              <option value="GNF">GNF</option>
            </select>
          </div>
          <div style={{ flex: 1, minWidth: 140 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
              Début du cycle de paie
            </label>
            <select
              className="input"
              value={rhJourDebutPaie}
              onChange={(e) => setRhJourDebutPaie(e.target.value)}
            >
              <option value="1">1er du mois (calendrier)</option>
              <option value="15">15 du mois</option>
              <option value="20">20 du mois</option>
              <option value="25">25 du mois</option>
              <option value="26">26 du mois</option>
            </select>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 140 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
              Seuil hebdo heures sup. (h)
            </label>
            <input
              className="input"
              type="number"
              min="1"
              max="80"
              value={rhSeuilHeuresSup}
              onChange={(e) => setRhSeuilHeuresSup(e.target.value)}
            />
          </div>
          <div style={{ flex: 1, minWidth: 140 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
              Majoration heures sup.
            </label>
            <select
              className="input"
              value={rhTauxHeuresSup}
              onChange={(e) => setRhTauxHeuresSup(e.target.value)}
            >
              <option value="1">Normal (×1)</option>
              <option value="1.15">+15% (×1,15)</option>
              <option value="1.25">+25% (×1,25)</option>
              <option value="1.35">+35% (×1,35)</option>
              <option value="1.5">+50% (×1,5)</option>
              <option value="2">+100% (×2)</option>
            </select>
          </div>
        </div>
        <button
          type="submit"
          className="btn"
          disabled={saving}
          style={{ backgroundColor: colors.primary, marginTop: 4 }}
        >
          {saving ? <span className="spinner-sm" /> : 'Enregistrer les paramètres RH'}
        </button>
      </form>

      <h3 style={{ fontSize: 18, fontWeight: 700, color: colors.text, marginTop: 24, marginBottom: 10 }}>
        Règles de retard
      </h3>
      <form
        onSubmit={handleSaveRetardConfig}
        style={{
          backgroundColor: colors.card,
          border: `1px solid ${colors.border}`,
          padding: 15,
          borderRadius: 10,
          marginBottom: 14,
        }}
      >
        <p style={{ fontSize: 13, color: colors.textMuted, marginTop: 0 }}>
          Complètent la tolérance définie par horaire. La gravité du retard
          (léger / moyen / grave) est calculée au recalcul des présences et
          affichée dans les rapports. Au-delà du seuil « moyen » : grave.
        </p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 140 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
              Tolérance par défaut (min)
            </label>
            <input
              className="input"
              type="number"
              min="0"
              max="480"
              value={retardTolerance}
              onChange={(e) => setRetardTolerance(e.target.value)}
            />
          </div>
          <div style={{ flex: 1, minWidth: 140 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
              Retard « léger » jusqu&apos;à (min)
            </label>
            <input
              className="input"
              type="number"
              min="1"
              max="1440"
              value={retardSeuilLeger}
              onChange={(e) => setRetardSeuilLeger(e.target.value)}
            />
          </div>
          <div style={{ flex: 1, minWidth: 140 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
              Retard « moyen » jusqu&apos;à (min)
            </label>
            <input
              className="input"
              type="number"
              min="1"
              max="1440"
              value={retardSeuilMoyen}
              onChange={(e) => setRetardSeuilMoyen(e.target.value)}
            />
          </div>
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, fontSize: 13, color: colors.text }}>
          <input
            type="checkbox"
            checked={retardActif}
            onChange={(e) => setRetardActif(e.target.checked)}
          />
          Appliquer les règles de retard pour cette entreprise
        </label>
        <button
          type="submit"
          className="btn"
          disabled={saving}
          style={{ backgroundColor: colors.primary, marginTop: 8 }}
        >
          {saving ? <span className="spinner-sm" /> : 'Enregistrer les règles de retard'}
        </button>
      </form>

      <h3 style={{ fontSize: 18, fontWeight: 700, color: colors.text, marginTop: 24, marginBottom: 10 }}>
        Rapports planifiés
      </h3>
      <div
        style={{
          backgroundColor: colors.card,
          border: `1px solid ${colors.border}`,
          padding: 15,
          borderRadius: 10,
          marginBottom: 14,
        }}
      >
        <p style={{ fontSize: 13, color: colors.textMuted, marginTop: 0 }}>
          Un email récapitulatif (présences, retards avec gravité, temps travaillé,
          pointages) est envoyé automatiquement aux destinataires — chaque semaine
          ou chaque mois, à l&apos;heure locale de l&apos;entreprise. Nécessite la
          configuration email du serveur (EMAIL_USER / EMAIL_PASS).
        </p>
        {plansRapport.length === 0 ? (
          <p style={{ fontSize: 13, color: colors.textMuted }}>
            Aucun rapport planifié pour le moment.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
            {plansRapport.map((p) => (
              <div
                key={p.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  flexWrap: 'wrap',
                  border: `1px solid ${colors.border}`,
                  borderRadius: 8,
                  padding: '8px 12px',
                }}
              >
                <div style={{ flex: '1 1 240px' }}>
                  <strong style={{ fontSize: 13 }}>
                    {p.type === 'mensuel'
                      ? `Mensuel — jour ${p.jour_du_mois} du mois`
                      : `Hebdomadaire — ${JOURS_SEMAINE_LABELS[Number(p.jour_semaine)] || '?'}`}{' '}
                    à {p.heure}
                  </strong>
                  <div style={{ fontSize: 12, color: colors.textMuted }}>
                    {(Array.isArray(p.destinataires) ? p.destinataires : []).join(', ')}
                  </div>
                </div>
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color: Number(p.actif) === 1 ? colors.success : colors.textMuted,
                  }}
                >
                  {Number(p.actif) === 1 ? 'Actif' : 'Désactivé'}
                </span>
                <button
                  type="button"
                  className="btn"
                  disabled={saving}
                  onClick={() => handleTogglePlan(p)}
                  style={{ padding: '4px 10px', fontSize: 12 }}
                >
                  {Number(p.actif) === 1 ? 'Désactiver' : 'Activer'}
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={saving}
                  onClick={() => handleRemovePlan(p)}
                  style={{ padding: '4px 10px', fontSize: 12 }}
                >
                  Supprimer
                </button>
              </div>
            ))}
          </div>
        )}
        <form
          onSubmit={handleCreatePlan}
          style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}
        >
          <div>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
              Fréquence
            </label>
            <select className="input" value={planType} onChange={(e) => setPlanType(e.target.value)}>
              <option value="hebdomadaire">Hebdomadaire</option>
              <option value="mensuel">Mensuel</option>
            </select>
          </div>
          {planType === 'mensuel' ? (
            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                Jour du mois
              </label>
              <select
                className="input"
                value={planJourMois}
                onChange={(e) => setPlanJourMois(e.target.value)}
              >
                {Array.from({ length: 28 }, (_, i) => (
                  <option key={i + 1} value={String(i + 1)}>
                    {i + 1}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
                Jour
              </label>
              <select
                className="input"
                value={planJourSemaine}
                onChange={(e) => setPlanJourSemaine(e.target.value)}
              >
                {Object.entries(JOURS_SEMAINE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
              Heure
            </label>
            <input
              className="input"
              type="time"
              value={planHeure}
              onChange={(e) => setPlanHeure(e.target.value)}
            />
          </div>
          <div style={{ flex: 1, minWidth: 220 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
              Destinataires (emails séparés par des virgules)
            </label>
            <input
              className="input"
              type="text"
              value={planDestinataires}
              onChange={(e) => setPlanDestinataires(e.target.value)}
              placeholder="rh@exemple.bf, direction@exemple.bf"
            />
          </div>
          <button
            type="submit"
            className="btn"
            disabled={saving}
            style={{ backgroundColor: colors.primary }}
          >
            {saving ? <span className="spinner-sm" /> : 'Planifier'}
          </button>
        </form>
      </div>

      {isSuperAdmin && (
        <>
          <h3 style={{ fontSize: 18, fontWeight: 700, color: colors.text, marginTop: 24, marginBottom: 10 }}>
            Règles biométriques (Super Admin)
          </h3>
          <form
            onSubmit={handleSaveBioConfig}
            style={{
              backgroundColor: colors.card,
              border: `1px solid ${colors.border}`,
              padding: 15,
              borderRadius: 10,
              marginBottom: 14,
            }}
          >
            <label style={{ display: 'block', fontSize: 13, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
              Empreintes max par employé (1 à 10)
            </label>
            <select
              className="input"
              value={maxFingers}
              onChange={(e) => setMaxFingers(e.target.value)}
            >
              {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => (
                <option key={n} value={String(n)}>
                  {n} doigt{n > 1 ? 's' : ''} maximum
                </option>
              ))}
            </select>

            <label style={{ display: 'block', fontSize: 13, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
              Anti-double pointage (délai minimum entre 2 scans)
            </label>
            <select
              className="input"
              value={antiPassbackSec}
              onChange={(e) => setAntiPassbackSec(e.target.value)}
            >
              <option value="0">Désactivé (0s)</option>
              <option value="30">30 secondes</option>
              <option value="60">1 minute (60s)</option>
              <option value="120">2 minutes (120s)</option>
              <option value="300">5 minutes (300s)</option>
            </select>

            <button
              type="submit"
              className="btn"
              disabled={saving}
              style={{ backgroundColor: colors.primary, marginTop: 4 }}
            >
              {saving ? <span className="spinner-sm" /> : 'Enregistrer les règles biométriques'}
            </button>
          </form>

          <div
            style={{
              backgroundColor: colors.dangerSoft,
              border: `1px solid ${colors.dangerBorder}`,
              borderRadius: 10,
              padding: 15,
              marginBottom: 20,
            }}
          >
            <div style={{ fontSize: 16, fontWeight: 700, color: colors.dangerText, marginBottom: 6 }}>
              Fin des tests — Réinitialiser les pointages
            </div>
            <div style={{ fontSize: 13, color: colors.dangerText, lineHeight: '19px', marginBottom: 12 }}>
              Sélectionnez la pointeuse dont vous voulez supprimer les pointages de test afin de ne pas effacer l&apos;historique des pointeuses déjà en production. Les employés, sites, départements, horaires et empreintes restent intacts.
            </div>

            {entPointeuses.length > 0 && (
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: colors.dangerText, marginBottom: 6 }}>
                  1. Choisissez la pointeuse à réinitialiser ({entPointeuses.length} dans cette entreprise) :
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {entPointeuses.map((p) => {
                    const key = getPointeuseKey(p);
                    const serial = getPointeuseSerial(p);
                    const active = resetTarget === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => handleSelectResetTarget(key)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                          width: '100%',
                          textAlign: 'left',
                          padding: '10px 12px',
                          borderRadius: 8,
                          border: `2px solid ${active ? colors.primary : colors.dangerBorder}`,
                          backgroundColor: active ? colors.accentSurface : colors.card,
                          cursor: 'pointer',
                        }}
                      >
                        <div>
                          <div style={{ fontSize: 14, fontWeight: 700, color: colors.text }}>
                            {p.nom || serial || 'Pointeuse'}
                          </div>
                          <div style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>
                            {[serial || null, p.site_nom || null, p.departement_nom || null]
                              .filter(Boolean)
                              .join(' • ')}
                          </div>
                        </div>
                        <span
                          style={{
                            width: 18,
                            height: 18,
                            borderRadius: 9,
                            border: `2px solid ${active ? colors.primary : colors.secondary}`,
                            backgroundColor: active ? colors.primary : 'transparent',
                            flexShrink: 0,
                          }}
                        />
                      </button>
                    );
                  })}

                  {entPointeuses.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleSelectResetTarget('__ALL__')}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        width: '100%',
                        textAlign: 'left',
                        padding: '9px 12px',
                        borderRadius: 8,
                        border: `2px solid ${isResetAllTargets ? colors.danger : colors.dangerBorder}`,
                        backgroundColor: isResetAllTargets ? colors.dangerSoft : colors.card,
                        cursor: 'pointer',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 700, color: colors.dangerText }}>
                          ⚠️ Toute l&apos;entreprise (toutes les pointeuses)
                        </div>
                        <div style={{ fontSize: 11, color: colors.dangerText, marginTop: 1 }}>
                          Efface aussi les anciennes pointeuses si aucune date n&apos;est choisie
                        </div>
                      </div>
                      <span
                        style={{
                          width: 18,
                          height: 18,
                          borderRadius: 9,
                          border: `2px solid ${isResetAllTargets ? colors.danger : colors.secondary}`,
                          backgroundColor: isResetAllTargets ? colors.danger : 'transparent',
                          flexShrink: 0,
                        }}
                      />
                    </button>
                  )}
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={!resetTarget && entPointeuses.length > 0}
              onClick={() => {
                setResetConfirmText('');
                setResetPeriodMode('all');
                setResetDepuisDate(new Date().toISOString().slice(0, 10));
                setResetIncludePresences(resetTarget === '__ALL__' || entPointeuses.length === 0);
                setResetModalVisible(true);
              }}
              style={{
                width: '100%',
                backgroundColor:
                  !resetTarget && entPointeuses.length > 0 ? colors.secondary : colors.danger,
                color: '#fff',
                padding: 12,
                borderRadius: 8,
                border: 'none',
                fontSize: 14,
                fontWeight: 700,
                cursor:
                  !resetTarget && entPointeuses.length > 0 ? 'not-allowed' : 'pointer',
              }}
            >
              {!resetTarget && entPointeuses.length > 0
                ? 'Sélectionnez d’abord une pointeuse ci-dessus'
                : selectedResetPointeuse
                  ? `Supprimer les tests de : ${selectedResetPointeuse.nom || selectedResetSerial}${selectedResetSerial ? ` (${selectedResetSerial})` : ''}`
                  : '⚠️ Réinitialiser toute l’entreprise'}
            </button>
          </div>
        </>
      )}

      {/* Modal Ajout Site */}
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

      {/* Modal Modification Entreprise */}
      {modalEditVisible && (
        <div className="modal-backdrop">
          <div className="modal-sheet">
            <h3 style={{ fontSize: 22, fontWeight: 700, color: colors.text, marginBottom: 20, textAlign: 'center', marginTop: 0 }}>
              Modifier l'entreprise
            </h3>
            <form onSubmit={handleUpdateEntreprise}>
              <input
                className="input"
                placeholder="Nom"
                value={nomEntreprise}
                onChange={(e) => setNomEntreprise(e.target.value)}
              />
              <input
                className="input"
                placeholder="Adresse"
                value={adresseEntreprise}
                onChange={(e) => setAdresseEntreprise(e.target.value)}
              />
              <input
                className="input"
                placeholder="Téléphone"
                value={telephoneEntreprise}
                onChange={(e) => setTelephoneEntreprise(e.target.value)}
              />
              <input
                className="input"
                placeholder="Contact"
                value={contactEntreprise}
                onChange={(e) => setContactEntreprise(e.target.value)}
              />
              <button
                type="submit"
                className="btn"
                style={{ backgroundColor: colors.primary, marginTop: 10 }}
                disabled={saving}
              >
                {saving ? <span className="spinner-sm" /> : 'Enregistrer'}
              </button>
              <button
                type="button"
                onClick={() => setModalEditVisible(false)}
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

      {/* Confirmation Archivage */}
      {confirmArchiveVisible && (
        <div className="modal-backdrop">
          <div className="modal-sheet">
            <h3 style={{ fontSize: 20, fontWeight: 700, color: colors.text, marginBottom: 10, textAlign: 'center', marginTop: 0 }}>
              Archiver l'entreprise
            </h3>
            <p style={{ color: colors.textMuted, textAlign: 'center', marginBottom: 20 }}>
              Voulez-vous vraiment archiver &laquo; {entreprise.nom} &raquo; ? Elle ne sera plus visible dans la liste.
            </p>
            <button
              type="button"
              className="btn"
              style={{ backgroundColor: colors.danger }}
              onClick={handleConfirmArchive}
              disabled={saving}
            >
              {saving ? <span className="spinner-sm" /> : 'Archiver'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmArchiveVisible(false)}
              style={{
                width: '100%',
                padding: 14,
                background: 'none',
                border: 'none',
                color: colors.textMuted,
                fontSize: 16,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Annuler
            </button>
          </div>
        </div>
      )}

      {/* Confirmation Réinitialisation Tests */}
      {resetModalVisible && isSuperAdmin && (
        <div className="modal-backdrop">
          <div className="modal-sheet">
            <h3 style={{ fontSize: 20, fontWeight: 700, color: colors.danger, marginBottom: 10, textAlign: 'center', marginTop: 0 }}>
              Réinitialiser les pointages de test
            </h3>
            <p style={{ color: colors.textMuted, fontSize: 13, lineHeight: '19px', marginBottom: 12 }}>
              Entreprise : <strong style={{ color: colors.text }}>{entreprise.nom}</strong>.
              <br />
              Les sites, départements, employés, horaires, pointeuses BIOS et <strong>empreintes enrôlées seront conservés</strong>.
            </p>

            <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
              Pointeuse ciblée
            </label>
            <select
              className="input"
              value={resetTarget}
              onChange={(e) => handleSelectResetTarget(e.target.value)}
              style={{ marginBottom: 8 }}
            >
              {entPointeuses.length > 1 && (
                <option value="">-- Sélectionner une pointeuse --</option>
              )}
              {entPointeuses.map((p) => {
                const key = getPointeuseKey(p);
                const serial = getPointeuseSerial(p);
                return (
                  <option key={key} value={key}>
                    Uniquement : {p.nom || serial}{serial ? ` (${serial})` : ''}
                  </option>
                );
              })}
              <option value="__ALL__">
                ⚠️ Toute l&apos;entreprise ({entPointeuses.length} pointeuse{entPointeuses.length > 1 ? 's' : ''})
              </option>
            </select>

            <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
              Période à effacer
            </label>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
              {[
                ['all', "Tout l'historique"],
                ['today', "Aujourd'hui"],
                ['custom', 'À partir du...'],
              ].map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setResetPeriodMode(k)}
                  style={{
                    flex: 1,
                    padding: '7px 8px',
                    borderRadius: 6,
                    border: `1px solid ${resetPeriodMode === k ? colors.primary : colors.border}`,
                    backgroundColor: resetPeriodMode === k ? colors.primary : colors.surfaceMuted,
                    color: resetPeriodMode === k ? '#fff' : colors.text,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {lbl}
                </button>
              ))}
            </div>
            {resetPeriodMode === 'custom' && (
              <input
                className="input"
                type="date"
                value={resetDepuisDate}
                onChange={(e) => setResetDepuisDate(e.target.value)}
                style={{ marginBottom: 8 }}
              />
            )}

            {entPointeuses.length > 1 && isResetAllTargets && resetPeriodMode === 'all' && (
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 8,
                  backgroundColor: colors.warningSoft,
                  border: `1px solid ${colors.warningBorder}`,
                  color: colors.warningText,
                  fontSize: 12,
                  lineHeight: '17px',
                  marginBottom: 10,
                }}
              >
                ⚠️ Attention : cette entreprise possède {entPointeuses.length} pointeuses. En gardant &laquo; Toute l&apos;entreprise &raquo;, l&apos;historique des anciennes pointeuses sera aussi effacé. Sélectionnez uniquement la nouvelle pointeuse (ou une date) pour les préserver.
              </div>
            )}

            {selectedResetPointeuse && (
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 8,
                  backgroundColor: colors.successSoft,
                  border: `1px solid ${colors.successBorder}`,
                  color: colors.successText,
                  fontSize: 12,
                  lineHeight: '17px',
                  marginBottom: 10,
                }}
              >
                ✓ Seuls les pointages/logs de <strong>{selectedResetPointeuse.nom || selectedResetSerial}</strong>{selectedResetSerial ? ` (${selectedResetSerial})` : ''} seront supprimés. Les autres pointeuses restent intactes.
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14, fontSize: 13, color: colors.text }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input
                  type="checkbox"
                  checked={resetIncludePresences}
                  onChange={(e) => setResetIncludePresences(e.target.checked)}
                />
                <span>Effacer les présences calculées / justifications de test</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input
                  type="checkbox"
                  checked={resetIncludeLogs}
                  onChange={(e) => setResetIncludeLogs(e.target.checked)}
                />
                <span>Effacer les rejets / empreintes inconnues de test</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input
                  type="checkbox"
                  checked={resetIncludeTasks}
                  onChange={(e) => setResetIncludeTasks(e.target.checked)}
                />
                <span>Effacer les tâches locales de test enregistrées sur cet appareil</span>
              </label>
            </div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: colors.textMuted, marginBottom: 4 }}>
              Tapez REINITIALISER pour confirmer
            </label>
            <input
              className="input"
              placeholder="REINITIALISER"
              value={resetConfirmText}
              onChange={(e) => setResetConfirmText(e.target.value)}
            />
            <button
              type="button"
              className="btn"
              style={{
                backgroundColor:
                  resetConfirmText.trim().toUpperCase() === 'REINITIALISER' &&
                  (Boolean(resetTarget) || entPointeuses.length === 0)
                    ? colors.danger
                    : colors.secondary,
              }}
              onClick={handleResetPointages}
              disabled={
                resetConfirmText.trim().toUpperCase() !== 'REINITIALISER' ||
                (!resetTarget && entPointeuses.length > 0) ||
                saving
              }
            >
              {saving ? <span className="spinner-sm" /> : 'Confirmer la remise à zéro'}
            </button>
            <button
              type="button"
              onClick={() => setResetModalVisible(false)}
              style={{
                width: '100%',
                padding: 14,
                background: 'none',
                border: 'none',
                color: colors.textMuted,
                fontSize: 16,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Annuler
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
