import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Statinė grupė sujungiama į po vieną tinklelį kiekvienai medžiagai (mažiau piešimo komandų).
 * Grąžina naują grupę; originalių geometrijų nebenaudoja.
 */
export function mergeStatic(group: THREE.Object3D): THREE.Group {
  group.updateMatrixWorld(true);
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const keep: THREE.Object3D[] = [];
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    if (Array.isArray(m.material) || m.name) {
      keep.push(m);
      return;
    }
    let g = m.geometry.clone();
    if (g.index === null) g = g.toNonIndexed();
    g = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((g.getAttribute('position').count) * 2), 2));
    g.applyMatrix4(m.matrixWorld);
    const list = byMat.get(m.material as THREE.Material) ?? [];
    list.push(g);
    byMat.set(m.material as THREE.Material, list);
  });
  const out = new THREE.Group();
  for (const [mat, geos] of byMat) {
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    out.add(mesh);
  }
  for (const k of keep) {
    const c = k.clone();
    k.getWorldPosition(c.position);
    k.getWorldQuaternion(c.quaternion);
    k.getWorldScale(c.scale);
    out.add(c);
  }
  return out;
}
