import { describe, expect, it } from 'vitest';
import {
  addArrow,
  applyArrows,
  hasDefense,
  insertNextStep,
  moveBall,
  moveToken,
  removeArrow,
  removeStep,
  toggleDefense,
  arrowGeometry,
  ballPosition,
  describePlay,
  draftToPlay,
  frameAt,
  playFileSchema,
  playFromTemplate,
  playSchema,
  snapToSpot,
  SPOTS,
  TEMPLATE_IDS,
  type PlayStep,
} from './index';

const meta = { id: '00000000-0000-4000-8000-00000000a001', now: '2026-12-02T10:00:00.000Z' };

const step: PlayStep = {
  id: 's1',
  note: '',
  players: [
    { id: 'o1', ...SPOTS.top },
    { id: 'o2', ...SPOTS.right_wing },
    { id: 'o5', ...SPOTS.high_post },
  ],
  ball: { ...SPOTS.top, holder: 'o1' },
  arrows: [
    { id: 'a1', kind: 'dribble', from: 'o1', to: SPOTS.right_elbow },
    { id: 'a2', kind: 'move', from: 'o5', to: SPOTS.rim },
  ],
};

describe('playbook steps', () => {
  it('moves players to the end of their arrows, the ball follows its holder', () => {
    const next = applyArrows(step, 's2');
    expect(next.players.find((p) => p.id === 'o1')).toMatchObject(SPOTS.right_elbow);
    expect(next.players.find((p) => p.id === 'o5')).toMatchObject(SPOTS.rim);
    expect(next.ball).toMatchObject({ holder: 'o1', ...SPOTS.right_elbow });
    expect(next.arrows).toEqual([]);
  });

  it('gives the ball to the teammate nearest to the end of a pass', () => {
    const pass: PlayStep = {
      ...step,
      arrows: [{ id: 'p', kind: 'pass', from: 'o1', to: { x: 5.7, y: 5.3 } }],
    };
    expect(applyArrows(pass, 's2').ball).toMatchObject({ holder: 'o2' });
    const loose: PlayStep = {
      ...step,
      arrows: [{ id: 'p', kind: 'pass', from: 'o1', to: { x: -6, y: 12 } }],
    };
    expect(applyArrows(loose, 's2').ball).toEqual({ x: -6, y: 12, holder: null });
  });

  it('animates smoothly between steps', () => {
    const steps = [step, applyArrows(step, 's2')];
    const start = frameAt(steps, 0);
    expect(start.players[0]).toMatchObject(SPOTS.top);
    expect(start.arrows).toHaveLength(2);
    const middle = frameAt(steps, 0.5);
    expect(middle.players[0]!.x).toBeCloseTo((SPOTS.top.x + SPOTS.right_elbow.x) / 2);
    const end = frameAt(steps, 1);
    expect(end.players[0]).toMatchObject(SPOTS.right_elbow);
    expect(end.ball).toEqual(ballPosition(steps[1]!.ball!, steps[1]!.players));
    expect(frameAt([step], 3).players).toHaveLength(3);
  });

  it('snaps players to key spots within reach only', () => {
    expect(snapToSpot({ x: -5.6, y: 5.9 })).toEqual(SPOTS.left_wing);
    expect(snapToSpot({ x: -4.5, y: 4 })).toEqual({ x: -4.5, y: 4 });
    expect(snapToSpot({ x: 5.7, y: 22.6 }, 'full')).toEqual({ x: 6.0, y: 28 - 5.6 });
  });

  it('draws the four kinds of arrows', () => {
    const from = { x: 0, y: 8 };
    const to = { x: 0, y: 3 };
    expect(arrowGeometry('move', from, to)).toMatchObject({ dashed: false, head: 'arrow' });
    expect(arrowGeometry('pass', from, to)).toMatchObject({ dashed: true, head: 'arrow' });
    const dribble = arrowGeometry('dribble', from, to);
    expect(dribble.points.length).toBeGreaterThan(8);
    expect(dribble.points.slice(-2)).toEqual([0, 3]);
    const screen = arrowGeometry('screen', from, to);
    expect(screen.head).toBe('bar');
    expect(screen.bar).toEqual([0.45, 3, -0.45, 3]);
  });
});

