import type { TFunction } from 'i18next';
import { periodInfo } from '@/core/match/periods';
import { AMENDABLE, type HistoryItem, type MatchState } from '@/core/match/replay';
import type { Match, MatchEvent } from '@/core/schemas/match';
import type { MatchAction } from '@/core/voice';

export function periodLabel(
  t: TFunction,
  period: number,
  format: Match['format'],
  long = false,
): string {
  const { kind, n } = periodInfo(period, format);
  return t(long ? `periods.${kind}_long` : `periods.${kind}`, { n });
}

/** Signed figure for a plus-minus: +4, −3, 0. */
export function signed(n: number): string {
  return n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0';
}

/** Seconds as a game clock: 452 → "7:32". */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function jerseyOf(match: Pick<Match, 'players'>, playerId: string): string {
  return match.players.find((player) => player.playerId === playerId)?.jersey ?? '?';
}

/** One-line, translated description of any event, for the history list. */
export function describeEvent(
  t: TFunction,
  match: Match,
  state: MatchState,
  event: MatchEvent,
  payload: MatchEvent['payload'] = event.payload,
): string {
  const jersey = (id: string) => jerseyOf(match, id);
  switch (event.type) {
    case 'shot': {
      const p = payload as typeof event.payload;
      const text = t('history.items.shot', {
        jersey: jersey(p.playerId),
        result: p.made ? t('history.made') : t('history.missed'),
        value: p.value,
      });
      if (p.x === undefined) return `${text} · ${t('history.unplaced')}`;
      return p.approximate ? `${text} · ${t('history.approximate')}` : text;
    }
    case 'free_throw': {
      const p = payload as typeof event.payload;
      return t('history.items.free_throw', {
        jersey: jersey(p.playerId),
        made: p.made,
        attempted: p.attempted,
      });
    }
    case 'foul': {
      const p = payload as typeof event.payload;
      return t('history.items.foul', { jersey: jersey(p.playerId), kind: t(`fouls.${p.kind}`) });
    }
    case 'bench_technical':
      return t('history.items.bench_technical', { target: t(`live.${event.payload.target}`) });
    case 'opponent_score':
      return t('history.items.opponent_score', { points: event.payload.points });
    case 'opponent_foul':
      return t('history.items.opponent_foul');
    case 'lineup':
      return t('history.items.lineup', {
        jerseys: event.payload.playerIds.map((id) => `#${jersey(id)}`).join(' '),
      });
    case 'substitution': {
      const p = payload as typeof event.payload;
      const list = (ids: string[]) => ids.map((id) => `#${jersey(id)}`).join(' ');
      return t('history.items.substitution', {
        time: formatClock(p.remaining),
        in: list(p.inIds),
        out: list(p.outIds),
      });
    }
    case 'timeout': {
      const p = payload as typeof event.payload;
      return t('history.items.timeout', {
        team: p.team === 'us' ? match.teamName : match.opponent,
      });
    }
    case 'score_adjustment':
      return t('history.items.score_adjustment', {
        team: event.payload.team === 'us' ? match.teamName : match.opponent,
      });
    case 'foul_adjustment':
      return event.payload.team === 'them'
        ? t('history.items.foul_adjustment_them', { team: match.opponent })
        : t('history.items.foul_adjustment_us', { jersey: jersey(event.payload.playerId) });
    case 'period_advance':
      return t('history.items.period_advance', {
        period: periodLabel(t, event.payload.to, match.format, true),
      });
    case 'match_end':
      return t('history.items.match_end');
    case 'void':
    case 'amend': {
      const target = state.history.find((item) => item.event.id === event.payload.targetId);
      const targetText = target
        ? describeEvent(t, match, state, target.event, target.event.payload)
        : '?';
      return t(`history.items.${event.type}`, { target: targetText });
    }
  }
}

export function isEditable(item: HistoryItem): boolean {
  return !item.voided && AMENDABLE.includes(item.event.type);
}

export function matchHref(match: Pick<Match, 'id' | 'status'>): string {
  return match.status === 'live' ? `/matches/${match.id}/live` : `/matches/${match.id}`;
}

/** One-line, translated description of an action understood from a sentence. */
export function describeAction(t: TFunction, match: Match, action: MatchAction): string {
  const list = (jerseys: string[]) => jerseys.map((j) => `#${j}`).join(' ');
  switch (action.type) {
    case 'shot': {
      const result = action.made ? t('history.made') : t('history.missed');
      const text = action.value
        ? t('history.items.shot', { jersey: action.jersey, result, value: action.value })
        : t('voice.shotNoValue', { jersey: action.jersey, result });
      return action.zone ? `${text} · ${t(`stats.zones.${action.zone}`)}` : text;
    }
    case 'free_throw':
      return t('history.items.free_throw', {
        jersey: action.jersey,
        made: action.made,
        attempted: action.attempted,
      });
    case 'foul':
      return t('history.items.foul', { jersey: action.jersey, kind: t(`fouls.${action.kind}`) });
    case 'bench_technical':
      return t('history.items.bench_technical', { target: t(`live.${action.target}`) });
    case 'opponent_score':
      return t('history.items.opponent_score', { points: action.points });
    case 'opponent_foul':
      return t('history.items.opponent_foul');
    case 'substitution': {
      const text = t('voice.substitution', { in: list(action.in), out: list(action.out) });
      return action.remaining === undefined ? text : `${formatClock(action.remaining)} · ${text}`;
    }
    case 'timeout':
      return t('history.items.timeout', {
        team: action.team === 'us' ? match.teamName : match.opponent,
      });
    case 'undo':
      return t('voice.undo');
  }
}
