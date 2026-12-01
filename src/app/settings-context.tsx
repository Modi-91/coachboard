import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { AppSettings } from '@/core/schemas/settings';
import { settingsRepository } from '@/db/settings';
import { changeLanguage } from '@/i18n';
import { applyTheme } from './theme';

interface SettingsApi {
  settings: AppSettings;
  update: (patch: Partial<Omit<AppSettings, 'deviceId'>>) => Promise<void>;
}

const SettingsContext = createContext<SettingsApi | null>(null);

export function SettingsProvider({
  initial,
  children,
}: {
  initial: AppSettings;
  children: ReactNode;
}) {
  const [settings, setSettings] = useState(initial);

  useEffect(() => applyTheme(settings.theme), [settings.theme]);

  const update = useCallback<SettingsApi['update']>(async (patch) => {
    const next = await settingsRepository.update(patch);
    if (patch.language) await changeLanguage(patch.language);
    setSettings(next);
  }, []);

  const value = useMemo(() => ({ settings, update }), [settings, update]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useSettings(): SettingsApi {
  const context = useContext(SettingsContext);
  if (!context) throw new Error('useSettings must be used inside <SettingsProvider>');
  return context;
}
