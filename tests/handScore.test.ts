import { describe, expect, it } from 'vitest';
import { rankScore, scoreHand, sutureExercise, type Sample } from '../src/skill/handScore';

/** Sintetinis įrašas: tolygus judesys per dūrio taškus; noise – drebėjimas (mm), pullSpeed – siūlo traukimo greitis (mm/s). */
function record(opts: { noise: number; offset: number; pullSpeed: number; hold: boolean; seed?: number }): Sample[] {
  const ex = sutureExercise();
  const out: Sample[] = [];
  let t = 0;
  let s = opts.seed ?? 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
  const step = (x: number, y: number, down: boolean, dtMs: number) => {
    t += dtMs;
    out.push({ t, x: x + rnd() * opts.noise, y: y + rnd() * opts.noise, down, hold: opts.hold && down });
  };
  let cx = 30, cy = 10;
  const moveTo = (x: number, y: number, down: boolean, speedMmS: number) => {
    const d = Math.hypot(x - cx, y - cy);
    const steps = Math.max(2, Math.ceil(d / 0.5));
    for (let i = 1; i <= steps; i++) step(cx + ((x - cx) * i) / steps, cy + ((y - cy) * i) / steps, down, ((d / steps) / speedMmS) * 1000);
    cx = x;
    cy = y;
  };
  for (let k = 0; k < ex.points.length; k += 2) {
    const a = ex.points[k]!, b = ex.points[k + 1]!;
    moveTo(a.x + opts.offset, a.y + opts.offset, false, 40);
    moveTo(b.x + opts.offset, b.y + opts.offset, true, 20);
    moveTo(b.x + opts.offset + ex.pullMm, b.y + opts.offset, false, opts.pullSpeed);
  }
  return out;
}

describe('Rankos įvertis (T19)', () => {
  const ex = sutureExercise();
  it('lygus ir tikslus judesys gauna daugiau kaip 9', () => {
    const r = scoreHand(record({ noise: 0.02, offset: 0, pullSpeed: 50, hold: true }), ex, 'mouse');
    expect(r.score).toBeGreaterThan(9);
  });
  it('drebantis judesys gauna mažiau kaip 6', () => {
    const r = scoreHand(record({ noise: 1.2, offset: 0, pullSpeed: 50, hold: true }), ex, 'mouse');
    expect(r.score).toBeLessThan(6);
  });
  it('netikslus, per greitai traukiantis ir be antros rankos – žemas balas', () => {
    const r = scoreHand(record({ noise: 0.05, offset: 3, pullSpeed: 400, hold: false }), ex, 'mouse');
    expect(r.score).toBeLessThan(6);
  });
  it('tas pats įrašas visada gauna tą patį balą', () => {
    const rec = record({ noise: 0.4, offset: 0.5, pullSpeed: 60, hold: true, seed: 99 });
    const a = scoreHand(rec, ex, 'mouse').score;
    for (let i = 0; i < 5; i++) expect(scoreHand(JSON.parse(JSON.stringify(rec)), ex, 'mouse').score).toBe(a);
  });
  it('kalibravimas: tas pats judesys planšetės rašikliui vertinamas griežčiau nei jutikliniam kilimėliui', () => {
    const rec = record({ noise: 0.3, offset: 0.8, pullSpeed: 60, hold: true });
    expect(scoreHand(rec, ex, 'pen').score).toBeLessThan(scoreHand(rec, ex, 'touchpad').score);
  });
  it('rangui skaičiuojamas prasčiausias iš paskutinių 20', () => {
    expect(rankScore(Array(19).fill(9.5))).toBeNull();
    expect(rankScore([...Array(19).fill(9.5), 8.9])).toBe(8.9);
  });
});
