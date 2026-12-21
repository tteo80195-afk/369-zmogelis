import { describe, expect, it } from 'vitest';
import liver from '../src/cases/liver-knife.json';
import type { CaseData } from '../src/game/caseTypes';
import { TOOLS, TARGETS } from '../src/game/data';
import { Game } from '../src/game/engine';
import { correctPlay } from '../src/game/script';

const C = liver as unknown as CaseData;

describe('Instrumentai (T6)', () => {
  it('12 instrumentų iš pirmo rinkinio ir rankos', () => {
    expect(TOOLS.filter((t) => t.id !== 'hands')).toHaveLength(12);
  });
  it('kiekvienas turi paskirtį, leistinus audinius, griebimą ir klaidingo naudojimo pasekmę', () => {
    for (const t of TOOLS) {
      expect(t.purpose.length, t.id).toBeGreaterThan(5);
      expect(t.allowed.length, t.id).toBeGreaterThan(0);
      expect(t.misuse.length, t.id).toBeGreaterThan(5);
      expect(t.grip.length, t.id).toBeGreaterThan(3);
    }
  });
  it('kiekvienas instrumentas turi bent vieną veiksmą, kuris pakeičia partijos būseną', () => {
    const changed = new Set<string>();
    for (const t of TOOLS) {
      for (const target of t.allowed) {
        const g = new Game(C, 3);
        // Paruošiame būseną, kurioje veiksmas prasmingas
        const pre = correctPlay(g.variant.secondary, 'definitive');
        const stopAt = pre.findIndex((a) => a.t === 'use' && a.tool === t.id && a.target === target);
        for (const a of pre.slice(0, stopAt < 0 ? 24 : stopAt)) g.apply(a);
        const before = JSON.stringify(g.f);
        const r = g.apply({ t: 'use', tool: t.id, target });
        if (r.ok && JSON.stringify(g.f) !== before) changed.add(t.id);
      }
    }
    expect([...changed].sort()).toEqual(TOOLS.map((t) => t.id).sort());
  });
  it('kiekviena struktūra turi LT, EN ir lotynišką pavadinimą', () => {
    for (const t of TARGETS) {
      expect(t.lt && t.en && t.la, t.id).toBeTruthy();
    }
  });
  it('asistentas su siurbtuku laiko lauką švarų: siuvimas nebėra aklas', () => {
    const blindish = (assist: boolean) => {
      const g = new Game(C, 3);
      const pre = correctPlay(g.variant.secondary, 'definitive');
      const knife = pre.findIndex((a) => a.t === 'use' && a.target === 'knife');
      for (const a of pre.slice(0, knife)) g.apply(a);
      g.apply({ t: 'use', tool: 'hands', target: 'knife' });
      g.f.handCompression = false;
      g.f.pringle = false;
      if (assist) g.apply({ t: 'assist', tool: 'suction' });
      g.tick(30);
      g.apply({ t: 'use', tool: 'needle', target: 'liver' });
      return g.deductions.some((d) => d.reason.includes('Aklos'));
    };
    expect(blindish(false)).toBe(true);
    expect(blindish(true)).toBe(false);
  });
});
