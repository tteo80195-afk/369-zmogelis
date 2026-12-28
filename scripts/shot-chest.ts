/**
 * Krūtinės vaizdo nuotraukos (T24): apžiūra prieš pjūvį, perpjautas krūtinkaulis, skėtiklis, atvertas perikardas.
 * Naudojimas: npx tsx scripts/shot-chest.ts [url] [sėkla=1]
 */
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createStabGame } from '../src/game/factory';
import { playAnyStab } from '../src/game/stabBot';
import type { Action } from '../src/game/engine';

const require = createRequire(import.meta.url);
let pw: typeof import('playwright');
try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const url = process.argv[2] ?? 'http://localhost:8080/';
const seed = Number(process.argv[3] ?? 1);
mkdirSync('shots', { recursive: true });
const CH = ['heart', 'lung', 'chestwall'];
const { game, kind } = createStabGame(seed, false, CH as never);
const acts: Action[] = [];
const orig = game.apply.bind(game);
(game as unknown as { apply: (a: Action) => unknown }).apply = (a: Action) => { acts.push(a); return orig(a); };
playAnyStab(game, kind);

const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(`${url}?mode=chirurgams&speed=6&seed=${seed}&case=chest`);
await page.waitForTimeout(800);
await page.waitForFunction('!!(window.__startup && window.__startup.ready)', null, { timeout: 180000 }); // T26: įkėlimo langas
await page.evaluate('window.__startup.menu && window.__startup.menu()'); // T29: įkėlimo langas lieka iki „Pradėti“ – testai eina per meniu
await page.click('#solo');
await page.waitForTimeout(1500);
const waitIdle = async () => {
  for (let k = 0; k < 900; k++) {
    const b = await page.evaluate(() => { const s = (window as any).__game.snap(); return s && s.busy && s.phase !== 'ended'; });
    if (!b) return;
    await page.waitForTimeout(60);
  }
};
const shot = async (name: string) => { await page.waitForTimeout(1800); await page.screenshot({ path: `shots/t24-${name}.png` }); };
let n = 0;
for (const a of acts) {
  const s = await page.evaluate(() => (window as any).__game.snap());
  if (!s || s.phase === 'ended') break;
  if (a.t === 'begin' && s.phase !== 'prep') continue;
  if (a.t === 'use' && a.tool === 'scalpel' && a.target === 'skin') await shot(`${seed}-1-pries-pjuvi`);
  await page.evaluate((x) => (window as any).__game.act(x), a as never);
  await waitIdle();
  if (a.t === 'use') {
    const key = `${a.tool}@${a.target}`;
    if (key === 'saw@sternum') await shot(`${seed}-2-krutinkaulis`);
    if (key === 'retractor@chest') await shot(`${seed}-3-sketiklis`);
    if (key === 'retractor@chest' && process.env.PROBE) {
      await page.waitForTimeout(1500);
      for (const id of ['heart', 'pericardium', 'lungL', 'lungR', 'aortaT']) {
        const p = await page.evaluate((i) => (window as any).__game.markerOf(i), id);
        const w = await page.evaluate((i) => { const m = (window as any).__world.markers.get(i); return m ? m.toArray().map((v: number) => +v.toFixed(3)) : null; }, id);
        const picked = p ? await page.evaluate(([x, y]) => (window as any).__game.pickAt(x, y), [p.x, p.y]) : null;
        const obj = p ? await page.evaluate(([x, y]) => (window as any).__game.objectAt(x, y), [p.x, p.y]) : null;
        console.log(id, JSON.stringify(p), JSON.stringify(w), picked, JSON.stringify(obj));
      }
    }
    if (key === 'scissors@pericardium') await shot(`${seed}-4-perikardas`);
    if (key === 'hands@knife') await shot(`${seed}-5-be-peilio`);
  }
  if (++n > 200) break;
}
console.log(JSON.stringify({ seed, kind, errors }));
await browser.close();
