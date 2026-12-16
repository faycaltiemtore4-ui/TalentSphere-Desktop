import React, { useState, useEffect } from 'react';
import { Eye, EyeOff, QrCode } from 'lucide-react';
import { useAuth } from '../../../hooks/useAuth';
import { authApi } from '../api';
import {
  resolveLoginCandidates,
  getLastLoginIdentifier,
  saveLastLoginIdentifier,
} from '../../../utils/employeeAccount';
import { parseQrPayload } from '../../../utils/deviceGeo';
import { colors } from '../../../theme/colors';
import { useI18n } from '../../../context/I18nContext';
import PWAInstallButton from '../../../components/PWAInstallButton';
import PrivacyPolicyModal from '../../../components/PrivacyPolicyModal';
import QrCameraScannerModal from '../../../components/QrCameraScannerModal';

export default function LoginScreen({ onShowOnboarding, onQrScanned }) {
  const { login } = useAuth();
  const { lang, setLang, t, languages } = useI18n();
  const [email, setEmail] = useState(() => getLastLoginIdentifier());
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [slowWake, setSlowWake] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [qrScannerOpen, setQrScannerOpen] = useState(false);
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
    if (!loading) {
      setSlowWake(false);
      return undefined;
    }
    const timer = setTimeout(() => setSlowWake(true), 4000);
    return () => clearTimeout(timer);
  }, [loading]);

  const submit = async (e) => {
    e.preventDefault();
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

  const handleRequestReset = async (e) => {
    e.preventDefault();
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

  const handleConfirmReset = async (e) => {
    e.preventDefault();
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
      setResetMsg(res?.message || t('login.resetSuccessMsg'));
    } catch (err) {
      setResetErr(err?.message || t('login.resetConfirmErr'));
    } finally {
      setResetBusy(false);
    }
  };

  return (
    <div
      style={{
        flex: 1,
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 24,
        backgroundColor: colors.background,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 420,
          backgroundColor: colors.card,
          borderRadius: 16,
          border: `1px solid ${colors.border}`,
          padding: 26,
          boxShadow: '0 8px 24px rgba(15, 23, 42, 0.05)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 4, marginBottom: 4 }}>
          {languages.map((item) => (
            <button
              key={item.code}
              type="button"
              onClick={() => setLang(item.code)}
              style={{
                padding: '4px 9px',
                borderRadius: 8,
                border: `1px solid ${lang === item.code ? colors.primary : colors.border}`,
                backgroundColor: lang === item.code ? colors.accentSurface : colors.surfaceMuted,
                color: lang === item.code ? colors.primary : colors.textMuted,
                fontSize: 11.5,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {item.short}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}>
          <img
            src="./assets/icon.png"
            alt="TalentSphere"
            referrerPolicy="no-referrer"
            style={{
              width: 64,
              height: 64,
              borderRadius: 16,
              objectFit: 'cover',
              boxShadow: '0 6px 16px rgba(30, 111, 235, 0.22)',
            }}
          />
        </div>
        <h1
          style={{
            fontSize: 28,
            fontWeight: 800,
            color: colors.primary,
            textAlign: 'center',
            margin: 0,
          }}
        >
          TalentSphere
        </h1>
        <p
          style={{
            textAlign: 'center',
            color: colors.textMuted,
            marginTop: 6,
            marginBottom: 22,
            fontSize: 14,
          }}
        >
          {t('login.subtitle')}
        </p>

        <form onSubmit={submit}>
          <input
            className="input"
            type="text"
            placeholder={t('login.identifierPlaceholder')}
            autoComplete="username"
            autoCapitalize="none"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <div style={{ position: 'relative', marginBottom: 12 }}>
            <input
              className="input"
              type={showPassword ? 'text' : 'password'}
              placeholder={t('login.passwordPlaceholder')}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={{ marginBottom: 0, paddingRight: 42 }}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? t('login.hidePwd') : t('login.showPwd')}
              style={{
                position: 'absolute',
                right: 10,
                top: '50%',
                transform: 'translateY(-50%)',
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: colors.textMuted,
                padding: 4,
                display: 'inline-flex',
                alignItems: 'center',
              }}
            >
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
          {!!error && (
            <div style={{ color: colors.danger, marginBottom: 14, fontSize: 14 }}>
              {error}
            </div>
          )}
          <button
            type="submit"
            className="btn"
            style={{ backgroundColor: colors.primary }}
            disabled={loading}
          >
            {loading ? <span className="spinner-sm" /> : t('login.connectBtn')}
          </button>
          <button
            type="button"
            onClick={openResetModal}
            style={{
              width: '100%',
              marginTop: 10,
              padding: '6px 8px',
              background: 'none',
              border: 'none',
              color: colors.primary,
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
              textAlign: 'center',
            }}
          >
            {t('login.forgotPassword')}
          </button>
        </form>

        {onQrScanned && (
          <button
            type="button"
            onClick={() => setQrScannerOpen(true)}
            style={{
              width: '100%',
              marginTop: 12,
              padding: '10px 12px',
              borderRadius: 10,
              border: `1px solid ${colors.tealBorder || colors.border}`,
              backgroundColor: colors.tealSoft,
              color: colors.tealText,
              fontSize: 13.5,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
            }}
          >
            <QrCode size={16} />
            <span>Scanner un QR de pointage</span>
          </button>
        )}

        {loading && (
          <p style={{ textAlign: 'center', color: colors.textMuted, marginTop: 14, fontSize: 13.5 }}>
            {slowWake ? t('login.wakingServer') : t('login.connectingServer')}
          </p>
        )}

        {onShowOnboarding && (
          <button
            type="button"
            onClick={onShowOnboarding}
            style={{
              width: '100%',
              marginTop: 14,
              padding: '8px 10px',
              background: 'none',
              border: 'none',
              color: colors.primary,
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
              textAlign: 'center',
            }}
          >
            {t('login.discoverGuide')}
          </button>
        )}

        <button
          type="button"
          onClick={() => setPrivacyOpen(true)}
          style={{
            width: '100%',
            marginTop: 6,
            padding: '6px 10px',
            background: 'none',
            border: 'none',
            color: colors.textMuted,
            fontSize: 12,
            fontWeight: 600,
            cursor: 'pointer',
            textAlign: 'center',
            textDecoration: 'underline',
          }}
        >
          {t('login.privacyLink')}
        </button>

        <PWAInstallButton variant="card" />
      </div>
      <PrivacyPolicyModal visible={privacyOpen} onClose={() => setPrivacyOpen(false)} />
<<<<<<< HEAD
      <QrCameraScannerModal
        open={qrScannerOpen}
        title="Scanner un QR TalentSphere"
        subtitle="Scannez votre QR d'enrôlement ou le QR d'un site avec l'identifiant unique de cet appareil"
        validateCode={(code) => {
          const parsed = parseQrPayload(code);
          if (parsed.expired) return 'Ce QR Code signé a expiré.';
          if (!parsed.valid || parsed.kind === 'unknown') {
            return "Ce QR Code n'est pas un QR TalentSphere valide.";
          }
          return null;
        }}
        onScan={(code) => {
          setQrScannerOpen(false);
          onQrScanned?.(code);
        }}
        onClose={() => setQrScannerOpen(false)}
      />
=======
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
      {resetOpen && (
        <div
          className="modal-backdrop"
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
            zIndex: 80,
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 400,
              backgroundColor: colors.card,
              borderRadius: 16,
              border: `1px solid ${colors.border}`,
              padding: 22,
            }}
          >
            <h2 style={{ margin: '0 0 6px', fontSize: 18, color: colors.text }}>
              {t('login.resetTitle')}
            </h2>
            <p style={{ margin: '0 0 14px', fontSize: 13, color: colors.textMuted }}>
              {resetStep === 'request'
                ? t('login.resetEmailPrompt')
                : t('login.resetConfirmPrompt')}
            </p>
            <form onSubmit={resetStep === 'request' ? handleRequestReset : handleConfirmReset}>
              <input
                className="input"
                type="email"
                placeholder={t('login.resetEmailPlaceholder')}
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                disabled={resetStep === 'confirm'}
              />
              {resetStep === 'confirm' && (
                <>
                  <input
                    className="input"
                    type="text"
                    inputMode="numeric"
                    maxLength={10}
                    placeholder={t('login.resetCodePlaceholder')}
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value)}
                  />
                  <input
                    className="input"
                    type="password"
                    placeholder={t('login.resetNewPwdPlaceholder')}
                    value={resetNewPwd}
                    onChange={(e) => setResetNewPwd(e.target.value)}
                  />
                </>
              )}
              {!!resetErr && (
                <div style={{ color: colors.danger, fontSize: 13, marginBottom: 10 }}>{resetErr}</div>
              )}
              {!!resetMsg && (
                <div style={{ color: colors.success, fontSize: 13, marginBottom: 10 }}>{resetMsg}</div>
              )}
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => setResetOpen(false)}
                  style={{
                    flex: 1,
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: `1px solid ${colors.border}`,
                    background: 'none',
                    color: colors.text,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  className="btn"
                  disabled={resetBusy}
                  style={{ flex: 1, backgroundColor: colors.primary }}
                >
                  {resetBusy
                    ? t('login.sending')
                    : resetStep === 'request'
                      ? t('login.sendCode')
                      : t('login.validate')}
                </button>
              </div>
              {resetStep === 'confirm' && (
                <button
                  type="button"
                  onClick={() => {
                    setResetStep('request');
                    setResetErr('');
                    setResetMsg('');
                  }}
                  style={{
                    width: '100%',
                    marginTop: 10,
                    background: 'none',
                    border: 'none',
                    color: colors.textMuted,
                    fontSize: 12,
                    cursor: 'pointer',
                    textDecoration: 'underline',
                  }}
                >
                  {t('login.resendOrChange')}
                </button>
              )}
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
