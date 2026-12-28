/** Programos blokai naršyklėje: „Krizės“ (5 iš 5) ir „Anatomija be užrašų“ (spustelėjimai 3D scenoje). */
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const require = createRequire(import.meta.url);
let pw: typeof import('playwright');
try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const url = process.argv[2] ?? 'http://localhost:8080/';
const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(`${url}?mode=chirurgams`);
await page.waitForTimeout(1500);
// Krizės
await page.waitForFunction('!!(window.__startup && window.__startup.ready)', null, { timeout: 180000 }); // T26: įkėlimo langas
await page.evaluate('window.__startup.menu && window.__startup.menu()'); // T29: įkėlimo langas lieka iki „Pradėti“ – testai eina per meniu
await page.click('#progBtn');
await page.click('button[data-drill="b5"]');
const cases = await page.evaluate(() => (window as any).__crisisCases as { damage: boolean }[]);
for (const c of cases) {
  await page.click(c.damage ? '#crDmg' : '#crDef');
  await page.click('#crNext');
}
const crisis = await page.evaluate(() => (window as any).__crisisLast);
await page.screenshot({ path: 'shots/program-krizes.png' });
await page.click('#crClose');
// Anatomija
await page.waitForSelector('button[data-drill="b2"]');
await page.click('button[data-drill="b2"]');
await page.waitForTimeout(2500);
let misses = 0;
for (let k = 0; k < 25; k++) {
  const q = await page.evaluate(() => (window as any).__quiz());
  if (!q) break;
  const p = await page.evaluate((id) => (window as any).__game.markerOf(id), q.want);
  if (!p) { misses++; await page.waitForTimeout(5200); continue; }
  const picked = await page.evaluate(([x, y]) => (window as any).__game.pickAt(x, y), [p.x, p.y]);
  if (picked !== q.want) misses++;
  if (k === 3) await page.screenshot({ path: 'shots/program-anatomija.png' });
  await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(250);
}
const quiz = await page.evaluate(() => (window as any).__quizLast);
await page.click('#quizBack');
await page.waitForFunction('!!(window.__startup && window.__startup.ready)', null, { timeout: 180000 }); // T26: įkėlimo langas
await page.evaluate('window.__startup.menu && window.__startup.menu()'); // T29: įkėlimo langas lieka iki „Pradėti“ – testai eina per meniu
await page.click('#progBtn');
const table = await page.locator('.debrief-card table').innerText();
console.log(JSON.stringify({ crisis, quiz, misses, table: table.split('\n').filter((l) => /Anatomija|Krizės|iš eilės|išlaikyta/.test(l)).slice(0, 8), errors }, null, 1));
await browser.close();
process.exit(crisis?.passed && quiz?.passed && !errors.length ? 0 : 1);
