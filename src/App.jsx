import ErrorBoundary from './components/ErrorBoundary';
import AppProviders from './bootstrap/AppProviders';
import RootNavigator from './bootstrap/RootNavigator';

export default function App() {
  return (
    <div className="app-shell">
      <div className="mobile-frame">
        <ErrorBoundary>
          <AppProviders>
            <RootNavigator />
          </AppProviders>
        </ErrorBoundary>
      </div>
    </div>
  );
}
