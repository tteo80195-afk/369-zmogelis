/**
 * Rankos įvertis (T19). Gryna funkcija: tas pats įrašas visada gauna tą patį balą.
 * Svoriai iš dokumento: tikslumas 30 %, drebėjimas 20 %, jėga 20 %, judesių taupumas 15 %, dvi rankos 10 %, laikas 5 %
 * (laikas skaičiuojamas tik kai kitos dalys išlaikytos). Ribos kalibruojamos atskirai pelei, planšetei ir jutikliniam kilimėliui.
 * Įvertis rodo valdymą žaidime, ne tikros rankos gebėjimą.
 */
export type Device = 'mouse' | 'pen' | 'touchpad';

export interface Sample {
  /** ms nuo pratimo pradžios */
  t: number;
  /** milimetrai pratimo lauke */
  x: number;
  y: number;
  /** ar adata „audinyje“ (pelės mygtukas nuspaustas) */
  down: boolean;
  /** ar antra ranka laiko audinį (klavišas) */
  hold: boolean;
}

export interface Exercise {
  /** Dūrio taškai iš eilės (mm): įdūris, išdūris, įdūris… */
  points: { x: number; y: number }[];
  /** Siūlo traukimas po kiekvienos siūlės: kryptis ir atstumas (mm). */
  pullMm: number;
  /** Eksperto laikas (ms). */
  expertMs: number;
}

export interface Calibration {
  /** Tikslumas: vidutinis nuokrypis (mm), kai įvertis 1 ir kai 0. */
  precGood: number;
  precBad: number;
  /** Drebėjimas: RMS (mm) aukšto dažnio svyravimų, kai 1 ir kai 0. */
  tremGood: number;
  tremBad: number;
  /** Siūlo traukimo greitis (mm/s): per lėtai – siūlas laisvas, per greitai – plyšta. */
  pullMin: number;
  pullMax: number;
}

export const CALIBRATION: Record<Device, Calibration> = {
  mouse: { precGood: 0.6, precBad: 3.5, tremGood: 0.08, tremBad: 0.6, pullMin: 15, pullMax: 120 },
  pen: { precGood: 0.4, precBad: 2.5, tremGood: 0.06, tremBad: 0.45, pullMin: 15, pullMax: 120 },
  touchpad: { precGood: 0.9, precBad: 4.5, tremGood: 0.12, tremBad: 0.8, pullMin: 12, pullMax: 140 },
};

export const WEIGHTS = { precision: 0.3, tremor: 0.2, force: 0.2, economy: 0.15, twoHands: 0.1, time: 0.05 };

export interface HandScore {
  score: number;
  /** Jei įrašas per retas – vertinimas neatliktas (paaiškinimas). */
  error?: string;
  parts: Record<keyof typeof WEIGHTS, number>;
  details: { precisionMm: number; tremorMm: number; pullsOk: number; pulls: number; pathRatio: number; holdFrac: number; ms: number };
}

const lin = (v: number, good: number, bad: number) => Math.max(0, Math.min(1, (bad - v) / (bad - good)));

function distToSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Vienodas laiko žingsnis (ms): įvertis neturi priklausyti nuo kompiuterio greičio. */
export const RESAMPLE_MS = 16;
/** Jei įvykiai ateina rečiau (mediana), įrašas per retas vertinti. */
export const MAX_MEDIAN_DT = 60;
/** Drebėjimo matavimo žingsnis (ms). */
export const TREMOR_MS = 40;

/** Perskaičiuoja įrašą vienodais tarpais (tiesinė interpoliacija; down/hold – paskutinė žinoma būsena). */
export function resample(rec: Sample[], stepMs = RESAMPLE_MS): Sample[] {
  if (rec.length < 2) return rec.slice();
  const out: Sample[] = [];
  let j = 0;
  for (let t = rec[0]!.t; t <= rec[rec.length - 1]!.t; t += stepMs) {
    while (j + 1 < rec.length && rec[j + 1]!.t <= t) j++;
    const a = rec[j]!, b = rec[Math.min(j + 1, rec.length - 1)]!;
    const u = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0;
    // Perėjimas tarp „down“ būsenų neinterpoliuojamas: dūrio vieta – tikras įvykio taškas
    const same = a.down === b.down;
    out.push({ t, x: same ? a.x + (b.x - a.x) * u : a.x, y: same ? a.y + (b.y - a.y) * u : a.y, down: a.down, hold: a.hold });
  }
  // Paskutinis taškas ir visi „down“ pasikeitimai išlaikomi
  const last = rec[rec.length - 1]!;
  if (out[out.length - 1]!.t < last.t) out.push({ ...last });
  return out;
}

