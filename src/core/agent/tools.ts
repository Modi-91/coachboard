import { z } from 'zod';
import type { MatchState } from '../match/replay';
import type { Match } from '../schemas/match';
import {
  availablePeriods,
  benchTechnicals,
  collectRecords,
  completedGames,
  heavyFoulGames,
  periodKey,
  lineupStats,
  playerSummary,
  scoreFlow,
  seasonSummary,
  summarizeFouls,
  summarizeShooting,
  SHOT_ZONES,
  type ShootingSummary,
  type Split,
} from '../stats';
import {
  playerLabel,
  playerRef,
  resolvePlayer,
  weekday,
  type AgentContext,
  type AgentGame,
} from './context';
import { TOOL_DESCRIPTIONS, type ToolName } from './prompts/tool-descriptions';
import type { JsonSchema, ToolSpec } from './types';
import {
  describePlay,
  draftPlayInputSchema,
  DraftError,
  draftToPlay,
  PLAY_CATEGORIES,
  type DraftPlayInput,
  type Play,
} from '../playbook';

/** Short line shown in the agent's steps: an i18n key suffix and its values. */
export interface ToolSummary {
  key: ToolName;
  values: Record<string, string | number>;
}

export interface TrainingBlock {
  title: string;
  minutes: number;
  objective: string;
  details?: string | undefined;
}

export interface TrainingPlanDraft {
  date: string;
  title: string;
  duration_minutes: number;
  focus: string[];
  blocks: TrainingBlock[];
  rationale: string;
}

export interface ToolOutput {
  /** What the model receives (inside a delimited data block). */
  data: unknown;
  summary: ToolSummary;
  /** Proposal tools: something the coach may accept, shown in the interface. */
  draft?: { type: 'training_plan'; plan: TrainingPlanDraft } | { type: 'play'; play: Play };
}

export interface AgentTool<S extends z.ZodType = z.ZodType> {
  name: ToolName;
  kind: 'read' | 'draft';
  input: S;
  run(input: z.infer<S>, ctx: AgentContext): ToolOutput;
}

/** A failure the model can recover from (unknown player, wrong id): sent back as an error result. */
export class ToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ToolError';
  }
}

// ---------------------------------------------------------------- formatting helpers

const round1 = (n: number) => Math.round(n * 10) / 10;

function splitView({ made, attempted }: Split) {
  return { made, attempted, pct: attempted === 0 ? null : round1((made / attempted) * 100) };
}

function shootingView(s: ShootingSummary) {
  return {
    points: s.points,
    field_goals: splitView(s.fg),
    two_points: splitView(s.fg2),
    three_points: splitView(s.fg3),
    free_throws: splitView(s.ft),
  };
}

function zonesView(s: ShootingSummary) {
  return SHOT_ZONES.map((zone) => ({ zone, ...splitView(s.zones[zone]) }));
}

/** Ids are UUIDs: the model gets the first 8 characters, which is enough on one device. */
const shortId = (id: string) => id.slice(0, 8);

const outcomeOf = (us: number, them: number) => (us > them ? 'won' : us < them ? 'lost' : 'tied');

// ---------------------------------------------------------------- lookups

function findGame(ctx: AgentContext, matchId: string | undefined): AgentGame {
  if (!matchId) {
    const last = completedGames(ctx.games).at(-1);
    if (!last) throw new ToolError('No completed game yet.');
    return last;
  }
  const id = matchId.trim().toLowerCase();
  const game =
    id.length >= 6 ? ctx.games.find((g) => g.match.id.toLowerCase().startsWith(id)) : undefined;
  if (!game) throw new ToolError(`Unknown match_id "${matchId}". Call list_matches to get ids.`);
  return game;
}

function findPlayerId(ctx: AgentContext, query: string): string {
  const player = resolvePlayer(ctx, query);
  if (!player) {
    throw new ToolError(
      `Unknown or ambiguous player "${query}". Use a jersey number from the roster in the context.`,
    );
  }
  return player.playerId;
}

/** Completed games, oldest first, optionally only the last N. */
function lastGames(ctx: AgentContext, n: number | undefined): AgentGame[] {
  const games = completedGames(ctx.games);
  return n ? games.slice(-n) : games;
}

