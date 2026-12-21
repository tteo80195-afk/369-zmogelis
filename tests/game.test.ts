import { describe, expect, it } from 'vitest';
import liver from '../src/cases/liver-knife.json';
import { validateCase, type CaseData } from '../src/game/caseTypes';
import { Game, type Action } from '../src/game/engine';
import { correctPlay } from '../src/game/script';

const C = liver as unknown as CaseData;

function seedFor(variant: string): number {
  for (let s = 1; s < 1000; s++) if (new Game(C, s).variant.id === variant) return s;
  throw new Error('nėra sėklos');
}

/** Atlieka veiksmus, tarp jų praleisdamas `gap` sekundžių. */
function play(g: Game, actions: Action[], gap = 4) {
  for (const a of actions) {
    g.apply(a);
    while (g.busy && g.phase !== 'ended') g.tick(0.5);
    g.tick(gap);
  }
}

describe('Atvejo failas', () => {
  it('atitinka schemą, 15 žingsnių su šaltiniais arba needs_review', () => {
    expect(validateCase(C)).toEqual([]);
    expect(C.steps).toHaveLength(15);
  });
  it('variantas priklauso tik nuo sėklos (vienodas abiem žaidėjams)', () => {
    expect(new Game(C, 42).variant.id).toBe(new Game(C, 42).variant.id);
  });
});

describe('Partija „Peilis kepenyse“', () => {
  for (const v of ['liver', 'gallbladder', 'duodenum']) {
    it(`teisinga eiga laimi (${v} variantas)`, () => {
      const g = new Game(C, seedFor(v));
      const choice = v === 'duodenum' ? 'damage' : 'definitive';
      play(g, correctPlay(g.variant.secondary, choice));
      expect(g.phase).toBe('ended');
      expect(g.outcome?.survived).toBe(true);
      expect(g.stepAt.every((x) => x !== null)).toBe(true);
      const s = g.score();
      expect(s.total).toBeGreaterThan(85);
      expect(s.parts.steps).toBeCloseTo(40, 5);
    });
  }

  it('laikinas uždarymas (žalos kontrolė) yra galima pabaiga', () => {
    const g = new Game(C, seedFor('liver'));
    play(g, correctPlay(null, 'damage'));
    expect(g.outcome?.survived).toBe(true);
    expect(g.f.tempClosed).toBe(true);
  });

  it('anksti ištrauktas peilis: −15 ir staigus kraujavimas, be veiksmų pacientas miršta', () => {
    const g = new Game(C, seedFor('liver'));
    g.apply({ t: 'use', tool: 'hands', target: 'knife' });
    expect(g.f.knifeEarly).toBe(true);
    g.tick(0.1);
    expect(g.physio.v.bleedMlMin).toBeGreaterThan(400);
    g.tick(600);
    expect(g.phase).toBe('ended');
    expect(g.outcome?.survived).toBe(false);
    const s = g.score();
    expect(s.total).toBeLessThanOrEqual(40);
    expect(s.deductions.some((d) => d.reason.includes('prieš atveriant pilvą') && d.points === 15)).toBe(true);
  });

  it('patarimai kainuoja po 2 taškus, trys lygiai', () => {
    const g = new Game(C, 1);
    const r1 = g.apply({ t: 'hint' });
    const r2 = g.apply({ t: 'hint' });
    const r3 = g.apply({ t: 'hint' });
    const r4 = g.apply({ t: 'hint' });
    expect([r1.ok, r2.ok, r3.ok, r4.ok]).toEqual([true, true, true, false]);
    expect(g.hintsUsed).toBe(3);
    expect(g.score().penalties).toBe(6);
  });

  it('paliktas tamponas: −15', () => {
    const g = new Game(C, seedFor('liver'));
    const acts = correctPlay(null, 'definitive').filter(
      (a) => !(a.t === 'use' && a.tool === 'forceps' && a.target === 'pelvis'),
    );
    play(g, acts);
    expect(g.deductions.some((d) => d.points === 15 && d.reason.includes('tamponas'))).toBe(true);
  });

  it('praleista antra žaizda: pacientas miršta po operacijos', () => {
    const g = new Game(C, seedFor('gallbladder'));
    const acts = correctPlay('gallbladder', 'definitive').filter(
      (a) => !(a.t === 'use' && a.tool === 'needle' && a.target === 'gallbladder'),
    );
    play(g, acts);
    expect(g.outcome?.survived).toBe(false);
    expect(g.score().total).toBeLessThanOrEqual(40);
  });

  it('galutinis sutvarkymas šaltam pacientui baigiasi mirtimi', () => {
    const g = new Game(C, seedFor('liver'));
    const acts = correctPlay(null, 'definitive');
    const i = acts.findIndex((a) => a.t === 'decide');
    play(g, acts.slice(0, i));
    g.physio.v.temp = 34.2;
    play(g, acts.slice(i));
    expect(g.f.damageIndicatedAtDecision).toBe(true);
    expect(g.outcome?.survived).toBe(false);
  });

  it('netinkamas instrumentas −1, sveikos struktūros sužalojimas nuo −3 iki −10', () => {
    const g = new Game(C, seedFor('liver'));
    play(g, correctPlay(null, 'definitive').slice(0, 10));
    g.apply({ t: 'use', tool: 'vascular', target: 'skin' });
    expect(g.wrongUses).toBe(1);
    g.apply({ t: 'use', tool: 'scalpel', target: 'hepatoduodenal' });
    expect(g.deductions.some((d) => d.points === 10)).toBe(true);
  });

  it('kiekvienas atimtas taškas turi paaiškinimą (T8)', () => {
    const g = new Game(C, seedFor('liver'));
    const acts = correctPlay(null, 'definitive');
    play(g, [{ t: 'hint' }, ...acts.slice(0, 12), { t: 'use', tool: 'stapler', target: 'liver' }, ...acts.slice(12)], 10);
    const s = g.score();
    const explained = s.deductions.reduce((x, d) => x + d.points, 0);
    expect(explained).toBeCloseTo(100 - s.total, 1);
    for (const d of s.deductions) expect(d.reason.length).toBeGreaterThan(5);
  });

  it('pasibaigus 15 minučių partija baigiasi', () => {
    const g = new Game(C, seedFor('liver'));
    play(g, correctPlay(null, 'definitive').slice(0, 30));
    g.tick(1000);
    expect(g.phase).toBe('ended');
  });
});

