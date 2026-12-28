/**
 * T34: šlaunies durtinių žaizdų trajektorijos per modelį → src/cases/stab-thigh.json
 *
 * Įdūrio taškas ant šlaunies odos (nuo kirkšnies iki šlaunies vidurio, abi kojos), kryptis – į užpakalį
 * su posvyriu iki 30°, gylis 5–14 cm. Spindulys kertamas su šlaunies arterija (bendroji – virš giliosios
 * šlaunies arterijos atsišakojimo, paviršinė – žemiau), giliąja šlaunies arterija ir šlaunies vena.
 * Šlaunikaulis peilį sustabdo. Šlaunies venos BodyParts3D „part-of“ rinkinyje nėra: ji modeliuojama kaip
 * vamzdelis išilgai arterijos – šlaunies trikampyje medialiai nuo jos, žemiau – už jos (anatomijos
 * vadovėlių išdėstymas: nervas, arterija, vena iš šono į vidurį). Rezultatas deterministinis (sėkla 2034).
 *
 * Naudojimas: npx tsx scripts/build-thigh-points.ts
 */
import { writeFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { mulberry32 } from '../src/sim/rng';

type V3 = [number, number, number];
interface Mesh { name: string; tris: Float32Array; min: V3; max: V3 }

async function load(file: string): Promise<Mesh[]> {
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
    out.push({ name: n.getName(), tris, min, max });
  }
  return out;
}