function scopeGames(ctx: AgentContext, matchId: string | undefined): AgentGame[] {
  return matchId ? [findGame(ctx, matchId)] : completedGames(ctx.games);
}

function checkPeriod(games: readonly AgentGame[], period: string | undefined): string | undefined {
  if (!period) return undefined;
  const key = period.trim().toUpperCase();
  const known = availablePeriods(games);
  if (!known.includes(key)) {
    throw new ToolError(
      `Unknown period "${period}". Periods in scope: ${known.join(', ') || 'none'}.`,
    );
  }
  return key;
}

function gameHeader(game: AgentGame) {
  const { match, state } = game;
  return {
    match_id: shortId(match.id),
    date: match.date,
    weekday: weekday(match.date),
    opponent: match.opponent,
    venue: match.venue,
    status: state.ended ? 'completed' : 'live',
  };
}

// ---------------------------------------------------------------- input schemas

const matchIdField = z
  .string()
  .min(6)
  .max(36)
  .describe('match_id from list_matches (first 8 characters are enough).');
const playerField = z
  .string()
  .min(1)
  .max(60)
  .describe('Jersey number such as "12" (or the player\'s name when names are shared).');
const lastNField = z.number().int().min(1).max(100).describe('Only the last N completed games.');
const periodField = z
  .string()
  .min(2)
  .max(4)
  .describe('Period key: "Q1".."Q4", "H1", "H2", "OT1"...');

// ---------------------------------------------------------------- tools

const listMatches: AgentTool = {
  name: 'list_matches',
  kind: 'read',
  input: z.object({
    limit: z
      .number()
      .int()
      .min(1)
      .max(50)
      .optional()
      .describe('Most recent games first (default 20).'),
  }),
  run({ limit }: { limit?: number | undefined }, ctx) {
    const sorted = [...ctx.games].sort((a, b) => b.match.date.localeCompare(a.match.date));
    const matches = sorted.slice(0, limit ?? 20).map((game) => {
      const { us, them } = game.state.score;
      return {
        ...gameHeader(game),
        score: { us, them },
        result: game.state.ended ? outcomeOf(us, them) : null,
      };
    });
    const completed = ctx.games.filter((g) => g.state.ended).length;
    return {
      data: {
        games_total: ctx.games.length,
        completed,
        live: ctx.games.length - completed,
        matches,
      },
      summary: { key: 'list_matches', values: { count: matches.length } },
    };
  },
};

/** Playing time in minutes with one decimal; null when lineups were not recorded. */
const minutesOf = (seconds: number | null) => (seconds === null ? null : round1(seconds / 60));

/** Timeouts taken by each team, in total and per period (overtimes included). */
function timeoutsView(match: Pick<Match, 'format'>, state: MatchState) {
  const { us, them } = state.timeouts;
  const sum = (list: number[]) => list.reduce((total, n) => total + n, 0);
  return {
    total: { us: sum(us.byPeriod), them: sum(them.byPeriod) },
    by_period: us.byPeriod.map((count, i) => ({
      period: periodKey(i + 1, match.format),
      us: count,
      them: them.byPeriod[i] ?? 0,
    })),
  };
}

