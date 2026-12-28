/**
 * T26: paleidimas be stabčiojimo.
 * Matuoja: laiką nuo puslapio atidarymo iki pirmo valdomo kadro (įkėlimo langas paslėptas),
 * ilgiausią kadrą per pirmas 60 s žaidimo (atliekami tikri veiksmai: pjūvis, kraujavimas, instrumentai),
 * kadrų > 100 ms skaičių ir šeiderių programų skaičių po įkėlimo ir po 60 s (neturi augti).
 * Mažas langas (640×360), kad swiftshader įprasti kadrai būtų trumpi, o šeiderių kompiliavimo
 * strigimai (sekundės) aiškiai matytųsi.
 * Naudojimas: npx tsx scripts/startup.ts [url] [kokybės=low,medium,high] [atvejai=pilvas,krutine] [sekundės=60]
 * Išeities kodas 1, jei viršyta riba (src/perf/startup-limits.json).
 */
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { correctPlay } from '../src/game/script';
import { createStabGame } from '../src/game/factory';
import { playAnyStab } from '../src/game/stabBot';
import type { Action } from '../src/game/engine';

const require = createRequire(import.meta.url);
let pw: typeof import('playwright');
try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const url = process.argv[2] ?? 'http://localhost:8080/';
const qualities = (process.argv[3] ?? 'low,medium,high').split(',');
const views = (process.argv[4] ?? 'pilvas,krutine').split(',');
const seconds = Number(process.argv[5] ?? 60);
const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

const chest = createStabGame(1, false, ['heart', 'lung', 'chestwall'] as never);
const chestActs: Action[] = [];
{
  const orig = chest.game.apply.bind(chest.game);
  (chest.game as unknown as { apply: (a: Action) => unknown }).apply = (a: Action) => { chestActs.push(a); return orig(a); };
  playAnyStab(chest.game, chest.kind);
}
const liverActs = correctPlay(null, 'definitive');

