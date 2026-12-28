import points from '../cases/stab-points.json';
import thighPoints from '../cases/stab-thigh.json';
import blastCases from '../cases/blast-cases.json';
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
  /** Kūno sritis: pilvas, krūtinė arba šlaunis (T34). */
  region: 'abdomen' | 'chest' | 'thigh' | 'head';
  /** 4 atvejis: hematomos pusė, pradinis tūris (ml), augimo greitis (ml/min). */
  head?: { side: 'R' | 'L'; v0: number; rate: number };
  /** Šlaunis: kuri koja ir kuri arterija pažeista (bendroji, paviršinė ar gilioji šlaunies). */
  leg?: 'R' | 'L';
  artery?: 'cfa' | 'sfa' | 'pfa';
  /** 6 atvejis (sprogimas): skeveldrų įėjimo taškai ir kryptys; organų pažeidimo taškai (kiekvienas iš savo skeveldros). */
  blast?: { e: [number, number, number]; d: [number, number, number] }[];
  pts?: Partial<Record<TargetId, [number, number, number]>>;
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

/**
 * T34: 240 šlaunies dūrių (scripts/build-thigh-points.ts), indeksai nuo 1000. Arterija (bendroji, paviršinė ar gilioji
 * šlaunies) žaidime – vienas taikinys „femart“; kuri tai arterija – lauke `artery`.
 */
export const THIGH_POINTS: StabPoint[] = (thighPoints as unknown as { e: number[]; d: number[]; len: number; hits: [string, number][]; leg: 'R' | 'L' }[]).map((p, k) => {
  const hits: [TargetId, number][] = [];
  let artery: StabPoint['artery'];
  for (const [n, mm] of p.hits) {
    const id = (n === 'cfa' || n === 'sfa' || n === 'pfa' ? 'femart' : n) as TargetId;
    if (id === 'femart') artery ??= n as StabPoint['artery'];
    if (!hits.some((h) => h[0] === id)) hits.push([id, mm]);
  }
  const sp: StabPoint = { i: 1000 + k, e: p.e as StabPoint['e'], d: p.d as StabPoint['d'], len: p.len, hits, region: 'thigh', leg: p.leg };
  if (artery) sp.artery = artery;
  return sp;
});
/**
 * 6 atvejis: 300 skeveldrų sužalojimų (scripts/build-blast-cases.ts), indeksai nuo 2000. Kiekvienas – 3–7 skeveldros,
 * bent viena pradūrė tuščiavidurį organą. Organas įrašomas vieną kartą (mažiausias gylis), su savo pažeidimo tašku.
 */
export const BLAST_POINTS: StabPoint[] = (blastCases as unknown as { frags: { e: number[]; d: number[]; len: number; hits: [string, number, number[]][] }[] }[]).map((c, k) => {
  const hits: [TargetId, number][] = [];
  const pts: Partial<Record<TargetId, [number, number, number]>> = {};
  for (const f of c.frags) for (const [n, mm, p] of f.hits) {
    const id = (NAME[n] ?? n) as TargetId;
    const prev = hits.find((h) => h[0] === id);
    if (!prev) { hits.push([id, mm]); pts[id] = p as [number, number, number]; }
    else if (mm < prev[1]) { prev[1] = mm; pts[id] = p as [number, number, number]; }
  }
  hits.sort((a, b) => a[1] - b[1]);
  const f0 = c.frags[0]!;
  return {
    i: 2000 + k, e: f0.e as StabPoint['e'], d: f0.d as StabPoint['d'], len: Math.max(...c.frags.map((f) => f.len)), hits, region: 'abdomen',
    blast: c.frags.map((f) => ({ e: f.e as [number, number, number], d: f.d as [number, number, number] })), pts,
  };
});
/**
 * 4 atvejis (kritimas nuo pastolių, epidurinė hematoma): 200 variantų (indeksai nuo 3000) – pusė, pradinis hematomos
 * tūris 35–60 ml ir augimo greitis 3–6 ml/min (žaidimo parametrai, needs_review). Ne trajektorijos, o variantai pagal sėklą.
 */
