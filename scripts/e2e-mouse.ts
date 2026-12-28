/**
 * Visa partija tik pele ir klaviatūra (kaip žmogus): mygtukai, instrumentų klavišai, paspaudimai ant struktūrų,
 * pjūvis vedant skalpelį. Naudojimas: npx tsx scripts/e2e-mouse.ts [url] [aplankas]
 */
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { correctPlay } from '../src/game/script';
import { TOOL_BY_ID } from '../src/game/data';
import type { Snapshot } from '../src/game/engine';

const require = createRequire(import.meta.url);
let pw: typeof import('playwright');
try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const url = process.argv[2] ?? 'http://localhost:8080/';
const out = process.argv[3] ?? 'shots';
const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const [vw, vh] = (process.argv[5] ?? '1280x720').split('x').map(Number) as [number, number];
const page = await browser.newPage({ viewport: { width: vw, height: vh } });
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(url + `?case=liver&q=low&autores=0&speed=${process.argv[6] ?? 8}${process.argv[4] ? `&seed=${process.argv[4]}` : ''}`);
await page.waitForTimeout(1500);
await page.waitForFunction('!!(window.__startup && window.__startup.ready)', null, { timeout: 180000 }); // T26: įkėlimo langas
await page.evaluate('window.__startup.menu && window.__startup.menu()'); // T29: įkėlimo langas lieka iki „Pradėti“ – testai eina per meniu
await page.click('#solo');
await page.waitForTimeout(600);
const waitIdle = async () => {
  for (let k = 0; k < 600; k++) {
    const b = await page.evaluate(() => { const s = (window as any).__game.snap(); return s && s.busy && s.phase !== 'ended'; });
    if (!b) return;
    await page.waitForTimeout(100);
  }
};
const snap = () => page.evaluate(() => (window as any).__game.snap() as Snapshot);
const s0 = await snap();
const choice = s0.variant.contamination ? 'damage' : 'definitive';
const acts = correctPlay(s0.variant.secondaries ?? s0.variant.secondary, choice);
const fails: string[] = [];
let shot = 0;
const clickBtn = async (sel: string) => {
  try {
    await page.click(sel, { timeout: 8000 });
  } catch {
    const st = await page.evaluate(() => { const s = (window as any).__game.snap(); return { phase: s.phase, busy: s.busy, out: s.outcome, ev: s.events.slice(-8).map((e: any) => `${e.t} ${e.text}`), html: document.getElementById('acts')?.innerText }; });
    console.log(JSON.stringify({ missing: sel, st }, null, 1));
    await browser.close();
    process.exit(1);
  }
};
for (const a of acts) {
  if (a.t === 'prep') await clickBtn(`button[data-act="prep:${a.id}"]`);
  else if (a.t === 'table') await clickBtn('button[data-act="table:set"]');
  else if (a.t === 'begin') { await clickBtn('button[data-act="begin"]'); await page.waitForTimeout(1800); }
  else if (a.t === 'decide') await clickBtn(`button[data-act="decide:${a.choice}"]`);
  else if (a.t === 'pause' || a.t === 'count' || a.t === 'drain' || a.t === 'tempClose') await clickBtn(`button[data-act="${a.t}"]`);
  else if (a.t === 'use') {
    await page.keyboard.press(TOOL_BY_ID[a.tool].key);
    if (a.tool === 'scalpel' && a.target === 'skin') {
      const e = await page.evaluate(() => (window as any).__game.incisionEnds());
      await page.mouse.move(e.a.x, e.a.y);
      await page.mouse.down();
      for (let k = 1; k <= 16; k++) { await page.mouse.move(e.a.x + ((e.b.x - e.a.x) * k) / 16, e.a.y + ((e.b.y - e.a.y) * k) / 16); await page.waitForTimeout(20); }
      await page.mouse.up();
      await page.waitForTimeout(1500);
    } else {
      const p = await page.evaluate((t) => (window as any).__game.markerOf(t), a.target);
      if (!p) { fails.push(`${a.tool}@${a.target}: nėra vietos`); continue; }
      await page.mouse.move(p.x, p.y);
      await page.waitForTimeout(80);
      const picked = await page.evaluate((q) => (window as any).__game.pickAt(q.x, q.y), p);
      if (picked !== a.target && !(a.target === 'abdomen')) fails.push(`${a.tool}@${a.target}: pelė parenka ${picked}`);
      await page.mouse.click(p.x, p.y);
    }
  }
  await page.waitForTimeout(250);
  await waitIdle();
  if (a.t === 'use' && a.tool === 'needle' && a.target === 'liver' && shot++ === 0) await page.screenshot({ path: `${out}/9-pele.png` });
}
await page.waitForTimeout(1500);
const end = await snap();
console.log(JSON.stringify({ variant: end.variant.id, phase: end.phase, outcome: end.outcome, total: end.score?.total, stepsDone: end.stepsDone, deductions: end.score?.deductions.filter((d) => d.points > 0).map((d) => `${d.points.toFixed(1)} ${d.reason}`), fails, errors }, null, 1));
await browser.close();
process.exit(end.outcome?.survived && !errors.length ? 0 : 1);
