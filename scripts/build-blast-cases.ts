/**
 * 6 atvejis (sprogimas, lauko ligoninė): 300 skeveldrų sužalojimų per organų modelius → src/cases/blast-cases.json
 *
 * Kiekvienas atvejis – 3–7 skeveldros iš vienos sprogimo pusės: įėjimo taškai išsibarstę pilvo priekyje (aplink vieną
 * centrą, ~6 cm), kryptis – į nugarą su posvyriu iki 40° (ir šiek tiek nuo sprogimo pusės), įsiskverbimas 2–11 cm
 * (mažos skeveldros energijos dalis, žaidimo parametras, needs_review). Spindulys kertamas su organų modeliais kaip
 * durtinėse žaizdose. Paliekami tik atvejai, kai pradurta bent viena tuščiavidurio organo sienelė (kiaura žarna).
 * Rezultatas deterministinis (sėkla 6006).
 *
 * Naudojimas: npx tsx scripts/build-blast-cases.ts
 */
import { writeFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { mulberry32 } from '../src/sim/rng';

type V3 = [number, number, number];
interface Mesh { name: string; tris: Float32Array; min: V3; max: V3 }

async function load(file: string, rename: Record<string, string> = {}): Promise<Mesh[]> {
  const doc = await new NodeIO().read(file);
  const out: Mesh[] = [];
  for (const n of doc.getRoot().listNodes()) {
    const m = n.getMesh();
    if (!m || n.getName().includes('__lod1')) continue;
    const tri: number[] = [];
    for (const p of m.listPrimitives()) {
      const pos = p.getAttribute('POSITION')!;
      const ind = p.getIndices();
      const cnt = ind ? ind.getCount() : pos.getCount();
      for (let i = 0; i < cnt; i++) {
        const v = pos.getElement(ind ? ind.getScalar(i) : i, []) as number[];
        tri.push(v[0]!, v[1]!, v[2]!);
      }
    }
    const tris = new Float32Array(tri);
    const min: V3 = [9, 9, 9], max: V3 = [-9, -9, -9];
    for (let i = 0; i < tris.length; i += 3) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k]!, tris[i + k]!); max[k] = Math.max(max[k]!, tris[i + k]!); }
    out.push({ name: rename[n.getName()] ?? n.getName(), tris, min, max });
  }
  return out;
}

/** Möller–Trumbore: visi susikirtimai t (0..len). */
function hits(m: Mesh, o: V3, d: V3, len: number): number[] {
  // Greita atmetimo patikra pagal gaubiančią dėžę
  let t0 = 0, t1 = len;
  for (let k = 0; k < 3; k++) {
    if (Math.abs(d[k]!) < 1e-9) { if (o[k]! < m.min[k]! || o[k]! > m.max[k]!) return []; continue; }
    let a = (m.min[k]! - o[k]!) / d[k]!, b = (m.max[k]! - o[k]!) / d[k]!;
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    if (t0 > t1) return [];
  }
  const res: number[] = [];
  const T = m.tris;
  for (let i = 0; i < T.length; i += 9) {
    const e1x = T[i + 3]! - T[i]!, e1y = T[i + 4]! - T[i + 1]!, e1z = T[i + 5]! - T[i + 2]!;
    const e2x = T[i + 6]! - T[i]!, e2y = T[i + 7]! - T[i + 1]!, e2z = T[i + 8]! - T[i + 2]!;
    const px = d[1]! * e2z - d[2]! * e2y, py = d[2]! * e2x - d[0]! * e2z, pz = d[0]! * e2y - d[1]! * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-12) continue;
    const inv = 1 / det;
    const sx = o[0]! - T[i]!, sy = o[1]! - T[i + 1]!, sz = o[2]! - T[i + 2]!;
    const u = (sx * px + sy * py + sz * pz) * inv;
    if (u < 0 || u > 1) continue;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
    const v = (d[0]! * qx + d[1]! * qy + d[2]! * qz) * inv;
    if (v < 0 || u + v > 1) continue;
    const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (t > 1e-5 && t <= len) res.push(t);
  }
  return res.sort((a, b) => a - b);
}