export const HEAD_POINTS: StabPoint[] = Array.from({ length: 200 }, (_, k) => {
  const r = mulberry32(4004 + k);
  const side: 'R' | 'L' = r() < 0.5 ? 'R' : 'L';
  const v0 = Math.round(35 + r() * 25), rate = Math.round((3 + r() * 3) * 10) / 10;
  return { i: 3000 + k, e: [side === 'R' ? -0.08 : 0.08, 1.0, -0.8], d: [side === 'R' ? 1 : -1, 0, 0], len: 0, hits: [['hematoma', 0], ['mma', 0]], region: 'head', head: { side, v0, rate } };
});
export const ALL_POINTS: StabPoint[] = [...STAB_POINTS, ...THIGH_POINTS, ...BLAST_POINTS, ...HEAD_POINTS];

export type StabClass = 'vessel' | 'liver' | 'spleen' | 'organ' | 'wall' | 'heart' | 'lung' | 'chestwall' | 'thigh' | 'blast' | 'head';

/**
 * Kuris atvejis. Krūtinė: širdis ar didžiosios kraujagyslės (krūtinkaulio perpjovimas), plautis (drenas ir sprendimas),
 * tik krūtinės siena. Pilvas: didelė kraujagyslė, kepenys, blužnis, kiti organai ar tik pilvo siena.
 */
export function classify(p: StabPoint): StabClass {
  if (p.region === 'thigh') return 'thigh';
  if (p.blast) return 'blast';
  if (p.region === 'head') return 'head';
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
  const pool0 = only ? ALL_POINTS.filter((p) => only.includes(classify(p))) : STAB_POINTS;
  const wantEmpty = rng() < 0.1;
  const pool = pool0.filter((p) => hasInjury(p) !== wantEmpty);
  const use = pool.length ? pool : pool0;
  return use[Math.floor(rng() * use.length)]!;
}

/** Pažeisto organo taškas (kur peilis jį pasiekė). */
export function hitPoint(p: StabPoint, id: TargetId): [number, number, number] | null {
  if (p.pts?.[id]) return p.pts[id]!;
  const h = p.hits.find((x) => x[0] === id);
  if (!h) return null;
  const t = h[1] / 1000 + 0.006;
  return [p.e[0] + p.d[0] * t, p.e[1] + p.d[1] * t, p.e[2] + p.d[2] * t];
}

/** Įdūrio vieta žodžiais (pilvo sritys). */
export function describeEntry(p: StabPoint): string {
  const [x, , z] = p.e;
  if (p.head) return `kritimas nuo pastolių, ${p.head.side === 'R' ? 'dešinės' : 'kairės'} smilkinio srities sumušimas`;
  if (p.blast) {
    const xs = p.blast.map((f) => f.e[0]), zs = p.blast.map((f) => f.e[2]);
    const cx = xs.reduce((a, b) => a + b, 0) / xs.length, cz = zs.reduce((a, b) => a + b, 0) / zs.length;
    const side = Math.abs(cx) < 0.03 ? 'ties vidurio linija' : cx > 0 ? 'kairėje' : 'dešinėje';
    const level = cz < -0.28 ? 'viršutinėje pilvo dalyje' : cz < -0.17 ? 'ties bamba' : 'apatinėje pilvo dalyje';
    return `${p.blast.length} skeveldrų žaizdos ${level}, ${side}`;
  }
  if (p.region === 'thigh') {
    const leg = p.leg === 'L' ? 'kairės' : 'dešinės';
    const lvl = z < 0.02 ? 'ties kirkšnimi' : z < 0.14 ? 'viršutiniame trečdalyje' : 'viduriniame trečdalyje';
    return `${leg} šlaunies priekiniame paviršiuje, ${lvl}`;
  }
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
