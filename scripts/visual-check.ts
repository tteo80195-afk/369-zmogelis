/**
 * T28: automatinis vaizdo sargas.
 * Fiksuota sėkla ir kamera, pilvas ir krūtinė kiekvienu kokybės lygiu (1366×768, SwiftShader).
 * Operacinio lauko srityje matuojama: ryškumas (vidutinė skaisčio vertė), kontrastas (skaisčio standartinis nuokrypis),
 * sotumas (vidutinis HSV S), baltų pikselių dalis (skaistis > 0,9 ir sotumas < 0,12); atskirai – dubens sritis (pilve).
 * Taip pat piešimo komandos, trikampiai ir šeiderių programos.
 * Palyginama su tests/visual-baseline.json: krenta, jei sotumas ar kontrastas sumažėja > 10 %
 * arba baltų pikselių daugėja > 2 procentiniais punktais (bet kurioje srityje).
 * Naudojimas: npx tsx scripts/visual-check.ts [url] [kokybės=low,medium,high] [--update]
 * EXTRA='env=4' – papildomi URL parametrai (sargo patikrai: dirbtinai sugadintas vaizdas turi kristi).
 */
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { correctPlay } from '../src/game/script';
import { createStabGame } from '../src/game/factory';
import { playAnyStab } from '../src/game/stabBot';
import type { Action } from '../src/game/engine';

const require = createRequire(import.meta.url);
let pw: typeof import('playwright');
try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const url = args[0] ?? 'http://localhost:8080/';
const qualities = (args[1] ?? 'low,medium,high').split(',');
const update = process.argv.includes('--update');
const BASE = 'tests/visual-baseline.json';
mkdirSync('shots/visual', { recursive: true });

/** Sritys (1366×768): operacinis laukas ir dubuo (pilvo apačia, ties ten buvusia migla). */
const REGIONS: Record<string, Record<string, [number, number, number, number]>> = {
  pilvas: { laukas: [470, 170, 430, 400], dubuo: [540, 470, 290, 110] },
  krutine: { laukas: [430, 130, 520, 420] },
};

const chest = createStabGame(1, false, ['heart', 'lung', 'chestwall'] as never);
const chestActs: Action[] = [];
{
  const orig = chest.game.apply.bind(chest.game);
  (chest.game as unknown as { apply: (a: Action) => unknown }).apply = (a: Action) => { chestActs.push(a); return orig(a); };
  playAnyStab(chest.game, chest.kind);
}
const liverActs = correctPlay(null, 'definitive');

const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const calc = await browser.newPage();

async function metrics(png: Buffer, r: [number, number, number, number]) {
  return calc.evaluate(async ({ b64, r }) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = r[2];
    c.height = r[3];
    const g = c.getContext('2d')!;
    g.drawImage(img, r[0], r[1], r[2], r[3], 0, 0, r[2], r[3]);
    const d = g.getImageData(0, 0, r[2], r[3]).data;
    let n = 0, sumL = 0, sumL2 = 0, sumS = 0, white = 0;
    for (let i = 0; i < d.length; i += 4) {
      const R = d[i]! / 255, G = d[i + 1]! / 255, B = d[i + 2]! / 255;
      const L = 0.2126 * R + 0.7152 * G + 0.0722 * B;
      const mx = Math.max(R, G, B), mn = Math.min(R, G, B);
      const S = mx > 0 ? (mx - mn) / mx : 0;
      n++; sumL += L; sumL2 += L * L; sumS += S;
      if (L > 0.9 && S < 0.12) white++;
    }
    const mean = sumL / n;
    return { brightness: +mean.toFixed(4), contrast: +Math.sqrt(Math.max(0, sumL2 / n - mean * mean)).toFixed(4), saturation: +(sumS / n).toFixed(4), white: +(white / n).toFixed(4) };
  }, { b64: png.toString('base64'), r });
}

