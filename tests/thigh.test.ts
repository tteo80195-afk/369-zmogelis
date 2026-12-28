import { describe, expect, it } from 'vitest';
import thighCase from '../src/cases/thigh-femoral.json';
import { validateCase } from '../src/game/caseTypes';
import { createForStab, createStabGame } from '../src/game/factory';
import { THIGH_POINTS, classify } from '../src/game/stab';
import { THIGH_WHY, ThighGame } from '../src/game/thigh';
import { playThigh, playThighRandom } from '../src/game/thighBot';
import { isValidAction } from '../src/game/engine';

describe('T34: šlaunies dūriai (anatomija)', () => {
  it('yra ≥ 200 šlaunies dūrių, apskaičiuotų per modelį; yra arterijos, venos ir vien raumens dūrių', () => {
    expect(THIGH_POINTS.length).toBeGreaterThanOrEqual(200);
    for (const p of THIGH_POINTS) {
      expect(p.i).toBeGreaterThanOrEqual(1000);
      expect(classify(p)).toBe('thigh');
      expect(Math.hypot(...p.d)).toBeCloseTo(1, 2);
      expect(p.d[1]).toBeLessThan(0);
      expect(['R', 'L']).toContain(p.leg);
      for (const [, mm] of p.hits) expect(mm).toBeLessThanOrEqual(p.len + 5);
    }
    const art = THIGH_POINTS.filter((p) => p.artery);
    expect(art.some((p) => p.artery === 'cfa')).toBe(true);
    expect(art.some((p) => p.artery === 'sfa')).toBe(true);
    expect(THIGH_POINTS.some((p) => !p.artery && p.hits.some((h) => h[0] === 'femvein'))).toBe(true);
    expect(THIGH_POINTS.some((p) => !p.hits.length)).toBe(true);
  });
  it('atvejo failas tvarkingas; kiekvienas žingsnis turi šaltinį', () => {
    expect(validateCase(thighCase)).toEqual([]);
    for (const s of thighCase.steps) expect(s.source.length).toBeGreaterThan(3);
  });
  it('?case=thigh duoda šlaunies partiją; atsitiktinėse partijose šlaunis taip pat pasitaiko', () => {
    const { game, kind } = createStabGame(7, false, ['thigh']);
    expect(kind).toBe('thigh');
    expect(game).toBeInstanceOf(ThighGame);
    expect(game.snapshot().region).toBe('thigh');
    let n = 0;
    for (let s = 1; s <= 200; s++) if (createStabGame(s, false).kind === 'thigh') n++;
    expect(n).toBeGreaterThan(5);
    expect(isValidAction({ t: 'noFasciotomy' })).toBe(true);
    expect(isValidAction({ t: 'prep', id: 'tqCheck' })).toBe(true);
  });
});

