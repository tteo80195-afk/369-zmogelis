import * as THREE from 'three';
import type { ToolId } from '../game/data';

/**
 * Instrumentų modeliai iš paprastų formų (laikini, žr. ASSETS.md), be gamintojų logotipų.
 * Kiekvieno modelio galiukas yra (0, 0, 0), rankena kyla +y kryptimi, darbinė dalis –z.
 * Matmenys metrais.
 */
const steel = new THREE.MeshStandardMaterial({ color: 0xb8c0c6, metalness: 1, roughness: 0.22 });

/** Plokščia išspausta forma iš kontūro (x, y taškai metrais), storis d. */
function plate(pts: [number, number][], d: number, m: THREE.Material): THREE.Mesh {
  const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: true, bevelThickness: d * 0.3, bevelSize: d * 0.3, bevelSegments: 2, curveSegments: 6 });
  g.translate(0, 0, -d / 2);
  return new THREE.Mesh(g, m);
}
const darkSteel = new THREE.MeshStandardMaterial({ color: 0x8a9298, metalness: 1, roughness: 0.3 });
const plastic = new THREE.MeshStandardMaterial({ color: 0x2a6a9a, roughness: 0.5 });
const white = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.95 });
const glove = new THREE.MeshPhysicalMaterial({ color: 0xdcc59a, roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.3, sheen: 0.4, sheenColor: new THREE.Color(0xfff0d0) });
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
      g.add(plate([[-0.0045, 0.03], [0.0045, 0.03], [0.005, 0.15], [-0.005, 0.15]], 0.003, steel));
      for (let i = 0; i < 5; i++) g.add(box(0.008, 0.0012, 0.0036, darkSteel, 0, 0.1 + i * 0.008, 0));
      const blade = plate([[0.004, 0.032], [0.004, 0.012], [0.002, 0.003], [-0.002, 0.0], [-0.006, 0.006], [-0.007, 0.016], [-0.004, 0.032]], 0.0006, new THREE.MeshStandardMaterial({ color: 0xe8ecef, metalness: 1, roughness: 0.08 }));
      g.add(blade);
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
      g.add(cyl(0.003, 0.004, 0.06, new THREE.MeshPhysicalMaterial({ color: 0xffffff, transmission: 0.7, roughness: 0.1, transparent: true, opacity: 0.6 }), 0, 0.03, 0));
      g.add(cyl(0.006, 0.006, 0.12, new THREE.MeshPhysicalMaterial({ color: 0xffffff, transmission: 0.7, roughness: 0.1, transparent: true, opacity: 0.6 }), 0.02, 0.11, 0, 0, 0, -0.35));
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
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.008, 12, 8), new THREE.MeshPhysicalMaterial({ color: 0xf0e090, transmission: 0.4, roughness: 0.2, transparent: true, opacity: 0.8 }));
      b.scale.set(1, 2, 1);
      b.position.y = 0.012;
      g.add(b);
      break;
    }
    case 'hands':
    default: {
      g = new THREE.Group();
      const palm = new THREE.Mesh(new THREE.CapsuleGeometry(0.025, 0.04, 4, 12), glove);
      palm.scale.set(1, 1, 0.45);
      palm.position.y = 0.04;
      g.add(palm);
      for (let i = 0; i < 4; i++) {
        const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.006, 0.03, 4, 8), glove);
        f.position.set(-0.015 + i * 0.01, 0.0, 0);
        g.add(f);
      }
      break;
    }
  }
  g.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  });
  return g;
}
