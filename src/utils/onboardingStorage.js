const APP_ONBOARDING_KEY = 'talentsphere_onboarding_seen_v1';
const ROLE_GUIDE_PREFIX = 'talentsphere_role_guide_v1_';

export function hasSeenAppOnboarding() {
  try {
    return window.localStorage.getItem(APP_ONBOARDING_KEY) === '1';
  } catch {
    return false;
  }
}

export function markAppOnboardingSeen() {
  try {
    window.localStorage.setItem(APP_ONBOARDING_KEY, '1');
  } catch {
    // ignore storage error
  }
}

export function resetAppOnboarding() {
  try {
    window.localStorage.removeItem(APP_ONBOARDING_KEY);
  } catch {
    // ignore storage error
  }
}

export function hasDismissedRoleGuide(userId) {
  try {
    return window.localStorage.getItem(`${ROLE_GUIDE_PREFIX}${userId || 'anon'}`) === '1';
  } catch {
    return false;
  }
}

export function dismissRoleGuide(userId) {
  try {
    window.localStorage.setItem(`${ROLE_GUIDE_PREFIX}${userId || 'anon'}`, '1');
  } catch {
    // ignore storage error
  }
}

export function reopenRoleGuide(userId) {
  try {
    window.localStorage.removeItem(`${ROLE_GUIDE_PREFIX}${userId || 'anon'}`);
  } catch {
    // ignore storage error
  }
}
