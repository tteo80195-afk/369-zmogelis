import { describe, expect, it } from 'vitest';
import { addPractice, blockDone, countedDays, emptyProgress, exportProgress, fullWeeks, importProgress, MIN_PRACTICE_MS, recordPass } from '../src/program/progress';

const DAY = 86_400_000;
const T0 = Date.parse('2026-12-21T10:00:00');

describe('26 savaičių programa (T21)', () => {
  it('diena įskaitoma tik su ≥ 10 min. praktikos ir pratimu', () => {
    let p = emptyProgress();
    p = addPractice(p, { wall0: T0, mono0: 0 }, T0 + 5 * 60_000, 5 * 60_000, 5 * 60_000, 1).p;
    expect(countedDays(p)).toHaveLength(0);
    p = addPractice(p, { wall0: T0, mono0: 0 }, T0 + 11 * 60_000, 11 * 60_000, 6 * 60_000, 1).p;
    expect(countedDays(p)).toHaveLength(1);
  });
  it('savaitė įskaitoma tik su 4 skirtingomis dienomis', () => {
    let p = emptyProgress();
    for (let d = 0; d < 3; d++) p = addPractice(p, { wall0: T0 + d * DAY, mono0: 0 }, T0 + d * DAY + MIN_PRACTICE_MS, MIN_PRACTICE_MS, MIN_PRACTICE_MS, 2).p;
    expect(fullWeeks(p)).toEqual([]);
    p = addPractice(p, { wall0: T0 + 3 * DAY, mono0: 0 }, T0 + 3 * DAY + MIN_PRACTICE_MS, MIN_PRACTICE_MS, MIN_PRACTICE_MS, 2).p;
    expect(fullWeeks(p)).toEqual([1]);
  });
  it('pakeitus datą sesijos metu – įspėjimas, diena neįskaitoma', () => {
    let p = emptyProgress();
    const r = addPractice(p, { wall0: T0, mono0: 0 }, T0 + 30 * DAY, 15 * 60_000, 15 * 60_000, 3);
    expect(r.tamper).toContain('peršoko');
    p = r.p;
    expect(countedDays(p)).toHaveLength(0);
    expect(p.warnings).toHaveLength(1);
  });
  it('pasukus laikrodį atgal – įspėjimas', () => {
    let p = emptyProgress();
    p = addPractice(p, { wall0: T0 + 10 * DAY, mono0: 0 }, T0 + 10 * DAY + MIN_PRACTICE_MS, MIN_PRACTICE_MS, MIN_PRACTICE_MS, 1).p;
    const r = addPractice(p, { wall0: T0, mono0: 0 }, T0 + MIN_PRACTICE_MS, MIN_PRACTICE_MS, MIN_PRACTICE_MS, 1);
    expect(r.tamper).toContain('atgal');
  });
  it('blokas išlaikytas tik du kartus skirtingomis dienomis', () => {
    let p = emptyProgress();
    p = recordPass(p, 'b1', '2026-12-21');
    p = recordPass(p, 'b1', '2026-12-21');
    expect(blockDone(p, 'b1')).toBe(false);
    p = recordPass(p, 'b1', '2026-12-22');
    expect(blockDone(p, 'b1')).toBe(true);
  });
  it('eksportas ir importas; ranka pakeistas failas atmetamas', () => {
    let p = emptyProgress();
    p = addPractice(p, { wall0: T0, mono0: 0 }, T0 + MIN_PRACTICE_MS, MIN_PRACTICE_MS, MIN_PRACTICE_MS, 1).p;
    const f = exportProgress(p);
    expect(importProgress(f).p?.days).toHaveLength(1);
    const forged = f.replace('"practiceMs\\":600000', '"practiceMs\\":999999999');
    expect(forged).not.toBe(f);
    expect(importProgress(forged).error).toContain('kontrolinė suma');
  });
});

describe('„Du kartus iš eilės“ (5:05)', () => {
  it('nesėkmė nutraukia seriją', async () => {
    const { recordAttempt } = await import('../src/program/progress');
    let p = emptyProgress();
    p = recordAttempt(p, 'b3', '2026-12-01', true);
    p = recordAttempt(p, 'b3', '2026-12-02', false);
    p = recordAttempt(p, 'b3', '2026-12-03', true);
    expect(blockDone(p, 'b3')).toBe(false);
    p = recordAttempt(p, 'b3', '2026-12-04', true);
    expect(blockDone(p, 'b3')).toBe(true);
    // jau išlaikytas blokas lieka išlaikytas
    p = recordAttempt(p, 'b3', '2026-12-05', false);
    expect(blockDone(p, 'b3')).toBe(true);
  });
  it('ta pati diena du kartus – ne du kartai', async () => {
    const { recordAttempt } = await import('../src/program/progress');
    let p = emptyProgress();
    p = recordAttempt(p, 'b4', '2026-12-01', true);
    p = recordAttempt(p, 'b4', '2026-12-01', true);
    expect(blockDone(p, 'b4')).toBe(false);
  });
});
