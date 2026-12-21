import './firstaid.css';
import sourcesJson from './sources.json';
import { WARNING, WARNING_CHILD } from '../warning';
import { art, type ArtState } from './art';
import { applyVariant, dueItems, judgeStop, needs112Gate, scheduleHit, scheduleMiss, scoreSituation, visibleActions, type ReviewItem, type FaScore } from './engine';
import type { Audience, FaAction, FaSituation, FaSource, FaTask } from './types';

const SOURCES = sourcesJson as Record<string, FaSource>;
const mods = import.meta.glob('./situations/*.json', { eager: true }) as Record<string, { default: FaSituation }>;
const ALL: FaSituation[] = Object.values(mods).map((m) => m.default).sort((a, b) => a.n - b.n);

const LS_REVIEW = 'fa-review';
const LS_BEST = 'fa-best';
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const shuffle = <T,>(a: T[]): T[] => {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j]!, r[i]!];
  }
  return r;
};
const load = <T,>(k: string, d: T): T => {
  try {
    return JSON.parse(localStorage.getItem(k) ?? '') as T;
  } catch {
    return d;
  }
};

let root: HTMLDivElement;
let audience: Audience = 'vaikams';
let kids = true;
let twoPlayers = false;
let player = 1;
let timers: number[] = [];

function clearTimers() {
  timers.forEach((t) => clearInterval(t));
  timers = [];
}

/** Įgarsinimas (jei naršyklė turi lietuvišką balsą). */
function speak(text: string) {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'lt-LT';
  u.rate = 0.95;
  speechSynthesis.speak(u);
}
const sayBtn = (text: string) => (kids ? `<span class="say" role="button" tabindex="0" data-say="${esc(text)}" aria-label="Perskaityti garsiai">🔊</span>` : '');

function srcLinks(ids: string[], needsReview?: boolean): string {
  const links = ids.map((id) => SOURCES[id]).filter(Boolean).map((s) => `<a href="${s!.url}" target="_blank" rel="noopener">${esc(s!.title)}</a>`);
  const nr = needsReview && !kids ? ' <span class="nr">nepatikrinta</span>' : '';
  return links.length || nr ? `<span class="src">${links.join(', ')}${nr}</span>` : '';
}

function wire() {
  root.querySelectorAll<HTMLElement>('.say').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    speak(b.dataset.say ?? '');
  }));
}

export function startFirstAid(mode: Audience) {
  audience = mode;
  kids = mode === 'vaikams';
  document.title = kids ? 'Pagalbininkai' : 'Pirmas šalia';
  root = document.createElement('div');
  root.id = 'fa';
  root.className = kids ? 'kids' : 'adults';
  document.body.appendChild(root);
  (window as unknown as Record<string, unknown>).__fa = { situations: ALL.filter((s) => s.audience === audience).map((s) => s.id), play: (id: string) => play(ALL.find((s) => s.id === id)!) };
  home();
}

// ---------- Pradžia ----------
function home() {
  clearTimers();
  const list = ALL.filter((s) => s.audience === audience);
  const best = load<Record<string, number>>(LS_BEST, {});
  const due = dueItems(load<ReviewItem[]>(LS_REVIEW, []), Date.now()).filter((x) => list.some((s) => s.id === x.sit));
  root.innerHTML = `
  <div class="fa-home">
    <header>
      <h1>${kids ? 'Pagalbininkai' : 'Pirmas šalia'}</h1>
      <p class="lead">${kids ? 'Išmok padėti draugui ir sužinok, ko nedaryti!' : 'Pirmoji pagalba: svarbiausia – ko nedaryti. Laikas bėga, praeiviai trukdo.'}</p>
    </header>
    ${kids
      ? `<div class="child-warn">⚠️ ${WARNING_CHILD} ${sayBtn(WARNING_CHILD)}</div>
         <details class="parents"><summary>Tėvams</summary><p>${WARNING}</p><p>Krūtinės paspaudimų ir pilvo spaudimų ant draugo bandyti negalima – tik žaidime arba su manekenu. Žaidimas nerenka duomenų, neturi reklamos ir pokalbių.</p></details>`
      : `<div class="warn-box"><b>Įspėjimas.</b> ${WARNING}</div>`}
    ${due.length ? `<button class="big review" id="review">🔁 Kartoti šiandien: ${due.length}</button>` : ''}
    ${kids ? `<label class="two"><input type="checkbox" id="two" ${twoPlayers ? 'checked' : ''}> Žaisti dviese prie vieno ekrano</label>` : ''}
    <div class="fa-list">
      ${list.map((s) => `<button class="sit" data-id="${s.id}"><span class="thumb">${art(s.art, 'ok', kids)}</span><b>${esc(s.title)}</b>${best[s.id] !== undefined ? `<span class="best">Geriausias: ${best[s.id]!.toFixed(0)}</span>` : ''}</button>`).join('')}
    </div>
    <p class="other"><a href="#" id="otherModes">${kids ? 'Tėvams: kitos versijos' : '← Kitos versijos'}</a></p>
  </div>`;
  root.querySelectorAll<HTMLButtonElement>('button.sit').forEach((b) => b.addEventListener('click', () => play(ALL.find((s) => s.id === b.dataset.id)!)));
  root.querySelector('#review')?.addEventListener('click', () => review());
  root.querySelector<HTMLInputElement>('#two')?.addEventListener('change', (e) => (twoPlayers = (e.target as HTMLInputElement).checked));
  root.querySelector('#otherModes')!.addEventListener('click', (e) => {
    e.preventDefault();
    if (kids) parentGate();
    else location.href = location.pathname;
  });
  wire();
}

