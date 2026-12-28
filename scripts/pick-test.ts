/** Ar kiekvieną struktūrą galima pasirinkti pele jos vietoje (atvertas pilvas). */
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const require = createRequire(import.meta.url);
let pw: typeof import('playwright');
try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const [vw, vh] = (process.argv[3] ?? '1600x900').split('x').map(Number) as [number, number];
const page = await browser.newPage({ viewport: { width: vw, height: vh } });
await page.goto((process.argv[2] ?? 'http://localhost:8080/') + '?autores=0&speed=8');
await page.waitForTimeout(1500);
await page.waitForFunction('!!(window.__startup && window.__startup.ready)', null, { timeout: 180000 }); // T26: įkėlimo langas
await page.evaluate('window.__startup.menu && window.__startup.menu()'); // T29: įkėlimo langas lieka iki „Pradėti“ – testai eina per meniu
await page.click('#solo');
const A = (a: any) => page.evaluate((a: any) => (window as any).__game.act(a), a);
for (const a of [{ t: 'table', tool: 'set', on: true }, { t: 'begin' }, { t: 'use', tool: 'scalpel', target: 'skin' }, { t: 'use', tool: 'scissors', target: 'peritoneum' }, { t: 'use', tool: 'suction', target: 'abdomen' }]) {
  await A(a);
  for (let k = 0; k < 200; k++) {
    if (!(await page.evaluate(() => (window as any).__game.snap()?.busy))) break;
    await page.waitForTimeout(100);
  }
}
await page.waitForTimeout(2500);
const ids = ['liver', 'gallbladder', 'stomach', 'duodenum', 'bowel', 'kidney', 'diaphragm', 'falciform', 'hepatoduodenal', 'bileduct', 'knife', 'quad_RUQ', 'quad_LUQ', 'quad_RLQ', 'quad_LLQ', 'pelvis', 'abdomen'];
const res: Record<string, string> = {};
let bad = 0;
for (const id of ids) {
  const r = await page.evaluate((id) => {
    const g = (window as any).__game;
    const p = g.markerOf ? g.markerOf(id) : g.screenOf(id);
    return p ? { p, got: g.pickAt(p.x, p.y) } : null;
  }, id);
  const ok = r?.got === id;
  if (!ok) bad++;
  res[id] = ok ? 'gerai' : `NE (${r?.got ?? 'nieko'})`;
}
console.log(JSON.stringify(res, null, 1));
await browser.close();
process.exit(bad ? 1 : 0);
