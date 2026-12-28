import { describe, expect, it } from 'vitest';
import base from './visual-baseline.json';

/** T28: vaizdo sargo bazinė linija (naršyklėje ją tikrina scripts/visual-check.ts). */
describe('Vaizdo sargo bazinė linija (T28)', () => {
  const b = base as unknown as Record<string, { regions: Record<string, Record<string, number>>; calls: number; triangles: number; programs: number }>;
  for (const view of ['pilvas', 'krutine']) {
    for (const q of ['low', 'medium', 'high']) {
      it(`${view} ${q}: yra visi matai`, () => {
        const e = b[`${view}-${q}`]!;
        expect(e).toBeTruthy();
        for (const r of Object.values(e.regions)) {
          for (const k of ['brightness', 'contrast', 'saturation', 'white']) expect(typeof r[k]).toBe('number');
          // Operacinis laukas po T27: be pieninės plėvelės (baltų pikselių < 2 %), sotus
          expect(r.white!).toBeLessThan(0.02);
          expect(r.saturation!).toBeGreaterThan(0.25);
        }
        expect(e.calls).toBeGreaterThan(0);
        expect(e.programs).toBeGreaterThan(0);
      });
    }
  }
  it('pilve matuojama ir dubens sritis (ten buvo migla)', () => {
    expect(b['pilvas-high']!.regions.dubuo).toBeTruthy();
  });
});
