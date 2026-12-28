/** Siūlės pratimas naršyklėje: lygus ir drebantis pelės judesys (T19). */
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const require = createRequire(import.meta.url);
let pw: typeof import('playwright');
try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const url = process.argv[2] ?? 'http://localhost:8080/';
const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
// Lėtas kompiuteris: procesorius sulėtinamas (antras argumentas – kiek kartų)
const throttle = Number(process.argv[3] ?? '1');
await page.goto(`${url}?mode=chirurgams`);
await page.waitForTimeout(1500);
await page.waitForFunction('!!(window.__startup && window.__startup.ready)', null, { timeout: 180000 }); // T26: įkėlimo langas
await page.evaluate('window.__startup.menu && window.__startup.menu()'); // T29: įkėlimo langas lieka iki „Pradėti“ – testai eina per meniu
await page.click('#handBtn');
await page.waitForSelector('#exc');
const res: Record<string, unknown> = {};
// Sulėtinama tik atidarius pratimą (kad lėtas 3D įkėlimas neužtruktų)
if (throttle > 1) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
}
for (const [name, noise] of [['lygus', 0], ['drebantis', 1.4]] as const) {
  await page.click('#exAgain');
  const r = await page.locator('#exc').boundingBox();
  const k = r!.width / 90; // px per mm ekrane
  const at = (x: number, y: number) => [r!.x + x * k, r!.y + y * k] as const;
  let s = 3;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 2 * noise * k;
  await page.keyboard.down('Shift');
  for (let i = 0; i < 4; i++) {
    const y = 20 + i * 8;
    const [ax, ay] = at(40, y);
    await page.mouse.move(ax + rnd(), ay + rnd(), { steps: 5 });
    await page.mouse.down();
    for (let j = 1; j <= 20; j++) { const [x, yy] = at(40 + j * 0.5, y); await page.mouse.move(x + rnd(), yy + rnd()); await page.waitForTimeout(25); }
    await page.mouse.up();
    for (let j = 1; j <= 8; j++) { const [x, yy] = at(50 + j * 2, y); await page.mouse.move(x + rnd(), yy + rnd()); await page.waitForTimeout(30); }
  }
  await page.keyboard.up('Shift');
  await page.waitForTimeout(1900);
  res[name] = await page.evaluate(() => { const h = (window as any).__handLast; return { s: h?.score, e: h?.error, p: h?.parts, d: h?.details }; });
}
await page.screenshot({ path: 'shots/hand.png' });
console.log(JSON.stringify(Object.fromEntries(Object.entries(res).map(([k, v]: [string, any]) => [k, v.s]))), JSON.stringify(res).slice(0, 600));
const ok = (res.lygus as any).s > 9 && (res.drebantis as any).s < 6;
console.log(ok ? 'PRIIMTA' : 'NEPRIIMTA');
await browser.close();
