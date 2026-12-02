import { newId } from '@/core/ids';
import {
  duplicatePlay,
  PLAY_FILE_FORMAT,
  PLAY_SCHEMA_VERSION,
  playFileSchema,
  playSchema,
  type Play,
  type PlayFile,
} from '@/core/playbook';
import { db as defaultDb, type CoachBoardDB } from './db';

export class PlayImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlayImportError';
  }
}

export function createPlayRepository(db: CoachBoardDB = defaultDb) {
  return {
    /** Most recently edited first. */
    async list(): Promise<Play[]> {
      return db.plays.orderBy('updated_at').reverse().toArray();
    },

    async get(id: string): Promise<Play | undefined> {
      return db.plays.get(id);
    },

    /** Validates and stores a play (creation or edit). */
    async save(play: Play, now = new Date().toISOString()): Promise<Play> {
      const valid = playSchema.parse({ ...play, updated_at: now });
      await db.plays.put(valid);
      return valid;
    },

    async remove(id: string): Promise<void> {
      await db.plays.delete(id);
    },

    async duplicate(play: Play, name: string): Promise<Play> {
      const now = new Date().toISOString();
      const copy = duplicatePlay(play, newId(), name, now);
      await db.plays.add(playSchema.parse(copy));
      return copy;
    },

    toFile(plays: Play[]): PlayFile {
      return { format: PLAY_FILE_FORMAT, schema_version: PLAY_SCHEMA_VERSION, plays };
    },

    /**
     * Imports a playbook file. Everything is validated before anything is written; a play
     * whose id already exists on this device is added as a copy, never overwritten.
     */
    async importFile(text: string): Promise<Play[]> {
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        throw new PlayImportError('NOT_JSON');
      }
      const parsed = playFileSchema.safeParse(json);
      if (!parsed.success) throw new PlayImportError('INVALID_PLAYBOOK_FILE');
      const now = new Date().toISOString();
      const imported: Play[] = [];
      await db.transaction('rw', db.plays, async () => {
        for (const play of parsed.data.plays) {
          const exists = await db.plays.get(play.id);
          const next: Play = {
            ...play,
            id: exists ? newId() : play.id,
            source: 'import',
            updated_at: now,
          };
          await db.plays.put(next);
          imported.push(next);
        }
      });
      return imported;
    },
  };
}

export const playRepository = createPlayRepository();
