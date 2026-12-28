import { describe, expect, it } from 'vitest';
import headCase from '../src/cases/head-edh.json';
import { validateCase } from '../src/game/caseTypes';
import { createForStab, createStabGame } from '../src/game/factory';
import { HEAD_POINTS, classify } from '../src/game/stab';
import { HEAD_WHY, HeadGame } from '../src/game/head';
import { playHead, playHeadRandom } from '../src/game/headBot';
import { isValidAction } from '../src/game/engine';

describe('4 atvejis: epidurinė hematoma', () => {
  it('200 variantų (abi pusės, tūris 35–60 ml); atvejo failas tvarkingas', () => {
    expect(HEAD_POINTS).toHaveLength(200);
    expect(HEAD_POINTS.some((p) => p.head!.side === 'R') && HEAD_POINTS.some((p) => p.head!.side === 'L')).toBe(true);
    for (const p of HEAD_POINTS) { expect(classify(p)).toBe('head'); expect(p.head!.v0).toBeGreaterThanOrEqual(35); expect(p.head!.v0).toBeLessThanOrEqual(60); }
    expect(validateCase(headCase)).toEqual([]);
    expect(isValidAction({ t: 'prep', id: 'repeatCT' })).toBe(true);
    const { game, kind } = createStabGame(3, false, ['head']);
    expect(kind).toBe('head');
    expect(game.snapshot().region).toBe('head');
  });
  it('atidus chirurgas laimi visus 200 variantų (≥ 90), be smegenų užstrigimo', () => {
    for (const p of HEAD_POINTS) {
      const g = createForStab(p, p.i + 1, false).game as HeadGame;
      playHead(g);
      const s = g.score();
      expect(s.survived, `variantas ${p.i}: ${g.outcome?.reason}`).toBe(true);
      expect(g.herniatedAt).toBeNull();
      expect(s.total).toBeGreaterThanOrEqual(90);
    }
  }, 120_000);
  it('lemiama klaida: delsimas (pakartotinė KT), kai vyzdžiai nevienodi – kritinė klaida', () => {
    for (const p of HEAD_POINTS.slice(0, 40)) {
      const g = createForStab(p, p.i + 1, false).game as HeadGame;
      playHead(g, { repeatCT: true });
      expect(g.critical).toContain('Delsta, kai vyzdžiai nevienodi (pakartotinė kompiuterinė tomografija)');
      expect(g.score().total).toBeLessThan(80);
    }
  });
  it('vyzdžiai: hematomai didėjant tampa nevienodi, vėliau – užstrigimas ir mirtis', () => {
    const g = createForStab(HEAD_POINTS[0]!, 1, false).game as HeadGame;
    expect(['lygūs', 'nevienodi']).toContain(g.pupils());
    for (let i = 0; i < 120 && g.phase !== 'ended'; i++) g.tick(10);
    expect(g.outcome?.survived).toBe(false);
    expect(g.outcome?.reason).toMatch(/užstrigimas/);
  });
  it('neužkrešuota arterija – hematoma susikaupia vėl, mirtis', () => {
    const g = createForStab(HEAD_POINTS[5]!, 9, false).game as HeadGame;
    playHead(g, { skipMma: true });
    expect(g.outcome?.survived).toBe(false);
    expect(g.critical).toContain('Neužkrešuota vidurinė smegenų dangalų arterija');
  });
  it('300 atsitiktinių nelaimi; meistro lygyje atidus išlaiko, atsitiktinis – ne', () => {
    for (let s = 1; s <= 300; s++) {
      const p = HEAD_POINTS[(s * 7919) % HEAD_POINTS.length]!;
      const g = createForStab(p, s, s % 2 === 0).game as HeadGame;
      playHeadRandom(g, s * 104729);
      expect(g.score().survived && g.score().total >= 60, `sėkla ${s}`).toBe(false);
      if (g.master) expect(g.masterScore().passed).toBe(false);
    }
    for (const p of HEAD_POINTS.slice(0, 40)) {
      const g = createForStab(p, p.i + 1, true).game as HeadGame;
      playHead(g);
      expect(g.masterScore().passed, `${p.i}: ${g.masterScore().critical.join('; ')}`).toBe(true);
      expect(g.why).toEqual(HEAD_WHY.map((w) => w.correct));
    }
  }, 120_000);
});