const out: Record<string, any> = {};
for (const q of qualities) {
  for (const view of ['pilvas', 'krutine'] as const) {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(`${url}?mode=chirurgams&${view === 'pilvas' ? 'case=liver&seed=7' : 'case=chest&seed=1'}&q=${q}&operacine=sena&oda=2&autores=0&speed=6${process.env.EXTRA ? `&${process.env.EXTRA}` : ''}`);
    await page.waitForFunction('!!(window.__startup && window.__startup.ready)', null, { timeout: 180000 });
    await page.evaluate('window.__startup.menu && window.__startup.menu()');
    await page.waitForTimeout(500);
    await page.evaluate("document.getElementById('solo').click()");
    await page.waitForTimeout(1500);
    const act = async (a: unknown) => {
      await page.evaluate((x) => (window as any).__game.act(x), a as never);
      for (let k = 0; k < 600; k++) {
        if (!(await page.evaluate('(() => { const s = window.__game.snap(); return s && s.busy && s.phase !== "ended"; })()'))) break;
        await page.waitForTimeout(60);
      }
    };
    if (view === 'pilvas') {
      const knife = liverActs.findIndex((a) => a.t === 'use' && a.target === 'knife');
      for (const a of liverActs.slice(0, knife + 1)) await act(a);
    } else {
      for (const a of chestActs) {
        await act(a);
        if (a.t === 'use' && a.tool === 'scissors' && a.target === 'pericardium') break;
      }
    }
    // Fiksuota kamera: pelė virš statistikos skydelio (jokio užvedimo ant struktūros), kamera nusistovi
    await page.mouse.move(1360, 760);
    await page.waitForTimeout(3000);
    const png = await page.screenshot({ path: `shots/visual/${view}-${q}.png` });
    const regions: Record<string, unknown> = {};
    for (const [name, r] of Object.entries(REGIONS[view]!)) regions[name] = await metrics(png, r);
    const info = await page.evaluate('({ b: window.__budget(), p: window.__programs() })') as { b: { calls: number; triangles: number }; p: number };
    out[`${view}-${q}`] = { regions, calls: info.b.calls, triangles: info.b.triangles, programs: info.p, errors: errors.slice(0, 2) };
    console.error(view, q, JSON.stringify(out[`${view}-${q}`]));
    await page.close();
  }
}
await browser.close();

if (update || !existsSync(BASE)) {
  // Atnaujinami tik išmatuoti įrašai (galima atnaujinti, pvz., tik low), kiti lieka; priežastis – REASON
  const prev = existsSync(BASE) ? JSON.parse(readFileSync(BASE, 'utf8')) : {};
  const history = [...(prev.atnaujinta ?? []), ...(update ? [{ data: new Date().toISOString().slice(0, 10), kas: Object.keys(out), priezastis: process.env.REASON ?? '' }] : [])];
  writeFileSync(BASE, JSON.stringify({ ...prev, _apie: 'T28 vaizdo sargo bazinė linija (scripts/visual-check.ts --update, REASON=„priežastis“). Krenta, jei sotumas ar kontrastas sumažėja > 10 % arba baltų pikselių daugėja > 2 p. p.', atnaujinta: history, ...out }, null, 1) + '\n');
  console.log(`Bazinė linija įrašyta: ${BASE}`);
  process.exit(0);
}
const base = JSON.parse(readFileSync(BASE, 'utf8'));
const bad: string[] = [];
for (const [key, cur] of Object.entries(out)) {
  const b = base[key];
  if (!b) { bad.push(`${key}: nėra bazinėje linijoje`); continue; }
  for (const [rn, m] of Object.entries(cur.regions as Record<string, any>)) {
    const bm = b.regions[rn];
    if (!bm) continue;
    if (m.saturation < bm.saturation * 0.9) bad.push(`${key} ${rn}: sotumas ${m.saturation} < 90 % bazinio ${bm.saturation}`);
    if (m.contrast < bm.contrast * 0.9) bad.push(`${key} ${rn}: kontrastas ${m.contrast} < 90 % bazinio ${bm.contrast}`);
    if (m.white > bm.white + 0.02) bad.push(`${key} ${rn}: baltų pikselių ${(m.white * 100).toFixed(1)} % > bazinių ${(bm.white * 100).toFixed(1)} % + 2 p. p.`);
  }
  if (cur.programs > b.programs) console.log(`${key}: šeiderių programų ${b.programs} → ${cur.programs} (dėmesio)`);
  if (cur.calls > b.calls + 15) console.log(`${key}: piešimo komandų ${b.calls} → ${cur.calls} (dėmesio)`);
  if (cur.errors.length) bad.push(`${key}: klaidos ${cur.errors.join('; ')}`);
}
console.log(JSON.stringify(out, null, 1));
console.log(bad.length ? `VAIZDAS PABLOGĖJO:\n${bad.join('\n')}` : 'Vaizdo sargas: OK');
process.exit(bad.length ? 1 : 0);
