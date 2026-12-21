import * as THREE from 'three';

/** Operacinės aplinka iš paprastų formų: grindys, sienos, lempos, monitorius, anestezijos aparatas, stovai. */
export function buildRoom(steel: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x2a3b3e, roughness: 0.35, metalness: 0.0 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  g.add(floor);
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x3c5a5a, roughness: 0.8 });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(10, 3.2), wallMat);
  back.position.set(0, 1.6, -3);
  g.add(back);
  const left = back.clone();
  left.rotation.y = Math.PI / 2;
  left.position.set(-3, 1.6, 0);
  const right = back.clone();
  right.rotation.y = -Math.PI / 2;
  right.position.set(3, 1.6, 0);
  g.add(left, right);

  // Operacinės lempos (dvi galvos ant lankstų)
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xe8ecee, roughness: 0.4, metalness: 0.2 });
  const glow = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4e0, emissiveIntensity: 2.2 });
  for (const [x, z] of [[0.15, 0.25], [-0.75, -0.7]] as const) {
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.1, 32), lampMat);
    head.position.set(x, 2.75, z);
    head.rotation.x = 0.25;
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.28, 32), glow);
    lens.rotation.x = Math.PI / 2 + 0.25;
    lens.position.set(x, 2.69, z + 0.015);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.6, 8), lampMat);
    arm.position.set(x, 3.05, z);
    g.add(head, lens, arm);
  }

  // Anestezijos aparatas ir monitorius prie galvūgalio
  const dark = new THREE.MeshStandardMaterial({ color: 0x2b3236, roughness: 0.6 });
  const machine = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.3, 0.5), new THREE.MeshStandardMaterial({ color: 0xd9dfe2, roughness: 0.5 }));
  machine.position.set(-0.75, 0.65, -1.6);
  const screen = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.35, 0.05), dark);
  screen.position.set(-0.75, 1.55, -1.45);
  const screenGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.31), new THREE.MeshBasicMaterial({ color: 0x0a2a1a }));
  screenGlow.position.set(-0.75, 1.55, -1.42);
  const trace = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.01), new THREE.MeshBasicMaterial({ color: 0x40ff80 }));
  trace.position.set(-0.75, 1.6, -1.415);
  const trace2 = trace.clone();
  (trace2.material as THREE.MeshBasicMaterial) = new THREE.MeshBasicMaterial({ color: 0xffd040 });
  trace2.position.y = 1.52;
  g.add(machine, screen, screenGlow, trace, trace2);

  // Infuzijų stovas
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.9, 8), steel);
  pole.position.set(0.6, 0.95, -1.3);
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 0.03), new THREE.MeshPhysicalMaterial({ color: 0x880000, roughness: 0.2, transmission: 0.3, transparent: true, opacity: 0.85 }));
  bag.position.set(0.66, 1.75, -1.3);
  g.add(pole, bag);

  // Instrumentų stalas su instrumentais
  const tray = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.02, 0.45), steel);
  tray.position.set(0.85, 1.0, 0.35);
  const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 8), steel);
  legs.position.set(0.85, 0.5, 0.35);
  g.add(tray, legs);
  for (let i = 0; i < 9; i++) {
    const inst = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.006, 0.16 + (i % 3) * 0.03), steel);
    inst.position.set(0.6 + i * 0.06, 1.014, 0.35);
    g.add(inst);
  }
  // Siurbimo talpa
  const canister = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.25, 16), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transmission: 0.8, roughness: 0.05, transparent: true, opacity: 0.5 }));
  canister.position.set(-0.6, 0.6, 0.6);
  g.add(canister);
  g.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.receiveShadow = true;
  });
  return g;
}