/** Vaikų versijoje kelias į kitas versijas (ir chirurgiją) – tik suaugusiajam. */
function parentGate() {
  const a = 6 + Math.floor(Math.random() * 4), b = 6 + Math.floor(Math.random() * 4);
  const box = document.createElement('div');
  box.className = 'gate';
  box.innerHTML = `<div class="gate-card"><h3>Tėvams</h3><p>Kiek bus ${a} × ${b}?</p><input id="gateAns" inputmode="numeric" autocomplete="off"><div class="row"><button id="gateOk" class="big">Toliau</button><button id="gateNo">Atgal</button></div></div>`;
  root.appendChild(box);
  const ok = () => {
    if (Number((box.querySelector('#gateAns') as HTMLInputElement).value) === a * b) location.href = location.pathname;
    else box.querySelector('p')!.textContent = 'Neteisingai. Paprašyk suaugusiojo.';
  };
  box.querySelector('#gateOk')!.addEventListener('click', ok);
  box.querySelector('#gateNo')!.addEventListener('click', () => box.remove());
}

// ---------- Situacija ----------
interface Run {
  s: FaSituation;
  actions: FaAction[];
  cond: number;
  harmfulChosen: number;
  quality: number[];
  stopMarked: Set<string>;
  called112: boolean;
  callShown: boolean;
  startedAt: number;
  timeUsed: number;
  taskIdx: number;
  missedLessons: Set<string>;
  phase: 'intro' | 'stop' | 'do' | 'end';
  bystanderAt: number;
  nudged?: boolean;
}
let run: Run | null = null;

function artState(): ArtState {
  if (!run) return 'ok';
  if (run.phase === 'end' || run.taskIdx >= run.s.tasks.length) return 'better';
  return run.cond < 55 ? 'worse' : 'ok';
}

function hud(): string {
  if (!run) return '';
  const r = run;
  const limit = r.s.timeLimitS;
  const left = limit ? Math.max(0, limit - r.timeUsed) : 0;
  const phone = r.s.call112 === 'none' && !r.callShown ? '' : r.called112
    ? `<span class="phone on">📞 112 · garsiakalbis įjungtas</span>`
    : r.s.call112 === 'immediate' || r.callShown
      ? `<button class="phone call" id="call112">📞 ${kids ? 'Pasakyti suaugusiajam: skambinkite 112!' : 'Skambinti 112 (garsiakalbis)'}</button>`
      : '';
  return `<div class="fa-hud">
    <button class="home" id="toHome" aria-label="Į pradžią">⌂</button>
    <b>${esc(r.s.title)}</b>
    ${twoPlayers && kids ? `<span class="pl">Žaidėjas ${player}</span>` : ''}
    <span class="cond"><i style="width:${r.cond.toFixed(0)}%" class="${r.cond < 35 ? 'bad' : r.cond < 60 ? 'mid' : ''}"></i></span>
    ${limit ? `<span class="time ${left < 20 ? 'bad' : ''}">⏱ ${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}</span>` : ''}
    ${phone}
  </div>`;
}

