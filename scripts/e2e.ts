/**
 * Visos partijos patikra naršyklėje (Playwright): pradžios ekranas → pasiruošimas → operacija → aptarimas.
 * Naudojimas: npx tsx scripts/e2e.ts [url] [ekrano nuotraukų aplankas]
 */
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { correctPlay } from '../src/game/script';
import type { Snapshot } from '../src/game/engine';

const require = createRequire(import.meta.url);
let pw: typeof import('playwright');
try {
  pw = require('playwright');
} catch {
  pw = require(execSync('npm root -g').toString().trim() + '/playwright');
}

const url = process.argv[2] ?? 'http://localhost:8080/';
const out = process.argv[3] ?? 'shots';
mkdirSync(out, { recursive: true });

const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
await page.goto(url + '?speed=8&case=liver');
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/1-pradzia.png` });
await page.waitForFunction('!!(window.__startup && window.__startup.ready)', null, { timeout: 180000 }); // T26: įkėlimo langas
await page.evaluate('window.__startup.menu && window.__startup.menu()'); // T29: įkėlimo langas lieka iki „Pradėti“ – testai eina per meniu
await page.click('#solo');
await page.waitForTimeout(1500);
await page.screenshot({ path: `${out}/2-pasiruosimas.png` });

const waitIdle = async () => {
  for (let k = 0; k < 600; k++) {
    const b = await page.evaluate(() => { const s = (window as any).__game.snap(); return s && s.busy && s.phase !== 'ended'; });
    if (!b) return;
    await page.waitForTimeout(100);
  }
};
const snap = () => page.evaluate(() => (window as any).__game.snap() as Snapshot);
const s0 = await snap();
const secondary = s0.variant.secondaries ?? s0.variant.secondary;
const choice = s0.variant.contamination ? 'damage' : 'definitive';
const actions = correctPlay(secondary, choice);
// Tikri pelės paspaudimai: pradėti operaciją mygtuku, pasirinkti skalpelį klavišu, paspausti odą.
await page.evaluate(() => (window as any).__game.act({ t: 'prep', id: 'fixKnife' }));
await page.click('button[data-act="table:set"]');
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/2-pasiruosimas.png` });
await page.click('button[data-act="begin"]');
await page.waitForTimeout(1800);
await page.keyboard.press('1');
const skin = await page.evaluate(() => (window as any).__game.screenOf('skin'));
const ends = await page.evaluate(() => (window as any).__game.incisionEnds());
await page.mouse.move(ends.a.x, ends.a.y);
await page.mouse.down();
for (let k = 1; k <= 20; k++) {
  await page.mouse.move(ends.a.x + ((ends.b.x - ends.a.x) * k) / 20, ends.a.y + ((ends.b.y - ends.a.y) * k) / 20);
  await page.waitForTimeout(30);
}
await page.mouse.up();
await page.waitForTimeout(800);
const clicked = await snap();
if (!clicked.flags.incision) {
  console.error('Pelės paspaudimas ant odos nepadarė pjūvio', skin);
  process.exit(1);
}
console.log('Pelė: pjūvis padarytas vedant skalpelį linija', skin, 'dalis', clicked.incisionExtent);
await page.waitForTimeout(1200);
await page.screenshot({ path: `${out}/2b-pjuvis.png` });
let i = 0;
for (const a of actions) {
  await page.evaluate((a) => (window as any).__game.act(a), a as any);
  await page.waitForTimeout(120);
  await waitIdle();
  i++;
  if (a.t === 'use' && a.tool === 'hands' && a.target === 'liver') {
    await page.mouse.move(800, 450);
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${out}/3-operacija.png` });
  }
  if (a.t === 'use' && a.tool === 'needle' && a.target === 'liver') {
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${out}/4-sustabdyta.png` });
  }
}
await page.waitForTimeout(1500);
const end = await snap();
await page.screenshot({ path: `${out}/5-aptarimas.png` });
const perf = await page.evaluate(() => (window as any).__perf.snapshot());
console.log(JSON.stringify({ actions: i, variant: end.variant.id, phase: end.phase, outcome: end.outcome, total: end.score?.total, stepsDone: end.stepsDone, perf, errors }, null, 1));
await browser.close();
if (end.phase !== 'ended' || !end.outcome?.survived || errors.length) process.exit(1);
