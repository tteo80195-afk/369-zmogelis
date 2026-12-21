import { describe, expect, it } from 'vitest';
import { rankScore, scoreHand, sutureExercise, type Sample } from '../src/skill/handScore';

/** Sintetinis įrašas: tolygus judesys per dūrio taškus; noise – drebėjimas (mm), pullSpeed – siūlo traukimo greitis (mm/s). */
function record(opts: { noise: number; offset: number; pullSpeed: number; hold: boolean; seed?: number; continuous?: boolean; stepMm?: number }): Sample[] {
  const ex = sutureExercise();
  const out: Sample[] = [];
  let t = 0;
  let s = opts.seed ?? 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
  const step = (x: number, y: number, down: boolean, dtMs: number) => {
    t += dtMs;
    // continuous – drebėjimas kaip tolydi laiko funkcija (8–12 Hz), nepriklauso nuo įvykių dažnio
    const ts = t / 1000;
    const nx = opts.continuous ? Math.sin(2 * Math.PI * 9 * ts) * 0.7 + Math.sin(2 * Math.PI * 12.7 * ts + 1.3) * 0.5 : rnd();
    const ny = opts.continuous ? Math.cos(2 * Math.PI * 10.3 * ts + 0.4) * 0.7 + Math.sin(2 * Math.PI * 8.1 * ts + 2.1) * 0.5 : rnd();
    out.push({ t, x: x + nx * opts.noise, y: y + ny * opts.noise, down, hold: opts.hold && down });
  };
  let cx = 30, cy = 10;
  const moveTo = (x: number, y: number, down: boolean, speedMmS: number) => {
    const d = Math.hypot(x - cx, y - cy);
    const steps = Math.max(2, Math.ceil(d / (opts.stepMm ?? 0.5)));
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

describe('Rankos įvertis nepriklauso nuo kompiuterio greičio (5:05)', () => {
  const ex = sutureExercise();
  for (const [name, o] of [['lygus', { noise: 0.02, offset: 0, pullSpeed: 50, hold: true }], ['drebantis', { noise: 1.2, offset: 0, pullSpeed: 50, hold: true }], ['vidutinis', { noise: 0.4, offset: 0.5, pullSpeed: 60, hold: true }]] as const) {
    // Vidutinio drebėjimo riba plokščioje kreivės dalyje jautresnė: leidžiama ≤ 1,0 (žr. žurnalą)
    const tol = name === 'vidutinis' ? 1.0 : 0.5;
    it(`${name}: tas pats judesys greitame ir lėtame kompiuteryje – skirtumas ≤ ${tol}`, () => {
      // Ta pati tolydi ranka: greitas kompiuteris įvykius siunčia kas ~0,2 mm, lėtas – kas ~0,7 mm (iki ~35 ms)
      const fast = record({ ...o, continuous: true, stepMm: 0.2 });
      const slow = record({ ...o, continuous: true, stepMm: 0.7 });
      const a = scoreHand(fast, ex, 'mouse').score;
      const b = scoreHand(slow, ex, 'mouse').score;
      expect(Math.abs(a - b), `${a} vs ${b}`).toBeLessThanOrEqual(tol);
    });
  }
  it('per retas įrašas nevertinamas ir apie tai pranešama', () => {
    const r = scoreHand(record({ noise: 0.02, offset: 0, pullSpeed: 50, hold: true }).filter((_, i) => i % 6 === 0), ex, 'mouse');
    expect(r.error).toBeTruthy();
  });
});

describe('Siūlo traukimas lėtame kompiuteryje (6:00)', () => {
  const ex = sutureExercise();
  /** Lėtas kompiuteris: įvykiai sulipdomi (kas ~45 ms paskutinė padėtis), bet visi paspaudimai išlieka. */
  const coalesce = (rec: Sample[], ms: number) => {
    const out: Sample[] = [];
    for (const s of rec) {
      const last = out[out.length - 1];
      if (!last || s.down !== last.down || s.t - last.t >= ms) out.push(s);
    }
    return out;
  };
  it('lygus judesys: visi 4 traukimai įskaitomi ir greitame, ir lėtame kompiuteryje', () => {
    const rec = record({ noise: 0.02, offset: 0, pullSpeed: 50, hold: true, continuous: true, stepMm: 0.2 });
    const fast = scoreHand(rec, ex, 'mouse');
    const slow = scoreHand(coalesce(rec, 55), ex, 'mouse');
    expect(fast.details.pullsOk).toBe(4);
    expect(slow.details.pullsOk).toBe(4);
    expect(Math.abs(fast.score - slow.score)).toBeLessThanOrEqual(0.5);
    expect(slow.score).toBeGreaterThan(9);
  });
});
