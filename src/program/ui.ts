import { addPractice, BLOCKS, blockDone, countedDays, emptyProgress, exportProgress, fullWeeks, importProgress, localDate, MIN_PRACTICE_MS, rankStatus, recordAttempt, type Progress, type Session } from './progress';

/** Programos būsena naršyklėje (localStorage) ir praktikos laiko skaičiavimas. */
const LS = 'program';
/**
 * Data imama iš serverio (/api/time): pakeitus kompiuterio datą tarp paleidimų savaičių paspartinti nepavyksta.
 * Jei serveris nepasiekiamas – kompiuterio laikas ir įspėjimas programos lange.
 */
let serverOffset: number | null = null;
export function nowMs(): number {
  return Date.now() + (serverOffset ?? 0);
}
export function serverTimeOk(): boolean {
  return serverOffset !== null;
}
const session: Session = { wall0: Date.now(), mono0: performance.now() };
void fetch('/api/time')
  .then((r) => r.json())
  .then((j: { now: number }) => {
    if (typeof j.now === 'number') {
      serverOffset = j.now - Date.now();
      session.wall0 = j.now;
      session.mono0 = performance.now();
    }
  })
  .catch(() => {});
let pendingMs = 0, pendingEx = 0, lastActive = -1;

export function load(): Progress {
  try {
    return { ...emptyProgress(), ...(JSON.parse(localStorage.getItem(LS) ?? '') as Progress) };
  } catch {
    return emptyProgress();
  }
}
function save(p: Progress) {
  localStorage.setItem(LS, JSON.stringify(p));
}

/** Kviečiama kas kadrą/sekundę, kai žaidėjas aktyviai praktikuojasi (operacija ar pratimas). */
export function practiceTick(active: boolean) {
  const now = performance.now();
  if (active && lastActive >= 0) pendingMs += Math.min(2000, now - lastActive);
  lastActive = active ? now : -1;
  if (pendingMs >= 60_000) flush();
}

export function flush() {
  if (pendingMs <= 0 && pendingEx <= 0) return;
  const r = addPractice(load(), session, nowMs(), performance.now(), pendingMs, pendingEx);
  save(r.p);
  pendingMs = 0;
  pendingEx = 0;
}

export function recordExercise(handScore: number | null) {
  pendingEx++;
  const p = load();
  if (handScore !== null) {
    p.handScores = [...p.handScores, handScore].slice(-200);
    const last20 = p.handScores.slice(-20);
    save(last20.length === 20 ? recordAttempt(p, 'b1', localDate(nowMs()), Math.min(...last20) >= 9) : p);
  }
  flush();
}

export function recordCase(caseId: string, score: number, critical: boolean, opLossMl: number) {
  pendingEx++;
  let p = load();
  const date = localDate(nowMs());
  p.caseScores = [...p.caseScores, { caseId, score, date, critical }].slice(-200);
  // Kiekvienas atvejis – bandymas; nesėkmė nutraukia „du kartus iš eilės“
  if (caseId === 'kepenys') p = recordAttempt(p, 'b3', date, opLossMl <= 300 && !critical);
  const last3 = p.caseScores.slice(-3);
  if (last3.length === 3) p = recordAttempt(p, 'b4', date, last3.every((c) => c.score >= 85 && !c.critical));
  const master = p.caseScores.filter((c) => c.caseId.startsWith('meistras')).slice(-4);
  if (caseId.startsWith('meistras') && master.length === 4) p = recordAttempt(p, 'b6', date, master.every((c) => c.score >= 88 && !c.critical));
  save(p);
  flush();
}

export function openProgram() {
  flush();
  const p = load();
  const st = rankStatus(p);
  const weeks = new Set(fullWeeks(p));
  const days = countedDays(p);
  const box = document.createElement('div');
  box.className = 'overlay';
  box.innerHTML = `<div class="debrief-card" style="max-width:900px">
    <h2>26 savaičių programa</h2>
    <p class="small">Lygiai kyla tik pasiekus ribą, ne už laiką. Diena įskaitoma tik su bent ${MIN_PRACTICE_MS / 60000} min. praktikos; savaitė – su bent 4 skirtingomis dienomis. Laiko negalima nusipirkti ar pagreitinti.</p>
    <div class="weeks">${Array.from({ length: 26 }, (_, i) => `<span class="wk ${weeks.has(i + 1) ? 'ok' : ''}" title="${i + 1} savaitė">${i + 1}</span>`).join('')}</div>
    <p class="small">Įskaitytų dienų: ${days.length} · pilnų savaičių: ${weeks.size} / 26 · pradžia: ${p.startedOn ?? '–'}</p>
    <table>${BLOCKS.map((b) => `<tr><td>${b.weeks[0]}–${b.weeks[1]} sav.</td><td><b>${b.title}</b><br><span class="dim small">${b.pass}</span></td><td>${!b.available ? '<span class="review">dar nesukurta</span>' : blockDone(p, b.id) ? '✓ išlaikyta 2 kartus' : `${new Set(p.passes[b.id] ?? []).size} / 2 iš eilės`}</td></tr>`).join('')}</table>
    <h3>Rangas „Chirurgas“</h3>
    <ul class="small">
      <li>${st.handOk ? '✓' : '✗'} Rankos įvertis ≥ 9,0 paskutiniuose 20 (prasčiausias): ${st.hand === null ? `dar ${20 - Math.min(20, p.handScores.length)} pratimų` : st.hand.toFixed(2)}</li>
      <li>${st.weeksOk ? '✓' : '✗'} 26 savaitės: ${st.weeks}</li>
      <li>${st.blocks ? '✓' : '✗'} Visi blokai du kartus skirtingomis dienomis</li>
      <li>${st.examOk ? '✓' : '✗'} Egzaminas: 5 atvejai iš eilės ≥ 90, be kritinių klaidų</li>
    </ul>
    ${st.rank ? '<p class="warn">Rangas „Chirurgas“ pasiektas. Tai žaidimo rangas, ne teisė operuoti: Vilniaus universiteto abdominalinės chirurgijos rezidentūra trunka 6 metus ir 10 530 valandų po medicinos studijų.</p>' : ''}
    ${serverTimeOk() ? '' : '<div class="warn small">Serverio laikas nepasiekiamas: naudojamas kompiuterio laikrodis (pakeitus datą pažanga gali būti neteisinga).</div>'}
    ${p.warnings.length ? `<div class="warn"><b>Laikrodžio įspėjimai:</b><ul>${p.warnings.slice(-5).map((w) => `<li>${w}</li>`).join('')}</ul></div>` : ''}
    <div class="buttons"><button id="pgExport">Išsaugoti į failą</button><label class="small">Įkelti iš failo: <input type="file" id="pgImport" accept=".json"></label><button id="pgClose" class="primary">Uždaryti</button></div>
    <div id="pgMsg" class="small"></div>
  </div>`;
  document.body.appendChild(box);
  box.querySelector('#pgClose')!.addEventListener('click', () => box.remove());
  box.querySelector('#pgExport')!.addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([exportProgress(load())], { type: 'application/json' }));
    a.download = `skalpelis-pazanga-${localDate(nowMs())}.json`;
    a.click();
  });
  box.querySelector<HTMLInputElement>('#pgImport')!.addEventListener('change', async (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    const r = importProgress(await f.text());
    if (r.p) {
      save(r.p);
      box.remove();
      openProgram();
    } else box.querySelector('#pgMsg')!.textContent = r.error ?? '';
  });
}
