import React, { useEffect, useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import SplashScreen from '../features/auth/screens/SplashScreen';
import OnboardingScreen from '../features/auth/screens/OnboardingScreen';
import LoginScreen from '../features/auth/screens/LoginScreen';
import AppNavigator from '../navigation/AppNavigator';
import {
  hasSeenAppOnboarding,
  markAppOnboardingSeen,
  resetAppOnboarding,
} from '../utils/onboardingStorage';

export default function RootNavigator() {
  const { isLoading, token, user } = useAuth();
  const [onboardingChecked, setOnboardingChecked] = useState(false);
  const [onboardingSeen, setOnboardingSeen] = useState(false);

  useEffect(() => {
    let active = true;
    hasSeenAppOnboarding().then((seen) => {
      if (!active) return;
      setOnboardingSeen(seen);
      setOnboardingChecked(true);
    });
    return () => {
      active = false;
    };
  }, []);

  if (isLoading || !onboardingChecked) return <SplashScreen />;

  if (!token || !user) {
    if (!onboardingSeen) {
      return (
        <OnboardingScreen
          onFinish={async () => {
            await markAppOnboardingSeen();
            setOnboardingSeen(true);
          }}
        />
      );
    }

    return (
      <LoginScreen
        onShowOnboarding={async () => {
          await resetAppOnboarding();
          setOnboardingSeen(false);
        }}
      />
    );
  }

  return <AppNavigator />;
}
