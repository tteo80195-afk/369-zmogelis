import { PostFX } from './scene/post';
import { measureTextures, type FrameBudget } from './perf/budget';
import * as THREE from 'three';
import liver from './cases/liver-knife.json';
import spleenJson from './cases/spleen-trauma.json';
import stabJson from './cases/stab-abdomen.json';
import chestLungJson from './cases/chest-lung.json';
import chestHeartJson from './cases/chest-heart.json';
import thighJson from './cases/thigh-femoral.json';
import blastJson from './cases/blast-bowel.json';
import headJson from './cases/head-edh.json';
import { describeEntry } from './game/stab';
import { createStabGame, onlyFor } from './game/factory';
import { describePatient, type Patient } from './game/patient';
import { ROOMS, ROOM_NAMES, roomForSeed, type RoomVariant } from './scene/room';
import { GAME_NAME, VERSION } from './config';
import type { CaseData } from './game/caseTypes';
import { TARGET_BY_ID, TOOLS, TOOL_BY_ID, type TargetId, type ToolId } from './game/data';
import { fmtTime, Game, type Action, type PrepId, type Snapshot } from './game/engine';
import { CONSCIOUSNESS } from './sim/physiology';
import { LocalClient, type GameClient, type OpponentView } from './net/client';
import { DuelClient } from './net/duel';
import { HudStats } from './perf/HudStats';
import { OperatingScene } from './scene/OperatingScene';
import { renderDebrief } from './ui/debrief';
import { type MasterInfo, type MasterScore } from './game/master';
import { WARNING } from './warning';
import { practiceTick, recordCase, openProgram, recordDrill } from './program/ui';
import { Sound } from './ui/audio';
import { EcgStrip } from './ui/ecg';
import { DynamicResolution, QUALITY, type QualityLevel } from './perf/Quality';
import { setTextureSize } from './scene/textures';

const LIVER = liver as unknown as CaseData;
const SPLEEN = spleenJson as unknown as CaseData;
const STAB = stabJson as unknown as CaseData;
const CHEST_LUNG = chestLungJson as unknown as CaseData;
const CHEST_HEART = chestHeartJson as unknown as CaseData;
const THIGH = thighJson as unknown as CaseData;
const isChest = () => C === CHEST_LUNG || C === CHEST_HEART;
const isThigh = () => C === THIGH;
const BLAST = blastJson as unknown as CaseData;
const isBlast = () => C === BLAST;
const HEAD = headJson as unknown as CaseData;
const isHead = () => C === HEAD;
type HeadSnap = Snapshot & { head?: { pupils: string; volumeMl: number; side: 'R' | 'L'; positioned: boolean; ctRepeated: boolean } };
type ThighSnap = Snapshot & { thigh?: { tq: boolean; tqChecked: boolean; tqMin: number; ischemiaMin: number; fasc: 'done' | 'no' | null; pulseChecked: boolean; leg: 'R' | 'L' } };
let spleenLoading = false;
/** Žaidžiamas atvejis: kepenys (įprastai) arba blužnis (meistro lygyje – atsitiktinai). */
let C: CaseData = LIVER;
document.title = GAME_NAME;

// ---------- Vaizdas ----------
const app = document.getElementById('app')!;
const params0 = new URLSearchParams(location.search);
let quality: QualityLevel = (params0.get('q') as QualityLevel) || (localStorage.getItem('quality') as QualityLevel) || 'medium';
if (!QUALITY[quality]) quality = 'medium';
setTextureSize(QUALITY[quality].textureSize);
// Vidutinėje ir aukštoje kokybėje kraštus lygina SMAA (apdorojime), todėl MSAA nereikia
const postWanted = quality !== 'low' && params0.get('post') !== '0';
const renderer = new THREE.WebGLRenderer({ antialias: quality !== 'low' && !postWanted, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = QUALITY[quality].shadows;
renderer.localClippingEnabled = true;
renderer.toneMappingExposure = 0.82;
renderer.shadowMap.type = QUALITY[quality].shadowType;
// Skaičiuoklė nuvaloma kartą per kadrą (su vaizdo apdorojimu viename kadre būna kelios piešimo eilės)
renderer.info.autoReset = false;
const dynRes = new DynamicResolution(renderer, QUALITY[quality].maxPixelRatio);
dynRes.setMax(QUALITY[quality].maxPixelRatio);
const autoRes = new URLSearchParams(location.search).get('autores') !== '0';
app.appendChild(renderer.domElement);

const world = new OperatingScene(window.innerWidth / window.innerHeight);
const envReady = world.initEnvironment(renderer, quality);
if (params0.get('oda') !== null && Number.isFinite(Number(params0.get('oda')))) world.forceSkin = Math.max(0, Math.min(5, Math.round(Number(params0.get('oda')))));
const post = new PostFX(renderer, world.scene, world.camera, quality);
post.setSize(window.innerWidth, window.innerHeight);
world.setQuality(quality);
const organsReady = world
  .loadOrgans(`${import.meta.env.BASE_URL}models/abdomen.glb`)
  .then((t) => console.info(`Organų modeliai įkelti: ${t} trikampių`))
  .catch((e) => {
    console.warn('Organų modeliai neįkelti, naudojamos paprastos formos', e);
    setTimeout(() => toast('Organų modeliai neįsikėlė – rodomos paprastos formos. Žaisti galima.', true), 500);
  });
renderer.domElement.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  toast('Vaizdo plokštė nutraukė piešimą. Perkraukite puslapį arba pasirinkite žemesnę kokybę.', true);
});
const stats = new HudStats(document.body);

