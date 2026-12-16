import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  Switch,
  TextInput,
  Modal,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import {
  getEntreprise,
  getSites,
  createSite,
  getModulesEntreprise,
  activerModule,
  desactiverModule,
  updateEntreprise,
  archiveEntreprise,
} from "../services/entreprises";
import { pointagesApi } from "../features/pointages/api";
import { pointeusesApi } from "../features/pointeuses/api";
import { employesApi } from "../features/employes/api";
import { entreprisesApi } from "../features/entreprises/api";
import {
  clearLocalTasksForEmployees,
  getEnterpriseRhSettings,
  saveEnterpriseRhSettings,
} from "../utils/payrollStore";
import { useAuth } from "../hooks/useAuth";
import { ROLES } from "../config/roles";
import { normalizeModuleCode, normalizeModuleList } from "../modules/registry";
import { notify, markLocalEntityMutation } from "../utils/notifyBus";
import { colors } from '../theme/colors';
import { useThemeStyles } from '../theme/useThemeStyles';

function getPointeuseSerial(p) {
  return String(p?.serial || p?.code_bios || "").trim();
}

function getPointeuseKey(p) {
  return String(p?.id ?? getPointeuseSerial(p));
}

export default function EntrepriseDetailScreen({ route, navigation }) {
  const styles = useThemeStyles(makeStylesForTheme);

  const { entrepriseId } = route.params;
  const qc = useQueryClient();
  const { token, user, refreshProfile } = useAuth();
  const isSuperAdmin = user?.role === ROLES.SUPERADMIN;
  const [entreprise, setEntreprise] = useState(null);
  const [sites, setSites] = useState([]);
  const [modules, setModules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalSiteVisible, setModalSiteVisible] = useState(false);
  const [modalEditVisible, setModalEditVisible] = useState(false);
  const [resetModalVisible, setResetModalVisible] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState("");
  const [resetIncludePresences, setResetIncludePresences] = useState(true);
  const [resetIncludeLogs, setResetIncludeLogs] = useState(true);
  const [resetIncludeTasks, setResetIncludeTasks] = useState(true);
  const [resetTarget, setResetTarget] = useState("");
  const [resetPeriodMode, setResetPeriodMode] = useState("all");
  const [resetDepuisDate, setResetDepuisDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [entPointeuses, setEntPointeuses] = useState([]);
  const [maxFingers, setMaxFingers] = useState("5");
  const [antiPassbackSec, setAntiPassbackSec] = useState("60");
  const [rhDevise, setRhDevise] = useState("FCFA");
  const [rhJourDebutPaie, setRhJourDebutPaie] = useState("1");
  const [rhSeuilHeuresSup, setRhSeuilHeuresSup] = useState("40");
  const [rhTauxHeuresSup, setRhTauxHeuresSup] = useState("1.25");
  const [nomSite, setNomSite] = useState("");
  const [adresseSite, setAdresseSite] = useState("");
  const [nomEntreprise, setNomEntreprise] = useState("");
  const [adresseEntreprise, setAdresseEntreprise] = useState("");
  const [telephoneEntreprise, setTelephoneEntreprise] = useState("");
  const [contactEntreprise, setContactEntreprise] = useState("");
  const [saving, setSaving] = useState(false);

  const chargerDonnees = useCallback(async () => {
    setLoading(true);
    try {
      const [ent, sitesData, modulesData, pointeusesData, paieCfg] = await Promise.all([
        getEntreprise(entrepriseId, token),
        getSites(entrepriseId, token),
        getModulesEntreprise(entrepriseId, token),
        pointeusesApi.list({ entreprise_id: entrepriseId }).catch(() => []),
        entreprisesApi.getPaieSettings(entrepriseId).catch(() => null),
      ]);
      const allPts = Array.isArray(pointeusesData) ? pointeusesData : [];
      const filteredPts = allPts.filter(
        (p) => p.entreprise_id == null || String(p.entreprise_id) === String(entrepriseId),
      );
      setEntreprise(ent);
      setSites(sitesData);
      setModules(modulesData.catalogue || []);
      setEntPointeuses(filteredPts);
      setResetTarget((prev) => {
        if (prev === "__ALL__") return prev;
        if (prev && filteredPts.some((p) => getPointeuseKey(p) === prev)) return prev;
        if (filteredPts.length === 1) return getPointeuseKey(filteredPts[0]);
        if (filteredPts.length === 0) return "__ALL__";
        return "";
      });
      setNomEntreprise(ent.nom || "");
      setAdresseEntreprise(ent.adresse || "");
      setTelephoneEntreprise(ent.telephone || "");
      setContactEntreprise(ent.contact || "");
      setMaxFingers(String(ent.max_fingers_per_employe ?? 5));
      setAntiPassbackSec(String(ent.anti_passback_sec ?? ent.cooldown_pointage_sec ?? 60));
      const rhCfg = await getEnterpriseRhSettings(entrepriseId, {
        ...ent,
        ...(paieCfg?.devise ? { devise: paieCfg.devise } : {}),
        ...(paieCfg?.settings_json || {}),
      });
      setRhDevise(rhCfg.devise);
      setRhJourDebutPaie(String(rhCfg.jour_debut_paie));
      setRhSeuilHeuresSup(String(rhCfg.seuil_heures_sup));
      setRhTauxHeuresSup(String(rhCfg.taux_heures_sup));
    } catch {
      Alert.alert("Erreur", "Impossible de charger les données");
    } finally {
      setLoading(false);
    }
  }, [entrepriseId, token]);

  useEffect(() => {
    chargerDonnees();
  }, [chargerDonnees]);

  const toggleModule = async (moduleCode, isActive) => {
    try {
      if (isActive) {
        await desactiverModule(entrepriseId, moduleCode, token);
      } else {
        await activerModule(entrepriseId, moduleCode, token);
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
        nature: "module",
        tone: isActive ? "warning" : "success",
        title: isActive ? "Module désactivé" : "Module activé",
        message: moduleCode,
      });
    } catch {
      Alert.alert("Erreur", "Impossible de modifier le module");
      notify({
        nature: "module",
        tone: "error",
        title: "Échec modification module",
        message: "Impossible de modifier le module",
      });
    }
  };

  const handleCreateSite = async () => {
    if (!nomSite.trim())
      return Alert.alert("Erreur", "Le nom du site est requis");
    setSaving(true);
    try {
      const created = await createSite(
        {
          entreprise_id: entrepriseId,
          nom: nomSite,
          adresse: adresseSite,
        },
        token,
      );
      const createdName = nomSite.trim();
      markLocalEntityMutation("site", created?.id);
      notify({
        nature: "site",
        tone: "success",
        title: "Site créé avec succès",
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
      setNomSite("");
      setAdresseSite("");
      await chargerDonnees();
    } catch (error) {
      const msg = error.response?.data?.error || "Erreur de création";
      Alert.alert("Erreur", msg);
      notify({
        nature: "site",
        tone: "error",
        title: "Échec création site",
        message: msg,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateEntreprise = async () => {
    setSaving(true);
    try {
      await updateEntreprise(
        entrepriseId,
        {
          nom: nomEntreprise,
          adresse: adresseEntreprise,
          telephone: telephoneEntreprise,
          contact: contactEntreprise,
        },
        token,
      );
      markLocalEntityMutation("entreprise", entrepriseId);
      notify({
        nature: "entreprise",
        tone: "success",
        title: "Entreprise mise à jour",
        message: nomEntreprise.trim(),
      });
      qc.invalidateQueries({ queryKey: ['entreprises'] });
      setModalEditVisible(false);
      await chargerDonnees();
    } catch (error) {
      const msg = error.response?.data?.error || "Erreur de mise à jour";
      Alert.alert("Erreur", msg);
      notify({
        nature: "entreprise",
        tone: "error",
        title: "Échec mise à jour entreprise",
        message: msg,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = () => {
    Alert.alert(
      "Archiver l'entreprise",
      `Voulez-vous vraiment archiver "${entreprise.nom}" ? Elle ne sera plus visible dans la liste.`,
      [
        { text: "Annuler", style: "cancel" },
        {
          text: "Archiver",
          style: "destructive",
          onPress: async () => {
            try {
              await archiveEntreprise(entrepriseId, token);
              qc.invalidateQueries({ queryKey: ['entreprises'] });
              markLocalEntityMutation("entreprise", entrepriseId);
              notify({
                nature: "entreprise",
                tone: "warning",
                title: "Entreprise archivée",
                message: entreprise?.nom || "",
              });
              navigation.goBack();
            } catch {
              Alert.alert("Erreur", "Impossible d'archiver");
              notify({
                nature: "entreprise",
                tone: "error",
                title: "Échec de l'archivage",
                message: "Impossible d'archiver l'entreprise",
              });
            }
          },
        },
      ],
    );
  };

  const handleSaveBioConfig = async () => {
    const parsedMax = Math.min(10, Math.max(1, Number(maxFingers || 5)));
    const parsedCooldown = Math.max(0, Number(antiPassbackSec || 0));
    setSaving(true);
    try {
      await updateEntreprise(
        entrepriseId,
        {
          max_fingers_per_employe: parsedMax,
          anti_passback_sec: parsedCooldown,
          cooldown_pointage_sec: parsedCooldown,
        },
        token,
      );
      qc.invalidateQueries({ queryKey: ["entreprises"] });
      notify({
        nature: "entreprise",
        tone: "success",
        title: "Paramètres biométriques enregistrés",
        message: `${entreprise?.nom || ""} • Max ${parsedMax} doigts • Cooldown ${parsedCooldown}s`,
      });
      await chargerDonnees();
    } catch (error) {
      const msg = error.response?.data?.error || "Impossible de sauvegarder la config";
      Alert.alert("Erreur", msg);
      notify({
        nature: "entreprise",
        tone: "error",
        title: "Échec config biométrique",
        message: msg,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRhConfig = async () => {
    const payload = {
      devise: rhDevise.trim() || "FCFA",
      jour_debut_paie: Math.min(28, Math.max(1, Number(rhJourDebutPaie || 1))),
      seuil_heures_sup: Math.max(1, Number(rhSeuilHeuresSup || 40)),
      taux_heures_sup: Math.max(1, Number(rhTauxHeuresSup || 1.25)),
    };
    await saveEnterpriseRhSettings(entrepriseId, payload);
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
        updateEntreprise(entrepriseId, payload, token).catch(() => null),
      ]);
      qc.invalidateQueries({ queryKey: ["entreprises"] });
      qc.invalidateQueries({ queryKey: ["ent-paie-settings", entrepriseId] });
      await chargerDonnees();
    } catch {
      // Sauvegarde locale conservée en cache
    } finally {
      setSaving(false);
    }
    notify({
      nature: "entreprise",
      tone: "success",
      title: "Paramètres RH & Paie enregistrés",
      message: `${entreprise?.nom || ""} • ${payload.devise} • Cycle le ${payload.jour_debut_paie}`,
    });
  };

  const selectedResetPointeuse =
    resetTarget && resetTarget !== "__ALL__"
      ? entPointeuses.find((p) => getPointeuseKey(p) === resetTarget) || null
      : null;
  const selectedResetSerial = selectedResetPointeuse
    ? getPointeuseSerial(selectedResetPointeuse)
    : "";
  const isResetAllTargets = resetTarget === "__ALL__";

  const handleSelectResetTarget = (nextTarget) => {
    setResetTarget(nextTarget);
    setResetIncludePresences(nextTarget === "__ALL__");
  };

  const handleResetPointages = async () => {
    if (!resetTarget && entPointeuses.length > 0) {
      return Alert.alert("Erreur", "Veuillez sélectionner une pointeuse à réinitialiser");
    }
    const resolvedDepuis =
      resetPeriodMode === "today"
        ? new Date().toISOString().slice(0, 10)
        : resetPeriodMode === "custom"
          ? resetDepuisDate.trim()
          : "";
    if (resetPeriodMode === "custom" && !/^\d{4}-\d{2}-\d{2}$/.test(resolvedDepuis)) {
      return Alert.alert("Erreur", "Format de date attendu : AAAA-MM-JJ");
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
            statut: "tous",
            limit: 500,
          });
          await clearLocalTasksForEmployees(
            (entEmps || []).map((em) => em.id),
            resolvedDepuis,
          );
        } catch {
          // ignore local cleanup errors
        }
      }
      qc.invalidateQueries({ queryKey: ["pointages"] });
      qc.invalidateQueries({ queryKey: ["presences"] });
      qc.invalidateQueries({ queryKey: ["admin-stats"] });
      qc.invalidateQueries({ queryKey: ["admin-logs"] });
      qc.invalidateQueries({ queryKey: ["entreprises"] });
      setResetModalVisible(false);
      setResetConfirmText("");
      const scopeDesc = selectedResetPointeuse
        ? `Pointeuse ${selectedResetPointeuse.nom || selectedResetSerial}${resolvedDepuis ? ` depuis ${resolvedDepuis}` : ""}`
        : resolvedDepuis
          ? `Depuis ${resolvedDepuis}`
          : "Toute l'entreprise";
      const msg = res?.message || `Pointages de test remis à zéro (${scopeDesc}).`;
      notify({
        nature: "entreprise",
        tone: "warning",
        title: selectedResetPointeuse ? "Pointeuse réinitialisée (tests)" : "Entreprise remise à zéro (tests)",
        message: `${entreprise?.nom || ""} • ${msg}`,
      });
      await chargerDonnees();
    } catch (error) {
      const msg = error.message || "Impossible de réinitialiser les pointages";
      Alert.alert("Erreur", msg);
      notify({
        nature: "entreprise",
        tone: "error",
        title: "Échec de réinitialisation",
        message: msg,
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ paddingBottom: 36 }}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.title}>{entreprise.nom}</Text>
      {entreprise.adresse && (
        <Text style={styles.subtitle}>{entreprise.adresse}</Text>
      )}
      {entreprise.telephone && (
        <Text style={styles.info}>📞 {entreprise.telephone}</Text>
      )}
      {entreprise.contact && (
        <Text style={styles.info}>✉️ {entreprise.contact}</Text>
      )}
      <Text style={styles.info}>
        📅 Créée le : {new Date(entreprise.cree_le).toLocaleDateString()}
      </Text>

      <View style={styles.statsRow}>
        <View style={styles.statCard}>
          <Text style={styles.statNumber}>{entreprise.compteurs?.sites || 0}</Text>
          <Text style={styles.statLabel}>Sites</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statNumber}>{entreprise.compteurs?.employes || 0}</Text>
          <Text style={styles.statLabel}>Employés</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statNumber}>{entreprise.compteurs?.pointeuses || 0}</Text>
          <Text style={styles.statLabel}>Pointeuses</Text>
        </View>
      </View>

      <View style={styles.actionsRow}>
        <TouchableOpacity
          style={styles.actionButton}
          onPress={() => setModalEditVisible(true)}
        >
          <Text style={styles.actionText}>✏️ Modifier</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.actionButton, { backgroundColor: colors.danger }]}
          onPress={handleArchive}
        >
          <Text style={styles.actionText}>🗑️ Archiver</Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity
        style={styles.installButton}
        onPress={() =>
          navigation.navigate("InstallationAssistant", { entrepriseId })
        }
      >
        <Text style={styles.installText}>🔧 Installer une pointeuse</Text>
      </TouchableOpacity>

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Sites ({sites.length})</Text>
        <TouchableOpacity onPress={() => setModalSiteVisible(true)}>
          <Text style={styles.addLink}>+ Ajouter</Text>
        </TouchableOpacity>
      </View>
      {sites.length === 0 ? (
        <Text style={styles.empty}>Aucun site pour cette entreprise</Text>
      ) : (
        sites.map((site) => (
          <View key={site.id} style={styles.itemCard}>
            <Text style={styles.itemName}>{site.nom}</Text>
            <Text style={styles.itemMuted}>
              {site.adresse || "Adresse non renseignée"}
            </Text>
          </View>
        ))
      )}

      <Text style={styles.sectionTitle}>Modules</Text>
      {modules.map((mod) => (
        <View key={mod.code} style={styles.moduleCard}>
          <View style={styles.moduleInfo}>
            <Text style={styles.moduleName}>{mod.nom}</Text>
            <Text style={styles.moduleDesc}>{mod.description}</Text>
          </View>
          <Switch
            value={mod.active}
            onValueChange={() => toggleModule(mod.code, mod.active)}
            trackColor={{ false: colors.border, true: colors.primary }}
            thumbColor={colors.card}
          />
        </View>
      ))}

      <Text style={[styles.sectionTitle, { marginTop: 22 }]}>Paramètres RH &amp; Paie</Text>
      <View style={styles.bioCard}>
        <Text style={styles.bioLabel}>Devise par défaut</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
          {["FCFA", "EUR", "USD", "MAD", "GNF"].map((dev) => (
            <TouchableOpacity
              key={dev}
              style={[styles.chip, rhDevise === dev && styles.chipActive]}
              onPress={() => setRhDevise(dev)}
            >
              <Text style={[styles.chipText, rhDevise === dev && styles.chipTextActive]}>{dev}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <Text style={styles.bioLabel}>Début du cycle de paie</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
          {[
            ["1", "1er du mois"],
            ["15", "15 du mois"],
            ["20", "20 du mois"],
            ["25", "25 du mois"],
            ["26", "26 du mois"],
          ].map(([dayVal, lbl]) => (
            <TouchableOpacity
              key={dayVal}
              style={[styles.chip, rhJourDebutPaie === dayVal && styles.chipActive]}
              onPress={() => setRhJourDebutPaie(dayVal)}
            >
              <Text style={[styles.chipText, rhJourDebutPaie === dayVal && styles.chipTextActive]}>
                {lbl}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <Text style={styles.bioLabel}>Seuil hebdomadaire (h) &amp; Majoration heures sup.</Text>
        <TextInput
          style={styles.input}
          keyboardType="numeric"
          placeholder="Seuil hebdo (ex: 40)"
          placeholderTextColor={colors.textMuted}
          value={rhSeuilHeuresSup}
          onChangeText={setRhSeuilHeuresSup}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
          {[
            ["1", "×1 (Normal)"],
            ["1.15", "+15% (×1,15)"],
            ["1.25", "+25% (×1,25)"],
            ["1.35", "+35% (×1,35)"],
            ["1.5", "+50% (×1,5)"],
            ["2", "+100% (×2)"],
          ].map(([rate, lbl]) => (
            <TouchableOpacity
              key={rate}
              style={[styles.chip, rhTauxHeuresSup === rate && styles.chipActive]}
              onPress={() => setRhTauxHeuresSup(rate)}
            >
              <Text style={[styles.chipText, rhTauxHeuresSup === rate && styles.chipTextActive]}>
                {lbl}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <TouchableOpacity
          style={styles.saveButton}
          onPress={handleSaveRhConfig}
          disabled={saving}
        >
          {saving ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.saveButtonText}>Enregistrer les paramètres RH</Text>
          )}
        </TouchableOpacity>
      </View>

      {isSuperAdmin && (
        <>
          <Text style={styles.sectionTitle}>Règles biométriques (Super Admin)</Text>
          <View style={styles.bioCard}>
            <Text style={styles.bioLabel}>Empreintes max par employé (1 à 10)</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
              {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => (
                <TouchableOpacity
                  key={n}
                  style={[styles.chip, maxFingers === String(n) && styles.chipActive]}
                  onPress={() => setMaxFingers(String(n))}
                >
                  <Text style={[styles.chipText, maxFingers === String(n) && styles.chipTextActive]}>
                    {n} doigt{n > 1 ? "s" : ""}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <Text style={styles.bioLabel}>Anti-double pointage (délai minimum)</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
              {[
                ["0", "0s (Off)"],
                ["30", "30s"],
                ["60", "1 min"],
                ["120", "2 min"],
                ["300", "5 min"],
              ].map(([sec, lbl]) => (
                <TouchableOpacity
                  key={sec}
                  style={[styles.chip, antiPassbackSec === sec && styles.chipActive]}
                  onPress={() => setAntiPassbackSec(sec)}
                >
                  <Text style={[styles.chipText, antiPassbackSec === sec && styles.chipTextActive]}>
                    {lbl}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <TouchableOpacity
              style={styles.saveButton}
              onPress={handleSaveBioConfig}
              disabled={saving}
            >
              {saving ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.saveButtonText}>Enregistrer les règles biométriques</Text>
              )}
            </TouchableOpacity>
          </View>

          <View style={styles.dangerBox}>
            <Text style={styles.dangerTitle}>Fin des tests — Réinitialiser les pointages</Text>
            <Text style={styles.dangerDesc}>
              Sélectionnez la pointeuse dont vous voulez supprimer les pointages de test afin de préserver les pointeuses déjà en production. Sites, employés, horaires et empreintes restent intacts.
            </Text>

            {entPointeuses.length > 0 && (
              <View style={{ marginBottom: 10 }}>
                <Text style={[styles.bioLabel, { color: colors.dangerText }]}>
                  1. Choisissez la pointeuse à réinitialiser ({entPointeuses.length}) :
                </Text>
                {entPointeuses.map((p) => {
                  const key = getPointeuseKey(p);
                  const serial = getPointeuseSerial(p);
                  const active = resetTarget === key;
                  return (
                    <TouchableOpacity
                      key={key}
                      style={[
                        styles.targetOptionCard,
                        active && styles.targetOptionCardActive,
                      ]}
                      onPress={() => handleSelectResetTarget(key)}
                    >
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.targetOptionTitle}>
                          {p.nom || serial || "Pointeuse"}
                        </Text>
                        <Text style={styles.targetOptionSub}>
                          {[serial || null, p.site_nom || null, p.departement_nom || null]
                            .filter(Boolean)
                            .join(" • ")}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.radioDot,
                          active && styles.radioDotActive,
                        ]}
                      />
                    </TouchableOpacity>
                  );
                })}
                {entPointeuses.length > 1 && (
                  <TouchableOpacity
                    style={[
                      styles.targetOptionCard,
                      isResetAllTargets && styles.targetOptionCardDanger,
                    ]}
                    onPress={() => handleSelectResetTarget("__ALL__")}
                  >
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[styles.targetOptionTitle, { color: colors.dangerText }]}>
                        ⚠️ Toute l&apos;entreprise (toutes les pointeuses)
                      </Text>
                      <Text style={styles.targetOptionSub}>
                        Efface aussi les anciennes pointeuses si aucune date n&apos;est choisie
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.radioDot,
                        isResetAllTargets && { borderColor: colors.danger, backgroundColor: colors.danger },
                      ]}
                    />
                  </TouchableOpacity>
                )}
              </View>
            )}

            <TouchableOpacity
              disabled={!resetTarget && entPointeuses.length > 0}
              style={[
                styles.saveButton,
                {
                  backgroundColor:
                    !resetTarget && entPointeuses.length > 0 ? colors.border : colors.danger,
                  marginTop: 4,
                },
              ]}
              onPress={() => {
                setResetConfirmText("");
                setResetPeriodMode("all");
                setResetDepuisDate(new Date().toISOString().slice(0, 10));
                setResetIncludePresences(resetTarget === "__ALL__" || entPointeuses.length === 0);
                setResetModalVisible(true);
              }}
            >
              <Text style={[styles.saveButtonText, { textAlign: "center" }]}>
                {!resetTarget && entPointeuses.length > 0
                  ? "Sélectionnez d'abord une pointeuse ci-dessus"
                  : selectedResetPointeuse
                    ? `Supprimer les tests de : ${selectedResetPointeuse.nom || selectedResetSerial}`
                    : "⚠️ Réinitialiser toute l'entreprise"}
              </Text>
            </TouchableOpacity>
          </View>
        </>
      )}

      <Modal
        visible={modalSiteVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setModalSiteVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalContainer}
        >
          <View style={styles.modalContent}>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: 12 }}
            >
              <Text style={styles.modalTitle}>Nouveau Site</Text>
              <TextInput
                style={styles.input}
                placeholder="Nom du site *"
                placeholderTextColor={colors.textMuted}
                value={nomSite}
                onChangeText={setNomSite}
              />
              <TextInput
                style={styles.input}
                placeholder="Adresse"
                placeholderTextColor={colors.textMuted}
                value={adresseSite}
                onChangeText={setAdresseSite}
              />
              <TouchableOpacity
                style={styles.saveButton}
                onPress={handleCreateSite}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.saveButtonText}>Créer</Text>
                )}
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => setModalSiteVisible(false)}
              >
                <Text style={styles.cancelButtonText}>Annuler</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal
        visible={modalEditVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setModalEditVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalContainer}
        >
          <View style={styles.modalContent}>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: 12 }}
            >
              <Text style={styles.modalTitle}>Modifier l&apos;entreprise</Text>
              <TextInput
                style={styles.input}
                placeholder="Nom"
                placeholderTextColor={colors.textMuted}
                value={nomEntreprise}
                onChangeText={setNomEntreprise}
              />
              <TextInput
                style={styles.input}
                placeholder="Adresse"
                placeholderTextColor={colors.textMuted}
                value={adresseEntreprise}
                onChangeText={setAdresseEntreprise}
              />
              <TextInput
                style={styles.input}
                placeholder="Téléphone"
                placeholderTextColor={colors.textMuted}
                value={telephoneEntreprise}
                onChangeText={setTelephoneEntreprise}
              />
              <TextInput
                style={styles.input}
                placeholder="Contact"
                placeholderTextColor={colors.textMuted}
                value={contactEntreprise}
                onChangeText={setContactEntreprise}
              />
              <TouchableOpacity
                style={styles.saveButton}
                onPress={handleUpdateEntreprise}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.saveButtonText}>Enregistrer</Text>
                )}
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => setModalEditVisible(false)}
              >
                <Text style={styles.cancelButtonText}>Annuler</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal
        visible={resetModalVisible && isSuperAdmin}
        animationType="slide"
        transparent
        onRequestClose={() => setResetModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalContainer}
        >
          <View style={styles.modalContent}>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: 12 }}
            >
              <Text style={[styles.modalTitle, { color: colors.danger }]}>
                Réinitialiser les pointages de test
              </Text>
              <Text style={{ fontSize: 13, color: colors.textMuted, marginBottom: 12, lineHeight: 19 }}>
                Entreprise : {entreprise?.nom}. Les sites, départements, employés, horaires, pointeuses BIOS et empreintes enrôlées seront conservés.
              </Text>

              <Text style={styles.bioLabel}>Pointeuse ciblée</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
                {entPointeuses.map((p) => {
                  const key = getPointeuseKey(p);
                  const serial = getPointeuseSerial(p);
                  const active = resetTarget === key;
                  return (
                    <TouchableOpacity
                      key={key}
                      style={[styles.chip, active && styles.chipActive]}
                      onPress={() => handleSelectResetTarget(key)}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {p.nom || serial}{serial ? ` (${serial})` : ""}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
                <TouchableOpacity
                  style={[
                    styles.chip,
                    isResetAllTargets && { backgroundColor: colors.danger, borderColor: colors.danger },
                  ]}
                  onPress={() => handleSelectResetTarget("__ALL__")}
                >
                  <Text style={[styles.chipText, isResetAllTargets && styles.chipTextActive]}>
                    ⚠️ Toute l&apos;entreprise ({entPointeuses.length})
                  </Text>
                </TouchableOpacity>
              </ScrollView>

              <Text style={styles.bioLabel}>Période à effacer</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
                {[
                  ["all", "Tout l'historique"],
                  ["today", "Aujourd'hui"],
                  ["custom", "À partir du..."],
                ].map(([k, lbl]) => (
                  <TouchableOpacity
                    key={k}
                    style={[styles.chip, resetPeriodMode === k && styles.chipActive]}
                    onPress={() => setResetPeriodMode(k)}
                  >
                    <Text style={[styles.chipText, resetPeriodMode === k && styles.chipTextActive]}>
                      {lbl}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              {resetPeriodMode === "custom" && (
                <TextInput
                  style={styles.input}
                  placeholder="Date début (AAAA-MM-JJ)"
                  placeholderTextColor={colors.textMuted}
                  value={resetDepuisDate}
                  onChangeText={setResetDepuisDate}
                />
              )}

              {entPointeuses.length > 1 && isResetAllTargets && resetPeriodMode === "all" && (
                <View style={styles.warnNoticeBox}>
                  <Text style={styles.warnNoticeText}>
                    ⚠️ Cette entreprise a {entPointeuses.length} pointeuses. En laissant « Toute l&apos;entreprise », les anciennes pointeuses seront aussi effacées. Sélectionnez uniquement la nouvelle pointeuse pour les préserver.
                  </Text>
                </View>
              )}

              {!!selectedResetPointeuse && (
                <View style={styles.safeNoticeBox}>
                  <Text style={styles.safeNoticeText}>
                    ✓ Seuls les pointages/logs de {selectedResetPointeuse.nom || selectedResetSerial}{selectedResetSerial ? ` (${selectedResetSerial})` : ""} seront effacés. Les autres pointeuses restent intactes.
                  </Text>
                </View>
              )}

              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Effacer les présences calculées / justifications</Text>
                <Switch
                  value={resetIncludePresences}
                  onValueChange={setResetIncludePresences}
                  trackColor={{ false: colors.border, true: colors.primary }}
                  thumbColor={colors.card}
                />
              </View>
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Effacer les rejets / empreintes inconnues</Text>
                <Switch
                  value={resetIncludeLogs}
                  onValueChange={setResetIncludeLogs}
                  trackColor={{ false: colors.border, true: colors.primary }}
                  thumbColor={colors.card}
                />
              </View>
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Effacer les tâches locales de test</Text>
                <Switch
                  value={resetIncludeTasks}
                  onValueChange={setResetIncludeTasks}
                  trackColor={{ false: colors.border, true: colors.primary }}
                  thumbColor={colors.card}
                />
              </View>
              <Text style={{ fontSize: 12, fontWeight: "700", color: colors.textMuted, marginTop: 8, marginBottom: 4 }}>
                Tapez REINITIALISER pour confirmer
              </Text>
              <TextInput
                style={styles.input}
                placeholder="REINITIALISER"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="characters"
                value={resetConfirmText}
                onChangeText={setResetConfirmText}
              />
              <TouchableOpacity
                style={[
                  styles.saveButton,
                  {
                    backgroundColor:
                      resetConfirmText.trim().toUpperCase() === "REINITIALISER" &&
                      (Boolean(resetTarget) || entPointeuses.length === 0)
                        ? colors.danger
                        : colors.border,
                  },
                ]}
                onPress={handleResetPointages}
                disabled={
                  resetConfirmText.trim().toUpperCase() !== "REINITIALISER" ||
                  (!resetTarget && entPointeuses.length > 0) ||
                  saving
                }
              >
                {saving ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.saveButtonText}>Confirmer la remise à zéro</Text>
                )}
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => setResetModalVisible(false)}
              >
                <Text style={styles.cancelButtonText}>Annuler</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </ScrollView>
  );
}

const makeStylesForTheme = () => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background, padding: 20 },
  center: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: colors.background },
  title: { fontSize: 26, fontWeight: "bold", color: colors.primary },
  subtitle: { fontSize: 14, color: colors.textMuted, marginTop: 4 },
  info: { fontSize: 14, color: colors.textMuted, marginTop: 4 },
  statsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginVertical: 20,
  },
  statCard: {
    alignItems: "center",
    backgroundColor: colors.card,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    flexBasis: "29%",
    flexGrow: 1,
    minWidth: 88,
  },
  statNumber: { fontSize: 22, fontWeight: "bold", color: colors.primary },
  statLabel: { fontSize: 12, color: colors.textMuted, textAlign: "center" },
  actionsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginBottom: 15,
  },
  actionButton: {
    backgroundColor: colors.primary,
    padding: 12,
    borderRadius: 8,
    flex: 1,
    minWidth: 130,
    minHeight: 44,
    justifyContent: "center",
  },
  actionText: { color: "#fff", textAlign: "center", fontWeight: "bold" },
  installButton: {
    backgroundColor: colors.success,
    padding: 15,
    borderRadius: 8,
    alignItems: "center",
    marginBottom: 20,
  },
  installText: { color: "#fff", fontSize: 16, fontWeight: "bold", textAlign: "center" },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
    marginTop: 20,
    marginBottom: 10,
  },
  sectionTitle: { flex: 1, minWidth: 0, fontSize: 18, fontWeight: "bold", color: colors.text },
  addLink: { fontSize: 14, color: colors.primary, fontWeight: "bold", flexShrink: 0 },
  itemCard: { backgroundColor: colors.card, padding: 15, borderRadius: 8, marginBottom: 8, borderWidth: 1, borderColor: colors.border },
  itemName: { fontSize: 16, fontWeight: "600", color: colors.text },
  itemMuted: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  moduleCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    backgroundColor: colors.card,
    padding: 15,
    borderRadius: 8,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  moduleInfo: { flex: 1, minWidth: 0 },
  moduleName: { fontSize: 16, fontWeight: "600", color: colors.text },
  moduleDesc: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  empty: { textAlign: "center", color: colors.textMuted, marginTop: 10, marginBottom: 20 },
  modalContainer: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.5)" },
  modalContent: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: Platform.OS === "android" ? 28 : 20,
    maxHeight: "90%",
  },
  modalTitle: {
    fontSize: 22,
    fontWeight: "bold",
    color: colors.primary,
    marginBottom: 20,
    textAlign: "center",
  },
  input: {
    backgroundColor: colors.surfaceMuted,
    color: colors.text,
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 10,
  },
  saveButton: {
    backgroundColor: colors.primary,
    padding: 15,
    borderRadius: 8,
    alignItems: "center",
    marginTop: 10,
  },
  saveButtonText: { color: "#fff", fontSize: 16, fontWeight: "bold" },
  cancelButton: { padding: 15, alignItems: "center" },
  cancelButtonText: { color: colors.danger, fontSize: 16, fontWeight: "bold" },
  bioCard: {
    backgroundColor: colors.card,
    padding: 15,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 14,
    marginTop: 8,
  },
  bioLabel: { fontSize: 13, fontWeight: "700", color: colors.text, marginBottom: 6 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    marginRight: 6,
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 12, fontWeight: "600", color: colors.text },
  chipTextActive: { color: "#fff" },
  dangerBox: {
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    borderRadius: 10,
    padding: 15,
    marginTop: 6,
  },
  dangerTitle: { fontSize: 16, fontWeight: "bold", color: colors.dangerText, marginBottom: 6 },
  dangerDesc: { fontSize: 13, color: colors.dangerText, lineHeight: 19, marginBottom: 10 },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingVertical: 6,
  },
  switchLabel: { flex: 1, minWidth: 0, fontSize: 13, color: colors.text },
  warnNoticeBox: {
    padding: 10,
    borderRadius: 8,
    backgroundColor: colors.warningSoft,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    marginBottom: 10,
  },
  warnNoticeText: { fontSize: 12, color: colors.warningText, lineHeight: 17 },
  safeNoticeBox: {
    padding: 10,
    borderRadius: 8,
    backgroundColor: colors.successSoft,
    borderWidth: 1,
    borderColor: colors.successBorder,
    marginBottom: 10,
  },
  safeNoticeText: { fontSize: 12, color: colors.successText, lineHeight: 17, fontWeight: "600" },
  targetOptionCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.dangerBorder,
    borderRadius: 8,
    padding: 10,
    marginBottom: 6,
  },
  targetOptionCardActive: { borderColor: colors.primary, backgroundColor: colors.accentSurface },
  targetOptionCardDanger: { borderColor: colors.danger, backgroundColor: colors.dangerSoft },
  targetOptionTitle: { fontSize: 14, fontWeight: "700", color: colors.text },
  targetOptionSub: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  radioDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: colors.textMuted,
    flexShrink: 0,
  },
  radioDotActive: { borderColor: colors.primary, backgroundColor: colors.primary },
});