describe('play format', () => {
  it('builds every template as a valid play', () => {
    for (const template of TEMPLATE_IDS) {
      const play = playFromTemplate(template, { ...meta, name: template });
      expect(playSchema.safeParse(play).success).toBe(true);
    }
    const pnr = playFromTemplate('pick_and_roll', { ...meta, name: 'PnR' });
    expect(pnr.steps).toHaveLength(4);
    expect(pnr.steps[3]!.ball?.holder).toBe('o5');
  });

  it('rejects inconsistent plays', () => {
    const play = playFromTemplate('empty', { ...meta, name: 'x' });
    const broken = structuredClone(play);
    broken.steps[0]!.arrows.push({ id: 'z', kind: 'move', from: 'd3', to: { x: 0, y: 0 } });
    expect(playSchema.safeParse(broken).success).toBe(false);
    expect(playSchema.safeParse({ ...play, schema_version: 2 }).success).toBe(false);
    expect(
      playFileSchema.safeParse({ format: 'coachboard-play', schema_version: 1, plays: [play] })
        .success,
    ).toBe(true);
  });

  it('turns a spot-based draft into a play, with readable errors', () => {
    const draft = {
      name: 'Flex',
      category: 'half_court_offense' as const,
      tags: [],
      description: '',
      instructions: '',
      steps: [
        {
          note: 'Start',
          positions: [
            { player: '1' as const, spot: 'top' as const },
            { player: '4' as const, spot: 'left_block' as const },
          ],
          ball: '1' as const,
          actions: [{ type: 'pass' as const, player: '1' as const, to_player: '4' as const }],
        },
      ],
    };
    const play = draftToPlay(draft, { ...meta, source: 'assistant' });
    expect(play.steps[0]!.arrows[0]).toMatchObject({
      kind: 'pass',
      from: 'o1',
      to: SPOTS.left_block,
    });
    expect(playSchema.safeParse(play).success).toBe(true);
    const bad = {
      ...draft,
      steps: [
        {
          ...draft.steps[0]!,
          ball: undefined,
          actions: [{ type: 'pass' as const, player: '4' as const, to_player: '1' as const }],
        },
      ],
    };
    expect(() => draftToPlay(bad, { ...meta, source: 'assistant' })).toThrow(
      'passes without the ball',
    );
  });

  it('describes a play in words for the agent', () => {
    const play = playFromTemplate('pick_and_roll', { ...meta, name: 'PnR' });
    const text = describePlay(play);
    expect(text.steps[0]!.positions).toContain('1: top');
    expect(text.steps[0]!.ball).toBe('with 1');
    expect(text.steps[0]!.actions[0]).toMatch(/^5 sets a screen at/);
    expect(text.steps[2]!.actions).toEqual(['1 passes to 5']);
  });
});

describe('editor operations', () => {
  const base = playFromTemplate('empty', { ...meta, name: 'Edit' });

  it('moves a player with snapping and keeps the ball with its holder', () => {
    const moved = moveToken(base, 0, 'o1', { x: 2.7, y: 5.5 }, true);
    expect(moved.steps[0]!.players.find((p) => p.id === 'o1')).toMatchObject(SPOTS.right_elbow);
    expect(moved.steps[0]!.ball).toMatchObject({ holder: 'o1', ...SPOTS.right_elbow });
    expect(base.steps[0]!.players.find((p) => p.id === 'o1')).toMatchObject(SPOTS.top);
    const free = moveToken(base, 0, 'o2', { x: 20, y: -5 }, false);
    expect(free.steps[0]!.players.find((p) => p.id === 'o2')).toMatchObject({ x: 8.5, y: -1 });
  });

  it('gives the ball to the attacker it is dropped on, or leaves it loose', () => {
    const o3 = base.steps[0]!.players.find((p) => p.id === 'o3')!;
    expect(moveBall(base, 0, { x: o3.x + 0.3, y: o3.y }).steps[0]!.ball?.holder).toBe('o3');
    expect(moveBall(base, 0, { x: 0, y: 12 }).steps[0]!.ball).toEqual({
      x: 0,
      y: 12,
      holder: null,
    });
  });

  it('keeps one displacement and one pass per player, and erases arrows', () => {
    let play = addArrow(base, 0, 'o1', 'dribble', SPOTS.left_slot, true);
    play = addArrow(play, 0, 'o1', 'move', SPOTS.right_slot, true);
    play = addArrow(play, 0, 'o1', 'pass', SPOTS.left_wing, true);
    const arrows = play.steps[0]!.arrows;
    expect(arrows.map((a) => a.kind)).toEqual(['move', 'pass']);
    expect(playSchema.safeParse(play).success).toBe(true);
    expect(removeArrow(play, 0, arrows[0]!.id).steps[0]!.arrows).toHaveLength(1);
  });

  it('builds the next step from the arrows and toggles the defense', () => {
    const drawn = addArrow(base, 0, 'o1', 'pass', base.steps[0]!.players[1]!, false);
    const two = insertNextStep(drawn, 0);
    expect(two.steps).toHaveLength(2);
    expect(two.steps[1]!.ball?.holder).toBe('o2');
    const defended = toggleDefense(two, 1);
    expect(hasDefense(defended.steps[1]!)).toBe(true);
    expect(defended.steps[1]!.players).toHaveLength(10);
    expect(hasDefense(toggleDefense(defended, 1).steps[1]!)).toBe(false);
    expect(removeStep(two, 0).steps).toHaveLength(1);
    expect(removeStep(removeStep(two, 0), 0).steps).toHaveLength(1);
  });
});