function play(s0: FaSituation) {
  clearTimers();
  const s = applyVariant(s0, Math.random());
  run = {
    s, actions: visibleActions(s), cond: 80, harmfulChosen: 0, quality: [], stopMarked: new Set(), called112: false,
    callShown: s.call112 === 'immediate', startedAt: performance.now(), timeUsed: 0, taskIdx: 0, missedLessons: new Set(),
    phase: 'intro', bystanderAt: 12,
  };
  // Būklė ir laikas bėga visą situaciją (suaugusiems – ir renkantis)
  let last = performance.now();
  timers.push(window.setInterval(() => {
    if (!run || run.phase === 'end' || run.phase === 'intro') {
      last = performance.now();
      return;
    }
    const now = performance.now();
    const dt = (now - last) / 1000;
    last = now;
    run.timeUsed += dt;
    run.cond = Math.max(kids ? 20 : 0, run.cond - run.s.declinePerS * dt);
    if (run.s.call112 === 'when-worse' && run.cond < 40 && !run.callShown) {
      run.callShown = true;
      toast(kids ? 'Draugui blogiau! Pasakyk suaugusiajam skambinti 112.' : 'Būklė blogėja – skambinkite 112.');
      renderHudOnly();
    }
    if (run.s.call112 === 'immediate' && !run.called112 && run.timeUsed > 8 && !run.nudged) {
      run.nudged = true;
      toast('Gyvybei pavojinga: skambinkite 112 dabar ir dirbkite toliau.');
    }
    if (!kids && run.s.bystanders?.length && run.timeUsed > run.bystanderAt && run.phase === 'do') {
      run.bystanderAt = run.timeUsed + 18 + Math.random() * 10;
      bystander();
    }
    if (!kids && run.s.timeLimitS && run.timeUsed >= run.s.timeLimitS) {
      toast('Laikas baigėsi. Greitoji atvyko.');
      end();
      return;
    }
    if (!kids && run.cond <= 0) {
      toast('Būklė kritinė.');
      end();
      return;
    }
    updateHud();
  }, 250));
  intro();
}

