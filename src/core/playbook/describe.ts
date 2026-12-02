import { ballPosition } from './ops';
import { tokenLabel, type Play, type PlayStep } from './schema';
import { describeSpot } from './spots';

const VERBS = {
  move: 'cuts to',
  dribble: 'dribbles to',
  screen: 'sets a screen at',
  pass: 'passes toward',
};

/** A step in words, so that the agent can explain a play without reading coordinates. */
export function describeStep(step: PlayStep): {
  positions: string[];
  ball: string | null;
  actions: string[];
} {
  const positions = step.players.map((p) => `${tokenLabel(p.id)}: ${describeSpot(p)}`);
  const ball = step.ball
    ? step.ball.holder
      ? `with ${tokenLabel(step.ball.holder)}`
      : `loose at ${describeSpot(ballPosition(step.ball, step.players))}`
    : null;
  const actions = step.arrows.map((arrow) => {
    if (arrow.kind === 'pass') {
      const receiver = step.players
        .filter((p) => p.id.startsWith('o') && p.id !== arrow.from)
        .sort(
          (a, b) =>
            Math.hypot(a.x - arrow.to.x, a.y - arrow.to.y) -
            Math.hypot(b.x - arrow.to.x, b.y - arrow.to.y),
        )[0];
      return `${tokenLabel(arrow.from)} passes to ${receiver ? tokenLabel(receiver.id) : describeSpot(arrow.to)}`;
    }
    return `${tokenLabel(arrow.from)} ${VERBS[arrow.kind]} ${describeSpot(arrow.to)}`;
  });
  return { positions, ball, actions };
}

export function describePlay(play: Play) {
  return {
    name: play.name,
    category: play.category,
    tags: play.tags,
    court: play.court,
    description: play.description,
    instructions: play.instructions,
    steps: play.steps.map((step, i) => ({ step: i + 1, note: step.note, ...describeStep(step) })),
  };
}
