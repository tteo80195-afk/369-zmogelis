import * as THREE from 'three';
import type { ToolId } from '../game/data';

/**
 * Instrumentų modeliai iš paprastų formų (laikini, žr. ASSETS.md), be gamintojų logotipų.
 * Kiekvieno modelio galiukas yra (0, 0, 0), rankena kyla +y kryptimi, darbinė dalis –z.
 * Matmenys metrais.
 */
const steel = new THREE.MeshStandardMaterial({ color: 0xd4dade, metalness: 1, roughness: 0.16 });
const darkSteel = new THREE.MeshStandardMaterial({ color: 0x8a9298, metalness: 1, roughness: 0.3 });
const plastic = new THREE.MeshStandardMaterial({ color: 0x2a6a9a, roughness: 0.5 });
const white = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.95 });
const glove = new THREE.MeshStandardMaterial({ color: 0xe6d6b0, roughness: 0.55 });
const gold = new THREE.MeshStandardMaterial({ color: 0xd6b25a, metalness: 1, roughness: 0.25 });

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
  const shaft = 0.1;
  for (const s of [-1, 1]) {
    const arm = box(0.005, shaft, 0.004, m, s * 0.006, jaw + shaft / 2, 0, 0, 0, -s * 0.06);
    const j = box(jawW, jaw, 0.004, m, s * 0.0015, jaw / 2, 0, 0, 0, s * 0.03 + curved);
    g.add(arm, j, ring(0.011, m, s * 0.016, jaw + shaft + 0.008));
  }
  g.add(cyl(0.004, 0.004, 0.006, darkSteel, 0, jaw, 0, Math.PI / 2));
  return g;
}

export function buildInstrument(id: ToolId): THREE.Group {
  let g: THREE.Group;
  switch (id) {
    case 'scalpel': {
      g = new THREE.Group();
      g.add(box(0.008, 0.11, 0.003, steel, 0, 0.085, 0));
      const blade = new THREE.Mesh(new THREE.CircleGeometry(0.018, 16, 0, Math.PI), steel);
      blade.rotation.z = Math.PI / 2;
      blade.scale.set(0.5, 1, 1);
      blade.position.set(0, 0.018, 0);
      g.add(blade, box(0.003, 0.03, 0.002, steel, 0.003, 0.015, 0));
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
