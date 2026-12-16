import React, { useEffect, useRef } from "react";
import { Alert, AppState, Platform } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import * as Updates from "expo-updates";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "../context/AuthContext";
import { ThemeProvider } from "../context/ThemeContext";
import { I18nProvider } from "../context/I18nContext";

const queryClient = new QueryClient();

export default function AppProviders({ children }) {
  const checkingRef = useRef(false);
  const promptedRef = useRef(false);

  useEffect(() => {
    let active = true;

    async function checkOtaUpdate() {
      if (checkingRef.current || promptedRef.current) return;
      try {
        if (__DEV__ || Platform.OS === "web" || !Updates?.isEnabled) return;
        checkingRef.current = true;
        const check = await Updates.checkForUpdateAsync();
        if (!active || !check?.isAvailable) return;
        const result = await Updates.fetchUpdateAsync();
        if (!active || !result?.isNew) return;
        promptedRef.current = true;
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
      } finally {
        checkingRef.current = false;
      }
    }

    checkOtaUpdate();

    const appStateSub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        checkOtaUpdate();
      }
    });

    const netUnsub = NetInfo.addEventListener((state) => {
      if (state.isConnected && state.isInternetReachable !== false) {
        checkOtaUpdate();
      }
    });

    return () => {
      active = false;
      appStateSub?.remove?.();
      netUnsub?.();
    };
  }, []);

  return (
    <I18nProvider>
      <ThemeProvider>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>{children}</AuthProvider>
        </QueryClientProvider>
      </ThemeProvider>
    </I18nProvider>
  );
}
