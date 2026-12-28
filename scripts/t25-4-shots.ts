/**
 * T25.4–T25.5: operacinės ir pacientai. Kiekvienai iš 4 operacinių – bendras vaizdas (komanda, lempos, sienos)
 * ir artimas vaizdas prieš pjūvį (odos spalva, seni randai, peilis).
 * Naudojimas: npx tsx scripts/t25-4-shots.ts [url]
 */
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { generatePatient, describePatient } from '../src/game/patient';
const require = createRequire(import.meta.url);
let pw: typeof import('playwright');
try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const url = process.argv[2] ?? 'http://localhost:8080/';
const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
// Sėklos su skirtingais pacientais (odos tonas, randai)
const rooms = ['nauja', 'sena', 'palapine', 'rajono'];
const seeds: number[] = [];
for (let s = 1; seeds.length < 4 && s < 5000; s++) {
  const p = generatePatient(s);
  if (p.scars.length && !seeds.some((x) => generatePatient(x).skin === p.skin)) seeds.push(s);
}
for (let i = 0; i < 4; i++) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  await page.goto(`${url}?mode=chirurgams&case=liver&seed=${seeds[i]}&operacine=${rooms[i]}&q=high&autores=0&speed=4`);
  await page.waitForFunction('!!(window.__startup && window.__startup.ready)', null, { timeout: 180000 });
  await page.evaluate('window.__startup.menu()');
  await page.evaluate("document.getElementById('solo').click()");
  await page.mouse.move(1360, 760);
  await page.waitForTimeout(3500);
  await page.screenshot({ path: `docs/screens/t25-4-${rooms[i]}.png` });
  for (const a of [{ t: 'prep', id: 'fixKnife' }, { t: 'prep', id: 'checklist' }, { t: 'prep', id: 'prepWide' }, { t: 'table', tool: 'set', on: true }, { t: 'begin' }]) {
    await page.evaluate((x) => (window as any).__game.act(x), a as never);
    await page.waitForTimeout(300);
  }
  await page.waitForTimeout(3500);
  await page.screenshot({ path: `docs/screens/t25-5-pacientas-${i + 1}.png`, clip: { x: 380, y: 60, width: 620, height: 600 } });
  console.log(rooms[i], seeds[i], describePatient(generatePatient(seeds[i]!)), 'oda', generatePatient(seeds[i]!).skin);
  await page.close();
}
await browser.close();
