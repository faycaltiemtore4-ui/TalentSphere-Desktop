import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import App from './App';

if (typeof window !== 'undefined' && window.talentsphereDesktop?.isDesktop) {
  document.documentElement.setAttribute('data-desktop', 'true');
  window.addEventListener('online', () => {
    window.talentsphereDesktop?.checkUpdates?.();
  });
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