// ---------- T26: įkėlimo langas ir išankstinis šeiderių kompiliavimas ----------
const startup = { ready: false, readyMs: 0, programs: 0, menu: () => closeLoading(), previewStab: () => previewStab };
(window as unknown as Record<string, unknown>).__startup = startup;
let warming = true;
// T29: laukimas naudingas – kol kompiliuojama, rodomas pirmos partijos atvejis ir valdymo patarimas
let firstSeed: number | null = Number(params0.get('seed')) > 0 ? Number(params0.get('seed')) : Math.floor(Math.random() * 1e9);
// T25.4: operacinė pagal pirmos partijos sėklą (?operacine= – testams; room= užimtas dvikovai)
// 6 atvejis – lauko ligoninė (palapinė)
const firstKind = (() => { try { return createStabGame(firstSeed!, false, onlyFor(params0.get('case'))).kind; } catch { return null; } })();
const roomVariant: RoomVariant = (ROOMS as string[]).includes(params0.get('operacine') ?? '') ? (params0.get('operacine') as RoomVariant) : firstKind === 'blast' ? 'palapine' : roomForSeed(firstSeed ?? 0);
let previewStab = -1;
let previewPatient: Patient | null = null;
function casePreview(): string {
  try {
    const { game, kind, stab } = createStabGame(firstSeed!, false, onlyFor(params0.get('case')));
    previewStab = stab.i;
    previewPatient = game.patient;
    const v = game.snapshot(0).vitals;
    const where = kind === 'chest' ? 'krūtinėje' : kind === 'thigh' ? 'šlaunyje' : kind === 'blast' ? 'pilve (sprogimas, skeveldros)' : kind === 'head' ? 'galvoje (kritimas)' : 'pilve';
    return `<h3>Atvejis: durtinė žaizda ${where}</h3>
      <p>${describePatient(game.patient)} ${kind === 'thigh' ? `Dūris ${describeEntry(stab)}; įvykio vietoje uždėtas turniketas, peilis ištrauktas.` : kind === 'blast' ? `Sprogimas: ${describeEntry(stab)}. Pacientas šąla.` : kind === 'head' ? `Kritimas nuo pastolių. KT: epidurinė hematoma smilkinio srityje, sąmonė blogėja.` : `Peilis įsmigęs ${describeEntry(stab)} ir paliktas žaizdoje.`} Vieta: ${ROOM_NAMES[roomVariant]}.</p>
      <p class="small">Pulsas ${v.hr.toFixed(0)} k./min, AKS ${v.sbp.toFixed(0)}/${v.dbp.toFixed(0)} mm Hg, SpO₂ ${v.spo2.toFixed(0)} %, kūno temperatūra ${v.temp.toFixed(1)} °C.</p>`;
  } catch {
    return '<h3>Atvejis: durtinė žaizda</h3><p>Peilis įsmigęs kūne ir paliktas žaizdoje.</p>';
  }
}
const loadingEl = document.createElement('div');
loadingEl.id = 'loading';
loadingEl.innerHTML = `<div class="load-card">
  <b>Ruošiama operacinė…</b>
  <div class="loadbar"><i id="loadBar"></i></div>
  <span id="loadTxt" class="small dim">Įkeliami modeliai · 0 %</span>
  <div class="load-case">${casePreview()}</div>
  <p class="small dim">Valdymas: pasirinkite instrumentą kairėje arba klavišu (1–0, E, R, S, T), tada spauskite struktūrą ant paciento. Užvedus pelę rodomas pavadinimas. Mygtukas „Patarimas“ parodo kitą žingsnį (−2 taškai).</p>
  <div class="load-btns"><button id="loadStart" class="primary" disabled>Pradėti</button> <button id="loadMenu" disabled>Kiti režimai ir nustatymai</button></div>
</div>`;
document.body.appendChild(loadingEl);
const closeLoading = () => {
  loadingEl.classList.add('done');
  setTimeout(() => loadingEl.remove(), 400);
};
(document.getElementById('loadMenu') as HTMLButtonElement).addEventListener('click', closeLoading);
(document.getElementById('loadStart') as HTMLButtonElement).addEventListener('click', () => {
  closeLoading();
  (document.getElementById('solo') as HTMLButtonElement | null)?.click();
});
const setLoad = (f: number, txt: string) => {
  // Langas gali būti jau uždarytas (testų „menu()“) – tada tik praleidžiama
  const bar = document.getElementById('loadBar'), t = document.getElementById('loadTxt');
  if (bar) bar.style.width = `${Math.round(f * 100)}%`;
  if (t) t.textContent = `${txt} · ${Math.round(f * 100)} %`;
};
async function warmup(): Promise<void> {
  const base = import.meta.env.BASE_URL;
  setLoad(0.05, 'Įkeliami organų modeliai');
  await organsReady;
  setLoad(0.2, 'Įkeliama krūtinė, blužnis ir operacinės šviesa');
  // Visi vėliau reikalingi modeliai iš karto (krūtinė, blužnis), kad pirmas jų pasirodymas nestrigdytų
  await Promise.allSettled([world.loadChest(`${base}models/chest.glb`), world.loadSpleen(`${base}models/spleen.glb`), world.loadThigh(`${base}models/thigh.glb`), world.loadHead(`${base}models/head.glb`), envReady]);
  world.setRoom(roomVariant);
  // T32: pirmos partijos paciento kūno forma – prieš krūtinės modelį (drenų vietos, apklotas seka odą)
  if (previewPatient) world.setPatient(previewPatient);
  world.update(0);
  setLoad(0.35, 'Ruošiamos medžiagos ir šešėliai');
  const restore = await world.prewarm(renderer, post.warmTarget(), (f) => setLoad(0.35 + 0.55 * f, 'Ruošiamos medžiagos ir šešėliai'));
  // Matomumas atkuriamas bet kuriuo atveju (net jei bandomasis kadras nepavyktų) – kitaip liktų matomi paslėpti daiktai
  warmRestore = restore;
  // Vienas kadras su viskuo matomu: šešėlių gylio ir apdorojimo šeideriai
  renderer.info.reset();
  try {
    post.render(world.scene, world.camera);
  } finally {
    restore();
    warmRestore = null;
  }
  if (snap) world.applySnapshot(snap);
  world.update(0);
  post.render(world.scene, world.camera);
  setLoad(1, 'Pasiruošta – galite pradėti');
  const ls = document.getElementById('loadStart') as HTMLButtonElement | null, lm = document.getElementById('loadMenu') as HTMLButtonElement | null;
  if (ls) { ls.disabled = false; ls.focus(); }
  if (lm) lm.disabled = false;
  warming = false;
  startup.ready = true;
  startup.readyMs = Math.round(performance.now());
  startup.programs = renderer.info.programs?.length ?? 0;
  console.info(`Paruošta per ${startup.readyMs} ms, šeiderių programų: ${startup.programs}`);
}
let warmRestore: (() => void) | null = null;
void warmup().catch((e) => {
  console.error('Išankstinis paruošimas nepavyko', e);
  warmRestore?.();
  warmRestore = null;
  warming = false;
  startup.ready = true;
  closeLoading();
});
const sound = new Sound();
const ecg = new EcgStrip();
world.setMonitorCanvas(ecg.canvas);

// ---------- Sąsaja ----------
const ui = document.createElement('div');
ui.id = 'ui';
ui.innerHTML = `
  <div id="monitor" class="panel hidden"></div>
  <div id="tools" class="panel hidden"><h3>Instrumentai</h3><div id="toolList"></div></div>
  <div id="side" class="panel hidden">
    <div id="brief"></div>
    <div id="acts"></div>
    <div id="hintBox"></div>
    <h3>Žurnalas</h3><ul id="log"></ul>
  </div>
  <div id="opp" class="panel hidden"></div>
  <div id="coach" class="hidden"><div class="coach-card"><div id="coachText"></div><div class="buttons"><button id="coachNext" class="primary">Toliau</button> <button id="coachSkip">Praleisti</button></div></div></div>
  <div id="busy" class="hidden"><div class="lbl"></div><div class="bar"><i></i></div></div>
  <div id="toast"></div>
  <div id="tip"></div>
  <div id="start" class="overlay"></div>
  <div id="debrief" class="overlay hidden"></div>`;
document.body.appendChild(ui);
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

let client: GameClient | null = null;
let snap: Snapshot | null = null;
let opponent: OpponentView | null = null;
let tool: ToolId = 'scalpel';
let gentle = false;
let mode: 'solo' | 'duel' = 'solo';
let masterMode = new URLSearchParams(location.search).get('master') === '1';
type MSnap = Snapshot & { master?: MasterInfo; masterScore?: MasterScore | null };
let lastHint = '';
let lastLogLen = -1;
let lastToolsKey = '';

function toast(msg: string, bad = false) {
  const t = $('toast');
  t.textContent = msg;
  t.className = bad ? 'show bad' : 'show';
  clearTimeout((toast as unknown as { h: number }).h);
  (toast as unknown as { h: number }).h = window.setTimeout(() => (t.className = ''), 3500);
}

async function act(a: Action) {
  if (!client) return;
  sound.unlock();
  if (a.t === 'use') world.useAnim(ndc);
  const r = await client.send(a);
  if (a.t === 'use') sound.tool(a.tool, r.ok || !/−/.test(r.msg));
  if (!r.ok && /−\d/.test(r.msg)) sound.alarm();
  if (a.t === 'hint') {
    lastHint = r.msg;
    renderHint();
  }
  toast(r.msg, !r.ok);
}

