import { mergeStatic } from './merge';
import { STEEL, STEEL_DARK } from './materials';
import * as THREE from 'three';
import type { ToolId } from '../game/data';

/**
 * Instrumentų modeliai iš paprastų formų (laikini, žr. ASSETS.md), be gamintojų logotipų.
 * Kiekvieno modelio galiukas yra (0, 0, 0), rankena kyla +y kryptimi, darbinė dalis –z.
 * Matmenys metrais.
 */
const steel = STEEL; // T27: bendras plieno rinkinys

/** Plokščia išspausta forma iš kontūro (x, y taškai metrais), storis d. */
function plate(pts: [number, number][], d: number, m: THREE.Material): THREE.Mesh {
  const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: true, bevelThickness: d * 0.3, bevelSize: d * 0.3, bevelSegments: 2, curveSegments: 6 });
  g.translate(0, 0, -d / 2);
  return new THREE.Mesh(g, m);
}
const darkSteel = STEEL_DARK;
const plastic = new THREE.MeshStandardMaterial({ color: 0x2a6a9a, roughness: 0.5 });
const white = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.95 });
// Lateksinė pirštinė: šviesiai gelsva, pusiau matinė, plonas blizgus sluoksnis
const glove = new THREE.MeshPhysicalMaterial({ color: 0xd9c49e, roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.35, sheen: 0.5, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xf3e4c4) });
const gold = new THREE.MeshStandardMaterial({ color: 0xd6b25a, metalness: 1, roughness: 0.25 });

/**
 * Kraujas ant pirštinių (T25.2): dėmės ir lašeliai daugėja, kai rankos būna žaizdoje.
 * Tekstūra perpiešiama tik pasikeitus lygiui (5 laipteliai), ne kas kadrą.
 */
let gloveStep = -1;
let gloveCanvas: HTMLCanvasElement | null = null;
export function setGloveBlood(level: number): void {
  const step = Math.max(0, Math.min(4, Math.round(level * 4)));
  if (step === gloveStep || typeof document === 'undefined') return;
  gloveStep = step;
  if (!gloveCanvas) {
    gloveCanvas = document.createElement('canvas');
    gloveCanvas.width = gloveCanvas.height = 128;
  }
  const g = gloveCanvas.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 128, 128);
  let sd = 12345;
  const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  // Dėmės: netaisyklingos (kelios persidengiančios elipsės ir nutekėjimas), tamsiai raudonos; pirštų galai – pirmiausia
  for (let i = 0; i < step * 6; i++) {
    const cx = rnd() * 128, cy = rnd() < 0.6 ? rnd() * 50 : rnd() * 128;
    const R = 2 + rnd() * (3 + step * 1.5);
    const red = 70 + Math.round(rnd() * 50);
    for (let k = 0; k < 5; k++) {
      g.fillStyle = `rgba(${red},${Math.round(rnd() * 6)},${Math.round(rnd() * 6)},${0.5 + rnd() * 0.4})`;
      g.beginPath();
      g.ellipse(cx + (rnd() - 0.5) * R * 1.6, cy + (rnd() - 0.5) * R, R * (0.3 + rnd() * 0.6), R * (0.2 + rnd() * 0.4), rnd() * 3, 0, Math.PI * 2);
      g.fill();
    }
    // Nutekėjimas žemyn (UV v kryptimi)
    g.strokeStyle = `rgba(${red},0,0,0.6)`;
    g.lineWidth = 0.8 + rnd() * 1.5;
    g.beginPath();
    g.moveTo(cx, cy);
    g.quadraticCurveTo(cx + (rnd() - 0.5) * 6, cy + R * 2, cx + (rnd() - 0.5) * 4, cy + R * (2 + rnd() * 3));
    g.stroke();
  }
  // Smulkūs lašeliai
  for (let i = 0; i < step * 20; i++) {
    g.fillStyle = `rgba(${80 + Math.round(rnd() * 40)},0,0,${0.5 + rnd() * 0.4})`;
    g.beginPath();
    g.arc(rnd() * 128, rnd() * 128, 0.6 + rnd() * 1.2, 0, Math.PI * 2);
    g.fill();
  }
  if (!glove.map) {
    const t = new THREE.CanvasTexture(gloveCanvas);
    t.colorSpace = THREE.SRGBColorSpace;
    glove.map = t;
    glove.needsUpdate = true;
  } else glove.map.needsUpdate = true;
}

function box(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  o.position.set(x, y, z);
  o.rotation.set(rx, ry, rz);
  return o;
}
function cyl(r1: number, r2: number, h: number, m: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, 12), m);
  o.position.set(x, y, z);
  o.rotation.set(rx, ry, rz);
  return o;
}
function ring(r: number, m: THREE.Material, x: number, y: number) {
  const o = new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.22, 8, 20), m);
  o.position.set(x, y, 0);
  return o;
}

