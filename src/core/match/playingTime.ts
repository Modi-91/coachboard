/**
 * Who is on court, for how long, and with what score: the playing time, plus-minus and
 * lineup figures behind substitutions. There is no running clock: the only times known
 * are the start of each period (full length) and the time remaining that the coach types
 * at each substitution. Between two of them, players on court are credited with the
 * difference. Pure and fed in event order by `replay`.
 */

export interface LineupLine {
  /** The five, sorted by player id so the same five always has the same key. */
  playerIds: string[];
  seconds: number;
  pointsFor: number;
  pointsAgainst: number;
  plusMinus: number;
}

export class PlayingTime {
  /** Players on court, or null while no five has been set. */
  onCourt: string[] | null = null;
  /** Last known time remaining in the current period, in seconds. */
  clock: number;
  private readonly seconds = new Map<string, number>();
  private readonly plusMinus = new Map<string, number>();
  private readonly lineups = new Map<string, LineupLine>();

  constructor(private periodLength: (period: number) => number) {
    this.clock = periodLength(1);
  }

  /** Sets a new five at the last known time (start of period, or the last substitution). */
  setLineup(playerIds: readonly string[]): void {
    this.onCourt = [...playerIds];
    for (const id of playerIds) {
      if (!this.seconds.has(id)) this.seconds.set(id, 0);
      if (!this.plusMinus.has(id)) this.plusMinus.set(id, 0);
    }
  }

  /**
   * Players out and in at `remaining` seconds. Ignored when it does not fit what is on
   * court (an amended or merged log can hold one): the figures stay consistent instead.
   */
  substitute(outIds: readonly string[], inIds: readonly string[], remaining: number): boolean {
    const court = this.onCourt;
    if (!court || outIds.length !== inIds.length) return false;
    if (!outIds.every((id) => court.includes(id))) return false;
    if (inIds.some((id) => court.includes(id))) return false;
    this.elapse(Math.min(remaining, this.clock));
    this.setLineup([...court.filter((id) => !outIds.includes(id)), ...inIds]);
    return true;
  }

  /** The period ends: the five on court played until 0:00, the next one starts full. */
  nextPeriod(next: number): void {
    this.elapse(0);
    this.clock = this.periodLength(next);
  }

  /** Game over: the last five played until 0:00. */
  end(): void {
    this.elapse(0);
  }

  /** Points scored while the current five is on court (`them` counts against). */
  score(team: 'us' | 'them', points: number): void {
    if (!this.onCourt || points === 0) return;
    const delta = team === 'us' ? points : -points;
    for (const id of this.onCourt) this.plusMinus.set(id, (this.plusMinus.get(id) ?? 0) + delta);
    const line = this.lineup();
    if (!line) return;
    if (team === 'us') line.pointsFor += points;
    else line.pointsAgainst += points;
    line.plusMinus += delta;
  }

  secondsOf(playerId: string): number | null {
    return this.onCourt === null && this.seconds.size === 0
      ? null
      : (this.seconds.get(playerId) ?? 0);
  }

  plusMinusOf(playerId: string): number | null {
    return this.onCourt === null && this.plusMinus.size === 0
      ? null
      : (this.plusMinus.get(playerId) ?? 0);
  }

  /** Every five that played, most minutes first. */
  lineupLines(): LineupLine[] {
    return [...this.lineups.values()].sort(
      (a, b) => b.seconds - a.seconds || b.plusMinus - a.plusMinus,
    );
  }

  private lineup(): LineupLine | null {
    if (!this.onCourt) return null;
    const playerIds = [...this.onCourt].sort();
    const key = playerIds.join(',');
    let line = this.lineups.get(key);
    if (!line) {
      line = { playerIds, seconds: 0, pointsFor: 0, pointsAgainst: 0, plusMinus: 0 };
      this.lineups.set(key, line);
    }
    return line;
  }

  /** The clock runs down to `remaining`: everyone on court is credited with the gap. */
  private elapse(remaining: number): void {
    const played = Math.max(0, this.clock - remaining);
    this.clock = Math.min(this.clock, remaining);
    if (!this.onCourt || played === 0) return;
    for (const id of this.onCourt) this.seconds.set(id, (this.seconds.get(id) ?? 0) + played);
    this.lineup()!.seconds += played;
  }
}
