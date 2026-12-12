import { sortEvents } from '../events/order';
import type { FoulKind, Match, MatchEvent, MatchPlayer } from '../schemas/match';
import { PlayingTime, type LineupLine } from './playingTime';
import {
  isOvertime,
  periodSeconds,
  regulationPeriods,
  teamFoulPeriod,
  timeoutPhase,
  timeoutsAllowed,
} from './periods';

export type FouledOutReason =
  | 'personal_limit'
  | 'two_technical'
  | 'two_unsportsmanlike'
  | 'technical_and_unsportsmanlike'
  | 'disqualifying';

export type PlayerFoulStatus = 'ok' | 'warning' | 'fouled_out';

export interface ShootingLine {
  fg2a: number;
  fg2m: number;
  fg3a: number;
  fg3m: number;
  fta: number;
  ftm: number;
}

export interface PlayerLine extends MatchPlayer {
  points: number;
  shooting: ShootingLine;
  fouls: Record<FoulKind, number> & { total: number };
  /** Ids of the player's effective fouls, in order (used by the "−1 foul" correction). */
  foulIds: string[];
  status: PlayerFoulStatus;
  fouledOutReason: FouledOutReason | null;
  /** Points for minus points against while on court; null when no five was ever set. */
  plusMinus: number | null;
  /** Seconds played; null when no five was ever set. */
  seconds: number | null;
}

export interface HistoryItem {
  event: MatchEvent;
  /** Cancelled by an effective void (or, for a foul, by an effective "−1"). */
  voided: boolean;
  /** Corrected by at least one effective amend. */
  amended: boolean;
  /** Payload after effective amends. */
  payload: MatchEvent['payload'];
}

export interface TeamTimeouts {
  /** Timeouts taken per period (index 0 = period 1), overtimes included. */
  byPeriod: number[];
  /** Taken in the current phase (half or overtime). */
  used: number;
  /** Allowed in the current phase. */
  allowed: number;
  /** Still available in the current phase. */
  remaining: number;
  /** True when exactly one is left: the live screen warns about it. */
  last: boolean;
}

export interface MatchState {
  period: number;
  regulation: number;
  overtime: boolean;
  ended: boolean;
  score: { us: number; them: number };
  /** Points per period (index 0 = period 1), overtimes included. */
  scoreByPeriod: { us: number[]; them: number[] };
  /** Team fouls per team-foul period (overtimes merged into the last regulation period). */
  teamFoulsByPeriod: { us: number[]; them: number[] };
  teamFouls: { us: number; them: number };
  inPenalty: { us: boolean; them: boolean };
  players: PlayerLine[];
  coach: { coachTechnicals: number; benchTechnicals: number; ejected: boolean };
  timeouts: { us: TeamTimeouts; them: TeamTimeouts };
  /** Players on court, or null while no five has been set (lineups are optional). */
  onCourt: string[] | null;
  /** Players on court who fouled out: they must be substituted. */
  mustSubOut: string[];
  /** Last known time remaining in the current period (seconds): prefills a substitution. */
  clock: number;
  /** Length of the current period, in seconds. */
  periodLength: number;
  /** Every five that played (empty when no five was set). */
  lineups: LineupLine[];
  /** All events, newest first, with their correction status. */
  history: HistoryItem[];
  /** What the "Next period" button may do. */
  nextPeriod: 'next' | 'overtime' | null;
  /** Id of the event "Undo last action" would cancel. */
  lastUndoableId: string | null;
  lastSeq: number;
}

/** Event types an `amend` may correct. */
export const AMENDABLE: readonly MatchEvent['type'][] = [
  'shot',
  'free_throw',
  'foul',
  'timeout',
  'substitution',
];

const emptyShooting = (): ShootingLine => ({ fg2a: 0, fg2m: 0, fg3a: 0, fg3m: 0, fta: 0, ftm: 0 });

function addAt(list: number[], index: number, delta: number): void {
  while (list.length <= index) list.push(0);
  list[index] = Math.max(0, (list[index] ?? 0) + delta);
}

export function fouledOutReason(
  fouls: Record<FoulKind, number>,
  personalFoulLimit: number,
): FouledOutReason | null {
  const total = fouls.personal + fouls.technical + fouls.unsportsmanlike + fouls.disqualifying;
  if (fouls.disqualifying >= 1) return 'disqualifying';
  if (fouls.technical >= 2) return 'two_technical';
  if (fouls.unsportsmanlike >= 2) return 'two_unsportsmanlike';
  if (fouls.technical >= 1 && fouls.unsportsmanlike >= 1) return 'technical_and_unsportsmanlike';
  if (total >= personalFoulLimit) return 'personal_limit';
  return null;
}

