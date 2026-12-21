/**
 * HuBMAP CCF 3D Reference Organ: Spleen, Male v1.2 → public/models/spleen.glb
 *
 * Šaltinis: Kristen Browne; Heidi Schlehlein. 2022. 3D Reference Organ for Spleen, Male v1.2.
 * https://doi.org/10.48539/HBM662.GMWC.569 – licencija CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).
 * Pakeitimai: koordinatės perskaičiuotos į žaidimo sceną (gulintis pacientas), sumažinta 0,85 karto,
 * paviršiai sujungti į du tinklelius: blužnis ir jos vartai.
 *
 * Naudojimas: npx tsx scripts/build-spleen.ts [assets-src/VH_M_Spleen.glb]
 */
import { Document, NodeIO } from '@gltf-transform/core';

const src = process.argv[2] ?? 'assets-src/VH_M_Spleen.glb';
const doc = await new NodeIO().read(src);

/** VH: x – paciento kairė, y – aukštyn, z – priekin. Scena: x – kairė, y – priekin (aukštyn gulint), z – kojų link. */
const SCALE = 0.85;
/** VH blužnies centras ir norimas centras scenoje (kairysis viršutinis kvadrantas, už skrandžio, virš kairiojo inksto). */
const VH_C = [0.081, 0.37, -0.0365];
const SCENE_C = [0.112, 0.962, -0.355];
const tf = (v: number[]): [number, number, number] => [
  SCENE_C[0]! + (v[0]! - VH_C[0]!) * SCALE,
  SCENE_C[1]! + (v[2]! - VH_C[2]!) * SCALE,
  SCENE_C[2]! - (v[1]! - VH_C[1]!) * SCALE,
];

const groups: Record<string, { pos: number[]; idx: number[] }> = { spleen: { pos: [], idx: [] }, hilum: { pos: [], idx: [] } };
for (const n of doc.getRoot().listNodes()) {
  const m = n.getMesh();
  if (!m) continue;
  const g = n.getName().includes('hilum') ? groups.hilum! : groups.spleen!;
  const w = n.getWorldMatrix();
  for (const p of m.listPrimitives()) {
    const a = p.getAttribute('POSITION')!;
    const base = g.pos.length / 3;
    for (let i = 0; i < a.getCount(); i++) {
      const v = a.getElement(i, []) as number[];
      const wv = [0, 1, 2].map((r) => w[r]! * v[0]! + w[4 + r]! * v[1]! + w[8 + r]! * v[2]! + w[12 + r]!);
      g.pos.push(...tf(wv));
    }
    const ind = p.getIndices();
    if (ind) for (let i = 0; i < ind.getCount(); i++) g.idx.push(base + ind.getScalar(i));
    else for (let i = 0; i < a.getCount(); i++) g.idx.push(base + i);
  }
}

const out = new Document();
const buf = out.createBuffer();
const scene = out.createScene();
let total = 0;
for (const [name, g] of Object.entries(groups)) {
  // (x, y, z) → (x, z, −y) yra posūkis (determinantas 1), trikampių kryptis nesikeičia
  const pos = out.createAccessor().setType('VEC3').setArray(new Float32Array(g.pos)).setBuffer(buf);
  const idx = out.createAccessor().setType('SCALAR').setArray(new Uint32Array(g.idx)).setBuffer(buf);
  const prim = out.createPrimitive().setAttribute('POSITION', pos).setIndices(idx);
  scene.addChild(out.createNode(name).setMesh(out.createMesh(name).addPrimitive(prim)));
  total += g.idx.length / 3;
}
await new NodeIO().write('public/models/spleen.glb', out);
console.log(`Blužnis: ${total} trikampių → public/models/spleen.glb`);
