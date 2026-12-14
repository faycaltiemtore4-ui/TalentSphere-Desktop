import React, { useState, useEffect } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../../../hooks/useAuth';
import {
  resolveLoginCandidates,
  getLastLoginIdentifier,
  saveLastLoginIdentifier,
} from '../../../utils/employeeAccount';
import { colors } from '../../../theme/colors';
import PWAInstallButton from '../../../components/PWAInstallButton';
import PrivacyPolicyModal from '../../../components/PrivacyPolicyModal';

export default function LoginScreen({ onShowOnboarding }) {
  const { login } = useAuth();
  const [email, setEmail] = useState(() => getLastLoginIdentifier());
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [slowWake, setSlowWake] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [error, setError] = useState('');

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
      setError('Identifiant et mot de passe requis.');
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
      setError(lastErr?.message || 'Identifiants invalides.');
    } finally {
      setLoading(false);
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
          Connexion à votre espace
        </p>

        <form onSubmit={submit}>
          <input
            className="input"
            type="text"
            placeholder="Email, téléphone ou matricule"
            autoComplete="username"
            autoCapitalize="none"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <div style={{ position: 'relative', marginBottom: 12 }}>
            <input
              className="input"
              type={showPassword ? 'text' : 'password'}
              placeholder="Mot de passe"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={{ marginBottom: 0, paddingRight: 42 }}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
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
            {loading ? <span className="spinner-sm" /> : 'Se connecter'}
          </button>
        </form>

        {loading && (
          <p style={{ textAlign: 'center', color: colors.textMuted, marginTop: 14, fontSize: 13.5 }}>
            {slowWake
              ? "Réveil du serveur en cours (jusqu'à 30–45 s au premier démarrage)..."
              : 'Connexion au serveur en cours...'}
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
            Découvrir l&apos;application (guide première installation)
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
          Politique de confidentialité &amp; protection des données
        </button>

        <PWAInstallButton variant="card" />
      </div>
      <PrivacyPolicyModal visible={privacyOpen} onClose={() => setPrivacyOpen(false)} />
    </div>
  );
}
