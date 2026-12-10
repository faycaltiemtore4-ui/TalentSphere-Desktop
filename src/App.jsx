import ErrorBoundary from './components/ErrorBoundary';
import AppProviders from './bootstrap/AppProviders';
import RootNavigator from './bootstrap/RootNavigator';
import OfflineIndicator from './components/OfflineIndicator';

export default function App() {
  return (
    <div className="app-shell">
      <div className="mobile-frame">
        <ErrorBoundary>
          <AppProviders>
            <RootNavigator />
            <OfflineIndicator />
          </AppProviders>
        </ErrorBoundary>
      </div>
    </div>
  );
}
