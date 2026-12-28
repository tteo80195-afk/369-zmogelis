import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GAUZE, GAUZE_ROLL, HANDLE, STEEL, STEEL_SATIN, weave } from './materials';

/**
 * T27: tikresni daiktai lauke – peilis, marlės ritinėliai, servetėlės, Balfour skėtiklis.
 * Visi iš bendro medžiagų rinkinio (materials.ts), maži tinkleliai, vienas piešimo kvietimas daiktui (sujungta geometrija).
 */

/** Geometrijos be indeksų / su indeksais suvienodinamos ir sujungiamos (tik pozicija, normalė, uv). */
function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const norm = parts.map((g) => {
    const n = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k);
    if (!n.attributes.uv) n.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((n.attributes.position!.count) * 2), 2));
    return n;
  });
  const g = mergeGeometries(norm, false)!;
  g.computeBoundingSphere();
  return g;
}

/** Plokštuma XY ištempta Z kryptimi ir sucentruota. */
function extrude(shape: THREE.Shape, depth: number, bevel: number, segs = 2): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel * 0.6, bevelSize: bevel, bevelSegments: segs, curveSegments: 10 });
  g.translate(0, 0, -depth / 2);
  return g;
}

/**
 * Peilis (virtuvinis / medžioklės): ašmenys su nugarėle ir galąstu kraštu, plieninis antdėklas su kniedėmis,
 * tamsi rankena. Vietinė ašis: +y – rankenos pusė, ašmenys žemyn (−y), smaigalys ties y = −0,125.
 * Vaikų tvarka svarbi parinkimui: [0] rankena, [1] antdėklas, [2] ašmenys.
 */
export function buildKnife(): THREE.Group {
  const g = new THREE.Group();
  // Rankena: šiek tiek išlenkta, platėja link galo, apvalinti kraštai
  const hs = new THREE.Shape();
  hs.moveTo(-0.0105, 0.012);
  hs.bezierCurveTo(-0.0125, 0.05, -0.0105, 0.09, -0.0135, 0.118);
  hs.quadraticCurveTo(-0.012, 0.13, 0.0, 0.13);
  hs.quadraticCurveTo(0.013, 0.13, 0.0135, 0.116);
  hs.bezierCurveTo(0.011, 0.085, 0.0125, 0.045, 0.0105, 0.012);
  hs.closePath();
  const handle = new THREE.Mesh(extrude(hs, 0.012, 0.0035, 3), HANDLE);
  handle.castShadow = true;
  // Antdėklas + kniedės + galo dangtelis (plienas, viena geometrija)
  const bs = new THREE.Shape();
  bs.moveTo(-0.0135, -0.002); bs.lineTo(0.0135, -0.002); bs.lineTo(0.012, 0.013); bs.lineTo(-0.012, 0.013); bs.closePath();
  const bolsterParts: THREE.BufferGeometry[] = [extrude(bs, 0.014, 0.0015)];
  for (const y of [0.045, 0.088]) {
    const rv = new THREE.CylinderGeometry(0.0022, 0.0022, 0.0205, 10);
    rv.rotateX(Math.PI / 2);
    rv.translate(0, y, 0);
    bolsterParts.push(rv);
  }
  const cap = new THREE.CylinderGeometry(0.004, 0.0045, 0.004, 12);
  cap.translate(0, 0.131, 0);
  bolsterParts.push(cap);
  const guard = new THREE.Mesh(merge(bolsterParts), STEEL);
  guard.castShadow = true;
  // Ašmenys: tiesi nugarėlė, smaigalys, pagaląstas kraštas (nuožula)
  const ss = new THREE.Shape();
  ss.moveTo(-0.0095, -0.001);
  ss.lineTo(-0.0095, -0.085);
  ss.quadraticCurveTo(-0.0095, -0.112, 0.003, -0.125);
  ss.quadraticCurveTo(0.0125, -0.1, 0.0125, -0.06);
  ss.lineTo(0.0125, -0.001);
  ss.closePath();
  const blade = new THREE.Mesh(extrude(ss, 0.0012, 0.0011, 1), STEEL);
  blade.castShadow = true;
  g.add(handle, guard, blade);
  return g;
}

