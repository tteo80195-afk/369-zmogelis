import * as THREE from 'three';

/**
 * Procedūrinės audinių tekstūros (sukuriamos vieną kartą paleidžiant, ne žaidimo cikle).
 * Normalių žemėlapis iš kelių oktavų triukšmo: audinys atrodo drėgnas ir nelygus, ne plastikinis.
 */
function noiseCanvas(size: number, seed: number, scale: number, octaves: number): Float32Array {
  const h = new Float32Array(size * size);
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let o = 0; o < octaves; o++) {
    const cells = Math.max(2, Math.round(scale * 2 ** o));
    const grid = new Float32Array((cells + 1) * (cells + 1)).map(() => rnd());
    for (let gx = 0; gx <= cells; gx++) grid[cells * (cells + 1) + gx] = grid[gx]!;
    for (let gy = 0; gy <= cells; gy++) grid[gy * (cells + 1) + cells] = grid[gy * (cells + 1)]!;
    const amp = 0.5 ** o;
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * cells;
      const y0 = Math.floor(fy);
      const ty = fy - y0;
      const sy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * cells;
        const x0 = Math.floor(fx);
        const tx = fx - x0;
        const sx = tx * tx * (3 - 2 * tx);
        const i = y0 * (cells + 1) + x0;
        const a = grid[i]! + (grid[i + 1]! - grid[i]!) * sx;
        const b = grid[i + cells + 1]! + (grid[i + cells + 2]! - grid[i + cells + 1]!) * sx;
        h[y * size + x]! += (a + (b - a) * sy) * amp;
      }
    }
  }
  return h;
}

function toNormalMap(h: Float32Array, size: number, strength: number): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const l = h[y * size + ((x - 1 + size) % size)]!;
      const r = h[y * size + ((x + 1) % size)]!;
      const u = h[((y - 1 + size) % size) * size + x]!;
      const d = h[((y + 1) % size) * size + x]!;
      const nx = (l - r) * strength;
      const ny = (u - d) * strength;
      const inv = 1 / Math.hypot(nx, ny, 1);
      const i = (y * size + x) * 4;
      data[i] = (nx * inv * 0.5 + 0.5) * 255;
      data[i + 1] = (ny * inv * 0.5 + 0.5) * 255;
      data[i + 2] = (inv * 0.5 + 0.5) * 255;
      data[i + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/**
 * Smulkių paviršiaus kraujagyslių tinklas: šakotis atsitiktinis kelias (kamienas plonėja ir šakojasi).
 * Grąžina 0–1 kaukę (1 – kraujagyslės vidurys). Plytelės kraštai susijungia (kartojama tekstūra).
 */
export function vesselNet(size: number, seed: number, trunks: number): Float32Array {
  const m = new Float32Array(size * size);
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const stamp = (x: number, y: number, r: number) => {
    const R = Math.ceil(r + 1);
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const d = Math.hypot(dx, dy);
      const v = Math.max(0, Math.min(1, r + 0.5 - d));
      if (v <= 0) continue;
      const i = (((Math.round(y) + dy) % size + size) % size) * size + (((Math.round(x) + dx) % size + size) % size);
      m[i] = Math.max(m[i]!, v * Math.min(1, r / 1.2 + 0.35));
    }
  };
  const walk = (x: number, y: number, a: number, r: number, depth: number) => {
    const steps = Math.round(size * (0.25 + rnd() * 0.25));
    for (let k = 0; k < steps && r > 0.35; k++) {
      stamp(x, y, r);
      a += (rnd() - 0.5) * 0.5;
      x += Math.cos(a);
      y += Math.sin(a);
      r *= 0.997;
      if (depth < 4 && rnd() < 0.018) walk(x, y, a + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.6), r * 0.7, depth + 1);
    }
  };
  const r0 = Math.max(0.8, size / 160);
  for (let t = 0; t < trunks; t++) walk(rnd() * size, rnd() * size, rnd() * Math.PI * 2, r0 * (0.8 + rnd() * 0.6), 0);
  return m;
}

