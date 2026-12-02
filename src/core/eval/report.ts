import { addUsage, estimateCost, ZERO_USAGE, type TokenPrice, type Usage } from '../agent';
import type { EvalCase } from './cases';
import type { Grade } from './grade';

export interface CaseRun {
  caseId: string;
  run: number;
  grade: Grade;
  answer: string;
  tools: string[];
  usage: Usage;
  error?: string;
}

export interface EvalMeta {
  provider: string;
  model: string;
  date: string;
  runsPerCase: number;
  promptVersion: string;
  toolsVersion: string;
}

export interface CaseSummary {
  id: string;
  category: EvalCase['category'];
  passed: number;
  runs: number;
  /** Checks that failed at least once, with how many times. */
  failures: Record<string, number>;
}

export interface EvalReport {
  meta: EvalMeta;
  passed: number;
  runs: number;
  passRate: number;
  usage: Usage;
  costUsd: number | null;
  cases: CaseSummary[];
}

export function summarize(
  cases: readonly EvalCase[],
  results: readonly CaseRun[],
  meta: EvalMeta,
  price: TokenPrice | null,
): EvalReport {
  const summaries = cases.map((c): CaseSummary => {
    const own = results.filter((r) => r.caseId === c.id);
    const failures: Record<string, number> = {};
    const count = (name: string) => (failures[name] = (failures[name] ?? 0) + 1);
    for (const r of own) {
      if (r.error) count(`error: ${r.error}`);
      else for (const check of r.grade.checks.filter((k) => !k.ok)) count(check.name);
    }
    return {
      id: c.id,
      category: c.category,
      passed: own.filter((r) => r.grade.pass).length,
      runs: own.length,
      failures,
    };
  });
  const passed = results.filter((r) => r.grade.pass).length;
  const usage = results.reduce((acc, r) => addUsage(acc, r.usage), ZERO_USAGE);
  return {
    meta,
    passed,
    runs: results.length,
    passRate: results.length ? passed / results.length : 0,
    usage,
    costUsd: estimateCost(usage, price),
    cases: summaries,
  };
}

const percent = (value: number) => `${Math.round(value * 1000) / 10} %`;

/** The Markdown summary, pasted in the README. */
export function toMarkdown(report: EvalReport): string {
  const { meta, usage } = report;
  const input = usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens;
  const lines = [
    `### Agent evaluation: \`${meta.model}\``,
    '',
    `- Provider ${meta.provider}, run on ${meta.date}`,
    `- System prompt ${meta.promptVersion}, tool descriptions ${meta.toolsVersion}`,
    `- ${report.cases.length} golden questions on the demo data, ${meta.runsPerCase} runs each`,
    `- **Overall: ${report.passed}/${report.runs} runs passed (${percent(report.passRate)})**`,
  ];
  if (report.costUsd !== null) {
    lines.push(
      `- Estimated cost: $${report.costUsd.toFixed(2)} (${input} input and ${usage.outputTokens} output tokens)`,
    );
  }
  lines.push(
    '',
    '| Question | Category | Passed | Failed checks |',
    '| --- | --- | --- | --- |',
    ...report.cases.map((c) => {
      const failed = Object.entries(c.failures)
        .map(([name, n]) => `${name.replace(/\|/g, '/')} (${n})`)
        .join('; ');
      return `| ${c.id} | ${c.category} | ${c.passed}/${c.runs} | ${failed || '-'} |`;
    }),
    '',
  );
  return lines.join('\n');
}
