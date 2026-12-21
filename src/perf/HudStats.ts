import type { WebGLRenderer } from 'three';
import { FrameStats } from './FrameStats';

interface PerfMemory {
  usedJSHeapSize: number;
}

/** Ekrane rodomas matuoklis: FPS, 1 % low, piešimo komandos, trikampiai, atmintis. */
export class HudStats {
  readonly frames = new FrameStats(600);
  readonly el: HTMLDivElement;
  private last = performance.now();
  private nextUpdate = 0;
  calls = 0;
  triangles = 0;

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.id = 'perf';
    parent.appendChild(this.el);
  }

  /** Kviečiama kiekvieno kadro pabaigoje po renderer.render. */
  tick(renderer: WebGLRenderer, extra = ''): void {
    const now = performance.now();
    this.frames.push(now - this.last);
    this.last = now;
    this.calls = renderer.info.render.calls;
    this.triangles = renderer.info.render.triangles;
    if (now < this.nextUpdate) return;
    this.nextUpdate = now + 250;
    const mem = (performance as unknown as { memory?: PerfMemory }).memory;
    const heap = mem ? `${(mem.usedJSHeapSize / 1048576).toFixed(0)} MB` : 'n/d';
    const gpu = renderer.info.memory;
    this.el.textContent =
      `FPS ${this.frames.avgFps().toFixed(0)} · 1% ${this.frames.low1Fps().toFixed(0)}\n` +
      `Piešimo kom. ${this.calls} · Trikampiai ${(this.triangles / 1000).toFixed(1)}k\n` +
      `JS atmintis ${heap} · Geom ${gpu.geometries} · Tekst ${gpu.textures}` +
      (extra ? `\n${extra}` : '');
  }

  snapshot() {
    return {
      fps: this.frames.avgFps(),
      low1: this.frames.low1Fps(),
      calls: this.calls,
      triangles: this.triangles,
      samples: this.frames.samples,
    };
  }
}
