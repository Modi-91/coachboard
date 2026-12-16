import type { ShotZone } from '../stats/zones';
import type { MatchAction } from './actions';
import { normalizePhrase } from './normalize';

/**
 * Local parser of the coach's sentences, in French and English, with no network: the
 * usual bench phrases become match actions instantly ("23 marque à 3 points",
 * "7 sort, 12 rentre", "faute du 5", "2 lancers, 1 réussi pour le 10", "+2 adversaire",
 * "temps mort", "annule"). What it does not understand is returned as is, so the AI can
 * take over when it is available.
 */

type Substitution = Extract<MatchAction, { type: 'substitution' }>;

export interface ParseResult {
  actions: MatchAction[];
  /** Normalized parts of the sentence that gave no action. */
  unparsed: string[];
}

const re = (words: string) => new RegExp(`\\b(?:${words})\\b`);

const OPPONENT = re(
  'adversaire|adversaires|adverse|adverses|adv|eux|ils|opponent|opponents|them|they|visiteurs|other team',
);
const UNDO = re('annule|annuler|annulez|undo|cancel|efface|effacer|supprime|oublie');
const TIMEOUT = re('temps mort|timeout|time out');
const FOUL = re('faute|fautes|foul|fouls|fouled');
const TECHNICAL = re('technique|technical|tech');
const UNSPORTSMANLIKE = re('antisportive|antisport|unsportsmanlike|flagrant');
const DISQUALIFYING = re('disqualifiante|disqualifying|disqualification');
const COACH = re('coach|entraineur');
const BENCH = re('banc|bench');
const FREE_THROW = re('lancers? francs?|lancers?|lf|free throws?|fts?');
const OUT = re('sort|sortent|sortie|sortir|out|off');
const IN = re('rentre|rentrent|entre|entrent|in|on');
const MISSED = re(
  'rate|rates|ratee|rata|manque|manques|loupe|loupes|foire|misses|missed|miss|brick|bricks|dehors|airball',
);
const MADE = re(
  'marque|marques|marquent|marquee|reussit|reussi|reussis|reussie|reussies|met|mis|inscrit|dedans|make|makes|made|score|scores|scored|hit|hits|sinks|drains|good|rentre',
);
const SHOT_WORDS = re(
  'tir|tirs|shoot|shot|panier|basket|layup|lay up|double pas|dunk|smash|jumper|floater|bucket|points?|pts?|pt|[23]pts?|three pointer|triple|corner|coin|aile|wing|axe|top|raquette|paint|mi distance|mid range|midrange',
);

const TIME = /\b(\d{1,2}):(\d{2})\b/;
const NUMBER = /\b(00|\d{1,2})\b/g;
const FILLERS = new Set([
  '',
  'euh',
  'alors',
  'bon',
  'ok',
  'okay',
  'oui',
  'yes',
  'so',
  'well',
  'changement',
  'remplacement',
  'change',
  'sub',
  'substitution',
]);

const numbersIn = (text: string) => [...text.matchAll(NUMBER)].map((m) => m[1]!);

/** The single jersey left in a clause once quantities are removed, or null. */
function soleJersey(text: string): string | null {
  const numbers = numbersIn(text);
  return numbers.length === 1 ? numbers[0]! : null;
}

function side(text: string): 'left' | 'right' | null {
  if (re('gauche|left').test(text)) return 'left';
  if (re('droite|droit|right').test(text)) return 'right';
  return null;
}

/** Value and zone of a shot, and the clause with those numbers removed. */
function shotDetails(text: string): { value?: 2 | 3; zone?: ShotZone; rest: string } {
  let rest = text;
  let value: 2 | 3 | undefined;
  const take = (pattern: RegExp, v: (m: RegExpMatchArray) => 2 | 3) => {
    const m = rest.match(pattern);
    if (!m) return;
    value ??= v(m);
    rest = rest.replace(pattern, ' ');
  };
  take(/\b([23]) ?(?:points?|pts?|pt)\b/, (m) => (m[1] === '3' ? 3 : 2));
  take(/\b([23])pts?\b/, (m) => (m[1] === '3' ? 3 : 2));
  take(/\b(?:three pointer|triple)\b/, () => 3);
  take(/\ba ([23])\b/, (m) => (m[1] === '3' ? 3 : 2));
  // "23 marque 3": the number after the verb is the value when a jersey is left.
  const after = rest.match(
    /\b(?:marque|marques|met|inscrit|score|scores|make|makes|hits|sinks|drains) ([23])\b/,
  );
  if (!value && after && numbersIn(rest).length >= 2) {
    value = after[1] === '3' ? 3 : 2;
    rest = rest.replace(after[0], ' ');
  }

  const s = side(text);
  let zone: ShotZone | undefined;
  if (re('layup|lay up|double pas|dunk|smash|raquette|paint').test(text)) {
    zone = 'paint';
    value ??= 2;
  } else if (re('mi distance|mid range|midrange|jumper').test(text)) {
    zone = 'midrange';
    value ??= 2;
  } else if (re('corner|coin').test(text)) {
    value ??= 3;
    if (value === 3 && s) zone = s === 'left' ? 'corner3_left' : 'corner3_right';
    if (value === 2) zone = 'midrange';
  } else if (re('aile|wing').test(text)) {
    if (value === 3 && s) zone = s === 'left' ? 'wing3_left' : 'wing3_right';
    if (value === 2) zone = 'midrange';
  } else if (re('axe|top').test(text)) {
    if (value === 3) zone = 'top3';
    if (value === 2) zone = 'midrange';
  }
  return { ...(value ? { value } : {}), ...(zone ? { zone } : {}), rest };
}

