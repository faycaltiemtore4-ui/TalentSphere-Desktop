import AsyncStorage from '@react-native-async-storage/async-storage';

const APP_ONBOARDING_KEY = 'talentsphere_onboarding_seen_v1';
const ROLE_GUIDE_PREFIX = 'talentsphere_role_guide_v1_';

export async function hasSeenAppOnboarding() {
  try {
    const val = await AsyncStorage.getItem(APP_ONBOARDING_KEY);
    return val === '1';
  } catch {
    return false;
  }
}

export async function markAppOnboardingSeen() {
  try {
    await AsyncStorage.setItem(APP_ONBOARDING_KEY, '1');
  } catch {
    // ignore storage error
  }
}

export async function resetAppOnboarding() {
  try {
    await AsyncStorage.removeItem(APP_ONBOARDING_KEY);
  } catch {
    // ignore storage error
  }
}

export async function hasDismissedRoleGuide(userId) {
  try {
    const val = await AsyncStorage.getItem(`${ROLE_GUIDE_PREFIX}${userId || 'anon'}`);
    return val === '1';
  } catch {
    return false;
  }
}

export async function dismissRoleGuide(userId) {
  try {
    await AsyncStorage.setItem(`${ROLE_GUIDE_PREFIX}${userId || 'anon'}`, '1');
  } catch {
    // ignore storage error
  }
}

export async function reopenRoleGuide(userId) {
  try {
    await AsyncStorage.removeItem(`${ROLE_GUIDE_PREFIX}${userId || 'anon'}`);
  } catch {
    // ignore storage error
  }
}
