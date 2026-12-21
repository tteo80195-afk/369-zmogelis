import * as THREE from 'three';

/**
 * Lengva minkšto audinio deformacija (ne fizikinis modelis): įdubos su Gauso nuokrypiu,
 * kurios spyruokliškai grįžta. Skaičiuojama tik kol yra aktyvių įdubų; buferiai sukuriami vieną kartą.
 */
interface Dent {
  p: THREE.Vector3;
  dir: THREE.Vector3;
  r: number;
  depth: number;
  target: number;
  persistent: boolean;
  age: number;
}

export class SoftDeformer {
  private readonly base: Float32Array;
  private readonly dents: Dent[] = [];
  private active = false;
  private readonly v = new THREE.Vector3();

  constructor(private readonly mesh: THREE.Mesh) {
    const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    pos.setUsage(THREE.DynamicDrawUsage);
    this.base = Float32Array.from(pos.array as Float32Array);
  }

  /** Trumpas įspaudimas pasaulio taške (instrumento prisilietimas). */
  press(world: THREE.Vector3, depth = 0.006, r = 0.02): void {
    const p = this.mesh.worldToLocal(world.clone());
    this.dents.push({ p, dir: new THREE.Vector3(0, -1, 0), r, depth: 0, target: depth, persistent: false, age: 0 });
    this.active = true;
  }

  /** Suspaudimas rankomis iš abiejų šonų (laikomas, kol įjungtas). */
  setCompression(on: boolean): void {
    const has = this.dents.some((d) => d.persistent);
    if (on && !has) {
      const box = new THREE.Box3().setFromBufferAttribute(this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute);
      const c = box.getCenter(new THREE.Vector3());
      const sx = (box.max.x - box.min.x) / 2;
      for (const s of [-1, 1]) {
        this.dents.push({ p: new THREE.Vector3(c.x + s * sx, c.y, c.z), dir: new THREE.Vector3(-s, 0, 0), r: sx * 0.9, depth: 0, target: sx * 0.12, persistent: true, age: 0 });
      }
      this.active = true;
    } else if (!on && has) {
      for (const d of this.dents) if (d.persistent) { d.persistent = false; d.target = 0; d.age = 1; }
      this.active = true;
    }
  }

  update(dt: number): void {
    if (!this.active) return;
    for (const d of this.dents) {
      d.age += dt;
      if (!d.persistent && d.age > 0.18) d.target = 0;
      // Spyruoklė: greitai įsispaudžia, lėčiau grįžta
      const k = d.target > d.depth ? 18 : 6;
      d.depth += (d.target - d.depth) * Math.min(1, dt * k);
    }
    for (let i = this.dents.length - 1; i >= 0; i--) {
      const d = this.dents[i]!;
      if (!d.persistent && d.target === 0 && d.depth < 1e-4) this.dents.splice(i, 1);
    }
    const pos = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    const b = this.base;
    for (let i = 0; i < arr.length; i += 3) {
      let x = b[i]!, y = b[i + 1]!, z = b[i + 2]!;
      for (const d of this.dents) {
        const dx = b[i]! - d.p.x, dy = b[i + 1]! - d.p.y, dz = b[i + 2]! - d.p.z;
        const w = Math.exp(-(dx * dx + dy * dy + dz * dz) / (d.r * d.r)) * d.depth;
        if (w < 1e-6) continue;
        x += d.dir.x * w;
        y += d.dir.y * w;
        z += d.dir.z * w;
      }
      arr[i] = x;
      arr[i + 1] = y;
      arr[i + 2] = z;
    }
    pos.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
    if (this.dents.length === 0) this.active = false;
    void this.v;
  }
}
