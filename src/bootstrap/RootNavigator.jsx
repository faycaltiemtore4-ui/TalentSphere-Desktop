import { qrFromWebUrl, qrMetaFromWebUrl, isQrToken } from '../utils/qrWebLink';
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
const PENDING_QR_META_SESSION_KEY = 'ts_pending_external_qr_meta';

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
function readIncomingQrState() {
  if (typeof window === 'undefined') return { qr: '', meta: null };
  const incoming = qrFromWebUrl(window.location.href);
  const incomingMeta = qrMetaFromWebUrl(window.location.href);
  try {
    if (incoming) {
      window.sessionStorage?.setItem(PENDING_QR_SESSION_KEY, incoming);
      if (incomingMeta) {
        window.sessionStorage?.setItem(PENDING_QR_META_SESSION_KEY, JSON.stringify(incomingMeta));
      } else {
        window.sessionStorage?.removeItem(PENDING_QR_META_SESSION_KEY);
      }
      if (window.sessionStorage?.getItem(PENDING_QR_SESSION_KEY) === incoming) cleanQrLocation();
      return { qr: incoming, meta: incomingMeta };
    }
    const pending = window.sessionStorage?.getItem(PENDING_QR_SESSION_KEY) || '';
    let pendingMeta = null;
    try {
      const rawMeta = window.sessionStorage?.getItem(PENDING_QR_META_SESSION_KEY);
      pendingMeta = rawMeta ? JSON.parse(rawMeta) : null;
    } catch {
      pendingMeta = null;
    }
    return { qr: isQrToken(pending) ? pending : '', meta: pendingMeta };
  } catch {
    return { qr: incoming, meta: incomingMeta };
  }
}

export default function RootNavigator() {
  const { isLoading, isAuthenticated, token, user } = useAuth();
  const [onboardingSeen, setOnboardingSeen] = useState(() => hasSeenAppOnboarding());
  const [pendingExternalState, setPendingExternalState] = useState(() => readIncomingQrState());
  const pendingExternalQr = pendingExternalState.qr;
  const pendingExternalMeta = pendingExternalState.meta;
  const authed = Boolean(user && (isAuthenticated || token));

  useEffect(() => {
    const onLocationChange = () => setPendingExternalState(readIncomingQrState());
    window.addEventListener('hashchange', onLocationChange);
    window.addEventListener('popstate', onLocationChange);
    return () => {
      window.removeEventListener('hashchange', onLocationChange);
      window.removeEventListener('popstate', onLocationChange);
    };
  }, []);


  useEffect(() => {
    if (!authed) return undefined;
    syncPendingComplianceRecords(user).catch(() => {});
    const onOnline = () => {
      syncPendingComplianceRecords(user).catch(() => {});
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [authed, user]);

  const clearPendingExternalQr = () => {
    try {
      window.sessionStorage?.removeItem(PENDING_QR_SESSION_KEY);
      window.sessionStorage?.removeItem(PENDING_QR_META_SESSION_KEY);
      cleanQrLocation();
    } catch {
      // ignore history errors
    }
    setPendingExternalState({ qr: '', meta: null });
  };

  if (isLoading) return <SplashScreen />;

  if (pendingExternalQr) {
    return (
      <>
        <QrExternalActionScreen
          rawQr={pendingExternalQr}
          qrMeta={pendingExternalMeta}
          onDone={clearPendingExternalQr}
        />
        <NotificationBannerHost showBottomTabs={false} />
      </>
    );
  }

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
            const extractedToken = qrFromWebUrl(trimmed) || trimmed;
            const extractedMeta = qrMetaFromWebUrl(trimmed);
            try {
              window.sessionStorage?.setItem(PENDING_QR_SESSION_KEY, extractedToken);
              if (extractedMeta) {
                window.sessionStorage?.setItem(
                  PENDING_QR_META_SESSION_KEY,
                  JSON.stringify(extractedMeta)
                );
              } else {
                window.sessionStorage?.removeItem(PENDING_QR_META_SESSION_KEY);
              }
            } catch {
              // ignore storage errors
            }
            setPendingExternalState({ qr: extractedToken, meta: extractedMeta });
          }}
        />
        <NotificationBannerHost showBottomTabs={false} />
      </>
    );
  }

  return <AppNavigator />;
}
