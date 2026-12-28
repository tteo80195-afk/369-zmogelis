/**
 * T35: širdies forma iš BodyParts3D → public/models/chest.glb (mazgai heart, coronaries, cardiacVeins)
 *
 * BodyParts3D „part-of“ rinkinyje skilvelių sienelės (miokardo) nėra – yra skilvelių ertmės, prieširdžių sienelės
 * (su auselėmis), vožtuvai, vainikinės arterijos ir širdies venos. Todėl išorinis paviršius statomas kaip atstumų laukas:
 * kairiojo skilvelio ertmė + 10 mm sienelė, dešiniojo + 4 mm, prieširdžiai su sienelėmis, vainikinės kraujagyslės +
 * epikardo riebalų mova (3 mm). Sienelių storiai – vadovėliniai apytikriai (needs_review). Ertmės užpildomos
 * (užliejimas iš išorės), laukas išlyginamas, paviršius – „surface nets“, supaprastinama meshoptimizer.
 * Viršūnių spalva: riebalai (gelsvi) arti vainikinių kraujagyslių, kitur miokardas.
 *
 * Šaltinis: BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International.
 * Naudojimas: npx tsx scripts/build-heart.ts <aplankas su FJ*.obj>
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { MeshoptSimplifier } from 'meshoptimizer';

const dir = process.argv[2];
if (!dir) throw new Error('Nurodykite aplanką su OBJ failais');
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => `FJ${a + i}`);

const ARTERIES = [...range(2631, 2654), ...range(2667, 2677).filter((f) => f !== 'FJ2669'), ...range(2692, 2700), ...range(2714, 2723), 'FJ2737'];
const VEINS = ['FJ2655', 'FJ2656', 'FJ2724', 'FJ2727', 'FJ2728', 'FJ2729', 'FJ2731'];
/** Kamienai vagose (vainikinė ir tarpskilvelinės vagos): kairiosios ir dešiniosios vainikinės kamienai, priekinė tarpskilvelinė,
 *  apsukamoji, užpakalinė tarpskilvelinė, vainikinis antis, didžioji ir mažoji širdies venos – aplink juos epikardo riebalai. */
const MAIN = ['FJ2737', 'FJ2723', 'FJ2631', ...range(2649, 2654), ...range(2692, 2700), 'FJ2655', 'FJ2656', 'FJ2724', 'FJ2731'];
/** Grupė: failai ir spindulys (mm), kiek išplečiamas paviršius. */
const GROUPS: { name: string; files: string[]; r: number }[] = [
  // Spinduliai pagal vainikinių kraujagyslių atstumą iki ertmių modelyje (mediana: KS 8,5 mm, DS 3 mm, prieširdžiai 1,5 mm):
  // miokardo paviršius eina po kraujagyslėmis, kamienai – riebalų movoje (vagos užpildomos), šakos – vos iškilios
  { name: 'lv', files: ['FJ2422'], r: 9.5 },
  { name: 'rv', files: ['FJ2423'], r: 4.5 },
  { name: 'atria', files: ['FJ2424', 'FJ2425', 'FJ2438', 'FJ2439'], r: 2.5 },
  { name: 'cor', files: MAIN, r: 2.2 },
  { name: 'branch', files: [...ARTERIES, ...VEINS].filter((f) => !MAIN.includes(f)), r: 1.0 },
];

function tf(x: number, y: number, z: number): [number, number, number] {
  return [x / 1000, 1.055 + (-205 - y) / 1000, -0.47 + (1225 - z) / 1000];
}
function readObj(f: string): { v: number[]; t: number[] } {
  const p = join(dir, `${f}.obj`);
  const v: number[] = [], t: number[] = [];
  if (!existsSync(p)) { console.warn(`Trūksta ${p}`); return { v, t }; }
  for (const line of readFileSync(p, 'utf8').split('\n')) {
    if (line.startsWith('v ')) { const q = line.trim().split(/\s+/); v.push(+q[1]!, +q[2]!, +q[3]!); }
    else if (line.startsWith('f ')) {
      const l = line.trim().split(/\s+/).slice(1).map((s) => parseInt(s.split('/')[0]!, 10) - 1);
      for (let i = 1; i + 1 < l.length; i++) t.push(l[0]!, l[i]!, l[i + 1]!);
    }
  }
  return { v, t };
}

const parts = GROUPS.map((g) => ({ ...g, mesh: g.files.map(readObj) }));
// Tinklelis (mm)
const H = 1.5;
let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
for (const p of parts) for (const m of p.mesh) for (let i = 0; i < m.v.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k]!, m.v[i + k]!); mx[k] = Math.max(mx[k]!, m.v[i + k]!); }
mn = mn.map((v) => v - 18); mx = mx.map((v) => v + 18);
const N = mx.map((v, k) => Math.ceil((v - mn[k]!) / H) + 1) as [number, number, number];
const [NX, NY, NZ] = N;
const NV = NX * NY * NZ;
const id = (i: number, j: number, k: number) => (k * NY + j) * NX + i;
console.log('tinklelis', N.join('×'), (NV / 1e6).toFixed(1), 'mln.');

