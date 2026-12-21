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
  if (all.some((t) => ['heart', 'aortaT', 'pulmTrunk', 'svc'].includes(t))) return 'heart';
  if (p.region === 'chest') {
    if (all.includes('lungR') || all.includes('lungL') || all.includes('ita')) return 'lung';
    if (!all.some((t) => !CHEST_ORGANS.includes(t))) return 'chestwall';
  }
  const ids = all.filter((t) => !CHEST_ORGANS.includes(t)) as TargetId[];
  if (ids.includes('aorta') || ids.includes('ivc')) return 'vessel';
  if (ids.includes('liver')) return 'liver';
  if (ids.includes('spleen')) return 'spleen';
  if (ids.length) return 'organ';
  return 'wall';
}

/** Dūris pagal sėklą (tas pats abiem dvikovos žaidėjams); filtras – tik tam tikros klasės. */
export function pickStab(seed: number, only?: StabClass[]): StabPoint {
  const pool = only ? STAB_POINTS.filter((p) => only.includes(classify(p))) : STAB_POINTS;
  const rng = mulberry32((seed ^ 0x7f4a7c15) >>> 0);
  return pool[Math.floor(rng() * pool.length)]!;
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
