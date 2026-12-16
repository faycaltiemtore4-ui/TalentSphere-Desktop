import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Image,
  Modal,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../../hooks/useAuth';
import { authApi } from '../api';
import {
  resolveLoginCandidates,
  getLastLoginIdentifier,
  saveLastLoginIdentifier,
} from '../../../utils/employeeAccount';
import { colors } from '../../../theme/colors';
import { radius } from '../../../theme/spacing';
import { useThemeStyles } from '../../../theme/useThemeStyles';
import { useI18n } from '../../../context/I18nContext';
import PrivacyPolicyModal from '../../../components/PrivacyPolicyModal';

export default function LoginScreen({ onShowOnboarding }) {
  const s = useThemeStyles(makeSForTheme);

  const { login } = useAuth();
  const { lang, setLang, t, languages } = useI18n();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [slowWake, setSlowWake] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [error, setError] = useState('');
  const [resetOpen, setResetOpen] = useState(false);
  const [resetStep, setResetStep] = useState('request');
  const [resetEmail, setResetEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetNewPwd, setResetNewPwd] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetErr, setResetErr] = useState('');
  const [resetMsg, setResetMsg] = useState('');

  useEffect(() => {
    let mounted = true;
    getLastLoginIdentifier().then((saved) => {
      if (mounted && saved) setEmail((prev) => prev || saved);
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!loading) {
      setSlowWake(false);
      return undefined;
    }
    const timer = setTimeout(() => setSlowWake(true), 4000);
    return () => clearTimeout(timer);
  }, [loading]);

  const submit = async () => {
    const candidates = resolveLoginCandidates(email);
    if (candidates.length === 0 || !password) {
      setError(t('login.errorMissing'));
      return;
    }
    setLoading(true);
    setError('');
    try {
      let lastErr = null;
      for (let i = 0; i < candidates.length; i += 1) {
        try {
          await login(candidates[i], password);
          saveLastLoginIdentifier(email);
          return;
        } catch (err) {
          lastErr = err;
          if (err?.status && err.status !== 400 && err.status !== 401) {
            break;
          }
        }
      }
      setError(lastErr?.message || t('login.errorInvalid'));
    } finally {
      setLoading(false);
    }
  };

  const openResetModal = () => {
    setResetEmail(email || '');
    setResetCode('');
    setResetNewPwd('');
    setResetStep('request');
    setResetErr('');
    setResetMsg('');
    setResetOpen(true);
  };

  const handleRequestReset = async () => {
    const candidates = resolveLoginCandidates(resetEmail);
    const targetEmail = candidates[0] || '';
    if (!targetEmail || !targetEmail.includes('@')) {
      setResetErr(t('login.resetInvalidEmail'));
      return;
    }
    setResetBusy(true);
    setResetErr('');
    setResetMsg('');
    try {
      const res = await authApi.forgotPassword(targetEmail);
      setResetEmail(targetEmail);
      setResetStep('confirm');
      setResetMsg(res?.message || t('login.resetSentMsg'));
    } catch (err) {
      setResetErr(err?.message || t('login.resetSendErr'));
    } finally {
      setResetBusy(false);
    }
  };

  const handleConfirmReset = async () => {
    if (!resetCode.trim() || resetNewPwd.length < 8) {
      setResetErr(t('login.resetCodeInvalid'));
      return;
    }
    setResetBusy(true);
    setResetErr('');
    setResetMsg('');
    try {
      const res = await authApi.resetPassword(resetEmail.trim(), resetCode.trim(), resetNewPwd);
      setResetOpen(false);
      setPassword('');
      setError('');
      setEmail(resetEmail.trim());
      Alert.alert(t('common.success'), res?.message || t('login.resetSuccessMsg'));
    } catch (err) {
      setResetErr(err?.message || t('login.resetConfirmErr'));
    } finally {
      setResetBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={s.safe}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <View style={s.card}>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 6, marginBottom: 4 }}>
          {languages.map((item) => {
            const active = lang === item.code;
            return (
              <TouchableOpacity
                key={item.code}
                onPress={() => setLang(item.code)}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 4,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: active ? colors.primary : colors.border,
                  backgroundColor: active ? colors.accentSurface : colors.surfaceMuted,
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: '700', color: active ? colors.primary : colors.textMuted }}>
                  {item.short}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <View style={{ alignItems: 'center', marginBottom: 12 }}>
          <Image
            source={require('../../../../assets/icon.png')}
            style={{ width: 64, height: 64, borderRadius: 16 }}
            resizeMode="cover"
          />
        </View>
        <Text style={s.title}>TalentSphere</Text>
        <Text style={s.subtitle}>{t('login.subtitle')}</Text>

        <TextInput
          style={s.input}
          placeholder={t('login.identifierPlaceholder')}
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          keyboardType="default"
          value={email}
          onChangeText={setEmail}
        />
        <View style={{ position: 'relative', marginBottom: 12 }}>
          <TextInput
            style={[s.input, { marginBottom: 0, paddingRight: 44 }]}
            placeholder={t('login.passwordPlaceholder')}
            placeholderTextColor={colors.textMuted}
            secureTextEntry={!showPassword}
            value={password}
            onChangeText={setPassword}
          />
          <TouchableOpacity
            onPress={() => setShowPassword((v) => !v)}
            accessibilityLabel={showPassword ? t('login.hidePwd') : t('login.showPwd')}
            style={{
              position: 'absolute',
              right: 12,
              top: 0,
              bottom: 0,
              justifyContent: 'center',
              paddingHorizontal: 4,
            }}
          >
            <Ionicons
              name={showPassword ? 'eye-off-outline' : 'eye-outline'}
              size={20}
              color={colors.textMuted}
            />
          </TouchableOpacity>
        </View>

        {!!error && <Text style={s.error}>{error}</Text>}

        <TouchableOpacity
          style={s.btn}
          onPress={submit}
          disabled={loading}
          activeOpacity={0.85}
        >
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={s.btnText}>{t('login.connectBtn')}</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={{ marginTop: 10, paddingVertical: 6, alignItems: 'center' }}
          onPress={openResetModal}
          activeOpacity={0.7}
        >
          <Text style={s.guideLinkText}>{t('login.forgotPassword')}</Text>
        </TouchableOpacity>

        {loading && (
          <Text style={s.loadingHint}>
            {slowWake ? t('login.wakingServer') : t('login.connectingServer')}
          </Text>
        )}

        {onShowOnboarding && (
          <TouchableOpacity
            style={s.guideLink}
            onPress={onShowOnboarding}
            activeOpacity={0.7}
          >
            <Text style={s.guideLinkText}>
              {t('login.discoverGuide')}
            </Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          style={{ marginTop: 8, paddingVertical: 4, alignItems: 'center' }}
          onPress={() => setPrivacyOpen(true)}
          activeOpacity={0.7}
        >
          <Text style={{ color: colors.textMuted, fontSize: 12, fontWeight: '600', textDecorationLine: 'underline' }}>
            {t('login.privacyLink')}
          </Text>
        </TouchableOpacity>
      </View>
      <PrivacyPolicyModal visible={privacyOpen} onClose={() => setPrivacyOpen(false)} />
      <Modal
        visible={resetOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setResetOpen(false)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(15, 23, 42, 0.55)',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <View style={s.card}>
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 6 }}>
              {t('login.resetTitle')}
            </Text>
            <Text style={{ fontSize: 13, color: colors.textMuted, marginBottom: 14 }}>
              {resetStep === 'request'
                ? t('login.resetEmailPrompt')
                : t('login.resetConfirmPrompt')}
            </Text>
            <TextInput
              style={s.input}
              placeholder={t('login.resetEmailPlaceholder')}
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              keyboardType="email-address"
              editable={resetStep === 'request'}
              value={resetEmail}
              onChangeText={setResetEmail}
            />
            {resetStep === 'confirm' && (
              <>
                <TextInput
                  style={s.input}
                  placeholder={t('login.resetCodePlaceholder')}
                  placeholderTextColor={colors.textMuted}
                  keyboardType="number-pad"
                  maxLength={10}
                  value={resetCode}
                  onChangeText={setResetCode}
                />
                <TextInput
                  style={s.input}
                  placeholder={t('login.resetNewPwdPlaceholder')}
                  placeholderTextColor={colors.textMuted}
                  secureTextEntry
                  value={resetNewPwd}
                  onChangeText={setResetNewPwd}
                />
              </>
            )}
            {!!resetErr && <Text style={s.error}>{resetErr}</Text>}
            {!!resetMsg && (
              <Text style={{ color: colors.successText, fontSize: 13, marginBottom: 10 }}>
                {resetMsg}
              </Text>
            )}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity
                style={[
                  s.btn,
                  {
                    flex: 1,
                    backgroundColor: colors.card,
                    borderWidth: 1,
                    borderColor: colors.border,
                  },
                ]}
                onPress={() => setResetOpen(false)}
              >
                <Text style={{ color: colors.text, fontWeight: '700' }}>{t('common.cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.btn, { flex: 1 }]}
                disabled={resetBusy}
                onPress={resetStep === 'request' ? handleRequestReset : handleConfirmReset}
              >
                {resetBusy ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={s.btnText}>
                    {resetStep === 'request' ? t('login.sendCode') : t('login.validate')}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
            {resetStep === 'confirm' && (
              <TouchableOpacity
                style={{ marginTop: 10, alignItems: 'center' }}
                onPress={() => {
                  setResetStep('request');
                  setResetErr('');
                  setResetMsg('');
                }}
              >
                <Text style={{ color: colors.textMuted, fontSize: 12, textDecorationLine: 'underline' }}>
                  {t('login.resendOrChange')}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const makeSForTheme = () => StyleSheet.create({
  safe: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
    backgroundColor: colors.background,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 22,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: colors.primary,
    textAlign: 'center',
  },
  subtitle: {
    textAlign: 'center',
    color: colors.textMuted,
    marginTop: 6,
    marginBottom: 22,
    fontSize: 14,
  },
  input: {
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 13,
    marginBottom: 12,
    fontSize: 15,
    color: colors.text,
  },
  error: {
    color: colors.danger,
    marginBottom: 12,
    fontSize: 13.5,
  },
  btn: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 14,
    alignItems: 'center',
  },
  btnText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '700',
  },
  loadingHint: {
    textAlign: 'center',
    color: colors.textMuted,
    marginTop: 12,
    fontSize: 13,
  },
  guideLink: {
    marginTop: 14,
    paddingVertical: 6,
    alignItems: 'center',
  },
  guideLinkText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
});
