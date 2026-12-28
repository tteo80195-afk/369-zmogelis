/**
 * Meistro lygio patikra naršyklėje: įėjimas mygtuku, sprendimas priėmimo skyriuje mygtukais,
 * be patarimų ir pavadinimų, operacija su reakcija į nepranešamas komplikacijas, klausimai „kodėl“.
 * Naudojimas: npx tsx scripts/e2e-master.ts [url] [sėkla]
 */
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { correctPlay } from '../src/game/script';
import { spleenPlay } from '../src/game/spleenBot';
import { createStabGame } from '../src/game/factory';
import { playAnyStab } from '../src/game/stabBot';
import { QUADRANTS } from '../src/game/data';

const require = createRequire(import.meta.url);
let pw: typeof import('playwright');
try {
  pw = require('playwright');
} catch {
  pw = require(execSync('npm root -g').toString().trim() + '/playwright');
}
const url = process.argv[2] ?? 'http://localhost:8080/';
const seed = process.argv[3] ?? '11';
/** Atvejis: liver arba spleen (meistro lygyje). */
const caseId = process.argv[4] ?? 'liver';
mkdirSync('shots', { recursive: true });
const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(`${url}?mode=chirurgams&speed=6&seed=${seed}&case=${caseId}`);
await page.waitForTimeout(800);
await page.waitForFunction('!!(window.__startup && window.__startup.ready)', null, { timeout: 180000 }); // T26: įkėlimo langas
await page.evaluate('window.__startup.menu && window.__startup.menu()'); // T29: įkėlimo langas lieka iki „Pradėti“ – testai eina per meniu
await page.click('#masterBtn');
await page.waitForTimeout(1200);
const snap = () => page.evaluate(() => (window as any).__game.snap());
const act = (a: unknown) => page.evaluate((x) => (window as any).__game.act(x), a as any);
const waitIdle = async () => {
  for (let k = 0; k < 900; k++) {
    const b = await page.evaluate(() => { const s = (window as any).__game.snap(); return s && s.busy && s.phase !== 'ended'; });
    if (!b) return;
    await page.waitForTimeout(80);
  }
};
const checks: Record<string, unknown> = {};
let compShot = false;
checks.hintButton = await page.locator('#hintBtn').count();
checks.bleedNumberShown = (await page.locator('#vitals').innerText()).includes('Kraujuoja');
checks.beginBeforeDecision = await page.locator('button[data-act="begin"]').count();
await page.click('button[data-act="triage:look"]');
await page.click('button[data-act="triage:fast"]');
await page.waitForTimeout(300);
checks.findings = (await page.locator('#acts').innerText()).slice(0, 160);
await page.screenshot({ path: 'shots/master-1-priemimas.png' });
const st0 = await snap();
await page.click(st0.variant.stable ? 'button[data-act="triage:ct"]' : 'button[data-act="triage:operate"]');
await page.waitForTimeout(300);
// Užvedus pelę – jokių struktūrų pavadinimų
await page.mouse.move(683, 420);
await page.waitForTimeout(400);
checks.tooltip = await page.locator('#tip').innerText().catch(() => '');