// ---------- Pradžios ekranas ----------
function renderStart() {
  const params = new URLSearchParams(location.search);
  const room = params.get('room');
  $('start').innerHTML = `
  <div class="start-card">
    <h1>${GAME_NAME}</h1>
    <p class="dim">Mokomasis 3D operacijų žaidimas · versija ${VERSION}</p>
    <div class="warn"><b>Įspėjimas.</b> ${WARNING}<br><span class="small">Žaidime rodomos operacijos ir kraujas.</span></div>
    <h3>Atvejis: durtinė žaizda (pilvas arba krūtinė)</h3>
    <p>Peilis įsmigęs kūne. Kiekviena partija – vienas iš 1000 skirtingų dūrių: kas pažeista (širdis, plaučiai, kepenys, blužnis, skrandis, žarnos, inkstai, didelės kraujagyslės ar tik krūtinės ar pilvo siena), lemia tikra anatomija.</p>
    <label><input type="radio" name="real" value="clinical" checked> Klinikinis realizmas</label>
    <label><input type="radio" name="real" value="gentle"> Švelnus (mažiau kraujo)</label>
    <label><input type="checkbox" id="mute"> Be garso</label>
    <label>Grafikos kokybė: <select id="quality"><option value="low">Žema (integruota plokštė)</option><option value="medium">Vidutinė</option><option value="high">Aukšta</option></select></label>
    <div class="row">
      <input id="pname" placeholder="Jūsų vardas" maxlength="20" value="${localStorage.getItem('pname') ?? ''}">
    </div>
    <div class="buttons">
      ${room ? `<button id="join" class="primary">Prisijungti prie dvikovos</button>` : `<button id="solo" class="primary">Treniruotė</button> <button id="duel">Dvikova: sukurti kambarį</button> <button id="masterBtn" title="Be patarimų, pavadinimų ir kraujavimo skaičiaus; diagnozė nežinoma">Meistro lygis</button> <button id="handBtn">Rankos pratimas (siūlė)</button> <button id="progBtn">26 savaičių programa</button>`}
    </div>
    <p class="small"><a href="?">← Kitos versijos (vaikams, suaugusiems)</a></p>
    <p class="dim small">3D anatomija: BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International.</p>
    <p class="dim small">Valdymas: pasirinkite instrumentą (kairėje arba klavišu), tada spauskite struktūrą ant paciento. Užvedus pelę rodomas pavadinimas LT / EN / lotyniškai.</p>
  </div>`;
  const readOpts = () => {
    gentle = (document.querySelector('input[name=real]:checked') as HTMLInputElement).value === 'gentle';
    world.setGentle(gentle);
    sound.muted = ($('mute') as HTMLInputElement).checked;
    const q = ($('quality') as HTMLSelectElement).value as QualityLevel;
    if (q !== quality) {
      localStorage.setItem('quality', q);
      const u = new URL(location.href);
      u.searchParams.set('q', q);
      location.href = u.toString();
      throw new Error('reload');
    }
    const name = ($('pname') as HTMLInputElement).value.trim() || 'Chirurgas';
    localStorage.setItem('pname', name);
    return name;
  };
  ($('quality') as HTMLSelectElement).value = quality;
  $('solo')?.addEventListener('click', () => {
    readOpts();
    masterMode = false;
    startSolo();
  });
  $('masterBtn')?.addEventListener('click', () => {
    readOpts();
    masterMode = true;
    startSolo();
  });
  $('duel')?.addEventListener('click', () => {
    const name = readOpts();
    startDuel(name, null);
  });
  $('progBtn')?.addEventListener('click', () => {
    openProgram({ anatomy: startAnatomyQuiz });
  });
  $('handBtn')?.addEventListener('click', () => {
    void import('./skill/exercise').then((m) => m.openExercise());
  });
  $('join')?.addEventListener('click', () => {
    const name = readOpts();
    startDuel(name, room);
  });
}

function actsKeyReset() {
  const a = document.getElementById('acts');
  if (a) a.dataset.html = '';
}

function begin(c: GameClient) {
  client?.dispose();
  client = c;
  snap = null;
  lastHint = '';
  lastLogLen = -1;
  c.onSnapshot = (s) => {
    // Atvejis ir peilio vieta – iš dūrio
    const nc = s.caseId === 'spleen-trauma' ? SPLEEN : s.caseId === 'stab-abdomen' ? STAB : s.caseId === 'chest-lung' ? CHEST_LUNG : s.caseId === 'chest-heart' ? CHEST_HEART : s.caseId === 'thigh-femoral' ? THIGH : s.caseId === 'blast-bowel' ? BLAST : s.caseId === 'head-edh' ? HEAD : LIVER;
    if (nc !== C) {
      C = nc;
      actsKeyReset();
    }
    world.setCase(C === SPLEEN ? 'spleen' : 'liver');
    world.setRegion(s.region ?? (isChest() ? 'chest' : 'abdomen'));
    if (isHead()) void organsReady.then(() => world.loadHead(`${import.meta.env.BASE_URL}models/head.glb`)).then(() => snap && world.applySnapshot(snap));
    if (isThigh()) void organsReady.then(() => world.loadThigh(`${import.meta.env.BASE_URL}models/thigh.glb`)).then(() => snap && world.applySnapshot(snap));
    // Krūtinės modeliai ir dreno vietos – krūtinės atvejui arba kai peilis per diafragmą pasiekė plautį
    if (isChest() || s.stab?.hits.some((h) => ['lungR', 'lungL', 'ita'].includes(h[0]))) void organsReady.then(() => world.loadChest(`${import.meta.env.BASE_URL}models/chest.glb`)).then(() => snap && world.applySnapshot(snap));
    if ((C === SPLEEN || s.stab?.hits.some((h) => h[0] === 'spleen')) && !spleenLoading) {
      spleenLoading = true;
      void organsReady.then(() => world.loadSpleen(`${import.meta.env.BASE_URL}models/spleen.glb`)).then(() => snap && world.applySnapshot(snap));
    }
    world.setStab(s.stab);
    const key = `${s.phase}|${s.flags.table.join(',')}`;
    const toolsChanged = key !== lastToolsKey;
    lastToolsKey = key;
    snap = s;
    if (toolsChanged) renderTools();
    world.applySnapshot(s);
    world.setAssistant(s.flags.assistant);
    if (s.phase !== 'ended' && !$('debrief').classList.contains('hidden')) {
      $('debrief').classList.add('hidden');
      lastLogLen = -1;
      lastHint = '';
    }
    renderHud();
  };
  c.onOpponent = (o) => {
    opponent = o;
    renderOpponent();
  };
  $('start').classList.add('hidden');
  $('debrief').classList.add('hidden');
  for (const id of ['monitor', 'tools', 'side']) $(id).classList.remove('hidden');
  $('opp').classList.toggle('hidden', mode !== 'duel');
  renderTools();
  if (!masterMode && !localStorage.getItem('coachDone') && !new URLSearchParams(location.search).get('speed')) setTimeout(() => showCoach(0), 600);
}

// Trumpas mokymas pirmą kartą (galima praleisti; vėliau – mygtukas „?“)
const COACH = [
  { el: 'side', text: '<b>1. Pasiruošimas (60 s).</b> Dešinėje: įtvirtinkite peilį, saugos patikra, kraujas, antibiotikas, šildymas, platus laukas ir instrumentų stalas. Tada „Pradėti operaciją“.' },
  { el: 'tools', text: '<b>2. Instrumentai.</b> Pasirinkite kairėje arba klavišu (Q, 1–9, 0, E, R). Apačioje matote, kam instrumentas skirtas ir kas bus, jei naudosite netinkamai.' },
  { el: null, text: '<b>3. Darbas.</b> Užveskite pelę ant paciento – matysite struktūros pavadinimą. Spauskite, kad naudotumėte instrumentą. Skalpeliu <b>laikykite ir veskite</b> pjūvio linija. Veiksmai trunka – stebėkite eigos juostą, pacientas tuo metu kraujuoja.' },
  { el: 'monitor', text: '<b>4. Pacientas.</b> Viršuje – rodikliai ir kraujavimas. Tarpas – paduoti instrumentą asistentui (siurbtukas, rankos). H – patarimas (−2 taškai). Sėkmės!' },
];
let coachStep = -1;
function showCoach(i: number) {
  coachStep = i;
  document.querySelectorAll('.coach-hl').forEach((e) => e.classList.remove('coach-hl'));
  if (i < 0 || i >= COACH.length) {
    $('coach').classList.add('hidden');
    localStorage.setItem('coachDone', '1');
    return;
  }
  const c = COACH[i]!;
  $('coachText').innerHTML = c.text;
  if (c.el) $(c.el).classList.add('coach-hl');
  $('coach').classList.remove('hidden');
}
$('coachNext').addEventListener('click', () => showCoach(coachStep + 1));
$('coachSkip').addEventListener('click', () => showCoach(-1));

