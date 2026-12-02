/**
 * Model evaluation of the coach assistant (second level, run by hand, never in CI).
 *
 * Runs every golden question of src/core/eval/cases.ts on the demo data, several times,
 * with a real model, and grades each answer with code. Your own key is used, from your
 * computer: nothing goes through a server of this project.
 *
 *   EVAL_API_KEY=sk-ant-... npm run eval
 *   EVAL_PROVIDER=openai EVAL_MODEL=gpt-5 EVAL_API_KEY=sk-... npm run eval
 *   EVAL_PROVIDER=ollama EVAL_MODEL=qwen3 npm run eval
 *
 * Options: EVAL_RUNS (default 3), EVAL_CASES (comma-separated ids), EVAL_BASE_URL
 * (compatible and Ollama), EVAL_EFFORT (Claude: low, medium, high).
 * Results: eval/results/<model>.md and .json (committed), full answers in eval/results/raw.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import {
  anonymizeText,
  KNOWN_PRICES,
  runAgent,
  SYSTEM_PROMPT_VERSION,
  TOOL_DESCRIPTIONS_VERSION,
  ZERO_USAGE,
  type ChatProvider,
} from '@/core/agent';
import { demoAgentContext } from '@/core/demo';
import { EVAL_CASES, gradeRun, summarize, toMarkdown, type CaseRun } from '@/core/eval';
import {
  AI_PROVIDERS,
  DEFAULT_BASE_URLS,
  DEFAULT_MODELS,
  type AiProviderId,
} from '@/core/schemas/ai';
import { createOpenAiCompatibleProvider } from '@/ai/providers/openai';
import { createAnthropicProvider, type Effort } from '@/ai/providers/anthropic';

const env = process.env;
const providerId = (env.EVAL_PROVIDER ?? 'anthropic') as AiProviderId;
const model = env.EVAL_MODEL ?? DEFAULT_MODELS[providerId];
const apiKey =
  env.EVAL_API_KEY ??
  (providerId === 'anthropic'
    ? env.ANTHROPIC_API_KEY
    : providerId === 'openai'
      ? env.OPENAI_API_KEY
      : '') ??
  '';
const runs = Number(env.EVAL_RUNS ?? 3);
const only = env.EVAL_CASES?.split(',').map((id) => id.trim());
const cases = EVAL_CASES.filter((c) => !only || only.includes(c.id));

function setupError(): string | null {
  if (!AI_PROVIDERS.includes(providerId))
    return `EVAL_PROVIDER must be one of ${AI_PROVIDERS.join(', ')}.`;
  if (!model) return 'Set EVAL_MODEL.';
  if ((providerId === 'anthropic' || providerId === 'openai') && !apiKey)
    return 'Set EVAL_API_KEY.';
  if (providerId === 'compatible' && !env.EVAL_BASE_URL) return 'Set EVAL_BASE_URL.';
  if (!Number.isInteger(runs) || runs < 1) return 'EVAL_RUNS must be a positive integer.';
  if (cases.length === 0) return `No case matches EVAL_CASES (${env.EVAL_CASES}).`;
  return null;
}

function createProvider(): ChatProvider {
  if (providerId === 'anthropic') {
    return createAnthropicProvider({
      apiKey: apiKey!,
      model,
      effort: (env.EVAL_EFFORT ?? 'medium') as Effort,
    });
  }
  const baseUrl =
    env.EVAL_BASE_URL ??
    (providerId === 'openai' ? DEFAULT_BASE_URLS.openai : DEFAULT_BASE_URLS.ollama);
  return createOpenAiCompatibleProvider({
    baseUrl,
    apiKey: apiKey ?? '',
    model,
    tokenParam: providerId === 'openai' ? 'max_completion_tokens' : 'max_tokens',
  });
}

const problem = setupError();

it.skipIf(problem !== null)('agent evaluation', { timeout: 0 }, async () => {
  const provider = createProvider();
  const base = demoAgentContext();
  const results: CaseRun[] = [];
  const raw: unknown[] = [];

  for (const testCase of cases) {
    const ctx = testCase.context ? testCase.context(base) : base;
    for (let run = 1; run <= runs; run += 1) {
      const question = ctx.anonymize
        ? anonymizeText(testCase.question, ctx.roster)
        : testCase.question;
      try {
        const result = await runAgent({ provider, ctx, language: testCase.language, question });
        const grade = gradeRun(testCase, result, ctx);
        results.push({
          caseId: testCase.id,
          run,
          grade,
          answer: result.answer,
          tools: result.steps.map((s) => s.name),
          usage: result.usage,
        });
        raw.push({
          case: testCase.id,
          run,
          question,
          answer: result.answer,
          steps: result.steps,
          grade,
        });
        const failed = grade.checks.filter((c) => !c.ok).map((c) => c.name);
        console.log(
          `${grade.pass ? 'PASS' : 'FAIL'} ${testCase.id} #${run}${failed.length ? `  (${failed.join('; ')})` : ''}`,
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        results.push({
          caseId: testCase.id,
          run,
          grade: { pass: false, checks: [] },
          answer: '',
          tools: [],
          usage: ZERO_USAGE,
          error: message,
        });
        console.log(`ERROR ${testCase.id} #${run}: ${message}`);
      }
    }
  }

  const report = summarize(
    cases,
    results,
    {
      provider: providerId,
      model,
      date: new Date().toISOString().slice(0, 10),
      runsPerCase: runs,
      promptVersion: SYSTEM_PROMPT_VERSION,
      toolsVersion: TOOL_DESCRIPTIONS_VERSION,
    },
    providerId === 'ollama' ? { input: 0, output: 0 } : (KNOWN_PRICES[model] ?? null),
  );
  const name = model.replace(/[^a-zA-Z0-9.-]+/g, '-');
  mkdirSync('eval/results/raw', { recursive: true });
  writeFileSync(`eval/results/${name}.md`, toMarkdown(report));
  writeFileSync(`eval/results/${name}.json`, `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(`eval/results/raw/${name}.json`, `${JSON.stringify(raw, null, 2)}\n`);
  console.log(`\n${toMarkdown(report)}`);
});

it.runIf(problem !== null)('agent evaluation setup', () => {
  console.log(`Evaluation skipped: ${problem}\nSee the top of eval/agent.eval.ts.`);
});
