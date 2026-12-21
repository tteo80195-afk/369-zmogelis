// Naudojimas: node scripts/shot.mjs <url> <failas.png> [laukti_ms]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(require('node:child_process').execSync('npm root -g').toString().trim() + '/playwright'); }
const { chromium } = pw;
const [url = 'http://localhost:8080/', out = 'shots/shot.png', wait = '3000'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(url);
await page.waitForTimeout(Number(wait));
const perf = await page.evaluate(() => window.__perf?.snapshot?.() ?? null);
await page.screenshot({ path: out });
console.log(JSON.stringify({ out, perf, errors }));
await browser.close();
