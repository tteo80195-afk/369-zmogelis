import * as THREE from 'three';

/**
 * Organiška laparotomijos žaizda: elipsės formos anga odos medžiagoje (fragmentai atmetami šešėlių programoje)
 * ir sluoksniuoti kraštai (oda, poodis, fascija, pilvaplėvė), kurie atsiveria palaipsniui.
 * Visi buferiai sukuriami vieną kartą; atsiveriant keičiamos tik viršūnių koordinatės.
 */
export interface WoundShape {
  /** Elipsės centras (z), pusilgis ir pusplotis (m), ar anga įjungta. */
  zc: number;
  halfLen: number;
  halfWidth: number;
  on: boolean;
}

export const woundUniform = { value: new THREE.Vector4(0, 0.25, 0.1, 0) };

/** Prideda elipsės angą prie medžiagos (ir jos šešėlio gylio medžiagos). */
export function addWoundCut(mat: THREE.Material): void {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWound = woundUniform;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWoundPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWoundPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWoundPos;\nuniform vec4 uWound;')
      .replace(
        'void main() {',
        `void main() {
  if (uWound.w > 0.5 && vWoundPos.y > 1.0) {
    vec2 d = vec2(vWoundPos.x / uWound.z, (vWoundPos.z - uWound.x) / uWound.y);
    if (dot(d, d) < 1.0) discard;
  }`,
      );
  };
  mat.customProgramCacheKey = () => 'wound-cut';
}

export function setWound(w: WoundShape): void {
  woundUniform.value.set(w.zc, Math.max(0.001, w.halfLen), Math.max(0.001, w.halfWidth), w.on ? 1 : 0);
}

/** Profilio taškai (nuo išorės į vidų): dx nuo krašto, dy nuo odos paviršiaus, spalva. */
// Oda → poodis (geltonas) → priekinis makšties lapas (baltas) → tiesusis pilvo raumuo (raudonas)
// → užpakalinis lapas ir pilvaplėvė (blyškiai rausva)
const PROFILE: [number, number, number][] = [
  [0.02, 0.0, 0xc08870],
  [0.006, 0.0008, 0xb87a66],
  [0.001, -0.003, 0x9a4a3e],
  [-0.001, -0.008, 0xe2bf5a],
  [-0.002, -0.018, 0xd8b048],
  [-0.003, -0.021, 0xf2ece0],
  [-0.004, -0.024, 0x9a2a22],
  [-0.005, -0.034, 0x7a1a16],
  [-0.006, -0.037, 0xeee6dc],
  [-0.008, -0.041, 0xd8a8a0],
];
const N = 48;

export class WoundEdges {
  readonly group = new THREE.Group();
  private readonly sides: THREE.BufferGeometry[] = [];
  /** T32: poodinio riebalų sluoksnio storis (mm); profilyje numatyta 15 mm. */
  fatMm = 15;

  constructor(private readonly heightAt: (x: number, z: number) => number) {
    const mat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.25, side: THREE.DoubleSide });
    for (let s = 0; s < 2; s++) {
      const g = new THREE.BufferGeometry();
      const P = PROFILE.length;
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * P * 3), 3));
      const col = new Float32Array(N * P * 3);
      const c = new THREE.Color();
      for (let i = 0; i < N; i++) for (let j = 0; j < P; j++) {
        c.setHex(PROFILE[j]![2]).convertSRGBToLinear();
        col.set([c.r, c.g, c.b], (i * P + j) * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const idx: number[] = [];
      for (let i = 0; i < N - 1; i++) for (let j = 0; j < P - 1; j++) {
        const a = i * P + j, b = (i + 1) * P + j;
        if (s === 0) idx.push(a, b, a + 1, b, b + 1, a + 1);
        else idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
      g.setIndex(idx);
      this.sides.push(g);
      const m = new THREE.Mesh(g, mat);
      m.frustumCulled = false;
      m.receiveShadow = true;
      this.group.add(m);
    }
  }

  /** Atnaujina kraštų formą pagal elipsę. */
  update(w: WoundShape): void {
    const P = PROFILE.length;
    for (let s = 0; s < 2; s++) {
      const sign = s === 0 ? -1 : 1;
      const pos = this.sides[s]!.getAttribute('position') as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      for (let i = 0; i < N; i++) {
        const t = i / (N - 1);
        const z = w.zc - w.halfLen + 2 * w.halfLen * t;
        const u = (z - w.zc) / w.halfLen;
        const half = w.halfWidth * Math.sqrt(Math.max(0, 1 - u * u));
        for (let j = 0; j < P; j++) {
          const [dx, dy0] = PROFILE[j]!;
          // Riebalų sluoksnio apačia ir gilesni sluoksniai pastumiami pagal paciento riebalų storį
          const dy = j >= 4 ? dy0 - (this.fatMm - 15) / 1000 : dy0;
          // Kraštas nusileidžia link galų (žaizda ten seklesnė)
          const depth = Math.sqrt(Math.max(0, 1 - u * u));
          const x = sign * (half + dx);
          arr.set([x, this.heightAt(x, z) + dy * depth, z], (i * P + j) * 3);
        }
      }
      pos.needsUpdate = true;
      this.sides[s]!.computeVertexNormals();
      this.sides[s]!.computeBoundingSphere();
    }
  }
}
