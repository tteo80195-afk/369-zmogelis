import { recordExercise, practiceTick } from '../program/ui';
import { CALIBRATION, rankScore, scoreHand, sutureExercise, WEIGHTS, type Device, type Sample } from './handScore';

/**
 * Siūlės pratimas (T19): adata vedama per 4 siūles (įdūris → išdūris laikant pelės mygtuką),
 * po kiekvienos siūlės siūlas patraukiamas į dešinę tolygiu greičiu; Shift – antra ranka laiko audinį.
 */
const PX_PER_MM = 9;
const LS = 'hand-history';
const NAMES: Record<keyof typeof WEIGHTS, string> = {
  precision: 'Tikslumas', tremor: 'Drebėjimas', force: 'Jėga (siūlas)', economy: 'Judesių taupumas', twoHands: 'Dvi rankos', time: 'Laikas',
};

export function openExercise() {
  const ex = sutureExercise();
  const box = document.createElement('div');
  box.className = 'overlay';
  box.id = 'handEx';
  box.innerHTML = `<div class="debrief-card" style="max-width:820px">
    <h2>Rankos pratimas: siūlė</h2>
    <p class="small">Veskite adatą iš <b>įdūrio</b> (●) į <b>išdūrį</b> (○) laikydami pelės mygtuką, paleiskite ir tolygiai patraukite siūlą į dešinę (~15 mm). Per greitai – siūlas plyšta, per lėtai – lieka laisvas. Laikykite <kbd>Shift</kbd> – antra ranka laiko audinį pincetu.</p>
    <label class="small">Įrenginys: <select id="dev"><option value="mouse">Pelė</option><option value="touchpad">Jutiklinis kilimėlis</option><option value="pen">Planšetės rašiklis</option></select></label>
    <canvas id="exc" width="${90 * PX_PER_MM}" height="${60 * PX_PER_MM}" style="width:100%;max-width:810px;background:#e9b9a3;border-radius:10px;touch-action:none;cursor:crosshair"></canvas>
    <div id="exr"></div>
    <div class="buttons"><button id="exAgain" class="primary">Iš naujo</button><button id="exClose">Uždaryti</button></div>
    <p class="dim small">Įvertis rodo valdymą žaidime, ne tikros rankos gebėjimą. Rangui reikia 9,0 ar daugiau paskutiniuose 20 pratimų, skaičiuojant prasčiausią.</p>
  </div>`;
  document.body.appendChild(box);
  const cv = box.querySelector<HTMLCanvasElement>('#exc')!;
  const g = cv.getContext('2d')!;
  let rec: Sample[] = [];
  let t0 = 0, down = false, hold = false, started = false;
  const draw = () => {
    g.clearRect(0, 0, cv.width, cv.height);
    g.fillStyle = '#e9b9a3';
    g.fillRect(0, 0, cv.width, cv.height);
    // Pjūvis
    g.strokeStyle = '#8a2a2a';
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(45 * PX_PER_MM, 12 * PX_PER_MM);
    g.lineTo(45 * PX_PER_MM, 52 * PX_PER_MM);
    g.stroke();
    ex.points.forEach((p, i) => {
      g.beginPath();
      g.arc(p.x * PX_PER_MM, p.y * PX_PER_MM, 5, 0, Math.PI * 2);
      g.fillStyle = '#2a2a2a';
      g.strokeStyle = '#2a2a2a';
      g.lineWidth = 2;
      if (i % 2 === 0) g.fill();
      else g.stroke();
    });
    // Kelias
    g.lineWidth = 2;
    for (let i = 1; i < rec.length; i++) {
      const a = rec[i - 1]!, b = rec[i]!;
      g.strokeStyle = b.down ? '#1f3f9a' : 'rgba(30,30,30,.35)';
      g.beginPath();
      g.moveTo(a.x * PX_PER_MM, a.y * PX_PER_MM);
      g.lineTo(b.x * PX_PER_MM, b.y * PX_PER_MM);
      g.stroke();
    }
    if (hold) {
      g.fillStyle = 'rgba(40,90,200,.8)';
      g.fillText('Antra ranka laiko audinį', 10, 20);
    }
  };
  const pos = (e: PointerEvent) => {
    const r = cv.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * cv.width / PX_PER_MM, y: ((e.clientY - r.top) / r.height) * cv.height / PX_PER_MM };
  };
  const add = (e: PointerEvent) => {
    if (!started) {
      started = true;
      t0 = e.timeStamp;
    }
    const p = pos(e);
    rec.push({ t: e.timeStamp - t0, x: p.x, y: p.y, down, hold });
  };
  cv.addEventListener('pointermove', (e) => {
    practiceTick(true);
    if (!started && !down) return;
    add(e);
    draw();
  });
  cv.addEventListener('pointerdown', (e) => {
    down = true;
    add(e);
    draw();
  });
  cv.addEventListener('pointerup', (e) => {
    down = false;
    add(e);
    draw();
    const stitches = rec.filter((s, i) => i > 0 && !s.down && rec[i - 1]!.down).length;
    if (stitches >= ex.points.length / 2) window.setTimeout(finish, 1500);
  });
  const kd = (e: KeyboardEvent) => { if (e.key === 'Shift') hold = true; };
  const ku = (e: KeyboardEvent) => { if (e.key === 'Shift') hold = false; };
  window.addEventListener('keydown', kd);
  window.addEventListener('keyup', ku);
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    const dev = (box.querySelector('#dev') as HTMLSelectElement).value as Device;
    const r = scoreHand(rec, ex, dev);
    if (r.error) {
      // Per retas įrašas: nevertinama ir neįskaitoma
      box.querySelector('#exr')!.innerHTML = `<p class="warn">${r.error}</p>`;
      (window as unknown as Record<string, unknown>).__handLast = r;
      return;
    }
    const hist = (JSON.parse(localStorage.getItem(LS) ?? '[]') as number[]).concat(r.score).slice(-50);
    localStorage.setItem(LS, JSON.stringify(hist));
    const rank = rankScore(hist);
    box.querySelector('#exr')!.innerHTML = `<div class="total">${r.score.toFixed(2)}<small> / 10</small></div>
      <table>${(Object.keys(WEIGHTS) as (keyof typeof WEIGHTS)[]).map((k) => `<tr><td>${NAMES[k]} (${WEIGHTS[k] * 100} %)</td><td>${(r.parts[k] * 10).toFixed(1)} / 10</td></tr>`).join('')}</table>
      <p class="small dim">Nuokrypis ${r.details.precisionMm.toFixed(2)} mm · drebėjimas ${r.details.tremorMm.toFixed(2)} mm · siūlas tinkamai patrauktas ${r.details.pullsOk}/${ex.points.length / 2} · kelias ×${r.details.pathRatio.toFixed(2)} · antra ranka ${(r.details.holdFrac * 100).toFixed(0)} % · kalibravimas: ${dev} (tikslumas ${CALIBRATION[dev].precGood}–${CALIBRATION[dev].precBad} mm)</p>
      <p class="small">Pratimų: ${hist.length}. ${rank === null ? `Rangui reikia dar ${20 - Math.min(20, hist.length)} pratimų.` : `Prasčiausias iš paskutinių 20: <b>${rank.toFixed(2)}</b> ${rank >= 9 ? '✓' : '(reikia 9,0)'}`}</p>`;
    (window as unknown as Record<string, unknown>).__handLast = r;
    recordExercise(r.score);
  };
  const reset = () => {
    rec = [];
    started = false;
    done = false;
    box.querySelector('#exr')!.innerHTML = '';
    draw();
  };
  box.querySelector('#exAgain')!.addEventListener('click', reset);
  box.querySelector('#exClose')!.addEventListener('click', () => {
    window.removeEventListener('keydown', kd);
    window.removeEventListener('keyup', ku);
    box.remove();
  });
  draw();
}
