import { DomainError } from '../errors';
import { COURT, CORNER_THREE_MAX_Y, type CourtPoint } from '../court/geometry';
import {
  advancePeriodCommand,
  benchTechnicalCommand,
  endMatchCommand,
  foulCommand,
  freeThrowCommand,
  minusOnePlayerFoulCommand,
  minusOnePointCommand,
  amendCommand,
  opponentFoulCommand,
  opponentScoreCommand,
  lineupCommand,
  shotCommand,
  substitutionCommand,
  timeoutCommand,
  undoLastCommand,
} from '../match/commands';
import { replay } from '../match/replay';
import type { Play } from '../playbook';
import {
  matchRulesSchema,
  type FoulKind,
  type Match,
  type MatchEvent,
  type MatchPlayer,
  type NewMatchEvent,
} from '../schemas/match';
import type { Player, Team } from '../schemas/team';
import { demoPlays, DEMO_PLAY_COUNT, type DemoLanguage } from './plays';
import { createRng, type Rng } from './rng';

/**
 * Demo data: a fictional university team, six realistic games and six plays.
 *
 * Generated from a fixed seed, so every device and every test gets the same team, the same
 * events and the same ids (loading the demo twice overwrites it instead of duplicating it).
 * Only the dates move: games are the six Thursdays before `today`.
 */
export const DEMO_SEED = 126;

type ZoneKind = 'rim' | 'paint' | 'mid' | 'corner3' | 'arc3';

interface Profile {
  jersey: string;
  firstName: string;
  lastName: string;
  /** Field-goal attempts per game. */
  shots: number;
  /** Weights for rim, paint, mid-range, corner three, three above the break. */
  mix: [number, number, number, number, number];
  /** Multiplier on the league make rate, for twos and for threes. */
  two: number;
  three: number;
  ft: number;
  /** Free-throw trips per game. */
  trips: number;
  /** Fouls per game. */
  fouls: number;
}

/**
 * Ten fictional players with distinct profiles: a three-point shooter (#7), an inside
 * player who struggles at the line (#15) and a player who fouls a lot (#12).
 */
export const DEMO_PROFILES: Profile[] = [
  {
    jersey: '4',
    firstName: 'Lucas',
    lastName: 'Moreau',
    shots: 9,
    mix: [3, 2, 3, 1, 3],
    two: 1,
    three: 1,
    ft: 0.84,
    trips: 2.2,
    fouls: 2.1,
  },
  {
    jersey: '7',
    firstName: 'Théo',
    lastName: 'Garnier',
    shots: 11,
    mix: [1, 1, 2, 4, 5],
    two: 0.95,
    three: 1.22,
    ft: 0.88,
    trips: 2,
    fouls: 1.4,
  },
  {
    jersey: '15',
    firstName: 'Malik',
    lastName: 'Diallo',
    shots: 9,
    mix: [6, 4, 1, 0, 0],
    two: 1.15,
    three: 1,
    ft: 0.52,
    trips: 3,
    fouls: 2.8,
  },
  {
    jersey: '12',
    firstName: 'Nathan',
    lastName: 'Roux',
    shots: 6,
    mix: [3, 2, 2, 1, 1],
    two: 0.95,
    three: 0.8,
    ft: 0.66,
    trips: 1.2,
    fouls: 4.1,
  },
  {
    jersey: '5',
    firstName: 'Enzo',
    lastName: 'Lambert',
    shots: 7,
    mix: [2, 2, 2, 1, 2],
    two: 1,
    three: 1,
    ft: 0.75,
    trips: 1.2,
    fouls: 2,
  },
  {
    jersey: '8',
    firstName: 'Yanis',
    lastName: 'Fabre',
    shots: 6,
    mix: [2, 1, 2, 1, 2],
    two: 0.95,
    three: 0.95,
    ft: 0.78,
    trips: 0.9,
    fouls: 1.8,
  },
  {
    jersey: '10',
    firstName: 'Adam',
    lastName: 'Perrin',
    shots: 5,
    mix: [3, 3, 2, 0, 1],
    two: 1,
    three: 0.85,
    ft: 0.7,
    trips: 0.9,
    fouls: 2,
  },
  {
    jersey: '11',
    firstName: 'Jules',
    lastName: 'Caron',
    shots: 4,
    mix: [2, 1, 2, 1, 2],
    two: 0.9,
    three: 0.9,
    ft: 0.72,
    trips: 0.5,
    fouls: 1.4,
  },
  {
    jersey: '14',
    firstName: 'Sacha',
    lastName: 'Brunet',
    shots: 3,
    mix: [2, 1, 1, 1, 1],
    two: 0.9,
    three: 0.85,
    ft: 0.7,
    trips: 0.4,
    fouls: 1.1,
  },
  {
    jersey: '21',
    firstName: 'Noé',
    lastName: 'Vidal',
    shots: 3,
    mix: [5, 3, 1, 0, 0],
    two: 1,
    three: 1,
    ft: 0.6,
    trips: 0.6,
    fouls: 1.7,
  },
];

