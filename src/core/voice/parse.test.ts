import { describe, expect, it } from 'vitest';
import type { MatchAction } from './actions';
import { normalizePhrase } from './normalize';
import { parsePhrase } from './parse';

const shot = (jersey: string, made: boolean, value?: 2 | 3, zone?: string): MatchAction =>
  ({
    type: 'shot',
    jersey,
    made,
    ...(value ? { value } : {}),
    ...(zone ? { zone } : {}),
  }) as MatchAction;
const ft = (jersey: string, attempted: number, made: number): MatchAction => ({
  type: 'free_throw',
  jersey,
  attempted,
  made,
});
const foul = (jersey: string, kind = 'personal'): MatchAction =>
  ({ type: 'foul', jersey, kind }) as MatchAction;
const sub = (inIds: string[], outIds: string[], remaining?: number): MatchAction => ({
  type: 'substitution',
  in: inIds,
  out: outIds,
  ...(remaining === undefined ? {} : { remaining }),
});
const opp = (points: 1 | 2 | 3): MatchAction => ({ type: 'opponent_score', points });

/** The phrase corpus: what the coach says on the bench, and what must come out. */
const CORPUS: [string, MatchAction[]][] = [
  // Shots, French
  ['23 marque à 3 points', [shot('23', true, 3)]],
  ['Vingt-trois marque à trois points', [shot('23', true, 3)]],
  ['23 marque, à 3 points', [shot('23', true, 3)]],
  ['le 4 rate un layup', [shot('4', false, 2, 'paint')]],
  ['23 marque du corner gauche', [shot('23', true, 3, 'corner3_left')]],
  ['le 8 rate à 3 points du corner droit', [shot('8', false, 3, 'corner3_right')]],
  ["le 11 met un tir à 3 points de l'aile droite", [shot('11', true, 3, 'wing3_right')]],
  ["14 rate à 3 points de l'aile gauche", [shot('14', false, 3, 'wing3_left')]],
  ["9 marque à 3 points dans l'axe", [shot('9', true, 3, 'top3')]],
  ['dix-sept marque à deux points', [shot('17', true, 2)]],
  ['le 6 marque en double pas', [shot('6', true, 2, 'paint')]],
  ['7 rate à mi-distance', [shot('7', false, 2, 'midrange')]],
  ['12 réussit son tir à 2 points', [shot('12', true, 2)]],
  ['le 5 manque à trois points', [shot('5', false, 3)]],
  ['quatre-vingt-dix-neuf marque', [shot('99', true)]],
  ['0 marque', [shot('0', true)]],
  ['00 rate à 3 points', [shot('00', false, 3)]],
  ['5 tire et rate', [shot('5', false)]],
  ['le un marque', [shot('1', true)]],
  ['23 marque 3', [shot('23', true, 3)]],
  ['soixante-dix-sept marque à 2 points', [shot('77', true, 2)]],
  ['vingt et un rate dans la raquette', [shot('21', false, 2, 'paint')]],
  ['le 15 rentre un panier à 3 points', [shot('15', true, 3)]],
  ['tir raté du 10', [shot('10', false)]],
  // Shots, English
  ['23 hits a three', [shot('23', true, 3)]],
  ['number 7 misses a layup', [shot('7', false, 2, 'paint')]],
  ['12 makes a 2', [shot('12', true, 2)]],
  ['4 scores from the left corner', [shot('4', true, 3, 'corner3_left')]],
  ['thirty misses a three pointer from the top', [shot('30', false, 3, 'top3')]],
  ['eleven made a jumper', [shot('11', true, 2, 'midrange')]],
  ['#9 dunk made', [shot('9', true, 2, 'paint')]],
  ['twenty two missed', [shot('22', false)]],
  // Free throws
  ['2 lancers, 1 réussi pour le 10', [ft('10', 2, 1)]],
  ['10 rate ses deux lancers', [ft('10', 2, 0)]],
  ['lancer franc réussi du 4', [ft('4', 1, 1)]],
  ['un sur deux aux lancers pour le 9', [ft('9', 2, 1)]],
  ['le 6 met ses 3 lancers', [ft('6', 3, 3)]],
  ['8 : 2 sur 2 aux lancers francs', [ft('8', 2, 2)]],
  ['two free throws, one made by 10', [ft('10', 2, 1)]],
  ['10 makes both free throws', [ft('10', 2, 2)]],
  ['5 misses a free throw', [ft('5', 1, 0)]],
  ['free throws 7 goes 1 of 2', [ft('7', 2, 1)]],
  // Fouls
  ['faute du 5', [foul('5')]],
  ['une faute pour le 6', [foul('6')]],
  ['faute technique du 5', [foul('5', 'technical')]],
  ['faute antisportive du 8', [foul('8', 'unsportsmanlike')]],
  ['faute disqualifiante 13', [foul('13', 'disqualifying')]],
  ['foul on 5', [foul('5')]],
  ['unsportsmanlike foul on 8', [foul('8', 'unsportsmanlike')]],
  ['technical foul 4', [foul('4', 'technical')]],
  ['technique au coach', [{ type: 'bench_technical', target: 'coach' }]],
  ['faute technique sur le banc', [{ type: 'bench_technical', target: 'bench' }]],
  ['bench technical', [{ type: 'bench_technical', target: 'bench' }]],
  ['faute adverse', [{ type: 'opponent_foul' }]],
  ['opponent foul', [{ type: 'opponent_foul' }]],
  // Opponent
  ['+2 adversaire', [opp(2)]],
  ['adversaire plus 3', [opp(3)]],
  ['ils marquent 3', [opp(3)]],
  ['ils marquent un point', [opp(1)]],
  ['2 points pour eux', [opp(2)]],
  ['opponent scores 2', [opp(2)]],
  ['they hit a three', [opp(3)]],
  ['lancer franc réussi adverse', [opp(1)]],
  // Substitutions
  ['7 sort, 12 rentre', [sub(['12'], ['7'])]],
  ['7 sort et 12 rentre', [sub(['12'], ['7'])]],
  ['7 et 9 sortent, 12 et 14 rentrent', [sub(['12', '14'], ['7', '9'])]],
  ['12 rentre pour 7', [sub(['12'], ['7'])]],
  ['12 rentre pour 7 à 4:30', [sub(['12'], ['7'], 270)]],
  ['12 remplace 7', [sub(['12'], ['7'])]],
  ['7 sort pour 12', [sub(['12'], ['7'])]],
  ['changement, 15 entre à la place de 4', [sub(['15'], ['4'])]],
  ['12 in for 7', [sub(['12'], ['7'])]],
  ['12 in, 7 out', [sub(['12'], ['7'])]],
  ['sub 12 for 7 at 2:05', [sub(['12'], ['7'], 125)]],
  ['out 4 and 5, in 10 and 11', [sub(['10', '11'], ['4', '5'])]],
  // Timeouts and undo
  ['temps mort', [{ type: 'timeout', team: 'us' }]],
  ['temps mort adverse', [{ type: 'timeout', team: 'them' }]],
  ['timeout', [{ type: 'timeout', team: 'us' }]],
  ['timeout for them', [{ type: 'timeout', team: 'them' }]],
  ['annule', [{ type: 'undo' }]],
  ['annule la dernière action', [{ type: 'undo' }]],
  ['undo', [{ type: 'undo' }]],
  // Several actions in one sentence
  ['23 marque à 2 points et faute du 5', [shot('23', true, 2), foul('5')]],
  ['4 rate à 3 points, ils marquent 2', [shot('4', false, 3), opp(2)]],
  ['faute du 6 puis 2 lancers réussis pour le 8', [foul('6'), ft('8', 2, 2)]],
  ['euh, 10 marque à 2 points', [shot('10', true, 2)]],
];

