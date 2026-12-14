import React, { useEffect, useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import SplashScreen from '../features/auth/screens/SplashScreen';
import OnboardingScreen from '../features/auth/screens/OnboardingScreen';
import LoginScreen from '../features/auth/screens/LoginScreen';
import AppNavigator from '../navigation/AppNavigator';
import NotificationBannerHost from '../components/NotificationBannerHost';
import { syncPendingComplianceRecords } from '../utils/complianceStore';
import {
  hasSeenAppOnboarding,
  markAppOnboardingSeen,
  resetAppOnboarding,
} from '../utils/onboardingStorage';

export default function RootNavigator() {
  const { isLoading, token, user } = useAuth();
  const [onboardingSeen, setOnboardingSeen] = useState(() => hasSeenAppOnboarding());

  useEffect(() => {
    if (!token || !user) return undefined;
    syncPendingComplianceRecords(user).catch(() => {});
    const onOnline = () => {
      syncPendingComplianceRecords(user).catch(() => {});
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [token, user]);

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