/** Kas 250 ms: tik būklės juosta ir laikas (mygtukai neperpiešiami, kad paspaudimai nedingtų). */
function updateHud() {
  if (!run) return;
  const bar = root.querySelector<HTMLElement>('.cond i');
  if (bar) {
    bar.style.width = `${run.cond.toFixed(0)}%`;
    bar.className = run.cond < 35 ? 'bad' : run.cond < 60 ? 'mid' : '';
  }
  const tm = root.querySelector<HTMLElement>('.time');
  if (tm && run.s.timeLimitS) {
    const left = Math.max(0, run.s.timeLimitS - run.timeUsed);
    tm.textContent = `⏱ ${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
    tm.classList.toggle('bad', left < 20);
  }
}

function renderHudOnly() {
  const h = root.querySelector('.fa-hud');
  if (h) {
    h.outerHTML = hud();
    wireHud();
  }
}

function wireHud() {
  root.querySelector('#toHome')?.addEventListener('click', () => {
    run = null;
    home();
  });
  root.querySelector('#call112')?.addEventListener('click', () => {
    if (!run) return;
    run.called112 = true;
    toast(kids ? 'Suaugęs skambina 112. Tu padedi toliau.' : '112: garsiakalbis įjungtas, dispečeris klauso. Dirbkite toliau.');
    renderHudOnly();
    if (root.querySelector('#callGate')) choose();
  });
}

function screen(body: string, harmId = '') {
  root.innerHTML = `${hud()}<div class="fa-stage"><div class="fa-art-wrap">${art(run!.s.art, harmId ? 'harm' : artState(), kids, harmId)}</div><div class="fa-panel">${body}</div></div><div id="faToast"></div>`;
  wireHud();
  wire();
}

function toast(t: string) {
  const el = root.querySelector('#faToast');
  if (!el) return;
  el.textContent = t;
  el.className = 'show';
  window.setTimeout(() => (el.className = ''), 3500);
}

function intro() {
  const s = run!.s;
  const imm = s.call112 === 'immediate';
  screen(`<h2>${esc(s.title)} ${sayBtn(s.intro)}</h2><p class="intro">${esc(s.intro)}</p>
    ${imm ? '<p class="alert">Gyvybei pavojinga: skambinama iškart, tuo pat metu, kai pradedama padėti. Mygtukas 112 – viršuje.</p>' : ''}
    ${kids ? '<p class="hint">Pirma: ar man saugu? Ir pašauk suaugusįjį!</p>' : ''}
    <button class="big go" id="go">Pradėti</button>`);
  root.querySelector('#go')!.addEventListener('click', () => {
    run!.phase = 'stop';
    stop();
  });
}

// STOP: pažymėti, kas pakenktų
function stop() {
  const r = run!;
  const cards = shuffle(r.actions);
  screen(`<h2>${kids ? 'Kas pakenktų? Paspausk STOP!' : 'Stop: pažymėkite, kas pakenktų'}</h2>
    <div class="cards">${cards.map((a) => `<button class="card" data-id="${a.id}"><span class="stopmark">STOP</span>${esc(a.text)}${a.needs_review && !kids ? ' <span class="nr">nepatikrinta</span>' : ''}${sayBtn(a.text)}</button>`).join('')}</div>
    <button class="big" id="check">Tikrinti</button>`);
  root.querySelectorAll<HTMLButtonElement>('.card').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.id!;
    if (r.stopMarked.has(id)) r.stopMarked.delete(id);
    else r.stopMarked.add(id);
    b.classList.toggle('stopped', r.stopMarked.has(id));
  }));
  root.querySelector('#check')!.addEventListener('click', () => {
    const res = judgeStop({ ...r.s, actions: r.actions }, r.stopMarked);
    let items = load<ReviewItem[]>(LS_REVIEW, []);
    const now = Date.now();
    for (const id of res.caught) items = scheduleHit(items, r.s.id, id, now);
    for (const id of res.missed) {
      items = scheduleMiss(items, r.s.id, id, now);
      r.missedLessons.add(id);
    }
    localStorage.setItem(LS_REVIEW, JSON.stringify(items));
    (r as Run & { stopRes?: ReturnType<typeof judgeStop> }).stopRes = res;
    const byId = (id: string) => r.actions.find((a) => a.id === id)!;
    screen(`<h2>${res.missed.length ? (kids ? 'Beveik!' : 'Ne viskas atpažinta') : kids ? 'Puiku! Visus radai!' : 'Visi pavojai atpažinti'}</h2>
      ${res.caught.map((id) => `<div class="fb ok">✓ ${esc(byId(id).text)}</div>`).join('')}
      ${res.missed.map((id) => explain(byId(id), 'Neatpažinta')).join('')}
      ${res.falseAlarms.map((id) => `<div class="fb warn">Tai nepakenktų: ${esc(byId(id).text)} ${srcLinks(byId(id).sources, byId(id).needs_review)}</div>`).join('')}
      <button class="big go" id="next">${kids ? 'Dabar padėk!' : 'Toliau: veikite'}</button>`);
    root.querySelector('#next')!.addEventListener('click', () => {
      r.phase = 'do';
      choose();
    });
  });
}

function explain(a: FaAction, head: string): string {
  return `<div class="fb bad"><b>${head}: ${esc(a.text)}</b>
    <div><span class="lbl">Kas nutiktų:</span> ${esc(a.consequence ?? '')}</div>
    <div><span class="lbl">Kodėl:</span> ${esc(a.reason ?? '')}</div>
    <div><span class="lbl">Ką daryti:</span> ${esc(a.alternative ?? '')}</div>
    ${srcLinks(a.sources, a.needs_review)} ${sayBtn(`${a.consequence} ${a.alternative}`)}</div>`;
}

// „Ką darai dabar?“
function choose() {
  const r = run!;
  if (r.taskIdx >= r.s.tasks.length) return end();
  const task = r.s.tasks[r.taskIdx]!;
  if (needs112Gate(r.s, r.taskIdx, r.called112, kids)) {
    // Gyvybei pavojinga: kitas veiksmas neatsiveria, kol nepaskambinta 112 (taškų už tai neduodama)
    if (!r.callShown) {
      r.callShown = true;
      renderHudOnly();
    }
    const msg = task.call112
      ? kids ? 'Draugas nebegali kosėti! Tuo pat metu suaugęs turi skambinti 112. Spausk viršuje esantį mygtuką.' : 'Būklė pavojinga gyvybei: skambinkite 112 dabar, tada tęskite.'
      : 'Gyvybei pavojinga. Kol nepaskambinta 112, toliau tęsti negalima: įjunkite garsiakalbį ir dirbkite su dispečeriu.';
    screen(`<h2>${kids ? 'Ką darai dabar?' : 'Ką darote dabar?'}</h2><div id="callGate" class="fb bad"><b>${esc(msg)}</b> ${sayBtn(msg)}</div>`);
    return;
  }
  const doneIds = r.s.tasks.slice(0, r.taskIdx).map((t) => t.id);
  const harmful = shuffle(r.actions.filter((a) => a.harmful && !(a.until && doneIds.includes(a.until)))).slice(0, kids ? 2 : 3);
  const opts = shuffle([{ id: '__task', text: task.choice }, ...harmful.map((a) => ({ id: a.id, text: a.text }))]);
  screen(`<h2>${kids ? 'Ką darai dabar?' : 'Ką darote dabar?'}</h2>
    <div class="opts">${opts.map((o) => `<button class="opt" data-id="${o.id}">${esc(o.text)}${!kids && r.actions.find((a) => a.id === o.id)?.needs_review ? ' <span class="nr">nepatikrinta</span>' : ''}${sayBtn(o.text)}</button>`).join('')}</div>`);
  root.querySelectorAll<HTMLButtonElement>('.opt').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.id === '__task') return doTask(task);
    harm(r.actions.find((a) => a.id === b.dataset.id)!, () => choose());
  }));
}

function harm(a: FaAction, back: () => void) {
  const r = run!;
  r.harmfulChosen++;
  r.cond = Math.max(kids ? 20 : 0, r.cond - r.s.harmHit);
  r.missedLessons.add(a.id);
  let items = load<ReviewItem[]>(LS_REVIEW, []);
  items = scheduleMiss(items, r.s.id, a.id, Date.now());
  localStorage.setItem(LS_REVIEW, JSON.stringify(items));
  screen(`<h2>${kids ? 'Oi! Draugui pasidarė blogiau.' : 'Tai pakenkė.'}</h2>${explain(a, 'Pasirinkta')}<button class="big" id="retry">Bandyti dar kartą</button>`, a.id);
  root.querySelector('#retry')!.addEventListener('click', back);
}

function bystander() {
  const r = run!;
  const id = r.s.bystanders![Math.floor(Math.random() * r.s.bystanders!.length)]!;
  const a = r.actions.find((x) => x.id === id);
  if (!a) return;
  const box = document.createElement('div');
  box.className = 'bystander';
  box.innerHTML = `<div class="by-card"><b>Praeivis šaukia:</b> „${esc(a.text)}!“<div class="row"><button id="byNo" class="big">Ne, tęsiu</button><button id="byYes">Padaryti</button></div></div>`;
  root.appendChild(box);
  box.querySelector('#byNo')!.addEventListener('click', () => box.remove());
  box.querySelector('#byYes')!.addEventListener('click', () => {
    box.remove();
    harm(a, () => choose());
  });
}

// Veiksmai ranka
function doTask(t: FaTask) {
  const r = run!;
  const done = (q: number) => {
    r.quality.push(Math.max(0, Math.min(1, q)));
    r.cond = Math.min(100, r.cond + 15);
    r.taskIdx++;
    choose();
  };
  const head = `<h2>${esc(t.choice)}</h2><p class="intro">${esc(t.text)} ${sayBtn(t.text)}</p>${srcLinks(t.sources, t.needs_review)}`;
  if (t.kind === 'tap') {
    screen(`${head}<button class="big go" id="tap">${kids ? 'Padaryta!' : 'Atlikta'}</button>`);
    root.querySelector('#tap')!.addEventListener('click', () => done(1));
  } else if (t.kind === 'hold') {
    const need = (t.minutes ?? 10) * 1000; // 1 s = 1 min
    let held = 0, releases = 0, holding = false, lastT = 0;
    screen(`${head}<div class="holdpad" id="pad" tabindex="0"><div class="ring"><i id="prog"></i></div><span id="holdTxt">Laikyk paspaudęs (arba tarpo klavišą)</span><span class="clock" id="mins">0 / ${t.minutes} min.</span></div>`);
    const pad = root.querySelector<HTMLDivElement>('#pad')!;
    const prog = root.querySelector<HTMLElement>('#prog')!;
    const down = () => { holding = true; lastT = performance.now(); pad.classList.add('on'); };
    const up = () => {
      if (!holding) return;
      holding = false;
      pad.classList.remove('on');
      if (held < need) {
        releases++;
        if (!kids) held = 0; // suaugusiems paleidus – iš naujo
        root.querySelector('#holdTxt')!.textContent = kids ? 'Nepaleisk! Laikyk toliau.' : 'Paleista per anksti – spaudimas nutrūko. Iš naujo.';
      }
    };
    pad.addEventListener('pointerdown', (e) => { e.preventDefault(); down(); });
    window.addEventListener('pointerup', up, { once: false });
    const kd = (e: KeyboardEvent) => { if (e.code === 'Space' && !holding) { e.preventDefault(); down(); } };
    const ku = (e: KeyboardEvent) => { if (e.code === 'Space') up(); };
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    const iv = window.setInterval(() => {
      if (!run || run.s.tasks[run.taskIdx] !== t) return;
      if (holding) {
        const n = performance.now();
        held += n - lastT;
        lastT = n;
      }
      prog.style.width = `${Math.min(100, (held / need) * 100)}%`;
      root.querySelector('#mins')!.textContent = `${Math.min(t.minutes ?? 0, Math.floor(held / 1000))} / ${t.minutes} min.`;
      if (held >= need) {
        clearInterval(iv);
        window.removeEventListener('keydown', kd);
        window.removeEventListener('keyup', ku);
        window.removeEventListener('pointerup', up);
        done(1 - Math.min(0.75, releases * 0.25));
      }
    }, 50);
    timers.push(iv);
  } else if (t.kind === 'rhythm') {
    const count = t.count ?? 30, lo = t.minRate ?? 100, hi = t.maxRate ?? 120;
    const times: number[] = [];
    screen(`${head}<div class="rhythm"><button class="pump" id="pump">Spausti</button><div class="rate"><b id="bpm">–</b> k./min. <span class="dim">(reikia ${lo}–${hi})</span></div><div class="clock" id="cnt">0 / ${count}</div></div>`);
    const press = () => {
      times.push(performance.now());
      const pump = root.querySelector<HTMLElement>('#pump')!;
      pump.classList.add('down');
      window.setTimeout(() => pump.classList.remove('down'), 90);
      if (times.length >= 2) {
        const n = times.length;
        const rate = 60000 / (times[n - 1]! - times[n - 2]!);
        const el = root.querySelector('#bpm')!;
        el.textContent = rate.toFixed(0);
        el.className = rate < lo ? 'slow' : rate > hi ? 'fast' : 'good';
      }
      root.querySelector('#cnt')!.textContent = `${times.length} / ${count}`;
      if (times.length >= count + 1) {
        window.removeEventListener('keydown', kd);
        const iv = times.slice(1).map((x, i) => 60000 / (x - times[i]!));
        const good = iv.filter((x) => x >= lo * 0.95 && x <= hi * 1.05).length / iv.length;
        toast(`Ritmas: ${(good * 100).toFixed(0)} % paspaudimų tinkamu tempu.`);
        done(good);
      }
    };
    const kd = (e: KeyboardEvent) => { if (e.code === 'Space' && !e.repeat) { e.preventDefault(); press(); } };
    window.addEventListener('keydown', kd);
    root.querySelector('#pump')!.addEventListener('pointerdown', (e) => { e.preventDefault(); press(); });
  } else if (t.kind === 'sequence') {
    // Šoninė padėtis: trys veiksmai teisinga tvarka
    const steps = t.steps ?? ['Ranką arčiau tavęs – sulenk', 'Tolimą koją sulenk per kelį', 'Atsargiai pasuk į save ant šono'];
    let next = 0, errs = 0;
    screen(`${head}<div class="spots">${shuffle(steps.map((x, i) => ({ x, i }))).map((o) => `<button class="spot" data-i="${o.i}">${esc(o.x)}</button>`).join('')}</div><div id="why"></div>`);
    root.querySelectorAll<HTMLButtonElement>('.spot').forEach((b) => b.addEventListener('click', () => {
      if (Number(b.dataset.i) === next) {
        b.disabled = true;
        b.classList.add('done');
        next++;
        if (next >= steps.length) done(Math.max(0.3, 1 - errs * 0.2));
      } else {
        errs++;
        root.querySelector('#why')!.innerHTML = '<div class="fb warn">Ne ta tvarka. Pagalvok, kas pirma.</div>';
      }
    }));
  } else if (t.kind === 'count') {
    const need = t.count ?? 5;
    let n = 0;
    screen(`${head}<div class="rhythm"><button class="pump" id="cnt">${kids ? 'Smūgis' : 'Atlikti'}</button><div class="clock" id="cntTxt">0 / ${need}</div></div>`);
    root.querySelector('#cnt')!.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      n++;
      root.querySelector('#cntTxt')!.textContent = `${n} / ${need}`;
      if (n >= need) done(1);
    });
  } else if (t.kind === 'place') {
    let q = 1;
    screen(`${head}<div class="spots">${shuffle(t.spots ?? []).map((p) => `<button class="spot" data-id="${p.id}">${esc(p.label)}</button>`).join('')}</div><div id="why"></div>`);
    root.querySelectorAll<HTMLButtonElement>('.spot').forEach((b) => b.addEventListener('click', () => {
      const p = t.spots!.find((x) => x.id === b.dataset.id)!;
      if (p.ok) return done(q);
      q = Math.max(0.2, q - 0.34);
      b.classList.add('wrong');
      b.disabled = true;
      root.querySelector('#why')!.innerHTML = `<div class="fb bad">${esc(p.why)}</div>`;
    }));
  } else if (t.kind === 'watch') {
    // Laikmatis (1 s = 1 min). Traukuliai: atsitiktinai trumpi arba ilgesni nei riba.
    const limit = t.limitMin ?? 5;
    const lasts = t.id === 'time' ? (Math.random() < 0.5 ? 3 : 6) : t.lastsMin ?? 5;
    let m = 0, warned = false, callAt = -1;
    screen(`${head}<div class="watch"><div class="clock big" id="wmin">0 min.</div><div id="wmsg"></div></div>`);
    const iv = window.setInterval(() => {
      if (!run) return clearInterval(iv);
      m += 0.25;
      root.querySelector('#wmin')!.textContent = `${Math.floor(m)} min.`;
      if (m > limit && lasts > limit && !warned) {
        warned = true;
        run.callShown = true;
        callAt = m;
        renderHudOnly();
        root.querySelector('#wmsg')!.innerHTML = `<p class="alert">${kids ? 'Jau ilgiau nei 5 minutės! Spausk viršuje: „Pasakyti suaugusiajam: skambinkite 112!“' : 'Ilgiau nei riba – skambinkite 112.'}</p>`;
      }
      if (m >= lasts) {
        clearInterval(iv);
        const late = warned && (!run.called112 || false);
        const q = warned ? (run.called112 ? 1 : 0.4) : 1;
        if (late) toast(kids ? 'Kai traukuliai ilgiau nei 5 min., suaugęs turi skambinti 112.' : 'Reikėjo skambinti 112.');
        void callAt;
        root.querySelector('#wmsg')!.innerHTML += `<p>${t.id === 'recheck' ? 'Praėjo 15 minučių: jam geriau.' : `Baigėsi po ${lasts} min.`}</p><button class="big go" id="wok">Toliau</button>`;
        root.querySelector('#wok')!.addEventListener('click', () => done(q));
      }
    }, 250);
    timers.push(iv);
  } else {
    done(1);
  }
}

function end() {
  const r = run!;
  if (r.phase === 'end') return;
  r.phase = 'end';
  clearTimers();
  const res = (r as Run & { stopRes?: ReturnType<typeof judgeStop> }).stopRes ?? judgeStop({ ...r.s, actions: r.actions }, r.stopMarked);
  const timeLeft = r.s.timeLimitS ? Math.max(0, 1 - r.timeUsed / r.s.timeLimitS) : 1;
  const quality = [...r.quality];
  while (quality.length < r.s.tasks.length) quality.push(0);
  const sc: FaScore = scoreSituation({ ...r.s, actions: r.actions }, { stop: res, harmfulChosen: r.harmfulChosen, taskQuality: quality, timeLeftFrac: timeLeft });
  const best = load<Record<string, number>>(LS_BEST, {});
  best[r.s.id] = Math.max(best[r.s.id] ?? 0, sc.total);
  localStorage.setItem(LS_BEST, JSON.stringify(best));
  const lessons = r.actions.filter((a) => a.harmful);
  const learned = `Šiandien išmokau nedaryti: ${lessons.map((a) => a.lesson).join('; ')}.`;
  (window as unknown as Record<string, unknown>).__faLast = { id: r.s.id, score: sc, harmfulChosen: r.harmfulChosen, called112: r.called112 };
  screen(`<h2>${kids ? (sc.total >= 80 ? '🌟 Šaunuolis!' : 'Gerai! Pabandyk dar kartą.') : `Rezultatas: ${sc.total.toFixed(0)} / 100`}</h2>
    ${kids ? `<div class="stars">${'⭐'.repeat(Math.max(1, Math.round(sc.total / 20)))}</div>` : ''}
    <div class="scorebox"><div>Žalos išvengimas: <b>${sc.harm.toFixed(0)} / 50</b></div><div>Veiksmai: <b>${sc.doing.toFixed(0)} / 50</b></div>
      ${!kids && sc.lines.length ? `<ul>${sc.lines.map((l) => `<li>${l.pts.toFixed(1)} · ${esc(l.text)}</li>`).join('')}</ul>` : ''}
      ${r.s.call112 === 'immediate' ? `<div class="dim">112: ${r.called112 ? 'paskambinta (taškų neduoda)' : 'nepaskambinta – gyvybei pavojingu atveju skambinama iškart'}</div>` : ''}</div>
    <div class="learned">📝 ${esc(learned)} ${sayBtn(learned)}
      ${r.missedLessons.size ? `<div class="dim">Šias klaidas pakartosime po 1, 3 ir 7 dienų.</div>` : ''}</div>
    <p class="more"><b>Kada reikia daugiau pagalbos:</b> ${esc(r.s.moreHelp)}</p>
    <div class="${kids ? 'child-warn' : 'warn-box'}">${kids ? `⚠️ ${WARNING_CHILD}` : `<b>Įspėjimas.</b> ${WARNING}`}</div>
    <p class="srcs">Šaltiniai: ${srcLinks(r.s.sources)}</p>
    <div class="row"><button class="big go" id="again">Dar kartą</button><button class="big" id="homeBtn">Kitos situacijos</button></div>`);
  root.querySelector('#again')!.addEventListener('click', () => {
    if (twoPlayers) player = player === 1 ? 2 : 1;
    play(r.s);
  });
  root.querySelector('#homeBtn')!.addEventListener('click', () => {
    if (twoPlayers) player = player === 1 ? 2 : 1;
    run = null;
    home();
  });
}

// Kartojimas: atsiminti, kas pakenktų
function review() {
  clearTimers();
  const items = dueItems(load<ReviewItem[]>(LS_REVIEW, []), Date.now());
  const qs = items.map((it) => {
    const s = ALL.find((x) => x.id === it.sit);
    const a = s?.actions.find((x) => x.id === it.action);
    return s && a ? { s, a, it } : null;
  }).filter(Boolean) as { s: FaSituation; a: FaAction; it: ReviewItem }[];
  let i = 0;
  const show = () => {
    if (i >= qs.length) return home();
    const q = qs[i]!;
    root.innerHTML = `<div class="fa-home"><h2>Kartojimas ${i + 1} / ${qs.length}</h2><p class="intro">${esc(q.s.title)}: ar tai pakenktų?</p>
      <div class="card big-card">${esc(q.a.text)}</div>
      <div class="row"><button class="big" id="yes">STOP – pakenktų</button><button class="big" id="no">Gerai daryti</button></div><div id="fb"></div></div>`;
    const answer = (sayHarm: boolean) => {
      let all = load<ReviewItem[]>(LS_REVIEW, []);
      const ok = sayHarm === q.a.harmful;
      all = ok ? scheduleHit(all, q.s.id, q.a.id, Date.now()) : scheduleMiss(all, q.s.id, q.a.id, Date.now());
      localStorage.setItem(LS_REVIEW, JSON.stringify(all));
      root.querySelector('#fb')!.innerHTML = (ok ? '<div class="fb ok">✓ Teisingai</div>' : explain(q.a, 'Klaida')) + '<button class="big go" id="nx">Toliau</button>';
      root.querySelector('#nx')!.addEventListener('click', () => { i++; show(); });
    };
    root.querySelector('#yes')!.addEventListener('click', () => answer(true));
    root.querySelector('#no')!.addEventListener('click', () => answer(false));
  };
  show();
}
