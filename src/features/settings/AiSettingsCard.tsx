import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  CircleHelp,
  ExternalLink,
  KeyRound,
  Loader2,
  PlugZap,
  ShieldAlert,
  Sparkles,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { KNOWN_PRICES } from '@/core/agent';
import { AI_PROVIDERS, EFFORTS, type AiProviderId, type AiSettings } from '@/core/schemas/ai';
import { aiRepository } from '@/db/ai';
import { createProvider, modelOf, needsKey } from '@/ai/config';
import { useAi } from '@/ai/useAi';
import { providerErrorText } from '@/features/assistant/providerErrors';
import { Button, IconButton } from '@/ui/components/Button';
import { Card, SectionTitle } from '@/ui/components/Card';
import { TextField } from '@/ui/components/Field';
import { Segmented } from '@/ui/components/Segmented';
import { cn } from '@/ui/cn';

const PROVIDER_LABELS: Record<AiProviderId, string> = {
  anthropic: 'Claude',
  openai: 'OpenAI',
  compatible: 'Compatible',
  ollama: 'Ollama',
};

/** On the free local default, recommend the coach's own key, Claude first. */
function OwnKeyAdvice({ onUseClaude }: { onUseClaude: () => void }) {
  const { t } = useTranslation();
  return (
    <Notice tone="neutral" icon={<Sparkles className="text-accent size-4" aria-hidden />}>
      <p className="font-medium">{t('ai.ownKey.title')}</p>
      <p className="text-muted">{t('ai.ownKey.body')}</p>
      <Button
        variant="secondary"
        className="self-start"
        icon={<KeyRound className="size-4" aria-hidden />}
        onClick={onUseClaude}
      >
        {t('ai.ownKey.button')}
      </Button>
    </Notice>
  );
}

const ANTHROPIC_MODELS = Object.keys(KNOWN_PRICES);

/** Text field that saves when it loses focus (no database write on every keystroke). */
function DraftField({
  value,
  onCommit,
  ...props
}: {
  value: string;
  onCommit: (value: string) => void;
  label: string;
  hint?: ReactNode;
  placeholder?: string;
  list?: string;
  inputMode?: 'url' | 'text' | 'decimal' | 'numeric';
  type?: string;
}) {
  const [draft, setDraft] = useState(value);
  // Saved value changed elsewhere (other provider, reset): show it.
  const [shown, setShown] = useState(value);
  if (value !== shown) {
    setShown(value);
    setDraft(value);
  }
  return (
    <TextField
      {...props}
      value={draft}
      autoComplete="off"
      spellCheck={false}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => draft !== value && onCommit(draft.trim())}
    />
  );
}

type TestState =
  | { status: 'idle' }
  | { status: 'running' }
  | { status: 'ok'; modelFound: boolean | null }
  | { status: 'error'; text: string };

function Notice({
  tone,
  icon,
  children,
}: {
  tone: 'warning' | 'made' | 'missed' | 'neutral';
  icon: ReactNode;
  children: ReactNode;
}) {
  const tones = {
    warning: 'border-warning/40 bg-warning/10',
    made: 'border-made/40 bg-made/10',
    missed: 'border-missed/40 bg-missed/10',
    neutral: 'border-border bg-surface-2',
  };
  return (
    <div className={cn('flex gap-3 rounded-xl border p-3 text-sm', tones[tone])}>
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="flex min-w-0 flex-col gap-1.5">{children}</div>
    </div>
  );
}

function OllamaHelp() {
  const { t } = useTranslation();
  const origin = globalThis.location?.origin ?? 'https://modi-91.github.io';
  const commands = [
    { os: 'macOS', cmd: `launchctl setenv OLLAMA_ORIGINS "${origin}"` },
    { os: 'Windows (PowerShell)', cmd: `setx OLLAMA_ORIGINS "${origin}"` },
    { os: 'Linux', cmd: `OLLAMA_ORIGINS="${origin}" ollama serve` },
  ];
  return (
    <Notice tone="neutral" icon={<PlugZap className="text-accent size-4" aria-hidden />}>
      <p className="font-medium">{t('ai.ollama.title')}</p>
      <p className="text-muted">{t('ai.ollama.sameComputer')}</p>
      <p className="text-muted">{t('ai.ollama.origins')}</p>
      <ul className="flex flex-col gap-1.5">
        {commands.map(({ os, cmd }) => (
          <li key={os}>
            <span className="text-muted text-xs">{os}</span>
            <code className="bg-bg border-border block overflow-x-auto rounded-lg border px-2 py-1.5 font-mono text-xs whitespace-pre">
              {cmd}
            </code>
          </li>
        ))}
      </ul>
      <p className="text-muted">{t('ai.ollama.restart')}</p>
    </Notice>
  );
}

