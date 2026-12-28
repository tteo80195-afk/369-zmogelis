/**
 * BodyParts3D OBJ → public/models/abdomen.glb
 *
 * Šaltinis: BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International.
 * Pakeitimai: pasirinkti pilvo organai, viršūnės sujungtos, tinklelis supaprastintas (meshoptimizer),
 * koordinatės perskaičiuotos į metrus ir gulinčio paciento padėtį.
 *
 * Naudojimas: npx tsx scripts/build-organs.ts <aplankas su FJ*.obj> [abdomen|chest|thigh]
 * chest – širdis, plaučiai, šonkaulių lankas ir didžiosios kraujagyslės (krūtinės durtinėms žaizdoms);
 * thigh – šlaunų oda, šlaunikauliai ir šlaunies arterijos (šlaunies durtinėms žaizdoms).
 */
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { MeshoptSimplifier } from 'meshoptimizer';
import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';

const dir = process.argv[2];
if (!dir) throw new Error('Nurodykite aplanką su OBJ failais');
const SET = (process.argv[3] ?? 'abdomen') as 'abdomen' | 'chest' | 'thigh' | 'head';

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => `FJ${a + i}`);

/** Grupė → OBJ failai ir trikampių tikslas. */
const ABDOMEN: Record<string, { files: string[]; tris: number; keep?: (x: number, y: number, z: number) => boolean; hull?: number }> = {
  liver: { files: ['FJ2816', 'FJ2818', 'FJ2819', 'FJ2820', 'FJ2821', 'FJ2822', 'FJ2823', 'FJ2824'], tris: 16000 },
  gallbladder: { files: ['FJ2817'], tris: 1500 },
  stomach: { files: ['FJ2564'], tris: 2500 },
  duodenum: { files: ['FJ2573'], tris: 2000 },
  kidney: { files: ['FJ3147'], tris: 1500 },
  bowel: { files: range(2574, 2615).filter((f) => f !== 'FJ2599'), tris: 9000 },
  colon: { files: ['FJ2566', 'FJ2567', 'FJ2568', 'FJ2569', 'FJ2570', 'FJ2571', 'FJ2572', 'FJ2599'], tris: 9000 },
  // Tik kupolas virš kepenų: priekinis kraštas (prie šonkaulių lanko) atvirame pilve kepenų neuždengia
  diaphragm: { files: ['FJ3131'], tris: 4000, keep: (_x, y, z) => z > 1150 || y > -150 },
  aorta: { files: ['FJ1932'], tris: 1200 },
  ivc: { files: ['FJ3441', 'FJ3659'], tris: 1500 },
  portal: { files: ['FJ1853', 'FJ3111', 'FJ3112', 'FJ3113'], tris: 2000 },
  hepaticArtery: { files: ['FJ3114', 'FJ3115', 'FJ3116', 'FJ3117'], tris: 1200 },
  pancreas: { files: ['FJ1895', 'FJ1896', 'FJ2629', 'FJ2630'], tris: 3000 },
  kidneyL: { files: ['FJ3145'], tris: 1500 },
  // Tulžies latakai: bendrasis kepenų latakas (FMA14668) ir pūslės latakas (FMA14539)
  bileDuct: { files: ['FJ3079', 'FJ3080'], tris: 1200 },
  // Liemens oda (be rankų, kaklo ir kojų): FMA7163 skin
  skin: { files: ['FJ2810'], tris: 16000, keep: (x, _y, z) => z > 700 && z < 1470 && Math.abs(x) < 185 },
};

/** Failų sąrašas pagal FMA sąvoką (partof_element_parts.txt). */
function filesOf(...fma: string[]): string[] {
  const list = readFileSync(join(dir, '..', 'partof_element_parts.txt'), 'utf8').split('\n').map((l) => l.split('\t'));
  return list.filter((r) => fma.includes(r[0]!)).map((r) => r[2]!.trim());
}

