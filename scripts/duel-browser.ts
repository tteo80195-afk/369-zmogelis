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
await A.goto(url + '?mode=chirurgams');
await A.fill('#pname', 'Ona');
await A.waitForFunction('!!(window.__startup && window.__startup.ready)', null, { timeout: 180000 }); // T26: įkėlimo langas
await A.evaluate('window.__startup.menu && window.__startup.menu()'); // T29: įkėlimo langas lieka iki „Pradėti“ – testai eina per meniu
await A.click('#duel');
await A.waitForSelector('#brief input');
const link = await A.inputValue('#brief input');
console.log('Nuoroda:', link);
await B.goto(link);
await B.fill('#pname', 'Jonas');
await B.waitForFunction('!!(window.__startup && window.__startup.ready)', null, { timeout: 180000 }); // T26: įkėlimo langas
await B.evaluate('window.__startup.menu && window.__startup.menu()'); // T29: įkėlimo langas lieka iki „Pradėti“ – testai eina per meniu
await B.click('#join');
await A.waitForTimeout(3000);
await A.evaluate(() => (window as any).__game.act({ t: 'prep', id: 'fixKnife' }));
await B.evaluate(() => (window as any).__game.act({ t: 'prep', id: 'fixKnife' }));
await A.waitForTimeout(2500);
const oppA = await A.evaluate(() => (window as any).__game.opponent());
const snapB = await B.evaluate(() => (window as any).__game.snap());
await A.screenshot({ path: 'shots/6-dvikova.png' });
console.log(JSON.stringify({ oppA, variantB: snapB?.variant?.id, phaseB: snapB?.phase, errors }, null, 1));
if (!oppA || oppA.name !== 'Jonas' || errors.length) process.exit(1);

// Abu žaidžia iki galo (serveris SPEED=8), A teisingai, B praleidžia saugos patikrą
const { correctPlay } = await import('../src/game/script');
const playAll = async (P: typeof A, skipChecklist: boolean) => {
  const s = await P.evaluate(() => (window as any).__game.snap());
  const acts = correctPlay(s.variant.secondaries ?? s.variant.secondary, s.variant.contamination ? 'damage' : 'definitive')
    .filter((a: any) => !(skipChecklist && a.t === 'prep' && a.id === 'checklist'));
  for (const a of acts) {
    const r = await P.evaluate((a) => (window as any).__game.act(a), a as any);
    if (r && !r.ok) console.log('atmesta', JSON.stringify(a), r.msg);
    await P.waitForTimeout(150);
    for (let k = 0; k < 300; k++) {
      const b = await P.evaluate(() => { const s = (window as any).__game.snap(); return s?.busy && s.phase !== 'ended'; });
      if (!b) break;
      await P.waitForTimeout(100);
    }
  }
};
await Promise.all([playAll(A, false), playAll(B, true)]);
await A.waitForTimeout(3000);
for (const [n, P] of [['A', A], ['B', B]] as const) {
  const d = await P.evaluate(() => { const s = (window as any).__game.snap(); return { phase: s?.phase, steps: s?.stepsDone, busy: s?.busy, out: s?.outcome, ev: s?.events.slice(-6).map((e: any) => `${e.t} ${e.text}`) }; });
  console.log(n, JSON.stringify(d));
}
const verdictA = await A.evaluate(() => document.querySelector('.duel-result')?.textContent ?? null);
const verdictB = await B.evaluate(() => document.querySelector('.duel-result')?.textContent ?? null);
await A.screenshot({ path: 'shots/10-dvikovos-aptarimas.png' });
console.log(JSON.stringify({ verdictA, verdictB }));
await A.click('#again');
await B.click('#again');
await A.waitForTimeout(3000);
const re = await A.evaluate(() => (window as any).__game.snap()?.phase);
console.log('Revanšas, A etapas:', re, 'klaidos:', errors);
await browser.close();
if (!verdictA?.includes('Laimėjote') || !verdictB?.includes('Varžovas laimėjo') || re !== 'prep' || errors.length) process.exit(1);
