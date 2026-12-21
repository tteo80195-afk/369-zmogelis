/**
 * Pirmosios pagalbos versijų patikra naršyklėje: visos situacijos žaidžiamos teisingai iki galo
 * (vaikams – planšetės ekranas ir lietimas), viena – su klaidomis. Vaikų versija neturi įkelti organų modelių ir WebGL.
 * Naudojimas: npx tsx scripts/e2e-firstaid.ts [url]
 */
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import type { FaSituation } from '../src/firstaid/types';

const require = createRequire(import.meta.url);
let pw: typeof import('playwright');
try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const url = process.argv[2] ?? 'http://localhost:8080/';
const dir = 'src/firstaid/situations';
const SITS: FaSituation[] = readdirSync(dir).map((f) => JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')));
const browser = await pw.chromium.launch();
const results: Record<string, unknown>[] = [];
const errors: string[] = [];

for (const aud of ['vaikams', 'suaugusiems'] as const) {
  const ctx = await browser.newContext(aud === 'vaikams' ? { viewport: { width: 1024, height: 768 }, hasTouch: true } : { viewport: { width: 1366, height: 768 } });
  const page = await ctx.newPage();
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  page.on('pageerror', (e) => errors.push(`${aud}: ${e}`));
  await page.goto(`${url}?mode=${aud}`);
  await page.waitForTimeout(600);
  let bystanders = 0;
  const gates: string[] = [];
  const dismiss = async () => {
    if (await page.locator('#byNo').count()) {
      bystanders++;
      await page.click('#byNo');
    }
  };
  const tap = async (sel: string) => {
    await dismiss();
    return aud === 'vaikams' ? page.tap(sel) : page.click(sel);
  };
  for (const s of SITS.filter((x) => x.audience === aud).sort((a, b) => a.n - b.n)) {
    await page.goto(`${url}?mode=${aud}`);
    await page.waitForTimeout(300);
    await tap(`button.sit[data-id="${s.id}"]`);
    await tap('#go');
    if (s.call112 === 'immediate') await tap('#call112');
    // Stop: pažymėti visus matomus žalingus
    const visible = s.actions.filter((a) => aud !== 'vaikams' || (!a.needs_review && a.sources.length));
    for (const a of visible.filter((x) => x.harmful)) await tap(`.card[data-id="${a.id}"]`);
    await tap('#check');
    await tap('#next');
    for (const t of s.tasks) {
      await dismiss();
      if (await page.locator('#callGate').count()) {
        gates.push(`${s.id}/${t.id}`);
        await tap('#call112');
      }
      await page.locator('.opt', { hasText: t.choice }).first().click();
      if (t.kind === 'tap') await tap('#tap');
      else if (t.kind === 'hold') {
        const box = await page.locator('#pad').boundingBox();
        await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
        await page.mouse.down();
        await page.waitForTimeout((t.minutes ?? 1) * 1000 + 400);
        await page.mouse.up();
      } else if (t.kind === 'rhythm') {
        for (let i = 0; i <= (t.count ?? 30); i++) {
          await page.keyboard.press('Space');
          await page.waitForTimeout(545);
        }
      } else if (t.kind === 'sequence') {
        const steps = t.steps ?? [0, 1, 2];
        for (let i = 0; i < steps.length; i++) await tap(`.spot[data-i="${i}"]`);
      } else if (t.kind === 'count') {
        for (let i = 0; i < (t.count ?? 5); i++) {
          await page.locator('#cnt').dispatchEvent('pointerdown');
          await page.waitForTimeout(120);
        }
      } else if (t.kind === 'place') {
        const ok = t.spots!.find((p) => p.ok)!;
        await tap(`.spot[data-id="${ok.id}"]`);
      } else if (t.kind === 'watch') {
        for (let i = 0; i < 80; i++) {
          await dismiss();
          if (await page.locator('#call112').count()) await page.click('#call112');
          if (await page.locator('#wok').count()) break;
          await page.waitForTimeout(250);
        }
        await tap('#wok');
      }
      await page.waitForTimeout(150);
    }
    await page.waitForSelector('.learned', { timeout: 10000 });
    const last = await page.evaluate(() => (window as any).__faLast);
    const learned = await page.locator('.learned').innerText();
    const warn = await page.locator(aud === 'vaikams' ? '.child-warn' : '.warn-box').innerText();
    results.push({ id: s.id, total: last.score.total, harm: last.score.harm, learned: learned.slice(0, 60), warn: warn.slice(0, 40) });
    if (s.id === 'vaikai-02-nosis') await page.screenshot({ path: 'shots/fa-kids-end.png' });
    if (s.id === 'suaugusiems-04-nekvepuoja') await page.screenshot({ path: 'shots/fa-adult-end.png' });
  }
  const glb = requests.filter((r) => r.includes('abdomen.glb') || r.includes('surgeon'));
  const canvas = await page.locator('canvas:not(.ecg)').count();
  results.push({ audience: aud, surgeonOrModelRequests: glb.length, webglCanvas: canvas, bystandersDismissed: bystanders, callGates: gates });
  await ctx.close();
}

// Su klaidomis: nieko nepažymėti, rinktis žalingą
{
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  await page.goto(`${url}?mode=suaugusiems`);
  await page.click('button.sit[data-id="suaugusiems-01-kraujavimas"]');
  await page.click('#go');
  await page.click('#check');
  const missedShown = await page.locator('.fb.bad').count();
  await page.click('#next');
  // 112 privalomas: kol nepaskambinta, pasirinkimų nėra
  const gateShown = await page.locator('#callGate').count();
  const optsBefore = await page.locator('.opt').count();
  await page.click('#call112');
  await page.waitForTimeout(100);
  const harmfulOpt = page.locator('.opt').filter({ hasNotText: 'Stipriai spausti tiesiai žaizdą tvarsčiu' }).first();
  await harmfulOpt.click();
  const consequence = await page.locator('.fb.bad').innerText();
  await page.screenshot({ path: 'shots/fa-adult-harm.png' });
  results.push({ wrongPlay: { missedShown, gateShown, optsBefore, consequence: consequence.slice(0, 120) } });
  await page.close();
}

// Vaikų klaidos paaiškinimo kontrastas (≥ 7:1)
{
  const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
  await page.goto(`${url}?mode=vaikams`);
  await page.click('button.sit[data-id="vaikai-02-nosis"]');
  await page.click('#go');
  await page.click('#check');
  // Funkcija tekstu, kad tsx nepridėtų __name pagalbinės funkcijos
  const contrast = (await page.evaluate(`(() => {
    function lum(c) {
      const v3 = (c.match(/[\\d.]+/g) || []).slice(0, 3).map(function (x) {
        const v = Number(x) / 255;
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * v3[0] + 0.7152 * v3[1] + 0.0722 * v3[2];
    }
    const out = [];
    document.querySelectorAll('.fb.bad, .fb.bad b, .fb.bad .lbl, .fb.bad div').forEach(function (el) {
      const box = el.closest('.fb.bad');
      const l = [lum(getComputedStyle(el).color), lum(getComputedStyle(box).backgroundColor)].sort(function (x, y) { return y - x; });
      out.push((l[0] + 0.05) / (l[1] + 0.05));
    });
    return out.length ? Math.min.apply(null, out) : 0;
  })()`)) as number;
  await page.screenshot({ path: 'shots/fa-kids-missed.png' });
  results.push({ kidsExplainContrast: Number(contrast.toFixed(1)) });
  if (contrast < 7) errors.push(`kontrastas ${contrast.toFixed(1)} < 7`);
  await page.close();
}
console.log(JSON.stringify({ results, errors }, null, 1));
await browser.close();
const bad = results.some((r) => typeof r.total === 'number' && (r.total as number) < 85) || errors.length || results.some((r) => r.audience === 'vaikams' && ((r.surgeonOrModelRequests as number) > 0 || (r.webglCanvas as number) > 0));
process.exit(bad ? 1 : 0);
