/**
 * 1000 dūrių naršyklėje: kelios sėklos iš skirtingų klasių (kepenys, blužnis, kiti organai, kraujagyslė, pilvo siena).
 * Veiksmų seka gaunama tą patį dūrį sužaidus Node aplinkoje (atidaus chirurgo botas), tada pakartojama naršyklėje.
 * Naudojimas: npx tsx scripts/e2e-stab.ts [url]
 */
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createStabGame } from '../src/game/factory';
import { classify, pickStab } from '../src/game/stab';
import { playAnyStab } from '../src/game/stabBot';
import type { Action } from '../src/game/engine';

const require = createRequire(import.meta.url);
let pw: typeof import('playwright');
try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const url = process.argv[2] ?? 'http://localhost:8080/';
// MASTER=1 – meistro lygis (be patarimų, priėmimo sprendimas, klausimai „kodėl“)
const MASTER = process.env.MASTER === '1';
mkdirSync('shots', { recursive: true });

// Po vieną sėklą kiekvienai klasei
const want = (process.argv[3] ?? 'liver,spleen,organ,vessel,wall,heart,lung,chestwall,thigh,blast,head').split(',');
const CH = ['heart', 'lung', 'chestwall'] as const;
const onlyFor = (c: string) => (CH.includes(c as never) ? [...CH] : c === 'thigh' ? ['thigh'] : c === 'blast' ? ['blast'] : c === 'head' ? ['head'] : undefined);
const seeds: [string, number][] = [];
for (const c of want) {
  for (let s = 1; s < 5000; s++) {
    if (classify(createStabGame(s, false, onlyFor(c) as never).stab) === c) { seeds.push([c, s]); break; }
  }
}
// T34: šlaunis – arterija ir vena, vien raumuo
for (let s = 1; s < 5000; s++) {
  const st = createStabGame(s, false, ['thigh'] as never).stab;
  if (st.artery && st.hits.some((h) => h[0] === 'femvein')) { seeds.push(['thigh-arterija+vena', s]); break; }
}
for (let s = 1; s < 5000; s++) {
  const st = createStabGame(s, false, ['thigh'] as never).stab;
  if (!st.hits.length) { seeds.push(['thigh-raumuo', s]); break; }
}
const big = !process.argv[3];
// Dūris per abi ertmes: širdis ir pilvo organas, plautis ir pilvo organas
for (let s = 1; big && s < 8000; s++) {
  const st = createStabGame(s, false, [...CH] as never).stab;
  if (classify(st) === 'heart' && st.hits.some((h) => !['heart', 'lungR', 'lungL', 'aortaT', 'pulmTrunk', 'svc', 'ita'].includes(h[0]))) { seeds.push(['heart+pilvas', s]); break; }
}
for (let s = 1; big && s < 8000; s++) {
  const st = createStabGame(s, false).stab;
  if (['liver', 'organ', 'spleen'].includes(classify(st)) && st.hits.some((h) => ['lungR', 'lungL'].includes(h[0]))) { seeds.push(['pilvas+plautis', s]); break; }
}
const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const out: unknown[] = [];
const mouseMiss: string[] = [];
const errors: string[] = [];
for (const [cls, seed] of seeds) {
  // Veiksmų seka iš Node partijos
  const chestCase = cls === 'heart+pilvas' || CH.includes(cls as never);
  const thighCase = cls.startsWith('thigh');
  const blastCase = cls === 'blast';
  const headCase = cls === 'head';
  const { game, kind } = createStabGame(seed, MASTER, chestCase ? [...CH] as never : thighCase ? ['thigh'] as never : blastCase ? ['blast'] as never : headCase ? ['head'] as never : undefined);
  const acts: Action[] = [];
  const orig = game.apply.bind(game);
  (game as unknown as { apply: (a: Action) => unknown }).apply = (a: Action) => { acts.push(a); return orig(a); };
  playAnyStab(game, kind);
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  page.on('pageerror', (e) => errors.push(`${cls}: ${e}`));
  await page.goto(`${url}?mode=chirurgams&speed=6&seed=${seed}${chestCase ? '&case=chest' : thighCase ? '&case=thigh' : blastCase ? '&case=blast' : headCase ? '&case=head' : ''}${MASTER ? '&master=1' : ''}`);
  await page.waitForTimeout(800);
  await page.waitForFunction('!!(window.__startup && window.__startup.ready)', null, { timeout: 180000 }); // T26: įkėlimo langas
  await page.evaluate('window.__startup.menu && window.__startup.menu()'); // T29: įkėlimo langas lieka iki „Pradėti“ – testai eina per meniu
  await page.click(MASTER ? '#masterBtn' : '#solo');
  await page.waitForTimeout(1500);
  const waitIdle = async () => {
    for (let k = 0; k < 900; k++) {
      const b = await page.evaluate(() => { const s = (window as any).__game.snap(); return s && s.busy && s.phase !== 'ended'; });
      if (!b) return;
      await page.waitForTimeout(60);
    }
  };
  let shot = false;
  for (const a of acts) {
    const s = await page.evaluate(() => (window as any).__game.snap());
    if (!s || (s.phase === 'ended' && (a as { t: string }).t !== 'why')) break;
    if (a.t === 'begin' && s.phase !== 'prep') continue;
    // Pele: prieš veiksmą kiekviena krūtinės struktūra turi būti parenkama ekrane ten, kur ją rodo žymė
    if (a.t === 'use' && a.target && ['heart', 'lungR', 'lungL', 'pericardium', 'sternum', 'drainR', 'drainL', 'chest', 'thighskin', 'thighwound', 'tourniquet', 'femProx', 'femDist', 'femart', 'femvein', 'saphenous', 'scalp', 'scalpflap', 'skull', 'boneflap', 'hematoma', 'mma', 'dura'].includes(a.target)) {
      // Kamera turi nusistovėti (po operacijos pradžios ar srities pakeitimo ji slenka)
      await page.waitForTimeout(1500);
      let p = null;
      for (let k = 0; k < 50 && !p; k++) {
        p = await page.evaluate((id) => (window as any).__game.markerOf(id), a.target);
        if (!p) await page.waitForTimeout(100);
      }
      const picked = p ? await page.evaluate(([x, y]) => (window as any).__game.pickAt(x, y), [p.x, p.y]) : null;
      if (picked !== a.target) {
        mouseMiss.push(`${cls}:${a.target}→${picked} @${p ? `${Math.round(p.x)},${Math.round(p.y)}` : 'nėra'}`);
        await page.screenshot({ path: `shots/miss-${cls}-${a.target}.png` });
      }
    }
    await page.evaluate((x) => (window as any).__game.act(x), a as never);
    await waitIdle();
    if (!shot && a.t === 'use' && ((a.tool === 'hands' && a.target === 'knife') || (a.tool === 'tube'))) {
      await page.waitForTimeout(400);
      await page.screenshot({ path: `shots/stab-${cls}.png` });
      shot = true;
    }
    // Šlaunis: atlaisvinus turniketą (kontrolė virš ir žemiau) ir atkūrus kraujotaką
    if (thighCase && a.t === 'use' && ['tourniquet', 'femart', 'femvein', 'thighwound', 'calf'].includes(a.target) && ['hands', 'needle', 'shunt', 'cautery', 'scalpel'].includes(a.tool)) {
      await page.waitForTimeout(700);
      await page.screenshot({ path: `shots/stab-${cls}-${a.tool}-${a.target}.png` });
    }
    // Galva: lopas, kaulas pakeltas (hematoma), hematoma pašalinta (arterija), kaulas grąžintas
    if (headCase && a.t === 'use' && ['elevator', 'craniotome', 'suction', 'needle'].includes(a.tool) && ['scalpflap', 'boneflap', 'hematoma'].includes(a.target)) {
      await page.waitForTimeout(900);
      await page.screenshot({ path: `shots/stab-head-${a.tool}-${a.target}.png` });
    }
    // Sprogimas: tamponuota, skylės uždarytos, laikinas uždarymas
    if (blastCase && ((a.t === 'use' && a.tool === 'retractor') || a.t === 'decide' || a.t === 'tempClose')) {
      await page.waitForTimeout(900);
      await page.screenshot({ path: `shots/stab-blast-${a.t === 'use' ? 'tamponuota' : a.t === 'decide' ? 'skyles-uzdarytos' : 'laikinas-uzdarymas'}.png` });
    }
    if (a.t === 'use' && a.tool === 'retractor' && a.target === 'chest') {
      await page.waitForTimeout(800);
      await page.screenshot({ path: `shots/stab-${cls}-atverta.png` });
    }
  }
  for (let k = 0; k < 200; k++) {
    const ph = await page.evaluate(() => (window as any).__game.snap()?.phase);
    if (ph === 'ended') break;
    await page.waitForTimeout(200);
  }
  const s = await page.evaluate(() => (window as any).__game.snap());
  out.push({ cls, seed, stab: s.stab?.i, hits: s.stab?.hits.map((h: [string, number]) => h[0]).join('+'), caseId: s.caseId, survived: s.outcome?.survived, total: s.score?.total, node: game.score().total, ...(MASTER ? { masterPassed: s.masterScore?.passed ?? null, masterTotal: s.masterScore?.total ?? null, critical: s.masterScore?.critical ?? null, masterCase: s.master?.caseId ?? null, triage: s.master?.triage ?? null } : {}) });
  await page.close();
}
console.log(JSON.stringify({ out, mouseMiss, errors }, null, 1));
await browser.close();
process.exit(errors.length || out.some((o: any) => !o.survived || (MASTER && o.masterPassed === false)) ? 1 : 0);
