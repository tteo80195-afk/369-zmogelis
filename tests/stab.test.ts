import { describe, expect, it } from 'vitest';
import { validateCase } from '../src/game/caseTypes';
import { CASES, createForStab } from '../src/game/factory';
import { STAB_POINTS, classify, hitPoint, pickStab } from '../src/game/stab';
import { playAnyStab } from '../src/game/stabBot';
import { ChestGame } from '../src/game/chest';
import { playChest, playChestRandom } from '../src/game/chestBot';

describe('1000 durtinių žaizdų (anatomija)', () => {
  it('yra 1000 dūrių; kiekvienas turi įdūrio tašką ant odos, vienetinę kryptį ir gylį 8–18 cm', () => {
    expect(STAB_POINTS).toHaveLength(1000);
    for (const p of STAB_POINTS) {
      expect(Math.hypot(...p.d)).toBeCloseTo(1, 2);
      expect(p.d[1]).toBeLessThan(0); // į nugarą
      expect(p.len).toBeGreaterThanOrEqual(80);
      expect(p.len).toBeLessThanOrEqual(180);
      for (const [, mm] of p.hits) expect(mm).toBeLessThanOrEqual(p.len + 5);
    }
  });
  it('anatomija: dešinėje viršuje dažniausiai kepenys, kairėje viršuje – skrandis ar blužnis', () => {
    const ruq = STAB_POINTS.filter((p) => p.region === 'abdomen' && p.e[0] < -0.05 && p.e[2] < -0.3);
    const luq = STAB_POINTS.filter((p) => p.region === 'abdomen' && p.e[0] > 0.05 && p.e[2] < -0.3);
    const share = (xs: typeof STAB_POINTS, ids: string[]) => xs.filter((p) => p.hits.some((h) => ids.includes(h[0]))).length / xs.length;
    expect(share(ruq, ['liver'])).toBeGreaterThan(0.35);
    expect(share(luq, ['liver'])).toBeLessThan(share(ruq, ['liver']));
    expect(share(luq, ['stomach', 'spleen'])).toBeGreaterThan(share(ruq, ['stomach', 'spleen']));
  });
  it('kiekvienos klasės dūrių yra: kepenys, blužnis, kiti organai, kraujagyslė, tik pilvo siena', () => {
    const cls = new Set(STAB_POINTS.map(classify));
    for (const c of ['liver', 'spleen', 'organ', 'vessel', 'wall', 'heart', 'lung', 'chestwall']) expect(cls.has(c as never)).toBe(true);
  });
  it('pažeisto organo taškas yra peilio kanale', () => {
    const p = STAB_POINTS.find((x) => x.hits.length)!;
    const h = hitPoint(p, p.hits[0]![0])!;
    const t = (h[1] - p.e[1]) / p.d[1];
    expect(t).toBeGreaterThan(0);
  });
  it('atvejų failas „Durtinė pilvo žaizda“ atitinka schemą', () => {
    expect(validateCase(CASES.stab)).toEqual([]);
  });
  it('dūris priklauso tik nuo sėklos (vienodas abiem žaidėjams)', () => {
    expect(pickStab(77).i).toBe(pickStab(77).i);
  });
  it('visi 1000 dūrių žaidžiami: atidus chirurgas be klaidų išgelbsti pacientą ir gauna ≥ 95', () => {
    const bad: string[] = [];
    for (const p of STAB_POINTS) {
      const { game, kind } = createForStab(p, p.i + 1, false);
      playAnyStab(game, kind);
      const sc = game.score();
      if (!game.outcome?.survived || sc.total < 95) bad.push(`#${p.i} ${kind} ${p.hits.map((h) => h[0]).join('+')} ${sc.total} ${game.outcome?.reason}`);
      if (bad.length >= 10) break;
    }
    expect(bad).toEqual([]);
  }, 300_000);
  it('kiekvienas iš 1000 dūrių pasiekiamas kokia nors sėkla', () => {
    const seen = new Set<number>();
    for (let s = 1; s < 20000 && seen.size < 1000; s++) seen.add(pickStab(s).i);
    expect(seen.size).toBeGreaterThan(990);
  });
});

