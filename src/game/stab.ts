import points from '../cases/stab-points.json';
import { mulberry32 } from '../sim/rng';
import type { TargetId } from './data';

/**
 * Durtinės žaizdos (tik peilis): 1000 trajektorijų, apskaičiuotų per tikrus organų modelius
 * (scripts/build-stab-points.ts). Kiekvienas dūris – įdūrio taškas, kryptis, gylis ir pažeisti organai su gyliu (mm).
 */
export interface StabPoint {
  /** Indeksas 0–999. */
  i: number;
  /** Įdūrio taškas ant odos (scenos koordinatės, m). */
  e: [number, number, number];
  /** Kryptis (vienetinis vektorius). */
  d: [number, number, number];
  /** Peilio įsmigimo gylis (mm). */
  len: number;
  /** Pažeisti organai (žaidimo taikiniai) ir gylis nuo odos (mm), eilės tvarka. */
  hits: [TargetId, number][];
  /** Kūno sritis: pilvas arba krūtinė. */
  region: 'abdomen' | 'chest';
}

/** Modelio pavadinimas → žaidimo taikinys. */
const NAME: Record<string, TargetId> = { colon: 'bowel', splenichilum: 'spleen' };

/** Krūtinės organai: abdominalinėse klasėse nevertinami (žr. classify). */
export const CHEST_ORGANS = ['heart', 'lungR', 'lungL', 'aortaT', 'pulmTrunk', 'svc', 'ita'];

export const STAB_POINTS: StabPoint[] = (points as { e: number[]; d: number[]; len: number; hits: [string, number][]; region?: string }[]).map((p, i) => {
  const hits: [TargetId, number][] = [];
  for (const [n, mm] of p.hits) {
    const id = (NAME[n] ?? n) as TargetId;
    if (!hits.some((h) => h[0] === id)) hits.push([id, mm]);
  }
  return { i, e: p.e as StabPoint['e'], d: p.d as StabPoint['d'], len: p.len, hits, region: p.region === 'chest' ? 'chest' : 'abdomen' };
});

export type StabClass = 'vessel' | 'liver' | 'spleen' | 'organ' | 'wall' | 'heart' | 'lung' | 'chestwall';

/**
 * Kuris atvejis. Krūtinė: širdis ar didžiosios kraujagyslės (krūtinkaulio perpjovimas), plautis (drenas ir sprendimas),
 * tik krūtinės siena. Pilvas: didelė kraujagyslė, kepenys, blužnis, kiti organai ar tik pilvo siena.
 */
export function classify(p: StabPoint): StabClass {
  const all = p.hits.map((h) => h[0] as string);
  // Širdis ar didžiosios krūtinės kraujagyslės – krūtinės atvejis (pilvo organai jame – papildomi sužalojimai)
  if (all.some((t) => ['heart', 'aortaT', 'pulmTrunk', 'svc'].includes(t))) return 'heart';
  const abd = all.filter((t) => !CHEST_ORGANS.includes(t)) as TargetId[];
  // Tik krūtinės organai (plautis, vidinė krūtinės arterija) arba tik krūtinės siena
  if (!abd.length && p.region === 'chest') return all.length ? 'lung' : 'chestwall';
  // Pilvo organai (ir per diafragmą pažeistas plautis – jam pleuros drenas, needs_review)
  if (abd.includes('aorta') || abd.includes('ivc')) return 'vessel';
  if (abd.includes('liver')) return 'liver';
  if (abd.includes('spleen')) return 'spleen';
  if (abd.length) return 'organ';
  return all.length ? 'lung' : 'wall';
}

/** Plaučio ar vidinės krūtinės arterijos sužalojimo pusė (pleuros drenui). */
export function chestSide(p: StabPoint, t: string): 'R' | 'L' {
  if (t === 'lungR') return 'R';
  if (t === 'lungL') return 'L';
  return p.e[0] > 0 ? 'L' : 'R';
}

/** Ar dūris pažeidė bent vieną organą. */
export const hasInjury = (p: StabPoint): boolean => p.hits.length > 0;

/**
 * Dūris pagal sėklą (tas pats abiem dvikovos žaidėjams); filtras – tik tam tikros klasės.
 * Dūriai be organų sužalojimo parenkami ne dažniau kaip 1 iš 10 partijų (jų pačių netrinant).
 */
export function pickStab(seed: number, only?: StabClass[]): StabPoint {
  const rng = mulberry32((seed ^ 0x7f4a7c15) >>> 0);
  const pool0 = only ? STAB_POINTS.filter((p) => only.includes(classify(p))) : STAB_POINTS;
  const wantEmpty = rng() < 0.1;
  const pool = pool0.filter((p) => hasInjury(p) !== wantEmpty);
  const use = pool.length ? pool : pool0;
  return use[Math.floor(rng() * use.length)]!;
}

/** Pažeisto organo taškas (kur peilis jį pasiekė). */
export function hitPoint(p: StabPoint, id: TargetId): [number, number, number] | null {
  const h = p.hits.find((x) => x[0] === id);
  if (!h) return null;
  const t = h[1] / 1000 + 0.006;
  return [p.e[0] + p.d[0] * t, p.e[1] + p.d[1] * t, p.e[2] + p.d[2] * t];
}

/** Įdūrio vieta žodžiais (pilvo sritys). */
export function describeEntry(p: StabPoint): string {
  const [x, , z] = p.e;
  const side = Math.abs(x) < 0.03 ? 'ties vidurio linija' : x > 0 ? 'kairėje' : 'dešinėje';
  const level = z < -0.55 ? 'viršutinėje krūtinės dalyje' : z < -0.39 ? 'apatinėje krūtinės dalyje' : z < -0.28 ? 'viršutinėje pilvo dalyje' : z < -0.17 ? 'ties bamba' : 'apatinėje pilvo dalyje';
  return `${level}, ${side}`;
}

/** Pleuros drenų vietos plaučio ar vidinės krūtinės arterijos sužalojimams (pilvo atvejuose). */
export function drainTargets(p: StabPoint | null, secs: string[]): ('drainR' | 'drainL')[] {
  if (!p) return [];
  const sides = new Set(secs.filter((t) => CHEST_ORGANS.includes(t)).map((t) => chestSide(p, t)));
  return [...sides].map((x) => (x === 'R' ? 'drainR' : 'drainL'));
}
