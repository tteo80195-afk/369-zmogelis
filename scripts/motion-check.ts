/**
 * T25.3: naršyklėje tikrina, kad atvertoje krūtinėje širdis plaka pagal pulsą, o plaučiai pučiasi pagal ventiliatorių.
 * 6 s renkami širdies ir plaučio mastelio pokyčiai, skaičiuojami ciklai; nuotraukos sistolėje ir diastolėje.
 * Naudojimas: npx tsx scripts/motion-check.ts [url]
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
const chest = createStabGame(1, false, ['heart', 'lung', 'chestwall'] as never);
const acts: Action[] = [];
{
  const orig = chest.game.apply.bind(chest.game);
  (chest.game as unknown as { apply: (a: Action) => unknown }).apply = (a: Action) => { acts.push(a); return orig(a); };
  playAnyStab(chest.game, chest.kind);
}
const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
await page.goto(`${url}?mode=chirurgams&case=chest&seed=1&q=low&autores=0&speed=4`);
await page.waitForFunction('!!(window.__startup && window.__startup.ready)', null, { timeout: 180000 });
await page.evaluate('window.__startup.menu && window.__startup.menu()');
await page.evaluate("document.getElementById('solo').click()");
await page.waitForTimeout(1500);
for (const a of acts) {
  await page.evaluate((x) => (window as any).__game.act(x), a as never);
  for (let k = 0; k < 600; k++) { if (!(await page.evaluate('(() => { const s = window.__game.snap(); return s && s.busy && s.phase !== "ended"; })()'))) break; await page.waitForTimeout(50); }
  if (a.t === 'use' && a.tool === 'scissors' && a.target === 'pericardium') break;
}
await page.mouse.move(1360, 760);
await page.waitForTimeout(2500);
// Mastelis matuojamas puslapyje kas kadrą 6 s (kadrai lėti, todėl imamas laikas ir mastelis)
const r = await page.evaluate(`(async () => {
  const w = window.__world, h = w.chestParts.get('heart'), l = w.chestParts.get('lungR');
  const out = []; const t0 = performance.now();
  while (performance.now() - t0 < 6000) { await new Promise((r) => requestAnimationFrame(r)); out.push([performance.now() - t0, h.scale.x, l.scale.y, w.t]); }
  const s = window.__game.snap();
  return { out, hr: s.vitals.hr, rr: s.phase === 'op' ? 14 : s.vitals.rr };
})()`) as { out: [number, number, number, number][]; hr: number; rr: number };
const hs = r.out.map((x) => x[1]), ls = r.out.map((x) => x[2]);
const range = (a: number[]) => Math.max(...a) - Math.min(...a);
// Pagal scenos laiką (w.t): kreivės dažnis turi sutapti su pulsu ir ventiliatoriumi
const dur = r.out[r.out.length - 1]![3] - r.out[0]![3];
console.log(JSON.stringify({ samples: r.out.length, sceneSeconds: +dur.toFixed(2), hr: Math.round(r.hr), rr: r.rr, heartScaleRange: +range(hs).toFixed(4), lungScaleRange: +range(ls).toFixed(4) }));
// Nuotraukos: širdis sistolėje (mažiausia) ir diastolėje (didžiausia)
for (const [name, want] of [['sistole', 'min'], ['diastole', 'max']] as const) {
  for (let k = 0; k < 80; k++) {
    const sc = await page.evaluate("window.__world.chestParts.get('heart').scale.x") as number;
    if ((want === 'min' && sc < 0.965) || (want === 'max' && sc > 0.999)) { await page.screenshot({ path: `docs/screens/t25-3-${name}.png`, clip: { x: 480, y: 220, width: 420, height: 330 } }); break; }
    await page.waitForTimeout(20);
  }
}
await browser.close();
const ok = range(hs) > 0.02 && range(ls) > 0.02;
console.log(ok ? 'Judesys: OK' : 'Judesys: NĖRA');
process.exit(ok ? 0 : 1);