const getMatchSummary: AgentTool = {
  name: 'get_match_summary',
  kind: 'read',
  input: z.object({ match_id: matchIdField.optional() }),
  run({ match_id }: { match_id?: string | undefined }, ctx) {
    const game = findGame(ctx, match_id);
    const { match, state } = game;
    const records = collectRecords([game]);
    const margins = scoreFlow(game).map((p) => p.margin);
    const periods = state.scoreByPeriod.us.length;
    const scoreByPeriod = Array.from(
      { length: Math.max(periods, state.scoreByPeriod.them.length) },
      (_, i) => ({
        period: periodKey(i + 1, match.format),
        us: state.scoreByPeriod.us[i] ?? 0,
        them: state.scoreByPeriod.them[i] ?? 0,
      }),
    );
    const players = [...state.players]
      .sort((a, b) => b.points - a.points)
      .map((line) => ({
        ...playerRef(ctx, line.playerId),
        points: line.points,
        two_points: splitView({ made: line.shooting.fg2m, attempted: line.shooting.fg2a }),
        three_points: splitView({ made: line.shooting.fg3m, attempted: line.shooting.fg3a }),
        free_throws: splitView({ made: line.shooting.ftm, attempted: line.shooting.fta }),
        fouls: line.fouls.total,
        fouled_out: line.status === 'fouled_out',
        minutes: minutesOf(line.seconds),
        plus_minus: line.plusMinus,
      }));
    return {
      data: {
        ...gameHeader(game),
        final_score: state.score,
        result: state.ended ? outcomeOf(state.score.us, state.score.them) : null,
        score_by_period: scoreByPeriod,
        largest_lead: Math.max(0, ...margins),
        largest_deficit: Math.max(0, ...margins.map((m) => -m)),
        team_shooting: shootingView(summarizeShooting(records.shots, records.freeThrows)),
        players,
        team_fouls_by_period: state.teamFoulsByPeriod.us,
        technicals: { coach: state.coach.coachTechnicals, bench: state.coach.benchTechnicals },
        timeouts: timeoutsView(match, state),
        lineups_recorded: state.lineups.length > 0,
      },
      summary: {
        key: 'get_match_summary',
        values: { opponent: match.opponent, us: state.score.us, them: state.score.them },
      },
    };
  },
};

const getTeamStats: AgentTool = {
  name: 'get_team_stats',
  kind: 'read',
  input: z.object({ last_n_games: lastNField.optional() }),
  run({ last_n_games }: { last_n_games?: number | undefined }, ctx) {
    const games = lastGames(ctx, last_n_games);
    const season = seasonSummary(games);
    const seen = new Set(games.flatMap((g) => g.match.players.map((p) => p.playerId)));
    const players = [...seen]
      .map((id) => {
        const ps = playerSummary(games, id);
        return {
          ...playerRef(ctx, id),
          games: ps.games,
          points_per_game: ps.averages ? round1(ps.averages.points) : null,
          fouls_per_game: ps.averages ? round1(ps.averages.fouls) : null,
          field_goals: splitView(ps.shooting.fg),
          three_points: splitView(ps.shooting.fg3),
          free_throws: splitView(ps.shooting.ft),
        };
      })
      .sort((a, b) => (b.points_per_game ?? 0) - (a.points_per_game ?? 0));
    return {
      data: {
        team: ctx.team.name,
        season: ctx.team.season,
        games: season.games,
        record: { won: season.won, lost: season.lost, tied: season.tied },
        averages: season.averages
          ? {
              points_for: round1(season.averages.pointsFor),
              points_against: round1(season.averages.pointsAgainst),
              margin: round1(season.averages.margin),
            }
          : null,
        shooting: shootingView(season.shooting),
        zones: zonesView(season.shooting),
        results: season.results.map((r) => ({
          match_id: shortId(r.matchId),
          date: r.date,
          opponent: r.opponent,
          us: r.us,
          them: r.them,
          result: r.outcome,
        })),
        technicals: season.technicals,
        players,
      },
      summary: {
        key: 'get_team_stats',
        values: { games: season.games, won: season.won, lost: season.lost },
      },
    };
  },
};

