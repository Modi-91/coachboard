/**
 * Text normalization for the phrase parser: lower case, no accents, no punctuation but the
 * clause separators, and every number written in words (French or English, 0 to 99)
 * turned into digits. "Vingt-trois marque à trois points" becomes "23 marque a 3 points".
 */

const FR_UNITS: Record<string, number> = {
  zero: 0,
  un: 1,
  une: 1,
  deux: 2,
  trois: 3,
  quatre: 4,
  cinq: 5,
  six: 6,
  sept: 7,
  huit: 8,
  neuf: 9,
  dix: 10,
  onze: 11,
  douze: 12,
  treize: 13,
  quatorze: 14,
  quinze: 15,
  seize: 16,
};

const FR_TENS: Record<string, number> = {
  vingt: 20,
  vingts: 20,
  trente: 30,
  quarante: 40,
  cinquante: 50,
  soixante: 60,
};

const EN_UNITS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};

const EN_TENS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

/** French 0 to 19 as one or two words ("dix sept"). Returns the value and words used. */
function frSmall(tokens: readonly string[], i: number): [number, number] | null {
  const a = tokens[i];
  if (a === undefined || !(a in FR_UNITS)) return null;
  const value = FR_UNITS[a]!;
  const b = tokens[i + 1];
  if (value === 10 && b !== undefined && ['sept', 'huit', 'neuf'].includes(b)) {
    return [10 + FR_UNITS[b]!, 2];
  }
  return [value, 1];
}

/** One French number (0 to 99) starting at token i: [value, tokens used]. */
function frNumber(tokens: readonly string[], i: number): [number, number] | null {
  const t = tokens[i];
  if (t === undefined) return null;
  // quatre-vingt(s) [unit | 10-19]
  if (t === 'quatre' && (tokens[i + 1] === 'vingt' || tokens[i + 1] === 'vingts')) {
    const rest = frSmall(tokens, i + 2);
    if (rest && rest[0] >= 1) return [80 + rest[0], 2 + rest[1]];
    return [80, 2];
  }
  if (t in FR_TENS) {
    const tens = FR_TENS[t]!;
    let j = i + 1;
    if (tokens[j] === 'et') j += 1;
    const rest = frSmall(tokens, j);
    if (tens === 60 && rest && rest[0] >= 10) return [60 + rest[0], j - i + rest[1]];
    if (rest && rest[0] >= 1 && rest[0] <= 9) return [tens + rest[0], j - i + rest[1]];
    return [tens, 1];
  }
  return frSmall(tokens, i);
}

function enNumber(tokens: readonly string[], i: number): [number, number] | null {
  const t = tokens[i];
  if (t === undefined) return null;
  if (t in EN_TENS) {
    const next = tokens[i + 1];
    const unit = next !== undefined ? EN_UNITS[next] : undefined;
    if (unit !== undefined && unit >= 1 && unit <= 9) return [EN_TENS[t]! + unit, 2];
    return [EN_TENS[t]!, 1];
  }
  if (t in EN_UNITS) return [EN_UNITS[t]!, 1];
  return null;
}

/** After "un"/"une" these words make it an article ("un layup"), not the number 1. */
const ARTICLE_NOUNS = new Set([
  'tir',
  'tirs',
  'layup',
  'lay',
  'panier',
  'dunk',
  'double',
  'shoot',
  'smash',
  'jumper',
  'floater',
  'coup',
  'faute',
  'temps',
  'changement',
  'triple',
  'trois',
  'deux',
  'superbe',
  'beau',
  'belle',
]);

/** Lower case, accents removed, apostrophes and hyphens as spaces. */
export function foldText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[’'`-]/g, ' ');
}

/**
 * Normalized phrase: numbers in words become digits, "#" and "numero" disappear,
 * punctuation becomes a space except "," ";" "." (clause separators) and "mm:ss" times.
 */
export function normalizePhrase(text: string): string {
  const folded = foldText(text)
    .replace(/(\d{1,2}):(\d{2})/g, ' $1h$2 ') // protect times before ":" is dropped
    .replace(/([,;.])/g, ' $1 ')
    .replace(/[^a-z0-9,;.\s/]/g, ' ');
  const tokens = folded.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < tokens.length;) {
    const t = tokens[i]!;
    if (t === 'numero' || t === 'num' || t === 'no' || t === 'number') {
      i += 1;
      continue;
    }
    if ((t === 'un' || t === 'une') && ARTICLE_NOUNS.has(tokens[i + 1] ?? '')) {
      out.push(t);
      i += 1;
      continue;
    }
    const n = frNumber(tokens, i) ?? enNumber(tokens, i);
    if (n) {
      out.push(String(n[0]));
      i += n[1];
      continue;
    }
    out.push(t);
    i += 1;
  }
  return out.join(' ').replace(/(\d{1,2})h(\d{2})/g, '$1:$2');
}