/**
 * Peilio tvirtinimas: du suvynioti marlės ritinėliai abipus peilio ir du pleistro juostelės per juos.
 * Vietinė plokštuma XY – odos plokštuma, +z – iš kūno (išilgai peilio rankenos).
 */
export function buildGauzeFix(): THREE.Group {
  const g = new THREE.Group();
  const rolls: THREE.BufferGeometry[] = [];
  for (const sy of [-1, 1]) {
    // Minkštas ritinėlis: šiek tiek suspaustas (prispaustas pleistru), nelygus paviršius
    const roll = new THREE.CylinderGeometry(0.0085, 0.0085, 0.05, 16, 4);
    const p = roll.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const a = Math.atan2(z, x);
      const lump = 1 + 0.06 * Math.sin(a * 5 + y * 140 + sy) + 0.04 * Math.sin(y * 260 + a * 3);
      const squash = 0.78; // suspausta žemyn (z – vėliau statmenai odai)
      p.setXYZ(i, x * lump, y * (1 - 0.04 * Math.abs(Math.sin(a))), z * lump * squash);
    }
    roll.computeVertexNormals();
    roll.rotateZ(Math.PI / 2); // ašis – x; suplota z kryptimi (statmenai odai)
    roll.translate(0, sy * 0.02, 0.0068);
    rolls.push(roll);
  }
  const rm = new THREE.Mesh(merge(rolls), GAUZE_ROLL);
  // Pleistro juostelės per ritinėlius: išlinkusios pagal jų formą
  const tapes: THREE.BufferGeometry[] = [];
  for (const sx of [-1, 1]) {
    const tape = new THREE.PlaneGeometry(0.01, 0.075, 1, 12);
    const tp = tape.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < tp.count; i++) {
      const y = tp.getY(i);
      const over = Math.max(0, 1 - ((Math.abs(y) - 0.02) / 0.0085) ** 2);
      tp.setZ(i, 0.0005 + (Math.abs(y) < 0.02 + 0.0085 ? Math.sqrt(over) * 0.0135 : 0) + (Math.abs(y) < 0.02 - 0.0085 ? 0.0135 : 0));
    }
    tape.computeVertexNormals();
    tape.translate(sx * 0.014, 0, 0);
    tapes.push(tape);
  }
  const tm = new THREE.Mesh(merge(tapes), GAUZE);
  for (const m of [rm, tm]) { m.castShadow = true; m.receiveShadow = true; }
  g.add(rm, tm);
  return g;
}

/** Servetėlė: sulankstyta, susiraukšlėjusi (viršūnių poslinkis), apie 5,6 × 4,6 cm. */
export function spongeGeometry(seed = 3): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(0.056, 0.005, 0.046, 18, 1, 16);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), z = p.getZ(i);
    const y = p.getY(i);
    // Netaisyklingas kraštas: kraštinės viršūnės pastumiamos pagal kampą
    const a = Math.atan2(z, x);
    const edge = Math.max(Math.abs(x) / 0.028, Math.abs(z) / 0.023);
    const k = 1 + 0.12 * Math.sin(a * 5 + seed) * edge ** 4;
    x *= k; z *= k;
    const r2 = (x / 0.028) ** 2 + (z / 0.023) ** 2;
    const dome = Math.max(0, 1 - r2) * 0.006;
    const wr = Math.sin(x * 190 + seed) * Math.cos(z * 150 - seed * 0.7) * 0.0022 + Math.sin((x - z) * 380 + seed * 2) * 0.0008;
    // Užlenkti kampai
    const corner = Math.max(0, Math.abs(x) / 0.028 + Math.abs(z) / 0.023 - 1.4) * 0.012 * (Math.sin(seed * 3 + a * 2) > 0 ? 1 : -0.4);
    p.setXYZ(i, x, y + dome + wr + corner, z);
  }
  g.computeVertexNormals();
  return g;
}