describe('Pjūvis paruošta linija', () => {
  it('per mažas pjūvis (< 80 % linijos) – technikos bauda −3 su paaiškinimu', () => {
    const g = new Game(C, 5);
    g.apply({ t: 'table', tool: 'set', on: true });
    g.apply({ t: 'begin' });
    g.apply({ t: 'use', tool: 'scalpel', target: 'skin', extent: 0.4 });
    expect(g.f.incision).toBe(true);
    const d = g.score().deductions.find((x) => x.reason.includes('Per mažas pjūvis'));
    expect(d?.points).toBe(3);
  });
  it('visas pjūvis – be baudos', () => {
    const g = new Game(C, 5);
    g.apply({ t: 'table', tool: 'set', on: true });
    g.apply({ t: 'begin' });
    g.apply({ t: 'use', tool: 'scalpel', target: 'skin', extent: 1 });
    expect(g.score().deductions.some((x) => x.reason.includes('Per mažas pjūvis'))).toBe(false);
  });
});

describe('Eilės tvarka: tik būtinos sąlygos', () => {
  it('praleidus tik peilio įtvirtinimą prarandamas tik to žingsnio įnašas (~97 tšk.)', () => {
    const g = new Game(C, seedFor('liver'));
    play(g, correctPlay(null, 'definitive').filter((a) => !(a.t === 'prep' && a.id === 'fixKnife')));
    const s = g.score();
    expect(g.stepAt.every((_, i) => g.orderOk(i))).toBe(true);
    expect(s.total).toBeGreaterThan(96);
    expect(s.total).toBeLessThan(98);
  });
  it('peilis ištrauktas prieš Pringle: staigus kraujavimas, daug didesnis netekimas', () => {
    const ok = new Game(C, seedFor('liver'));
    play(ok, correctPlay(null, 'definitive'));
    const g = new Game(C, seedFor('liver'));
    const acts = correctPlay(null, 'definitive');
    const k = acts.findIndex((a) => a.t === 'use' && a.target === 'knife');
    const knife = acts[k]!;
    const reordered = [...acts.slice(0, k - 3), knife, ...acts.slice(k - 3, k), ...acts.slice(k + 1)];
    play(g, reordered);
    expect(g.events.some((e) => e.text.includes('be Pringle'))).toBe(true);
    expect(g.physio.v.lostMl - ok.physio.v.lostMl).toBeGreaterThan(600);
    expect(g.score().total).toBeLessThan(ok.score().total - 5);
  });
});

describe('Veiksmų trukmė', () => {
  it('siuvimas trunka: kol siuvama, kito veiksmo atlikti negalima, kraujavimas sustoja tik pabaigoje', () => {
    const g = new Game(C, seedFor('liver'));
    const acts = correctPlay(null, 'definitive');
    const k = acts.findIndex((a) => a.t === 'use' && a.tool === 'needle' && a.target === 'liver');
    play(g, acts.slice(0, k));
    const r = g.apply(acts[k]!);
    expect(r.ok).toBe(true);
    expect(g.f.sutured).toBe(false);
    expect(g.apply({ t: 'use', tool: 'forceps', target: 'stomach' }).ok).toBe(false);
    g.tick(10);
    expect(g.f.sutured).toBe(false);
    g.tick(20);
    expect(g.f.sutured).toBe(true);
  });
  it('teisinga partija trunka bent 3 minutes operacijos laiko', () => {
    const g = new Game(C, seedFor('liver'));
    play(g, correctPlay(null, 'definitive'), 1);
    expect(g.outcome?.survived).toBe(true);
    expect(g.opTime).toBeGreaterThan(180);
  });
});

