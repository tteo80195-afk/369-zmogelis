import { describe, expect, it } from 'vitest';
import sourcesJson from '../src/firstaid/sources.json';
import type { FaSituation } from '../src/firstaid/types';
import { dueItems, judgeStop, scheduleHit, scheduleMiss, scoreSituation, validateSituation, visibleActions } from '../src/firstaid/engine';

const mods = import.meta.glob('../src/firstaid/situations/*.json', { eager: true }) as Record<string, { default: FaSituation }>;
const ALL = Object.values(mods).map((m) => m.default);
const known = new Set(Object.keys(sourcesJson));

describe('Ko nedaryti: situacijos (T16)', () => {
  it('įkeliamos iš aplanko be kodo keitimo (vaikams 1, 2, 7; suaugusiems 1, 4, 9)', () => {
    const ids = ALL.map((s) => `${s.audience}-${s.n}`).sort();
    for (const want of ['vaikams-1', 'vaikams-2', 'vaikams-7', 'suaugusiems-1', 'suaugusiems-4', 'suaugusiems-9']) expect(ids).toContain(want);
  });
  for (const s of ALL) {
    it(`${s.id}: schema, kiekvienas žalingas veiksmas turi pasekmę, priežastį, alternatyvą ir šaltinį`, () => {
      expect(validateSituation(s, known)).toEqual([]);
    });
  }
  it('vaikams rodomos tik eilutės su šaltiniu (needs_review paslėpta)', () => {
    for (const s of ALL.filter((x) => x.audience === 'vaikams')) {
      for (const a of visibleActions(s)) {
        expect(a.needs_review).not.toBe(true);
        expect(a.sources.length).toBeGreaterThan(0);
      }
      for (const t of s.tasks) expect(t.needs_review).not.toBe(true);
    }
  });
  it('gyvybei pavojingais atvejais 112 iškart', () => {
    const byKey = Object.fromEntries(ALL.map((s) => [`${s.audience}-${s.n}`, s]));
    expect(byKey['suaugusiems-1']!.call112).toBe('immediate');
    expect(byKey['suaugusiems-4']!.call112).toBe('immediate');
    expect(byKey['vaikams-1']!.call112).toBe('none');
  });
});

describe('Taškai: pusė už žalos išvengimą', () => {
  const s = ALL.find((x) => x.audience === 'suaugusiems' && x.n === 1)!;
  const harmful = s.actions.filter((a) => a.harmful).map((a) => a.id);
  it('viską atpažinus ir atlikus – 100', () => {
    const r = scoreSituation(s, { stop: judgeStop(s, new Set(harmful)), harmfulChosen: 0, taskQuality: [1, 1, 1], timeLeftFrac: 1 });
    expect(r.total).toBe(100);
    expect(r.harm).toBe(50);
  });
  it('nieko neatpažinus ir rinkusis žalingus – žalos dalis 0, nors veiksmai puikūs', () => {
    const r = scoreSituation(s, { stop: judgeStop(s, new Set()), harmfulChosen: 3, taskQuality: [1, 1, 1], timeLeftFrac: 1 });
    expect(r.harm).toBe(0);
    expect(r.total).toBe(50);
  });
});

describe('Kartojimas po 1, 3 ir 7 dienų', () => {
  const D = 86_400_000;
  it('suklysta klaida grįžta po 1, 3, 7 d. ir dingsta po trijų teisingų atpažinimų', () => {
    let items = scheduleMiss([], 'x', 'a', 0);
    expect(items[0]!.due).toBe(1 * D);
    expect(dueItems(items, 0.5 * D)).toHaveLength(0);
    expect(dueItems(items, 1 * D)).toHaveLength(1);
    items = scheduleHit(items, 'x', 'a', 1 * D);
    expect(items[0]!.due).toBe(1 * D + 3 * D);
    items = scheduleHit(items, 'x', 'a', 4 * D);
    expect(items[0]!.due).toBe(4 * D + 7 * D);
    items = scheduleHit(items, 'x', 'a', 11 * D);
    expect(items).toHaveLength(0);
  });
  it('vėl suklydus – iš naujo nuo 1 dienos', () => {
    let items = scheduleMiss([], 'x', 'a', 0);
    items = scheduleHit(items, 'x', 'a', D);
    items = scheduleMiss(items, 'x', 'a', 2 * D);
    expect(items[0]!.streak).toBe(0);
    expect(items[0]!.due).toBe(3 * D);
  });
});
