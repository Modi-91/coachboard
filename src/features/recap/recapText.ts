import type { TFunction } from 'i18next';
import { keyFacts, percent, type FactPlayer, type KeyFact, type Split } from '@/core/recap';
import type { MatchState } from '@/core/match/replay';
import type { Match } from '@/core/schemas/match';
import { formatDate } from '@/i18n/format';
import { periodLabel } from '@/features/matches/labels';

const who = (p: FactPlayer) => `#${p.jersey} ${p.lastName}`;

function splitValues(split: Split) {
  return { made: split.made, attempted: split.attempted, pct: percent(split) ?? 0 };
}

/** One key fact in the coach's language. */
export function factText(t: TFunction, fact: KeyFact, match: Pick<Match, 'format'>): string {
  switch (fact.kind) {
    case 'result':
      return t(`recap.facts.${fact.outcome}`, {
        us: fact.us,
        them: fact.them,
        margin: fact.margin,
      });
    case 'top_scorer':
      return t('recap.facts.topScorer', {
        count: fact.points,
        players: fact.players.map(who).join(', '),
      });
    case 'weakest_period':
    case 'best_period':
      return t(
        fact.kind === 'best_period' ? 'recap.facts.bestPeriod' : 'recap.facts.weakestPeriod',
        {
          period: periodLabel(t, fact.period, match.format, true),
          us: fact.us,
          them: fact.them,
        },
      );
    case 'free_throws':
      return t('recap.facts.freeThrows', splitValues(fact.split));
    case 'three_points':
      return t('recap.facts.threePoints', splitValues(fact.split));
    case 'fouls': {
      const total = t('recap.facts.fouls', { count: fact.total });
      if (fact.inTrouble.length === 0) return total;
      const players = fact.inTrouble
        .map((p) => `${who(p)} (${p.fouls}${p.fouledOut ? `, ${t('recap.facts.out')}` : ''})`)
        .join(', ');
      return `${total} · ${t('recap.facts.foulTrouble', { players })}`;
    }
    case 'best_plus_minus':
      return t('recap.facts.bestPlusMinus', { player: who(fact.player), value: `+${fact.value}` });
  }
}

export interface RecapContent {
  /** "Lions 54–48 Wolves" */
  headline: string;
  date: string;
  verdict: string | null;
  points: string[];
  priorities: string[];
  /** True when it comes from the AI recap, false for the key facts. */
  ai: boolean;
}

/** What is shown and shared: the AI recap when there is one, the key facts otherwise. */
export function recapContent(
  t: TFunction,
  language: string,
  match: Match,
  state: MatchState,
): RecapContent {
  const headline = `${match.teamName} ${state.score.us}–${state.score.them} ${match.opponent}`;
  const date = formatDate(match.date, language, { dateStyle: 'long' });
  if (match.recap) {
    return {
      headline,
      date,
      verdict: match.recap.verdict,
      points: match.recap.keyPoints,
      priorities: match.recap.priorities,
      ai: true,
    };
  }
  return {
    headline,
    date,
    verdict: null,
    points: keyFacts(match, state).map((fact) => factText(t, fact, match)),
    priorities: [],
    ai: false,
  };
}

/** Plain text for a message (WhatsApp, SMS, mail): no markdown, bullets only. */
export function recapShareText(t: TFunction, content: RecapContent): string {
  const lines = [`${content.headline} · ${content.date}`];
  if (content.verdict) lines.push('', content.verdict);
  if (content.points.length) {
    lines.push(
      '',
      ...(content.ai ? [t('recap.keyPoints')] : []),
      ...content.points.map((p) => `• ${p}`),
    );
  }
  if (content.priorities.length) {
    lines.push('', t('recap.priorities'), ...content.priorities.map((p) => `• ${p}`));
  }
  lines.push('', t('recap.signature'));
  return lines.join('\n');
}
