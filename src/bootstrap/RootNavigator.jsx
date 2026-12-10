import React, { useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import SplashScreen from '../features/auth/screens/SplashScreen';
import OnboardingScreen from '../features/auth/screens/OnboardingScreen';
import LoginScreen from '../features/auth/screens/LoginScreen';
import AppNavigator from '../navigation/AppNavigator';
import NotificationBannerHost from '../components/NotificationBannerHost';
import {
  hasSeenAppOnboarding,
  markAppOnboardingSeen,
  resetAppOnboarding,
} from '../utils/onboardingStorage';

export default function RootNavigator() {
  const { isLoading, token, user } = useAuth();
  const [onboardingSeen, setOnboardingSeen] = useState(() => hasSeenAppOnboarding());

  if (isLoading) return <SplashScreen />;

  if (!token || !user) {
    if (!onboardingSeen) {
      return (
        <>
          <OnboardingScreen
            onFinish={() => {
              markAppOnboardingSeen();
              setOnboardingSeen(true);
            }}
          />
          <NotificationBannerHost showBottomTabs={false} />
        </>
      );
    }

    return (
      <>
        <LoginScreen
          onShowOnboarding={() => {
            resetAppOnboarding();
            setOnboardingSeen(false);
          }}
        />
        <NotificationBannerHost showBottomTabs={false} />
      </>
    );
  }

  return <AppNavigator />;
}