let spongeTex: THREE.Texture | null | undefined;
/** Servetėlės medžiaga: audinio raštas ir rentgeno juostelė (kiekvienai servetėlei atskira kopija – prisigeria atskirai). */
export function spongeMaterial(): THREE.MeshStandardMaterial {
  if (spongeTex === undefined) spongeTex = weave(128, 22, true);
  return new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, map: spongeTex ?? null });
}

/**
 * Balfour pilvo skėtiklis: stačiakampis rėmas, dvi šoninės vielinės (langelinės) mentės, įstatytos į žaizdos kraštus,
 * ir lenkta vidurinė mentė viršutiniame žaizdos krašte; sparnuotos veržlės ant stovų. Viskas – viena geometrija, plienas.
 */
export function buildBalfour(z0: number, z1: number, halfW: number, yTop: number): THREE.Group {
  const parts: THREE.BufferGeometry[] = [];
  const zc = (z0 + z1) / 2, frameX = halfW + 0.04, zA = z0 - 0.015, zB = z1 + 0.03;
  const bar = (a: THREE.Vector3, b: THREE.Vector3, r: number) => {
    const d = b.clone().sub(a);
    const c = new THREE.CylinderGeometry(r, r, d.length(), 10);
    c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
    c.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    parts.push(c);
  };
  // Rėmas: dvi išilginės juostos ir skersinė kojų pusėje (plokščios juostos – plonas stačiakampis)
  for (const sx of [-1, 1]) {
    const rail = new THREE.BoxGeometry(0.008, 0.005, zB - zA);
    rail.translate(sx * frameX, yTop, (zA + zB) / 2);
    parts.push(rail);
  }
  const cross = new THREE.BoxGeometry(frameX * 2 + 0.008, 0.005, 0.01);
  cross.translate(0, yTop, zB);
  parts.push(cross);
  // Šoninės mentės: vielos kilpa nuo rėmo žemyn į žaizdą ir atgal (langelinė mentė)
  for (const sx of [-1, 1]) {
    const pts: THREE.Vector3[] = [];
    const L = 0.07;
    for (const [t, side] of [[0, -1], [1, 1]] as const) {
      const zz = zc + side * L / 2;
      const seq = [
        new THREE.Vector3(sx * (frameX - 0.008), yTop - 0.004, zz),
        new THREE.Vector3(sx * (halfW + 0.006), yTop - 0.012, zz),
        new THREE.Vector3(sx * (halfW - 0.004), yTop - 0.05, zz),
        new THREE.Vector3(sx * (halfW - 0.016), yTop - 0.072, zz),
      ];
      if (t === 0) pts.push(...seq);
      else pts.push(...seq.reverse());
    }
    const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
    parts.push(new THREE.TubeGeometry(curve, 48, 0.0024, 6, true));
    // Skersinė viela mentės apačioje ir stovas su sparnuota veržle
    bar(new THREE.Vector3(sx * (halfW - 0.012), yTop - 0.065, zc - L / 2), new THREE.Vector3(sx * (halfW - 0.012), yTop - 0.065, zc + L / 2), 0.0022);
    const post = new THREE.CylinderGeometry(0.0035, 0.0035, 0.02, 10);
    post.translate(sx * frameX, yTop + 0.008, zc);
    parts.push(post);
    const nut = new THREE.BoxGeometry(0.022, 0.004, 0.006);
    nut.translate(sx * frameX, yTop + 0.017, zc);
    parts.push(nut);
  }
  // Vidurinė mentė: lenkta plokštė žaizdos viršutiniame krašte (kepenims atitraukti)
  const blade = new THREE.BoxGeometry(0.055, 0.0025, 0.06, 10, 1, 14);
  const bp = blade.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < bp.count; i++) {
    const v = (bp.getZ(i) + 0.03) / 0.06; // 0 – prie rėmo, 1 – žaizdos gilumoje
    const x = bp.getX(i);
    // Užsikabina už žaizdos krašto (trumpa lūpa) ir leidžiasi beveik statmenai į žaizdą; skersai – lovelis
    const lip = Math.min(1, v / 0.25);
    const yy = yTop - 0.004 - lip * lip * 0.012 - Math.max(0, v - 0.25) * 0.075 + bp.getY(i) + (x / 0.0275) ** 2 * 0.006;
    const zz = zA + 0.004 + lip * 0.018 + Math.max(0, v - 0.25) * 0.012;
    bp.setXYZ(i, x * (1 - 0.15 * v), yy, zz);
  }
  blade.computeVertexNormals();
  bar(new THREE.Vector3(0, yTop, zA + 0.005), new THREE.Vector3(0, yTop, zA - 0.01), 0.004);
  const m = new THREE.Mesh(merge(parts), STEEL);
  m.castShadow = true;
  // T30: didelė mentės plokštuma – satininis (matinis) plienas, kad neakintų
  const bm = new THREE.Mesh(blade, STEEL_SATIN);
  bm.castShadow = true;
  const g = new THREE.Group();
  g.add(m, bm);
  return g;
}

