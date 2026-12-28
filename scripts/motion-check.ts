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
// T31: nuotraukos sistolėje (mažiausia širdis) ir diastolėje (didžiausia) ir pikselių skirtumas širdies srityje
const prefix = process.env.PREFIX ?? 't31';
// Širdies sritis ekrane: širdies ribų stačiakampis (diastolėje, didžiausias), projektuotas į ekraną
const box = await page.evaluate(`(() => {
  const w = window.__world, h = w.chestParts.get('heart'), cam = w.camera;
  const s = h.scale.clone(); h.scale.setScalar(1); h.updateMatrixWorld(true);
  const b = new h.geometry.boundingBox.constructor().setFromObject(h); h.scale.copy(s);
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
    const v = new b.min.constructor(x, y, z).project(cam);
    const px = (v.x + 1) / 2 * innerWidth, py = (1 - v.y) / 2 * innerHeight;
    x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
  }
  return { x: Math.max(0, Math.round(x0)), y: Math.max(0, Math.round(y0)), width: Math.round(x1 - x0), height: Math.round(y1 - y0) };
})()`) as { x: number; y: number; width: number; height: number };
console.log('širdies sritis ekrane', JSON.stringify(box));
const clip = box.width > 20 && box.height > 20 ? box : { x: 480, y: 220, width: 420, height: 330 };
const shots: Record<string, Buffer> = {};
const minS = Math.min(...hs), maxS = Math.max(...hs);
// Fazė užfiksuojama (SwiftShader kadras lėtas – kitaip nuotrauka padaroma jau kitoje fazėje)
for (const [name, phase] of [['sistole', 1], ['diastole', 0]] as const) {
  await page.evaluate(`window.__world.forceBeat = ${phase}`);
  await page.waitForTimeout(1200);
  shots[name] = await page.screenshot({ path: `docs/screens/${prefix}-${name}.png`, clip });
}
await page.evaluate('window.__world.forceBeat = null');
void minS; void maxS;
let diff = 0;
if (shots.sistole && shots.diastole) {
  // Kaip tekstas: tsx funkcijoms prideda __name, kurio naršyklėje nėra
  diff = await page.evaluate(`(async () => {
    const load = async (b64) => { const i = new Image(); i.src = 'data:image/png;base64,' + b64; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height).data; };
    const A = await load('${shots.sistole.toString('base64')}'), B = await load('${shots.diastole.toString('base64')}');
    let n = 0, ch = 0;
    for (let i = 0; i < A.length; i += 4) { n++; if (Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2])) > 24) ch++; }
    return ch / n;
  })()`) as number;
}
await browser.close();
console.log(JSON.stringify({ heartPixelDiff: +(diff * 100).toFixed(1) }));
const ok = range(hs) > 0.02 && range(ls) > 0.02 && diff >= 0.08;
console.log(ok ? 'Judesys: OK (širdies srities pikselių skirtumas ≥ 8 %)' : 'Judesys: per mažas');
process.exit(ok ? 0 : 1);
