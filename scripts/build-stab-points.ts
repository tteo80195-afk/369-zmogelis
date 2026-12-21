/**
 * 1000 durtinių žaizdų trajektorijų per tikrus organų modelius → src/cases/stab-points.json
 *
 * Kiekvienam dūriui: įdūrio taškas ant odos (priekinė pilvo siena ir apatinė krūtinės dalis), kryptis
 * (daugiausia į nugarą, pasvirusi iki 35°) ir peilio įsmigimo gylis (8–18 cm). Spindulys kertamas su
 * kiekvieno organo trikampiais (BodyParts3D, HuBMAP blužnis) – gaunama, kurie organai ir kokiame gylyje pažeisti.
 * Rezultatas deterministinis (sėkla 2026), testai jį tikrina.
 *
 * Naudojimas: npx tsx scripts/build-stab-points.ts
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
  // Krūtinė: šonkauliai peilio nesustabdo (dūris tarp šonkaulių), todėl jie nevertinami
  ...(await load('public/models/chest.glb', { aortaT: 'aortaT', pulmTrunk: 'pulmTrunk', ita: 'ita' })).filter((o) => o.name !== 'ribs'),
];
const skin = organs.find((o) => o.name === 'skin')!;
const inner = organs.filter((o) => o.name !== 'skin');

const rng = mulberry32(2026);
const points: { e: number[]; d: number[]; len: number; hits: [string, number][]; region?: string }[] = [];
let tries = 0;
while (points.length < 1000 && tries < 20000) {
  tries++;
  // 65 % – pilvas ir apatinė krūtinės dalis, 35 % – krūtinė (nuo 2 iki 7 šonkaulio)
  const chest = rng() < 0.35;
  const x = (rng() - 0.5) * 0.3;
  const z = chest ? -0.63 + rng() * 0.2 : -0.46 + rng() * 0.38;
  const down = hits(skin, [x, 2, z], [0, -1, 0], 3);
  if (!down.length) continue;
  const e: V3 = [x, 2 - down[0]!, z];
  // Kryptis: į nugarą su posvyriu iki 35° (atsitiktinė kryptis)
  const pol = Math.sqrt(rng()) * (35 * Math.PI / 180);
  const az = rng() * Math.PI * 2;
  const d: V3 = [Math.sin(pol) * Math.cos(az), -Math.cos(pol), Math.sin(pol) * Math.sin(az)];
  const len = 0.08 + rng() * 0.1;
  const start: V3 = [e[0] + d[0] * 0.004, e[1] + d[1] * 0.004, e[2] + d[2] * 0.004];
  const h: [string, number][] = [];
  for (const o of inner) {
    const t = hits(o, start, d, len);
    if (!t.length) continue;
    const prev = h.find((q) => q[0] === o.name);
    const depth = Math.round((t[0]! + 0.004) * 1000);
    if (!prev) h.push([o.name, depth]);
    else prev[1] = Math.min(prev[1], depth);
  }
  h.sort((a, b) => a[1] - b[1]);
  points.push({ e: e.map((v) => Math.round(v * 1e4) / 1e4), d: d.map((v) => Math.round(v * 1e4) / 1e4), len: Math.round(len * 1000), hits: h, region: chest ? 'chest' : 'abdomen' } as never);
}
writeFileSync('src/cases/stab-points.json', JSON.stringify(points));
const freq: Record<string, number> = {};
for (const p of points) for (const [n] of p.hits) freq[n] = (freq[n] ?? 0) + 1;
console.log(`${points.length} dūrių; be organų: ${points.filter((p) => !p.hits.length).length}`, freq);
