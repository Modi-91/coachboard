/**
 * "Never invent a figure", checked by code: every number of an answer should be found in
 * what the model was given (tool results, context, the coach's question). Numbers that are
 * not are flagged in the interface so the coach knows not to trust them.
 */

const NUMBER = /(?<![\p{L}\p{N}_.,])\d+(?:[.,]\d+)?(?![\p{L}\p{N}_]|[.,]\d)/gu;
const CITATION = /\[\d+(?:\s*,\s*\d+)*\]/g;

/** Small counts ("1 to 3 actions") are everyday words, not statistics. */
const ALWAYS_FINE = 3;

export function parseNumber(token: string): number {
  return Number(token.replace(',', '.'));
}

/** Numbers written in a text, citations such as [2] excluded. */
export function numbersIn(text: string): string[] {
  return [...text.replace(CITATION, ' ').matchAll(NUMBER)].map((m) => m[0]);
}

export function evidenceNumbers(texts: readonly string[]): Set<number> {
  const set = new Set<number>();
  for (const text of texts) {
    for (const token of text.match(/\d+(?:\.\d+)?/g) ?? []) set.add(Number(token));
  }
  return set;
}

/** A figure is sourced when it appears in the evidence, as is or rounded to 0 or 1 decimal. */
export function isSourced(value: number, evidence: ReadonlySet<number>): boolean {
  if (Number.isInteger(value) && value <= ALWAYS_FINE) return true;
  if (evidence.has(value)) return true;
  for (const e of evidence) {
    if (Math.round(e) === value || Math.round(e * 10) / 10 === value) return true;
  }
  return false;
}

/** The number tokens of an answer that no tool result supports. */
export function unsourcedNumbers(answer: string, evidence: readonly string[]): string[] {
  const known = evidenceNumbers(evidence);
  return [...new Set(numbersIn(answer))].filter((token) => !isSourced(parseNumber(token), known));
}
