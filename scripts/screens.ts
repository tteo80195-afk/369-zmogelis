/**
 * Galutinės 5 ekrano nuotraukos (1920×1080, aukšta kokybė) į docs/screens/:
 * 1 pradžia, 2 pasiruošimas, 3 atvertas pilvas su kraujavimu, 4 kraujavimas sustabdytas, 5 aptarimas.
 * Naudojimas: npx tsx scripts/screens.ts [url]
 */
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { correctPlay } from '../src/game/script';

const require = createRequire(import.meta.url);
let pw: typeof import('playwright');
try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const url = process.argv[2] ?? 'http://localhost:8080/';
const out = 'docs/screens';
mkdirSync(out, { recursive: true });
const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto(`${url}?case=liver&q=high&autores=0&speed=6&seed=7`);
await page.waitForTimeout(2500);
await page.screenshot({ path: `${out}/1-pradzia.png` });
await page.waitForFunction('!!(window.__startup && window.__startup.ready)', null, { timeout: 180000 }); // T26: įkėlimo langas
await page.evaluate('window.__startup.menu && window.__startup.menu()'); // T29: įkėlimo langas lieka iki „Pradėti“ – testai eina per meniu
await page.click('#solo');
await page.waitForTimeout(1500);
const act = async (a: unknown) => {
  await page.evaluate((a) => (window as any).__game.act(a), a as any);
  for (let k = 0; k < 400; k++) {
    await page.waitForTimeout(100);
    if (!(await page.evaluate(() => (window as any).__game.snap()?.busy))) break;
  }
};
const acts = correctPlay(null, 'definitive');
for (const a of acts.slice(0, 5)) await act(a);
await page.mouse.move(1150, 520);
await page.waitForTimeout(1500);
await page.screenshot({ path: `${out}/2-pasiruosimas.png` });
const knife = acts.findIndex((a) => a.t === 'use' && a.target === 'knife');
for (const a of acts.slice(5, knife + 1)) await act(a);
await page.keyboard.press('7');
await page.mouse.move(900, 470);
await page.waitForTimeout(1200);
await page.screenshot({ path: `${out}/3-kraujavimas.png` });
const suture = acts.findIndex((a) => a.t === 'use' && a.tool === 'needle' && a.target === 'liver');
for (const a of acts.slice(knife + 1, suture + 1)) await act(a);
await page.keyboard.press('3');
await page.mouse.move(1000, 520);
await page.waitForTimeout(1500);
await page.screenshot({ path: `${out}/4-sustabdyta.png` });
for (const a of acts.slice(suture + 1)) await act(a);
await page.waitForTimeout(2500);
await page.screenshot({ path: `${out}/5-aptarimas.png` });
const s = await page.evaluate(() => (window as any).__game.snap());
console.log(JSON.stringify({ phase: s.phase, total: s.score?.total, outcome: s.outcome }));
await browser.close();