function startSolo() {
  mode = 'solo';
  opponent = null;
  const fixed = Number(new URLSearchParams(location.search).get('seed'));
  // Pirmoji partija – ta, kurios aprašymas buvo rodomas įkėlimo lange
  const seed = fixed > 0 ? fixed : (firstSeed ?? Math.floor(Math.random() * 1e9));
  firstSeed = null;
  // Meistro lygis: atvejis nežinomas – kepenys arba blužnis (testams ?case=)
  const want = new URLSearchParams(location.search).get('case');
  // Bet kuris iš 1000 dūrių (anatomija lemia atvejį); ?case= – tik tam tikra klasė (testams)
  const caseId = want === 'spleen' || want === 'liver' || want === 'organ' || want === 'chest' || want === 'thigh' || want === 'blast' || want === 'head' ? want : 'any';
  begin(new LocalClient(seed, Number(new URLSearchParams(location.search).get('speed')) || 1, masterMode, caseId));
}

function startDuel(name: string, room: string | null) {
  mode = 'duel';
  masterMode = false;
  C = LIVER;
  world.setCase('liver');
  const d = new DuelClient(name, room, (msg) => {
    $('brief').innerHTML = msg;
  });
  begin(d);
}

// ---------- Instrumentai ----------
function renderTools() {
  world.setHeld(tool);
  const T = TOOL_BY_ID[tool];
  const names = T.allowed.map((a) => TARGET_BY_ID[a].lt);
  const allowed = names.length > 6 ? `${names.slice(0, 6).join(', ')} ir kt. (${names.length})` : names.join(', ');
  $('toolList').innerHTML =
    TOOLS.map((t) => {
      const onTable = !snap || snap.flags.table.includes(t.id);
      const box = snap?.phase === 'prep' && t.id !== 'hands' ? `<input type="checkbox" class="tbl" data-tbl="${t.id}" ${onTable ? 'checked' : ''} title="Ant stalo">` : '';
      return `<div class="toolrow">${box}<button class="tool ${t.id === tool ? 'sel' : ''} ${onTable ? '' : 'off'}" data-tool="${t.id}" title="${t.en}: ${t.purpose}${onTable ? '' : ' (nėra ant stalo)'}"><kbd>${t.key}</kbd> ${t.lt}</button></div>`;
    }).join('') +
    `<div class="toolinfo"><b>${T.lt}</b> <span class="dim">${T.en}</span><br>${T.purpose}.<br><span class="dim">Laikymas:</span> ${T.grip}.${masterMode ? '' : `<br><span class="dim">Tinka:</span> ${allowed}.<br><span class="bad">Klaidingai:</span> ${T.misuse}.`}${T.assist ? `<br><span class="dim">Tarpas – paduoti asistentui:</span> ${T.assist}.` : ''}</div>` +
    `<div class="dim small">Ratukas – pasukti · dešinys klavišas – padėti · Tarpas – paduoti asistentui · X – atsiimti · H – patarimas</div>`;
  $('toolList').querySelectorAll<HTMLInputElement>('input.tbl').forEach((cb) =>
    cb.addEventListener('change', () => act({ t: 'table', tool: cb.dataset.tbl as ToolId, on: cb.checked })),
  );
  $('toolList').querySelectorAll<HTMLButtonElement>('button').forEach((b) =>
    b.addEventListener('click', () => {
      tool = b.dataset.tool as ToolId;
      renderTools();
    }),
  );
}

window.addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).tagName === 'INPUT') return;
  if (e.code === 'Space' && snap?.phase === 'op') {
    e.preventDefault();
    act({ t: 'assist', tool });
    return;
  }
  if ((e.key === 'x' || e.key === 'X') && snap?.phase === 'op') act({ t: 'assist', tool: null });
  const t = TOOLS.find((x) => x.key.toLowerCase() === e.key.toLowerCase());
  if (t) {
    tool = t.id;
    renderTools();
  }
  if (e.key === 'h' || e.key === 'H') document.getElementById('hintBtn')?.click();
});

// ---------- Monitorius ----------
function vital(label: string, value: string, cls = '') {
  return `<div class="vital ${cls}"><span>${label}</span><b>${value}</b></div>`;
}

/** Šlaunis (T34): pulsas pėdoje ir sprendimas dėl fasciotomijos (pėda ir blauzda – už vaizdo ribų). */
function thighButtons(s: ThighSnap, lock: string): string {
  const T = s.thigh;
  if (!T) return '';
  let h = `<div class="small">Turniketas: ${T.tq ? `užveržtas (išemija ${T.ischemiaMin} min.)` : 'atlaisvintas'}</div>`;
  h += `<button data-act="use:hands@foot" ${lock}>Pulsas pėdoje (Doplerio zondas)${T.pulseChecked ? ' ✓' : ''}</button>`;
  h += T.fasc
    ? `<div class="decided">Fasciotomija: ${T.fasc === 'done' ? 'atlikta' : 'nedaroma'}</div>`
    : `<button data-act="use:scalpel@calf" ${lock}>Blauzdos fasciotomija</button><button data-act="noFasciotomy" ${lock}>Fasciotomijos nereikia</button>`;
  return h;
}

/** Krūtinė: dreno kiekis ir sprendimas atverti ar stebėti. */
function chestButtons(s: Snapshot, lock: string): string {
  const Cm = (s as MSnap).master?.chest;
  if (!Cm) return '';
  const drain = Cm.drains.R || Cm.drains.L;
  let h = `<button data-act="drainCheck" ${drain ? '' : 'disabled'}>Dreno kiekis</button>`;
  const abd = s.flags.peritoneumOpen && (s.variant.secondaries ?? []).some((t) => !['heart', 'lungR', 'lungL', 'aortaT', 'pulmTrunk', 'svc', 'ita'].includes(t));
  if (abd && Cm.kind === 'heart') h += `<button data-act="extendAbdomen" ${lock}>Pratęsti pjūvį į pilvą</button>`;
  if (Cm.kind !== 'heart') {
    h += Cm.decision
      ? `<div class="decided">Sprendimas: ${Cm.decision === 'open' ? 'atverti krūtinę' : 'stebėti'}</div>`
      : `<button data-act="chest:open" ${lock}>Atverti krūtinę</button><button data-act="chest:observe" ${lock}>Stebėti</button>`;
  }
  return h;
}