/** Paviršiaus vokseliai: trikampiai tankiai „apibarstomi“ taškais. */
function rasterize(meshes: { v: number[]; t: number[] }[]): Uint8Array {
  const occ = new Uint8Array(NV);
  for (const m of meshes) for (let t = 0; t < m.t.length; t += 3) {
    const a = m.t[t]! * 3, b = m.t[t + 1]! * 3, c = m.t[t + 2]! * 3;
    const A = [m.v[a]!, m.v[a + 1]!, m.v[a + 2]!], B = [m.v[b]!, m.v[b + 1]!, m.v[b + 2]!], C = [m.v[c]!, m.v[c + 1]!, m.v[c + 2]!];
    const len = Math.max(Math.hypot(B[0]! - A[0]!, B[1]! - A[1]!, B[2]! - A[2]!), Math.hypot(C[0]! - A[0]!, C[1]! - A[1]!, C[2]! - A[2]!), Math.hypot(C[0]! - B[0]!, C[1]! - B[1]!, C[2]! - B[2]!));
    const n = Math.max(1, Math.ceil(len / (H * 0.5)));
    for (let u = 0; u <= n; u++) for (let w = 0; w <= n - u; w++) {
      const s = u / n, r = w / n;
      const x = A[0]! + (B[0]! - A[0]!) * s + (C[0]! - A[0]!) * r, y = A[1]! + (B[1]! - A[1]!) * s + (C[1]! - A[1]!) * r, z = A[2]! + (B[2]! - A[2]!) * s + (C[2]! - A[2]!) * r;
      const i = Math.round((x - mn[0]!) / H), j = Math.round((y - mn[1]!) / H), k = Math.round((z - mn[2]!) / H);
      occ[id(i, j, k)] = 1;
    }
  }
  return occ;
}

/** Euklido atstumo transformacija (Felzenszwalb–Huttenlocher), mm. */
function edt(occ: Uint8Array): Float32Array {
  const INF = 1e20;
  const d = new Float64Array(NV);
  for (let i = 0; i < NV; i++) d[i] = occ[i] ? 0 : INF;
  const n = Math.max(NX, NY, NZ);
  const f = new Float64Array(n), out = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  const pass = (len: number, get: (q: number) => number, set: (q: number, val: number) => void) => {
    for (let q = 0; q < len; q++) f[q] = get(q);
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < len; q++) {
      let s = ((f[q]! + q * q) - (f[v[k]!]! + v[k]! * v[k]!)) / (2 * q - 2 * v[k]!);
      while (s <= z[k]!) { k--; s = ((f[q]! + q * q) - (f[v[k]!]! + v[k]! * v[k]!)) / (2 * q - 2 * v[k]!); }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < len; q++) { while (z[k + 1]! < q) k++; out[q] = (q - v[k]!) ** 2 + f[v[k]!]!; }
    for (let q = 0; q < len; q++) set(q, out[q]!);
  };
  for (let k2 = 0; k2 < NZ; k2++) for (let j = 0; j < NY; j++) pass(NX, (q) => d[id(q, j, k2)]!, (q, val) => (d[id(q, j, k2)] = val));
  for (let k2 = 0; k2 < NZ; k2++) for (let i = 0; i < NX; i++) pass(NY, (q) => d[id(i, q, k2)]!, (q, val) => (d[id(i, q, k2)] = val));
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) pass(NZ, (q) => d[id(i, j, q)]!, (q, val) => (d[id(i, j, q)] = val));
  const r = new Float32Array(NV);
  for (let i = 0; i < NV; i++) r[i] = Math.sqrt(d[i]!) * H;
  return r;
}