const getPlayerStats: AgentTool = {
  name: 'get_player_stats',
  kind: 'read',
  input: z.object({ player: playerField, last_n_games: lastNField.optional() }),
  run({ player, last_n_games }: { player: string; last_n_games?: number | undefined }, ctx) {
    const playerId = findPlayerId(ctx, player);
    const games = lastGames(ctx, last_n_games);
    const ps = playerSummary(games, playerId);
    const ownGames = games.filter((g) => g.match.players.some((p) => p.playerId === playerId));
    const team = seasonSummary(ownGames).shooting;
    return {
      data: {
        player: playerRef(ctx, playerId),
        games: ps.games,
        points_per_game: ps.averages ? round1(ps.averages.points) : null,
        fouls_per_game: ps.averages ? round1(ps.averages.fouls) : null,
        minutes_per_game:
          ps.averages?.minutes !== null && ps.averages ? round1(ps.averages.minutes) : null,
        plus_minus_per_game:
          ps.averages?.plusMinus !== null && ps.averages ? round1(ps.averages.plusMinus) : null,
        shooting: shootingView(ps.shooting),
        zones: SHOT_ZONES.map((zone) => ({
          zone,
          ...splitView(ps.shooting.zones[zone]),
          team_pct: splitView(team.zones[zone]).pct,
        })),
        team_reference: {
          note: 'Whole team, same games as the player.',
          field_goals: splitView(team.fg),
          three_points: splitView(team.fg3),
          free_throws: splitView(team.ft),
        },
        games_with_4_fouls_or_more: ps.fourPlusFoulGames,
        fouled_out_games: ps.fouledOutGames,
        game_log: [...ps.lines].reverse().map((line) => ({
          match_id: shortId(line.matchId),
          date: line.date,
          opponent: line.opponent,
          points: line.points,
          fouls: line.fouls,
          fouled_out: line.fouledOut,
          minutes: minutesOf(line.seconds),
          plus_minus: line.plusMinus,
          field_goals: splitView(line.shooting.fg),
          three_points: splitView(line.shooting.fg3),
          free_throws: splitView(line.shooting.ft),
        })),
      },
      summary: {
        key: 'get_player_stats',
        values: { player: playerLabel(ctx, playerId), games: ps.games },
      },
    };
  },
};

const getShotChartByZone: AgentTool = {
  name: 'get_shot_chart_by_zone',
  kind: 'read',
  input: z.object({
    player: playerField.optional(),
    match_id: matchIdField.optional(),
    period: periodField.optional(),
  }),
  run(
    input: {
      player?: string | undefined;
      match_id?: string | undefined;
      period?: string | undefined;
    },
    ctx,
  ) {
    const games = scopeGames(ctx, input.match_id);
    const playerId = input.player ? findPlayerId(ctx, input.player) : null;
    const period = checkPeriod(games, input.period);
    const records = collectRecords(games, { playerId, periodKey: period ?? null });
    const shooting = summarizeShooting(records.shots, records.freeThrows);
    return {
      data: {
        scope: {
          player: playerId ? playerRef(ctx, playerId) : 'whole team',
          match_id: input.match_id ? shortId(games[0]!.match.id) : 'all completed games',
          period: period ?? 'all periods',
          games: games.length,
        },
        zones: zonesView(shooting),
        totals: {
          field_goals: splitView(shooting.fg),
          two_points: splitView(shooting.fg2),
          three_points: splitView(shooting.fg3),
        },
      },
      summary: { key: 'get_shot_chart_by_zone', values: { shots: shooting.fg.attempted } },
    };
  },
};

const getFoulReport: AgentTool = {
  name: 'get_foul_report',
  kind: 'read',
  input: z.object({ player: playerField.optional(), match_id: matchIdField.optional() }),
  run(input: { player?: string | undefined; match_id?: string | undefined }, ctx) {
    const games = scopeGames(ctx, input.match_id);
    const playerId = input.player ? findPlayerId(ctx, input.player) : null;
    const records = collectRecords(games, { playerId });
    const fouls = summarizeFouls(records.fouls, availablePeriods(games));
    const heavy = heavyFoulGames(games).filter((h) => !playerId || h.playerId === playerId);
    const dateOf = new Map(games.map((g) => [g.match.id, g.match]));
    return {
      data: {
        scope: {
          player: playerId ? playerRef(ctx, playerId) : 'whole team',
          match_id: input.match_id ? shortId(games[0]!.match.id) : 'all completed games',
          games: games.length,
        },
        total: fouls.total,
        per_game: games.length ? round1(fouls.total / games.length) : null,
        by_kind: fouls.byKind,
        by_period: fouls.byPeriod.map((p) => ({ period: p.periodKey, fouls: p.count })),
        by_moment_of_period: fouls.byPhase,
        by_player: fouls.byPlayer.map((p) => ({
          ...playerRef(ctx, p.playerId),
          total: p.total,
          by_kind: p.byKind,
        })),
        games_with_4_fouls_or_more: heavy.map((h) => ({
          match_id: shortId(h.matchId),
          date: dateOf.get(h.matchId)?.date,
          opponent: dateOf.get(h.matchId)?.opponent,
          ...playerRef(ctx, h.playerId),
          fouls: h.fouls,
        })),
        technicals: playerId ? undefined : benchTechnicals(games),
      },
      summary: { key: 'get_foul_report', values: { fouls: fouls.total } },
    };
  },
};

