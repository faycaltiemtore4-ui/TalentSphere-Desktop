// src/screens/HomeScreen.js
import React, { useEffect, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, Alert } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import api from "../services/api";
import { colors } from "../theme/colors";
import { useThemeStyles } from '../theme/useThemeStyles';

export default function HomeScreen({ setIsAuthenticated, navigation }) {
  const styles = useThemeStyles(makeStylesForTheme);

  const [user, setUser] = useState(null);

  useEffect(() => {
    const loadUser = async () => {
      try {
        const userStr = await AsyncStorage.getItem("@TalentSphere:user");
        if (userStr) setUser(JSON.parse(userStr));
      } catch {
        setUser(null);
      }
    };
    loadUser();
  }, []);

  const handleLogout = async () => {
    await AsyncStorage.removeItem("@TalentSphere:token");
    await AsyncStorage.removeItem("@TalentSphere:user");
    setIsAuthenticated(false);
  };

  const testerAPI = async () => {
    try {
      const response = await api.get("/entreprises");
      Alert.alert(
        "Succès",
        `${response.data.length} entreprise(s) trouvée(s) !`,
      );
    } catch (error) {
      Alert.alert("Erreur", "Impossible de contacter l'API");
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Bienvenue !</Text>
      <Text style={styles.subtitle}>
        {user?.email} ({user?.role})
      </Text>

      <TouchableOpacity style={styles.button} onPress={testerAPI}>
        <Text style={styles.buttonText}>Tester la connexion API</Text>
      </TouchableOpacity>

      {/* Bouton pour accéder aux entreprises */}
      <TouchableOpacity
        style={[styles.button, { marginTop: 10 }]}
        onPress={() => navigation.navigate("Entreprises")}
      >
        <Text style={styles.buttonText}>🏢 Gérer les entreprises</Text>
      </TouchableOpacity>

      {/* Bouton pour accéder aux modules */}
      <TouchableOpacity
        style={[styles.button, { marginTop: 10 }]}
        onPress={() => navigation.navigate("Modules")}
      >
        <Text style={styles.buttonText}>🧩 Gérer les modules</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={[styles.button, { backgroundColor: colors.danger, marginTop: 10 }]}
        onPress={handleLogout}
      >
        <Text style={styles.buttonText}>Se déconnecter</Text>
      </TouchableOpacity>
    </View>
  );
}

const makeStylesForTheme = () => StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    padding: 20,
    backgroundColor: colors.background,
  },
  title: {
    fontSize: 28,
    fontWeight: "bold",
    color: colors.primary,
    textAlign: "center",
  },
  subtitle: {
    fontSize: 16,
    color: colors.textMuted,
    textAlign: "center",
    marginBottom: 40,
  },
  button: {
    backgroundColor: colors.primary,
    padding: 15,
    borderRadius: 8,
    alignItems: "center",
  },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "bold" },
});
