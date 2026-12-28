import { describe, expect, it } from 'vitest';
import blastCase from '../src/cases/blast-bowel.json';
import { validateCase } from '../src/game/caseTypes';
import { createForStab, createStabGame } from '../src/game/factory';
import { BLAST_POINTS, classify, hitPoint } from '../src/game/stab';
import { BLAST_WHY, BlastGame } from '../src/game/blast';
import { playBlast, playBlastRandom } from '../src/game/blastBot';

const HOLLOW = ['bowel', 'stomach', 'duodenum'];

describe('6 atvejis: sprogimas, skeveldros pilve', () => {
  it('300 atvejų per organų modelius: 3–7 skeveldros, visur pradurta žarna ar skrandis', () => {
    expect(BLAST_POINTS).toHaveLength(300);
    for (const p of BLAST_POINTS) {
      expect(classify(p)).toBe('blast');
      expect(p.blast!.length).toBeGreaterThanOrEqual(3);
      expect(p.blast!.length).toBeLessThanOrEqual(7);
      expect(p.hits.some((h) => HOLLOW.includes(h[0]))).toBe(true);
      for (const [t] of p.hits) expect(hitPoint(p, t)).not.toBeNull();
    }
  });
  it('atvejo failas tvarkingas; ?case=blast ir atsitiktinės partijos', () => {
    expect(validateCase(blastCase)).toEqual([]);
    const { game, kind } = createStabGame(5, false, ['blast']);
    expect(kind).toBe('blast');
    expect(game).toBeInstanceOf(BlastGame);
    expect(game.damageIndicated()).toBe(true); // šąla ir tarša – žalos kontrolė nuo pradžių
    let n = 0;
    for (let s = 1; s <= 200; s++) if (createStabGame(s, false).kind === 'blast') n++;
    expect(n).toBeGreaterThan(5);
  });
  it('atidus chirurgas (žalos kontrolė) laimi visus 300 atvejų (≥ 90)', () => {
    for (const p of BLAST_POINTS) {
      const { game } = createForStab(p, p.i + 1, false);
      playBlast(game as BlastGame);
      const s = game.score();
      expect(s.survived, `atvejis ${p.i}: ${game.outcome?.reason}`).toBe(true);
      expect(game.f.tempClosed).toBe(true);
      expect(s.total, `atvejis ${p.i}`).toBeGreaterThanOrEqual(90);
    }
  }, 120_000);
  it('lemiama klaida: ilgas galutinis taisymas nestabiliam pacientui – mirtis', () => {
    for (const p of BLAST_POINTS.slice(0, 20)) {
      const g = createForStab(p, p.i, false).game as BlastGame;
      playBlast(g, { definitive: true });
      expect(g.outcome?.survived).toBe(false);
      expect(g.critical).toContain('Ilgas galutinis taisymas nestabiliam pacientui');
      expect(g.score().total).toBeLessThanOrEqual(40);
    }
  });
  it('300 atsitiktinių partijų nelaimi; meistro lygyje neišlaiko', () => {
    for (let s = 1; s <= 300; s++) {
      const p = BLAST_POINTS[(s * 7919) % BLAST_POINTS.length]!;
      const g = createForStab(p, s, s % 2 === 0).game as BlastGame;
      playBlastRandom(g, s * 104729);
      const sc = g.score();
      expect(sc.survived && sc.total >= 60, `sėkla ${s}`).toBe(false);
      if (g.master) expect(g.masterScore().passed).toBe(false);
    }
  }, 120_000);
  it('meistro lygyje atidus chirurgas išlaiko; kompiuterinė tomografija – mirtis', () => {
    for (const p of BLAST_POINTS.slice(0, 40)) {
      const g = createForStab(p, p.i + 1, true).game as BlastGame;
      playBlast(g);
      const m = g.masterScore();
      expect(m.passed, `atvejis ${p.i}: ${m.critical.join('; ')}`).toBe(true);
      expect(g.why).toEqual(BLAST_WHY.map((w) => w.correct));
    }
    const ct = createForStab(BLAST_POINTS[0]!, 1, true).game as BlastGame;
    ct.apply({ t: 'triage', id: 'ct' });
    expect(ct.outcome?.survived).toBe(false);
  }, 60_000);
});