/** Žirklių tipo instrumentas (žirklės, spaustukai, adatkotis): dvi šakos ir žiedai. */
function scissorType(jaw: number, jawW: number, curved: number, m = steel): THREE.Group {
  const g = new THREE.Group();
  const shaft = 0.09;
  for (const s of [-1, 1]) {
    // Šaka: plona, platėjanti link sraigto, išlenkta link galo
    const arm = plate([[s * 0.0015, jaw], [s * 0.0045, jaw], [s * 0.017, jaw + shaft], [s * 0.012, jaw + shaft]], 0.0025, m);
    const tipX = Math.sin(curved) * jaw * 0.6;
    const jw = plate([[0, jaw], [s * jawW, jaw], [s * jawW * 0.5 + tipX, 0.0], [tipX, 0.0]], 0.0025, m);
    jw.position.z = s * 0.0013;
    g.add(arm, jw, ring(0.0095, m, s * 0.017, jaw + shaft + 0.009));
  }
  g.add(cyl(0.0035, 0.0035, 0.006, darkSteel, 0, jaw, 0, Math.PI / 2));
  return g;
}

export function buildInstrument(id: ToolId): THREE.Group {
  let g: THREE.Group;
  switch (id) {
    case 'scalpel': {
      g = new THREE.Group();
      // Rankena nr. 3 su grioveliais ir pilvoti ašmenys nr. 10
      // T30: rankena nr. 3 – siaurėja link ašmenų, apvalinti kraštai, rifliuota rankenos dalis, ašmenų griovelis
      const hs = new THREE.Shape();
      hs.moveTo(-0.0032, 0.03);
      hs.lineTo(0.0032, 0.03);
      hs.bezierCurveTo(0.0045, 0.06, 0.0052, 0.1, 0.005, 0.135);
      hs.quadraticCurveTo(0.0048, 0.15, 0, 0.152);
      hs.quadraticCurveTo(-0.0048, 0.15, -0.005, 0.135);
      hs.bezierCurveTo(-0.0052, 0.1, -0.0045, 0.06, -0.0032, 0.03);
      const hg = new THREE.ExtrudeGeometry(hs, { depth: 0.0024, bevelEnabled: true, bevelThickness: 0.0007, bevelSize: 0.0009, bevelSegments: 2, curveSegments: 6 });
      hg.translate(0, 0, -0.0012);
      g.add(new THREE.Mesh(hg, steel));
      // Rifliavimas: smulkūs skersiniai grioveliai abiejose pusėse
      for (let i = 0; i < 9; i++) for (const z of [-0.0021, 0.0021]) g.add(box(0.0086, 0.0009, 0.0006, darkSteel, 0, 0.088 + i * 0.0045, z));
      // Ašmenų laikiklio griovelis
      g.add(box(0.0012, 0.012, 0.0028, darkSteel, 0, 0.036, 0));
      // Ašmenys nr. 10: pilvotas pjaunamasis kraštas, tiesi nugarėlė, anga laikikliui
      const bs = new THREE.Shape();
      bs.moveTo(-0.0035, 0.033);
      bs.lineTo(-0.0035, 0.012);
      bs.quadraticCurveTo(-0.0035, 0.002, 0.0005, -0.001);
      bs.quadraticCurveTo(0.0075, 0.004, 0.0068, 0.018);
      bs.lineTo(0.0042, 0.033);
      bs.closePath();
      const hole = new THREE.Path();
      hole.moveTo(-0.0008, 0.03); hole.lineTo(0.0008, 0.03); hole.lineTo(0.0008, 0.02); hole.lineTo(-0.0008, 0.02); hole.closePath();
      bs.holes.push(hole);
      const bg = new THREE.ExtrudeGeometry(bs, { depth: 0.0003, bevelEnabled: true, bevelThickness: 0.00015, bevelSize: 0.0006, bevelSegments: 1, curveSegments: 6 });
      bg.translate(0, 0, -0.00015);
      g.add(new THREE.Mesh(bg, steel));
      break;
    }
    case 'scissors': g = scissorType(0.035, 0.005, 0.15); break;
    case 'forceps': {
      g = new THREE.Group();
      for (const s of [-1, 1]) g.add(box(0.005, 0.14, 0.002, steel, s * 0.004, 0.07, 0, 0, 0, -s * 0.05));
      g.add(box(0.012, 0.008, 0.004, darkSteel, 0, 0.14, 0));
      break;
    }
    case 'kelly': g = scissorType(0.03, 0.004, 0.08); g.add(box(0.012, 0.004, 0.004, darkSteel, 0, 0.12, 0)); break;
    case 'vascular': g = scissorType(0.045, 0.005, 0.5, steel); break;
    case 'needle': {
      g = scissorType(0.015, 0.007, 0, steel);
      const n = new THREE.Mesh(new THREE.TorusGeometry(0.008, 0.0008, 6, 16, Math.PI), gold);
      n.position.set(0.004, 0.003, 0);
      n.rotation.z = Math.PI / 2;
      g.add(n);
      break;
    }
    case 'cautery':
      g = new THREE.Group();
      g.add(cyl(0.006, 0.007, 0.13, plastic, 0, 0.08, 0), cyl(0.001, 0.002, 0.02, steel, 0, 0.007, 0), box(0.005, 0.012, 0.004, new THREE.MeshStandardMaterial({ color: 0xffd020 }), 0, 0.09, 0.006));
      break;
    case 'suction': {
      g = new THREE.Group();
      g.add(cyl(0.003, 0.004, 0.06, new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.1, transparent: true, opacity: 0.6 }), 0, 0.03, 0));
      g.add(cyl(0.006, 0.006, 0.12, new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.1, transparent: true, opacity: 0.6 }), 0.02, 0.11, 0, 0, 0, -0.35));
      break;
    }
    case 'sponges': {
      g = new THREE.Group();
      g.add(box(0.08, 0.012, 0.06, white, 0, 0.006, 0), box(0.06, 0.002, 0.004, new THREE.MeshStandardMaterial({ color: 0x2060ff }), 0, 0.013, 0.02));
      break;
    }
    case 'retractor': {
      g = new THREE.Group();
      g.add(box(0.12, 0.006, 0.006, steel, 0, 0.04, 0), box(0.006, 0.04, 0.02, steel, -0.06, 0.02, 0), box(0.006, 0.04, 0.02, steel, 0.06, 0.02, 0));
      break;
    }
    case 'stapler': {
      g = new THREE.Group();
      g.add(box(0.03, 0.05, 0.02, new THREE.MeshStandardMaterial({ color: 0xe8e8e8, roughness: 0.4 }), 0, 0.03, 0), box(0.02, 0.07, 0.015, plastic, 0, 0.08, 0.01, 0.4), box(0.012, 0.004, 0.006, steel, 0, 0.003, 0));
      break;
    }
    case 'balloon': {
      g = new THREE.Group();
      g.add(cyl(0.002, 0.002, 0.15, new THREE.MeshStandardMaterial({ color: 0xd8c070, roughness: 0.4 }), 0, 0.075, 0));
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.008, 12, 8), new THREE.MeshPhysicalMaterial({ color: 0xf0e090, roughness: 0.2, transparent: true, opacity: 0.8 }));
      b.scale.set(1, 2, 1);
      b.position.y = 0.012;
      g.add(b);
      break;
    }
    case 'shunt': {
      // T34: laikinas šuntas – skaidrus plastikinis vamzdelis, suimtas pincetu
      g = new THREE.Group();
      g.add(cyl(0.0045, 0.0045, 0.07, new THREE.MeshPhysicalMaterial({ color: 0xe6f0f2, roughness: 0.1, transparent: true, opacity: 0.75 }), 0, 0.035, 0));
      g.add(cyl(0.0012, 0.0012, 0.09, steel, 0.006, 0.07, 0));
      break;
    }
    case 'hands':
    default: {
      // T30: ranka chirurginėje pirštinėje – suplotas delnas, pirštai iš dviejų dalių (sulenkti per krumplius),
      // nykštys į šoną, rankogalis ties riešu
      g = new THREE.Group();
      const palm = new THREE.Mesh(new THREE.CapsuleGeometry(0.024, 0.038, 4, 12), glove);
      palm.scale.set(1.05, 1, 0.42);
      palm.position.y = 0.045;
      g.add(palm);
      const lens = [0.026, 0.03, 0.028, 0.022];
      for (let i = 0; i < 4; i++) {
        const x = -0.0155 + i * 0.0103;
        const base = new THREE.Group();
        base.position.set(x, 0.022, 0);
        base.rotation.x = 0.25;
        const p1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.0055, lens[i]! * 0.5, 3, 8), glove);
        p1.position.y = -lens[i]! * 0.3;
        const tip = new THREE.Group();
        tip.position.y = -lens[i]! * 0.55;
        tip.rotation.x = 0.45;
        const p2 = new THREE.Mesh(new THREE.CapsuleGeometry(0.005, lens[i]! * 0.42, 3, 8), glove);
        p2.position.y = -lens[i]! * 0.25;
        tip.add(p2);
        base.add(p1, tip);
        g.add(base);
      }
      const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.0065, 0.026, 3, 8), glove);
      thumb.position.set(0.026, 0.04, 0.006);
      thumb.rotation.set(0.3, 0, 0.75);
      g.add(thumb);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.024, 0.03, 18, 1, true), glove);
      cuff.scale.set(1, 1, 0.55);
      cuff.position.y = 0.085;
      g.add(cuff);
      break;
    }
  }
  // T30: daug dalių turintys modeliai (skalpelis, pirštinės) – po vieną tinklelį medžiagai (mažiau piešimo komandų)
  if (id === 'scalpel' || id === 'hands') g = mergeStatic(g);
  g.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  });
  return g;
}
