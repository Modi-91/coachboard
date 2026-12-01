import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ShieldCheck } from 'lucide-react';
import { detectLanguage, type Language } from '@/core/schemas/settings';
import { useSettings } from '@/app/settings-context';
import { changeLanguage } from '@/i18n';
import { Button } from '@/ui/components/Button';
import { Logo } from '@/ui/components/Logo';
import { cn } from '@/ui/cn';

const LANGUAGES: Array<{ value: Language; native: string; flag: string }> = [
  { value: 'en', native: 'English', flag: 'EN' },
  { value: 'fr', native: 'Français', flag: 'FR' },
];

/** First-launch screen: pick a language (browser language preselected). */
export function LanguageScreen() {
  const { t } = useTranslation();
  const { update } = useSettings();
  const [choice, setChoice] = useState<Language>(() =>
    detectLanguage(navigator.languages ?? [navigator.language]),
  );
  const [saving, setSaving] = useState(false);

  const select = (language: Language) => {
    setChoice(language);
    void changeLanguage(language); // live preview of the texts
  };

  return (
    <main className="safe-top safe-bottom flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="flex w-full max-w-md animate-[cb-pop_240ms_ease-out] flex-col gap-8">
        <div className="flex flex-col items-center gap-4 text-center">
          <Logo className="size-20 drop-shadow-[0_8px_24px_rgba(255,122,26,0.35)]" />
          <h1 className="text-3xl font-bold tracking-tight">{t('onboarding.title')}</h1>
          <p className="text-muted">{t('onboarding.subtitle')}</p>
        </div>

        <div role="radiogroup" aria-label="Language / Langue" className="flex flex-col gap-3">
          {LANGUAGES.map((language) => {
            const selected = language.value === choice;
            return (
              <button
                key={language.value}
                type="button"
                role="radio"
                aria-checked={selected}
                lang={language.value}
                onClick={() => select(language.value)}
                className={cn(
                  'flex min-h-16 items-center gap-4 rounded-2xl border-2 px-5 text-left text-lg font-semibold transition-colors',
                  selected
                    ? 'border-accent bg-accent/10'
                    : 'border-border bg-surface hover:border-muted',
                )}
              >
                <span className="tabular bg-surface-2 text-muted flex size-10 items-center justify-center rounded-lg text-sm font-bold">
                  {language.flag}
                </span>
                <span className="flex-1">{language.native}</span>
                {selected ? <Check className="text-accent size-6" aria-hidden /> : null}
              </button>
            );
          })}
        </div>

        <Button
          size="xl"
          block
          disabled={saving}
          onClick={async () => {
            setSaving(true);
            await update({ language: choice });
          }}
        >
          {t('onboarding.continue')}
        </Button>

        <p className="text-muted flex items-center justify-center gap-2 text-center text-sm">
          <ShieldCheck className="text-made size-4 shrink-0" aria-hidden />
          {t('onboarding.privacy')}
        </p>
      </div>
    </main>
  );
}
