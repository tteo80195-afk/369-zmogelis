import { describe, expect, it } from 'vitest';
import spleenCase from '../src/cases/spleen-trauma.json';
import { validateCase, type CaseData } from '../src/game/caseTypes';
import { SPLEEN_WHY, SpleenGame } from '../src/game/spleen';
import { playSpleen, playSpleenRandom } from '../src/game/spleenBot';

const C = spleenCase as unknown as CaseData;
const ids = C.variants.map((v) => v.id);
function seedFor(id: string, from = 1): number {
  for (let s = from; s < 5000; s++) if (new SpleenGame(C, s).sv.id === id) return s;
  throw new Error('nėra sėklos');
}

describe('T22 meistro atvejis „Blužnis“', () => {
  it('atvejo failas atitinka schemą: 17 žingsnių (su peiliu) su šaltiniais arba needs_review', () => {
    expect(validateCase(C)).toEqual([]);
    expect(C.steps).toHaveLength(17);
  });
  it('6 variantai, tarp jų stabilus pacientas; kiekvienas pasitaiko', () => {
    expect(ids.length).toBeGreaterThanOrEqual(6);
    const seen = new Set<string>();
    for (let s = 1; s < 300; s++) seen.add(new SpleenGame(C, s).sv.id);
    expect(seen.size).toBe(ids.length);
  });
  for (const v of ids) {
    it(`atidus chirurgas išlaiko: ${v}`, () => {
      for (const from of [1, 500]) {
        const g = new SpleenGame(C, seedFor(v, from));
        playSpleen(g, { react: true, imprecise: 0 });
        const sc = g.masterScore();
        expect(g.outcome?.survived, `${v}: ${g.outcome?.reason} ${sc.critical}`).toBe(true);
        expect(sc.critical).toEqual([]);
        expect(sc.passed, JSON.stringify(sc.masterDeductions)).toBe(true);
        expect(sc.total).toBeGreaterThanOrEqual(75);
        if (v !== 'stable') {
          expect(g.decisions).toBeGreaterThanOrEqual(30);
          expect(g.comps.every((c) => c.at === null || c.handled)).toBe(true);
        }
      }
    });
  }
  it('stabilų pacientą operuojant – bauda (WSES 2017)', () => {
    const g = new SpleenGame(C, seedFor('stable'));
    for (const id of ['look', 'fast', 'operate'] as const) g.apply({ t: 'triage', id });
    expect(g.masterScore().masterDeductions.some((d) => d.reason.includes('Stabilus pacientas operuotas'))).toBe(true);
  });
  it('nestabilus į KT – kritinė klaida', () => {
    const g = new SpleenGame(C, seedFor('spleen'));
    g.apply({ t: 'triage', id: 'ct' });
    expect(g.masterScore().passed).toBe(false);
    expect(g.masterScore().critical[0]).toContain('kompiuterinę tomografiją');
  });
  it('vartai prieš raiščius – plyšta kapsulė; be kasos atskyrimo – pažeista kasa', () => {
    const g = new SpleenGame(C, seedFor('spleen'));
    for (const id of ['look', 'fast', 'operate'] as const) g.apply({ t: 'triage', id });
    for (const a of [{ t: 'table', tool: 'set', on: true }, { t: 'begin' }] as const) g.apply(a);
    for (const [tool, target] of [['scalpel', 'skin'], ['scissors', 'peritoneum'], ['vascular', 'splenichilum'], ['needle', 'splenichilum']] as const) {
      g.apply({ t: 'use', tool, target });
      while (g.busy) g.tick(0.5);
    }
    expect(g.sp.capsuleTear).toBe(true);
    expect(g.sp.pancreasInjured).toBe(true);
  });
  it('atsitiktiniai veiksmai niekada neišlaiko (300 partijų)', () => {
    for (let s = 1; s <= 300; s++) {
      const g = new SpleenGame(C, s);
      playSpleenRandom(g, s * 104729);
      expect(g.masterScore().passed, `sėkla ${s}`).toBe(false);
    }
  });
  it('žinantis tik tvarką, bet netikslus ir nepastebintis komplikacijų – ne daugiau 60 taškų', () => {
    const totals: number[] = [];
    for (let s = 1; s <= 60; s++) {
      const g = new SpleenGame(C, s);
      if (g.sv.stable) continue;
      playSpleen(g, { react: false, imprecise: 0.3, seed: s });
      totals.push(g.masterScore().total);
    }
    expect(Math.max(...totals), JSON.stringify(totals)).toBeLessThanOrEqual(60);
  });
  it('trys klausimai „kodėl“', () => {
    expect(SPLEEN_WHY).toHaveLength(3);
  });
});
