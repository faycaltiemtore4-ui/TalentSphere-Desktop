// src/screens/ModulesScreen.js
import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  Switch,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  getModulesEntreprise,
  activerModule,
  desactiverModule,
  getEntreprises,
} from "../services/modules";
import { colors } from '../theme/colors';
import { useThemeStyles } from '../theme/useThemeStyles';

export default function ModulesScreen() {
  styles = useThemeStyles(makeStylesForTheme);

  const [entreprises, setEntreprises] = useState([]);
  const [selectedEntreprise, setSelectedEntreprise] = useState(null);
  const [modules, setModules] = useState([]);
  const [catalogue, setCatalogue] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingModules, setLoadingModules] = useState(false);
  const [token, setToken] = useState(null);

  useEffect(() => {
    const init = async () => {
      const t = await AsyncStorage.getItem("@TalentSphere:token");
      setToken(t);
      try {
        const data = await getEntreprises(t);
        setEntreprises(data);
      } catch (error) {
        Alert.alert("Erreur", "Impossible de charger les entreprises");
      } finally {
        setLoading(false);
      }
    };
    init();
  }, []);

  const chargerModules = async (entrepriseId) => {
    setSelectedEntreprise(entrepriseId);
    setLoadingModules(true);
    try {
      const data = await getModulesEntreprise(entrepriseId, token);
      setModules(data.modules_actifs);
      setCatalogue(data.catalogue);
    } catch (error) {
      Alert.alert("Erreur", "Impossible de charger les modules");
    } finally {
      setLoadingModules(false);
    }
  };

  const toggleModule = async (moduleCode, isActive) => {
    try {
      if (isActive) {
        await desactiverModule(selectedEntreprise, moduleCode, token);
        setModules(modules.filter((m) => m !== moduleCode));
      } else {
        await activerModule(selectedEntreprise, moduleCode, token);
        setModules([...modules, moduleCode]);
      }
      // Mettre à jour le catalogue localement
      setCatalogue(
        catalogue.map((m) =>
          m.code === moduleCode ? { ...m, active: !isActive } : m,
        ),
      );
    } catch (error) {
      Alert.alert("Erreur", "Impossible de modifier le module");
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  // Si aucune entreprise n'est sélectionnée, on affiche la liste
  if (!selectedEntreprise) {
    return (
      <View style={styles.container}>
        <Text style={styles.title}>Sélectionnez une entreprise</Text>
        <FlatList
          data={entreprises}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.card}
              onPress={() => chargerModules(item.id)}
            >
              <Text style={styles.cardTitle}>{item.nom}</Text>
              <Text style={styles.cardSubtitle}>
                {item.adresse || "Adresse non renseignée"}
              </Text>
            </TouchableOpacity>
          )}
          ListEmptyComponent={
            <Text style={styles.empty}>Aucune entreprise trouvée</Text>
          }
        />
      </View>
    );
  }

  // Si une entreprise est sélectionnée, on affiche ses modules
  const entrepriseNom =
    entreprises.find((e) => e.id === selectedEntreprise)?.nom || "Entreprise";

  return (
    <View style={styles.container}>
      <TouchableOpacity
        style={styles.backButton}
        onPress={() => setSelectedEntreprise(null)}
      >
        <Text style={styles.backText}>← Retour aux entreprises</Text>
      </TouchableOpacity>

      <Text style={styles.title}>Modules de {entrepriseNom}</Text>
      <Text style={styles.subtitle}>
        Activez ou désactivez les lots disponibles
      </Text>

      {loadingModules ? (
        <ActivityIndicator
          size="large"
          color={colors.primary}
          style={{ marginTop: 40 }}
        />
      ) : (
        <FlatList
          data={catalogue}
          keyExtractor={(item) => item.code}
          renderItem={({ item }) => (
            <View style={styles.moduleCard}>
              <View style={styles.moduleInfo}>
                <Text style={styles.moduleName}>{item.nom}</Text>
                <Text style={styles.moduleDesc}>{item.description}</Text>
              </View>
              <Switch
                value={item.active}
                onValueChange={() => toggleModule(item.code, item.active)}
                trackColor={{ false: colors.border, true: colors.primary }}
                thumbColor={colors.card}
              />
            </View>
          )}
          ListEmptyComponent={
            <Text style={styles.empty}>Aucun module disponible</Text>
          }
        />
      )}
    </View>
  );
}

const makeStylesForTheme = () => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background, padding: 20 },
  center: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: colors.background },
  title: {
    fontSize: 24,
    fontWeight: "bold",
    color: colors.primary,
    marginBottom: 5,
  },
  subtitle: { fontSize: 14, color: colors.textMuted, marginBottom: 20 },
  backButton: { marginBottom: 10 },
  backText: { fontSize: 16, color: colors.primary, fontWeight: "bold" },
  card: {
    backgroundColor: colors.card,
    padding: 20,
    borderRadius: 12,
    marginBottom: 10,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 2,
  },
  cardTitle: { fontSize: 18, fontWeight: "bold", color: colors.text },
  cardSubtitle: { fontSize: 14, color: colors.textMuted, marginTop: 4 },
  moduleCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.card,
    padding: 15,
    borderRadius: 12,
    marginBottom: 10,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 2,
  },
  moduleInfo: { flex: 1, marginRight: 10 },
  moduleName: { fontSize: 16, fontWeight: "bold", color: colors.text },
  moduleDesc: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  empty: { textAlign: "center", color: colors.textMuted, marginTop: 30 },
});
let styles = makeStylesForTheme();
