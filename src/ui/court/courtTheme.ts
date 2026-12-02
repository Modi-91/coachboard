/** Reads the court colors from the design tokens so the canvas follows the theme. */
export function readCourtColors() {
  const style = getComputedStyle(document.documentElement);
  const get = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  return {
    floor: get('--cb-court', '#c98b4f'),
    line: get('--cb-court-line', '#fdf8f2'),
    paint: get('--cb-accent', '#ff7a1a'),
    made: get('--cb-made', '#22c55e'),
    missed: get('--cb-missed', '#ef4444'),
    accent: get('--cb-accent', '#ff7a1a'),
    ink: get('--cb-bg', '#0e1116'),
  };
}

export type CourtColors = ReturnType<typeof readCourtColors>;
