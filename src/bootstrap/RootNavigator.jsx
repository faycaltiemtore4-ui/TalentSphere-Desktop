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
  const { isLoading, isAuthenticated, token, user } = useAuth();
  const [onboardingSeen, setOnboardingSeen] = useState(() => hasSeenAppOnboarding());
  const authed = Boolean(user && (isAuthenticated || token));

  useEffect(() => {
    if (!authed) return undefined;
    syncPendingComplianceRecords(user).catch(() => {});
    const onOnline = () => {
      syncPendingComplianceRecords(user).catch(() => {});
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [authed, user]);

  if (isLoading) return <SplashScreen />;

  if (!authed) {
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
