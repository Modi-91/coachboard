import { z } from 'zod';

/**
 * Jersey numbers follow FIBA: 0, 00 and 1 to 99. "0" and "00" are different numbers,
 * which is why jerseys are stored as strings.
 */
export const JERSEY_PATTERN = /^(00|0|[1-9][0-9]?)$/;

export const jerseySchema = z.string().trim().regex(JERSEY_PATTERN);

export const isoDateTimeSchema = z.iso.datetime();

export const teamSchema = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1).max(60),
  season: z.string().trim().max(20).default(''),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export const playerSchema = z.object({
  id: z.uuid(),
  teamId: z.uuid(),
  firstName: z.string().trim().min(1).max(40),
  lastName: z.string().trim().min(1).max(40),
  usualJersey: jerseySchema,
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export type Team = z.infer<typeof teamSchema>;
export type Player = z.infer<typeof playerSchema>;

export const teamInputSchema = teamSchema.pick({ name: true, season: true });
export const playerInputSchema = playerSchema.pick({
  firstName: true,
  lastName: true,
  usualJersey: true,
});

export type TeamInput = z.input<typeof teamInputSchema>;
export type PlayerInput = z.input<typeof playerInputSchema>;