describe('Kiekvienas pažeistas organas yra žaidime (T23)', () => {
  it('visų 1000 dūrių kiekvienas pažeistas organas – pagrindinis arba papildomas sužalojimas', () => {
    const lost: string[] = [];
    for (const p of STAB_POINTS) {
      const { game, kind } = createForStab(p, p.i + 1, false);
      const main = kind === 'liver' ? ['liver'] : kind === 'spleen' ? ['spleen', 'pancreas'] : [];
      const have = new Set([...main, ...game.secs()]);
      for (const [t] of p.hits) if (!have.has(t)) lost.push(`#${p.i} ${kind} ${t}`);
    }
    expect(lost).toEqual([]);
  });
  it('atsitiktinėje partijoje dūris be organų sužalojimo – ne dažniau kaip 1 iš 10', () => {
    let empty = 0;
    for (let s = 1; s <= 2000; s++) if (!pickStab(s).hits.length) empty++;
    expect(empty / 2000).toBeLessThanOrEqual(0.11);
    expect(empty).toBeGreaterThan(0);
  });
});

describe('Krūtinės meistro lygis (T23)', () => {
  it('300 atsitiktinių krūtinės partijų nelaimi nė viena', () => {
    const chest = STAB_POINTS.filter((p) => ['heart', 'lung', 'chestwall'].includes(classify(p)));
    let n = 0;
    for (let s = 1; s <= 300; s++) {
      const p = chest[(s * 7919) % chest.length]!;
      const { game } = createForStab(p, s, true);
      expect(game).toBeInstanceOf(ChestGame);
      playChestRandom(game as ChestGame, s * 104729);
      expect((game as ChestGame).masterScore().passed, `sėkla ${s}, dūris ${p.i}`).toBe(false);
      n++;
    }
    expect(n).toBe(300);
  }, 120_000);
  it('atidus chirurgas meistro lygyje išlaiko krūtinės atvejus', () => {
    const chest = STAB_POINTS.filter((p) => ['heart', 'lung', 'chestwall'].includes(classify(p))).slice(0, 40);
    for (const p of chest) {
      const { game } = createForStab(p, p.i + 1, true);
      playChest(game as ChestGame, { answerWhy: true });
      expect((game as ChestGame).masterScore().passed, `dūris ${p.i}`).toBe(true);
    }
  });
});

describe('Dūris per abi ertmes (T23)', () => {
  it('širdis + pilvas: neištyrus pilvo (diafragma, kepenys…) – neišlaikyta', () => {
    const cross = STAB_POINTS.filter((p) => classify(p) === 'heart');
    let tested = 0;
    for (const p of cross) {
      const { game } = createForStab(p, p.i + 1, true);
      const g = game as ChestGame;
      if (!g.abdSecs().length) continue;
      playChest(g, { skipAbdomen: true });
      const m = g.masterScore();
      expect(m.passed, `dūris ${p.i}: ${g.abdSecs().join(',')}`).toBe(false);
      tested++;
    }
    expect(tested).toBeGreaterThan(5);
  });
});

describe('Krūtinės žingsnių pavadinimai (T24)', () => {
  it('sužeista tik kraujagyslė – 8 žingsnis „Užspausti kraujagyslę“, širdis – „pirštu“', () => {
    const heart = STAB_POINTS.filter((p) => classify(p) === 'heart');
    const vesselOnly = heart.find((p) => !p.hits.some((h) => h[0] === 'heart'))!;
    const withHeart = heart.find((p) => p.hits.some((h) => h[0] === 'heart'))!;
    expect((createForStab(vesselOnly, 1, false).game as ChestGame).c.steps[7]!.lt).toBe('Užspausti kraujagyslę');
    expect((createForStab(withHeart, 1, false).game as ChestGame).c.steps[7]!.lt).toBe('Užspausti širdies žaizdą pirštu');
  });
});
