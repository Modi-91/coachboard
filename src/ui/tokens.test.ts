import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/** WCAG 2.x relative luminance and contrast ratio. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

function theme(selector: string): Record<string, string> {
  const block = css.slice(css.indexOf(selector));
  const body = block.slice(block.indexOf('{') + 1, block.indexOf('}'));
  return Object.fromEntries(
    [...body.matchAll(/--cb-([\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]]),
  );
}

const css = readFileSync(resolve(process.cwd(), 'src/ui/tokens.css'), 'utf8');

const themes = { dark: theme("[data-theme='dark']"), light: theme("[data-theme='light']") };

// Text pairs that must meet WCAG AA (4.5:1 for normal text, 3:1 for large text and UI parts).
const pairs: Array<[fg: string, bg: string, min: number]> = [
  ['text', 'bg', 4.5],
  ['text', 'surface', 4.5],
  ['text', 'surface-2', 4.5],
  ['text-muted', 'bg', 4.5],
  ['text-muted', 'surface', 4.5],
  ['text-muted', 'surface-2', 4.5],
  ['on-accent', 'accent', 4.5],
  ['accent', 'surface', 3],
  ['accent', 'bg', 3],
  ['on-status', 'made', 3],
  ['on-status', 'missed', 3],
  ['on-status', 'warning', 3],
  ['made', 'surface', 3],
  ['missed', 'surface', 3],
  ['warning', 'surface', 3],
];

describe.each(Object.entries(themes))('%s theme contrast', (_name, tokens) => {
  it.each(pairs)('%s on %s ≥ %s', (fg, bg, min) => {
    const a = tokens[fg];
    const b = tokens[bg];
    expect(a, fg).toBeDefined();
    expect(b, bg).toBeDefined();
    expect(contrast(a!, b!)).toBeGreaterThanOrEqual(min);
  });
});