function toColorMap(h: Float32Array, size: number, base: THREE.Color, dark: THREE.Color, veins: number, vessels?: Float32Array): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  let min = Infinity, max = -Infinity;
  for (const v of h) { min = Math.min(min, v); max = Math.max(max, v); }
  const c = new THREE.Color();
  for (let i = 0; i < size * size; i++) {
    const n = (h[i]! - min) / (max - min);
    // Plonos tamsesnės „gyslelės“ ten, kur triukšmas arti vidurio
    const vein = veins > 0 ? Math.max(0, 1 - Math.abs(n - 0.5) * 30) * veins : 0;
    c.copy(base).lerp(dark, Math.min(1, n * 0.55 + vein));
    // Paviršiaus kraujagyslės: tamsiai raudonos, smulkiausios – blyškesnės
    if (vessels && vessels[i]! > 0) c.lerp(VESSEL_COLOR, vessels[i]! * 0.55);
    data[i * 4] = Math.round(Math.pow(c.r, 1 / 2.2) * 255);
    data[i * 4 + 1] = Math.round(Math.pow(c.g, 1 / 2.2) * 255);
    data[i * 4 + 2] = Math.round(Math.pow(c.b, 1 / 2.2) * 255);
    data[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}

export interface TissueOpts {
  color: number;
  dark: number;
  roughness: number;
  bump: number;
  veins?: number;
  seed?: number;
  repeat?: number;
  sheen?: number;
  clearcoat?: number;
  thickness?: number;
  /** Šviesos sklaidos stiprumas 0–1 (numatyta 0,5). */
  sss?: number;
}

const VESSEL_COLOR = new THREE.Color(0x5a0a14);
const cache = new Map<string, THREE.MeshPhysicalMaterial>();

/**
 * Pigus šviesos sklaidos po audiniu atitikmuo (wrap lighting): šviesa „užlenkiama“ už šešėlio ribos,
 * užlenkta dalis nuspalvinama audinio (raudona) spalva. Įterpiama į fizikinės medžiagos tiesioginę šviesą.
 */
const SSS_CHUNK = THREE.ShaderChunk.lights_physical_pars_fragment.replace(
  'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );',
  `reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );
	{
		float nlRaw = dot( geometryNormal, directLight.direction );
		float wrapNL = saturate( ( nlRaw + sssWrap ) / ( 1.0 + sssWrap ) );
		float extra = max( 0.0, wrapNL - saturate( nlRaw ) );
		reflectedLight.directDiffuse += directLight.color * extra * sssColor * BRDF_Lambert( material.diffuseContribution );
	}`,
);
export const SSS_OK = SSS_CHUNK !== THREE.ShaderChunk.lights_physical_pars_fragment;

function addSubsurface(m: THREE.MeshPhysicalMaterial, color: THREE.Color, wrap: number): void {
  if (!SSS_OK) return; // kita three versija – be sklaidos, bet medžiaga veikia
  m.onBeforeCompile = (sh) => {
    sh.uniforms.sssColor = { value: color };
    sh.uniforms.sssWrap = { value: wrap };
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_pars_fragment>', `uniform vec3 sssColor;\nuniform float sssWrap;\n${SSS_CHUNK}`);
  };
  m.customProgramCacheKey = () => 'tissue-sss';
}

/** Drėgnumas 0–1: 1 – ką tik atverta ar kraujuoja (stiprus blizgesys), 0 – apdžiūvęs ar nusausintas servetėlėmis. */
export function setWetness(w: number): void {
  const k = Math.max(0, Math.min(1, w));
  for (const m of cache.values()) {
    const b = m.userData.base as { cc: number; rough: number } | undefined;
    if (!b) continue;
    m.clearcoat = b.cc * (0.45 + 0.55 * k);
    m.clearcoatRoughness = 0.32 - 0.26 * k;
    m.roughness = Math.min(1, b.rough * (1.35 - 0.35 * k));
  }
}

let texSize = 256;

export function setTextureSize(n: number): void {
  texSize = n;
}

/** Drėgno audinio medžiaga: blizgesys (clearcoat), šviesos sklaida (sheen), nelygus paviršius. */
export function tissue(o: TissueOpts): THREE.MeshPhysicalMaterial {
  const key = JSON.stringify(o);
  const hit = cache.get(key);
  if (hit) return hit;
  const seed = o.seed ?? 7;
  const h = noiseCanvas(texSize, seed, 4, 5);
  // Smulki detalė (aukšto dažnio triukšmas): gilesnis, ne plastikinis paviršius
  const fine = noiseCanvas(texSize, seed + 101, 24, 2);
  const vessels = (o.veins ?? 0) > 0 ? vesselNet(texSize, seed, Math.round(3 + (o.veins ?? 0) * 10)) : undefined;
  const hn = new Float32Array(h.length);
  for (let i = 0; i < h.length; i++) hn[i] = h[i]! + fine[i]! * 0.18 + (vessels ? vessels[i]! * 0.06 : 0);
  const m = new THREE.MeshPhysicalMaterial({
    map: toColorMap(h, texSize, new THREE.Color(o.color), new THREE.Color(o.dark), o.veins ?? 0, vessels),
    normalMap: toNormalMap(hn, texSize, o.bump * 1.25),
    roughness: o.roughness,
    clearcoat: o.clearcoat ?? 1,
    clearcoatRoughness: 0.07,
    // T27: aplinkos atspindys silpnesnis – ryški HDR operacinė (baltos sienos) neturi dengti organų pienine plėvele;
    // šlapias blizgesys lieka nuo lempos (tiesioginė šviesa)
    envMapIntensity: 0.6,
    sheen: o.sheen ?? 0.3,
    sheenRoughness: 0.4,
    sheenColor: new THREE.Color(o.color).lerp(new THREE.Color(0xffffff), 0.1),
    specularIntensity: 0.9,
  });
  if (o.thickness) {
    m.thickness = o.thickness;
    m.attenuationColor = new THREE.Color(o.color);
    m.attenuationDistance = 0.05;
  }
  m.userData.base = { cc: m.clearcoat, rough: m.roughness };
  // Šviesos sklaida: odai ir organams; plonesniems (kraujagyslėms, raiščiams) silpnesnė
  if ((o.sss ?? 0.5) > 0) addSubsurface(m, new THREE.Color(o.color).lerp(new THREE.Color(0xff2a10), 0.5).multiplyScalar(o.sss ?? 0.5), 0.45);
  const rep = o.repeat ?? 2;
  m.map!.repeat.set(rep, rep);
  m.normalMap!.repeat.set(rep, rep);
  cache.set(key, m);
  return m;
}

export const TISSUE = {
  liver: { color: 0x7a1c16, dark: 0x3a0806, roughness: 0.22, bump: 2.5, veins: 0.15, seed: 11, repeat: 3, thickness: 0.02 },
  gallbladder: { color: 0x2f5a2c, dark: 0x16301a, roughness: 0.25, bump: 1.2, seed: 13 },
  stomach: { color: 0xc06a5e, dark: 0x8a3e36, roughness: 0.35, bump: 3, veins: 0.4, seed: 17, repeat: 3 },
  bowel: { color: 0xc96f60, dark: 0x8a3a30, roughness: 0.3, bump: 3, veins: 0.5, seed: 19, repeat: 4 },
  colon: { color: 0xb87862, dark: 0x7a4a3a, roughness: 0.35, bump: 3, veins: 0.3, seed: 23, repeat: 4 },
  kidney: { color: 0x6a241e, dark: 0x3a100c, roughness: 0.3, bump: 1.5, seed: 29 },
  spleen: { color: 0x5a1a2a, dark: 0x2a0a12, roughness: 0.3, bump: 1.8, seed: 31 },
  pancreas: { color: 0xd8b08a, dark: 0xa0784e, roughness: 0.45, bump: 4, seed: 37, repeat: 5 },
  diaphragm: { color: 0x9a3a32, dark: 0x5a1a16, roughness: 0.45, bump: 3, seed: 41, repeat: 5 },
  artery: { color: 0xd88a80, dark: 0xa05a50, roughness: 0.35, bump: 1, seed: 43, sss: 0.25 },
  vein: { color: 0x4a2a5a, dark: 0x2a1236, roughness: 0.3, bump: 1, seed: 47, sss: 0.2 },
  ligament: { color: 0xe6c2a8, dark: 0xb08a70, roughness: 0.4, bump: 2, seed: 53 },
  fat: { color: 0xe8c46a, dark: 0xb08a30, roughness: 0.5, bump: 4, seed: 59, repeat: 5 },
  cavity: { color: 0xa86a5e, dark: 0x6a3a32, roughness: 0.55, bump: 3, seed: 61, repeat: 4 },
  skin: { color: 0xc98f74, dark: 0xa06a52, roughness: 0.6, bump: 0.6, seed: 67, repeat: 8, clearcoat: 0.1, sheen: 0.5, sss: 0.35 },
  peritoneum: { color: 0xe8c3b6, dark: 0xc09a8a, roughness: 0.25, bump: 1, seed: 71 },
} satisfies Record<string, TissueOpts>;
