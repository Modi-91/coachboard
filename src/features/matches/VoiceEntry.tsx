import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, Check, Loader2, Mic, Send, Sparkles } from 'lucide-react';
import type { MatchState } from '@/core/match/replay';
import type { Match } from '@/core/schemas/match';
import { planActions, type Interpretation, type MatchAction } from '@/core/voice';
import { Button } from '@/ui/components/Button';
import { Dialog, DialogBody } from '@/ui/components/Dialog';
import { cn } from '@/ui/cn';
import { tapFeedback } from '@/ui/haptics';
import { useToast } from '@/ui/toast';
import type { MatchContext } from './useMatch';
import { describeAction } from './labels';
import { useInterpret } from './useInterpret';
import { useSpeech } from './useSpeech';

/**
 * Voice and text entry: the coach says (or types) "23 marque à 3 points", sees what was
 * understood, and records it with one tap. Nothing is written before that tap.
 */
export function VoiceEntry({
  match,
  state,
  run,
}: {
  match: Match;
  state: MatchState;
  run: MatchContext['run'];
}) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const [text, setText] = useState('');
  const [result, setResult] = useState<Interpretation | null>(null);
  const [heard, setHeard] = useState('');
  const { interpret, busy } = useInterpret(match, state);

  const submit = async (phrase: string) => {
    const clean = phrase.trim();
    if (!clean || busy) return;
    setHeard(clean);
    const interpretation = await interpret(clean);
    setResult(interpretation);
    setText('');
  };

  const speech = useSpeech(i18n.language, (spoken) => void submit(spoken));

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submit(text);
  };

  return (
    <>
      <form onSubmit={onSubmit} className="flex items-center gap-2">
        {speech.supported ? (
          <button
            type="button"
            aria-label={speech.listening ? t('voice.stop') : t('voice.speak')}
            aria-pressed={speech.listening}
            onClick={() => {
              tapFeedback();
              if (speech.listening) speech.stop();
              else speech.start();
            }}
            className={cn(
              'flex size-14 shrink-0 items-center justify-center rounded-2xl border transition-transform active:scale-95',
              speech.listening
                ? 'border-missed bg-missed text-on-status animate-pulse'
                : 'border-accent/50 bg-accent/12 text-text',
            )}
          >
            <Mic className="size-6" aria-hidden />
          </button>
        ) : null}
        <label className="sr-only" htmlFor="voice-text">
          {t('voice.inputLabel')}
        </label>
        <input
          id="voice-text"
          value={speech.listening ? speech.interim : text}
          onChange={(e) => setText(e.target.value)}
          placeholder={speech.listening ? t('voice.listening') : t('voice.placeholder')}
          autoComplete="off"
          enterKeyHint="send"
          readOnly={speech.listening}
          className="bg-surface-2 text-text placeholder:text-muted/70 focus:border-accent border-border min-h-14 min-w-0 flex-1 rounded-2xl border px-3.5 text-base focus:outline-none"
        />
        <button
          type="submit"
          aria-label={t('voice.send')}
          disabled={busy || !text.trim()}
          className="border-border bg-surface text-text flex size-14 shrink-0 items-center justify-center rounded-2xl border disabled:opacity-40"
        >
          {busy ? (
            <Loader2 className="size-5 animate-spin" aria-hidden />
          ) : (
            <Send className="size-5" aria-hidden />
          )}
        </button>
      </form>
      {busy ? (
        <p className="text-muted flex items-center gap-2 text-sm" role="status">
          <Sparkles className="size-4" aria-hidden />
          {t('voice.thinking')}
        </p>
      ) : null}
      {speech.error ? (
        <p className="text-warning text-sm" role="alert">
          {t(`voice.speechErrors.${speech.error}`)}
        </p>
      ) : null}

      <Dialog
        open={result !== null}
        onClose={() => setResult(null)}
        title={t('voice.confirmTitle')}
      >
        {result ? (
          <DialogBody>
            <ConfirmActions
              key={heard}
              heard={heard}
              result={result}
              match={match}
              state={state}
              onCancel={() => setResult(null)}
              onConfirm={async (actions) => {
                let recorded = 0;
                for (const action of actions) {
                  try {
                    await run((c) => {
                      const [planned] = planActions([action], c);
                      if (planned?.status !== 'ready') throw new Error('not ready');
                      return planned.event;
                    });
                    recorded += 1;
                  } catch {
                    // Checked again at recording time: a rule may have changed meanwhile.
                  }
                }
                setResult(null);
                tapFeedback(15);
                toast.show(
                  recorded === actions.length
                    ? t('voice.recorded', { count: recorded })
                    : t('voice.partlyRecorded', { recorded, total: actions.length }),
                  { tone: recorded === actions.length ? 'success' : 'error' },
                );
              }}
            />
          </DialogBody>
        ) : null}
      </Dialog>
    </>
  );
}

