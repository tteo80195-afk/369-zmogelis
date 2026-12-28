/**
 * T36: be to – randų kontrastas iš žaidimo kameros (≥ 0,05 šviesumo skirtumas tarp rando ir šalia esančios odos)
 * ir moters klubų bei juosmens santykis (≥ 1,15). Nuotraukos – docs/screens/<žyma>-*.png (žyma – 2-as argumentas, numatyta t36).
 *
 * T32: kūno forma pagal svorį ir lytį. Keturi pacientai (liesas ir nutukęs vyras, liesa ir nutukusi moteris, su randais):
 * liemens plotis ekrane (fiksuota kamera prieš operaciją) ties KMI ~18 ir ~35 turi skirtis ≥ 20 %.
 * Nuotraukos docs/screens/t32-*.png (bendras vaizdas ir artimas – randai, oda).
 * Naudojimas: npx tsx scripts/body-check.ts [url]
 */
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { generatePatient, describePatient, type Patient } from '../src/game/patient';
const require = createRequire(import.meta.url);
let pw: typeof import('playwright');
try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const url = process.argv[2] ?? 'http://localhost:8080/';
const tag = process.argv[3] ?? 't36';
const inField = (p: Patient) => p.scars.some((x) => ['vidurinė laparotomija', 'apendektomija', 'cezario pjūvis'].includes(x));
const bmi = (p: Patient) => p.massKg / (p.heightCm / 100) ** 2;
const find = (ok: (p: Patient) => boolean) => { for (let s = 1; s < 20000; s++) if (ok(generatePatient(s))) return s; return 1; };
const cases: [string, number][] = [
  ['liesas-vyras', find((p) => p.sex === 'vyras' && bmi(p) < 19 && inField(p))],
  ['nutukes-vyras', find((p) => p.sex === 'vyras' && bmi(p) > 34 && inField(p))],
  ['liesa-moteris', find((p) => p.sex === 'moteris' && bmi(p) < 19.5 && inField(p))],
  ['nutukusi-moteris', find((p) => p.sex === 'moteris' && bmi(p) > 33.5 && p.scars.includes('cezario pjūvis'))],
];
const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const widths: Record<string, number> = {};
const contrast: Record<string, number> = {};
const hips: Record<string, number> = {};
const errors: string[] = [];
for (const [name, seed] of cases) {
  const p = generatePatient(seed);
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  page.on('pageerror', (e) => errors.push(`${name}: ${e}`));
  await page.goto(`${url}?mode=chirurgams&case=liver&seed=${seed}&operacine=nauja&q=high&autores=0&speed=4`);
  await page.waitForFunction('!!(window.__startup && window.__startup.ready)', null, { timeout: 180000 });
  await page.evaluate('window.__startup.menu()');
  await page.evaluate("document.getElementById('solo').click()");
  await page.mouse.move(1360, 760);
  await page.waitForTimeout(3500);
  widths[name] = await page.evaluate('window.__world.torsoWidthPx(-0.2)') as number;
  // Klubų (z −0,04…0,04) ir juosmens (siauriausia vieta z −0,26…−0,12) santykis
  hips[name] = await page.evaluate(`(() => { const w = window.__world; let wa = 9, hi = 0; for (let z = -0.26; z <= -0.12; z += 0.01) wa = Math.min(wa, w.bodyWidth(z)); for (let z = -0.04; z <= 0.04; z += 0.01) hi = Math.max(hi, w.bodyWidth(z)); return hi / wa; })()`) as number;
  await page.screenshot({ path: `docs/screens/${tag}-${name}.png`, clip: { x: 300, y: 40, width: 760, height: 640 } });
  for (const a of [{ t: 'prep', id: 'fixKnife' }, { t: 'prep', id: 'checklist' }, { t: 'prep', id: 'prepWide' }, { t: 'table', tool: 'set', on: true }, { t: 'begin' }]) {
    await page.evaluate((x) => (window as any).__game.act(x), a as never);
    await page.waitForTimeout(300);
  }
  await page.evaluate("document.getElementById('coachSkip')?.click()");
  await page.waitForTimeout(3500);
  // Randų kontrastas žaidimo kameroje: matomi (lauke, neuždengti) rando taškai, šviesumas centre ir 9 px statmenai abipus
  const pts = await page.evaluate(`(() => {
    const w = window.__world, cam = w.camera, B = w.constructor.skinBox.value, W = innerWidth, H = innerHeight;
    const P = w.scarPoints(); const out = [];
    const rc = new w.ray.constructor();
    for (let i = 1; i < P.length - 1; i++) {
      const p = P[i]; if (Math.abs(p[0]) > B.x || p[2] < B.y || p[2] > B.z) continue;
      const v = new cam.position.constructor(...p);
      const dir = v.clone().sub(cam.position); const dist = dir.length(); dir.normalize();
      rc.set(cam.position, dir); rc.far = dist + 0.01;
      const vis = (o) => { for (let c = o; c; c = c.parent) if (!c.visible) return false; return true; };
      const hit = rc.intersectObjects(w.scene.children, true).find((h) => vis(h.object) && h.object.material && h.object.material.visible !== false && !h.object.isSprite);
      // Matomas, jei priešais jį (arčiau kameros daugiau nei 2 mm) nieko nėra
      if (hit && hit.distance < dist - 0.002 && !(hit.object.parent && hit.object.parent.name === 'scars')) continue;
      const pr = (q) => { const n = new cam.position.constructor(...q).project(cam); return [(n.x + 1) / 2 * W, (1 - n.y) / 2 * H]; };
      const a = pr(P[i - 1]), b = pr(P[i + 1]), c = pr(p);
      let tx = b[0] - a[0], ty = b[1] - a[1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
      // Vidurio linijoje – pjūvio žymė (violetinė linija): ten matuotų ją, ne randą
      if (Math.abs(p[0]) < 0.012) continue;
      if (c[0] > 250 && c[0] < W - 310 && c[1] > 80 && c[1] < H - 20) out.push([c[0], c[1], -ty, tx]);
    }
    return out; })()`) as [number, number, number, number][];
  const png = (await page.screenshot()).toString('base64');
  contrast[name] = pts.length < 5 ? 0 : await page.evaluate(`(async () => {
    const img = new Image(); img.src = 'data:image/png;base64,${png}'; await img.decode();
    const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; const g = cv.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, cv.width, cv.height).data;
    const L = (x, y) => { let s = 0, n = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const q = ((Math.round(y) + j) * cv.width + Math.round(x) + i) * 4; s += (0.2126 * d[q] + 0.7152 * d[q + 1] + 0.0722 * d[q + 2]) / 255; n++; } return s / n; };
    let sum = 0; const P = ${JSON.stringify(pts)};
    for (const [x, y, nx, ny] of P) sum += Math.abs(L(x, y) - (L(x + nx * 9, y + ny * 9) + L(x - nx * 9, y - ny * 9)) / 2);
    return sum / P.length; })()`) as number;
  await page.screenshot({ path: `docs/screens/${tag}-${name}-arti.png`, clip: { x: 380, y: 60, width: 620, height: 600 } });
  console.log(name, seed, `KMI ${bmi(p).toFixed(1)}`, describePatient(p), 'plotis', widths[name]!.toFixed(4), 'klubai/juosmuo', hips[name]!.toFixed(3), 'rando kontrastas', contrast[name]!.toFixed(3), `(${pts.length} tšk.)`, p.scars.join(', '));
  await page.close();
}
await browser.close();
const male = widths['nutukes-vyras']! / widths['liesas-vyras']!;
const female = widths['nutukusi-moteris']! / widths['liesa-moteris']!;
console.log(JSON.stringify({ vyrai: +male.toFixed(3), moterys: +female.toFixed(3), hips, contrast, errors }));
const hipsOk = hips['liesa-moteris']! >= 1.15 && hips['nutukusi-moteris']! >= 1.15;
const scarOk = Object.values(contrast).every((c) => c >= 0.05);
const ok = male >= 1.2 && female >= 1.2 && hipsOk && scarOk && !errors.length;
console.log(ok ? 'Kūno forma: OK (plotis tarp KMI ~18 ir ~35 ≥ 20 %, moters klubai/juosmuo ≥ 1,15, randų kontrastas ≥ 0,05)' : `Kūno forma: nepavyko (plotis ${male >= 1.2 && female >= 1.2}, klubai ${hipsOk}, randai ${scarOk})`);
process.exit(ok ? 0 : 1);