const field = new Float32Array(NV).fill(1e9);
if (process.env.STATS) {
  const corOcc = rasterize(parts.find((p) => p.name === 'cor')!.mesh);
  const ds = Object.fromEntries(parts.filter((p) => p.name !== 'cor').map((p) => [p.name, edt(rasterize(p.mesh))]));
  const near: Record<string, number[]> = { lv: [], rv: [], atria: [] };
  for (let q = 0; q < NV; q++) if (corOcc[q]) {
    let best = 'lv';
    for (const k of Object.keys(near)) if (ds[k]![q]! < ds[best]![q]!) best = k;
    near[best]!.push(ds[best]![q]!);
  }
  for (const [k, v] of Object.entries(near)) { v.sort((a, b) => a - b); console.log(k, v.length, [0.1, 0.25, 0.5, 0.75, 0.9].map((f) => v[Math.floor(f * v.length)]?.toFixed(1)).join(' ')); }
  process.exit(0);
}
let dCor: Float32Array | null = null;
for (const p of parts) {
  const d = edt(rasterize(p.mesh));
  for (let i = 0; i < NV; i++) field[i] = Math.min(field[i]!, d[i]! - p.r);
  if (p.name === 'cor') dCor = d;
  console.log(p.name, 'atstumai paskaičiuoti');
}
// Ertmės užpildomos: viskas, kas nepasiekiama iš tinklelio krašto per tuščius vokselius, – vidus
{
  const out = new Uint8Array(NV);
  const st: number[] = [];
  for (let k = 0; k < NZ; k++) for (let j = 0; j < NY; j++) for (const i of [0, NX - 1]) { const q = id(i, j, k); if (field[q]! > 0) { out[q] = 1; st.push(q); } }
  for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) for (const j of [0, NY - 1]) { const q = id(i, j, k); if (field[q]! > 0 && !out[q]) { out[q] = 1; st.push(q); } }
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) for (const k of [0, NZ - 1]) { const q = id(i, j, k); if (field[q]! > 0 && !out[q]) { out[q] = 1; st.push(q); } }
  while (st.length) {
    const q = st.pop()!;
    const i = q % NX, j = Math.floor(q / NX) % NY, k = Math.floor(q / (NX * NY));
    for (const [di, dj, dk] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const a = i + di!, b = j + dj!, c = k + dk!;
      if (a < 0 || b < 0 || c < 0 || a >= NX || b >= NY || c >= NZ) continue;
      const r = id(a, b, c);
      if (!out[r] && field[r]! > 0) { out[r] = 1; st.push(r); }
    }
  }
  for (let q = 0; q < NV; q++) if (!out[q]) field[q] = Math.min(field[q]!, -H);
}
// Išlyginimas: dvi 3×3×3 vidurkio iteracijos (mažos raukšlelės dingsta, vagos lieka)
for (let it = 0; it < 2; it++) {
  const src = field.slice();
  for (let k = 1; k < NZ - 1; k++) for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) {
    let s = 0;
    for (let c = -1; c <= 1; c++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) s += Math.max(-6, Math.min(6, src[id(i + a, j + b, k + c)]!));
    field[id(i, j, k)] = s / 27;
  }
}
// Surface nets: viršūnė kiekvienoje ląstelėje, kurią kerta paviršius; keturkampiai per ženklą keičiančias briaunas
const vid = new Int32Array(NV).fill(-1);
const pos: number[] = [], col: number[] = [];
const sample = (arr: Float32Array, x: number, y: number, z: number) => {
  const i = Math.min(NX - 2, Math.max(0, Math.floor(x))), j = Math.min(NY - 2, Math.max(0, Math.floor(y))), k = Math.min(NZ - 2, Math.max(0, Math.floor(z)));
  const u = x - i, v = y - j, w = z - k;
  let s = 0;
  for (let c = 0; c < 2; c++) for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) s += arr[id(i + a, j + b, k + c)]! * (a ? u : 1 - u) * (b ? v : 1 - v) * (c ? w : 1 - w);
  return s;
};
const corners = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
for (let k = 0; k < NZ - 1; k++) for (let j = 0; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) {
  const vals = corners.map(([a, b, c]) => field[id(i + a!, j + b!, k + c!)]!);
  let neg = 0;
  for (const v of vals) if (v < 0) neg++;
  if (neg === 0 || neg === 8) continue;
  let sx = 0, sy = 0, sz = 0, n = 0;
  for (const [e0, e1] of edges) {
    const a = vals[e0!]!, b = vals[e1!]!;
    if ((a < 0) === (b < 0)) continue;
    const t = a / (a - b);
    const c0 = corners[e0!]!, c1 = corners[e1!]!;
    sx += c0[0]! + (c1[0]! - c0[0]!) * t; sy += c0[1]! + (c1[1]! - c0[1]!) * t; sz += c0[2]! + (c1[2]! - c0[2]!) * t; n++;
  }
  const gx = i + sx / n, gy = j + sy / n, gz = k + sz / n;
  vid[id(i, j, k)] = pos.length / 3;
  const [X, Y, Z] = tf(mn[0]! + gx * H, mn[1]! + gy * H, mn[2]! + gz * H);
  pos.push(X, Y, Z);
  // Riebalai: tik vagose prie vainikinių kraujagyslių (iki 3,2 mm nuo jų paviršiaus – visiškai, iki 5 mm – pereinant)
  const dc = dCor ? sample(dCor, gx, gy, gz) : 99;
  const fat = Math.max(0, Math.min(1, (5.2 - dc) / 1.6));
  const myo = [0.42, 0.11, 0.09], fatC = [0.86, 0.68, 0.36];
  col.push(myo[0]! + (fatC[0]! - myo[0]!) * fat, myo[1]! + (fatC[1]! - myo[1]!) * fat, myo[2]! + (fatC[2]! - myo[2]!) * fat);
}
const idx: number[] = [];
for (let k = 1; k < NZ - 1; k++) for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) {
  const f0 = field[id(i, j, k)]!;
  // Briaunos iš (i,j,k) į +x, +y, +z
  const axes: [number, number, number, [number, number, number][]][] = [
    [i + 1, j, k, [[0, 0, 0], [0, -1, 0], [0, -1, -1], [0, 0, -1]]],
    [i, j + 1, k, [[0, 0, 0], [0, 0, -1], [-1, 0, -1], [-1, 0, 0]]],
    [i, j, k + 1, [[0, 0, 0], [-1, 0, 0], [-1, -1, 0], [0, -1, 0]]],
  ];
  for (const [a, b, c, cells] of axes) {
    const f1 = field[id(a, b, c)]!;
    if ((f0 < 0) === (f1 < 0)) continue;
    const q = cells.map(([di, dj, dk]) => vid[id(i + di, j + dj, k + dk)]!);
    if (q.some((v) => v < 0)) continue;
    // Normalė – iš kietos į tuščią pusę
    if (f0 < 0) idx.push(q[0]!, q[1]!, q[2]!, q[0]!, q[2]!, q[3]!);
    else idx.push(q[0]!, q[2]!, q[1]!, q[0]!, q[3]!, q[2]!);
  }
}
console.log('paviršius:', pos.length / 3, 'viršūnių,', idx.length / 3, 'trikampių');

