/** Values of the filter row ('' means "all"). */
export interface FilterValues {
  playerId: string;
  matchId: string;
  periodKey: string;
}

export const NO_FILTER: FilterValues = { playerId: '', matchId: '', periodKey: '' };
