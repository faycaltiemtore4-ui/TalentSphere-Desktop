import React, { useEffect } from "react";
import { Alert, Platform } from "react-native";
import * as Updates from "expo-updates";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "../context/AuthContext";
import { ThemeProvider } from "../context/ThemeContext";

const queryClient = new QueryClient();

export default function AppProviders({ children }) {
  useEffect(() => {
    let active = true;
    async function checkOtaUpdate() {
      try {
        if (__DEV__ || Platform.OS === "web" || !Updates?.isEnabled) return;
        const check = await Updates.checkForUpdateAsync();
        if (!active || !check?.isAvailable) return;
        const result = await Updates.fetchUpdateAsync();
        if (!active || !result?.isNew) return;
        Alert.alert(
          "Mise à jour disponible",
          "Une nouvelle version de TalentSphere est prête. Voulez-vous l'appliquer maintenant ?",
          [
            { text: "Plus tard", style: "cancel" },
            {
              text: "Actualiser",
              onPress: () => {
                Updates.reloadAsync().catch(() => {});
              },
            },
          ]
        );
      } catch {
        // Ignore OTA check errors when offline or in dev client
      }
    }
    checkOtaUpdate();
    return () => {
      active = false;
    };
  }, []);

  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>{children}</AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
