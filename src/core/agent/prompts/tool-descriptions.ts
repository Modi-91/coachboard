/**
 * Tool descriptions sent to the model. Versioned on purpose: any change here can change
 * the agent's behaviour, so bump TOOL_DESCRIPTIONS_VERSION and re-run the model evaluation.
 */
export const TOOL_DESCRIPTIONS_VERSION = '1.4.0';

export const TOOL_DESCRIPTIONS = {
  list_matches:
    'Lists the games recorded for the team, most recent first: id, date, weekday, opponent, ' +
    'home/away, score, result and status (live games are not counted in season figures). ' +
    'Call it first when the coach mentions a game by opponent or date, to get its match_id.',
  get_live_match:
    'The game being recorded right now: period, score and score by period, margin, largest ' +
    'lead and deficit, team fouls of the period and penalty, timeouts left, team shooting, ' +
    'and every player line (on court or not, points, shooting, fouls and foul status, minutes ' +
    'and plus-minus when lineups are recorded). Figures are partial. Use it for any question ' +
    'about the current game ("where are we?", "who is in foul trouble?").',
  get_match_summary:
    'Box score of one game: final score, score by period, result, team shooting (2 pts, 3 pts, ' +
    'free throws, with percentages), every player line (points, shooting, fouls, and minutes ' +
    'and plus-minus when the coach recorded lineups, null otherwise), largest lead and deficit, ' +
    'players who fouled out, technical fouls, timeouts taken by each team per period. Without ' +
    'match_id: the most recent completed game.',
  get_team_stats:
    'Season figures over completed games: wins and losses, average points for and against, ' +
    'team shooting by type and by court zone, results game by game, and one line per player ' +
    '(games, points per game, shooting, fouls per game). Optionally only the last N games.',
  get_player_stats:
    'One player over completed games: points and fouls per game, shooting by type and by zone ' +
    'compared with the team, games with 4 fouls or more, fouled-out games, minutes and ' +
    'plus-minus per game (null when lineups were not recorded), and the game-by-game ' +
    'log. The player is given by jersey number (e.g. "12") or, if names are shared, by name.',
  get_player_progress:
    "One player's progression over the last completed games (default 10): a line per game, " +
    'oldest first (points, shooting, fouls, minutes, plus-minus), the best game, and a trend ' +
    'comparing the earlier games with the most recent ones, with the change already ' +
    'computed. Use it for "is he improving?" or a player\'s evolution.',
  get_lineup_stats:
    'The fives (groups of 5 players on court together) with their minutes, points for and ' +
    'against, plus-minus and plus-minus per 10 minutes, best first. For one game or summed ' +
    'over completed games (optionally the last N). Only games where the coach recorded ' +
    'lineups count; if none did, say that minutes and fives are not recorded.',
  get_shot_chart_by_zone:
    'Made and attempted shots and percentage for each court zone (paint, mid-range, left and ' +
    'right corner three, left and right wing three, top of the key three). Can be narrowed to ' +
    'a player, a game and/or a period (e.g. "Q4", "H2", "OT1").',
  get_foul_report:
    'Fouls by kind (personal, technical, unsportsmanlike, disqualifying), by period, by moment ' +
    'of the period (early, middle, late), by player, games where a player reached 4 fouls, and ' +
    'coach/bench technicals. Can be narrowed to a player and/or a game.',
  compare_periods:
    'Period-by-period comparison (Q1..Q4 or H1, H2, then overtimes): points scored and allowed, ' +
    'shooting and fouls per period. For one game, or summed over completed games with ' +
    'averages. Can be narrowed to a player (then points and shooting are for that player only).',
  search_playbook:
    "Searches the coach's playbook (the team's own plays): by words in names, tags, " +
    'descriptions and instructions, and/or by category. Without arguments: every play. ' +
    'Returns play_id, name, category, tags and number of steps.',
  get_play_details:
    'One play of the playbook in words: category, tags, description, coaching instructions, ' +
    "and for each step the players' positions (named court spots), who has the ball and the " +
    'actions (cuts, passes, dribbles, screens).',
  draft_play:
    'Shows the coach a DRAFT play on an animated court. Nothing is saved: the coach may add ' +
    'it to the playbook, edit it or discard it. Place players with named spots (step 1: all ' +
    'players on the floor, "X1".."X5" for defenders), give the ball holder, then actions per ' +
    'step: move, dribble or screen to a spot or a teammate, pass to a teammate (only the ball ' +
    'holder passes). Each step starts where the previous one ended. Keep it to 2-5 steps.',
  draft_training_plan:
    'Shows the coach a DRAFT training plan built from the statistics. Nothing is saved: the ' +
    'coach reviews the draft and decides to save it or not. Give the date (YYYY-MM-DD), a ' +
    'title, the total duration, the focus points, the blocks (title, minutes, objective, ' +
    'details) and a short rationale that refers to the figures you used.',
} as const;

export type ToolName = keyof typeof TOOL_DESCRIPTIONS;
