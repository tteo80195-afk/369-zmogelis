import * as THREE from 'three';

export type QualityLevel = 'low' | 'medium' | 'high';

export interface QualitySettings {
  maxPixelRatio: number;
  shadows: boolean;
  shadowType: THREE.ShadowMapType;
  textureSize: number;
}

/** Trys kokybės lygiai. Žemas skirtas integruotai vaizdo plokštei (tikslas 30 FPS). */
export const QUALITY: Record<QualityLevel, QualitySettings> = {
  low: { maxPixelRatio: 0.75, shadows: false, shadowType: THREE.BasicShadowMap, textureSize: 128 },
  medium: { maxPixelRatio: 1, shadows: true, shadowType: THREE.PCFShadowMap, textureSize: 256 },
  // three r18x: minkšti šešėliai – PCF su shadow.radius (PCFSoftShadowMap pašalintas)
  high: { maxPixelRatio: 2, shadows: true, shadowType: THREE.PCFShadowMap, textureSize: 512 },
};

/**
 * Automatinis raiškos mažinimas: jei kadrai krenta žemiau tikslo, mažinamas pikselių santykis
 * (iki 50 % lygio didžiausio), jei yra atsargos – palaipsniui grąžinamas.
 */
export class DynamicResolution {
  private acc = 0;
  private frames = 0;
  scale = 1;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private maxRatio: number,
    private readonly targetFps = 58,
  ) {}

  setMax(maxRatio: number): void {
    this.maxRatio = maxRatio;
    this.scale = 1;
    this.apply();
  }

  /** Grąžina true, jei raiška pakeista. */
  frame(dtMs: number): boolean {
    this.acc += dtMs;
    this.frames++;
    if (this.acc < 1000) return false;
    const fps = (this.frames * 1000) / this.acc;
    this.acc = 0;
    this.frames = 0;
    const before = this.scale;
    if (fps < this.targetFps - 8) this.scale = Math.max(0.5, this.scale * 0.85);
    else if (fps > this.targetFps && this.scale < 1) this.scale = Math.min(1, this.scale * 1.08);
    if (before !== this.scale) {
      this.apply();
      return true;
    }
    return false;
  }

  current(): number {
    return Math.min(window.devicePixelRatio, this.maxRatio) * this.scale;
  }

  private apply(): void {
    this.renderer.setPixelRatio(this.current());
  }
}
