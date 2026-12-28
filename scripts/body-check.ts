/**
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
const bmi = (p: Patient) => p.massKg / (p.heightCm / 100) ** 2;
const find = (ok: (p: Patient) => boolean) => { for (let s = 1; s < 20000; s++) if (ok(generatePatient(s))) return s; return 1; };
const cases: [string, number][] = [
  ['liesas-vyras', find((p) => p.sex === 'vyras' && bmi(p) < 19 && p.scars.length > 0)],
  ['nutukes-vyras', find((p) => p.sex === 'vyras' && bmi(p) > 34 && p.scars.length > 0)],
  ['liesa-moteris', find((p) => p.sex === 'moteris' && bmi(p) < 19.5 && p.scars.length > 0)],
  ['nutukusi-moteris', find((p) => p.sex === 'moteris' && bmi(p) > 33.5 && p.scars.includes('cezario pjūvis'))],
];
const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const widths: Record<string, number> = {};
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
  await page.screenshot({ path: `docs/screens/t32-${name}.png`, clip: { x: 300, y: 40, width: 760, height: 640 } });
  for (const a of [{ t: 'prep', id: 'fixKnife' }, { t: 'prep', id: 'checklist' }, { t: 'prep', id: 'prepWide' }, { t: 'table', tool: 'set', on: true }, { t: 'begin' }]) {
    await page.evaluate((x) => (window as any).__game.act(x), a as never);
    await page.waitForTimeout(300);
  }
  await page.waitForTimeout(3500);
  await page.screenshot({ path: `docs/screens/t32-${name}-arti.png`, clip: { x: 380, y: 60, width: 620, height: 600 } });
  console.log(name, seed, `KMI ${bmi(p).toFixed(1)}`, describePatient(p), 'plotis', widths[name]!.toFixed(4));
  await page.close();
}
await browser.close();
const male = widths['nutukes-vyras']! / widths['liesas-vyras']!;
const female = widths['nutukusi-moteris']! / widths['liesa-moteris']!;
console.log(JSON.stringify({ vyrai: +male.toFixed(3), moterys: +female.toFixed(3), errors }));
const ok = male >= 1.2 && female >= 1.2 && !errors.length;
console.log(ok ? 'Kūno forma: OK (liemens plotis tarp KMI ~18 ir ~35 skiriasi ≥ 20 %)' : 'Kūno forma: per mažas skirtumas');
process.exit(ok ? 0 : 1);