const comparePeriods: AgentTool = {
  name: 'compare_periods',
  kind: 'read',
  input: z.object({ match_id: matchIdField.optional(), player: playerField.optional() }),
  run(input: { match_id?: string | undefined; player?: string | undefined }, ctx) {
    const games = scopeGames(ctx, input.match_id);
    const playerId = input.player ? findPlayerId(ctx, input.player) : null;
    const periods = availablePeriods(games).map((key) => {
      let played = 0;
      let pointsFor = 0;
      let pointsAgainst = 0;
      for (const { match, state } of games) {
        for (let p = 1; p <= state.period; p += 1) {
          if (periodKey(p, match.format) !== key) continue;
          played += 1;
          pointsFor += state.scoreByPeriod.us[p - 1] ?? 0;
          pointsAgainst += state.scoreByPeriod.them[p - 1] ?? 0;
        }
      }
      const records = collectRecords(games, { playerId, periodKey: key });
      const shooting = summarizeShooting(records.shots, records.freeThrows);
      const team = playerId
        ? {}
        : {
            points_allowed: pointsAgainst,
            avg_points_scored: played ? round1(pointsFor / played) : null,
            avg_points_allowed: played ? round1(pointsAgainst / played) : null,
          };
      return {
        period: key,
        games: played,
        points_scored: playerId ? shooting.points : pointsFor,
        ...team,
        field_goals: splitView(shooting.fg),
        three_points: splitView(shooting.fg3),
        free_throws: splitView(shooting.ft),
        fouls: records.fouls.length,
      };
    });
    return {
      data: {
        scope: {
          player: playerId ? playerRef(ctx, playerId) : 'whole team',
          match_id: input.match_id ? shortId(games[0]!.match.id) : 'all completed games',
          games: games.length,
        },
        periods,
      },
      summary: { key: 'compare_periods', values: { periods: periods.length } },
    };
  },
};

const trainingPlanInput = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .describe("Day of the session, YYYY-MM-DD (today's date is in the context)."),
  title: z.string().min(1).max(120),
  duration_minutes: z.number().int().min(15).max(240),
  focus: z.array(z.string().min(1).max(80)).min(1).max(5),
  blocks: z
    .array(
      z.object({
        title: z.string().min(1).max(80),
        minutes: z.number().int().min(1).max(120),
        objective: z.string().min(1).max(300),
        details: z.string().max(600).optional(),
      }),
    )
    .min(1)
    .max(12),
  rationale: z.string().min(1).max(800),
});

const draftTrainingPlan: AgentTool<typeof trainingPlanInput> = {
  name: 'draft_training_plan',
  kind: 'draft',
  input: trainingPlanInput,
  run(plan) {
    const total = plan.blocks.reduce((acc, b) => acc + b.minutes, 0);
    const warnings =
      total === plan.duration_minutes
        ? []
        : [`Blocks add up to ${total} minutes, not ${plan.duration_minutes}.`];
    return {
      data: {
        status: 'draft_shown_to_coach',
        note: 'Nothing was saved. The coach reviews the draft and may save it.',
        total_minutes: total,
        warnings,
      },
      summary: { key: 'draft_training_plan', values: { title: plan.title, minutes: total } },
      draft: { type: 'training_plan', plan },
    };
  },
};

// ---------------------------------------------------------------- playbook

const fold = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

function findPlay(ctx: AgentContext, playId: string): Play {
  const id = playId.trim().toLowerCase();
  const play = id.length >= 6 ? ctx.plays.find((p) => p.id.startsWith(id)) : undefined;
  if (!play) throw new ToolError(`Unknown play_id "${playId}". Call search_playbook to get ids.`);
  return play;
}