function hits(m: Mesh, o: V3, d: V3, len: number): number[] {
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

/** Arterijos ašis: kiekvienam z ruožui (5 mm) – trikampių viršūnių vidurkis (x, y). */
function centerline(m: Mesh): { z: number; x: number; y: number }[] {
  const bins = new Map<number, [number, number, number]>();
  for (let i = 0; i < m.tris.length; i += 3) {
    const b = Math.round(m.tris[i + 2]! / 0.005);
    const c = bins.get(b) ?? [0, 0, 0];
    c[0] += m.tris[i]!; c[1] += m.tris[i + 1]!; c[2]++;
    bins.set(b, c);
  }
  return [...bins.entries()].sort((a, b) => a[0] - b[0]).map(([b, c]) => ({ z: b * 0.005, x: c[0] / c[2], y: c[1] / c[2] }));
}

const all = await load('public/models/thigh.glb');
const skin = all.find((o) => o.name === 'skinThigh')!;
const side = (s: 'R' | 'L') => ({
  art: all.find((o) => o.name === `femArt${s}`)!,
  prof: all.find((o) => o.name === `prof${s}`)!,
  femur: all.find((o) => o.name === `femur${s}`)!,
});
const sides = { R: side('R'), L: side('L') };
// Giliosios šlaunies arterijos atsišakojimas: jos viršutinis taškas (mažiausias z)
const bif = { R: sides.R.prof.min[2], L: sides.L.prof.min[2] };
const vein = {
  R: centerline(sides.R.art).map((c) => ({ ...c, ...veinOffset(c, 'R') })),
  L: centerline(sides.L.art).map((c) => ({ ...c, ...veinOffset(c, 'L') })),
};
function veinOffset(c: { z: number; x: number; y: number }, s: 'R' | 'L'): { x: number; y: number } {
  const below = c.z - bif[s]; // > 0 – žemiau atsišakojimo
  const medial = s === 'R' ? 1 : -1; // vidurio linijos link
  const m = Math.max(0.004, 0.012 - Math.max(0, below) * 0.03); // šlaunies trikampyje – šone, žemiau – už arterijos
  const back = Math.min(0.012, 0.003 + Math.max(0, below) * 0.05);
  return { x: c.x + medial * m, y: c.y - back };
}
/** Spindulio ir venos (vamzdelio, spindulys 6 mm) susikirtimas: žingsniuojama 2 mm. */
/** Ašies taškas artimiausiame 5 mm ruože (ruožai be viršūnių praleisti – ieškoma artimiausio). */
function nearest(line: { z: number; x: number; y: number }[], z: number) {
  let best = line[0]!;
  for (const c of line) if (Math.abs(c.z - z) < Math.abs(best.z - z)) best = c;
  return best;
}
function veinHit(s: 'R' | 'L', o: V3, d: V3, len: number): number | null {
  const line = vein[s];
  for (let t = 0; t <= len; t += 0.002) {
    const p: V3 = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
    const c = nearest(line, p[2]);
    if (Math.abs(c.z - p[2]) > 0.006) continue;
    if (Math.hypot(p[0] - c.x, p[1] - c.y) < 0.006) return t;
  }
  return null;
}


if (process.env.DBG) {
  for (const zq of [-0.03, 0.05, 0.15]) {
    const c = nearest(vein.R, zq);
    const down = hits(skin, [c.x, 2, zq], [0, -1, 0], 3);
    console.log('z', zq, 'vein', c.x.toFixed(3), c.y.toFixed(3), 'skinY', (2 - down[0]!).toFixed(3), 'hit', veinHit('R', [c.x, 2 - down[0]!, zq], [0, -1, 0], 0.12));
  }
  process.exit(0);
}
const profLine = { R: centerline(sides.R.prof), L: centerline(sides.L.prof) };
const rng = mulberry32(2034);
const points: { e: number[]; d: number[]; len: number; hits: [string, number][]; region: string; leg: 'R' | 'L' }[] = [];
let tries = 0;
while (points.length < 240 && tries < 20000) {
  tries++;
  const leg: 'R' | 'L' = rng() < 0.5 ? 'R' : 'L';
  const sx = leg === 'R' ? -1 : 1;
  // 80 % – išilgai kraujagyslių projekcijos ant odos (šlaunies trikampis, Hunterio kanalas), 30 % – bet kur šlaunyje
  const r0 = rng();
  const along = r0 < 0.8;
  const toProf = r0 >= 0.8 && r0 < 0.9; // 10 % – išilgai giliosios šlaunies arterijos
  const pr = profLine[leg];
  const z = toProf ? pr[0]!.z + rng() * (pr[pr.length - 1]!.z - pr[0]!.z) : -0.08 + rng() * 0.36;
  const ci = nearest(vein[leg], z);
  const artX = ci.x - (leg === 'R' ? 1 : -1) * 0.006; // arterija – šiek tiek į šoną nuo venos
  const g = (rng() + rng() + rng() - 1.5) * 0.013; // ~N(0, 1 cm)
  const x = toProf ? nearest(pr, z).x + g : along ? artX + g : sx * (0.035 + rng() * 0.12);
  const down = hits(skin, [x, 2, z], [0, -1, 0], 3);
  if (!down.length) continue;
  const e: V3 = [x, 2 - down[0]!, z];
  const pol = Math.sqrt(rng()) * ((along ? 18 : 30) * Math.PI / 180);
  const az = rng() * Math.PI * 2;
  const d: V3 = [Math.sin(pol) * Math.cos(az), -Math.cos(pol), Math.sin(pol) * Math.sin(az)];
  let len = 0.05 + rng() * 0.09;
  const start: V3 = [e[0] + d[0] * 0.003, e[1] + d[1] * 0.003, e[2] + d[2] * 0.003];
  // Šlaunikaulis sustabdo peilį
  const bone = hits(sides[leg].femur, start, d, len);
  if (bone.length) len = Math.min(len, bone[0]!);
  const h: [string, number][] = [];
  const add = (name: string, t: number) => { const dep = Math.round((t + 0.003) * 1000); const prev = h.find((q) => q[0] === name); if (!prev) h.push([name, dep]); else prev[1] = Math.min(prev[1], dep); };
  for (const t of hits(sides[leg].art, start, d, len)) {
    const pz = start[2] + d[2] * t;
    add(pz < bif[leg] ? 'cfa' : 'sfa', t);
  }
  const tp = hits(sides[leg].prof, start, d, len);
  if (tp.length) add('pfa', tp[0]!);
  const tv = veinHit(leg, start, d, len);
  if (tv !== null) add('femvein', tv);
  h.sort((a, b) => a[1] - b[1]);
  points.push({ e: e.map((v) => Math.round(v * 1e4) / 1e4), d: d.map((v) => Math.round(v * 1e4) / 1e4), len: Math.round(len * 1000), hits: h, region: 'thigh', leg });
}
writeFileSync('src/cases/stab-thigh.json', JSON.stringify(points));
const freq: Record<string, number> = {};
for (const p of points) for (const [n] of p.hits) freq[n] = (freq[n] ?? 0) + 1;
console.log(`${points.length} šlaunies dūrių; tik raumuo: ${points.filter((p) => !p.hits.length).length}; atsišakojimas z R ${bif.R.toFixed(3)}, L ${bif.L.toFixed(3)}`, freq);
