import { describe, expect, it } from 'vitest';
import { NodeIO } from '@gltf-transform/core';
import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';

/** T35: širdis iš BodyParts3D (scripts/build-heart.ts) – ne iškilusis apvalkalas. */
describe('T35: širdies modelis', async () => {
  const doc = await new NodeIO().read('public/models/chest.glb');
  const node = (n: string) => doc.getRoot().listNodes().find((x) => x.getName() === n);
  const prim = node('heart')!.getMesh()!.listPrimitives()[0]!;
  const pos = prim.getAttribute('POSITION')!.getArray() as Float32Array;
  const idx = prim.getIndices()!.getArray() as Uint32Array;
  it('turi riebalų ir miokardo spalvas (viršūnių spalvos)', () => {
    const col = prim.getAttribute('COLOR_0')!.getArray() as Float32Array;
    let fat = 0, myo = 0;
    for (let i = 0; i < col.length; i += 3) {
      if (col[i + 1]! > 0.5) fat++; // gelsva: daug žalios
      else if (col[i + 1]! < 0.2) myo++;
    }
    const n = col.length / 3;
    expect(fat / n).toBeGreaterThan(0.05);
    expect(fat / n).toBeLessThan(0.45);
    expect(myo / n).toBeGreaterThan(0.4);
  });
  it('vainikinės arterijos ir širdies venos – atskiri mazgai', () => {
    expect(node('coronaries')?.getMesh()).toBeTruthy();
    expect(node('cardiacVeins')?.getMesh()).toBeTruthy();
  });
  it('forma ne iškili: vagos (tūris ≥ 8 % mažesnis už iškilojo apvalkalo)', () => {
    const vol = (p: ArrayLike<number>, ix: ArrayLike<number>) => {
      let v = 0;
      for (let t = 0; t < ix.length; t += 3) {
        const a = ix[t]! * 3, b = ix[t + 1]! * 3, c = ix[t + 2]! * 3;
        v += (p[a]! * (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!) - p[a + 1]! * (p[b]! * p[c + 2]! - p[b + 2]! * p[c]!) + p[a + 2]! * (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!)) / 6;
      }
      return Math.abs(v);
    };
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < pos.length; i += 3) pts.push(new THREE.Vector3(pos[i], pos[i + 1], pos[i + 2]));
    const hull = new ConvexGeometry(pts);
    const hp = hull.getAttribute('position').array;
    const hv = vol(hp, Array.from({ length: hp.length / 3 }, (_, i) => i));
    expect(vol(pos, idx) / hv).toBeLessThan(0.92);
    // Dydis tikroviškas: 8–16 cm
    const box = new THREE.Box3().setFromPoints(pts).getSize(new THREE.Vector3());
    expect(Math.max(box.x, box.y, box.z)).toBeGreaterThan(0.08);
    expect(Math.max(box.x, box.y, box.z)).toBeLessThan(0.16);
  });
});