const searchPlaybook: AgentTool = {
  name: 'search_playbook',
  kind: 'read',
  input: z.object({
    query: z
      .string()
      .max(80)
      .optional()
      .describe('Words to look for in names, tags, descriptions and instructions.'),
    category: z.enum(PLAY_CATEGORIES).optional(),
  }),
  run(
    { query, category }: { query?: string | undefined; category?: Play['category'] | undefined },
    ctx,
  ) {
    const words = fold(query ?? '')
      .split(/\s+/)
      .filter(Boolean);
    const matches = ctx.plays
      .filter((play) => !category || play.category === category)
      .filter((play) => {
        const text = fold([play.name, ...play.tags, play.description, play.instructions].join(' '));
        return words.every((word) => text.includes(word));
      })
      .map((play) => ({
        play_id: shortId(play.id),
        name: play.name,
        category: play.category,
        tags: play.tags,
        court: play.court,
        steps: play.steps.length,
        description: play.description.slice(0, 200),
      }));
    return {
      data: { plays_in_playbook: ctx.plays.length, matches },
      summary: { key: 'search_playbook', values: { count: matches.length } },
    };
  },
};

const getPlayDetails: AgentTool = {
  name: 'get_play_details',
  kind: 'read',
  input: z.object({ play_id: z.string().min(6).max(36).describe('play_id from search_playbook.') }),
  run({ play_id }: { play_id: string }, ctx) {
    const play = findPlay(ctx, play_id);
    return {
      data: { play_id: shortId(play.id), ...describePlay(play) },
      summary: { key: 'get_play_details', values: { name: play.name } },
    };
  },
};

/** Placeholder id: the app gives the play a real id when the coach keeps it. */
export const DRAFT_PLAY_ID = '00000000-0000-4000-8000-000000000000';

const draftPlay: AgentTool<typeof draftPlayInputSchema> = {
  name: 'draft_play',
  kind: 'draft',
  input: draftPlayInputSchema,
  run(input: DraftPlayInput, ctx) {
    let play: Play;
    try {
      play = draftToPlay(input, {
        id: DRAFT_PLAY_ID,
        now: ctx.now.toISOString(),
        source: 'assistant',
      });
    } catch (error) {
      if (error instanceof DraftError) throw new ToolError(error.message);
      throw error;
    }
    return {
      data: {
        status: 'draft_shown_to_coach',
        note: 'Nothing was saved. The coach sees an animated preview and may add it to the playbook.',
        steps: describePlay(play).steps,
      },
      summary: { key: 'draft_play', values: { name: play.name, steps: play.steps.length } },
      draft: { type: 'play', play },
    };
  },
};

const getLineupStats: AgentTool = {
  name: 'get_lineup_stats',
  kind: 'read',
  input: z.object({
    match_id: matchIdField.optional(),
    last_n_games: lastNField.optional(),
    min_minutes: z
      .number()
      .min(0)
      .max(60)
      .optional()
      .describe('Leave out fives that played fewer minutes in total (default 2).'),
  }),
  run(
    {
      match_id,
      last_n_games,
      min_minutes,
    }: { match_id?: string | undefined; last_n_games?: number | undefined; min_minutes?: number },
    ctx,
  ) {
    const games = match_id ? [findGame(ctx, match_id)] : lastGames(ctx, last_n_games);
    const all = match_id
      ? games[0]!.state.lineups.map((line) => ({ ...line, games: 1 }))
      : lineupStats(games);
    const tracked = games.filter((g) => g.state.lineups.length > 0).length;
    const fives = all
      .filter((line) => line.seconds >= (min_minutes ?? 2) * 60)
      .map((line) => ({
        players: line.playerIds.map((id) => playerRef(ctx, id)),
        games: line.games,
        minutes: round1(line.seconds / 60),
        points_for: line.pointsFor,
        points_against: line.pointsAgainst,
        plus_minus: line.plusMinus,
        plus_minus_per_10_min:
          line.seconds > 0 ? round1((line.plusMinus * 600) / line.seconds) : null,
      }))
      .sort((a, b) => b.plus_minus - a.plus_minus || b.minutes - a.minutes);
    return {
      data: {
        games_in_scope: games.length,
        games_with_lineups: tracked,
        note:
          tracked === 0
            ? 'Lineups were not recorded in these games: minutes, plus-minus and fives are unknown.'
            : 'Only games where the coach recorded the five on court count.',
        fives,
      },
      summary: { key: 'get_lineup_stats', values: { count: fives.length } },
    };
  },
};

