import * as THREE from 'three';
import { buildInstrument } from './instruments';
import type { ToolId } from '../game/data';

/**
 * Operacinės aplinka (T25.4): 4 skirtingos operacinės ir komanda aplink stalą.
 * Visos – savos procedūrinės formos (be išorinių modelių). Operacinė parenkama pagal partijos sėklą
 * prieš išankstinį šeiderių kompiliavimą, todėl jos pasirinkimas nestrigdo.
 */
export type RoomVariant = 'nauja' | 'sena' | 'palapine' | 'rajono';
export const ROOMS: RoomVariant[] = ['nauja', 'sena', 'palapine', 'rajono'];
export const ROOM_NAMES: Record<RoomVariant, string> = {
  nauja: 'nauja operacinė',
  sena: 'sena operacinė',
  palapine: 'lauko ligoninės palapinė',
  rajono: 'rajono ligoninės operacinė',
};

interface RoomStyle {
  floor: number;
  wall: number;
  tiles: boolean;
  lampKind: 'led' | 'round' | 'bulb';
  /** Operacinės lempos spalva ir stiprumas (OperatingScene pritaiko pagrindinei lempai). */
  lampColor: number;
  lampIntensity: number;
  fill: number;
  bg: number;
  /** Apklotų spalva (kiekvienoje operacinėje savi). */
  drape: number;
}

export const ROOM_STYLE: Record<RoomVariant, RoomStyle> = {
  nauja: { floor: 0x9aa4a8, wall: 0xd3dbde, tiles: false, lampKind: 'led', lampColor: 0xf4f8ff, lampIntensity: 12, fill: 0.5, bg: 0x1a2226, drape: 0x2c5f86 },
  sena: { floor: 0x2a3b3e, wall: 0x3c5a5a, tiles: true, lampKind: 'round', lampColor: 0xfff6e8, lampIntensity: 11, fill: 0.4, bg: 0x0a1014, drape: 0x1f5248 },
  palapine: { floor: 0x4a3e2e, wall: 0x5f6044, tiles: false, lampKind: 'bulb', lampColor: 0xffe2b8, lampIntensity: 10, fill: 0.25, bg: 0x0d0c08, drape: 0x4e5a3a },
  rajono: { floor: 0x6e6a5e, wall: 0x8fb2c4, tiles: true, lampKind: 'round', lampColor: 0xfff2dc, lampIntensity: 11, fill: 0.45, bg: 0x111a20, drape: 0x3f7a74 },
};

/** Operacinė pagal sėklą (tolygiai visos 4). */
export function roomForSeed(seed: number): RoomVariant {
  return ROOMS[Math.abs(Math.floor(seed)) % ROOMS.length]!;
}

function tileTexture(base: number): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const col = new THREE.Color(base);
  g.fillStyle = `#${col.getHexString()}`;
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = `#${col.clone().multiplyScalar(0.7).getHexString()}`;
  g.lineWidth = 2;
  for (let i = 0; i <= 128; i += 32) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 128); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(128, i); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(20, 6);
  return t;
}

/** Žmogaus siluetas chirurginiais drabužiais (kepurė, kaukė), sujungtas į dvi geometrijas. */
function person(scrub: THREE.Material, skin: THREE.Material, cap: THREE.Material, h = 1.75): THREE.Group {
  const g = new THREE.Group();
  const k = h / 1.75;
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.17 * k, 0.62 * k, 4, 12), scrub);
  body.position.y = 1.05 * k;
  const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * k, 0.12 * k, 0.75 * k, 10), scrub);
  legs.position.y = 0.38 * k;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.105 * k, 14, 10), skin);
  head.position.y = 1.58 * k;
  const capM = new THREE.Mesh(new THREE.SphereGeometry(0.112 * k, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), cap);
  capM.position.y = 1.6 * k;
  const mask = new THREE.Mesh(new THREE.BoxGeometry(0.15 * k, 0.08 * k, 0.05 * k), cap);
  mask.position.set(0, 1.55 * k, 0.09 * k);
  g.add(body, legs, head, capM, mask);
  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.05 * k, 0.42 * k, 4, 8), scrub);
    arm.position.set(sx * 0.21 * k, 1.12 * k, 0.12 * k);
    arm.rotation.x = -0.9;
    g.add(arm);
  }
  return g;
}

