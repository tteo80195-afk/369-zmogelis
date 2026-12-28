import { describe, expect, it } from 'vitest';
import limits from '../src/perf/budget-limits.json';
import startup from '../src/perf/startup-limits.json';

/**
 * Kadro biudžeto ribos (T25). Naršyklėje jas tikrina scripts/t25-shots.ts (swiftshader).
 * Šis testas užfiksuoja pačias ribas: jei kas nors jas padidina, testą reikia sąmoningai pakeisti.
 */
const PINNED = {
  pilvas: { low: [100, 120000, 45, 4, 1], medium: [175, 230000, 45, 12, 40], high: [190, 230000, 45, 44, 78] },
  krutine: { low: [50, 65000, 45, 4, 1], medium: [95, 127000, 45, 12, 40], high: [110, 127000, 45, 44, 78] },
} as const;

describe('Kadro biudžetas (T25)', () => {
  for (const view of ['pilvas', 'krutine'] as const) {
    for (const q of ['low', 'medium', 'high'] as const) {
      it(`${view} ${q}: ribos nepadidintos`, () => {
        const l = (limits as unknown as Record<string, Record<string, Record<string, number>>>)[view]![q]!;
        const p = PINNED[view][q];
        expect([l.calls, l.triangles, l.textures, l.textureMB, l.targetsMB]).toEqual([...p]);
      });
    }
  }
  it('žema kokybė be vaizdo apdorojimo taikinių, aukšta – ne daugiau 78 MB', () => {
    expect(limits.pilvas.low.targetsMB).toBeLessThanOrEqual(1);
    expect(limits.pilvas.high.targetsMB).toBeLessThanOrEqual(78);
  });
  it('paleidimo ribos (T26) nepadidintos: kadras ≤ 250/600/700 ms swiftshader, ≤ 3 × medianos, paruošta ≤ 45 s', () => {
    expect([startup.low.maxFrameMs, startup.medium.maxFrameMs, startup.high.maxFrameMs]).toEqual([250, 600, 700]);
    for (const q of [startup.low, startup.medium, startup.high]) {
      expect(q.maxOverMedian).toBe(3);
      expect(q.readyMs).toBe(45000);
    }
  });
});
