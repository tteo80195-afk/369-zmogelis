import { describe, expect, it } from 'vitest';
import { breath, heartbeat } from '../src/scene/motion';

/** Kiek kartų per laiką kreivė pakyla virš slenksčio (ciklų skaičius). */
function cycles(f: (t: number) => number, seconds: number, thr = 0.5): number {
  let n = 0, above = false;
  for (let t = 0; t < seconds; t += 0.005) {
    const v = f(t);
    if (!above && v > thr) { n++; above = true; }
    if (above && v < thr * 0.5) above = false;
  }
  return n;
}

describe('Judesys (T25.3)', () => {
  it('plaučiai pučiasi tiek kartų, kiek nustatyta ventiliatoriuje (14 ir 20 per min.)', () => {
    expect(cycles((t) => breath(t, 14), 60)).toBe(14);
    expect(cycles((t) => breath(t, 20), 60)).toBe(20);
  });
  it('širdis plaka pagal pulsą (60, 128 ir 150 per min.)', () => {
    expect(cycles((t) => heartbeat(t, 60), 60)).toBe(60);
    expect(cycles((t) => heartbeat(t, 128), 60)).toBe(128);
    expect(cycles((t) => heartbeat(t, 150), 60)).toBe(150);
  });
  it('kreivės ribose 0–1; be pulso ir be kvėpavimo – nejuda', () => {
    for (let t = 0; t < 10; t += 0.013) {
      const b = breath(t, 14), h = heartbeat(t, 110);
      expect(b).toBeGreaterThanOrEqual(0); expect(b).toBeLessThanOrEqual(1);
      expect(h).toBeGreaterThanOrEqual(0); expect(h).toBeLessThanOrEqual(1);
    }
    expect(heartbeat(3.3, 0)).toBe(0);
    expect(breath(3.3, 0)).toBe(0);
  });
  it('sistolė trumpesnė už diastolę, įkvėpimas trumpesnis už iškvėpimą', () => {
    let sys = 0, n = 0;
    for (let t = 0; t < 1; t += 0.001) { n++; if (heartbeat(t, 60) > 0) sys++; }
    expect(sys / n).toBeLessThan(0.4);
    let up = 0; n = 0;
    for (let t = 0; t < 60 / 14; t += 0.001) { n++; if (breath(t + 0.0005, 14) > breath(t, 14)) up++; }
    expect(up / n).toBeLessThan(0.4);
  });
});