function renderHud() {
  const s = snap;
  if (!s) return;
  const v = s.vitals;
  const clock = s.phase === 'prep' ? `Pasiruošimas ${fmtTime(s.prepLeft)}` : s.phase === 'op' ? `Operacija ${fmtTime(s.opLeft)}` : 'Baigta';
  const mon = $('monitor');
  if (!mon.contains(ecg.canvas)) {
    mon.innerHTML = '<div id="vitals"></div>';
    mon.prepend(ecg.canvas);
  }
  $('vitals').innerHTML =
    `<div class="clock">${clock}</div>` +
    vital('Pulsas', v.hr.toFixed(0), v.hr > 120 ? 'bad' : v.hr > 100 ? 'warn' : '') +
    vital('AKS', `${v.sbp.toFixed(0)}/${v.dbp.toFixed(0)}`, v.sbp < 90 ? 'bad' : '') +
    vital('SpO₂', `${v.spo2.toFixed(0)} %`, v.spo2 < 92 ? 'bad' : '') +
    vital('Kvėp.', v.rr.toFixed(0)) +
    vital('Temp.', `${v.temp.toFixed(1)} °C`, v.temp < 35 ? 'bad' : '') +
    vital('pH', v.ph.toFixed(2), v.ph < 7.2 ? 'bad' : '') +
    // Meistro lygyje kraujavimo skaičiaus nėra: vertinama iš vaizdo ir monitoriaus
    (isHead() && (s as HeadSnap).head ? vital('Vyzdžiai', (s as HeadSnap).head!.pupils, (s as HeadSnap).head!.pupils === 'lygūs' ? '' : 'bad') : '') +
    (masterMode ? '' : vital('Netekta', `${v.lostMl.toFixed(0)} ml`) +
    vital('Kraujuoja', `${v.bleedMlMin.toFixed(0)} ml/min`, v.bleedMlMin > 100 ? 'bad' : v.bleedMlMin > 20 ? 'warn' : '')) +
    (masterMode && (s as MSnap).master && s.flags.pringle ? vital('Pringle', fmtTime((s as MSnap).master!.pringleS), (s as MSnap).master!.pringleS > 720 ? 'bad' : '') : '') +
    vital('Perpilta / liko', `${v.transfusedMl.toFixed(0)} ml / ${v.bloodUnitsLeft} vnt.`) +
    ((s as MSnap).master?.chest?.checked ? vital('Drenas D / K', `${(s as MSnap).master!.chest!.drained.R} / ${(s as MSnap).master!.chest!.drained.L} ml`, Math.max((s as MSnap).master!.chest!.drained.R, (s as MSnap).master!.chest!.drained.L) >= 1500 ? 'bad' : '') : '') +
    (masterMode ? '' : vital('ATLS', `${['', 'I', 'II', 'III', 'IV'][v.atlsClass]} kl.`, v.atlsClass >= 3 ? 'bad' : '')) +
    (s.phase === 'prep' ? vital('Sąmonė', CONSCIOUSNESS[v.atlsClass]) : '');

  const f = s.flags;
  const busyNow = !!s.busy && s.phase === 'op';
  const b = (id: string, label: string, done: boolean, extra = '') =>
    `<button data-act="${id}" class="${done ? 'done' : ''}" ${done ? 'disabled' : ''} ${extra}>${done ? '✓ ' : ''}${label}</button>`;
  // Kol vyksta veiksmas, uždarymo ir sprendimo mygtukai išjungti
  const lock = busyNow ? 'disabled title="Palaukite, kol baigsis veiksmas"' : '';
  let acts = '';
  const M = (s as MSnap).master;
  if (s.phase === 'prep' && masterMode && M && M.triage.decided !== 'operate') {
    acts =
      `<h3>Priėmimo skyrius</h3>` +
      M.findings.map((x) => `<p class="small">${x}</p>`).join('') +
      b('triage:look', 'Apžiūrėti pacientą', M.triage.look) +
      b('triage:fast', 'Ultragarsas (FAST)', M.triage.fast) +
      `<h3>Sprendimas</h3><button data-act="triage:operate" class="primary">Skubiai į operacinę</button>` +
      `<button data-act="triage:ct">Kompiuterinė tomografija</button><button data-act="triage:observe">Stebėti skyriuje</button>`;
  } else if (s.phase === 'prep') {
    acts =
      `<h3>Pasiruošimas</h3>` +
      (isHead() ? b('prep:headPos', 'Galvos padėtis (žiedas, pasukta, galūgalis pakeltas)', !!(s as HeadSnap).head?.positioned) + (masterMode ? '' : b('prep:repeatCT', 'Pakartoti KT prieš operaciją', !!(s as HeadSnap).head?.ctRepeated)) : isBlast() ? '' : isThigh() ? b('prep:tqCheck', 'Turniketas: patikrinti ir užrašyti laiką', !!(s as ThighSnap).thigh?.tqChecked) : C === SPLEEN ? '' : b('prep:fixKnife', 'Įtvirtinti peilį', f.knifeFixed)) +
      b('prep:checklist', 'Saugos patikra', f.checklist) +
      b('prep:orderBlood', `Užsakyti kraują (${C.bloodUnits} vnt.)`, f.bloodOrdered) +
      b('prep:antibiotic', 'Antibiotikas', f.antibiotic) +
      b('prep:warming', 'Šildymas', f.warming) +
      b('prep:prepWide', isHead() ? 'Nukirpti plaukus, paruošti pusę galvos' : isThigh() ? 'Paruošti plačiai (abi kojos ir pilvas)' : 'Paruošti lauką plačiai (smakras–keliai)', f.prepWide === true, f.prepWide === false ? 'disabled' : '') +
      b('prep:prepNarrow', isHead() ? 'Paruošti tik mažą sritį' : isThigh() ? 'Paruošti tik sužeistą šlaunį' : 'Paruošti tik pilvą', f.prepWide === false, f.prepWide === true ? 'disabled' : '') +
      b('table:set', `Instrumentų stalas: standartinis rinkinys (${f.table.length - 1}/${TOOLS.length - 1})`, f.table.length >= TOOLS.length) +
      `<button data-act="begin" class="primary">Pradėti operaciją</button>`;
  } else if (s.phase === 'op') {
    acts =
      `<h3>Komanda</h3>` +
      `<div class="small">Asistentas: ${f.assistant ? TOOL_BY_ID[f.assistant].lt : 'laisvas'}</div>` +
      (!f.checklist ? b('prep:checklist', 'Saugos patikra', false) : '') +
      (!f.bloodOrdered ? b('prep:orderBlood', 'Užsakyti kraują', false) : '') +
      (!f.warming ? b('prep:warming', 'Šildymas', false) : '') +
      (!f.antibiotic ? b('prep:antibiotic', 'Antibiotikas', false) : '') +
      b('pause', 'Pauzė: perpilti kraują', f.paused) +
      (isHead() ? '' : isThigh() ? thighButtons(s as ThighSnap, lock) : isChest() ? chestButtons(s, lock) : C === SPLEEN ? '' : f.decision
        ? `<div class="decided">Sprendimas: ${f.decision === 'damage' ? 'žalos kontrolė' : 'galutinis sutvarkymas'}</div>`
        : `<button data-act="decide:definitive" ${lock}>Galutinis sutvarkymas</button><button data-act="decide:damage" ${lock}>Žalos kontrolė</button>`) +
      `<button data-act="count" ${lock}>Skaičiuoti servetėles ir instrumentus${f.counted ? ' ✓' : ''}</button>` +
      (!isChest() && !isThigh() && !isHead() && f.decision === 'definitive' ? b('drain', 'Įstatyti dreną', f.drain, lock) : '') +
      (!isChest() && !isThigh() && !isHead() && f.decision === 'damage' ? b('tempClose', 'Laikinas uždarymas (neigiamo slėgio tvarstis)', f.tempClosed, lock) : '');
  }
  if (s.phase !== 'ended' && !masterMode) {
    acts += s.hintLevel >= 3
      ? `<button id="hintBtn" class="hint" disabled>Šiam žingsniui panaudoti visi 3 patarimai</button>`
      : `<button id="hintBtn" data-act="hint" class="hint">Patarimas: −2 taškai${s.hintLevel ? ` (${s.hintLevel + 1}/3 lygis)` : ''}</button>`;
  }
  const actsEl = $('acts');
  if (actsEl.dataset.html !== acts) {
    actsEl.innerHTML = acts;
    actsEl.dataset.html = acts;
    actsEl.querySelectorAll<HTMLButtonElement>('button[data-act]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const [k, arg] = btn.dataset.act!.split(':');
        if (k === 'prep') act({ t: 'prep', id: arg as PrepId });
        else if (k === 'triage') act({ t: 'triage', id: arg } as unknown as Action);
        else if (k === 'chest') act({ t: 'chestDecide', choice: arg as 'open' | 'observe' });
        else if (k === 'drainCheck') act({ t: 'drainCheck' });
        else if (k === 'extendAbdomen') act({ t: 'extendAbdomen' });
        else if (k === 'noFasciotomy') act({ t: 'noFasciotomy' });
        else if (k === 'use') { const [tl, tg] = arg!.split('@'); act({ t: 'use', tool: tl as ToolId, target: tg as TargetId }); }
        else if (k === 'table') act({ t: 'table', tool: 'set', on: true });
        else if (k === 'decide') act({ t: 'decide', choice: arg as 'definitive' | 'damage' });
        else act({ t: k as 'begin' | 'pause' | 'count' | 'drain' | 'tempClose' | 'hint' } as Action);
      }),
    );
  }

  if (s.phase === 'prep' && mode === 'solo' && masterMode) {
    $('brief').innerHTML = `<div class="warn small">${WARNING}</div><h3>Meistro lygis</h3><p class="small">${s.patient ? describePatient(s.patient) : 'Vyras.'} ${isHead() ? 'Kritimas nuo pastolių, sąmonė blogėja.' : isBlast() ? `Sprogimas: ${s.stab ? describeEntry(s.stab) : 'skeveldros pilve'}.` : isThigh() ? `Durtinė žaizda ${s.stab ? describeEntry(s.stab) : 'šlaunyje'}, įvykio vietoje uždėtas turniketas.` : `Peilis įsmigęs ${s.stab ? describeEntry(s.stab) : 'kūne'}.`} Daugiau nieko nežinoma. Patarimų, žingsnių sąrašo ir struktūrų pavadinimų nėra.</p>`;
  } else if (s.phase === 'prep' && mode === 'solo') {
    $('brief').innerHTML = `<div class="warn small">${WARNING}</div><h3>${isHead() ? 'Kritimas nuo pastolių: epidurinė hematoma' : isBlast() ? 'Sprogimas: skeveldros pilve' : isThigh() ? 'Durtinė šlaunies žaizda' : isChest() ? 'Durtinė krūtinės žaizda' : 'Durtinė pilvo žaizda'}</h3><p class="small">${s.patient ? describePatient(s.patient) + ' ' : ''}${isHead() ? `KT skubios pagalbos skyriuje: epidurinė hematoma ${(s as HeadSnap).head?.side === 'L' ? 'kairėje' : 'dešinėje'} smilkinio srityje (~${(s as HeadSnap).head?.volumeMl ?? '?'} ml). Vyzdžiai ${(s as HeadSnap).head?.pupils ?? '?'}, sąmonė blogėja.` : isBlast() ? `Lauko ligoninė. ${s.stab ? describeEntry(s.stab) : 'Skeveldros pilve'}. Pacientas šąla, pilvas įtemptas.` : isThigh() ? `Dūris ${s.stab ? describeEntry(s.stab) : 'į šlaunį'}. Įvykio vietoje uždėtas turniketas${(s as ThighSnap).thigh ? ` (prieš ${(s as ThighSnap).thigh!.tqMin} min.)` : ''}, peilis ištrauktas.` : `Peilis įsmigęs ${s.stab ? describeEntry(s.stab) : 'pilve'}. Peilis paliktas žaizdoje.`}</p><p class="small dim">Įranga: ${C.equipment.join(', ')}</p>`;
  } else if (s.phase !== 'prep' && mode === 'solo') $('brief').innerHTML = '';

  if (s.events.length !== lastLogLen || s.phase === 'ended') {
    lastLogLen = s.events.length;
    // Meistro lygyje žingsnių pavadinimų žurnale nėra (būtų žingsnių sąrašas)
    $('log').innerHTML = s.events
      .filter((e) => !masterMode || (e.kind !== 'step' && e.kind !== 'hint'))
      .slice(-14)
      .reverse()
      .map((e) => `<li class="${e.kind}"><span class="t">${fmtTime(e.t)}</span> ${e.text}${e.points ? ` <b>−${e.points}</b>` : ''}</li>`)
      .join('');
  }
  renderHint();
  const busy = $('busy');
  if (s.busy && s.phase === 'op') {
    busy.classList.remove('hidden');
    (busy.querySelector('.lbl') as HTMLElement).textContent = `${s.busy.label} · liko ${Math.ceil(s.busy.left)} s`;
    (busy.querySelector('i') as HTMLElement).style.width = `${(100 * (1 - s.busy.left / s.busy.total)).toFixed(1)}%`;
  } else busy.classList.add('hidden');
  if (s.phase === 'ended' && s.score && $('debrief').classList.contains('hidden')) showDebrief();
  else if (s.phase === 'ended' && mode === 'duel') refreshDuelVerdict();
}

