/**
 * Greičio ir stabilumo matavimas (T10).
 * 1) Trims kokybės lygiams 1920×1080: FPS, 1 % lėčiausių, piešimo komandos, trikampiai, tekstūros, JS atmintis
 *    (atvertas pilvas, kraujavimas, 6 s matavimas, automatinis raiškos mažinimas išjungtas).
 * 2) 10 partijų iš eilės: klaidos ir JS atminties pokytis.
 * Naudojimas: npx tsx scripts/perf.ts [url] [--gpu]
 */
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { correctPlay } from '../src/game/script';

const require = createRequire(import.meta.url);
let pw: typeof import('playwright');
try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const url = process.argv[2] ?? 'http://localhost:8080/';
const gpu = process.argv.includes('--gpu');
const args = ['--enable-precise-memory-info', '--js-flags=--expose-gc'];
if (!gpu) args.push('--use-angle=swiftshader', '--enable-unsafe-swiftshader');
const browser = await pw.chromium.launch({ args });
const renderer = { name: '' };

function distSize(dir: string): number {
  let n = 0;
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    const s = statSync(p);
    n += s.isDirectory() ? distSize(p) : s.size;
  }
  return n;
}

async function openGame(q: string, w = 1920, h = 1080) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`${url}?case=liver&q=${q}&autores=0&speed=10`);
  await page.waitForTimeout(800);
  if (!renderer.name) {
    renderer.name = await page.evaluate(() => {
      const c = document.createElement('canvas').getContext('webgl2');
      const d = c?.getExtension('WEBGL_debug_renderer_info');
      return d ? String(c!.getParameter(d.UNMASKED_RENDERER_WEBGL)) : 'nežinoma';
    });
  }
  await page.waitForFunction('!!(window.__startup && window.__startup.ready)', null, { timeout: 180000 }); // T26: įkėlimo langas
  await page.evaluate('window.__startup.menu && window.__startup.menu()'); // T29: įkėlimo langas lieka iki „Pradėti“ – testai eina per meniu
  await page.click('#solo');
  await page.waitForTimeout(800);
  return { page, errors };
}

const rows: Record<string, unknown>[] = [];
for (const q of ['low', 'medium', 'high']) {
  const { page, errors } = await openGame(q);
  const s0 = await page.evaluate(() => (window as any).__game.snap());
  const acts = correctPlay(s0.variant.secondaries ?? s0.variant.secondary, s0.variant.contamination ? 'damage' : 'definitive');
  // Iki kepenų suspaudimo: atvertas pilvas, visi organai, instrumentai
  for (const a of acts.slice(0, 20)) {
    await page.evaluate((a) => (window as any).__game.act(a), a as any);
    for (let k = 0; k < 200; k++) {
      const b = await page.evaluate(() => (window as any).__game.snap()?.busy);
      if (!b) break;
      await page.waitForTimeout(80);
    }
  }
  await page.mouse.move(960, 540);
  await page.waitForTimeout(1500);
  await page.evaluate(() => (window as any).__perf.frames.reset());
  await page.waitForTimeout(6000);
  const m = await page.evaluate(() => {
    const p = (window as any).__perf.snapshot();
    const q = (window as any).__quality();
    const mem = (performance as any).memory;
    return { ...p, pixelRatio: q.pixelRatio, textures: q.info.textures, geometries: q.info.geometries, heapMB: mem ? mem.usedJSHeapSize / 1048576 : null };
  });
  rows.push({ quality: q, ...m, errors: errors.length });
  await page.close();
}

// 10 partijų iš eilės
const { page, errors } = await openGame('medium', 1280, 720);
const heap = async () => page.evaluate(() => { (window as any).gc?.(); return (performance as any).memory.usedJSHeapSize / 1048576; });
const games: { n: number; outcome: string; score: number; heapMB: number }[] = [];
let heapAfterFirst = 0;
for (let n = 1; n <= 10; n++) {
  const s0 = await page.evaluate(() => (window as any).__game.snap());
  const acts = correctPlay(s0.variant.secondaries ?? s0.variant.secondary, s0.variant.contamination ? 'damage' : 'definitive');
  for (const a of acts) {
    await page.evaluate((a) => (window as any).__game.act(a), a as any);
    for (let k = 0; k < 400; k++) {
      const b = await page.evaluate(() => { const s = (window as any).__game.snap(); return s && s.busy && s.phase !== 'ended'; });
      if (!b) break;
      await page.waitForTimeout(80);
    }
  }
  await page.waitForTimeout(700);
  const end = await page.evaluate(() => (window as any).__game.snap());
  await page.waitForTimeout(300);
  const h = await heap();
  if (n === 1) heapAfterFirst = h;
  games.push({ n, outcome: end.outcome?.survived ? 'gyvas' : 'mirė', score: end.score?.total, heapMB: +h.toFixed(2) });
  await page.click('#again');
  await page.waitForTimeout(700);
}
const heapLast = games[games.length - 1]!.heapMB;
console.log(JSON.stringify({
  renderer: renderer.name,
  firstLoadMB: +(distSize('dist') / 1048576).toFixed(2),
  qualities: rows,
  tenGames: { errors, games, heapGrowthPct: +(((heapLast - heapAfterFirst) / heapAfterFirst) * 100).toFixed(1) },
}, null, 1));
await browser.close();