// ---------------------------------------------------------------- V2: live game and progress

/** The game being recorded now (the most recent one if several are open). */
function liveGame(ctx: AgentContext): AgentGame {
  const live = ctx.games
    .filter((g) => !g.state.ended)
    .sort((a, b) => a.match.date.localeCompare(b.match.date));
  const game = live.at(-1);
  if (!game) throw new ToolError('No game in progress. Use get_match_summary for a past game.');
  return game;
}

const getLiveMatch: AgentTool = {
  name: 'get_live_match',
  kind: 'read',
  input: z.object({}),
  run(_input: Record<string, never>, ctx) {
    const game = liveGame(ctx);
    const { match, state } = game;
    const records = collectRecords([game]);
    const margins = scoreFlow(game).map((p) => p.margin);
    const onCourt = state.onCourt ? new Set(state.onCourt) : null;
    const players = [...state.players]
      .sort((a, b) => b.points - a.points)
      .map((line) => ({
        ...playerRef(ctx, line.playerId),
        on_court: onCourt ? onCourt.has(line.playerId) : null,
        points: line.points,
        field_goals: splitView({
          made: line.shooting.fg2m + line.shooting.fg3m,
          attempted: line.shooting.fg2a + line.shooting.fg3a,
        }),
        three_points: splitView({ made: line.shooting.fg3m, attempted: line.shooting.fg3a }),
        free_throws: splitView({ made: line.shooting.ftm, attempted: line.shooting.fta }),
        fouls: line.fouls.total,
        foul_status: line.status,
        minutes: minutesOf(line.seconds),
        plus_minus: line.plusMinus,
      }));
    return {
      data: {
        ...gameHeader(game),
        note: 'Game in progress: every figure is partial and not counted in season figures.',
        period: periodKey(state.period, match.format),
        score: state.score,
        margin: state.score.us - state.score.them,
        score_by_period: state.scoreByPeriod.us.map((us, i) => ({
          period: periodKey(i + 1, match.format),
          us,
          them: state.scoreByPeriod.them[i] ?? 0,
        })),
        largest_lead: Math.max(0, ...margins),
        largest_deficit: Math.max(0, ...margins.map((m) => -m)),
        team_fouls_this_period: state.teamFouls,
        in_penalty: state.inPenalty,
        timeouts_left: { us: state.timeouts.us.remaining, them: state.timeouts.them.remaining },
        team_shooting: shootingView(summarizeShooting(records.shots, records.freeThrows)),
        players,
        lineups_recorded: state.onCourt !== null,
        technicals: { coach: state.coach.coachTechnicals, bench: state.coach.benchTechnicals },
      },
      summary: {
        key: 'get_live_match',
        values: { opponent: match.opponent, us: state.score.us, them: state.score.them },
      },
    };
  },
};

/** Averages of a run of games, for the "earlier vs recent" comparison. */
function progressWindow(games: readonly AgentGame[], playerId: string) {
  const ps = playerSummary(games, playerId);
  return {
    games: ps.games,
    points_per_game: ps.averages ? round1(ps.averages.points) : null,
    fouls_per_game: ps.averages ? round1(ps.averages.fouls) : null,
    plus_minus_per_game:
      ps.averages?.plusMinus !== null && ps.averages ? round1(ps.averages.plusMinus) : null,
    field_goal_pct: splitView(ps.shooting.fg).pct,
    three_point_pct: splitView(ps.shooting.fg3).pct,
    free_throw_pct: splitView(ps.shooting.ft).pct,
  };
}

type Window = ReturnType<typeof progressWindow>;
const WINDOW_KEYS = [
  'points_per_game',
  'fouls_per_game',
  'plus_minus_per_game',
  'field_goal_pct',
  'three_point_pct',
  'free_throw_pct',
] as const;

