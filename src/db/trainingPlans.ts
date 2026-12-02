import { newId } from '@/core/ids';
import { trainingPlanSchema, type TrainingPlan } from '@/core/schemas/training';
import { db as defaultDb, type CoachBoardDB } from './db';

export type NewTrainingPlan = Omit<TrainingPlan, 'schemaVersion' | 'id' | 'createdAt'>;

export function createTrainingPlanRepository(db: CoachBoardDB = defaultDb) {
  return {
    /** Saves a plan the coach confirmed. Validated like any other data. */
    async add(input: NewTrainingPlan): Promise<TrainingPlan> {
      const plan = trainingPlanSchema.parse({
        ...input,
        schemaVersion: 1,
        id: newId(),
        createdAt: new Date().toISOString(),
      });
      await db.trainingPlans.add(plan);
      return plan;
    },

    /** Most recent session first. */
    async list(teamId: string): Promise<TrainingPlan[]> {
      const plans = await db.trainingPlans.where('teamId').equals(teamId).toArray();
      return plans.sort(
        (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
      );
    },

    async remove(id: string): Promise<void> {
      await db.trainingPlans.delete(id);
    },
  };
}

export const trainingPlanRepository = createTrainingPlanRepository();
