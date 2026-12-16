import { qrFromWebUrl, isQrToken } from '../utils/qrWebLink';
import React, { useEffect, useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import SplashScreen from '../features/auth/screens/SplashScreen';
import OnboardingScreen from '../features/auth/screens/OnboardingScreen';
import LoginScreen from '../features/auth/screens/LoginScreen';
import AppNavigator from '../navigation/AppNavigator';
import NotificationBannerHost from '../components/NotificationBannerHost';
import QrExternalActionScreen from '../components/QrExternalActionScreen';
import { syncPendingComplianceRecords } from '../utils/complianceStore';
import {
  hasSeenAppOnboarding,
  markAppOnboardingSeen,
  resetAppOnboarding,
} from '../utils/onboardingStorage';

const PENDING_QR_SESSION_KEY = 'ts_pending_external_qr';

function cleanQrLocation() {
  const url=new URL(window.location.href);
  const fragment=url.hash.slice(1);
  const query=fragment.includes('?')?fragment.slice(fragment.indexOf('?')+1):fragment;
  const hashParams=new URLSearchParams(query);
  const hasHashQr=hashParams.has('qr')||hashParams.has('token');
  const hasSearchQr=url.searchParams.has('qr')||url.searchParams.has('token');
  if (!hasHashQr&&!hasSearchQr) return;
  url.searchParams.delete('qr');url.searchParams.delete('qr_action');url.searchParams.delete('token');
  if(hasHashQr)url.hash='';
  window.history.replaceState({},'',url.pathname+url.search+url.hash);
}
function readIncomingQrParam() {
  if (typeof window === 'undefined') return '';
  const incoming=qrFromWebUrl(window.location.href);
  try {
    if(incoming){
      window.sessionStorage?.setItem(PENDING_QR_SESSION_KEY,incoming);
      if(window.sessionStorage?.getItem(PENDING_QR_SESSION_KEY)===incoming)cleanQrLocation();
      return incoming;
    }
    const pending=window.sessionStorage?.getItem(PENDING_QR_SESSION_KEY)||'';
    return isQrToken(pending)?pending:'';
  }catch{return incoming;}
}

export default function RootNavigator() {
  const { isLoading, isAuthenticated, token, user } = useAuth();
  const [onboardingSeen, setOnboardingSeen] = useState(() => hasSeenAppOnboarding());
<<<<<<< HEAD
  const [pendingExternalQr, setPendingExternalQr] = useState(() => readIncomingQrParam());
  const authed = Boolean(user && (isAuthenticated || token));

  useEffect(() => {
    const onLocationChange = () => setPendingExternalQr(readIncomingQrParam());
    window.addEventListener('hashchange',onLocationChange);
    window.addEventListener('popstate',onLocationChange);
    return () => {
      window.removeEventListener('hashchange',onLocationChange);
      window.removeEventListener('popstate',onLocationChange);
    };
  },[]);


  useEffect(() => {
=======
  const authed = Boolean(user && (isAuthenticated || token));

  useEffect(() => {
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
    if (!authed) return undefined;
    syncPendingComplianceRecords(user).catch(() => {});
    const onOnline = () => {
      syncPendingComplianceRecords(user).catch(() => {});
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [authed, user]);
<<<<<<< HEAD

  const clearPendingExternalQr = () => {
    try {
      window.sessionStorage?.removeItem(PENDING_QR_SESSION_KEY);
      cleanQrLocation();
    } catch {
      // ignore history errors
    }
    setPendingExternalQr('');
  };

  if (isLoading) return <SplashScreen />;

  if (pendingExternalQr) {
    return (
      <>
        <QrExternalActionScreen rawQr={pendingExternalQr} onDone={clearPendingExternalQr} />
        <NotificationBannerHost showBottomTabs={false} />
      </>
    );
  }

=======

  if (isLoading) return <SplashScreen />;

>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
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
          onQrScanned={(code) => {
            const trimmed = String(code || '').trim();
            if (!trimmed) return;
            try {
              window.sessionStorage?.setItem(PENDING_QR_SESSION_KEY, trimmed);
            } catch {
              // ignore storage errors
            }
            setPendingExternalQr(trimmed);
          }}
        />
        <NotificationBannerHost showBottomTabs={false} />
      </>
    );
  }

  return <AppNavigator />;
}