describe('local phrase parser', () => {
  it.each(CORPUS)('"%s"', (phrase, expected) => {
    const result = parsePhrase(phrase);
    expect(result.actions).toEqual(expected);
    expect(result.unparsed).toEqual([]);
  });

  it('has a corpus of at least 80 sentences', () => {
    expect(CORPUS.length).toBeGreaterThanOrEqual(80);
  });

  it('returns what it does not understand', () => {
    expect(parsePhrase('bonjour le monde')).toEqual({
      actions: [],
      unparsed: ['bonjour le monde'],
    });
    expect(parsePhrase('ils appellent un arrêt').actions).toEqual([]);
    const mixed = parsePhrase('faute du 5, il faut défendre plus fort');
    expect(mixed.actions).toEqual([foul('5')]);
    expect(mixed.unparsed).toHaveLength(1);
  });

  it('refuses to guess the player when two numbers are left', () => {
    expect(parsePhrase('4 5 marque').actions).toEqual([]);
  });
});

describe('phrase normalization', () => {
  it.each([
    ['Vingt-trois', '23'],
    ['quatre-vingt-dix-neuf', '99'],
    ['soixante et onze', '71'],
    ['dix-huit', '18'],
    ['quatre-vingts', '80'],
    ['twenty-one', '21'],
    ['ninety nine', '99'],
    ['N° 7', 'n 7'],
    ['à 4:30', 'a 4:30'],
    ['Numéro 12', '12'],
    ['un layup', 'un layup'],
  ])('%s → %s', (input, output) => {
    expect(normalizePhrase(input)).toBe(output);
  });
});
