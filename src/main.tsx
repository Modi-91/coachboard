import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { detectLanguage } from '@/core/schemas/settings';
import { settingsRepository } from '@/db/settings';
import { requestPersistence } from '@/db/persistence';
import { initI18n } from '@/i18n';
import { App } from '@/app/App';
import { SettingsProvider } from '@/app/settings-context';
import { applyTheme } from '@/app/theme';
import { ToastProvider } from '@/ui/toast';

async function bootstrap() {
  const root = createRoot(document.getElementById('root')!);
  try {
    const settings = await settingsRepository.load();
    applyTheme(settings.theme);
    await initI18n(
      settings.language ?? detectLanguage(navigator.languages ?? [navigator.language]),
    );
    // Ask the browser not to evict our data (see Settings > Data on this device).
    void requestPersistence();
    root.render(
      <StrictMode>
        <SettingsProvider initial={settings}>
          <ToastProvider>
            <App />
          </ToastProvider>
        </SettingsProvider>
      </StrictMode>,
    );
  } catch (error) {
    // IndexedDB can be blocked (e.g. some private browsing modes): explain instead of a blank page.
    console.error(error);
    root.render(
      <main
        style={{
          padding: 24,
          fontFamily: 'system-ui',
          maxWidth: 520,
          margin: '20vh auto',
          textAlign: 'center',
        }}
      >
        <h1>CoachBoard</h1>
        <p>Local storage is unavailable. Private browsing may block it.</p>
        <p lang="fr">Le stockage local est indisponible. La navigation privée peut le bloquer.</p>
      </main>,
    );
  }
}

void bootstrap();
