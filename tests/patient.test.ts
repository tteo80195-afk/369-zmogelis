import { describe, expect, it } from 'vitest';
import { createStabGame } from '../src/game/factory';
import { generatePatient, patientKey, SKIN_TONES } from '../src/game/patient';
import { STAB_POINTS } from '../src/game/stab';
import { playAnyStab } from '../src/game/stabBot';

const N = Number(process.env.PATIENT_SEEDS ?? 10000);

describe('Paciento generatorius (T25.5)', () => {
  it('požymiai ribose: amžius 18–85, 6 odos tonai, organai ±15 %, krešėjimas 0,9–1,15', () => {
    const tones = new Set<number>();
    for (let s = 1; s <= 3000; s++) {
      const p = generatePatient(s);
      expect(p.age).toBeGreaterThanOrEqual(18);
      expect(p.age).toBeLessThanOrEqual(85);
      tones.add(p.skin);
      for (const v of Object.values(p.organScale)) { expect(v).toBeGreaterThanOrEqual(0.85); expect(v).toBeLessThanOrEqual(1.15); }
      expect(p.coagFactor).toBeGreaterThanOrEqual(0.9);
      expect(p.coagFactor).toBeLessThanOrEqual(1.15);
      expect(p.massKg).toBeGreaterThan(35);
      expect(p.massKg).toBeLessThan(140);
      if (p.sex === 'vyras') expect(p.scars).not.toContain('cezario pjūvis');
    }
    expect(tones.size).toBe(SKIN_TONES.length);
    expect(SKIN_TONES.length).toBeGreaterThanOrEqual(6);
  });

  it('su 1000 dūrių – daugiau nei 1 000 000 skirtingų partijų (vien lytis × amžius × oda × kairioji skiltis)', () => {
    const lower = STAB_POINTS.length * 2 * 68 * SKIN_TONES.length * 3;
    expect(lower).toBeGreaterThan(1_000_000);
  });

  it(`${N} sėklų duoda bent ${Math.round(N * 0.99)} skirtingų derinių (dūris + pacientas)`, () => {
    const keys = new Set<string>();
    for (let s = 1; s <= N; s++) keys.add(`${createStabGame(s, false).stab.i}#${patientKey(generatePatient(s))}`);
    expect(keys.size).toBeGreaterThanOrEqual(Math.round(N * 0.99));
  });

  it(`kiekvieną iš ${N} derinių atidus chirurgas laimi (pacientas gyvas, žaizda uždaryta, ≥ 90 taškų)`, () => {
    const bad: string[] = [];
    let min = 100;
    for (let s = 1; s <= N; s++) {
      const { game, kind, stab } = createStabGame(s, false);
      playAnyStab(game, kind);
      const sc = game.score();
      const o = game.outcome;
      min = Math.min(min, sc.total);
      if (!o?.survived || !o.closed || sc.total < 90) bad.push(`sėkla ${s} (dūris ${stab.i}, ${kind}): ${o?.reason ?? 'nebaigta'}, ${sc.total}`);
    }
    expect(bad.slice(0, 10), `blogų ${bad.length}, mažiausias ${min}`).toEqual([]);
  }, 1_800_000);
});