function parseFreeThrows(text: string): MatchAction | null {
  let rest = text.replace(FREE_THROW, ' ');
  let attempted: number | undefined;
  let made: number | undefined;
  const missed = MISSED.test(text) && !re('reussi|reussis|reussie|marque|marques|made').test(text);

  const ratio = rest.match(/\b(\d) ?(?:sur|of|for|\/) ?(\d)\b/);
  if (ratio) {
    const a = Number(ratio[1]);
    attempted = Number(ratio[2]);
    made = missed ? attempted - a : a;
    rest = rest.replace(ratio[0], ' ');
  }
  const count = text.match(/\b([1-3]) (?:lancers? francs?|lancers?|lf|free throws?|fts?)\b/);
  if (count && attempted === undefined) {
    attempted = Number(count[1]);
    rest = rest.replace(new RegExp(`\\b${count[1]}\\b`), ' ');
  }
  const madeCount = rest.match(
    /\b([0-3]) (?:reussis?|reussies?|marques?|made|in|dedans|good|rates?|ratees?|manques?|missed)\b/,
  );
  if (madeCount && made === undefined) {
    const n = Number(madeCount[1]);
    made = missed ? (attempted ?? n) - n : n;
    rest = rest.replace(madeCount[0], ' ');
  }
  if (attempted === undefined && re('both|les 2').test(text)) {
    attempted = 2;
    rest = rest.replace(/\b(?:both|les 2)\b/, ' ');
  }
  attempted ??= 1;
  if (made === undefined) {
    if (missed) made = 0;
    else if (MADE.test(text)) made = attempted;
    else return null;
  }
  if (OPPONENT.test(text)) {
    return made >= 1 ? { type: 'opponent_score', points: Math.min(3, made) as 1 | 2 | 3 } : null;
  }
  const jersey = soleJersey(rest);
  if (!jersey) return null;
  attempted = Math.max(1, Math.min(3, attempted));
  return {
    type: 'free_throw',
    jersey,
    attempted,
    made: Math.max(0, Math.min(attempted, made)),
  };
}

