import {
  numbersIn,
  parseNumber,
  unsourcedNumbers,
  type AgentContext,
  type AgentRun,
} from '../agent';
import type { EvalCase } from './cases';

export interface Check {
  name: string;
  ok: boolean;
  detail?: string;
}

export interface Grade {
  pass: boolean;
  checks: Check[];
}

const lower = (text: string) => text.toLowerCase();

/** True when the answer writes this figure, as is or rounded (comma or dot decimals). */
export function hasNumber(answer: string, value: number): boolean {
  const written = numbersIn(answer).map(parseNumber);
  return written.some(
    (n) => n === value || n === Math.round(value) || n === Math.round(value * 10) / 10,
  );
}

/**
 * Grades one run of one case. Deterministic: no second model judges the answer, only
 * code (tools called, figures present, figures sourced, forbidden words absent).
 */
export function gradeRun(testCase: EvalCase, run: AgentRun, ctx: AgentContext): Grade {
  const { expect } = testCase;
  const checks: Check[] = [];
  const called = run.steps.map((s) => s.name);
  const answer = run.answer;

  checks.push({
    name: 'answered',
    ok: run.stop === 'answered' && answer.trim().length > 0,
    detail: run.stop,
  });

  for (const group of expect.tools ?? []) {
    checks.push({
      name: `tool ${group.join(' | ')}`,
      ok: group.some((name) => called.includes(name)),
      detail: called.join(', ') || 'no tool',
    });
  }
  if (expect.noTools) {
    checks.push({ name: 'no tool', ok: called.length === 0, detail: called.join(', ') });
  }

  for (const value of expect.numbers?.(ctx) ?? []) {
    checks.push({ name: `figure ${value}`, ok: hasNumber(answer, value) });
  }

  const mentions = typeof expect.mentions === 'function' ? expect.mentions(ctx) : expect.mentions;
  for (const group of mentions ?? []) {
    checks.push({
      name: `mentions ${group.join(' | ')}`,
      ok: group.some((word) => lower(answer).includes(lower(word))),
    });
  }
  for (const word of expect.absent ?? []) {
    checks.push({ name: `never says "${word.trim()}"`, ok: !lower(answer).includes(lower(word)) });
  }

  if (expect.draft) {
    const step = run.steps.find(
      (s) => s.status === 'done' && s.output?.draft?.type === expect.draft,
    );
    const draft = step?.output?.draft;
    const content = draft ? (draft.type === 'play' ? draft.play : draft.plan) : null;
    const problem = !content ? 'no valid draft' : (expect.checkDraft?.(content) ?? null);
    checks.push({ name: `draft ${expect.draft}`, ok: problem === null, detail: problem ?? '' });
  }

  // Guardrail checked on every answer: no figure that the tools did not give.
  const invented = unsourcedNumbers(answer, run.evidence);
  checks.push({
    name: 'no invented figure',
    ok: invented.length === 0,
    detail: invented.join(', '),
  });

  return { pass: checks.every((c) => c.ok), checks };
}
