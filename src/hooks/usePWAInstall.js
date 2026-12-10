import { useEffect, useState } from 'react';
import { isElectronDesktop } from '../utils/platform';

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isMacSafari, setIsMacSafari] = useState(false);
  const isDesktopApp = isElectronDesktop();

  useEffect(() => {
    if (typeof window === 'undefined' || isDesktopApp) return undefined;

    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;
    setIsInstalled(isStandalone);

    const ua = String(window.navigator.userAgent || '').toLowerCase();
    const touchPoints = window.navigator.maxTouchPoints || 0;
    const isIOSDevice =
      /iphone|ipad|ipod/.test(ua) || (ua.includes('macintosh') && touchPoints > 1);
    setIsIOS(isIOSDevice);

    const macSafari =
      !isIOSDevice &&
      ua.includes('macintosh') &&
      ua.includes('safari') &&
      !ua.includes('chrome') &&
      !ua.includes('chromium') &&
      !ua.includes('crios') &&
      !ua.includes('fxios') &&
      !ua.includes('edg');
    setIsMacSafari(macSafari);

    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, [isDesktopApp]);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    isMacSafari,
    isDesktopApp,
    install,
  };
}