function parseSubstitution(text: string): Substitution | null {
  const time = text.match(TIME);
  const remaining = time ? Number(time[1]) * 60 + Number(time[2]) : undefined;
  const body = text
    .replace(TIME, ' ')
    .replace(/\b(?:a|at)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const withTime = (inIds: string[], outIds: string[]): Substitution => ({
    type: 'substitution',
    in: inIds,
    out: outIds,
    ...(remaining === undefined ? {} : { remaining }),
  });

  const outFor = body.match(/\b(00|\d{1,2}) (?:sort|sortie|out|off) (?:pour|for) (00|\d{1,2})\b/);
  if (outFor) {
    return withTime([outFor[2]!], [outFor[1]!]);
  }
  const inFor = body.match(
    /\b(00|\d{1,2}) (?:(?:rentre|entre|in|on) )?(?:remplace|replaces|pour|for|(?:a )?la place de|instead of) (00|\d{1,2})\b/,
  );
  if (inFor) return withTime([inFor[1]!], [inFor[2]!]);

  if (!OUT.test(body) && !IN.test(body)) return null;
  const inIds: string[] = [];
  const outIds: string[] = [];
  let pending: string[] = [];
  let awaiting: string[] | null = null;
  let last: string[] | null = null;
  for (const token of body.split(/\s+/)) {
    const target = OUT.test(token) ? outIds : IN.test(token) ? inIds : null;
    if (target) {
      if (pending.length > 0) {
        target.push(...pending);
        pending = [];
        awaiting = null;
      } else {
        awaiting = target;
      }
      last = target;
    } else if (/^(00|\d{1,2})$/.test(token)) {
      if (awaiting) awaiting.push(token);
      else pending.push(token);
    }
  }
  if (pending.length > 0) {
    if (!last) return null;
    last.push(...pending);
  }
  if (inIds.length === 0 && outIds.length === 0) return null;
  return withTime(inIds, outIds);
}

function parseShot(text: string): MatchAction | null {
  const missed = MISSED.test(text);
  const made = MADE.test(text);
  if (!missed && !made) return null;
  const { value, zone, rest } = shotDetails(text);
  const jersey = soleJersey(rest);
  if (!jersey) return null;
  return {
    type: 'shot',
    jersey,
    made: !missed,
    ...(value ? { value } : {}),
    ...(zone ? { zone } : {}),
  };
}

/** One clause of a sentence: one action, or null when it is not understood. */
export function parseClause(clause: string): MatchAction | null {
  const text = clause.trim();
  if (!text) return null;
  if (UNDO.test(text)) return { type: 'undo' };
  if (TIMEOUT.test(text)) return { type: 'timeout', team: OPPONENT.test(text) ? 'them' : 'us' };
  if (TECHNICAL.test(text) && (COACH.test(text) || BENCH.test(text))) {
    return { type: 'bench_technical', target: COACH.test(text) ? 'coach' : 'bench' };
  }
  if (FOUL.test(text)) {
    if (OPPONENT.test(text)) return { type: 'opponent_foul' };
    const jersey = soleJersey(text);
    if (!jersey) return null;
    const kind = DISQUALIFYING.test(text)
      ? 'disqualifying'
      : UNSPORTSMANLIKE.test(text)
        ? 'unsportsmanlike'
        : TECHNICAL.test(text)
          ? 'technical'
          : 'personal';
    return { type: 'foul', jersey, kind };
  }
  if (FREE_THROW.test(text)) return parseFreeThrows(text);
  if (OPPONENT.test(text)) {
    // "+2 adversaire", "ils marquent 3", "2 points pour eux"; not "ils appellent un arrêt".
    const bare = text.replace(new RegExp(OPPONENT.source, 'g'), ' ').trim();
    const scoring = MADE.test(text) || re('points?|pts?|plus|three|3').test(bare);
    const points = text.match(/\b([123])\b/);
    if (!points || (!scoring && !/^[123]$/.test(bare))) return null;
    return { type: 'opponent_score', points: Number(points[1]) as 1 | 2 | 3 };
  }
  // "12 rentre" alone is a substitution; "12 rentre à 3 points" is a shot.
  const shotLike =
    SHOT_WORDS.test(text) || MISSED.test(text) || (MADE.test(text) && !re('rentre').test(text));
  if (!shotLike) return parseSubstitution(text);
  return parseShot(text);
}

const SEPARATORS = new Set([',', ';', '.', 'et', 'and', 'puis', 'then', 'ensuite']);

function splitClauses(normalized: string): string[] {
  const clauses: string[] = [];
  let current: string[] = [];
  for (const token of normalized.split(/\s+/)) {
    if (SEPARATORS.has(token)) {
      clauses.push(current.join(' '));
      current = [];
    } else {
      current.push(token);
    }
  }
  clauses.push(current.join(' '));
  return clauses.filter((c) => !c.split(' ').every((t) => FILLERS.has(t)));
}

/** "7 sort, 12 rentre": consecutive halves of a substitution become one. */
function mergeSubstitutions(actions: MatchAction[]): MatchAction[] {
  const out: MatchAction[] = [];
  for (const action of actions) {
    const prev = out.at(-1);
    if (
      action.type === 'substitution' &&
      prev?.type === 'substitution' &&
      prev.in.length !== prev.out.length
    ) {
      const merged: Substitution = {
        type: 'substitution',
        in: [...prev.in, ...action.in],
        out: [...prev.out, ...action.out],
      };
      const remaining = prev.remaining ?? action.remaining;
      out[out.length - 1] = remaining === undefined ? merged : { ...merged, remaining };
    } else {
      out.push(action);
    }
  }
  return out;
}

/** Parses a whole sentence into actions, in the order they were said. */
export function parsePhrase(text: string): ParseResult {
  const clauses = splitClauses(normalizePhrase(text));
  const actions: MatchAction[] = [];
  const unparsed: string[] = [];
  const join = (from: number, count: number) => clauses.slice(from, from + count).join(' ');

  for (let i = 0; i < clauses.length;) {
    const single = parseClause(clauses[i]!);
    if (single) {
      // "23 marque, à 3 points": the next part only makes sense with this one.
      const next = i + 1 < clauses.length ? parseClause(clauses[i + 1]!) : null;
      const joined = i + 1 < clauses.length && !next ? parseClause(join(i, 2)) : null;
      if (joined && JSON.stringify(joined) !== JSON.stringify(single)) {
        actions.push(joined);
        i += 2;
      } else {
        actions.push(single);
        i += 1;
      }
      continue;
    }
    let taken = 0;
    for (let count = 2; count <= 3 && i + count <= clauses.length; count += 1) {
      const joined = parseClause(join(i, count));
      if (joined && JSON.stringify(joined) !== JSON.stringify(single)) {
        actions.push(joined);
        taken = count;
        break;
      }
    }
    if (taken === 0) {
      unparsed.push(clauses[i]!);
      i += 1;
    } else {
      i += taken;
    }
  }
  return { actions: mergeSubstitutions(actions), unparsed };
}
