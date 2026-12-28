/**
 * T33: niekur nesimato nukirsto kūno krašto.
 * Odos tinklelio atviri kraštai (briaunos, priklausančios vienam trikampiui) tikrinami iš 6 kameros padėčių:
 * spindulys iš kameros į kiekvieną kraštų tašką; jei prieš tašką nieko nėra (apklotas, užuolaida, stalas),
 * kraštas matomas. Tikrinama tik ekrano dalis tarp skydelių. Riba – 0 matomų taškų.
 * Nuotraukos docs/screens/t33-<padėtis>.png.
 * Naudojimas: npx tsx scripts/body-edges.ts [url] [žyma=t33]
 */
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const require = createRequire(import.meta.url);
let pw: typeof import('playwright');
try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const url = process.argv[2] ?? 'http://localhost:8080/';
const tag = process.argv[3] ?? 't33';
const VIEWS: [string, [number, number, number], [number, number, number]][] = [
  ['bendras', [0, 2.2, 1.6], [0, 1.0, -0.3]],
  ['pilvas', [0, 1.55, 0.25], [0, 1.0, -0.22]],
  ['krutine', [0.015, 1.42, -0.36], [0.015, 0.98, -0.5]],
  ['bluznis', [0.12, 1.5, 0.05], [0.05, 1.0, -0.3]],
  ['asistentas', [0.45, 1.75, 0.35], [0, 1.0, -0.25]],
  ['kojugalis', [0.05, 1.35, 1.3], [0, 0.95, -0.2]],
];
const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(`${url}?mode=chirurgams&case=liver&seed=7&q=high&autores=0${process.env.EXTRA ? '&' + process.env.EXTRA : ''}`);
await page.waitForFunction('!!(window.__startup && window.__startup.ready)', null, { timeout: 180000 });
await page.evaluate('window.__startup.menu()');
await page.evaluate("document.getElementById('solo').click()");
await page.waitForTimeout(2000);
await page.evaluate("document.getElementById('coachSkip')?.click()");
const out: Record<string, number> = {};
const bumpOut: Record<string, number> = {};
for (const [name, pos, look] of VIEWS) {
  await page.evaluate(`window.__world.debugCamera(${JSON.stringify(pos)}, ${JSON.stringify(look)})`);
  await page.mouse.move(1360, 760);
  await page.waitForTimeout(1200);
  const r = await page.evaluate(`(() => {
    const w = window.__world, cam = w.camera, rc = new w.ray.constructor();
    const pts = w.skinBoundary(600);
    // T36: lyties organų gumbas (vidurio linija žemiau gaktos, z −0,04…0,07) – odos viršūnės
    const sa = w.skinMesh.geometry.getAttribute('position'); const bump = [];
    for (let i = 0; i < sa.count; i++) if (Math.abs(sa.getX(i)) < 0.05 && sa.getZ(i) > -0.04 && sa.getZ(i) < 0.07 && sa.getY(i) > 0.99) bump.push([sa.getX(i), sa.getY(i), sa.getZ(i)]);
    const objs = []; w.scene.traverseVisible((o) => { if (o.isMesh) objs.push(o); });
    let seen = 0, tested = 0, bumpSeen = 0; const samples = [];
    for (const [k, p] of [...pts, ...bump].entries()) {
      const isBump = k >= pts.length;
      // Oda už operacinio lauko dėžės nepiešiama (po apklotu) – tokie kraštai nematomi
      const B = w.constructor.skinBox.value;
      if (B.w > 0.5 && (Math.abs(p[0]) > B.x || p[2] < B.y || p[2] > B.z)) continue;
      const P = new cam.position.constructor(p[0], p[1], p[2]);
      const v = P.clone().project(cam);
      if (v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) continue;
      const px = (v.x + 1) / 2 * innerWidth, py = (1 - v.y) / 2 * innerHeight;
      if (px < 240 || px > innerWidth - 300) continue; // po skydeliais nematoma
      tested++;
      const dir = P.clone().sub(cam.position); const d = dir.length(); dir.normalize();
      rc.set(cam.position, dir); rc.far = d + 0.01;
      const h = rc.intersectObjects(objs, false).find((i) => i.object.material && i.object.material.visible !== false);
      if (!h || h.distance >= d - 0.006) { if (isBump) { bumpSeen++; continue; } seen++; if (samples.length < 5) samples.push([+px.toFixed(0), +py.toFixed(0), h ? (h.object.name || h.object.type) : '-']); }
    }
    return { seen, tested, samples, bump: bump.length, bumpSeen };
  })()`) as { seen: number; tested: number; samples: unknown[]; bump: number; bumpSeen: number };
  out[name] = r.seen;
  bumpOut[name] = r.bumpSeen;
  await page.screenshot({ path: `docs/screens/${tag}-${name}.png` });
  console.log(name, JSON.stringify(r));
}
const calls = await page.evaluate('window.__budget().calls');
await browser.close();
const total = Object.values(out).reduce((a, b) => a + b, 0) + Object.values(bumpOut).reduce((a, b) => a + b, 0);
console.log(JSON.stringify({ matomiKrastai: out, matomasGumbas: bumpOut, piesimoKomandos: calls, errors }));
console.log(total === 0 && !errors.length ? 'Kūno kraštai ir gumbas: OK (niekur nematyti)' : `Kūno kraštai ar gumbas: matyti ${total} taškų`);
process.exit(total === 0 && !errors.length ? 0 : 1);