/** League make rates by zone, close to university level. */
const MAKE_RATE: Record<ZoneKind, number> = {
  rim: 0.55,
  paint: 0.43,
  mid: 0.36,
  corner3: 0.36,
  arc3: 0.31,
};
const ZONES: ZoneKind[] = ['rim', 'paint', 'mid', 'corner3', 'arc3'];

interface GamePlan {
  opponent: string;
  venue: Match['venue'];
  /** Final margin (ours minus theirs). 0 means tied after regulation, then overtime. */
  margin: number;
  overtimeMargin?: number;
}

/** Four wins, two losses, one of the wins in overtime. Oldest game first. */
const GAME_PLANS: GamePlan[] = [
  { opponent: 'Polytech Lions', venue: 'home', margin: 9 },
  { opponent: 'North Campus Hawks', venue: 'away', margin: -6 },
  { opponent: 'Medicine Wolves', venue: 'home', margin: 0, overtimeMargin: 4 },
  { opponent: 'Law School Foxes', venue: 'away', margin: 12 },
  { opponent: 'Business Eagles', venue: 'away', margin: -11 },
  { opponent: 'Sciences Bears', venue: 'home', margin: 5 },
];

export interface DemoGame {
  match: Match;
  events: MatchEvent[];
}

export interface DemoData {
  team: Team;
  players: Player[];
  games: DemoGame[];
  plays: Play[];
}

export interface DemoOptions {
  /** Local date the demo is loaded on (YYYY-MM-DD). */
  today: string;
  /** Device that may edit the games (they are validated, so read-only anyway). */
  deviceId: string;
  lang?: DemoLanguage;
  /**
   * When the demo is loaded: creation date of the team, roster and plays (so that the
   * backup reminder counts from the load, not from the first fictional game).
   */
  now?: string;
}