/** Where each provider hands out API keys. */
const KEY_PAGES: Record<Exclude<AiProviderId, 'ollama'>, { name: string; url: string }[]> = {
  anthropic: [{ name: 'Anthropic Console', url: 'https://console.anthropic.com/settings/keys' }],
  openai: [{ name: 'OpenAI Platform', url: 'https://platform.openai.com/api-keys' }],
  compatible: [
    { name: 'Mistral', url: 'https://console.mistral.ai/api-keys' },
    { name: 'Groq', url: 'https://console.groq.com/keys' },
    { name: 'OpenRouter', url: 'https://openrouter.ai/keys' },
  ],
};

function KeyHelp({ provider }: { provider: Exclude<AiProviderId, 'ollama'> }) {
  const { t } = useTranslation();
  return (
    <Notice tone="neutral" icon={<CircleHelp className="text-accent size-4" aria-hidden />}>
      <p className="font-medium">{t('ai.keyHelp.title')}</p>
      <ol className="text-muted flex list-decimal flex-col gap-1 pl-4">
        <li>{t('ai.keyHelp.step1')}</li>
        <li>{t('ai.keyHelp.step2')}</li>
        <li>{t('ai.keyHelp.step3')}</li>
        <li>{t('ai.keyHelp.step4')}</li>
      </ol>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {KEY_PAGES[provider].map((page) => (
          <a
            key={page.url}
            href={page.url}
            target="_blank"
            rel="noreferrer"
            className="text-accent inline-flex min-h-11 items-center gap-1.5 font-semibold hover:underline"
          >
            {page.name}
            <ExternalLink className="size-4" aria-hidden />
          </a>
        ))}
      </div>
    </Notice>
  );
}

function KeySection({ provider, keyMask }: { provider: AiProviderId; keyMask: string | null }) {
  const { t } = useTranslation();
  const [key, setKey] = useState('');
  const [help, setHelp] = useState(false);
  if (provider === 'ollama') return <p className="text-muted text-sm">{t('ai.key.notNeeded')}</p>;

  if (keyMask) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm">
          <KeyRound className="text-made size-4" aria-hidden />
          <span>{t('ai.key.saved')}</span>
          <code className="bg-surface-2 rounded-md px-2 py-0.5 font-mono text-xs">{keyMask}</code>
        </div>
        <Button
          variant="secondary"
          icon={<Trash2 className="size-4" aria-hidden />}
          onClick={() => void aiRepository.deleteKey(provider)}
        >
          {t('ai.key.delete')}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!key.trim()) return;
          void aiRepository.setKey(provider, key).then(() => setKey(''));
        }}
      >
        <TextField
          className="w-full max-w-xs min-w-0 flex-1"
          label={needsKey(provider) ? t('ai.key.label') : t('ai.key.optional')}
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={key}
          placeholder={provider === 'anthropic' ? 'sk-ant-…' : 'sk-…'}
          onChange={(event) => setKey(event.target.value)}
        />
        <IconButton
          label={t('ai.keyHelp.button')}
          aria-expanded={help}
          className={cn('border-border border', help && 'text-accent border-accent')}
          onClick={() => setHelp((open) => !open)}
        >
          <CircleHelp className="size-5" aria-hidden />
        </IconButton>
        <Button type="submit" className="w-full sm:w-auto" disabled={!key.trim()}>
          {t('ai.key.save')}
        </Button>
      </form>
      {help ? <KeyHelp provider={provider} /> : null}
    </div>
  );
}

