/**
 * Domain errors are identified by stable codes. The UI translates them
 * (locales: errors.<CODE>), so business logic never contains user-facing text.
 */
export const ERROR_CODES = [
  'VALIDATION_FAILED',
  'TEAM_NOT_FOUND',
  'PLAYER_NOT_FOUND',
  'INVALID_JERSEY_NUMBER',
  'DUPLICATE_JERSEY_NUMBER',
  'PLAYER_FOULED_OUT',
  'NOTHING_TO_CORRECT',
  'STORAGE_UNAVAILABLE',
  'MATCH_NOT_FOUND',
  'MATCH_ENDED',
  'MATCH_READ_ONLY',
  'MATCH_LIVE',
  'PLAYER_NOT_IN_MATCH',
  'CANNOT_ADVANCE_PERIOD',
  'NOTHING_TO_UNDO',
  'EVENT_NOT_FOUND',
  'NO_PLAYERS_SELECTED',
  'NO_TIMEOUTS_LEFT',
  'INVALID_LINEUP',
  'INVALID_SUBSTITUTION',
  'INVALID_REMAINING_TIME',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export class DomainError extends Error {
  readonly code: ErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(code: ErrorCode, details?: Record<string, unknown>) {
    super(code);
    this.name = 'DomainError';
    this.code = code;
    this.details = details;
  }
}

export function isDomainError(error: unknown): error is DomainError {
  return error instanceof DomainError;
}
