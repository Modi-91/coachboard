import { z } from 'zod';

/**
 * The AI recap of a game, written once when the coach validates it and stored with the
 * game (it travels with exports and backups). Optional: games recorded before V2, or
 * without an AI, have none and show the key facts computed on the device instead.
 */
export const matchRecapSchema = z.object({
  /** One or two sentences: what decided the game. */
  verdict: z.string().trim().min(1).max(500),
  /** 3 to 5 key points, each citing figures of the game. */
  keyPoints: z.array(z.string().trim().min(1).max(400)).min(1).max(5),
  /** 1 to 3 things to work on at the next practice. */
  priorities: z.array(z.string().trim().min(1).max(400)).min(1).max(3),
  language: z.enum(['fr', 'en']),
  generatedAt: z.iso.datetime(),
  /** Model that wrote it, when the provider says so. */
  model: z.string().max(120).optional(),
  promptVersion: z.string().max(20),
  /** Figures of the recap that the app could not find in the game data. */
  unsourced: z.array(z.string().max(20)).max(30).default([]),
});
export type MatchRecap = z.infer<typeof matchRecapSchema>;
