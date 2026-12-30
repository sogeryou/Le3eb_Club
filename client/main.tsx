import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { LegalPage } from './views/LegalPage';
import LegacySunset from './LegacySunset.tsx';
import { I18nProvider } from './i18n/I18nProvider.tsx';
import './index.css';
import { captureSharedPostLink } from './app/sharedPostLink';
import { installSessionFetch } from './services/sessionRefresh';

const useLegacy = window.location.pathname.startsWith('/legacy');
captureSharedPostLink();
installSessionFetch();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      {window.location.pathname === '/privacy' ? <LegalPage kind="privacy" /> : window.location.pathname === '/terms' ? <LegalPage kind="terms" /> : useLegacy ? <LegacySunset /> : <App />}
    </I18nProvider>
  </StrictMode>,
);
