import type { MatchState } from '../match/replay';
import { periodInfo } from '../match/periods';
import type { FoulKind, FoulPayload, FreeThrowPayload, Match, ShotPayload } from '../schemas/match';
import { shotZone, type ShotZone } from './zones';

/** One game as the stats see it: the match and its replayed state. */
export interface GameRecord {
  match: Pick<Match, 'id' | 'date' | 'opponent' | 'format' | 'players' | 'status'>;
  state: MatchState;
}

/** Stable, format-aware period key: "Q1"…"Q4", "H1", "H2", "OT1"… */
export type PeriodKey = string;

export function periodKey(period: number, format: Match['format']): PeriodKey {
  const { kind, n } = periodInfo(period, format);
  return `${kind}${n}`;
}

interface RecordBase {
  /** Event id. */
  id: string;
  matchId: string;
  playerId: string;
  period: number;
  periodKey: PeriodKey;
  /** Position of the event in the game (per-device sequence), for "when" questions. */
  seq: number;
}

export interface ShotRecord extends RecordBase {
  /** Absent for a shot recorded without its position (quick entry). */
  x?: number | undefined;
  y?: number | undefined;
  made: boolean;
  value: 2 | 3;
  /** Null when the shot has no position: it counts in percentages, not on the chart. */
  zone: ShotZone | null;
}

/** Shots that can be drawn on a court. */
export function placedShots<S extends ShotRecord>(
  shots: readonly S[],
): (S & { x: number; y: number; zone: ShotZone })[] {
  return shots.filter((s) => s.x !== undefined && s.y !== undefined && s.zone !== null) as (S & {
    x: number;
    y: number;
    zone: ShotZone;
  })[];
}

export interface FreeThrowRecord extends RecordBase {
  attempted: number;
  made: number;
}

/** When in its period an action happened, from the order of actions (there is no game clock). */
export type PeriodPhase = 'early' | 'middle' | 'late';

export interface FoulRecord extends RecordBase {
  kind: FoulKind;
  phase: PeriodPhase;
}

export interface GameRecords {
  shots: ShotRecord[];
  freeThrows: FreeThrowRecord[];
  fouls: FoulRecord[];
}

/**
 * Effective shots, free throws and fouls of one game, oldest first. Voided events are
 * left out and corrections (amends) are applied: the stats always match the history.
 */
export function gameRecords({ match, state }: GameRecord): GameRecords {
  const shots: ShotRecord[] = [];
  const freeThrows: FreeThrowRecord[] = [];
  const fouls: FoulRecord[] = [];
  const phaseOf = periodPhases(state);
  for (let i = state.history.length - 1; i >= 0; i -= 1) {
    const { event, voided, payload } = state.history[i]!;
    if (voided) continue;
    const base = {
      id: event.id,
      matchId: match.id,
      period: event.period,
      periodKey: periodKey(event.period, match.format),
      seq: event.seq,
    };
    if (event.type === 'shot') {
      const p = payload as ShotPayload;
      shots.push({
        ...base,
        playerId: p.playerId,
        x: p.x,
        y: p.y,
        made: p.made,
        value: p.value,
        zone: p.x !== undefined && p.y !== undefined ? shotZone({ x: p.x, y: p.y }, p.value) : null,
      });
    } else if (event.type === 'free_throw') {
      const p = payload as FreeThrowPayload;
      freeThrows.push({
        ...base,
        playerId: p.playerId,
        attempted: p.attempted,
        made: Math.min(p.made, p.attempted),
      });
    } else if (event.type === 'foul') {
      const p = payload as FoulPayload;
      fouls.push({ ...base, playerId: p.playerId, kind: p.kind, phase: phaseOf(event.id) });
    }
  }
  return { shots, freeThrows, fouls };
}

const GAME_ACTIONS = new Set([
  'shot',
  'free_throw',
  'foul',
  'bench_technical',
  'opponent_score',
  'opponent_foul',
]);

/**
 * Splits each period's actions into thirds. The rank of an action among the period's
 * game actions (corrections and period changes excluded) tells early, middle or late.
 */
function periodPhases(state: GameRecord['state']): (eventId: string) => PeriodPhase {
  const byPeriod = new Map<number, string[]>();
  for (let i = state.history.length - 1; i >= 0; i -= 1) {
    const { event, voided } = state.history[i]!;
    if (voided || !GAME_ACTIONS.has(event.type)) continue;
    const list = byPeriod.get(event.period) ?? [];
    list.push(event.id);
    byPeriod.set(event.period, list);
  }
  const phases = new Map<string, PeriodPhase>();
  for (const ids of byPeriod.values()) {
    ids.forEach((id, index) => {
      const position = ids.length === 1 ? 0.5 : index / (ids.length - 1);
      phases.set(id, position < 1 / 3 ? 'early' : position <= 2 / 3 ? 'middle' : 'late');
    });
  }
  return (eventId) => phases.get(eventId) ?? 'middle';
}

export interface StatsFilter {
  playerId?: string | null;
  matchId?: string | null;
  periodKey?: PeriodKey | null;
}

export function matchesFilter(
  record: Pick<RecordBase, 'playerId' | 'matchId' | 'periodKey'>,
  filter: StatsFilter,
): boolean {
  return (
    (!filter.playerId || record.playerId === filter.playerId) &&
    (!filter.matchId || record.matchId === filter.matchId) &&
    (!filter.periodKey || record.periodKey === filter.periodKey)
  );
}

/** All records of several games, narrowed by an optional filter. */
export function collectRecords(
  games: readonly GameRecord[],
  filter: StatsFilter = {},
): GameRecords {
  const all: GameRecords = { shots: [], freeThrows: [], fouls: [] };
  for (const game of games) {
    if (filter.matchId && game.match.id !== filter.matchId) continue;
    const records = gameRecords(game);
    all.shots.push(...records.shots.filter((r) => matchesFilter(r, filter)));
    all.freeThrows.push(...records.freeThrows.filter((r) => matchesFilter(r, filter)));
    all.fouls.push(...records.fouls.filter((r) => matchesFilter(r, filter)));
  }
  return all;
}

/** Period keys present in these games, in playing order (Q1…Q4 or H1, H2, then OT1…). */
export function availablePeriods(games: readonly GameRecord[]): PeriodKey[] {
  const order = (key: PeriodKey) => {
    const n = Number(key.replace(/\D/g, ''));
    return key.startsWith('OT') ? 100 + n : key.startsWith('H') ? 10 + n : n;
  };
  const keys = new Set<PeriodKey>();
  for (const { match, state } of games) {
    for (let p = 1; p <= state.period; p += 1) keys.add(periodKey(p, match.format));
  }
  return [...keys].sort((a, b) => order(a) - order(b));
}