describe('T34: šlaunies partija', () => {
  it('atidus chirurgas laimi visus šlaunies dūrius (≥ 90)', () => {
    for (const p of THIGH_POINTS) {
      const { game } = createForStab(p, p.i + 1, false);
      playThigh(game as ThighGame);
      const s = game.score();
      expect(s.survived, `dūris ${p.i}: ${game.outcome?.reason}`).toBe(true);
      expect(s.total, `dūris ${p.i}`).toBeGreaterThanOrEqual(90);
    }
  }, 120_000);
  it('laikinas šuntas vietoj pakaitalo – taip pat laimima', () => {
    for (const p of THIGH_POINTS.filter((q) => q.artery && q.artery !== 'pfa').slice(0, 20)) {
      const { game } = createForStab(p, p.i + 3, false);
      playThigh(game as ThighGame, { shunt: true });
      expect((game as ThighGame).shunt).toBe(true);
      expect(game.score().total).toBeGreaterThanOrEqual(90);
    }
  });
  it('300 atsitiktinių partijų: nelaimi nė viena', () => {
    for (let s = 1; s <= 300; s++) {
      const p = THIGH_POINTS[(s * 7919) % THIGH_POINTS.length]!;
      const { game } = createForStab(p, s, false);
      playThighRandom(game as ThighGame, s * 104729);
      const sc = game.score();
      expect(sc.survived && sc.total >= 60, `sėkla ${s}: ${sc.total}`).toBe(false);
    }
  }, 120_000);
  it('turniketą atlaisvinus be proksimalinės kontrolės – staigus kraujavimas, būklė blogesnė', () => {
    for (const p of THIGH_POINTS.filter((q) => q.artery).slice(0, 10)) {
      const ok = createForStab(p, p.i, false).game as ThighGame;
      const early = createForStab(p, p.i, false).game as ThighGame;
      playThigh(ok);
      playThigh(early, { earlyRelease: true });
      expect(early.tqEarly).toBe(true);
      expect(early.physio.v.lostMl).toBeGreaterThan(ok.physio.v.lostMl + 400);
      expect(early.score().total).toBeLessThan(ok.score().total - 10);
      expect(early.critical).toContain('Turniketas atlaisvintas be proksimalinės kontrolės');
    }
  });
  it('po ilgos išemijos praleista fasciotomija baudžiama; nereikalinga – ne', () => {
    const long = THIGH_POINTS.map((p) => createForStab(p, p.i + 1, false).game as ThighGame).find((g) => g.fasciotomyIndicated())!;
    expect(long).toBeTruthy();
    const orig = long.apply.bind(long);
    (long as unknown as { apply: typeof long.apply }).apply = (a) => orig(a.t === 'use' && a.target === 'calf' ? { t: 'noFasciotomy' } : a);
    playThigh(long);
    expect(long.critical).toContain('Praleista fasciotomija');
    expect(long.score().total).toBeLessThanOrEqual(80);
  });
  it('arterijos kraujotakos neatkūrus – amputacija (kritinė klaida)', () => {
    const p = THIGH_POINTS.find((q) => q.artery)!;
    const g = createForStab(p, 11, false).game as ThighGame;
    const orig = g.apply.bind(g);
    (g as unknown as { apply: typeof g.apply }).apply = (a) => (a.t === 'use' && a.target === 'femart' && a.tool !== 'forceps' ? { ok: false, msg: '' } : orig(a));
    playThigh(g);
    expect(g.critical).toContain('Arterijos kraujotaka neatkurta');
    expect(g.score().total).toBeLessThan(60);
  });
});

describe('T37: šlaunis meistro lygyje', () => {
  it('atidus chirurgas (apžiūra, ultragarsas, operacinė, teisingi pagrindimai) išlaiko 60 šlaunies dūrių', () => {
    for (const p of THIGH_POINTS.slice(0, 60)) {
      const { game } = createForStab(p, p.i + 1, true);
      const g = game as ThighGame;
      expect(g.master).toBe(true);
      expect(g.apply({ t: 'hint' }).ok).toBe(false);
      playThigh(g);
      const m = g.masterScore();
      expect(m.passed, `dūris ${p.i}: ${m.critical.join('; ')} ${m.total}`).toBe(true);
      expect(g.snapshot().master?.caseId).toBe('thigh');
    }
  }, 60_000);
  it('300 atsitiktinių meistro partijų – neišlaiko nė viena', () => {
    for (let s = 1; s <= 300; s++) {
      const p = THIGH_POINTS[(s * 7919) % THIGH_POINTS.length]!;
      const { game } = createForStab(p, s, true);
      playThighRandom(game as ThighGame, s * 104729);
      expect((game as ThighGame).masterScore().passed, `sėkla ${s}`).toBe(false);
    }
  }, 120_000);
  it('kompiuterinė tomografija vietoj operacinės ir stebėjimas – kritinės klaidos; neteisingi pagrindimai −4', () => {
    const p = THIGH_POINTS.find((q) => q.artery)!;
    const ct = createForStab(p, 3, true).game as ThighGame;
    ct.apply({ t: 'triage', id: 'look' });
    const min0 = ct.tqMin;
    ct.apply({ t: 'triage', id: 'ct' });
    expect(ct.tqMin).toBe(min0 + 45);
    playThigh(ct);
    expect(ct.masterScore().passed).toBe(false);
    const obs = createForStab(p, 3, true).game as ThighGame;
    obs.apply({ t: 'triage', id: 'observe' });
    expect(obs.phase).toBe('ended');
    expect(obs.masterScore().critical).toContain('Pacientas su turniketu paliktas stebėti');
    const wrong = createForStab(p, 5, true).game as ThighGame;
    playThigh(wrong, { answerWhy: false });
    const ok = wrong.masterScore().total;
    THIGH_WHY.forEach((w, i) => wrong.apply({ t: 'why', i, choice: (w.correct + 1) % w.options.length }));
    expect(wrong.masterScore().total).toBeCloseTo(Math.max(0, ok - 4 * THIGH_WHY.length), 5);
  });
});
