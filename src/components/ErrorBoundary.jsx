import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { colors } from '../theme/colors';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'Erreur inattendue dans l’interface.',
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
      <div
        style={{
          minHeight: '60vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
        }}
      >
        <div
          style={{
            maxWidth: 420,
            width: '100%',
            backgroundColor: colors.card,
            border: `1px solid ${colors.border}`,
            borderRadius: 14,
            padding: 24,
            textAlign: 'center',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}>
            <AlertTriangle size={34} color={colors.danger} />
          </div>
          <h2 style={{ margin: '0 0 8px', fontSize: 18, color: colors.text }}>
            Une erreur d&apos;affichage est survenue
          </h2>
          <p style={{ margin: '0 0 18px', fontSize: 13, color: colors.textMuted, lineHeight: '19px' }}>
            {this.state.errorMessage}
          </p>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
            <button
              type="button"
              className="btn"
              style={{ backgroundColor: colors.primary, width: 'auto', padding: '10px 18px' }}
              onClick={this.handleReset}
            >
              <RotateCcw size={15} />
              <span>Réessayer</span>
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                padding: '10px 16px',
                borderRadius: 10,
                border: `1px solid ${colors.border}`,
                backgroundColor: colors.surfaceMuted,
                color: colors.text,
                fontSize: 14,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Recharger la page
            </button>
          </div>
        </div>
      </div>
    );
  }
}
