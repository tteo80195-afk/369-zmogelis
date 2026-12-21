import { describe, expect, it } from 'vitest';
import { FrameStats } from '../src/perf/FrameStats';

describe('FrameStats', () => {
  it('vidutinis FPS esant 16,67 ms kadrams yra 60', () => {
    const s = new FrameStats(100);
    for (let i = 0; i < 100; i++) s.push(1000 / 60);
    expect(s.avgFps()).toBeCloseTo(60, 1);
    expect(s.low1Fps()).toBeCloseTo(60, 1);
  });

  it('1 % low pagauna vieną lėtą kadrą', () => {
    const s = new FrameStats(200);
    for (let i = 0; i < 198; i++) s.push(10);
    s.push(50);
    s.push(40);
    expect(s.low1Fps()).toBeCloseTo(1000 / 45, 1);
    expect(s.avgFps()).toBeGreaterThan(90);
  });

  it('ignoruoja netinkamas reikšmes ir ratu perrašo senus', () => {
    const s = new FrameStats(3);
    s.push(-1);
    s.push(NaN);
    expect(s.samples).toBe(0);
    s.push(100); s.push(10); s.push(10); s.push(10);
    expect(s.samples).toBe(3);
    expect(s.avgFps()).toBeCloseTo(100, 5);
  });
});
