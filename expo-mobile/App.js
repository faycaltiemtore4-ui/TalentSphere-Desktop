import React, { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { DarkTheme, DefaultTheme, NavigationContainer } from "@react-navigation/native";
import { StatusBar } from "expo-status-bar";
import * as Updates from "expo-updates";
import AppProviders from "./src/bootstrap/AppProviders";
import RootNavigator from "./src/bootstrap/RootNavigator";
import { useTheme } from "./src/context/ThemeContext";

function AppNavigation() {
  const { theme } = useTheme();
  return (
    <>
      <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
      <NavigationContainer theme={theme === 'dark' ? DarkTheme : DefaultTheme}>
        <RootNavigator />
      </NavigationContainer>
    </>
  );
}

export default function App() {
  const lastCheckRef = useRef(0);
  const checkingRef = useRef(false);

  useEffect(() => {
    const checkOtaUpdate = async () => {
      if (__DEV__ || !Updates.isEnabled || checkingRef.current) return;
      const now = Date.now();
      if (now - lastCheckRef.current < 60 * 1000) return;
      lastCheckRef.current = now;
      checkingRef.current = true;
      try {
        const res = await Updates.checkForUpdateAsync();
        if (res.isAvailable) {
          await Updates.fetchUpdateAsync();
          await Updates.reloadAsync();
        }
      } catch {
        // Ignore network/update check errors silently
      } finally {
        checkingRef.current = false;
      }
    };

    checkOtaUpdate();
    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        checkOtaUpdate();
      }
    });
    return () => sub?.remove?.();
  }, []);

  return (
    <AppProviders>
      <AppNavigation />
    </AppProviders>
  );
}