const s0 = await snap();
const v = s0.variant;
checks.variant = v.id;
const react = async () => {
  for (let k = 0; k < 3; k++) {
    const s = await snap();
    if (!s || s.phase !== 'op') return;
    const M = s.master;
    const f = s.flags;
    const comp = (id: string) => M.complications.some((c: any) => c.id === id && c.at !== null && !c.handled);
    if ((M.bileVisible || M.newBleedAt) && !compShot) {
      compShot = true;
      await page.waitForTimeout(300);
      await page.screenshot({ path: 'shots/master-komplikacija.png' });
      checks.complicationShot = M.bileVisible ? 'bile' : 'falciform';
    }
    if (comp('knot') && f.knifeOut && !f.sutured) { await act({ t: 'use', tool: 'needle', target: 'liver' }); await waitIdle(); }
    if (M.bileVisible) { await act({ t: 'use', tool: 'needle', target: 'liver' }); await waitIdle(); }
    if (M.newBleedAt) { await act({ t: 'use', tool: 'kelly', target: 'falciform' }); await waitIdle(); }
    if (comp('lineStop') && !f.paused) { await act({ t: 'pause' }); await waitIdle(); }
    if (comp('tieSlip')) { await act({ t: 'use', tool: 'needle', target: 'splenichilum' }); await waitIdle(); }
    if (comp('sgBleed')) { await act({ t: 'use', tool: 'needle', target: 'shortgastric' }); await waitIdle(); }
    // Kiti organai: susiūta vieta vėl kraujuoja – siūti dar kartą
    for (const t of (v.secondaries ?? []) as string[]) {
      if (M.complications.some((c: any) => c.id === 'rebleed' && c.at !== null && !c.handled) && f.secFound.includes(t) && !f.secRepaired.includes(t)) {
        await act({ t: 'use', tool: 'needle', target: t });
        await waitIdle();
      }
    }
  }
};
const doIt = async (a: any) => {
  const s = await snap();
  if (s.phase === 'ended') return;
  await act(a);
  await waitIdle();
  await page.waitForTimeout(150);
  await react();
};
let shot = false;
if (caseId === 'organ') {
  // Veiksmų seka – tas pats dūris Node aplinkoje (be komplikacijų), komplikacijos sutvarkomos naršyklėje
  const local = createStabGame(Number(seed), false, ['organ', 'vessel', 'wall']);
  const seq: any[] = [];
  const orig = local.game.apply.bind(local.game);
  (local.game as any).apply = (a: any) => { seq.push(a); return orig(a); };
  playAnyStab(local.game, local.kind);
  for (const a of seq) {
    if ((await snap()).phase === 'ended') break;
    if (a.t === 'begin' && (await snap()).phase !== 'prep') continue;
    await doIt(a);
    if (a.t === 'use' && a.tool === 'hands' && a.target === 'knife' && !shot) {
      await page.screenshot({ path: 'shots/master-2-operacija.png' });
      shot = true;
    }
  }
} else if (caseId === 'spleen') {
  for (const a of spleenPlay(v.secondaries ?? v.secondary, !!v.pancreas)) {
    if ((await snap()).phase === 'ended') break;
    if (a.t === 'begin' && (await snap()).phase !== 'prep') continue;
    await doIt(a);
    if (a.t === 'use' && a.tool === 'vascular' && a.target === 'splenichilum' && !shot) {
      await page.screenshot({ path: 'shots/master-2-operacija.png' });
      shot = true;
    }
  }
} else {
for (const a of correctPlay(v.secondary, 'definitive')) {
  if ((await snap()).phase === 'ended') break;
  if (a.t === 'begin' && (await snap()).phase !== 'prep') continue;
  if (a.t === 'decide') {
    const s = await snap();
    const dmg = s.damageIndicated || v.triad || v.contamination;
    await doIt({ t: 'decide', choice: dmg ? 'damage' : 'definitive' });
    if (dmg) {
      for (const q of QUADRANTS) await doIt({ t: 'use', tool: 'forceps', target: q });
      await doIt({ t: 'count' });
      await doIt({ t: 'tempClose' });
      break;
    }
    continue;
  }
  await doIt(a);
  if (a.t === 'use' && a.tool === 'needle' && a.target === 'liver') {
    await doIt({ t: 'use', tool: 'vascular', target: 'hepatoduodenal' });
    if (!shot) {
      await page.screenshot({ path: 'shots/master-2-operacija.png' });
      shot = true;
    }
  }
}
}
for (let k = 0; k < 200 && (await snap()).phase !== 'ended'; k++) await page.waitForTimeout(200);
await page.waitForSelector('.master-res', { timeout: 20000 });
const Q = (await snap()).master.questions as { correct: number }[];
for (let i = 0; i < Q.length; i++) {
  await page.click(`.whyopt[data-i="${i}"][data-j="${Q[i]!.correct}"]`);
  await page.waitForTimeout(400);
}
await page.waitForTimeout(400);
const end = await snap();
await page.screenshot({ path: 'shots/master-3-aptarimas.png', fullPage: true });
const res = {
  checks,
  outcome: end.outcome,
  master: { total: end.masterScore.total, passed: end.masterScore.passed, critical: end.masterScore.critical, decisions: end.master.decisions, comps: end.master.complications, why: end.master.why },
  debriefHead: (await page.locator('.master-res h2').innerText()),
  errors,
};
console.log(JSON.stringify(res, null, 1));
await browser.close();
const bad = errors.length || !end.masterScore.passed || checks.hintButton || checks.bleedNumberShown || checks.beginBeforeDecision || /Kepenys|Liver|Hepar/.test(String(checks.tooltip));
process.exit(bad ? 1 : 0);
