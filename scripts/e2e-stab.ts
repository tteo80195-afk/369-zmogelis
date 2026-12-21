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
mkdirSync('shots', { recursive: true });

// Po vieną sėklą kiekvienai klasei
const want = ['liver', 'spleen', 'organ', 'vessel', 'wall', 'heart', 'lung', 'chestwall'];
const seeds: [string, number][] = [];
for (let s = 1; s < 5000 && seeds.length < want.length; s++) {
  const c = classify(pickStab(s));
  if (want.includes(c) && !seeds.some((x) => x[0] === c)) seeds.push([c, s]);
}
const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const out: unknown[] = [];
const errors: string[] = [];
for (const [cls, seed] of seeds) {
  // Veiksmų seka iš Node partijos
  const { game, kind } = createStabGame(seed, false);
  const acts: Action[] = [];
  const orig = game.apply.bind(game);
  (game as unknown as { apply: (a: Action) => unknown }).apply = (a: Action) => { acts.push(a); return orig(a); };
  playAnyStab(game, kind);
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  page.on('pageerror', (e) => errors.push(`${cls}: ${e}`));
  await page.goto(`${url}?mode=chirurgams&speed=6&seed=${seed}`);
  await page.waitForTimeout(800);
  await page.click('#solo');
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
    if (!s || s.phase === 'ended') break;
    if (a.t === 'begin' && s.phase !== 'prep') continue;
    await page.evaluate((x) => (window as any).__game.act(x), a as never);
    await waitIdle();
    if (!shot && a.t === 'use' && ((a.tool === 'hands' && a.target === 'knife') || (a.tool === 'tube'))) {
      await page.screenshot({ path: `shots/stab-${cls}.png` });
      shot = true;
    }
  }
  for (let k = 0; k < 200; k++) {
    const ph = await page.evaluate(() => (window as any).__game.snap()?.phase);
    if (ph === 'ended') break;
    await page.waitForTimeout(200);
  }
  const s = await page.evaluate(() => (window as any).__game.snap());
  out.push({ cls, seed, stab: s.stab?.i, hits: s.stab?.hits.map((h: [string, number]) => h[0]).join('+'), caseId: s.caseId, survived: s.outcome?.survived, total: s.score?.total, node: game.score().total });
  await page.close();
}
console.log(JSON.stringify({ out, errors }, null, 1));
await browser.close();
process.exit(errors.length || out.some((o: any) => !o.survived) ? 1 : 0);