/** Operacinės aplinka: grindys, sienos, lempos, monitorius, anestezijos aparatas, stovai, komanda. */
export function buildRoom(steel: THREE.Material, variant: RoomVariant = 'sena'): THREE.Group {
  const st = ROOM_STYLE[variant];
  const g = new THREE.Group();
  g.name = `room-${variant}`;
  const floorMat = new THREE.MeshStandardMaterial({ color: st.floor, roughness: variant === 'palapine' ? 0.95 : 0.35, metalness: 0.0 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  g.add(floor);
  const wallTex = st.tiles ? tileTexture(st.wall) : null;
  const wallMat = new THREE.MeshStandardMaterial({ color: wallTex ? 0xffffff : st.wall, map: wallTex, roughness: variant === 'palapine' ? 1 : 0.8 });
  if (variant === 'palapine') {
    // Lauko palapinė: A formos brezentas nuo kraigo (2,9 m) iki žemės, galinė trikampė siena, kraigo ir šoniniai stulpai
    const canvasTex = (() => {
      if (typeof document === 'undefined') return null;
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const x = c.getContext('2d')!;
      x.fillStyle = '#5f6044';
      x.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 128; i += 2) { x.fillStyle = `rgba(0,0,0,${0.03 + (i % 6 === 0 ? 0.03 : 0)})`; x.fillRect(0, i, 128, 1); }
      x.fillStyle = 'rgba(30,28,18,0.35)';
      x.fillRect(0, 60, 128, 3); // siūlė
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(6, 3);
      return t;
    })();
    const canvas = new THREE.MeshStandardMaterial({ color: canvasTex ? 0xffffff : 0x5f6044, map: canvasTex, roughness: 1, side: THREE.DoubleSide });
    const ridge = 2.9, half = 2.7, len = 9;
    for (const sx of [-1, 1]) {
      const slope = new THREE.PlaneGeometry(Math.hypot(half, ridge), len, 1, 18);
      const pp = slope.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pp.count; i++) pp.setZ(i, Math.sin(pp.getY(i) * 2.2) * 0.04); // brezento įlinkimai tarp lankų
      // Plotis – x, ilgis – z (gulsčiai), tada pakreipiama nuo kraigo (x = 0) žemyn iki žemės (x = ±half)
      slope.rotateX(-Math.PI / 2);
      slope.rotateZ(-sx * Math.atan2(ridge, half));
      slope.computeVertexNormals();
      const m = new THREE.Mesh(slope, canvas);
      m.position.set(sx * half / 2, ridge / 2, 0);
      g.add(m);
    }
    const back = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-half, 0), new THREE.Vector2(half, 0), new THREE.Vector2(0, ridge)])), canvas);
    back.position.set(0, 0, -3);
    g.add(back);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a3a2a, roughness: 0.8 });
    const rp = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, len, 8), poleMat);
    rp.rotation.x = Math.PI / 2;
    rp.position.set(0, ridge - 0.05, 0);
    g.add(rp);
    for (const z of [-2.2, 2.2]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, ridge, 8), poleMat);
      pole.position.set(0, ridge / 2, z);
      g.add(pole);
    }
  } else {
    const wallH = 3.2;
    const back = new THREE.Mesh(new THREE.PlaneGeometry(10, wallH), wallMat);
    back.position.set(0, wallH / 2, -3);
    g.add(back);
    const left = back.clone();
    left.rotation.y = Math.PI / 2;
    left.position.set(-3, wallH / 2, 0);
    const right = back.clone();
    right.rotation.y = -Math.PI / 2;
    right.position.set(3, wallH / 2, 0);
    g.add(left, right);
  }

  // Operacinės lempos
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xe8ecee, roughness: 0.4, metalness: 0.2 });
  const glow = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: st.lampColor, emissiveIntensity: 2.2 });
  if (st.lampKind === 'bulb') {
    // Lauko lempa: kabanti ant laido, atvira lemputė su gaubtu
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.16, 20, 1, true), new THREE.MeshStandardMaterial({ color: 0x4a5040, roughness: 0.6, side: THREE.DoubleSide }));
    shade.position.set(0.15, 2.6, 0.25);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), glow);
    bulb.position.set(0.15, 2.52, 0.25);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.7, 6), new THREE.MeshStandardMaterial({ color: 0x111111 }));
    cord.position.set(0.15, 3.0, 0.25);
    g.add(shade, bulb, cord);
  } else {
    for (const [x, z] of [[0.15, 0.25], [-0.75, -0.7]] as const) {
      const head = st.lampKind === 'led'
        ? new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 0.42), lampMat)
        : new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.1, 32), lampMat);
      head.position.set(x, 2.75, z);
      head.rotation.x = 0.25;
      const lens = st.lampKind === 'led' ? new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.36), glow) : new THREE.Mesh(new THREE.CircleGeometry(0.28, 32), glow);
      lens.rotation.x = Math.PI / 2 + 0.25;
      lens.position.set(x, 2.71, z + 0.015);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.6, 8), lampMat);
      arm.position.set(x, 3.05, z);
      g.add(head, lens, arm);
    }
  }

  // Anestezijos aparatas ir monitorius prie galvūgalio
  const dark = new THREE.MeshStandardMaterial({ color: 0x2b3236, roughness: 0.6 });
  const machine = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.3, 0.5), new THREE.MeshStandardMaterial({ color: variant === 'palapine' ? 0x6a6e58 : 0xd9dfe2, roughness: 0.5 }));
  machine.position.set(-0.75, 0.65, -1.6);
  const screen = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.35, 0.05), dark);
  screen.position.set(-0.75, 1.55, -1.45);
  const screenGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.31), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  screenGlow.name = 'monitorScreen';
  screenGlow.position.set(-0.75, 1.55, -1.42);
  g.add(machine, screen, screenGlow);

  // Infuzijų stovas
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.9, 8), steel);
  pole.position.set(0.6, 0.95, -1.3);
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 0.03), new THREE.MeshPhysicalMaterial({ color: 0x880000, roughness: 0.2, transparent: true, opacity: 0.85 }));
  bag.position.set(0.66, 1.75, -1.3);
  g.add(pole, bag);

  // Instrumentų stalas su instrumentais
  const tray = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.02, 0.45), steel);
  tray.position.set(0.85, 1.0, 0.35);
  const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 8), steel);
  legs.position.set(0.85, 0.5, 0.35);
  g.add(tray, legs);
  const onTray: ToolId[] = ['scalpel', 'scissors', 'forceps', 'kelly', 'vascular', 'needle', 'cautery', 'suction', 'stapler', 'balloon'];
  onTray.forEach((id, i) => {
    const m = buildInstrument(id);
    m.rotation.set(-Math.PI / 2, 0, 0);
    m.position.set(0.56 + i * 0.062, 1.016, 0.48);
    g.add(m);
  });
  // Siurbimo talpa
  const canister = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.25, 16), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, transparent: true, opacity: 0.5 }));
  canister.position.set(-0.6, 0.6, 0.6);
  g.add(canister);

  // Komanda: anesteziologas galvūgalyje, instrumentuojanti slaugytoja prie stalo, asistentas priešais
  const scrubCol = variant === 'palapine' ? 0x55603e : variant === 'nauja' ? 0x2f5f8a : 0x3d7a6a;
  const scrub = new THREE.MeshStandardMaterial({ color: scrubCol, roughness: 0.9 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xc89a7c, roughness: 0.7 });
  const cap = new THREE.MeshStandardMaterial({ color: variant === 'palapine' ? 0x7a7a60 : 0x7fa6c8, roughness: 0.9 });
  const team: [number, number, number, number][] = [[-0.45, -1.35, 0.4, 1.72], [1.25, 0.55, -1.2, 1.66], [0.62, -0.25, -Math.PI / 2, 1.8]];
  for (const [x, z, ry, h] of team) {
    const p = person(scrub, skin, cap, h);
    p.position.set(x, 0, z);
    p.rotation.y = ry;
    g.add(p);
  }
  g.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.receiveShadow = true;
  });
  return g;
}