function TestConnection({ settings }: { settings: AiSettings }) {
  const { t } = useTranslation();
  const [test, setTest] = useState<TestState>({ status: 'idle' });
  // A previous result says nothing about new settings.
  const [tested, setTested] = useState(settings);
  if (tested !== settings) {
    setTested(settings);
    setTest({ status: 'idle' });
  }

  const run = async () => {
    setTest({ status: 'running' });
    try {
      const key = await aiRepository.getKey(settings.provider);
      const provider = await createProvider(settings, key);
      const check = await provider.testConnection(AbortSignal.timeout(15000));
      setTest({ status: 'ok', modelFound: check.modelFound });
    } catch (error) {
      setTest({ status: 'error', text: providerErrorText(t, error, settings.provider) });
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <Button
        variant="secondary"
        className="self-start"
        disabled={test.status === 'running'}
        icon={
          test.status === 'running' ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <PlugZap className="size-4" aria-hidden />
          )
        }
        onClick={() => void run()}
      >
        {t('ai.test.button')}
      </Button>
      <div aria-live="polite">
        {test.status === 'ok' ? (
          <Notice
            tone={test.modelFound === false ? 'warning' : 'made'}
            icon={
              test.modelFound === false ? (
                <TriangleAlert className="text-warning size-4" aria-hidden />
              ) : (
                <CheckCircle2 className="text-made size-4" aria-hidden />
              )
            }
          >
            <p className="font-medium">{t('ai.test.ok')}</p>
            {test.modelFound === false ? (
              <p>{t('ai.test.modelMissing', { model: modelOf(settings) })}</p>
            ) : null}
          </Notice>
        ) : null}
        {test.status === 'error' ? (
          <Notice tone="missed" icon={<TriangleAlert className="text-missed size-4" aria-hidden />}>
            <p>{test.text}</p>
          </Notice>
        ) : null}
      </div>
    </div>
  );
}

function NumberField({
  label,
  value,
  min,
  max,
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onCommit: (value: number) => void;
}) {
  return (
    <DraftField
      label={label}
      value={String(value)}
      inputMode="numeric"
      hint={`${min} – ${max.toLocaleString()}`}
      onCommit={(raw) => {
        const n = Math.round(Number(raw));
        if (Number.isFinite(n)) onCommit(Math.min(max, Math.max(min, n)));
      }}
    />
  );
}

