import type { TFunction } from 'i18next';
import {
  PLAYER_STAT_COLUMNS,
  playerStatRows,
  RESULT_COLUMNS,
  resultRows,
  ROSTER_COLUMNS,
  rosterRows,
  toCsv,
  type ExportGame,
} from '@/core/export/csv';
import { replay } from '@/core/match/replay';
import type { Match } from '@/core/schemas/match';
import type { Team } from '@/core/schemas/team';
import { shareFileName } from '@/core/share';
import { sortEvents } from '@/core/events/order';
import { db } from '@/db/db';
import { playRepository } from '@/db/plays';
import { shareRepository } from '@/db/share';
import { CSV_TYPE, JSON_TYPE } from '@/features/share/plan';

export type BulkKind = 'teams' | 'matches' | 'plays';
export type ExportFormat = 'json' | 'rosterCsv' | 'resultsCsv' | 'playerStatsCsv';

export const EXPORT_FORMATS: Record<BulkKind, ExportFormat[]> = {
  plays: ['json'],
  teams: ['json', 'rosterCsv'],
  matches: ['json', 'resultsCsv', 'playerStatsCsv'],
};

export interface ExportPayload {
  fileName: string;
  json: string;
  mimeType: string;
}

const today = () => new Date().toISOString().slice(0, 10);

async function loadGames(ids: readonly string[]): Promise<ExportGame[]> {
  const matches = (await db.matches.bulkGet([...ids])).filter((m): m is Match => !!m);
  return Promise.all(
    matches.map(async (match) => ({
      match,
      state: replay(match, sortEvents(await db.events.where('matchId').equals(match.id).toArray())),
    })),
  );
}

function header(columns: readonly string[], t: TFunction) {
  return columns.map((column) => t(`export.columns.${column}`));
}

/** Builds the file for the chosen format. CSV headers and labels follow the app language. */
export async function buildExport(
  kind: BulkKind,
  format: ExportFormat,
  ids: readonly string[],
  options: { includeMatches: boolean; t: TFunction; lang: string },
): Promise<ExportPayload> {
  const { t, lang } = options;
  const csv = (name: string, text: string): ExportPayload => ({
    fileName: shareFileName(name, '', today(), 'csv'),
    json: text,
    mimeType: CSV_TYPE,
  });
  switch (format) {
    case 'json': {
      if (kind === 'plays') {
        const plays = (await playRepository.list()).filter((p) => ids.includes(p.id));
        return {
          fileName: shareFileName('playbook', '', today()),
          json: JSON.stringify(playRepository.toFile(plays)),
          mimeType: JSON_TYPE,
        };
      }
      const file = await shareRepository.exportBundle(
        kind === 'teams'
          ? { teamIds: ids, includeMatches: options.includeMatches }
          : { matchIds: ids },
      );
      return {
        fileName: shareFileName(kind === 'teams' ? 'teams' : 'games', '', today()),
        json: JSON.stringify(file),
        mimeType: JSON_TYPE,
      };
    }
    case 'rosterCsv': {
      const teams = (await db.teams.bulkGet([...ids])).filter((x): x is Team => !!x);
      const players = await db.players.where('teamId').anyOf(ids).toArray();
      return csv('roster', toCsv(header(ROSTER_COLUMNS, t), rosterRows(teams, players), lang));
    }
    case 'resultsCsv': {
      const rows = resultRows(await loadGames(ids), {
        venue: { home: t('export.values.home'), away: t('export.values.away') },
        status: {
          live: t('matches.status.live'),
          finished: t('matches.status.finished'),
          validated: t('matches.status.validated'),
        },
        result: {
          won: t('export.values.won'),
          lost: t('export.values.lost'),
          tied: t('export.values.tied'),
        },
      });
      return csv('results', toCsv(header(RESULT_COLUMNS, t), rows, lang));
    }
    case 'playerStatsCsv': {
      const rows = playerStatRows(await loadGames(ids), {
        yes: t('export.values.yes'),
        no: t('export.values.no'),
      });
      return csv('player-stats', toCsv(header(PLAYER_STAT_COLUMNS, t), rows, lang));
    }
  }
}

/** Games of the selected teams, for "Include games (N)". */
export function countTeamMatches(ids: readonly string[]): Promise<number> {
  return db.matches.where('teamId').anyOf(ids).count();
}
