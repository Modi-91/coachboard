import { useTranslation } from 'react-i18next';
import { CheckCircle2, CircleAlert, Loader2, Wrench } from 'lucide-react';
import type { AgentStep } from '@/core/agent';
import { cn } from '@/ui/cn';
import { stepElementId, stepsElementId } from './stepIds';

function compactInput(input: unknown): string {
  if (!input || typeof input !== 'object' || Object.keys(input).length === 0) return '';
  const text = JSON.stringify(input);
  return text.length > 160 ? `${text.slice(0, 157)}…` : text;
}

/** Transparency: every tool the agent called, with its parameters and what it returned. */
export function AgentSteps({ entryId, steps }: { entryId: string; steps: AgentStep[] }) {
  const { t } = useTranslation();
  if (steps.length === 0) return null;
  return (
    <details id={stepsElementId(entryId)} className="border-border rounded-xl border">
      <summary className="text-muted flex min-h-11 cursor-pointer items-center gap-2 px-3 text-sm font-medium">
        <Wrench className="size-4" aria-hidden />
        {t('assistant.steps', { count: steps.length })}
      </summary>
      <ol className="flex flex-col gap-2 px-3 pb-3">
        {steps.map((step) => {
          const input = compactInput(step.input);
          return (
            <li
              key={step.ref}
              id={stepElementId(entryId, step.ref)}
              className="bg-surface-2 rounded-lg p-2.5 text-sm transition-shadow target:ring-2"
            >
              <div className="flex items-start gap-2">
                <span className="bg-accent/15 text-accent inline-flex min-w-6 shrink-0 justify-center rounded-md px-1 text-xs leading-5 font-semibold tabular-nums">
                  {step.ref}
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex items-center gap-1.5 font-medium">
                    {step.status === 'running' ? (
                      <Loader2 className="text-muted size-4 animate-spin" aria-hidden />
                    ) : step.status === 'done' ? (
                      <CheckCircle2 className="text-made size-4" aria-hidden />
                    ) : (
                      <CircleAlert className="text-missed size-4" aria-hidden />
                    )}
                    <span>
                      {t(`assistant.tools.${step.name}`, { defaultValue: step.name || '?' })}
                    </span>
                    <code className="text-muted truncate font-mono text-xs">{step.name}</code>
                  </div>
                  {input ? (
                    <code className="text-muted font-mono text-xs break-all">{input}</code>
                  ) : null}
                  {step.output ? (
                    <p>
                      {t(
                        `assistant.summary.${step.output.summary.key}`,
                        step.output.summary.values,
                      )}
                    </p>
                  ) : null}
                  {step.error ? <p className="text-missed">{step.error}</p> : null}
                  {step.output ? (
                    <details>
                      <summary className="text-accent cursor-pointer text-xs font-semibold">
                        {t('assistant.showData')}
                      </summary>
                      <pre
                        className={cn(
                          'bg-bg border-border mt-1 max-h-64 overflow-auto rounded-md border p-2 font-mono text-[11px] leading-snug',
                        )}
                      >
                        {JSON.stringify(step.output.data, null, 2)}
                      </pre>
                    </details>
                  ) : null}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </details>
  );
}