await MeshoptSimplifier.ready;
function compact(p: Float32Array, c: Float32Array | null, ix: Uint32Array) {
  const remap = new Int32Array(p.length / 3).fill(-1);
  const op: number[] = [], oc: number[] = [];
  const ni = new Uint32Array(ix.length);
  for (let k = 0; k < ix.length; k++) {
    const i = ix[k]!;
    if (remap[i] === -1) { remap[i] = op.length / 3; op.push(p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!); if (c) oc.push(c[i * 3]!, c[i * 3 + 1]!, c[i * 3 + 2]!); }
    ni[k] = remap[i]!;
  }
  return { pos: new Float32Array(op), col: c ? new Float32Array(oc) : null, idx: ni };
}
const P = new Float32Array(pos), Cc = new Float32Array(col);
const [simp] = MeshoptSimplifier.simplify(new Uint32Array(idx), P, 3, 7000 * 3, 0.01, []);
const heart = compact(P, Cc, simp);
console.log('širdis supaprastinta:', heart.idx.length / 3, 'trikampių');

/** Kraujagyslių tinklelis (sujungtas, supaprastintas). */
function vessels(files: string[], tris: number) {
  const p: number[] = [], t: number[] = [];
  for (const f of files) {
    const m = readObj(f);
    const base = p.length / 3;
    for (let i = 0; i < m.v.length; i += 3) p.push(...tf(m.v[i]!, m.v[i + 1]!, m.v[i + 2]!));
    for (const x of m.t) t.push(base + x);
  }
  const PP = new Float32Array(p);
  const [s] = MeshoptSimplifier.simplifySloppy(new Uint32Array(t), PP, 3, null, Math.min(t.length, tris * 3), 0.05);
  return compact(PP, null, s);
}
const cor = vessels(ARTERIES, 2500);
const cv = vessels(VEINS, 800);
console.log('vainikinės:', cor.idx.length / 3, 'venos:', cv.idx.length / 3);

// Įrašoma į chest.glb: senas „heart“ (70 dalių sąjunga) pakeičiamas
const io = new NodeIO();
const doc = await io.read('public/models/chest.glb');
const root = doc.getRoot();
const buffer = root.listBuffers()[0]!;
const scene = root.listScenes()[0]!;
for (const n of root.listNodes()) if (['heart', 'heart__lod1', 'coronaries', 'cardiacVeins'].includes(n.getName())) { n.getMesh()?.dispose(); n.dispose(); }
const add = (name: string, m: { pos: Float32Array; col: Float32Array | null; idx: Uint32Array }) => {
  const prim = doc.createPrimitive()
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(m.pos).setBuffer(buffer))
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(m.idx).setBuffer(buffer));
  if (m.col) prim.setAttribute('COLOR_0', doc.createAccessor().setType('VEC3').setArray(m.col).setBuffer(buffer));
  scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
};
add('heart', heart);
add('coronaries', cor);
add('cardiacVeins', cv);
await io.write('public/models/chest.glb', doc);
console.log('Įrašyta: public/models/chest.glb');