const organs = [
  ...(await load('public/models/abdomen.glb', { colon: 'colon', portal: 'hepatoduodenal', hepaticArtery: 'hepatoduodenal', bileDuct: 'bileduct' })),
  ...(await load('public/models/spleen.glb', { hilum: 'splenichilum' })),
];
const skin = organs.find((o) => o.name === 'skin')!;
const inner = organs.filter((o) => o.name !== 'skin');
const HOLLOW = ['bowel', 'colon', 'stomach', 'duodenum'];
const rng = mulberry32(6006);
const g = () => (rng() + rng() + rng() - 1.5) / 1.5; // ~N(0, 0,5)
const cases: { frags: { e: number[]; d: number[]; len: number; hits: [string, number, number[]][] }[] }[] = [];
let tries = 0;
while (cases.length < 300 && tries < 20000) {
  tries++;
  const cx = (rng() - 0.5) * 0.2, cz = -0.36 + rng() * 0.3;
  const side = Math.sign(cx) || 1;
  const n = 3 + Math.floor(rng() * 5);
  const frags: (typeof cases)[number]['frags'] = [];
  for (let k = 0; k < n; k++) {
    const x = cx + g() * 0.06, z = cz + g() * 0.06;
    const down = hits(skin, [x, 2, z], [0, -1, 0], 3);
    if (!down.length) continue;
    const e: V3 = [x, 2 - down[0]!, z];
    const pol = Math.sqrt(rng()) * (40 * Math.PI / 180);
    const az = rng() * Math.PI * 2;
    // Šiek tiek nuo sprogimo pusės (skeveldros skrieja iš vienos pusės)
    let d: V3 = [Math.sin(pol) * Math.cos(az) - side * 0.15, -Math.cos(pol), Math.sin(pol) * Math.sin(az)];
    const l = Math.hypot(...d); d = d.map((v) => v / l) as V3;
    const len = 0.02 + rng() * 0.09;
    const start: V3 = [e[0] + d[0] * 0.003, e[1] + d[1] * 0.003, e[2] + d[2] * 0.003];
    const h: [string, number, number[]][] = [];
    for (const o of inner) {
      const t = hits(o, start, d, len);
      if (!t.length || h.some((q) => q[0] === o.name)) continue;
      const tt = t[0]! + 0.003;
      h.push([o.name, Math.round(tt * 1000), [start[0] + d[0] * (t[0]! + 0.004), start[1] + d[1] * (t[0]! + 0.004), start[2] + d[2] * (t[0]! + 0.004)].map((v) => Math.round(v * 1e4) / 1e4)]);
    }
    h.sort((a, b) => a[1] - b[1]);
    frags.push({ e: e.map((v) => Math.round(v * 1e4) / 1e4), d: d.map((v) => Math.round(v * 1e4) / 1e4), len: Math.round(len * 1000), hits: h });
  }
  if (frags.length < 3) continue;
  if (!frags.some((f) => f.hits.some((q) => HOLLOW.includes(q[0])))) continue;
  cases.push({ frags });
}
writeFileSync('src/cases/blast-cases.json', JSON.stringify(cases));
const freq: Record<string, number> = {};
for (const c of cases) { const s = new Set(c.frags.flatMap((f) => f.hits.map((q) => q[0]))); for (const o of s) freq[o] = (freq[o] ?? 0) + 1; }
const nInj = cases.map((c) => new Set(c.frags.flatMap((f) => f.hits.map((q) => q[0]))).size);
console.log(`${cases.length} atvejų (bandyta ${tries}); pažeistų organų vidurkis ${(nInj.reduce((a, b) => a + b, 0) / cases.length).toFixed(2)}`, freq);