const rows: any[] = [];
for (const q of qualities) {
  for (const view of views) {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    // Kadrų laikai renkami nuo pat puslapio pradžios (rAF grandinė)
    // Kaip tekstas: tsx funkcijoms prideda __name, kurio naršyklėje nėra
    await page.addInitScript(`window.__ft = []; (function () { let last = performance.now(); const loop = (t) => { window.__ft.push(t - last); last = t; requestAnimationFrame(loop); }; requestAnimationFrame(loop); })();`);
    const qs = view === 'pilvas' ? 'case=liver&seed=7' : 'case=chest&seed=1';
    const t0 = Date.now();
    await page.goto(`${url}?mode=chirurgams&${qs}&q=${q}&autores=0&speed=4`);
    // Pirmas valdomas kadras: įkėlimo langas paslėptas (senoje versijoje – kai yra mygtukas ir kadrai teka)
    let readyMs = -1;
    let barErr = 0, barSamples = 0;
    for (let k = 0; k < 1200; k++) {
      // T29: juostos plotis turi atitikti rodomą procentą (±2 %)
      const b = await page.evaluate(`(() => { const t = document.getElementById('loadTxt'), i = document.getElementById('loadBar'); if (!t || !i || !i.parentElement) return null; const m = /(\\d+) %/.exec(t.textContent || ''); return m ? { pct: +m[1], w: 100 * i.getBoundingClientRect().width / i.parentElement.getBoundingClientRect().width } : null; })()`) as { pct: number; w: number } | null;
      if (b) { barErr = Math.max(barErr, Math.abs(b.pct - b.w)); barSamples++; }
      const st = await page.evaluate(() => {
        const w = window as any;
        if (w.__startup) return w.__startup.ready ? 'ready' : 'loading';
        return document.getElementById('solo') ? 'legacy' : 'none';
      });
      if (st === 'ready' || st === 'legacy') { readyMs = Date.now() - t0; break; }
      await page.waitForTimeout(100);
    }
    const hasMenu = await page.evaluate('!!(window.__startup && window.__startup.menu)');
    const progAtReady = await page.evaluate(() => (window as any).__programs?.() ?? -1);
    await page.evaluate('window.__startup && window.__startup.menu && window.__startup.menu()');
    await page.evaluate(() => { (window as any).__ft = []; });
    await page.evaluate(() => (document.getElementById('solo') as HTMLButtonElement | null)?.click());
    // T29: įkėlimo lange rodytas atvejis turi būti ta pati partija
    await page.waitForTimeout(1500);
    const previewOk = hasMenu ? await page.evaluate('window.__startup.previewStab() === (window.__game.snap() && window.__game.snap().stab ? window.__game.snap().stab.i : -2)') : true;
    const acts = view === 'pilvas' ? liverActs : chestActs;
    const tStart = Date.now();
    let done = 0;
    for (const a of acts) {
      if (Date.now() - tStart > seconds * 1000) break;
      const s = await page.evaluate(() => (window as any).__game?.snap());
      if (!s) { await page.waitForTimeout(200); continue; }
      if (s.phase === 'ended') break;
      if (a.t === 'begin' && s.phase !== 'prep') continue;
      // Pasirinktas instrumentas rankoje (kaip žaidžiant pele)
      if (a.t === 'use' && a.tool !== 'hands') await page.evaluate((id) => (window as any).__game.hold?.(id), a.tool);
      await page.evaluate((x) => (window as any).__game.act(x), a as never);
      done++;
      for (let k = 0; k < 400; k++) {
        if (Date.now() - tStart > seconds * 1000) break;
        if (!(await page.evaluate(() => { const s = (window as any).__game.snap(); return s && s.busy && s.phase !== 'ended'; }))) break;
        await page.waitForTimeout(50);
      }
    }
    const left = seconds * 1000 - (Date.now() - tStart);
    if (left > 0) await page.waitForTimeout(left);
    const r = await page.evaluate(() => {
      const ft = ((window as any).__ft as number[]).slice(1);
      const sorted = [...ft].sort((a, b) => a - b);
      return { frames: ft.length, max: Math.round(sorted[sorted.length - 1] ?? 0), p99: Math.round(sorted[Math.floor(sorted.length * 0.99)] ?? 0), median: Math.round(sorted[Math.floor(sorted.length / 2)] ?? 0), over100: ft.filter((x) => x > 100).length, programs: (window as any).__programs?.() ?? -1 };
    });
    // Antras įkėlimas toje pačioje naršyklėje (šeiderių talpykla)
    let readyMs2 = -1;
    if (process.env.RELOAD) {
      const t1 = Date.now();
      await page.reload();
      for (let k = 0; k < 1200; k++) {
        if (await page.evaluate('!!(window.__startup && window.__startup.ready)')) { readyMs2 = Date.now() - t1; break; }
        await page.waitForTimeout(100);
      }
    }
    rows.push({ q, view, readyMs, readyMs2, actions: done, ...r, progAtReady, barErr: Math.round(barErr * 10) / 10, barSamples, hasMenu, previewOk, errors: errors.slice(0, 3) });
    console.error(JSON.stringify(rows[rows.length - 1]));
    await page.close();
  }
}
await browser.close();
console.log(JSON.stringify(rows, null, 1));
const limFile = 'src/perf/startup-limits.json';
if (existsSync(limFile) && !process.env.NOCHECK) {
  const lim = JSON.parse(readFileSync(limFile, 'utf8'));
  const bad: string[] = [];
  for (const r of rows) {
    const l = lim[r.q];
    if (!l) continue;
    if (r.max > l.maxFrameMs) bad.push(`${r.view} ${r.q}: ilgiausias kadras ${r.max} ms > ${l.maxFrameMs}`);
    if (r.median > 0 && r.max > l.maxOverMedian * r.median) bad.push(`${r.view} ${r.q}: ilgiausias kadras ${r.max} ms > ${l.maxOverMedian} × mediana ${r.median} ms`);
    if (r.readyMs > l.readyMs) bad.push(`${r.view} ${r.q}: iki valdomo kadro ${r.readyMs} ms > ${l.readyMs}`);
    if (r.programs > r.progAtReady && r.progAtReady > 0) bad.push(`${r.view} ${r.q}: šeiderių programų padaugėjo ${r.progAtReady} → ${r.programs}`);
    if (r.hasMenu && !r.previewOk) bad.push(`${r.view} ${r.q}: įkėlimo lange rodytas kitas atvejis nei žaidžiamas`);
    if (r.hasMenu && r.barErr > 2) bad.push(`${r.view} ${r.q}: juosta ${r.barErr} % nesutampa su rodomu procentu`);
    if (r.errors.length) bad.push(`${r.view} ${r.q}: klaidos ${r.errors.join('; ')}`);
  }
  console.log(bad.length ? `PALEIDIMAS: VIRŠYTA\n${bad.join('\n')}` : 'Paleidimas: OK');
  process.exit(bad.length ? 1 : 0);
}