const CHEST: typeof ABDOMEN = SET !== 'chest' ? {} : {
  heart: { files: filesOf('FMA7088'), tris: 6000 },
  // Rinkinyje plaučių audinio paviršiaus nėra (tik bronchų medis ir kraujagyslės):
  // plautis = iškiliasis apvalkalas aplink jo bronchų ir kraujagyslių medį, praplėstas 22 mm (bronchai ir kraujagyslės nesiekia pleuros)
  lungR: { files: filesOf('FMA7309'), tris: 3000, hull: 0.022 },
  lungL: { files: filesOf('FMA7310'), tris: 3000, hull: 0.022 },
  ribs: { files: filesOf('FMA7480'), tris: 9000 },
  aortaT: { files: filesOf('FMA87217'), tris: 1200 },
  svc: { files: filesOf('FMA4720'), tris: 600 },
  pulmTrunk: { files: filesOf('FMA8612'), tris: 600 },
  ita: { files: filesOf('FMA3969'), tris: 400 },
};

const THIGH: typeof ABDOMEN = SET !== 'thigh' ? {} : {
  // Šlaunys: oda tarp kirkšnies ir kelio, šlaunikauliai, šlaunies arterijos
  skinThigh: { files: ['FJ2810'], tris: 9000, keep: (x, _y, z) => z > 430 && z < 860 && Math.abs(x) < 190 },
  femurR: { files: filesOf('FMA24474'), tris: 1500 },
  femurL: { files: filesOf('FMA24475'), tris: 1500 },
  femArtR: { files: filesOf('FMA70249'), tris: 1200 },
  femArtL: { files: filesOf('FMA70250'), tris: 1200 },
  // T34: giliosios šlaunies arterijos (šlaunies vena ir raumenys rinkinyje nesuskaidyti)
  profR: { files: filesOf('FMA20796'), tris: 600 },
  profL: { files: filesOf('FMA20797'), tris: 600 },
};

const HEAD: typeof ABDOMEN = SET !== 'head' ? {} : {
  // 4 atvejis (epidurinė hematoma): galvos oda (be pečių), kaukolės kaulai, didžiųjų pusrutulių žievė
  skinHead: { files: ['FJ2810'], tris: 9000, keep: (x, _y, z) => z > 1470 || (z > 1430 && Math.abs(x) < 70) },
  frontal: { files: ['FJ3200'], tris: 2500 },
  occipital: { files: ['FJ3309'], tris: 2000 },
  temporalR: { files: ['FJ3386'], tris: 2000 },
  temporalL: { files: ['FJ3281'], tris: 2000 },
  parietalR: { files: ['FJ3380'], tris: 2500 },
  parietalL: { files: ['FJ3274'], tris: 2500 },
  brainR: { files: ['FJ1745', 'FJ1788', 'FJ1834'], tris: 4000 },
  brainL: { files: ['FJ1744', 'FJ1787', 'FJ1833'], tris: 4000 },
};

const GROUPS = SET === 'chest' ? CHEST : SET === 'thigh' ? THIGH : SET === 'head' ? HEAD : ABDOMEN;

/** mm (BodyParts3D: x – paciento kairė, −y – priekis, z – aukštyn) → m scenoje (gulintis, galva −z, priekis +y). */
function tf(x: number, y: number, z: number): [number, number, number] {
  return [x / 1000, 1.055 + (-205 - y) / 1000, -0.47 + (1225 - z) / 1000];
}

function parseObj(text: string, pos: number[], idx: number[], keep?: (x: number, y: number, z: number) => boolean): void {
  const base = pos.length / 3;
  const map: number[] = [];
  const raw: number[] = [];
  let n = 0;
  for (const line of text.split('\n')) {
    if (line.startsWith('v ')) {
      const p = line.trim().split(/\s+/);
      raw.push(+p[1]!, +p[2]!, +p[3]!);
      const [x, y, z] = tf(+p[1]!, +p[2]!, +p[3]!);
      pos.push(x, y, z);
      map.push(base + n++);
    } else if (line.startsWith('f ')) {
      const loc = line.trim().split(/\s+/).slice(1).map((s) => parseInt(s.split('/')[0]!, 10) - 1);
      if (keep) {
        let cx = 0, cy = 0, cz = 0;
        for (const l of loc) { cx += raw[l * 3]!; cy += raw[l * 3 + 1]!; cz += raw[l * 3 + 2]!; }
        if (!keep(cx / loc.length, cy / loc.length, cz / loc.length)) continue;
      }
      const p = loc.map((l) => map[l]!);
      for (let i = 1; i + 1 < p.length; i++) idx.push(p[0]!, p[i]!, p[i + 1]!);
    }
  }
}

