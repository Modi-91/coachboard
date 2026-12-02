import { draftToPlay, type DraftPlayInput, type Play } from '../playbook';

export type DemoLanguage = 'en' | 'fr';

type Text = Record<DemoLanguage, string>;

interface DemoPlay {
  name: Text;
  category: DraftPlayInput['category'];
  tags: Record<DemoLanguage, string[]>;
  description: Text;
  instructions: Text;
  notes: Text[];
  steps: Omit<DraftPlayInput['steps'][number], 'note'>[];
}

type Positions = DraftPlayInput['steps'][number]['positions'];

const FIVE_OUT: Positions = [
  { player: '1', spot: 'top' },
  { player: '2', spot: 'right_wing' },
  { player: '3', spot: 'left_wing' },
  { player: '4', spot: 'right_corner' },
  { player: '5', spot: 'left_corner' },
];

/** Three offensive and three defensive plays, written in the agent's spot-based format. */
const DEMO_PLAYS: DemoPlay[] = [
  {
    name: { en: 'Pick and roll', fr: 'Pick and roll' },
    category: 'half_court_offense',
    tags: { en: ['pick and roll', 'late clock'], fr: ['pick and roll', 'fin de possession'] },
    description: {
      en: 'High screen for the point guard, the big rolls to the rim.',
      fr: 'Écran haut pour le meneur, le pivot plonge vers le cercle.',
    },
    instructions: {
      en: '1 waits for the screen to be set. 5 rolls hard after contact. 2 drifts to the corner to open the lane.',
      fr: "1 attend que l'écran soit posé. 5 plonge fort après le contact. 2 glisse dans le corner pour libérer la raquette.",
    },
    notes: [
      { en: '5 sets the screen on 1.', fr: "5 pose l'écran pour 1." },
      { en: '1 attacks the right elbow, 5 rolls.', fr: '1 attaque le coude droit, 5 plonge.' },
      { en: 'Pocket pass to 5.', fr: 'Passe à terre pour 5.' },
      { en: 'Finish at the rim.', fr: 'Finition au cercle.' },
    ],
    steps: [
      {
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
        positions: [],
        actions: [
          { type: 'dribble', player: '1', to_spot: 'right_elbow' },
          { type: 'move', player: '5', to_spot: 'rim' },
          { type: 'move', player: '2', to_spot: 'right_corner' },
        ],
      },
      { positions: [], actions: [{ type: 'pass', player: '1', to_player: '5' }] },
      { positions: [], actions: [] },
    ],
  },
  {
    name: { en: 'Horns flare', fr: 'Horns flare' },
    category: 'half_court_offense',
    tags: { en: ['horns', 'shooter'], fr: ['horns', 'shooteur'] },
    description: {
      en: 'Horns set: entry to the elbow, flare screen to free the point guard for a three.',
      fr: 'Placement horns : entrée au coude, écran flare pour libérer le meneur à 3 points.',
    },
    instructions: {
      en: 'Corners stay wide. 5 screens the defender of 1, not the space. 1 catches ready to shoot.',
      fr: "Les corners restent écartés. 5 bloque le défenseur de 1, pas l'espace. 1 reçoit prêt à tirer.",
    },
    notes: [
      { en: 'Entry pass to 4 at the elbow.', fr: 'Passe d’entrée à 4 au coude.' },
      {
        en: '5 sets the flare screen, 1 fades to the wing.',
        fr: '5 pose le flare, 1 s’écarte à l’aile.',
      },
      { en: 'Skip pass back to 1.', fr: 'Passe de retour vers 1.' },
      { en: 'Catch and shoot.', fr: 'Réception et tir.' },
    ],
    steps: [
      {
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
        positions: [],
        actions: [
          { type: 'screen', player: '5', to_spot: 'right_slot' },
          { type: 'move', player: '1', to_spot: 'right_wing' },
        ],
      },
      { positions: [], actions: [{ type: 'pass', player: '4', to_player: '1' }] },
      { positions: [], actions: [] },
    ],
  },
  {
    name: { en: 'Three-lane break', fr: 'Contre-attaque à 3 couloirs' },
    category: 'fast_break',
    tags: { en: ['transition'], fr: ['transition'] },
    description: {
      en: 'Fill the three lanes after a rebound: wings run wide to the corners, 5 sprints to the rim.',
      fr: 'Remplir les 3 couloirs après un rebond : les ailiers courent large vers les corners, 5 sprinte au cercle.',
    },
    instructions: {
      en: 'Wings touch the sideline. The ball goes ahead with the pass, not the dribble. 4 trails at the elbow.',
      fr: 'Les ailiers touchent la ligne de touche. La balle avance par la passe, pas le dribble. 4 suit au coude.',
    },
    notes: [
      { en: 'Push the ball, everyone runs.', fr: 'On pousse la balle, tout le monde court.' },
      {
        en: 'Pass ahead to 2 in the corner, 4 trails.',
        fr: 'Passe vers l’avant à 2 dans le corner, 4 suit.',
      },
      { en: '2 finds 5 at the rim.', fr: '2 trouve 5 au cercle.' },
      { en: 'Layup.', fr: 'Double-pas.' },
    ],
    steps: [
      {
        positions: [
          { player: '1', spot: 'half_court' },
          { player: '2', spot: 'right_sideline_high' },
          { player: '3', spot: 'left_sideline_high' },
          { player: '4', spot: 'right_slot' },
          { player: '5', spot: 'left_slot' },
        ],
        ball: '1',
        actions: [
          { type: 'dribble', player: '1', to_spot: 'top' },
          { type: 'move', player: '2', to_spot: 'right_corner' },
          { type: 'move', player: '3', to_spot: 'left_corner' },
          { type: 'move', player: '5', to_spot: 'rim' },
        ],
      },
      {
        positions: [],
        actions: [
          { type: 'pass', player: '1', to_player: '2' },
          { type: 'move', player: '4', to_spot: 'right_elbow' },
        ],
      },
      { positions: [], actions: [{ type: 'pass', player: '2', to_player: '5' }] },
      { positions: [], actions: [] },
    ],
  },
  {
    name: { en: '2-3 zone', fr: 'Zone 2-3' },
    category: 'zone_defense',
    tags: { en: ['2-3', 'zone'], fr: ['2-3', 'zone'] },
    description: {
      en: 'Two guards up, three players down. Protects the paint, gives up some threes.',
      fr: 'Deux arrières en haut, trois joueurs en bas. Protège la raquette, concède des tirs à 3 points.',
    },
    instructions: {
      en: 'Hands up at all times. On a pass to the wing, the top guard closes out and the low player slides to the short corner.',
      fr: 'Bras levés en permanence. Sur une passe à l’aile, l’arrière sort et le joueur du bas glisse dans le petit corner.',
    },
    notes: [
      { en: 'Starting positions.', fr: 'Positions de départ.' },
      { en: 'Slide with the ball on the wing.', fr: 'Coulisser avec la balle à l’aile.' },
      { en: 'Ball on the wing: paint covered.', fr: 'Balle à l’aile : raquette couverte.' },
    ],
    steps: [
      {
        positions: [
          ...FIVE_OUT,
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
        positions: [],
        actions: [
          { type: 'move', player: 'X2', to_spot: 'right_wing' },
          { type: 'move', player: 'X1', to_spot: 'high_post' },
          { type: 'move', player: 'X4', to_spot: 'right_short_corner' },
        ],
      },
      { positions: [], actions: [] },
    ],
  },
  {
    name: { en: '1-3-1 zone', fr: 'Zone 1-3-1' },
    category: 'zone_defense',
    tags: { en: ['1-3-1', 'zone', 'traps'], fr: ['1-3-1', 'zone', 'trappes'] },
    description: {
      en: 'Long zone that traps the wings. Good against teams that shoot from the top.',
      fr: 'Zone longue qui trappe les ailes. Efficace contre les équipes qui tirent de face.',
    },
    instructions: {
      en: 'X1 forces the ball to one side. On the pass to the wing, X3 and X1 trap, X5 runs the baseline.',
      fr: 'X1 oriente la balle d’un côté. Sur la passe à l’aile, X3 et X1 trappent, X5 court sur la ligne de fond.',
    },
    notes: [
      { en: 'X1 pushes the ball to the right.', fr: 'X1 pousse la balle vers la droite.' },
      {
        en: 'Trap on the wing, X5 covers the corner.',
        fr: 'Trappe à l’aile, X5 couvre le corner.',
      },
      { en: 'Zone has rotated.', fr: 'La zone a tourné.' },
    ],
    steps: [
      {
        positions: [
          ...FIVE_OUT,
          { player: 'X1', spot: 'right_slot' },
          { player: 'X2', spot: 'left_elbow' },
          { player: 'X4', spot: 'high_post' },
          { player: 'X3', spot: 'right_elbow' },
          { player: 'X5', spot: 'rim' },
        ],
        ball: '1',
        actions: [{ type: 'pass', player: '1', to_player: '2' }],
      },
      {
        positions: [],
        actions: [
          { type: 'move', player: 'X3', to_spot: 'right_wing' },
          { type: 'move', player: 'X1', to_spot: 'right_elbow' },
          { type: 'move', player: 'X5', to_spot: 'right_short_corner' },
          { type: 'move', player: 'X2', to_spot: 'high_post' },
          { type: 'move', player: 'X4', to_spot: 'rim' },
        ],
      },
      { positions: [], actions: [] },
    ],
  },
  {
    name: { en: 'Man-to-man help side', fr: 'Individuelle avec aide' },
    category: 'man_defense',
    tags: { en: ['man-to-man', 'help'], fr: ['individuelle', 'aide'] },
    description: {
      en: 'Pressure on the ball, help side in the paint, close out on the catch.',
      fr: 'Pression sur la balle, côté faible dans la raquette, sortie sur la réception.',
    },
    instructions: {
      en: 'One pass away: deny. Two passes away: one foot in the paint. Close out short with high hands.',
      fr: 'À une passe : refuser. À deux passes : un pied dans la raquette. Sortie courte, bras hauts.',
    },
    notes: [
      {
        en: 'Help-side positions with the ball at the top.',
        fr: 'Positions d’aide avec la balle en tête.',
      },
      {
        en: 'Pass to the wing: X2 closes out, help side drops.',
        fr: 'Passe à l’aile : X2 sort, le côté faible descend.',
      },
      { en: 'Everyone has moved with the ball.', fr: 'Tout le monde a bougé avec la balle.' },
    ],
    steps: [
      {
        positions: [
          ...FIVE_OUT,
          { player: 'X1', spot: 'high_post' },
          { player: 'X2', spot: 'right_elbow' },
          { player: 'X3', spot: 'left_elbow' },
          { player: 'X4', spot: 'right_short_corner' },
          { player: 'X5', spot: 'left_block' },
        ],
        ball: '1',
        actions: [{ type: 'pass', player: '1', to_player: '2' }],
      },
      {
        positions: [],
        actions: [
          { type: 'move', player: 'X2', to_spot: 'right_wing' },
          { type: 'move', player: 'X3', to_spot: 'high_post' },
          { type: 'move', player: 'X1', to_spot: 'right_slot' },
          { type: 'move', player: 'X5', to_spot: 'rim' },
        ],
      },
      { positions: [], actions: [] },
    ],
  },
];

export function demoPlays(lang: DemoLanguage, ids: readonly string[], now: string): Play[] {
  return DEMO_PLAYS.map((play, index) =>
    draftToPlay(
      {
        name: play.name[lang],
        category: play.category,
        tags: play.tags[lang],
        description: play.description[lang],
        instructions: play.instructions[lang],
        steps: play.steps.map((step, s) => ({ ...step, note: play.notes[s]?.[lang] ?? '' })),
      },
      { id: ids[index]!, now, source: 'coach' },
    ),
  );
}

export const DEMO_PLAY_COUNT = DEMO_PLAYS.length;
