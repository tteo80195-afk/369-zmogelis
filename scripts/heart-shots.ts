/**
 * T35: širdies nuotraukos – atverta širdiplėvė (žaizda su pulsuojančiu kraujavimu), pirštas ant žaizdos, susiūta.
 * Naudojimas: npx tsx scripts/heart-shots.ts [url] [žyma]
 */
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { createStabGame } from '../src/game/factory';
import { playAnyStab } from '../src/game/stabBot';
import type { Action } from '../src/game/engine';

const require = createRequire(import.meta.url);
let pw: typeof import('playwright');
try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const url = process.argv[2] ?? 'http://localhost:8080/';
const tag = process.argv[3] ?? 't35';
const CH = ['heart', 'lung', 'chestwall'] as never;
let seed = 1;
for (; seed < 5000; seed++) { const st = createStabGame(seed, false, CH).stab; if (st.hits.some((h) => h[0] === 'heart')) break; }
const { game, kind } = createStabGame(seed, false, CH);
const acts: Action[] = [];
const orig = game.apply.bind(game);
(game as unknown as { apply: (a: Action) => unknown }).apply = (a: Action) => { acts.push(a); return orig(a); };
playAnyStab(game, kind);
const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(`${url}?mode=chirurgams&case=chest&seed=${seed}&q=high&autores=0&speed=4`);
await page.waitForFunction('!!(window.__startup && window.__startup.ready)', null, { timeout: 180000 });
await page.evaluate('window.__startup.menu && window.__startup.menu()');
await page.evaluate("document.getElementById('solo').click()");
await page.waitForTimeout(1500);
await page.evaluate("document.getElementById('coachSkip')?.click()");
const shot = async (name: string) => {
  // Kamera arti širdies (iš kojūgalio pusės, virš krūtinės)
  await page.evaluate(`(() => { const w = window.__world; const h = w.chestParts.get('heart'); const p = h.getWorldPosition(new h.position.constructor()); w.debugCamera([p.x + 0.015, p.y + 0.23, p.z + 0.07], [p.x, p.y, p.z - 0.01]); })()`);
  await page.mouse.move(1360, 760);
  await page.waitForTimeout(1800);
  await page.screenshot({ path: `docs/screens/${tag}-${name}.png` });
};
for (const a of acts) {
  await page.evaluate((x) => (window as any).__game.act(x), a as never);
  for (let k = 0; k < 600; k++) { if (!(await page.evaluate('(() => { const s = window.__game.snap(); return s && s.busy && s.phase !== "ended"; })()'))) break; await page.waitForTimeout(50); }
  if (a.t === 'use' && a.tool === 'scissors' && a.target === 'pericardium') await shot('zaizda');
  if (a.t === 'use' && a.tool === 'hands' && a.target === 'heart') await shot('pirstas');
  if (a.t === 'use' && a.tool === 'needle' && a.target === 'heart') { await shot('susiuta'); break; }
}
console.log(JSON.stringify({ seed, stab: game.stab?.i, errors }));
await browser.close();
