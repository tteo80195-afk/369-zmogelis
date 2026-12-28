import * as THREE from 'three';

/**
 * T27: vienas medžiagų rinkinys daiktams lauke (instrumentai, skėtikliai, peilis, servetėlės, marlė),
 * kad nepadaugėtų šeiderių programų. Tekstūros piešiamos vieną kartą (procedūrinės, savos).
 */

const hasDom = typeof document !== 'undefined';

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, srgb: boolean): THREE.Texture | null {
  if (!hasDom) return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

/** Šlifuoto plieno šiurkštumas: smulkios išilginės rievės ir atsitiktiniai įbrėžimai (šviesesni – šiurkštesni). */
const brushed = canvasTex(256, 256, (g) => {
  const r = rng(77);
  g.fillStyle = 'rgb(70,70,70)';
  g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const v = 55 + Math.round(r() * 35);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(0, y, 256, 1);
  }
  g.lineWidth = 0.6;
  for (let i = 0; i < 60; i++) {
    const v = 120 + Math.round(r() * 90);
    g.strokeStyle = `rgba(${v},${v},${v},0.7)`;
    const x = r() * 256, y = r() * 256, a = (r() - 0.5) * 1.2, L = 8 + r() * 40;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L);
    g.stroke();
  }
}, false);

/** Plienas (instrumentai, skėtikliai, peilio ašmenys). */
export const STEEL = new THREE.MeshStandardMaterial({ color: 0xc4ccd2, metalness: 1, roughness: 1, roughnessMap: brushed });
if (!brushed) STEEL.roughness = 0.22;

/** Tamsesnis plienas (kotai, sraigtai) – ta pati šlifuota tekstūra, ta pati šeiderio programa. */
export const STEEL_DARK = new THREE.MeshStandardMaterial({ color: 0x8a9298, metalness: 1, roughness: 1, roughnessMap: brushed });
if (!brushed) STEEL_DARK.roughness = 0.3;

/** Marlės audinys (pinimas): šviesios gijos ir tarpai. */
export function weave(size: number, threads: number, strip: boolean): THREE.Texture | null {
  return canvasTex(size, size, (g) => {
    const r = rng(31 + threads);
    g.fillStyle = '#d9d6cc';
    g.fillRect(0, 0, size, size);
    const step = size / threads;
    for (let i = 0; i < threads; i++) {
      const v = 238 + Math.round(r() * 14);
      g.fillStyle = `rgb(${v},${v - 2},${v - 8})`;
      g.fillRect(i * step, 0, step * 0.62, size);
      g.fillRect(0, i * step, size, step * 0.62);
    }
    // Rentgenu matoma juostelė (mėlyna) prie vieno krašto
    if (strip) {
      g.fillStyle = '#2f5fb0';
      g.fillRect(size * 0.08, 0, size * 0.07, size);
    }
  }, true);
}

/** Marlės ritinėliai ir pleistras (peilio tvirtinimas). */
export const GAUZE = new THREE.MeshStandardMaterial({ color: 0xece6da, roughness: 0.95, map: weave(128, 24, false) });
if (GAUZE.map) GAUZE.map.repeat.set(3, 3);

/** Tamsus polimeras / medis (peilio rankena). */
export const HANDLE = new THREE.MeshStandardMaterial({ color: 0x2a1d14, roughness: 0.55, metalness: 0, roughnessMap: brushed });
