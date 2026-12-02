import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  addUsage,
  anonymizeText,
  estimateCost,
  ProviderError,
  runAgent,
  totalTokens,
  unsourcedNumbers,
  ZERO_USAGE,
  type AgentContext,
  type AgentMessage,
  type AgentStep,
  type AgentStop,
  type ToolMode,
  type Usage,
} from '@/core/agent';
import { aiRepository } from '@/db/ai';
import { createProvider, priceOf } from '@/ai/config';
import { providerErrorText } from './providerErrors';

export interface ChatEntry {
  id: string;
  /** As the coach typed it (the anonymized version is what was sent). */
  question: string;
  status: 'running' | 'done' | 'error' | 'stopped';
  /** Text streamed during the current model turn. */
  live: string;
  answer: string;
  steps: AgentStep[];
  stop?: AgentStop;
  error?: string;
  /** Figures of the answer that no tool result supports. */
  unsourced: string[];
  textMode: boolean;
}

export interface Conversation {
  entries: ChatEntry[];
  usage: Usage;
  /** Estimated cost in US dollars, null when the price is unknown. */
  cost: number | null;
  running: boolean;
  budgetLeft: number;
}

const MAX_OUTPUT_TOKENS = 8_000;

/** One conversation with the agent: history, live progress, tokens and cost. */
export function useAssistant(getContext: () => AgentContext | null) {
  const { t, i18n } = useTranslation();
  const [entries, setEntries] = useState<ChatEntry[]>([]);
  const [usage, setUsage] = useState<Usage>(ZERO_USAGE);
  const [cost, setCost] = useState<number | null>(0);
  const [budget, setBudget] = useState<number | null>(null);
  const history = useRef<AgentMessage[]>([]);
  const nextRef = useRef(1);
  const toolMode = useRef<ToolMode | null>(null);
  const controller = useRef<AbortController | null>(null);
  const usageRef = useRef<Usage>(ZERO_USAGE);

  const patch = (id: string, change: (entry: ChatEntry) => Partial<ChatEntry>) =>
    setEntries((list) => list.map((e) => (e.id === id ? { ...e, ...change(e) } : e)));

  const send = useCallback(
    async (question: string) => {
      const ctx = getContext();
      if (!ctx || controller.current || !question.trim()) return;
      const settings = await aiRepository.loadSettings();
      const key = await aiRepository.getKey(settings.provider);
      const price = priceOf(settings);
      const used = totalTokens(usageRef.current);
      setBudget(settings.maxTotalTokens);

      const id = crypto.randomUUID();
      const entry: ChatEntry = {
        id,
        question,
        status: 'running',
        live: '',
        answer: '',
        steps: [],
        unsourced: [],
        textMode: false,
      };
      setEntries((list) => [...list, entry]);
      const abort = new AbortController();
      controller.current = abort;
      const base = usageRef.current;

      try {
        const result = await runAgent({
          provider: await createProvider(settings, key),
          ctx,
          language: i18n.language,
          question: ctx.anonymize ? anonymizeText(question, ctx.roster) : question,
          history: history.current,
          firstRef: nextRef.current,
          toolMode: settings.toolMode === 'text' ? 'text' : (toolMode.current ?? 'native'),
          limits: {
            maxSteps: settings.maxSteps,
            maxTotalTokens: Math.max(0, settings.maxTotalTokens - used),
            maxOutputTokens: MAX_OUTPUT_TOKENS,
          },
          signal: abort.signal,
          onEvent: (event) => {
            if (event.type === 'text') patch(id, (e) => ({ live: e.live + event.delta }));
            if (event.type === 'turn') {
              const total = addUsage(base, event.usage);
              usageRef.current = total;
              setUsage(total);
              setCost(estimateCost(total, price));
              patch(id, () => ({ live: '' }));
            }
            if (event.type === 'step') {
              patch(id, (e) => ({
                steps: [...e.steps.filter((s) => s.ref !== event.step.ref), event.step].sort(
                  (a, b) => a.ref - b.ref,
                ),
              }));
            }
            if (event.type === 'tool_mode') patch(id, () => ({ textMode: true }));
          },
        });
        history.current = result.messages;
        nextRef.current += result.steps.length;
        toolMode.current = result.toolMode;
        patch(id, () => ({
          status: 'done',
          live: '',
          answer: result.answer,
          steps: result.steps,
          stop: result.stop,
          unsourced: unsourcedNumbers(result.answer, result.evidence),
          textMode: result.toolMode === 'text',
        }));
      } catch (error) {
        const aborted = error instanceof ProviderError && error.kind === 'aborted';
        patch(id, () => ({
          status: aborted ? 'stopped' : 'error',
          live: '',
          error: aborted ? undefined : providerErrorText(t, error, settings.provider),
        }));
      } finally {
        controller.current = null;
      }
    },
    [getContext, i18n.language, t],
  );

  const stop = useCallback(() => controller.current?.abort(), []);

  const reset = useCallback(() => {
    controller.current?.abort();
    history.current = [];
    nextRef.current = 1;
    toolMode.current = null;
    usageRef.current = ZERO_USAGE;
    setEntries([]);
    setUsage(ZERO_USAGE);
    setCost(0);
  }, []);

  const conversation: Conversation = {
    entries,
    usage,
    cost,
    running: entries.some((e) => e.status === 'running'),
    budgetLeft: budget === null ? Infinity : budget - totalTokens(usage),
  };
  return { conversation, send, stop, reset };
}