function renderHint() {
  const s = snap;
  if (masterMode) {
    $('hintBox').innerHTML = '';
    return;
  }
  if (!s) return;
  const step = C.steps[s.hintStep - 1];
  $('hintBox').innerHTML = lastHint && s.hintLevel > 0 && step ? `<div class="hinttext">${lastHint}</div>` : '';
  const where = s.hintWhere ?? step?.hint.where ?? [];
  world.highlight(s.hintLevel >= 3 && step ? where.filter((w) => !w.includes(':')) as never : []);
  // Mygtukų paryškinimas (pvz., „prep:checklist“, „act:pause“)
  document.querySelectorAll('#acts .hint-hl').forEach((e) => e.classList.remove('hint-hl'));
  if (s.hintLevel >= 3 && step) {
    for (const w of where.filter((x) => x.includes(':'))) {
      const key = w.startsWith('act:') ? w.slice(4) : w;
      document.querySelectorAll(`#acts button[data-act^="${key}"]`).forEach((e) => e.classList.add('hint-hl'));
    }
  }
}

function renderOpponent() {
  const o = opponent;
  if (!o) return;
  $('opp').innerHTML =
    `<h3>Varžovas: ${o.name}${o.connected ? '' : ' (atsijungęs)'}</h3>` +
    `<div class="small">Etapas: ${o.phase} · žingsniai ${o.stepsDone}/15</div>` +
    `<div class="row3">${vital('Pulsas', o.hr.toFixed(0))}${vital('AKS', o.sbp.toFixed(0))}${vital('SpO₂', o.spo2.toFixed(0))}</div>` +
    `<div class="small">Netekta ${o.lossMl.toFixed(0)} ml · kraujuoja ${o.bleed.toFixed(0)} ml/min</div>` +
    (o.ended ? `<div class="small"><b>${o.survived ? 'Pacientas gyvas' : 'Pacientas mirė'}</b>${o.score !== null ? ` · ${o.score.toFixed(1)} tšk.` : ''}</div>` : '');
}

let recordedFor: Snapshot | null = null;
const COMP_LT: Record<string, string> = {
  knot: 'Atsipalaidavo kepenų siūlės mazgas – kraujavimas grįžo',
  newBleed: 'Nuslydo pjautuvinio raiščio ligatūra – naujas kraujavimas',
  bile: 'Tulžies nutekėjimas iš kepenų žaizdos',
  lineStop: 'Nutrūko kraujo perpylimas – krito spaudimas',
  tieSlip: 'Nuslydo blužnies vartų ligatūra – kraujavimas grįžo',
  sgBleed: 'Kraujuoja trumpoji skrandžio kraujagyslė',
};
function masterBlock(s: MSnap): string {
  const ms = s.masterScore!;
  const M = s.master!;
  const comps = M.complications.map((c) => `<li>${COMP_LT[c.id]}: ${c.at === null ? 'neįvyko' : `${fmtTime(c.at)} – ${c.handled ? '<span class="st ok">pastebėta ir sutvarkyta</span>' : '<span class="st miss">nepastebėta</span>'}`}</li>`).join('');
  const why = M.questions.map((w, i) => `<div class="why"><b>${i + 1}. ${w.q}</b>${w.options.map((o, j) => {
    const chosen = M.why[i];
    const cls = chosen === null ? '' : j === w.correct ? 'ok' : chosen === j ? 'bad' : '';
    return `<button class="whyopt ${cls}" data-i="${i}" data-j="${j}" ${chosen !== null ? 'disabled' : ''}>${o}</button>`;
  }).join('')}</div>`).join('');
  return `<div class="master-res ${ms.passed ? 'pass' : 'fail'}"><h2>${ms.passed ? 'Meistro atvejis išlaikytas' : 'Neišlaikyta'}</h2>
    ${ms.critical.length ? `<p><b>Kritinė klaida:</b> ${ms.critical.join('; ')}</p>` : ''}
    <p class="small">Variantas: ${s.variant.lt}. Sprendimų: ${M.decisions}. ${M.findings.length ? '' : 'Pacientas neįvertintas prieš sprendimą.'}</p>
    <h3>Nepranešamos komplikacijos</h3><ul>${comps}</ul>
    <h3>Kodėl? (kiekvienas neteisingas pagrindimas −4)</h3>${why}</div>`;
}
function showDebrief() {
  if (!snap?.score) return;
  const ms = (snap as MSnap).masterScore;
  if (recordedFor !== snap && mode === 'solo') {
    recordedFor = snap;
    const crit = ms ? ms.critical.length > 0 : !!snap.score.deductions.find((d) => /tamponas|Sužalota sveika struktūra: (Pilvinė aorta|Apatinė tuščioji|Kepenų ir dvylikapirštės)/.test(d.reason)) || !snap.outcome?.survived;
    // Meistro rezultatas įrašomas tik atsakius į klausimus
    if (!ms) recordCase(C === LIVER ? 'kepenys' : C === SPLEEN ? 'bluznis' : isThigh() ? 'slaunis' : isBlast() ? 'sprogimas' : isHead() ? 'galva' : 'organai', snap.score.total, crit, snap.vitals.lostMl - (snap.initialLossMl ?? C.patient.initialLossMl));
    else if (ms && (snap as MSnap).master!.why.every((x) => x !== null)) recordCase(C === SPLEEN ? 'meistras-bluznis' : C === STAB ? 'meistras-organai' : isChest() ? 'meistras-krutine' : isThigh() ? 'meistras-slaunis' : isBlast() ? 'meistras-sprogimas' : isHead() ? 'meistras-galva' : 'meistras-kepenys', ms.total, crit, snap.vitals.lostMl - (snap.initialLossMl ?? C.patient.initialLossMl));
    else recordedFor = null;
  }
  const d = $('debrief');
  const shown: Snapshot = ms
    ? { ...snap, score: { ...snap.score, total: ms.total, deductions: [...snap.score.deductions, ...ms.masterDeductions.map((x) => ({ category: 'penalty' as const, points: x.points, reason: x.reason, source: x.source }))] } }
    : snap;
  d.innerHTML = renderDebrief(shown, mode === 'duel' && opponent ? opponent : null, C);
  if (ms) (d.firstElementChild ?? d).insertAdjacentHTML('afterbegin', masterBlock(snap as MSnap));
  d.classList.remove('hidden');
  d.querySelectorAll<HTMLButtonElement>('.whyopt').forEach((btn) => btn.addEventListener('click', async () => {
    await client?.send({ t: 'why', i: Number(btn.dataset.i), choice: Number(btn.dataset.j) } as unknown as Action);
    setTimeout(() => showDebrief(), 150);
  }));
  $('again').addEventListener('click', () => {
    if (mode === 'duel' && client instanceof DuelClient) client.rematch();
    else startSolo();
  });
  $('menu').addEventListener('click', () => {
    client?.dispose();
    client = null;
    d.classList.add('hidden');
    for (const id of ['monitor', 'tools', 'side', 'opp']) $(id).classList.add('hidden');
    history.replaceState(null, '', `${location.pathname}?mode=chirurgams`);
    $('start').classList.remove('hidden');
    renderStart();
  });
}

