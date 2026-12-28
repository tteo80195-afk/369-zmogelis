import { describe, expect, it } from 'vitest';
import liver from '../src/cases/liver-knife.json';
import type { CaseData } from '../src/game/caseTypes';
import { TOOLS, TARGETS } from '../src/game/data';
import { Game, type Action } from '../src/game/engine';

/** Veiksmas ir laukimas, kol jis baigsis (veiksmai trunka). */
function doIt(g: Game, a: Action) {
  const r = g.apply(a);
  while (g.busy && g.phase !== 'ended') g.tick(0.5);
  return r;
}
import { correctPlay } from '../src/game/script';

const C = liver as unknown as CaseData;

describe('Instrumentai (T6)', () => {
  it('12 pilvo instrumentų, 2 krūtinės (pjūklas, pleuros drenas), šlaunies šuntas ir rankos', () => {
    expect(TOOLS.filter((t) => t.id !== 'hands')).toHaveLength(18);
    expect(TOOLS.some((t) => t.id === 'shunt')).toBe(true);
    expect(TOOLS.some((t) => t.id === 'saw') && TOOLS.some((t) => t.id === 'tube')).toBe(true);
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
        for (const a of pre.slice(0, stopAt < 0 ? 24 : stopAt)) doIt(g, a);
        const before = JSON.stringify(g.f);
        const r = doIt(g, { t: 'use', tool: t.id, target });
        if (r.ok && JSON.stringify(g.f) !== before) changed.add(t.id);
      }
    }
    // Krūtinės instrumentai tikrinami krūtinės atvejyje (tests/stab.test.ts), šuntas – šlaunies (tests/thigh.test.ts)
    expect([...changed].sort()).toEqual(TOOLS.map((t) => t.id).filter((id) => id !== 'saw' && id !== 'tube' && id !== 'shunt' && id !== 'drill' && id !== 'craniotome' && id !== 'elevator').sort());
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
      for (const a of pre.slice(0, knife)) doIt(g, a);
      doIt(g, { t: 'use', tool: 'hands', target: 'knife' });
      g.f.handCompression = false;
      g.f.pringle = false;
      if (assist) g.apply({ t: 'assist', tool: 'suction' });
      g.tick(30);
      g.apply({ t: 'use', tool: 'needle', target: 'liver' });
      while (g.busy) g.tick(0.5);
      return g.deductions.some((d) => d.reason.includes('Aklos'));
    };
    expect(blindish(false)).toBe(true);
    expect(blindish(true)).toBe(false);
  });
});
