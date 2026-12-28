/**
 * T25: nuotraukos prieš ir po kiekvienai daliai ir kadro biudžetas (swiftshader).
 * Vaizdai: atvertas pilvas su kraujavimu (kepenų atvejis) ir atverta krūtinė (širdis), trimis kokybės lygiais.
 * Naudojimas: npx tsx scripts/t25-shots.ts [url] <žyma, pvz. 1-pries> [kokybės=low,medium,high]
 * Rezultatas: docs/screens/t25-<žyma>-<vaizdas>-<kokybė>.png ir JSON su biudžetu (stdout).
 */
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { correctPlay } from '../src/game/script';
import { createStabGame } from '../src/game/factory';
import { playAnyStab } from '../src/game/stabBot';
import type { Action } from '../src/game/engine';

const require = createRequire(import.meta.url);
let pw: typeof import('playwright');
try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const url = process.argv[2] ?? 'http://localhost:8080/';
const tag = process.argv[3] ?? 'test';
const qualities = (process.argv[4] ?? 'low,medium,high').split(',');
const views = (process.argv[5] ?? 'pilvas,krutine').split(',');
mkdirSync('docs/screens', { recursive: true });
/** Palaukia, kol praeis pradinis šešėliuoklių kompiliavimas (swiftshader – iki ~25 s): 3 kadrai greičiau nei per 3 s. */
async function waitReady(page: import('playwright').Page) {
  for (let k = 0; k < 30; k++) {
    const ms = await page.evaluate(async () => { const t = performance.now(); for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(() => r(0))); return performance.now() - t; });
    if (ms < 3000) return;
  }
}

const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

// Krūtinės veiksmų seka iš Node partijos (širdis, 1 sėkla)
const chest = createStabGame(1, false, ['heart', 'lung', 'chestwall'] as never);
const chestActs: Action[] = [];
{
  const orig = chest.game.apply.bind(chest.game);
  (chest.game as unknown as { apply: (a: Action) => unknown }).apply = (a: Action) => { chestActs.push(a); return orig(a); };
  playAnyStab(chest.game, chest.kind);
}

const out: Record<string, unknown>[] = [];
for (const q of qualities) {
  for (const view of views) {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    const qs = view === 'krutine' ? `case=chest&seed=1` : `case=liver&seed=7`;
    await page.goto(`${url}?mode=chirurgams&${qs}&q=${q}&autores=0&speed=6${process.env.EXTRA ? `&${process.env.EXTRA}` : ""}`);
    await waitReady(page);
    await page.waitForFunction('!window.__startup || window.__startup.ready', null, { timeout: 180000 });
    await page.evaluate('window.__startup && window.__startup.menu && window.__startup.menu()');
    // Paspaudimas per evaluate: Playwright nelaukia naršymo (kartais užstrigdavo 30 s)
    for (let k = 0; k < 3; k++) {
      await page.evaluate(() => (document.getElementById('solo') as HTMLButtonElement | null)?.click());
      await page.waitForTimeout(1500);
      if (await page.evaluate(() => !!(window as any).__game?.snap())) break;
    }
    const act = async (a: unknown) => {
      await page.evaluate((x) => (window as any).__game.act(x), a as never);
      for (let k = 0; k < 600; k++) {
        if (!(await page.evaluate(() => { const s = (window as any).__game.snap(); return s && s.busy && s.phase !== 'ended'; }))) break;
        await page.waitForTimeout(60);
      }
    };
    if (view === 'peilis') {
      // Peilis ir jo tvirtinimas: operacija pradėta, prieš pjūvį
      const acts = correctPlay(null, 'definitive');
      const b = acts.findIndex((a) => a.t === 'begin');
      for (const a of acts.slice(0, b + 1)) await act(a);
    } else if (view === 'pilvas') {
      const acts = correctPlay(null, 'definitive');
      const knife = acts.findIndex((a) => a.t === 'use' && a.target === 'knife');
      for (const a of acts.slice(0, knife + 1)) await act(a);
    } else {
      for (const a of chestActs) {
        await act(a);
        if (a.t === 'use' && a.tool === 'scissors' && a.target === 'pericardium') break;
      }
    }
    await page.mouse.move(683, 600);
    await page.waitForTimeout(2500);
    const file = `docs/screens/t25-${tag}-${view}-${q}.png`;
    await page.screenshot({ path: file });
    // Biudžetas: kelių kadrų vidurkis
    const b = await page.evaluate(async () => {
      const r: any[] = [];
      for (let i = 0; i < 5; i++) { await new Promise((res) => requestAnimationFrame(() => res(0))); r.push((window as any).__budget()); }
      return r[r.length - 1];
    });
    const fps = await page.evaluate(async () => {
      const t0 = performance.now(); let n = 0;
      while (performance.now() - t0 < 3000) { await new Promise((res) => requestAnimationFrame(() => res(0))); n++; }
      return +(n / ((performance.now() - t0) / 1000)).toFixed(1);
    });
    const vis = await page.evaluate(`(() => { const w = window.__world; const out = {}; w.scene.traverseVisible((o) => { if (o.isMesh) { let p = o; while (p.parent && p.parent !== w.scene) p = p.parent; const k = (p.name || p.type) + '/' + (o.name || o.geometry.type); out[k] = (out[k] || 0) + 1; } }); return Object.entries(out).sort((a, b) => b[1] - a[1]).slice(0, 6); })()`);
    const top = await page.evaluate(`window.__world.scene.children.map((c) => c.name || c.type).join(',')`);
    out.push({ view, q, ...b, swiftshaderFps: fps, file, errors: errors.slice(0, 3), vis, top });
    await page.close();
  }
}
console.log(JSON.stringify(out, null, 1));
await browser.close();
// Biudžeto patikra (src/perf/budget-limits.json)
const limits = JSON.parse(readFileSync('src/perf/budget-limits.json', 'utf8'));
const over: string[] = [];
for (const o of out as any[]) {
  const l = limits[o.view]?.[o.q];
  if (!l) continue;
  for (const k of ['calls', 'triangles', 'textures', 'textureMB', 'targetsMB']) if (o[k] > l[k]) over.push(`${o.view} ${o.q} ${k} ${o[k]} > ${l[k]}`);
  if (o.errors.length) over.push(`${o.view} ${o.q} klaidos: ${o.errors.join('; ')}`);
}
console.log(over.length ? `BIUDŽETAS VIRŠYTAS:\n${over.join('\n')}` : 'Biudžetas: OK');
process.exit(over.length ? 1 : 0);