let lastVerdictKey = '';
function refreshDuelVerdict() {
  const key = JSON.stringify(opponent?.score ?? null);
  if (key === lastVerdictKey) return;
  lastVerdictKey = key;
  if (!$('debrief').classList.contains('hidden')) showDebrief();
}

// ---------- Anatomija be užrašų (programos blokas, 5–8 sav.) ----------
const QUIZ_IDS: TargetId[] = ['liver', 'gallbladder', 'stomach', 'duodenum', 'bowel', 'diaphragm', 'hepatoduodenal', 'falciform', 'kidney', 'bileduct'];
const QUIZ_MS = 5000;
let quiz: { items: TargetId[]; i: number; ok: number; t0: number; timer: number; log: { id: TargetId; got: TargetId | null; ms: number }[] } | null = null;

function startAnatomyQuiz() {
  // Atviras pilvas be partijos: vietinė partija tik vaizdui (pjūvis ir pilvaplėvė atverti)
  const g = new Game(LIVER, 1);
  const prepare: Action[] = [{ t: 'table', tool: 'set', on: true }, { t: 'begin' }, { t: 'use', tool: 'scalpel', target: 'skin' }, { t: 'use', tool: 'scissors', target: 'peritoneum' }, { t: 'use', tool: 'suction', target: 'abdomen' }];
  for (const a of prepare) {
    g.apply(a);
    while (g.busy) g.tick(0.5);
  }
  client?.dispose();
  client = null;
  snap = null;
  C = LIVER;
  world.setCase('liver');
  // Švarus laukas: be peilio ir be kraujavimo (tik anatomijai)
  const s0 = g.snapshot();
  s0.flags.knifeOut = true;
  s0.vitals.bleedMlMin = 0;
  s0.arterial = false;
  world.applySnapshot(s0);
  $('start').classList.add('hidden');
  const items = [...QUIZ_IDS, ...QUIZ_IDS].map((x) => ({ x, r: Math.random() })).sort((a, b) => a.r - b.r).map((o) => o.x);
  let panel = document.getElementById('quiz');
  if (!panel) {
    panel = document.createElement('div');
    panel.id = 'quiz';
    panel.className = 'panel';
    document.body.appendChild(panel);
  }
  panel.classList.remove('hidden');
  quiz = { items, i: 0, ok: 0, t0: performance.now(), timer: 0, log: [] };
  quiz.timer = window.setInterval(() => {
    if (!quiz) return;
    const left = QUIZ_MS - (performance.now() - quiz.t0);
    const bar = document.querySelector<HTMLElement>('#quiz i');
    if (bar) bar.style.width = `${Math.max(0, (left / QUIZ_MS) * 100)}%`;
    if (left <= 0) quizAnswer(null);
  }, 100);
  showQuizItem();
}

function showQuizItem() {
  if (!quiz) return;
  const id = quiz.items[quiz.i]!;
  $('quiz').innerHTML = `<div class="small">Anatomija be užrašų · ${quiz.i + 1} / ${quiz.items.length} · teisingai ${quiz.ok}</div><div class="q">Spustelėkite: <b>${TARGET_BY_ID[id].lt}</b> <span class="dim">(${TARGET_BY_ID[id].la})</span></div><div class="bar"><i></i></div>`;
  quiz.t0 = performance.now();
}

function quizAnswer(got: TargetId | null) {
  if (!quiz) return;
  const want = quiz.items[quiz.i]!;
  const ms = performance.now() - quiz.t0;
  const right = got === want && ms <= QUIZ_MS;
  if (right) quiz.ok++;
  quiz.log.push({ id: want, got, ms });
  toast(right ? '✓' : `✗ ${got ? `Tai: ${TARGET_BY_ID[got].lt}` : 'Laikas baigėsi'}`, !right);
  quiz.i++;
  if (quiz.i < quiz.items.length) return showQuizItem();
  window.clearInterval(quiz.timer);
  const pct = quiz.ok / quiz.items.length;
  const passed = pct >= 0.95;
  recordDrill('b2', passed);
  (window as unknown as Record<string, unknown>).__quizLast = { ok: quiz.ok, n: quiz.items.length, passed };
  const missed = quiz.log.filter((l) => l.got !== l.id || l.ms > QUIZ_MS).map((l) => TARGET_BY_ID[l.id].lt);
  quiz = null;
  $('quiz').classList.add('hidden');
  const d = $('debrief');
  d.innerHTML = `<div class="debrief-card" style="max-width:560px"><h2>${passed ? 'Išlaikyta' : 'Neišlaikyta'}: ${Math.round(pct * 100)} %</h2><p class="small">Reikia 95 % per 5 s kiekvienai struktūrai.${missed.length ? ` Klaidos: ${[...new Set(missed)].join(', ')}.` : ''}</p><p class="small dim">Anatominių variantų (pvz., neįprastos kepenų arterijos) vaizde dar nėra.</p><div class="buttons"><button id="quizAgain">Dar kartą</button> <button id="quizBack" class="primary">Į pradžią</button></div></div>`;
  d.classList.remove('hidden');
  $('quizAgain').addEventListener('click', () => {
    d.classList.add('hidden');
    startAnatomyQuiz();
  });
  $('quizBack').addEventListener('click', () => {
    d.classList.add('hidden');
    world.applySnapshot(null);
    $('start').classList.remove('hidden');
    renderStart();
  });
}