describe('Instrumentų stalas', () => {
  it('instrumento nėra ant stalo: slaugytoja atneša per 15 s, veiksmas neatliekamas', () => {
    const g = new Game(C, 5);
    g.apply({ t: 'table', tool: 'scalpel', on: true });
    g.apply({ t: 'begin' });
    g.apply({ t: 'use', tool: 'scalpel', target: 'skin' });
    expect(g.f.incision).toBe(true);
    const r = g.apply({ t: 'use', tool: 'scissors', target: 'peritoneum' });
    expect(r.ok).toBe(false);
    expect(g.busy?.label).toContain('Slaugytoja');
    g.tick(16);
    expect(g.f.peritoneumOpen).toBe(false);
    expect(g.f.table).toContain('scissors');
    g.apply({ t: 'use', tool: 'scissors', target: 'peritoneum' });
    while (g.busy) g.tick(0.5);
    expect(g.f.peritoneumOpen).toBe(true);
  });
  it('operacijos metu stalo keisti negalima', () => {
    const g = new Game(C, 5);
    g.apply({ t: 'begin' });
    expect(g.apply({ t: 'table', tool: 'set', on: true }).ok).toBe(false);
  });
});

describe('Praleistas žingsnis negadina kitų', () => {
  it('praleidus lauko paruošimą (3) pjūvis (4) lieka eilės tvarka; atlikus jį vėliau – ne', () => {
    const g = new Game(C, seedFor('liver'));
    play(g, correctPlay(null, 'definitive').filter((a) => !(a.t === 'prep' && a.id === 'prepWide')));
    expect(g.stepAt[2]).toBeNull();
    expect(g.orderOk(3)).toBe(true);
    expect(g.score().total).toBeGreaterThan(93);
  });
});

describe('Sprendimų svoris', () => {
  it('neperpylus kraujo krinta AKS ir uždarius pacientas miršta', () => {
    const g = new Game(C, seedFor('liver'));
    play(g, correctPlay(null, 'definitive').filter((a) => a.t !== 'pause'));
    expect(g.outcome?.survived).toBe(false);
    expect(g.score().total).toBeLessThanOrEqual(40);
  });
  it('kol vyksta veiksmas, skaičiuoti, drenuoti ar laikinai uždaryti negalima', () => {
    const g = new Game(C, seedFor('liver'));
    const acts = correctPlay(null, 'damage');
    const k = acts.findIndex((a) => a.t === 'use' && a.tool === 'forceps' && a.target === 'pelvis');
    play(g, acts.slice(0, k));
    g.apply(acts[k]!);
    expect(g.busy).not.toBeNull();
    expect(g.apply({ t: 'count' }).ok).toBe(false);
    expect(g.apply({ t: 'tempClose' }).ok).toBe(false);
    while (g.busy) g.tick(0.5);
    expect(g.f.packed).toHaveLength(0);
  });
});

describe('Staigus kraujavimas ištraukus peilį', () => {
  const upToKnife = (pringle: boolean) => {
    const g = new Game(C, seedFor('liver'));
    const acts = correctPlay(null, 'definitive');
    const k = acts.findIndex((a) => a.t === 'use' && a.target === 'knife');
    play(g, acts.slice(0, k).filter((a) => pringle || !(a.t === 'use' && a.tool === 'vascular')));
    return { g, knife: acts[k]! };
  };
  for (const pringle of [true, false]) {
    it(`netekimas lygus JSON reikšmei (${pringle ? 'su' : 'be'} Pringle), pritaikomas vieną kartą`, () => {
      const { g, knife } = upToKnife(pringle);
      const before = g.physio.v.lostMl;
      g.apply(knife);
      while (g.busy) g.tick(0.05);
      const burst = pringle ? C.bleeding.burstWithPringleMl : C.bleeding.burstNoPringleMl;
      // Per trukmę (4 s) dar prisideda nuolatinis kraujavimas, bet ne antras staigus netekimas
      const extra = g.physio.v.lostMl - before;
      expect(extra).toBeGreaterThanOrEqual(burst);
      expect(extra).toBeLessThan(burst + 60);
    });
  }
  it('be Pringle, bet greitai suspaudus, tamponavus ir susiuvus – išgyvena su mažesniu rezultatu', () => {
    const ok = new Game(C, seedFor('liver'));
    play(ok, correctPlay(null, 'definitive'));
    const g = new Game(C, seedFor('liver'));
    const acts = correctPlay(null, 'definitive').filter((a) => !(a.t === 'use' && a.tool === 'vascular'));
    const k = acts.findIndex((a) => a.t === 'use' && a.target === 'knife');
    // Iškart po peilio: tamponuoti kepenis, tada koaguliuoti ir siūti
    const fast = [...acts.slice(0, k + 1), { t: 'use', tool: 'sponges', target: 'liver' } as Action, ...acts.slice(k + 1)];
    play(g, fast, 2);
    expect(g.outcome?.survived).toBe(true);
    expect(g.score().total).toBeLessThan(ok.score().total - 3);
  });
});