/**
 * Rebuilds the whole match state from the event log. Pure and deterministic:
 * the same events always give the same score, fouls and alerts.
 */
export function replay(
  match: Pick<Match, 'format' | 'players' | 'rules'>,
  rawEvents: readonly MatchEvent[],
): MatchState {
  const events = sortEvents(rawEvents);
  const byId = new Map(events.map((event) => [event.id, event]));

  // 1. Resolve voids, newest first: a void is effective unless a later effective void targets it.
  const voided = new Set<string>();
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const event = events[i]!;
    if (event.type === 'void' && !voided.has(event.id) && byId.has(event.payload.targetId)) {
      voided.add(event.payload.targetId);
    }
  }
  // "−1" on one of our fouls cancels that foul while the correction itself stands.
  for (const event of events) {
    if (event.type === 'foul_adjustment' && event.payload.team === 'us' && !voided.has(event.id)) {
      voided.add(event.payload.targetId);
    }
  }

  // 2. Apply effective amends in order.
  const payloads = new Map<string, MatchEvent['payload']>();
  const amended = new Set<string>();
  for (const event of events) {
    if (event.type !== 'amend' || voided.has(event.id)) continue;
    const target = byId.get(event.payload.targetId);
    if (!target || !AMENDABLE.includes(target.type)) continue;
    payloads.set(target.id, {
      ...(payloads.get(target.id) ?? target.payload),
      ...event.payload.patch,
    } as MatchEvent['payload']);
    amended.add(target.id);
  }
  const payloadOf = <E extends MatchEvent>(event: E): E['payload'] =>
    (payloads.get(event.id) as E['payload']) ?? event.payload;

  // 3. Fold effective events into the state.
  const lines = new Map<string, PlayerLine>(
    match.players.map((player) => [
      player.playerId,
      {
        ...player,
        points: 0,
        shooting: emptyShooting(),
        fouls: { personal: 0, technical: 0, unsportsmanlike: 0, disqualifying: 0, total: 0 },
        foulIds: [],
        status: 'ok',
        fouledOutReason: null,
        plusMinus: null,
        seconds: null,
      },
    ]),
  );
  const periodLength = (n: number) => periodSeconds(n, match.format, match.rules);
  const time = new PlayingTime(periodLength);
  const score = { us: 0, them: 0 };
  const scoreByPeriod = { us: [] as number[], them: [] as number[] };
  const teamFoulsByPeriod = { us: [] as number[], them: [] as number[] };
  const coach = { coachTechnicals: 0, benchTechnicals: 0, ejected: false };
  const timeoutsByPeriod = { us: [] as number[], them: [] as number[] };
  let period = 1;
  let ended = false;
  let lastUndoableId: string | null = null;

  const scoreUs = (points: number, eventPeriod: number) => {
    const applied = Math.max(-score.us, points);
    score.us += applied;
    addAt(scoreByPeriod.us, eventPeriod - 1, applied);
    time.score('us', applied);
  };

  for (const event of events) {
    if (voided.has(event.id)) continue;
    if (event.type !== 'void') lastUndoableId = event.id;
    const foulPeriod = teamFoulPeriod(event.period, match.format) - 1;

    switch (event.type) {
      case 'shot': {
        const p = payloadOf(event);
        const line = lines.get(p.playerId);
        if (!line) break;
        if (p.value === 3) {
          line.shooting.fg3a += 1;
          if (p.made) line.shooting.fg3m += 1;
        } else {
          line.shooting.fg2a += 1;
          if (p.made) line.shooting.fg2m += 1;
        }
        if (p.made) {
          line.points += p.value;
          scoreUs(p.value, event.period);
        }
        break;
      }
      case 'free_throw': {
        const p = payloadOf(event);
        const line = lines.get(p.playerId);
        if (!line) break;
        const made = Math.min(p.made, p.attempted);
        line.shooting.fta += p.attempted;
        line.shooting.ftm += made;
        line.points += made;
        scoreUs(made, event.period);
        break;
      }
      case 'foul': {
        const p = payloadOf(event);
        const line = lines.get(p.playerId);
        if (!line) break;
        line.fouls[p.kind] += 1;
        line.fouls.total += 1;
        line.foulIds.push(event.id);
        addAt(teamFoulsByPeriod.us, foulPeriod, 1);
        break;
      }
      case 'bench_technical':
        if (event.payload.target === 'coach') coach.coachTechnicals += 1;
        else coach.benchTechnicals += 1;
        break;
      case 'opponent_score':
        score.them += event.payload.points;
        addAt(scoreByPeriod.them, event.period - 1, event.payload.points);
        time.score('them', event.payload.points);
        break;
      case 'opponent_foul':
        addAt(teamFoulsByPeriod.them, foulPeriod, 1);
        break;
      case 'lineup':
        time.setLineup(event.payload.playerIds.filter((id) => lines.has(id)));
        break;
      case 'substitution': {
        const p = payloadOf(event);
        time.substitute(p.outIds, p.inIds, p.remaining);
        break;
      }
      case 'timeout':
        addAt(timeoutsByPeriod[payloadOf(event).team], event.period - 1, 1);
        break;
      case 'score_adjustment':
        if (event.payload.team === 'us') {
          scoreUs(event.payload.delta, event.period);
        } else {
          const applied = Math.max(-score.them, event.payload.delta);
          score.them += applied;
          addAt(scoreByPeriod.them, event.period - 1, applied);
          time.score('them', applied);
        }
        break;
      case 'foul_adjustment':
        if (event.payload.team === 'them') addAt(teamFoulsByPeriod.them, foulPeriod, -1);
        // Our side: the targeted foul is already excluded (see step 1).
        break;
      case 'period_advance':
        if (event.payload.to > period) {
          period = event.payload.to;
          time.nextPeriod(period);
        }
        break;
      case 'match_end':
        ended = true;
        time.end();
        break;
      case 'void':
      case 'amend':
        break;
    }
  }

  // Players' foul status, playing time and plus-minus.
  for (const line of lines.values()) {
    line.seconds = time.secondsOf(line.playerId);
    line.plusMinus = time.plusMinusOf(line.playerId);
    line.fouledOutReason = fouledOutReason(line.fouls, match.rules.personalFoulLimit);
    line.status = line.fouledOutReason
      ? 'fouled_out'
      : line.fouls.total >= match.rules.warnAt
        ? 'warning'
        : 'ok';
  }
  coach.ejected = coach.coachTechnicals >= 2 || coach.coachTechnicals + coach.benchTechnicals >= 3;

  const regulation = regulationPeriods(match.format);
  const currentFoulPeriod = teamFoulPeriod(period, match.format) - 1;
  const teamFouls = {
    us: teamFoulsByPeriod.us[currentFoulPeriod] ?? 0,
    them: teamFoulsByPeriod.them[currentFoulPeriod] ?? 0,
  };
  for (let i = 0; i < period; i += 1) {
    addAt(scoreByPeriod.us, i, 0);
    addAt(scoreByPeriod.them, i, 0);
    addAt(timeoutsByPeriod.us, i, 0);
    addAt(timeoutsByPeriod.them, i, 0);
  }
  const phase = timeoutPhase(period, match.format);
  const allowed = timeoutsAllowed(phase, match.rules);
  const teamTimeouts = (byPeriod: number[]): TeamTimeouts => {
    const used = byPeriod.reduce(
      (sum, count, i) => (timeoutPhase(i + 1, match.format) === phase ? sum + count : sum),
      0,
    );
    const remaining = Math.max(0, allowed - used);
    return { byPeriod, used, allowed, remaining, last: remaining === 1 };
  };

  const nextPeriod = ended
    ? null
    : period < regulation
      ? 'next'
      : score.us === score.them
        ? 'overtime'
        : null;

  const history: HistoryItem[] = events
    .map((event) => ({
      event,
      voided: voided.has(event.id),
      amended: amended.has(event.id),
      payload: payloadOf(event),
    }))
    .reverse();

  return {
    period,
    regulation,
    overtime: isOvertime(period, match.format),
    ended,
    score,
    scoreByPeriod,
    teamFoulsByPeriod,
    teamFouls,
    inPenalty: {
      us: teamFouls.us >= match.rules.teamFoulLimit,
      them: teamFouls.them >= match.rules.teamFoulLimit,
    },
    players: [...lines.values()],
    coach,
    timeouts: { us: teamTimeouts(timeoutsByPeriod.us), them: teamTimeouts(timeoutsByPeriod.them) },
    onCourt: time.onCourt,
    mustSubOut: (time.onCourt ?? []).filter((id) => lines.get(id)?.status === 'fouled_out'),
    clock: time.clock,
    periodLength: periodLength(period),
    lineups: time.lineupLines(),
    history,
    nextPeriod,
    lastUndoableId,
    lastSeq: events.at(-1)?.seq ?? 0,
  };
}