// ---------- Pelė ----------
const ndc = new THREE.Vector2();
renderer.domElement.addEventListener('wheel', (e) => {
  world.rotateHeld(e.deltaY * 0.004);
}, { passive: true });
renderer.domElement.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  tool = 'hands';
  renderTools();
  toast('Instrumentas padėtas ant stalo');
});
// Pelės judesys tik įsimenamas; spindulių bandymai daromi kartą per kadrą (ne kiekvienam įvykiui)
let hover: { x: number; y: number } | null = null;
renderer.domElement.addEventListener('pointermove', (e) => {
  hover = { x: e.clientX, y: e.clientY };
});
function processHover() {
  if (!hover) return;
  const e = hover;
  hover = null;
  ndc.set((e.x / window.innerWidth) * 2 - 1, -(e.y / window.innerHeight) * 2 + 1);
  world.aim(ndc);
  const id = snap ? world.pick(ndc) : null;
  const tip = $('tip');
  if (id) {
    const T = TARGET_BY_ID[id];
    tip.innerHTML = masterMode || quiz ? `<span class="dim">${TOOL_BY_ID[tool].lt}</span>` : `<b>${T.lt}</b><br>${T.en} · <i>${T.la}</i><br><span class="dim">${TOOL_BY_ID[tool].lt}</span>`;
    tip.style.left = `${e.x + 14}px`;
    tip.style.top = `${e.y + 14}px`;
    tip.style.display = 'block';
    renderer.domElement.style.cursor = 'crosshair';
  } else {
    tip.style.display = 'none';
    renderer.domElement.style.cursor = 'default';
  }
}
// Pjūvis: skalpelis vedamas paruošta linija (laikant pelės mygtuką)
let cut: { z0: number; zMin: number; zMax: number } | null = null;
let suppressClick = false;
const LEN = () => world.lz1 - world.lz0;
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !snap || snap.phase !== 'op' || tool !== 'scalpel' || snap.flags.incision) return;
  ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  const z = world.incisionZ(ndc);
  if (z === null) return;
  cut = { z0: z, zMin: z, zMax: z };
  world.showCut(z, z);
});
renderer.domElement.addEventListener('pointermove', (e) => {
  if (!cut) return;
  ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  const z = world.incisionZ(ndc);
  if (z === null) return;
  cut.zMin = Math.min(cut.zMin, z);
  cut.zMax = Math.max(cut.zMax, z);
  world.showCut(cut.zMin, cut.zMax);
});
window.addEventListener('pointerup', () => {
  if (!cut) return;
  const extent = (cut.zMax - cut.zMin) / LEN();
  cut = null;
  suppressClick = true;
  if (extent < 0.05) {
    world.showCut(null);
    toast('Veskite skalpelį pjūvio linija: laikykite pelės mygtuką ir traukite nuo krūtinkaulio link gaktos.');
    return;
  }
  act({ t: 'use', tool: 'scalpel', target: 'skin', extent: Math.min(1, extent / 0.95) });
});
renderer.domElement.addEventListener('click', (e) => {
  if (suppressClick) {
    suppressClick = false;
    return;
  }
  ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  if (quiz) {
    quizAnswer(world.pick(ndc));
    return;
  }
  if (!snap || snap.phase === 'ended') return;
  let id = world.pick(ndc);
  // Skėtiklis statomas į žaizdą, siurbtukas siurbia ertmę: bet kuri vieta pilve tinka
  if (id && TARGET_BY_ID[id].inside && (tool === 'retractor' || (tool === 'suction' && id !== 'liver'))) id = 'abdomen';
  if (id) act({ t: 'use', tool, target: id as TargetId });
});

window.addEventListener('resize', () => {
  world.camera.aspect = window.innerWidth / window.innerHeight;
  world.camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  post.setSize(window.innerWidth, window.innerHeight);
});

// Testams ir matavimams
(window as unknown as Record<string, unknown>).__perf = stats;
(window as unknown as Record<string, unknown>).__world = world;
const lastFrame = { calls: 0, triangles: 0 };
(window as unknown as Record<string, unknown>).__budget = (): FrameBudget => {
  const t = measureTextures(world.scene, post.targets());
  return { calls: lastFrame.calls, triangles: lastFrame.triangles, textures: t.count, textureMB: +t.textureMB.toFixed(2), targetsMB: +t.targetsMB.toFixed(2) };
};
(window as unknown as Record<string, unknown>).__quality = () => ({ quality, pixelRatio: dynRes.current(), info: { ...renderer.info.memory } });
(window as unknown as Record<string, unknown>).__quiz = () => (quiz ? { want: quiz.items[quiz.i], i: quiz.i, n: quiz.items.length } : null);
(window as unknown as Record<string, unknown>).__programs = () => renderer.info.programs?.length ?? -1;
(window as unknown as Record<string, unknown>).__rendererInfo = () => {
  const c: Record<string, number> = {};
  for (const p of renderer.info.programs ?? []) { const k = (p as unknown as { cacheKey: string }).cacheKey; c[k] = (c[k] ?? 0) + 1; }
  return c;
};
(window as unknown as Record<string, unknown>).__game = {
  /** Paima instrumentą į ranką (kaip paspaudus instrumentų sąraše; testams). */
  hold: (id: ToolId) => { tool = id; renderTools(); },
  act: (a: Action) => client?.send(a),
  snap: () => snap,
  startSolo,
  opponent: () => opponent,
  incisionEnds: () => {
    const toScreen = (z: number) => {
      const v = new THREE.Vector3(0, world.heightAt(0, z) + 0.002, z).project(world.camera);
      return { x: ((v.x + 1) / 2) * window.innerWidth, y: ((1 - v.y) / 2) * window.innerHeight };
    };
    return { a: toScreen(world.lz0 + 0.005), b: toScreen(world.lz1 - 0.005) };
  },
  /** Kuris 3D objektas matomas ekrano taške (vaizdo derinimui). */
  objectAt: (x: number, y: number) => {
    const rc = new THREE.Raycaster();
    rc.setFromCamera(new THREE.Vector2((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1), world.camera);
    const h = rc.intersectObjects(world.scene.children, true).find((i) => i.object.visible && (i.object as THREE.Mesh).isMesh);
    if (!h) return null;
    const path: string[] = [];
    for (let o: THREE.Object3D | null = h.object; o; o = o.parent) path.push(o.name || o.type);
    const m = (h.object as THREE.Mesh).material as THREE.MeshStandardMaterial;
    return { path: path.join(' < '), color: m?.color?.getHexString?.(), drape: h.object === (world as unknown as { drape: THREE.Object3D }).drape, point: h.point.toArray().map((v) => +v.toFixed(3)) };
  },
  /** Kuri struktūra parenkama ekrano taške (testams). */
  pickAt: (x: number, y: number) => world.pick(new THREE.Vector2((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1)),
  markerOf: (id: TargetId) => {
    const p = world.markerNdc(id) ?? world.ndcOf(id);
    return p ? { x: ((p.x + 1) / 2) * window.innerWidth, y: ((1 - p.y) / 2) * window.innerHeight } : null;
  },
  screenOf: (id: TargetId) => {
    const p = world.ndcOf(id);
    return p ? { x: ((p.x + 1) / 2) * window.innerWidth, y: ((1 - p.y) / 2) * window.innerHeight } : null;
  },
};

let prev = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now();
  // Rankos pratimo metu 3D scena nepiešiama: pelės įvykiai ateina dažnai ir tolygiai net silpname kompiuteryje
  if (document.getElementById('handEx')) {
    prev = now;
    return;
  }
  // Kol ruošiama (įkėlimo langas), scena nepiešiama: kompiliavimas vyksta lygiagrečiai, langas neužšąla
  if (warming) {
    prev = now;
    return;
  }
  if (autoRes && dynRes.frame(now - prev)) post.setSize(window.innerWidth, window.innerHeight);
  processHover();
  practiceTick(!!snap && snap.phase === 'op' && document.visibilityState === 'visible');
  world.update(Math.min(0.1, (now - prev) / 1000));
  if (snap) {
    sound.monitor(now / 1000, snap.vitals.hr, snap.vitals.spo2, snap.phase !== 'ended' || !snap.vitals.dead);
    ecg.step(Math.min(0.1, (now - prev) / 1000), snap.vitals.hr, snap.vitals.spo2, snap.vitals.sbp, !snap.vitals.dead);
  }
  prev = now;
  renderer.info.reset();
  post.render(world.scene, world.camera);
  // Užbaigto kadro skaičiai (testai skaito juos, ne skaitiklį kadro viduryje)
  lastFrame.calls = renderer.info.render.calls;
  lastFrame.triangles = renderer.info.render.triangles;
  stats.tick(renderer, `Kokybė ${quality} · raiška ×${dynRes.current().toFixed(2)} · šeiderių programų ${renderer.info.programs?.length ?? 0}`);
});

renderStart();
