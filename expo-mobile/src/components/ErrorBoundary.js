import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme/colors';
import { spacing, radius } from '../theme/spacing';
import { useThemeStyles } from '../theme/useThemeStyles';

function ErrorFallback({ errorMessage, onReset }) {
  const s = useThemeStyles(makeSForTheme);
  return (
    <View style={s.container}>
      <View style={s.card}>
        <Ionicons name="warning-outline" size={36} color={colors.danger} />
        <Text style={s.title}>Une erreur d&apos;affichage est survenue</Text>
        <Text style={s.message}>{errorMessage}</Text>
        <TouchableOpacity style={s.btn} onPress={onReset}>
          <Ionicons name="refresh" size={16} color="#fff" />
          <Text style={s.btnText}>Réessayer</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || "Erreur inattendue dans l'application.",
    };
  }

  handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
    if (typeof this.props.onReset === 'function') {
      this.props.onReset();
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <ErrorFallback
        errorMessage={this.state.errorMessage}
        onReset={this.handleReset}
      />
    );
  }
}

const makeSForTheme = () => StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    backgroundColor: colors.background,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.lg,
    alignItems: 'center',
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
    marginTop: 12,
    marginBottom: 6,
    textAlign: 'center',
  },
  message: {
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
    marginBottom: 16,
  },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: radius.md,
  },
  btnText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700',
  },
});
