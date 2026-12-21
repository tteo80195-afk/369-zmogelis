import { describe, expect, it } from 'vitest';
import sourcesJson from '../src/firstaid/sources.json';
import type { FaSituation } from '../src/firstaid/types';
import { applyVariant, dueItems, judgeStop, needs112Gate, scheduleHit, scheduleMiss, scoreSituation, validateSituation, visibleActions } from '../src/firstaid/engine';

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

describe('4:05 pastabos', () => {
  const byId = (id: string) => ALL.find((s) => s.id === id)!;
  it('suaugusiems, kai call112 = immediate, kitas veiksmas neatsiveria be 112', () => {
    for (const s of ALL.filter((x) => x.audience === 'suaugusiems' && x.call112 === 'immediate')) {
      expect(needs112Gate(s, 0, false, false)).toBe(true);
      expect(needs112Gate(s, 0, true, false)).toBe(false);
    }
    const mild = ALL.find((x) => x.audience === 'suaugusiems' && x.call112 !== 'immediate' && !x.tasks.some((t) => t.call112))!;
    expect(needs112Gate(mild, 0, false, false)).toBe(false);
  });
  it('vaikų užspringimas: žingsnyje „Nebegali kosėti“ reikalaujamas 112', () => {
    const s = byId('vaikai-06-uzspringo');
    const i = s.tasks.findIndex((t) => t.id === 'back');
    expect(s.tasks[i]!.choice).toContain('Nebegali kosėti');
    expect(needs112Gate(s, i, false, true)).toBe(true);
    expect(needs112Gate(s, 0, false, true)).toBe(false);
  });
  it('vaikų traukuliai: įžanga sako apie epilepsiją, pirmą kartą – 112 iškart; pabaigoje tikrinamas kvėpavimas', () => {
    const s = byId('vaikai-07-traukuliai');
    const first = applyVariant(s, 0.99);
    const epi = applyVariant(s, 0);
    expect(epi.intro).toContain('epilepsija');
    expect(first.intro).toContain('pirmą kartą');
    expect(first.call112).toBe('immediate');
    expect(needs112Gate(first, 1, false, true)).toBe(true);
    const ids = s.tasks.map((t) => t.id);
    expect(ids.indexOf('breath')).toBeGreaterThan(ids.indexOf('time'));
  });
  it('ledas ir dantų pasta ant nudegimo – su šaltiniu ir rodoma vaikams', () => {
    const s = byId('vaikai-01-nudegimas');
    const vis = visibleActions(s).map((a) => a.id);
    expect(vis).toContain('ice');
    expect(s.actions.find((a) => a.id === 'butter')!.text).toContain('dantų pasta');
  });
});

describe('5:05 pastabos', () => {
  const byId = (id: string) => ALL.find((s) => s.id === id)!;
  it('suaugusiųjų užspringimas: smūgių žingsnyje 112 privalomas', () => {
    const s = byId('suaugusiems-05-uzspringo');
    const i = s.tasks.findIndex((t) => t.id === 'back');
    expect(needs112Gate(s, i, false, false)).toBe(true);
  });
  it('suaugusiųjų traukuliai: nepažįstama – 112 iškart, pabaigoje kvėpavimas', () => {
    const s = byId('suaugusiems-12-traukuliai');
    expect(s.call112).toBe('immediate');
    expect(s.intro).toContain('Nežinote');
    const ids = s.tasks.map((t) => t.id);
    expect(ids.indexOf('breath')).toBeGreaterThan(ids.indexOf('time'));
  });
  it('vaikams „nepabunda“: paskutinis žingsnis – stebėti kvėpavimą', () => {
    expect(byId('vaikai-08-nepabunda').tasks.at(-1)!.choice).toContain('kvėpuoja');
  });
  it('vaikams „nuodai“: 112, nieko neliesti, parodyti pakuotę', () => {
    const s = byId('vaikai-09-nuodai');
    expect(s.call112).toBe('immediate');
    expect(s.tasks.map((t) => t.id)).toEqual(['call', 'notouch', 'show']);
    expect(s.tasks[0]!.text).toContain('112');
  });
  it('nubrozdinimas: pleistras ant purvinos nebesiūlomas po plovimo', () => {
    const s = byId('vaikai-03-nubrozdinimas');
    expect(s.actions.find((a) => a.id === 'noclean')!.until).toBe('rinse');
  });
});
