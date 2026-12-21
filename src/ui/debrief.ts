import liver from '../cases/liver-knife.json';
import type { CaseData } from '../game/caseTypes';
import { CATEGORY_LT, CATEGORY_MAX, fmtTime, type Snapshot } from '../game/engine';
import { WARNING } from '../warning';

const LIVER = liver as unknown as CaseData;
/** Aptariamas atvejis (kepenys arba blužnis). */
let C = LIVER;

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

function sourceLink(src?: string): string {
  if (!src) return '';
  const found = C.sources.find((s) => src.includes(s.id) || src.includes(s.id.split(' ')[0]!));
  return found ? ` <a href="${found.url}" target="_blank" rel="noopener">[${esc(src)}]</a>` : ` <span class="src">[${esc(src)}]</span>`;
}

/** Aptarimas po operacijos: taškai pagal dalis, klaidų laiko juosta, teisinga eiga su šaltiniais. */
export function renderDebrief(s: Snapshot, opponent?: { score: number | null; lossMl: number; survived: boolean | null; name: string } | null, caseData: CaseData = LIVER): string {
  C = caseData;
  const sc = s.score!;
  const parts = (Object.keys(CATEGORY_MAX) as (keyof typeof CATEGORY_MAX)[])
    .map((k) => `<tr><td>${CATEGORY_LT[k]}</td><td>${sc.parts[k].toFixed(1)} / ${CATEGORY_MAX[k]}</td></tr>`)
    .join('');
  const ded = sc.deductions
    .filter((d) => d.points > 0.05)
    .sort((a, b) => b.points - a.points)
    .map((d) => `<li><b>−${d.points.toFixed(1)}</b> ${esc(CATEGORY_LT[d.category])}: ${esc(d.reason)}${sourceLink(d.source)}</li>`)
    .join('');
  const total = Math.max(1, s.time);
  const marks = s.events
    .filter((e) => e.kind !== 'info')
    .map((e) => `<span class="mark ${e.kind}" style="left:${((e.t / total) * 100).toFixed(2)}%" title="${fmtTime(e.t)} ${esc(e.text)}"></span>`)
    .join('');
  const errs = s.events
    .filter((e) => e.kind === 'error' || e.kind === 'hint')
    .map((e) => `<li><span class="t">${fmtTime(e.t)}</span> ${esc(e.text)}</li>`)
    .join('');
  const steps = C.steps
    .map((st, i) => {
      const at = s.stepTimes?.[i];
      const mine = at === null || at === undefined
        ? '<span class="st miss">praleista</span>'
        : `<span class="st ${s.stepOrder?.[i] ? 'ok' : 'late'}">${fmtTime(at)}${s.stepOrder?.[i] ? '' : ' · ne eilės tvarka'}</span>`;
      return `<li>${mine} <b>${st.n}.</b> ${esc(st.lt)} <span class="dim">(${esc(st.tools)})</span>${sourceLink(st.source)}${st.needs_review ? ' <span class="review">reikia chirurgo patikros</span>' : ''}</li>`;
    })
    .join('');
  let duel = '';
  if (opponent) {
    const me = sc.total;
    const op = opponent.score ?? 0;
    let verdict = 'Laukiama varžovo…';
    if (opponent.score !== null) {
      if (me > op) verdict = 'Laimėjote dvikovą';
      else if (me < op) verdict = 'Varžovas laimėjo';
      else verdict = sc.bloodLostMl < opponent.lossMl ? 'Lygiosios: laimėjote (mažiau netekta kraujo)' : 'Lygiosios: varžovas laimėjo (mažiau netekta kraujo)';
    }
    duel = `<div class="duel-result"><b>${verdict}</b><br>Jūs: ${me.toFixed(1)} · ${esc(opponent.name)}: ${opponent.score === null ? '…' : op.toFixed(1)}</div>`;
  }
  return `
  <div class="debrief-card">
    <h2>${s.outcome?.survived ? 'Pacientas gyvas' : 'Pacientas mirė'}</h2>
    <p class="reason">${esc(s.outcome?.reason ?? '')}</p>
    ${duel}
    <div class="total">${sc.total.toFixed(1)}<small> / 100</small></div>
    <p class="dim">Variantas: ${esc(s.variant.lt)} · Netekta kraujo: ${sc.bloodLostMl.toFixed(0)} ml · Operacija: ${fmtTime(s.opTime)}</p>
    <div class="cols">
      <div>
        <h3>Taškai pagal dalis</h3>
        <table>${parts}<tr><td>Baudos</td><td>−${sc.penalties.toFixed(1)}</td></tr></table>
        <h3>Laiko juosta</h3>
        <div class="timeline">${marks}</div>
        <p class="legend"><span class="mark step"></span> žingsnis <span class="mark error"></span> klaida <span class="mark hint"></span> patarimas</p>
        <h3>Klaidos ir patarimai</h3>
        <ul class="errs">${errs || '<li>Nėra</li>'}</ul>
      </div>
      <div>
        <h3>Kodėl atimti taškai</h3>
        <ul class="ded">${ded || '<li>Nieko neatimta</li>'}</ul>
      </div>
    </div>
    <h3>Teisinga eiga ir jūsų laikas</h3>
    <ol class="steps">${steps}</ol>
    <div class="warn"><b>Įspėjimas.</b> ${WARNING}</div>
    <p class="dim">Taškų svoriai yra žaidimo sprendimas, ne medicininis standartas. Technikos dalis remiasi OSATS skale. Eigą dar turi patvirtinti praktikuojantis chirurgas.</p>
    <div class="buttons"><button id="again" class="primary">Revanšas</button> <button id="menu">Į pradžią</button></div>
  </div>`;
}