function ConfirmActions({
  heard,
  result,
  match,
  state,
  onConfirm,
  onCancel,
}: {
  heard: string;
  result: Interpretation;
  match: Match;
  state: MatchState;
  onConfirm: (actions: MatchAction[]) => Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [values, setValues] = useState<Record<number, 2 | 3>>({});
  const [saving, setSaving] = useState(false);

  // A shot said without its value gets it from the buttons below, then is checked again.
  const resolved = result.actions.map((planned, index) => {
    const value = values[index];
    if (planned.status === 'incomplete' && value && planned.action.type === 'shot') {
      const action = { ...planned.action, value };
      return planActions([action], { match, state })[0]!;
    }
    return planned;
  });
  const ready = resolved.filter((p) => p.status === 'ready');
  const waiting = resolved.some((p) => p.status === 'incomplete');

  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted text-sm">
        {t('voice.heard')} <span className="text-text italic">« {heard} »</span>
        {result.source === 'ai' ? (
          <span className="text-accent ml-2 inline-flex items-center gap-1 text-xs font-semibold">
            <Sparkles className="size-3.5" aria-hidden />
            {t('voice.byAi')}
          </span>
        ) : null}
      </p>

      {resolved.length > 0 ? (
        <ul className="flex flex-col gap-2" aria-label={t('voice.understood')}>
          {resolved.map((planned, index) => (
            <li
              key={index}
              className={cn(
                'rounded-xl border p-3',
                planned.status === 'error'
                  ? 'border-missed/50 bg-missed/10'
                  : planned.status === 'incomplete'
                    ? 'border-warning/50 bg-warning/10'
                    : 'border-border bg-surface-2',
              )}
            >
              <p className="flex items-center gap-2 font-semibold">
                {planned.status === 'ready' ? (
                  <Check className="text-made size-5 shrink-0" aria-hidden />
                ) : (
                  <AlertCircle
                    className={cn(
                      'size-5 shrink-0',
                      planned.status === 'error' ? 'text-missed' : 'text-warning',
                    )}
                    aria-hidden
                  />
                )}
                {describeAction(t, match, planned.action)}
              </p>
              {planned.status === 'error' ? (
                <p className="text-missed mt-1 text-sm">{t(`errors.${planned.code}`)}</p>
              ) : null}
              {planned.status === 'incomplete' ? (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <p className="text-muted col-span-2 text-sm">{t('voice.whichValue')}</p>
                  {([2, 3] as const).map((value) => (
                    <Button
                      key={value}
                      variant="secondary"
                      onClick={() => setValues((v) => ({ ...v, [index]: value }))}
                    >
                      {value === 2 ? t('live.twoPoints') : t('live.threePoints')}
                    </Button>
                  ))}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {result.notUnderstood.length > 0 ? (
        <p className="text-muted text-sm">
          {t('voice.notUnderstood', { text: result.notUnderstood.join(' · ') })}
        </p>
      ) : null}
      {result.aiError ? <p className="text-muted text-sm">{t('voice.aiUnavailable')}</p> : null}
      {resolved.length === 0 ? <p className="text-sm">{t('voice.nothing')}</p> : null}

      <div className="grid grid-cols-2 gap-3">
        <Button variant="secondary" size="lg" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
        <Button
          size="lg"
          disabled={ready.length === 0 || waiting || saving}
          onClick={async () => {
            setSaving(true);
            await onConfirm(ready.map((p) => p.action));
            setSaving(false);
          }}
        >
          {t('voice.confirm', { count: ready.length })}
        </Button>
      </div>
    </div>
  );
}
