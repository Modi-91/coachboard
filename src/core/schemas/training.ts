import { z } from 'zod';

export const trainingBlockSchema = z.object({
  title: z.string().trim().min(1).max(80),
  minutes: z.number().int().min(1).max(120),
  objective: z.string().trim().min(1).max(300),
  details: z.string().trim().max(600).optional(),
});

/** A practice plan the coach chose to keep (drafted by the assistant, then confirmed). */
export const trainingPlanSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.uuid(),
  teamId: z.uuid(),
  date: z.iso.date(),
  title: z.string().trim().min(1).max(120),
  durationMinutes: z.number().int().min(1).max(600),
  focus: z.array(z.string().trim().min(1).max(80)).max(5),
  blocks: z.array(trainingBlockSchema).min(1).max(12),
  rationale: z.string().trim().max(800),
  source: z.enum(['assistant', 'coach']),
  createdAt: z.iso.datetime(),
});

export type TrainingPlan = z.infer<typeof trainingPlanSchema>;