/** Sujungia sutampančias viršūnes (supaprastinimui reikalinga uždara topologija). */
function weld(pos: number[], idx: number[]): { pos: Float32Array; idx: Uint32Array } {
  const key = (i: number) => `${Math.round(pos[i * 3]! * 1e5)},${Math.round(pos[i * 3 + 1]! * 1e5)},${Math.round(pos[i * 3 + 2]! * 1e5)}`;
  const m = new Map<string, number>();
  const out: number[] = [];
  const remap = new Uint32Array(pos.length / 3);
  for (let i = 0; i < pos.length / 3; i++) {
    const k = key(i);
    let j = m.get(k);
    if (j === undefined) {
      j = out.length / 3;
      m.set(k, j);
      out.push(pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!);
    }
    remap[i] = j;
  }
  return { pos: new Float32Array(out), idx: Uint32Array.from(idx, (i) => remap[i]!) };
}

function compact(pos: Float32Array, idx: Uint32Array): { pos: Float32Array; idx: Uint32Array } {
  const remap = new Int32Array(pos.length / 3).fill(-1);
  const out: number[] = [];
  const ni = new Uint32Array(idx.length);
  for (let k = 0; k < idx.length; k++) {
    const i = idx[k]!;
    if (remap[i] === -1) {
      remap[i] = out.length / 3;
      out.push(pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!);
    }
    ni[k] = remap[i]!;
  }
  return { pos: new Float32Array(out), idx: ni };
}

await MeshoptSimplifier.ready;
const doc = new Document();
const buffer = doc.createBuffer();
const scene = doc.createScene(SET);
let totalTris = 0;
for (const [name, g] of Object.entries(GROUPS)) {
  const pos: number[] = [];
  const idx: number[] = [];
  for (const f of g.files) {
    const p = join(dir, `${f}.obj`);
    if (!existsSync(p)) {
      console.warn(`Trūksta ${p}`);
      continue;
    }
    parseObj(readFileSync(p, 'utf8'), pos, idx, g.keep);
  }
  if (g.hull !== undefined) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < pos.length; i += 3) pts.push(new THREE.Vector3(pos[i], pos[i + 1], pos[i + 2]));
    const c = pts.reduce((a, b) => a.add(b), new THREE.Vector3()).multiplyScalar(1 / pts.length);
    for (const p of pts) p.add(p.clone().sub(c).normalize().multiplyScalar(g.hull));
    const hullGeo = new ConvexGeometry(pts);
    const hp = hullGeo.getAttribute('position');
    pos.length = 0;
    idx.length = 0;
    for (let i = 0; i < hp.count; i++) {
      pos.push(hp.getX(i), hp.getY(i), hp.getZ(i));
      idx.push(i);
    }
  }
  const w = weld(pos, idx);
  const target = Math.min(w.idx.length, g.tris * 3);
  const [simp] = MeshoptSimplifier.simplify(w.idx, w.pos, 3, target, 0.02, ['LockBorder']);
  let res = compact(w.pos, simp);
  if (res.idx.length > g.tris * 3 * 1.3) {
    const [s2] = MeshoptSimplifier.simplifySloppy(w.idx, w.pos, 3, null, 0, target, 0.01);
    res = compact(w.pos, s2);
  }
  totalTris += res.idx.length / 3;
  console.log(`${name}: ${w.idx.length / 3} → ${res.idx.length / 3} trikampių`);
  const prim = doc
    .createPrimitive()
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(res.pos).setBuffer(buffer))
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(res.idx).setBuffer(buffer));
  const mesh = doc.createMesh(name).addPrimitive(prim);
  scene.addChild(doc.createNode(name).setMesh(mesh));
  // Supaprastintas lygis (LOD1, ~25 % trikampių) toliau esančiai kamerai
  const [l1] = MeshoptSimplifier.simplifySloppy(res.idx, res.pos, 3, null, 0, Math.max(300, Math.floor(res.idx.length / 4 / 3) * 3), 0.02);
  const r1 = compact(res.pos, l1);
  const prim1 = doc
    .createPrimitive()
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(r1.pos).setBuffer(buffer))
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(r1.idx).setBuffer(buffer));
  scene.addChild(doc.createNode(`${name}__lod1`).setMesh(doc.createMesh(`${name}__lod1`).addPrimitive(prim1)));
}
doc.getRoot().getAsset().copyright = 'BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International';
mkdirSync('public/models', { recursive: true });
await new NodeIO().write(`public/models/${SET}.glb`, doc);
console.log(`Iš viso ${totalTris} trikampių → public/models/${SET}.glb`);
