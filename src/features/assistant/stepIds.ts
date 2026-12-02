/** DOM ids that let a citation [n] scroll to the tool call it refers to. */
export const stepElementId = (entryId: string, ref: number) => `step-${entryId}-${ref}`;
export const stepsElementId = (entryId: string) => `steps-${entryId}`;