/**
 * Krūtinkaulio skėtiklis (Finochietto tipo): dvi lenktos mentės su lūpa, kuri užsikabina už krūtinkaulio krašto,
 * rankos iki dantyto skersinio galvos pusėje ir rankenėlė. Viena geometrija, plienas.
 * zc – žaizdos vidurys, yBlade – mentės viršus, zBar ir yBar – skersinio vieta.
 */
export function buildSternal(zc: number, yBlade: number, zBar: number, yBar: number): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  const len = 0.085;
  for (const sx of [-1, 1]) {
    // Mentė: lenkta plokštė (skerspjūvis – „C“ forma: lūpa ant krūtinkaulio, žemyn, kojelė po juo)
    const b = new THREE.BoxGeometry(0.003, 0.034, len, 1, 10, 8);
    const bp = b.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < bp.count; i++) {
      const t = (bp.getY(i) + 0.017) / 0.034; // 0 apačia, 1 viršus
      const curl = Math.sin(t * Math.PI) * 0.006 + (t > 0.85 ? (t - 0.85) * 0.09 : 0);
      bp.setXYZ(i, sx * (0.058 + curl) + bp.getX(i), yBlade - 0.03 + t * 0.034, zc + bp.getZ(i) * (1 - 0.15 * (1 - t)));
    }
    b.computeVertexNormals();
    parts.push(b);
    // Ranka nuo mentės iki skersinio
    const armLen = zc - len / 2 - zBar;
    const arm = new THREE.BoxGeometry(0.007, 0.005, armLen);
    arm.translate(sx * 0.062, yBar, zBar + armLen / 2);
    parts.push(arm);
    const knee = new THREE.BoxGeometry(0.007, yBar - yBlade + 0.006, 0.008);
    knee.translate(sx * 0.062, (yBar + yBlade) / 2, zc - len / 2 + 0.003);
    parts.push(knee);
  }
  // Dantytas skersinis
  const bar = new THREE.BoxGeometry(0.17, 0.006, 0.01);
  bar.translate(0.025, yBar, zBar);
  parts.push(bar);
  for (let i = 0; i < 22; i++) {
    const tooth = new THREE.BoxGeometry(0.0025, 0.003, 0.004);
    tooth.translate(-0.055 + i * 0.0075, yBar + 0.0035, zBar + 0.003);
    parts.push(tooth);
  }
  // Rankenėlė (sukama krumpliaračiui)
  const shaft = new THREE.CylinderGeometry(0.003, 0.003, 0.02, 8);
  shaft.translate(0.1, yBar + 0.012, zBar);
  parts.push(shaft);
  const handle = new THREE.BoxGeometry(0.03, 0.006, 0.008);
  handle.translate(0.112, yBar + 0.023, zBar);
  parts.push(handle);
  const m = new THREE.Mesh(merge(parts), STEEL);
  m.castShadow = true;
  return m;
}
