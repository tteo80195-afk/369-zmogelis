import * as THREE from 'three';

/** Kadro biudžetas: piešimo komandos, trikampiai, tekstūrų atmintis (MB, įvertis). */
export interface FrameBudget {
  calls: number;
  triangles: number;
  textures: number;
  textureMB: number;
  targetsMB: number;
}

const TEX_KEYS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'bumpMap', 'alphaMap', 'clearcoatNormalMap', 'specularIntensityMap', 'thicknessMap', 'envMap', 'lightMap', 'displacementMap'] as const;

function bytesPerTexel(t: THREE.Texture): number {
  const ch = t.format === THREE.RedFormat ? 1 : t.format === THREE.RGFormat ? 2 : 4;
  const b = t.type === THREE.FloatType ? 4 : t.type === THREE.HalfFloatType ? 2 : 1;
  return ch * b;
}

function texBytes(t: THREE.Texture): number {
  const img = (t.image ?? {}) as { width?: number; height?: number; depth?: number };
  const w = img.width ?? 0, h = img.height ?? 0;
  if (!w || !h) return 0;
  const faces = (t as THREE.CubeTexture).isCubeTexture ? 6 : 1;
  const mip = t.generateMipmaps && t.minFilter !== THREE.LinearFilter && t.minFilter !== THREE.NearestFilter ? 4 / 3 : 1;
  return w * h * (img.depth ?? 1) * faces * bytesPerTexel(t) * mip;
}

/** Tekstūros scenoje (medžiagose, aplinkoje) ir papildomi atvaizdavimo taikiniai (šešėliai, apdorojimas). */
export function measureTextures(scene: THREE.Scene, targets: THREE.RenderTarget[] = []): { count: number; textureMB: number; targetsMB: number } {
  const seen = new Set<THREE.Texture>();
  const add = (t: unknown) => { if (t && (t as THREE.Texture).isTexture) seen.add(t as THREE.Texture); };
  add(scene.environment);
  add(scene.background);
  const rts: THREE.RenderTarget[] = [...targets];
  scene.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    for (const mat of m ? (Array.isArray(m) ? m : [m]) : []) {
      const r = mat as unknown as Record<string, unknown>;
      for (const k of TEX_KEYS) add(r[k]);
      const u = (mat as THREE.ShaderMaterial).uniforms;
      if (u) for (const v of Object.values(u)) add(v?.value);
    }
    const l = o as THREE.SpotLight;
    if (l.isLight && l.shadow?.map) rts.push(l.shadow.map);
  });
  let tex = 0;
  for (const t of seen) tex += texBytes(t);
  let rt = 0;
  for (const r of rts) {
    for (const t of r.textures) rt += r.width * r.height * bytesPerTexel(t);
    if (r.depthBuffer) rt += r.width * r.height * 4;
  }
  return { count: seen.size, textureMB: tex / 1048576, targetsMB: rt / 1048576 };
}
