import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  Alert,
  ActivityIndicator,
  Modal,
  Share,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import api from "../services/api";
import { getEntreprises, getSites, createSite } from "../services/entreprises";
import { useAuth } from "../hooks/useAuth";
import { ROLES } from "../config/roles";
import { useScope } from "../context/ScopeContext";
import SearchableEnterpriseSelect from "../components/ui/SearchableEnterpriseSelect";
import InstallationPvModal from "../components/InstallationPvModal";
import { notify, markLocalEntityMutation } from "../utils/notifyBus";
import { colors } from '../theme/colors';
import { useThemeStyles } from '../theme/useThemeStyles';

export default function InstallationAssistantScreen({ route, navigation }) {
  styles = useThemeStyles(makeStylesForTheme);

  const qc = useQueryClient();
  const { entrepriseId: initialEntrepriseId } = route.params || {};
  const { token, user } = useAuth();
  const canSignPv = user?.role === ROLES.SUPERADMIN || user?.role === ROLES.TECHNICIEN;
  const { selectedEntId, selectEntreprise } = useScope();

  const [step, setStep] = useState(1);
  const [entreprises, setEntreprises] = useState([]);
  const [selectedEntreprise, setSelectedEntreprise] = useState(
    initialEntrepriseId || null,
  );
  const [sites, setSites] = useState([]);
  const [selectedSite, setSelectedSite] = useState(null);
  const [departements, setDepartements] = useState([]);
  const [selectedDepartement, setSelectedDepartement] = useState(null);
  const [generatedCode, setGeneratedCode] = useState(null);

  const [modalSiteVisible, setModalSiteVisible] = useState(false);
  const [modalDeptVisible, setModalDeptVisible] = useState(false);
  const [nomSite, setNomSite] = useState("");
  const [adresseSite, setAdresseSite] = useState("");
  const [nomDept, setNomDept] = useState("");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pvOpen, setPvOpen] = useState(false);

  useEffect(() => {
    const init = async () => {
      try {
        const data = await getEntreprises(token);
        setEntreprises(data);
        if (initialEntrepriseId) {
          const sitesData = await getSites(initialEntrepriseId, token);
          setSites(sitesData);
          setStep(2);
        }
      } catch {
        Alert.alert("Erreur", "Impossible de charger les données");
      } finally {
        setLoading(false);
      }
    };
    init();
  }, [initialEntrepriseId, token]);

  const handleSelectEntreprise = async (id) => {
    if (!id) return;
    selectEntreprise(String(id));
    setSelectedEntreprise(id);
    setSelectedSite(null);
    setSelectedDepartement(null);
    setLoading(true);
    try {
      const sitesData = await getSites(id, token);
      setSites(sitesData);
      setStep(2);
    } catch {
      Alert.alert("Erreur", "Impossible de charger les sites");
    } finally {
      setLoading(false);
    }
  };

  const handleCreateSite = async () => {
    if (!nomSite.trim())
      return Alert.alert("Erreur", "Le nom du site est requis");
    setSaving(true);
    try {
      const created = await createSite(
        {
          entreprise_id: selectedEntreprise,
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
      const sitesData = await getSites(selectedEntreprise, token);
      setSites(sitesData);
      qc.invalidateQueries({ queryKey: ["sites-org"] });
      qc.invalidateQueries({ queryKey: ["scope-sites"] });
      qc.invalidateQueries({ queryKey: ["eq-sites"] });
      qc.invalidateQueries({ queryKey: ["emp-form-sites"] });
      qc.invalidateQueries({ queryKey: ["entreprises"] });
      setModalSiteVisible(false);
      setNomSite("");
      setAdresseSite("");
    } catch {
      Alert.alert("Erreur", "Impossible de créer le site");
      notify({
        nature: "site",
        tone: "error",
        title: "Échec création site",
        message: "Impossible de créer le site",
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
      const response = await api.get(`/departements?site_id=${siteId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setDepartements(response.data);
      setStep(3);
    } catch {
      Alert.alert("Erreur", "Impossible de charger les départements");
    } finally {
      setLoading(false);
    }
  };

  const handleCreateDept = async () => {
    if (!nomDept.trim())
      return Alert.alert("Erreur", "Le nom du département est requis");
    setSaving(true);
    try {
      const createdRes = await api.post(
        "/departements",
        { site_id: selectedSite, nom: nomDept },
        { headers: { Authorization: `Bearer ${token}` } },
      );
      const createdName = nomDept.trim();
      markLocalEntityMutation("departement", createdRes?.data?.id);
      notify({
        nature: "departement",
        tone: "success",
        title: "Département créé avec succès",
        message: createdName,
      });
      const response = await api.get(`/departements?site_id=${selectedSite}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setDepartements(response.data);
      qc.invalidateQueries({ queryKey: ["depts-org"] });
      qc.invalidateQueries({ queryKey: ["scope-depts"] });
      qc.invalidateQueries({ queryKey: ["eq-depts"] });
      qc.invalidateQueries({ queryKey: ["emp-form-depts"] });
      setModalDeptVisible(false);
      setNomDept("");
    } catch {
      Alert.alert("Erreur", "Impossible de créer le département");
      notify({
        nature: "departement",
        tone: "error",
        title: "Échec création département",
        message: "Impossible de créer le département",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateCode = async (deptId = null) => {
    setSelectedDepartement(deptId);
    setLoading(true);
    try {
      const response = await api.post(
        "/pointeuses",
        {
          site_id: selectedSite,
          ...(deptId ? { departement_id: deptId } : {}),
          nom: "Pointeuse",
        },
        { headers: { Authorization: `Bearer ${token}` } },
      );
      setGeneratedCode(response.data);
      qc.invalidateQueries({ queryKey: ["pointeuses"] });
      qc.invalidateQueries({ queryKey: ["org-pointeuses"] });
      qc.invalidateQueries({ queryKey: ["pointeuses-for-enrol"] });
      qc.invalidateQueries({ queryKey: ["modules-all-pointeuses"] });
      qc.invalidateQueries({ queryKey: ["entreprises"] });
      markLocalEntityMutation("equipement", response.data?.id);
      notify({
        nature: "equipement",
        tone: "success",
        title: "Pointeuse générée",
        message: response.data?.serial ? `BIOS ${response.data.serial}` : "Code généré",
      });
      setStep(4);
    } catch (error) {
      const msg = error.response?.data?.error || "Impossible de générer le code";
      Alert.alert("Erreur", msg);
      notify({
        nature: "equipement",
        tone: "error",
        title: "Échec génération pointeuse",
        message: msg,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!generatedCode?.serial) return;
    try {
      await Clipboard.setStringAsync(generatedCode.serial);
      notify({
        nature: "equipement",
        tone: "info",
        title: "Code BIOS copié",
        message: generatedCode.serial,
      });
    } catch {
      await Share.share({ message: generatedCode.serial });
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
      {canSignPv && (
        <View style={{ alignItems: "flex-end", marginBottom: 12 }}>
          <TouchableOpacity
            onPress={() => setPvOpen(true)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: colors.primary,
              backgroundColor: colors.accentSurface,
            }}
          >
            <Ionicons name="clipboard-outline" size={16} color={colors.primary} />
            <Text style={{ fontSize: 13, fontWeight: "700", color: colors.primary }}>
              PV & Recette client (Gérant)
            </Text>
          </TouchableOpacity>
        </View>
      )}

      <View style={styles.breadcrumb}>
        {[1, 2, 3, 4].map((s) => (
          <View
            key={s}
            style={[styles.stepCircle, step >= s && styles.stepCircleActive]}
          >
            <Text style={[styles.stepText, step >= s && styles.stepTextActive]}>
              {s}
            </Text>
          </View>
        ))}
      </View>

      {step === 1 && (
        <View>
          <Text style={styles.title}>1. Choisir l&apos;entreprise</Text>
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
            <TouchableOpacity
              key={ent.id}
              style={[
                styles.card,
                String(selectedEntreprise || selectedEntId) === String(ent.id) && styles.cardSelected,
              ]}
              onPress={() => handleSelectEntreprise(ent.id)}
            >
              <Text style={styles.cardTitle}>{ent.nom}</Text>
              <Text style={styles.cardSubtitle}>
                {ent.adresse || "Adresse non renseignée"}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {step === 2 && (
        <View>
          <TouchableOpacity onPress={() => setStep(1)} style={styles.backButton}>
            <Text style={styles.backText}>← Retour</Text>
          </TouchableOpacity>
          <Text style={styles.title}>2. Choisir le site</Text>
          {sites.map((site) => (
            <TouchableOpacity
              key={site.id}
              style={[
                styles.card,
                selectedSite === site.id && styles.cardSelected,
              ]}
              onPress={() => handleSelectSite(site.id)}
            >
              <Text style={styles.cardTitle}>{site.nom}</Text>
              <Text style={styles.cardSubtitle}>
                {site.adresse || "Adresse non renseignée"}
              </Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity
            style={styles.addButton}
            onPress={() => setModalSiteVisible(true)}
          >
            <Text style={styles.addButtonText}>+ Créer un site</Text>
          </TouchableOpacity>
        </View>
      )}

      {step === 3 && (
        <View>
          <TouchableOpacity onPress={() => setStep(2)} style={styles.backButton}>
            <Text style={styles.backText}>← Retour</Text>
          </TouchableOpacity>
          <Text style={styles.title}>3. Département (facultatif)</Text>
          <Text style={styles.hintSub}>
            Une pointeuse est rattachée au site. Vous pouvez générer le code BIOS directement pour le site entier ou choisir un département.
          </Text>
          <TouchableOpacity
            style={[styles.copyButton, { marginBottom: 12 }]}
            onPress={() => handleGenerateCode(null)}
          >
            <Text style={styles.copyButtonText}>⚡ Générer pour le site (sans département)</Text>
          </TouchableOpacity>
          {departements.map((dept) => (
            <TouchableOpacity
              key={dept.id}
              style={[
                styles.card,
                selectedDepartement === dept.id && styles.cardSelected,
              ]}
              onPress={() => handleGenerateCode(dept.id)}
            >
              <Text style={styles.cardTitle}>{dept.nom}</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity
            style={styles.addButton}
            onPress={() => setModalDeptVisible(true)}
          >
            <Text style={styles.addButtonText}>+ Créer un département</Text>
          </TouchableOpacity>
        </View>
      )}

      {step === 4 && generatedCode && (
        <View style={styles.codeContainer}>
          <Text style={styles.title}>4. Code BIOS généré</Text>
          <Text style={styles.codeLabel}>Code de la pointeuse :</Text>
          <Text selectable style={styles.codeValue}>{generatedCode.serial}</Text>
          <TouchableOpacity style={styles.copyButton} onPress={handleCopy}>
            <Text style={styles.copyButtonText}>📋 Copier le code</Text>
          </TouchableOpacity>

          <View style={styles.instructions}>
            <Text style={styles.instructionsTitle}>Instructions :</Text>
            <Text style={styles.instructionsText}>
              1. Allumez la pointeuse.{"\n"}
              2. Connectez-vous au Wi-Fi "presense-fp".{"\n"}
              3. Ouvrez le portail sur 192.168.4.1.{"\n"}
              4. Saisissez le code BIOS : {generatedCode.serial}.{"\n"}
              5. Remplissez le Wi-Fi et l'accès MQTT.{"\n"}
              6. La pointeuse se connectera automatiquement.
            </Text>
          </View>

          {canSignPv && (
            <TouchableOpacity
              style={[styles.copyButton, { marginTop: 18 }]}
              onPress={() => setPvOpen(true)}
            >
              <Text style={styles.copyButtonText}>📝 Faire signer le PV client (Gérant)</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={[styles.doneButton, { marginTop: 12 }]}
            onPress={() => navigation.goBack()}
          >
            <Text style={styles.doneButtonText}>✅ Terminer</Text>
          </TouchableOpacity>
        </View>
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
        visible={modalDeptVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setModalDeptVisible(false)}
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
              <Text style={styles.modalTitle}>Nouveau Département</Text>
              <TextInput
                style={styles.input}
                placeholder="Nom du département *"
                placeholderTextColor={colors.textMuted}
                value={nomDept}
                onChangeText={setNomDept}
              />
              <TouchableOpacity
                style={styles.saveButton}
                onPress={handleCreateDept}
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
                onPress={() => setModalDeptVisible(false)}
              >
                <Text style={styles.cancelButtonText}>Annuler</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {canSignPv && (
        <InstallationPvModal
          visible={pvOpen}
          onClose={() => setPvOpen(false)}
          initialEntrepriseId={selectedEntreprise || selectedEntId || ""}
          initialSiteId={selectedSite || ""}
          initialSiteNom={sites.find((s) => String(s.id) === String(selectedSite))?.nom || ""}
          initialSerial={generatedCode?.serial || ""}
        />
      )}
    </ScrollView>
  );
}

const makeStylesForTheme = () => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background, padding: 20 },
  center: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: colors.background },
  breadcrumb: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-around",
    gap: 8,
    marginBottom: 20,
  },
  stepCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.border,
    justifyContent: "center",
    alignItems: "center",
  },
  stepCircleActive: { backgroundColor: colors.primary },
  stepText: { color: colors.textMuted, fontWeight: "bold" },
  stepTextActive: { color: "#fff" },
  title: { fontSize: 22, fontWeight: "bold", color: colors.primary, marginBottom: 12 },
  hintSub: { fontSize: 13, color: colors.textMuted, marginBottom: 12 },
  card: {
    backgroundColor: colors.card,
    padding: 15,
    borderRadius: 8,
    marginBottom: 8,
    borderWidth: 2,
    borderColor: colors.border,
  },
  cardSelected: { borderColor: colors.primary, backgroundColor: colors.accentSurface },
  cardTitle: { fontSize: 16, fontWeight: "600", color: colors.text },
  cardSubtitle: { fontSize: 13, color: colors.textMuted, marginTop: 4 },
  backButton: { marginBottom: 10 },
  backText: { fontSize: 16, color: colors.primary, fontWeight: "bold" },
  addButton: {
    backgroundColor: colors.success,
    padding: 15,
    borderRadius: 8,
    alignItems: "center",
    marginTop: 10,
  },
  addButtonText: { color: "#fff", fontSize: 16, fontWeight: "bold", textAlign: "center" },
  codeContainer: { backgroundColor: colors.card, padding: 20, borderRadius: 12, borderWidth: 1, borderColor: colors.border },
  codeLabel: { fontSize: 14, color: colors.textMuted, marginBottom: 10 },
  codeValue: {
    fontSize: 26,
    fontWeight: "bold",
    color: colors.primary,
    textAlign: "center",
    marginVertical: 15,
    letterSpacing: 1,
  },
  copyButton: {
    backgroundColor: colors.primary,
    padding: 15,
    borderRadius: 8,
    alignItems: "center",
  },
  copyButtonText: { color: "#fff", fontSize: 15, fontWeight: "bold", textAlign: "center" },
  instructions: { marginTop: 20, backgroundColor: colors.surfaceMuted, padding: 15, borderRadius: 8, borderWidth: 1, borderColor: colors.border },
  instructionsTitle: { fontSize: 16, fontWeight: "bold", color: colors.text, marginBottom: 10 },
  instructionsText: { fontSize: 14, color: colors.textMuted, lineHeight: 22 },
  doneButton: {
    backgroundColor: colors.success,
    padding: 15,
    borderRadius: 8,
    alignItems: "center",
    marginTop: 20,
  },
  doneButtonText: { color: "#fff", fontSize: 16, fontWeight: "bold", textAlign: "center" },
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
});
let styles = makeStylesForTheme();
