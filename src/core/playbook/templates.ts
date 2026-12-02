import { emptyStep } from './ops';
import { draftToPlay, type DraftPlayInput } from './draft';
import type { Play } from './schema';

export const TEMPLATE_IDS = ['empty', 'pick_and_roll', 'horns', 'zone_23'] as const;
export type TemplateId = (typeof TEMPLATE_IDS)[number];

const FIVE_OUT_POSITIONS: DraftPlayInput['steps'][number]['positions'] = [
  { player: '1', spot: 'top' },
  { player: '2', spot: 'right_wing' },
  { player: '3', spot: 'left_wing' },
  { player: '4', spot: 'right_corner' },
  { player: '5', spot: 'left_corner' },
];

/** Starter plays, written in the same spot-based format as the agent's drafts. */
const TEMPLATES: Record<Exclude<TemplateId, 'empty'>, Omit<DraftPlayInput, 'name'>> = {
  pick_and_roll: {
    category: 'half_court_offense',
    tags: ['pick and roll'],
    description: '',
    instructions: '',
    steps: [
      {
        note: '',
        positions: [
          { player: '1', spot: 'top' },
          { player: '2', spot: 'right_wing' },
          { player: '3', spot: 'left_wing' },
          { player: '4', spot: 'left_corner' },
          { player: '5', spot: 'high_post' },
        ],
        ball: '1',
        actions: [{ type: 'screen', player: '5', to_player: '1' }],
      },
      {
        note: '',
        positions: [],
        actions: [
          { type: 'dribble', player: '1', to_spot: 'right_elbow' },
          { type: 'move', player: '5', to_spot: 'rim' },
          { type: 'move', player: '2', to_spot: 'right_corner' },
        ],
      },
      { note: '', positions: [], actions: [{ type: 'pass', player: '1', to_player: '5' }] },
      { note: '', positions: [], actions: [] },
    ],
  },
  horns: {
    category: 'half_court_offense',
    tags: ['horns'],
    description: '',
    instructions: '',
    steps: [
      {
        note: '',
        positions: [
          { player: '1', spot: 'top' },
          { player: '2', spot: 'right_corner' },
          { player: '3', spot: 'left_corner' },
          { player: '4', spot: 'left_elbow' },
          { player: '5', spot: 'right_elbow' },
        ],
        ball: '1',
        actions: [{ type: 'pass', player: '1', to_player: '4' }],
      },
      {
        note: '',
        positions: [],
        actions: [
          { type: 'screen', player: '5', to_spot: 'left_slot' },
          { type: 'move', player: '1', to_spot: 'right_wing' },
        ],
      },
      { note: '', positions: [], actions: [{ type: 'pass', player: '4', to_player: '1' }] },
      { note: '', positions: [], actions: [] },
    ],
  },
  zone_23: {
    category: 'zone_defense',
    tags: ['2-3'],
    description: '',
    instructions: '',
    steps: [
      {
        note: '',
        positions: [
          ...FIVE_OUT_POSITIONS,
          { player: 'X1', spot: 'left_elbow' },
          { player: 'X2', spot: 'right_elbow' },
          { player: 'X3', spot: 'left_block' },
          { player: 'X4', spot: 'right_block' },
          { player: 'X5', spot: 'rim' },
        ],
        ball: '1',
        actions: [{ type: 'pass', player: '1', to_player: '2' }],
      },
      {
        note: '',
        positions: [],
        actions: [
          { type: 'move', player: 'X2', to_spot: 'right_wing' },
          { type: 'move', player: 'X1', to_spot: 'high_post' },
          { type: 'move', player: 'X4', to_spot: 'right_short_corner' },
        ],
      },
      { note: '', positions: [], actions: [] },
    ],
  },
};

export function playFromTemplate(
  template: TemplateId,
  meta: { id: string; name: string; now: string },
): Play {
  if (template === 'empty') {
    return draftToPlay(
      {
        name: meta.name,
        category: 'half_court_offense',
        tags: [],
        description: '',
        instructions: '',
        steps: [{ note: '', positions: FIVE_OUT_POSITIONS, ball: '1', actions: [] }],
      },
      { id: meta.id, now: meta.now, source: 'coach' },
    );
  }
  return draftToPlay(
    { ...TEMPLATES[template], name: meta.name },
    { id: meta.id, now: meta.now, source: 'template' },
  );
}

export { emptyStep };