/** BYOK settings: provider, model, key, connection test, privacy and limits. */
export function AiSettingsCard() {
  const { t } = useTranslation();
  const { state, update } = useAi();
  if (!state) return null;
  const { settings, keyMask } = state;
  const provider = settings.provider;
  const save = (patch: Partial<AiSettings>) => void update(patch);
  const priceKnown = provider === 'ollama' || modelOf(settings) in KNOWN_PRICES;

  return (
    <Card className="flex flex-col gap-5 lg:col-span-2">
      <div>
        <SectionTitle className="mb-1">{t('ai.title')}</SectionTitle>
        <p className="text-muted text-sm">{t('ai.intro')}</p>
      </div>

      <Segmented<AiProviderId>
        label={t('ai.provider')}
        value={provider}
        options={AI_PROVIDERS.map((value) => ({
          value,
          label:
            value === 'ollama'
              ? t('ai.providerDefault', { name: 'Ollama' })
              : PROVIDER_LABELS[value],
        }))}
        onChange={(value) => save({ provider: value })}
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <DraftField
          key={`model-${provider}`}
          label={t('ai.model')}
          value={settings.models[provider]}
          list={provider === 'anthropic' ? 'anthropic-models' : undefined}
          placeholder={t(`ai.modelPlaceholder.${provider}`)}
          hint={t(`ai.modelHint.${provider}`)}
          onCommit={(value) => save({ models: { ...settings.models, [provider]: value } })}
        />
        {provider === 'compatible' || provider === 'ollama' ? (
          <DraftField
            key={`url-${provider}`}
            label={t('ai.baseUrl')}
            inputMode="url"
            value={settings.baseUrls[provider]}
            placeholder={provider === 'compatible' ? 'https://api.mistral.ai/v1' : undefined}
            hint={t(`ai.baseUrlHint.${provider}`)}
            onCommit={(value) => save({ baseUrls: { ...settings.baseUrls, [provider]: value } })}
          />
        ) : null}
        <datalist id="anthropic-models">
          {ANTHROPIC_MODELS.map((model) => (
            <option key={model} value={model} />
          ))}
        </datalist>
      </div>

      {provider === 'compatible' ? (
        <Notice tone="neutral" icon={<ShieldAlert className="text-muted size-4" aria-hidden />}>
          <p>{t('ai.corsNote')}</p>
        </Notice>
      ) : null}

      <KeySection provider={provider} keyMask={keyMask} />

      {provider === 'ollama' ? (
        <OwnKeyAdvice onUseClaude={() => save({ provider: 'anthropic' })} />
      ) : null}

      <Notice tone="warning" icon={<ShieldAlert className="text-warning size-4" aria-hidden />}>
        <p className="font-medium">{t('ai.warning.title')}</p>
        <p>{t('ai.warning.storage')}</p>
        <p>{t('ai.warning.limit')}</p>
        <p>{t('ai.warning.data')}</p>
      </Notice>

      {provider === 'ollama' ? <OllamaHelp /> : null}

      <TestConnection settings={settings} />

      <label className="border-border flex cursor-pointer items-start gap-3 rounded-xl border p-3">
        <input
          type="checkbox"
          className="accent-accent mt-1 size-5 shrink-0"
          checked={settings.anonymize}
          onChange={(event) => save({ anonymize: event.target.checked })}
        />
        <span className="flex flex-col gap-0.5">
          <span className="font-medium">{t('ai.anonymize.label')}</span>
          <span className="text-muted text-sm">{t('ai.anonymize.hint')}</span>
        </span>
      </label>

      <details className="group">
        <summary className="text-accent flex min-h-12 cursor-pointer items-center font-semibold">
          {t('ai.advanced.title')}
        </summary>
        <div className="mt-2 flex flex-col gap-4">
          {provider === 'anthropic' ? (
            <Segmented
              label={t('ai.advanced.effort')}
              value={settings.effort}
              options={EFFORTS.map((value) => ({
                value,
                label: t(`ai.advanced.efforts.${value}`),
              }))}
              onChange={(effort) => save({ effort })}
            />
          ) : (
            <Segmented
              label={t('ai.advanced.toolMode')}
              value={settings.toolMode}
              options={(['auto', 'text'] as const).map((value) => ({
                value,
                label: t(`ai.advanced.toolModes.${value}`),
              }))}
              onChange={(toolMode) => save({ toolMode })}
            />
          )}
          {provider !== 'anthropic' ? (
            <p className="text-muted -mt-2 text-sm">{t('ai.advanced.toolModeHint')}</p>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <NumberField
              label={t('ai.advanced.maxSteps')}
              value={settings.maxSteps}
              min={1}
              max={15}
              onCommit={(maxSteps) => save({ maxSteps })}
            />
            <NumberField
              label={t('ai.advanced.maxTokens')}
              value={settings.maxTotalTokens}
              min={10_000}
              max={1_000_000}
              onCommit={(maxTotalTokens) => save({ maxTotalTokens })}
            />
          </div>
          {priceKnown ? null : (
            <div className="grid gap-4 sm:grid-cols-2">
              <DraftField
                label={t('ai.advanced.priceInput')}
                inputMode="decimal"
                value={settings.customPrice ? String(settings.customPrice.input) : ''}
                hint={t('ai.advanced.priceHint')}
                onCommit={(raw) => {
                  const input = Number(raw.replace(',', '.'));
                  save({
                    customPrice:
                      raw && Number.isFinite(input)
                        ? { input, output: settings.customPrice?.output ?? 0 }
                        : null,
                  });
                }}
              />
              <DraftField
                label={t('ai.advanced.priceOutput')}
                inputMode="decimal"
                value={settings.customPrice ? String(settings.customPrice.output) : ''}
                onCommit={(raw) => {
                  const output = Number(raw.replace(',', '.'));
                  save({
                    customPrice:
                      raw && Number.isFinite(output)
                        ? { input: settings.customPrice?.input ?? 0, output }
                        : null,
                  });
                }}
              />
            </div>
          )}
        </div>
      </details>
    </Card>
  );
}
