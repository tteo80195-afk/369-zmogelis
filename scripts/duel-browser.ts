/** Dvikova dviejuose naršyklės languose: kambario sukūrimas, nuoroda, prisijungimas, varžovo rodikliai. */
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const require = createRequire(import.meta.url);
let pw: typeof import('playwright');
try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const url = process.argv[2] ?? 'http://localhost:8080/';
const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors: string[] = [];
const mk = async () => {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(String(e)));
  return p;
};
const A = await mk();
const B = await mk();
await A.goto(url);
await A.fill('#pname', 'Ona');
await A.click('#duel');
await A.waitForSelector('#brief input');
const link = await A.inputValue('#brief input');
console.log('Nuoroda:', link);
await B.goto(link);
await B.fill('#pname', 'Jonas');
await B.click('#join');
await A.waitForTimeout(3000);
await A.evaluate(() => (window as any).__game.act({ t: 'prep', id: 'fixKnife' }));
await B.evaluate(() => (window as any).__game.act({ t: 'begin' }));
await A.waitForTimeout(2500);
const oppA = await A.evaluate(() => (window as any).__game.opponent());
const snapB = await B.evaluate(() => (window as any).__game.snap());
await A.screenshot({ path: 'shots/6-dvikova.png' });
console.log(JSON.stringify({ oppA, variantB: snapB?.variant?.id, phaseB: snapB?.phase, errors }, null, 1));
await browser.close();
if (!oppA || oppA.name !== 'Jonas' || errors.length) process.exit(1);
