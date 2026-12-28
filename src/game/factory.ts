import liver from '../cases/liver-knife.json';
import spleen from '../cases/spleen-trauma.json';
import stabCase from '../cases/stab-abdomen.json';
import chestLung from '../cases/chest-lung.json';
import chestHeart from '../cases/chest-heart.json';
import thighCase from '../cases/thigh-femoral.json';
import blastCase from '../cases/blast-bowel.json';
import headCase from '../cases/head-edh.json';
import { HeadGame } from './head';
import { BlastGame } from './blast';
import { ChestGame } from './chest';
import { ThighGame } from './thigh';
import type { CaseData } from './caseTypes';
import { Game } from './engine';
import { MasterGame } from './master';
import { OrganGame } from './organ';
import { SpleenGame } from './spleen';
import { classify, pickStab, type StabPoint } from './stab';

export const CASES = {
  liver: liver as unknown as CaseData,
  spleen: spleen as unknown as CaseData,
  stab: stabCase as unknown as CaseData,
  chestLung: chestLung as unknown as CaseData,
  chestHeart: chestHeart as unknown as CaseData,
  thigh: thighCase as unknown as CaseData,
  blast: blastCase as unknown as CaseData,
  head: headCase as unknown as CaseData,
};

export type CaseKind = 'liver' | 'spleen' | 'organ' | 'chest' | 'thigh' | 'blast' | 'head';

/**
 * Partija iš 1000 dūrių: sėkla parenka dūrį, anatomija – atvejį (kepenys, blužnis ar kiti organai / kraujagyslė / tik pilvo siena).
 * `only` – tik tam tikra atvejų klasė (pvz., tik kepenys).
 */
/** Atsitiktinai parenkamos klasės: visos (krūtinės scena patikrinta naršyklėje, scripts/e2e-stab.ts). */
export const RANDOM_CLASSES: ReturnType<typeof classify>[] = ['liver', 'spleen', 'organ', 'vessel', 'wall', 'heart', 'lung', 'chestwall', 'thigh', 'blast', 'head'];

/** Atvejo parametras (?case=) → leidžiamos dūrių klasės (tas pats darbiniame sraute ir pradžios ekrano peržiūroje). */
export function onlyFor(caseId: string | null | undefined): ReturnType<typeof classify>[] | undefined {
  if (caseId === 'liver') return ['liver'];
  if (caseId === 'spleen') return ['spleen'];
  if (caseId === 'organ') return ['organ', 'vessel', 'wall'];
  if (caseId === 'chest') return ['heart', 'lung', 'chestwall'];
  if (caseId === 'thigh') return ['thigh'];
  if (caseId === 'blast') return ['blast'];
  if (caseId === 'head') return ['head'];
  return undefined;
}

export function createStabGame(seed: number, master: boolean, only?: ReturnType<typeof classify>[]): { game: Game; kind: CaseKind; stab: StabPoint } {
  return createForStab(pickStab(seed, only ?? RANDOM_CLASSES), seed, master);
}

/** Partija konkrečiam dūriui. */
export function createForStab(stab: StabPoint, seed: number, master: boolean): { game: Game; kind: CaseKind; stab: StabPoint } {
  const cls = classify(stab);
  if (cls === 'head') return { game: new HeadGame(CASES.head, seed, { stab, master }), kind: 'head', stab };
  if (cls === 'blast') return { game: new BlastGame(CASES.blast, seed, { stab, master }), kind: 'blast', stab };
  if (cls === 'thigh') return { game: new ThighGame(CASES.thigh, seed, { stab, master }), kind: 'thigh', stab };
  if (cls === 'liver') return { game: master ? new MasterGame(CASES.liver, seed, { stab }) : new Game(CASES.liver, seed, { stab }), kind: 'liver', stab };
  if (cls === 'heart') return { game: new ChestGame(CASES.chestHeart, seed, { stab, master }), kind: 'chest', stab };
  if (cls === 'lung' || cls === 'chestwall') return { game: new ChestGame(CASES.chestLung, seed, { stab, master }), kind: 'chest', stab };
  if (cls === 'spleen') return { game: new SpleenGame(CASES.spleen, seed, { stab, master }), kind: 'spleen', stab };
  return { game: new OrganGame(CASES.stab, seed, { stab, master }), kind: 'organ', stab };
}
