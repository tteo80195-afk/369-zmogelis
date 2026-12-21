import { describe, expect, it } from 'vitest';
import liver from '../src/cases/liver-knife.json';
import type { CaseData } from '../src/game/caseTypes';
import { MASTER_VARIANTS, MasterGame, WHY } from '../src/game/master';
import { playMaster, playRandom } from '../src/game/masterBot';

const C = liver as unknown as CaseData;

function seedFor(id: string, from = 1): number {
  for (let s = from; s < 5000; s++) if (new MasterGame(C, s).mv.id === id) return s;
  throw new Error('nėra sėklos');
}

describe('T20 meistro kepenų atvejis', () => {
  it('bent 6 variantai, tarp jų neįprasta kepenų arterija; kiekvienas pasitaiko', () => {
    expect(MASTER_VARIANTS.length).toBeGreaterThanOrEqual(6);
    expect(MASTER_VARIANTS.some((v) => v.aberrant)).toBe(true);
    const seen = new Set<string>();
    for (let s = 1; s < 200; s++) seen.add(new MasterGame(C, s).mv.id);
    expect(seen.size).toBe(MASTER_VARIANTS.length);
  });
  it('kiekvienoje partijoje 2 skirtingos nepranešamos komplikacijos', () => {
    for (let s = 1; s < 30; s++) {
      const g = new MasterGame(C, s);
      expect(new Set(g.comps.map((c) => c.id)).size).toBe(2);
    }
  });
  it('patarimų nėra; operuoti galima tik po sprendimo', () => {
    const g = new MasterGame(C, 3);
    expect(g.apply({ t: 'hint' }).ok).toBe(false);
    expect(g.apply({ t: 'begin' }).ok).toBe(false);
  });
  for (const v of MASTER_VARIANTS) {
    it(`atidus chirurgas išlaiko: ${v.id} (≥ 30 sprendimų, komplikacijos sutvarkytos)`, () => {
      for (const from of [1, 400]) {
        const g = new MasterGame(C, seedFor(v.id, from));
        playMaster(g, { react: true, imprecise: 0 });
        const sc = g.masterScore();
        expect(g.outcome?.survived, `${v.id}: ${g.outcome?.reason} ${sc.critical}`).toBe(true);
        expect(sc.critical).toEqual([]);
        expect(g.decisions).toBeGreaterThanOrEqual(30);
        expect(g.comps.every((c) => c.at === null || c.handled), JSON.stringify(g.comps)).toBe(true);
        expect(sc.passed).toBe(true);
        expect(sc.total).toBeGreaterThanOrEqual(75);
      }
    });
  }
  it('atsitiktiniai veiksmai niekada neišlaiko (300 partijų)', () => {
    for (let s = 1; s <= 300; s++) {
      const g = new MasterGame(C, s);
      playRandom(g, s * 7919);
      expect(g.masterScore().passed, `sėkla ${s}`).toBe(false);
    }
  });
  it('žinantis tik tvarką, bet netikslus ir nepastebintis komplikacijų – ne daugiau 60 taškų', () => {
    const totals: number[] = [];
    for (let s = 1; s <= 60; s++) {
      const g = new MasterGame(C, s);
      playMaster(g, { react: false, imprecise: 0.3, seed: s });
      totals.push(g.masterScore().total);
    }
    expect(Math.max(...totals)).toBeLessThanOrEqual(60);
  });
  it('nestabilus pacientas į KT – kritinė klaida, neišlaikyta', () => {
    const g = new MasterGame(C, 5);
    g.apply({ t: 'triage', id: 'look' });
    g.apply({ t: 'triage', id: 'ct' });
    const sc = g.masterScore();
    expect(g.phase).toBe('ended');
    expect(sc.passed).toBe(false);
    expect(sc.critical[0]).toContain('kompiuterinę tomografiją');
  });
  it('sužalota aorta – kritinė klaida', () => {
    const g = new MasterGame(C, seedFor('liver'));
    playMaster(g, { react: true, imprecise: 0 });
    const g2 = new MasterGame(C, seedFor('liver'));
    for (const id of ['look', 'fast', 'operate'] as const) g2.apply({ t: 'triage', id });
    g2.apply({ t: 'table', tool: 'set', on: true });
    g2.apply({ t: 'begin' });
    g2.apply({ t: 'use', tool: 'scalpel', target: 'skin' });
    while (g2.busy) g2.tick(0.5);
    g2.apply({ t: 'use', tool: 'scissors', target: 'peritoneum' });
    while (g2.busy) g2.tick(0.5);
    g2.apply({ t: 'use', tool: 'scissors', target: 'aorta' });
    for (let i = 0; i < 20 && g2.phase !== 'ended'; i++) g2.tick(30);
    expect(g2.masterScore().critical).toContain('Sužalota didelė kraujagyslė');
    expect(g2.masterScore().passed).toBe(false);
  });
  it('Pringle laikrodis: laikant per ilgai – bauda', () => {
    const g = new MasterGame(C, seedFor('liver'));
    for (const id of ['look', 'fast', 'operate'] as const) g.apply({ t: 'triage', id });
    g.apply({ t: 'prep', id: 'orderBlood' });
    g.apply({ t: 'table', tool: 'set', on: true });
    g.apply({ t: 'begin' });
    for (const a of [['scalpel', 'skin'], ['scissors', 'peritoneum'], ['vascular', 'hepatoduodenal']] as const) {
      g.apply({ t: 'use', tool: a[0], target: a[1] });
      while (g.busy) g.tick(0.5);
    }
    g.apply({ t: 'pause' });
    g.tick(420);
    // Laikrodis skaičiuoja; riba 15 min. (needs_review)
    expect(g.pringleS).toBeGreaterThan(400);
    expect(g.pringleOverS).toBe(0);
    g.pringleOverS = 95;
    expect(g.masterScore().masterDeductions.some((d) => d.reason.includes('Pringle'))).toBe(true);
  });
  it('trys klausimai „kodėl“: neteisingi atsakymai mažina rezultatą', () => {
    const a = new MasterGame(C, seedFor('liver'));
    playMaster(a, { react: true, imprecise: 0 });
    const b = new MasterGame(C, seedFor('liver'));
    playMaster(b, { react: true, imprecise: 0, answerWhy: false });
    WHY.forEach((w, i) => b.apply({ t: 'why', i, choice: (w.correct + 1) % w.options.length }));
    expect(a.masterScore().total - b.masterScore().total).toBeCloseTo(12, 0);
  });
});