export function medianDt(rec: Sample[]): number {
  const d = rec.slice(1).map((s, i) => s.t - rec[i]!.t).sort((x, y) => x - y);
  return d.length ? d[Math.floor(d.length / 2)]! : Infinity;
}

export function scoreHand(raw: Sample[], ex: Exercise, device: Device): HandScore {
  const md = medianDt(raw);
  if (md > MAX_MEDIAN_DT) {
    return {
      score: 0,
      error: `Per retas įrašas (vidutiniškai kas ${md.toFixed(0)} ms, reikia ≤ ${MAX_MEDIAN_DT} ms): kompiuteris per lėtas tiksliam vertinimui, pratimas neįskaitomas.`,
      parts: { precision: 0, tremor: 0, force: 0, economy: 0, twoHands: 0, time: 0 },
      details: { precisionMm: 0, tremorMm: 0, pullsOk: 0, pulls: 0, pathRatio: 0, holdFrac: 0, ms: 0 },
    };
  }
  const rec = resample(raw);
  const C = CALIBRATION[device];
  const P = ex.points;
  const n = rec.length;
  // Dūriai: kiekvienas „down“ pradžios taškas lyginamas su eilinio dūrio tašku
  const punctures: { x: number; y: number }[] = [];
  for (let i = 0; i < n; i++) {
    const d = rec[i]!.down;
    if (d && (i === 0 || !rec[i - 1]!.down)) punctures.push(rec[i]!); // įdūris
    if (d && (i === n - 1 || !rec[i + 1]!.down)) punctures.push(rec[i]!); // išdūris
  }
  let precSum = 0;
  for (let k = 0; k < P.length; k++) {
    const pt = punctures[k];
    precSum += pt ? Math.hypot(pt.x - P[k]!.x, pt.y - P[k]!.y) : C.precBad * 2;
  }
  // Kelio nuokrypis nuo siūlės linijos (tarp eilinių taškų), kol adata audinyje
  let lineSum = 0, lineN = 0;
  for (const s of rec) {
    if (!s.down) continue;
    let best = Infinity;
    for (let k = 0; k + 1 < P.length; k++) best = Math.min(best, distToSeg(s.x, s.y, P[k]!.x, P[k]!.y, P[k + 1]!.x, P[k + 1]!.y));
    lineSum += best;
    lineN++;
  }
  const precisionMm = 0.6 * (precSum / Math.max(1, P.length)) + 0.4 * (lineN ? lineSum / lineN : C.precBad);
  const precision = lin(precisionMm, C.precGood, C.precBad);

  // Drebėjimas: aukšto dažnio svyravimai – antrasis skirtumas kelyje, perskaičiuotame kas TREMOR_MS
  // (ne dažniau nei lėčiausias leidžiamas kompiuteris atsiunčia įvykius), todėl nepriklauso nuo kompiuterio greičio
  const tq = resample(raw, TREMOR_MS);
  let tr = 0, trN = 0;
  const trList: number[] = [];
  for (let i = 1; i + 1 < tq.length; i++) {
    const a = tq[i - 1]!, b = tq[i]!, c = tq[i + 1]!;
    // Šuoliai (pertrauka, kitas veiksmas) neįskaitomi
    if (Math.hypot(b.x - a.x, b.y - a.y) > 4 || Math.hypot(c.x - b.x, c.y - b.y) > 4 || b.down !== a.down || c.down !== b.down) continue;
    trList.push(Math.hypot(b.x - (a.x + c.x) / 2, b.y - (a.y + c.y) / 2));
    trN++;
  }
  // Mediana, ne vidurkis: drebėjimas yra nuolatinis, o pavieniai greičio pokyčiai (pradėjus traukti siūlą) – ne drebėjimas
  trList.sort((x, y) => x - y);
  tr = trN ? trList[Math.floor(trN / 2)]! ** 2 * trN : 0;
  const tremorMm = trN ? Math.sqrt(tr / trN) : C.tremBad;
  const tremor = lin(tremorMm, C.tremGood, C.tremBad);

  const fq = resample(raw, 40);
  // Jėga ir taupumas skaičiuojami tame pačiame vienodų tarpų kelyje (fq)
  // Jėga: siūlo traukimai – judesio atkarpos be „down“ po kiekvieno išdūrio. Vertinamas vidutinis traukimo greitis
  // (atstumas / judėjimo laikas) vienodų tarpų kelyje, ne smailė: smailė priklauso nuo to, kaip dažnai ateina įvykiai.
  let pulls = 0, pullsOk = 0;
  let i = 0;
  while (i < fq.length) {
    if (i > 0 && fq[i - 1]!.down && !fq[i]!.down) {
      let k = i, dist = 0, moveMs = 0;
      while (k + 1 < fq.length && !fq[k + 1]!.down && dist < ex.pullMm) {
        const a = fq[k]!, b = fq[k + 1]!;
        const d = Math.hypot(b.x - a.x, b.y - a.y);
        const dt = Math.max(1, b.t - a.t);
        // Stovėjimas prieš traukimą neįskaitomas (greitis < 2 mm/s)
        if ((d / dt) * 1000 >= 2) {
          dist += d;
          moveMs += dt;
        }
        k++;
      }
      if (dist >= ex.pullMm * 0.8) {
        pulls++;
        const avg = moveMs ? (dist / moveMs) * 1000 : 0;
        if (avg >= C.pullMin && avg <= C.pullMax) pullsOk++;
      }
      i = k + 1;
    } else i++;
  }
  const expectedPulls = Math.floor(P.length / 2);
  const force = expectedPulls ? Math.min(1, pullsOk / expectedPulls) : 1;

  // Taupumas: kelio ilgis, palyginti su eksperto (tiesios atkarpos tarp taškų + traukimai)
  let path = 0;
  for (let q = 1; q < fq.length; q++) path += Math.hypot(fq[q]!.x - fq[q - 1]!.x, fq[q]!.y - fq[q - 1]!.y);
  let ideal = expectedPulls * ex.pullMm * 2;
  for (let k = 1; k < P.length; k++) ideal += Math.hypot(P[k]!.x - P[k - 1]!.x, P[k]!.y - P[k - 1]!.y);
  const pathRatio = path / Math.max(1, ideal);
  const economy = lin(pathRatio, 1.3, 3);

  // Dvi rankos: kiek „adata audinyje“ laiko antra ranka laikė audinį
  const downS = rec.filter((s) => s.down);
  const holdFrac = downS.length ? downS.filter((s) => s.hold).length / downS.length : 0;
  const twoHands = lin(1 - holdFrac, 0.05, 0.6);

  const ms = n ? rec[n - 1]!.t - rec[0]!.t : 0;
  const others = Math.min(precision, 0.3 + tremor) > 0.6 && tremor > 0.6 && force > 0.6;
  const time = others ? lin(ms / ex.expertMs, 1.2, 3) : 0;

  // Drebanti ranka negali būti tiksli ir tolygiai traukti siūlo: tikslumas ir jėga ribojami drebėjimu
  const parts = { precision: Math.min(precision, 0.3 + tremor), tremor, force: Math.min(force, 0.4 + tremor), economy, twoHands, time };
  const score = 10 * (Object.keys(WEIGHTS) as (keyof typeof WEIGHTS)[]).reduce((s, k) => s + WEIGHTS[k] * parts[k], 0);
  return { score: Math.round(score * 100) / 100, parts, details: { precisionMm, tremorMm, pullsOk, pulls, pathRatio, holdFrac, ms } };
}

/** Pratimas: 4 siūlės per pjūvį, dūriai 5 mm nuo krašto, tarpai 8 mm. */
export function sutureExercise(): Exercise {
  const points: { x: number; y: number }[] = [];
  for (let k = 0; k < 4; k++) {
    const y = 20 + k * 8;
    points.push({ x: 40, y }, { x: 50, y });
  }
  return { points, pullMm: 15, expertMs: 16000 };
}

/** Rangui: prasčiausias iš paskutinių 20 įverčių (ne vidurkis). */
export function rankScore(history: number[]): number | null {
  if (history.length < 20) return null;
  return Math.min(...history.slice(-20));
}
