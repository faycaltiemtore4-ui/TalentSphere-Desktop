export function isElectronDesktop() {
  return typeof window !== 'undefined' && Boolean(window.talentsphereDesktop?.isDesktop);
}

export function isWebBrowser() {
  return (
    typeof window !== 'undefined' &&
    !isElectronDesktop() &&
    window.location?.protocol !== 'file:'
  );
}

export function isMobilePhoneDevice() {
  if (isElectronDesktop()) return false;
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;

  if (navigator.userAgentData && typeof navigator.userAgentData.mobile === 'boolean') {
    if (navigator.userAgentData.mobile) return true;
  }

  const ua = String(navigator.userAgent || '').toLowerCase();
  if (/iphone|ipod|android|windows phone|blackberry|iemobile|opera mini/.test(ua)) {
    return true;
  }
  if (/ipad/.test(ua) || (ua.includes('macintosh') && (navigator.maxTouchPoints || 0) > 1)) {
    return true;
  }

  return false;
}
