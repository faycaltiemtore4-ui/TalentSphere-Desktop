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
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../../hooks/useAuth';
import {
  resolveLoginCandidates,
  getLastLoginIdentifier,
  saveLastLoginIdentifier,
} from '../../../utils/employeeAccount';
import { colors } from '../../../theme/colors';
import { radius } from '../../../theme/spacing';
import { useThemeStyles } from '../../../theme/useThemeStyles';
import PrivacyPolicyModal from '../../../components/PrivacyPolicyModal';

export default function LoginScreen({ onShowOnboarding }) {
  s = useThemeStyles(makeSForTheme);

  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [slowWake, setSlowWake] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [error, setError] = useState('');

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
    <KeyboardAvoidingView
      style={s.safe}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <View style={s.card}>
        <View style={{ alignItems: 'center', marginBottom: 12 }}>
          <Image
            source={require('../../../../assets/icon.png')}
            style={{ width: 64, height: 64, borderRadius: 16 }}
            resizeMode="cover"
          />
        </View>
        <Text style={s.title}>TalentSphere</Text>
        <Text style={s.subtitle}>Connexion à votre espace</Text>

        <TextInput
          style={s.input}
          placeholder="Email, téléphone ou matricule"
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          keyboardType="default"
          value={email}
          onChangeText={setEmail}
        />
        <View style={{ position: 'relative', marginBottom: 12 }}>
          <TextInput
            style={[s.input, { marginBottom: 0, paddingRight: 44 }]}
            placeholder="Mot de passe"
            placeholderTextColor={colors.textMuted}
            secureTextEntry={!showPassword}
            value={password}
            onChangeText={setPassword}
          />
          <TouchableOpacity
            onPress={() => setShowPassword((v) => !v)}
            accessibilityLabel={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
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
            <Text style={s.btnText}>Se connecter</Text>
          )}
        </TouchableOpacity>

        {loading && (
          <Text style={s.loadingHint}>
            {slowWake
              ? "Réveil du serveur en cours (jusqu'à 30–45 s au premier démarrage)..."
              : 'Connexion au serveur en cours...'}
          </Text>
        )}

        {onShowOnboarding && (
          <TouchableOpacity
            style={s.guideLink}
            onPress={onShowOnboarding}
            activeOpacity={0.7}
          >
            <Text style={s.guideLinkText}>
              Découvrir l&apos;application (guide première installation)
            </Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          style={{ marginTop: 8, paddingVertical: 4, alignItems: 'center' }}
          onPress={() => setPrivacyOpen(true)}
          activeOpacity={0.7}
        >
          <Text style={{ color: colors.textMuted, fontSize: 12, fontWeight: '600', textDecorationLine: 'underline' }}>
            Politique de confidentialité &amp; données
          </Text>
        </TouchableOpacity>
      </View>
      <PrivacyPolicyModal visible={privacyOpen} onClose={() => setPrivacyOpen(false)} />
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
let s = makeSForTheme();