const addDays = (isoDate: string, days: number) => {
  const date = new Date(`${isoDate}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

/** The six Thursdays before `today` (today excluded), oldest first. */
export function demoGameDates(today: string): string[] {
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  const back = (weekday - 4 + 7) % 7 || 7;
  const last = addDays(today, -back);
  return GAME_PLANS.map((_, i) => addDays(last, -7 * (GAME_PLANS.length - 1 - i)));
}

function seasonOf(today: string): string {
  const [year, month] = today.split('-').map(Number) as [number, number];
  return month >= 8 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
}

/** A point of the half court inside the given zone. */
function shotPoint(rng: Rng, zone: ZoneKind): CourtPoint {
  const side = rng.chance(0.5) ? 1 : -1;
  const round = (p: CourtPoint) => ({
    x: Math.round(p.x * 100) / 100,
    y: Math.round(p.y * 100) / 100,
  });
  const polar = (minR: number, maxR: number, maxAngle: number) => {
    const r = rng.between(minR, maxR);
    const angle = rng.between(-maxAngle, maxAngle);
    return { x: r * Math.sin(angle), y: COURT.basketY + r * Math.cos(angle) };
  };
  switch (zone) {
    case 'rim':
      return round(polar(0.4, 1.2, 1.3));
    case 'paint': {
      const x = rng.between(0, COURT.laneWidth / 2 - 0.2) * side;
      return round({ x, y: rng.between(2.2, COURT.freeThrowLineY - 0.2) });
    }
    case 'mid': {
      // Outside the painted area: draw again until the point is.
      let p = polar(3.4, 6.2, 1.35);
      while (Math.abs(p.x) <= COURT.laneWidth / 2 && p.y <= COURT.freeThrowLineY) {
        p = polar(3.4, 6.2, 1.35);
      }
      return round(p);
    }
    case 'corner3':
      return round({
        x: side * rng.between(6.75, 7.3),
        y: rng.between(0.4, CORNER_THREE_MAX_Y - 0.2),
      });
    case 'arc3': {
      const p = polar(7.0, 8.0, 1.05);
      return round(p);
    }
  }
}

interface PlannedShot {
  kind: 'shot';
  player: number;
  point: CourtPoint;
  made: boolean;
  value: 2 | 3;
}
interface PlannedTrip {
  kind: 'trip';
  player: number;
  attempted: number;
  made: number;
}
interface PlannedFoul {
  kind: 'foul';
  player: number;
  foul: FoulKind;
}
type Planned = PlannedShot | PlannedTrip | PlannedFoul;

const pointsOf = (action: Planned) =>
  action.kind === 'shot'
    ? action.made
      ? action.value
      : 0
    : action.kind === 'trip'
      ? action.made
      : 0;

/** Spreads items evenly over the periods, in random order. */
function spread<T>(rng: Rng, items: T[], periods: number): T[][] {
  const out: T[][] = Array.from({ length: periods }, () => []);
  const offset = rng.int(0, periods - 1);
  rng.shuffle(items).forEach((item, i) => out[(i + offset) % periods]!.push(item));
  return out;
}

function planPlayerActions(rng: Rng, profileIndex: number, scale: number): Planned[] {
  const p = DEMO_PROFILES[profileIndex]!;
  const actions: Planned[] = [];
  const shots = Math.max(1, Math.round((p.shots * 0.88 + rng.between(-2, 2)) * scale));
  for (let i = 0; i < shots; i += 1) {
    const zone = ZONES[rng.weighted(p.mix)]!;
    const value = zone === 'corner3' || zone === 'arc3' ? 3 : 2;
    const rate = MAKE_RATE[zone] * (value === 3 ? p.three : p.two);
    actions.push({
      kind: 'shot',
      player: profileIndex,
      point: shotPoint(rng, zone),
      made: rng.chance(Math.min(0.85, rate)),
      value,
    });
  }
  const trips = rng.poisson(p.trips * 0.6 * scale);
  for (let i = 0; i < trips; i += 1) {
    const r = rng.next();
    const attempted = r < 0.84 ? 2 : r < 0.95 ? 1 : 3;
    let made = 0;
    for (let k = 0; k < attempted; k += 1) if (rng.chance(p.ft)) made += 1;
    actions.push({ kind: 'trip', player: profileIndex, attempted, made });
  }
  return actions;
}

function opponentScores(rng: Rng, points: number): (1 | 2 | 3)[] {
  const out: (1 | 2 | 3)[] = [];
  let left = points;
  while (left > 0) {
    const r = rng.next();
    const value: 1 | 2 | 3 = left >= 3 && r < 0.24 ? 3 : left >= 2 && r < 0.86 ? 2 : 1;
    out.push(value);
    left -= value;
  }
  return out;
}

/** Splits a game margin over the periods with some noise (sums exactly to `margin`). */
function periodMargins(rng: Rng, margin: number, periods: number): number[] {
  const noise = Array.from({ length: periods }, () => rng.int(-5, 5));
  const shift = noise.reduce((s, n) => s + n, 0) - margin;
  noise[periods - 1]! -= shift;
  return noise;
}

class GameRecorder {
  readonly events: MatchEvent[] = [];
  private seq = 0;

  constructor(
    private readonly rng: Rng,
    private readonly match: Match,
    private readonly startedAt: number,
  ) {}

  ctx() {
    return { match: this.match, state: replay(this.match, this.events) };
  }

  /**
   * Records an event. Lineups, substitutions and timeouts draw their ids from `idRng`, a
   * generator of their own, so adding them left every other figure of the demo unchanged.
   */
  push(event: NewMatchEvent, idRng: Rng = this.rng): MatchEvent {
    this.seq += 1;
    const full = {
      ...event,
      id: idRng.uuid(),
      matchId: this.match.id,
      deviceId: DEMO_RECORDER_DEVICE,
      seq: this.seq,
      createdAt: new Date(this.startedAt + this.seq * 21_000).toISOString(),
      author: 'coach',
    } as MatchEvent;
    this.events.push(full);
    return full;
  }

  lastAt(): string {
    return new Date(this.startedAt + (this.seq + 30) * 21_000).toISOString();
  }
}

/** Device recorded on the demo events (a fixed, fictional phone). */
export const DEMO_RECORDER_DEVICE = '0d3e0000-0000-4000-8000-00000000d3e0';

function playGame(
  rng: Rng,
  match: Match,
  plan: GamePlan,
  gameIndex: number,
  startedAt: number,
): MatchEvent[] {
  const rec = new GameRecorder(rng, match, startedAt);
  const ids = match.players.map((p) => p.playerId);
  // Lineups, substitutions and timeouts come from their own generator (see push).
  const bench = createRng(DEMO_SEED * 1000 + gameIndex);
  rec.push(lineupCommand(rec.ctx(), ids.slice(0, 5)), bench);
  const regulation = 4;
  const overtime = plan.overtimeMargin !== undefined;
  const periods = overtime ? regulation + 1 : regulation;

  // Our actions, period by period.
  const byPeriod: Planned[][] = Array.from({ length: periods }, () => []);
  DEMO_PROFILES.forEach((profile, index) => {
    spread(rng, planPlayerActions(rng, index, 1), regulation).forEach((list, period) =>
      byPeriod[period]!.push(...list),
    );
    if (overtime) byPeriod[regulation]!.push(...planPlayerActions(rng, index, 0.12));

    // #12 fouls out of the overtime game; #12 and #15 also pick up a technical and an
    // unsportsmanlike foul in other games.
    const fouledOut = profile.jersey === '12' && gameIndex === 2;
    const extra =
      (profile.jersey === '12' && gameIndex === 5) || (profile.jersey === '15' && gameIndex === 3);
    const count = fouledOut ? 5 : Math.min(extra ? 3 : 4, rng.poisson(profile.fouls));
    const fouls: PlannedFoul[] = Array.from({ length: count }, () => ({
      kind: 'foul',
      player: index,
      foul: 'personal',
    }));
    if (profile.jersey === '12' && gameIndex === 5)
      fouls.push({ kind: 'foul', player: index, foul: 'technical' });
    if (profile.jersey === '15' && gameIndex === 3)
      fouls.push({ kind: 'foul', player: index, foul: 'unsportsmanlike' });
    // Fouls tend to pile up late in the game.
    for (const foul of fouls) byPeriod[rng.weighted([2, 2, 3, 3])]!.push(foul);
  });

  const ours = byPeriod.map((list) => list.reduce((s, a) => s + pointsOf(a), 0));
  if (overtime) {
    // Enough overtime points for the planned win: extra layups by #15 if needed.
    const big = DEMO_PROFILES.findIndex((p) => p.jersey === '15');
    while (ours[regulation]! < plan.overtimeMargin! + 4) {
      byPeriod[regulation]!.push({
        kind: 'shot',
        player: big,
        point: shotPoint(rng, 'rim'),
        made: true,
        value: 2,
      });
      ours[regulation]! += 2;
    }
  }
  const margins = periodMargins(rng, plan.margin, regulation);
  const theirs = ours.map((points, i) =>
    i < regulation ? points - margins[i]! : points - plan.overtimeMargin!,
  );
  // At least 4 points per regulation period: move points from the best period.
  for (let i = 0; i < regulation; i += 1) {
    while (theirs[i]! < 4) {
      const best = theirs.slice(0, regulation).indexOf(Math.max(...theirs.slice(0, regulation)));
      theirs[i]! += 1;
      theirs[best]! -= 1;
    }
  }

  for (let period = 0; period < periods; period += 1) {
    const steps: (() => void)[] = byPeriod[period]!.map(
      (action) => () => playAction(rec, ids, action),
    );
    let opponentPoints = theirs[period]!;
    if (period === 1 && gameIndex % 2 === 0) {
      // Bench correction: a two recorded as a three, fixed with "−1".
      opponentPoints -= 2;
      steps.push(() => {
        rec.push(opponentScoreCommand(rec.ctx(), 3));
        rec.push(minusOnePointCommand(rec.ctx(), 'them'));
      });
    }
    for (const points of opponentScores(rng, opponentPoints)) {
      steps.push(() => rec.push(opponentScoreCommand(rec.ctx(), points)));
    }
    for (let i = rng.int(3, 5); i > 0; i -= 1) {
      steps.push(() => rec.push(opponentFoulCommand(rec.ctx())));
    }
    const shuffled = rng.shuffle(steps);
    const extras = benchMoments(bench, rec, shuffled.length);
    shuffled.forEach((step, i) => {
      extras.get(i)?.();
      step();
    });

    corrections(rng, rec, ids, gameIndex, period);
    if (gameIndex === 4 && period === 2) rec.push(benchTechnicalCommand(rec.ctx(), 'coach'));
    if (period < periods - 1) rec.push(advancePeriodCommand(rec.ctx()));
  }
  rec.push(endMatchCommand(rec.ctx()));
  match.updatedAt = rec.lastAt();
  return rec.events;
}

/**
 * What a real bench does besides scoring, at random moments of a period: two or three
 * substitutions with the time read on the scoreboard (a fouled-out player always goes
 * out first), and sometimes a timeout for either team. Keyed by the step they precede.
 */
function benchMoments(rng: Rng, rec: GameRecorder, steps: number): Map<number, () => void> {
  const moments = new Map<number, () => void>();
  const subs = rng.int(2, 3);
  const at = Array.from({ length: subs }, () => rng.int(0, Math.max(0, steps - 1))).sort(
    (a, b) => a - b,
  );
  const length = rec.ctx().state.periodLength;
  const times = Array.from({ length: subs }, () => rng.int(20, length - 30)).sort((a, b) => b - a);
  at.forEach((index, n) => {
    const previous = moments.get(index);
    moments.set(index, () => {
      previous?.();
      substitute(rng, rec, times[n]!);
    });
  });
  for (const team of ['us', 'them'] as const) {
    if (!rng.chance(team === 'us' ? 0.5 : 0.4)) continue;
    const index = rng.int(0, Math.max(0, steps - 1));
    const previous = moments.get(index);
    moments.set(index, () => {
      previous?.();
      if (rec.ctx().state.timeouts[team].remaining > 0) {
        rec.push(timeoutCommand(rec.ctx(), team), rng);
      }
    });
  }
  return moments;
}

/** One or two players change, fouled-out players first; the time never goes back. */
function substitute(rng: Rng, rec: GameRecorder, remaining: number): void {
  const { state } = rec.ctx();
  const court = state.onCourt ?? [];
  const available = state.players
    .filter((p) => !court.includes(p.playerId) && p.status !== 'fouled_out')
    .map((p) => p.playerId);
  const count = Math.min(Math.max(state.mustSubOut.length, rng.int(1, 2)), available.length);
  if (count === 0) return;
  const others = rng.shuffle(court.filter((id) => !state.mustSubOut.includes(id)));
  const outIds = [...state.mustSubOut, ...others].slice(0, count);
  const inIds = rng.shuffle(available).slice(0, count);
  rec.push(
    substitutionCommand(rec.ctx(), { remaining: Math.min(remaining, state.clock), inIds, outIds }),
    rng,
  );
}

/** A player who fouled out hands their planned shots to the bench (#14). */
function shooterFor(rec: GameRecorder, ids: string[], index: number): string {
  const line = rec.ctx().state.players.find((p) => p.playerId === ids[index]);
  if (line?.status !== 'fouled_out') return ids[index]!;
  const bench = DEMO_PROFILES.findIndex((p) => p.jersey === '14');
  return ids[bench]!;
}

function playAction(rec: GameRecorder, ids: string[], action: Planned): void {
  const playerId = shooterFor(rec, ids, action.player);
  if (action.kind === 'shot') {
    rec.push(
      shotCommand(rec.ctx(), {
        playerId,
        point: action.point,
        made: action.made,
        value: action.value,
      }),
    );
  } else if (action.kind === 'trip') {
    rec.push(
      freeThrowCommand(rec.ctx(), { playerId, attempted: action.attempted, made: action.made }),
    );
  } else {
    try {
      rec.push(foulCommand(rec.ctx(), { playerId: ids[action.player]!, kind: action.foul }));
    } catch (error) {
      // A foul planned after a foul-out is simply not recorded.
      if (!(error instanceof DomainError) || error.code !== 'PLAYER_FOULED_OUT') throw error;
    }
  }
}

/**
 * Other corrections a real bench makes: a shot given to the wrong player (amended), a
 * mistaken shot (undone) and a foul given by mistake ("−1 foul"). None of them change
 * the planned score.
 */
function corrections(rng: Rng, rec: GameRecorder, ids: string[], game: number, period: number) {
  if (period === 2 && game % 3 === 1) {
    const wrong = rec.push(
      shotCommand(rec.ctx(), { playerId: ids[4]!, point: { x: 0.3, y: 2.1 }, made: false }),
    );
    rec.push(amendCommand(rec.ctx(), wrong.id, { playerId: ids[2]! }));
  }
  if (period === 0 && rng.chance(0.6)) {
    rec.push(shotCommand(rec.ctx(), { playerId: ids[0]!, point: { x: -3, y: 6.5 }, made: true }));
    rec.push(undoLastCommand(rec.ctx()));
  }
  if (period === 3 && game % 2 === 1) {
    const victim = shooterFor(rec, ids, 5);
    rec.push(foulCommand(rec.ctx(), { playerId: victim, kind: 'personal' }));
    rec.push(minusOnePlayerFoulCommand(rec.ctx(), victim));
  }
}

/** Builds the whole demo. Pure and deterministic: same options, same data. */
export function generateDemo({ today, deviceId, lang = 'en', now }: DemoOptions): DemoData {
  const rng = createRng(DEMO_SEED);
  const teamId = rng.uuid();
  const playerIds = DEMO_PROFILES.map(() => rng.uuid());
  const matchIds = GAME_PLANS.map(() => rng.uuid());
  const playIds = Array.from({ length: DEMO_PLAY_COUNT }, () => rng.uuid());

  const dates = demoGameDates(today);
  const createdAt = now ?? `${today}T12:00:00.000Z`;
  const team: Team = {
    id: teamId,
    name: 'Campus Owls',
    season: seasonOf(today),
    createdAt,
    updatedAt: createdAt,
  };
  const players: Player[] = DEMO_PROFILES.map((p, i) => ({
    id: playerIds[i]!,
    teamId,
    firstName: p.firstName,
    lastName: p.lastName,
    usualJersey: p.jersey,
    createdAt,
    updatedAt: createdAt,
  }));
  const sheet: MatchPlayer[] = players.map((p) => ({
    playerId: p.id,
    jersey: p.usualJersey,
    firstName: p.firstName,
    lastName: p.lastName,
  }));

  const games = GAME_PLANS.map((plan, index): DemoGame => {
    const date = dates[index]!;
    const startedAt = Date.parse(`${date}T19:00:00.000Z`);
    const match: Match = {
      schemaVersion: 1,
      id: matchIds[index]!,
      teamId,
      teamName: team.name,
      date,
      opponent: plan.opponent,
      competition: 'FFSU',
      venue: plan.venue,
      format: 'quarters',
      players: sheet,
      rules: matchRulesSchema.parse({ teamFoulLimit: 4 }),
      status: 'validated',
      editorDeviceId: deviceId,
      createdAt: new Date(startedAt - 30 * 60_000).toISOString(),
      updatedAt: new Date(startedAt).toISOString(),
    };
    const events = playGame(rng, match, plan, index, startedAt);
    return { match, events };
  });

  return { team, players, games, plays: demoPlays(lang, playIds, createdAt) };
}