const getPlayerProgress: AgentTool = {
  name: 'get_player_progress',
  kind: 'read',
  input: z.object({
    player: playerField,
    last_n_games: lastNField.optional().describe('Games to follow (default 10, most recent).'),
  }),
  run({ player, last_n_games }: { player: string; last_n_games?: number | undefined }, ctx) {
    const playerId = findPlayerId(ctx, player);
    const games = lastGames(ctx, last_n_games ?? 10).filter((g) =>
      g.match.players.some((p) => p.playerId === playerId),
    );
    const ps = playerSummary(games, playerId);
    const half = Math.floor(games.length / 2);
    let trend: Record<string, unknown> | null = null;
    if (half >= 1) {
      const earlier = progressWindow(games.slice(0, games.length - half), playerId);
      const recent = progressWindow(games.slice(-half), playerId);
      const change = (key: (typeof WINDOW_KEYS)[number]) => {
        const a = earlier[key as keyof Window] as number | null;
        const b = recent[key as keyof Window] as number | null;
        return a === null || b === null ? null : round1(b - a);
      };
      trend = {
        note: 'Earlier games vs the most recent ones; change = recent minus earlier.',
        earlier,
        recent,
        change: Object.fromEntries(WINDOW_KEYS.map((key) => [key, change(key)])),
      };
    }
    return {
      data: {
        player: playerRef(ctx, playerId),
        games: ps.games,
        note:
          ps.games < 4
            ? 'Fewer than 4 games: a trend is not significant yet.'
            : 'Completed games only, oldest first.',
        by_game: ps.lines.map((line) => ({
          match_id: shortId(line.matchId),
          date: line.date,
          opponent: line.opponent,
          points: line.points,
          field_goals: splitView(line.shooting.fg),
          three_points: splitView(line.shooting.fg3),
          free_throws: splitView(line.shooting.ft),
          fouls: line.fouls,
          minutes: minutesOf(line.seconds),
          plus_minus: line.plusMinus,
        })),
        best_game:
          ps.lines.length === 0
            ? null
            : (() => {
                const best = [...ps.lines].sort((a, b) => b.points - a.points)[0]!;
                return {
                  match_id: shortId(best.matchId),
                  opponent: best.opponent,
                  points: best.points,
                };
              })(),
        trend,
      },
      summary: {
        key: 'get_player_progress',
        values: { player: playerLabel(ctx, playerId), games: ps.games },
      },
    };
  },
};

export const AGENT_TOOLS: readonly AgentTool[] = [
  listMatches,
  getLiveMatch,
  getMatchSummary,
  getTeamStats,
  getPlayerStats,
  getPlayerProgress,
  getLineupStats,
  getShotChartByZone,
  getFoulReport,
  comparePeriods,
  searchPlaybook,
  getPlayDetails,
  draftTrainingPlan as unknown as AgentTool,
  draftPlay as unknown as AgentTool,
];

export function findTool(name: string): AgentTool | undefined {
  return AGENT_TOOLS.find((tool) => tool.name === name);
}

/** JSON schema of a tool input, without the meta keys providers do not need. */
export function toolParameters(tool: AgentTool): JsonSchema {
  const schema = z.toJSONSchema(tool.input) as JsonSchema;
  delete schema.$schema;
  return schema;
}

export function toolSpecs(tools: readonly AgentTool[] = AGENT_TOOLS): ToolSpec[] {
  return tools.map((tool) => ({
    name: tool.name,
    description: TOOL_DESCRIPTIONS[tool.name],
    parameters: toolParameters(tool),
  }));
}

export type ToolExecution = { ok: true; output: ToolOutput } | { ok: false; error: string };

/**
 * Validates the model's input with the tool's Zod schema, then runs the tool on the
 * device's data. Never throws: every failure becomes an error the model can read.
 */
export function executeTool(name: string, input: unknown, ctx: AgentContext): ToolExecution {
  const tool = findTool(name);
  if (!tool) return { ok: false, error: `Unknown tool "${name}".` };
  const parsed = tool.input.safeParse(input ?? {});
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'input'}: ${issue.message}`)
      .join('; ');
    return { ok: false, error: `Invalid input for ${name}: ${issues}` };
  }
  try {
    return { ok: true, output: tool.run(parsed.data, ctx) };
  } catch (error) {
    if (error instanceof ToolError) return { ok: false, error: error.message };
    return { ok: false, error: `The tool ${name} failed.` };
  }
}
