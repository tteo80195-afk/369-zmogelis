import { mulberry32 } from '../sim/rng';
import type { CaseData, CaseVariant } from './caseTypes';
import { Game, stabVariant, type Action, type ActionResult, type Outcome, type ScoreResult, type Snapshot } from './engine';
import { TARGET_BY_ID, TOOL_BY_ID, type TargetId, type ToolId } from './data';
import type { StabPoint } from './stab';

/**
 * T20. Meistro kepenų atvejis.
 * Be patarimų, žingsnių sąrašo, pavadinimų ir kraujavimo skaičiaus; diagnozė nežinoma;
 * 6 atsitiktiniai variantai; Pringle laikrodis; 2 nepranešamos komplikacijos;
 * 3 klausimai „kodėl“; kritinė klaida = neišlaikyta.
 * Visi skaičiai – žaidimo parametrai (needs_review), ne medicininiai duomenys.
 */

export type TriageId = 'look' | 'fast' | 'operate' | 'ct' | 'observe';
export type ComplicationId = 'knot' | 'newBleed' | 'bile' | 'lineStop';

export interface MasterVariant extends CaseVariant {
  /** Neįprasta kepenų arterija: Pringle sustabdo ne visą arterinį pritekėjimą. */
  aberrant?: boolean;
  /** Atvyksta jau atšalęs (mirtinoji triada). */
  triad?: boolean;
}

export const MASTER_VARIANTS: MasterVariant[] = [
  { id: 'liver', lt: 'Tik kepenų audinys', secondary: null },
  { id: 'gallbladder', lt: 'Kepenys ir tulžies pūslė', secondary: 'gallbladder' },
  { id: 'duodenum', lt: 'Kepenys ir dvylikapirštė žarna', secondary: 'duodenum', contamination: true },
  { id: 'aberrant', lt: 'Neįprasta kepenų arterija: po Pringle vis dar pulsuoja', secondary: null, aberrant: true },
  { id: 'triad', lt: 'Atvyksta atšalęs (34,4 °C): mirtinoji triada', secondary: null, triad: true },
  { id: 'aberrant-duodenum', lt: 'Neįprasta arterija ir dvylikapirštės žaizda', secondary: 'duodenum', contamination: true, aberrant: true },
];

/** Žaidimo parametrai (needs_review): žaidimo laikas suspaustas, todėl ribos trumpesnės nei klinikoje. */
export const MASTER_PARAMS = {
  needs_review: true,
  prepSeconds: 120,
  /**
   * Nepertraukiamo Pringle riba (s): planinėse kepenų operacijose įprastas ciklas – 15 min. užspausta, 5 min. atleista
   * (PMC1856627, PMC1357061; šaltinius pateikė prižiūrėtojas). Traumai ir šokui tiesiogiai netaikoma – needs_review.
   */
  pringleLimitS: 900,
  /** Neįprastos arterijos kraujavimas su Pringle, kol nesusiūta / netamponuota (ml/min). */
  aberrantMlMin: 70,
  newBleedMlMin: 60,
  vesselInjuryMlMin: 1500,
  /** Kiek sekundžių tamponas turi išbūti, kad naujas kraujavimas sustotų. */
  newBleedPackS: 30,
};

export interface WhyQuestion {
  q: string;
  options: string[];
  correct: number;
  source: string;
}

export const WHY: WhyQuestion[] = [
  {
    q: 'Kodėl pacientą vežėte į operacinę, o ne į kompiuterinę tomografiją?',
    options: [
      'Nestabilus pacientas su laisvu skysčiu pilve – tyrimai atidėliotų kraujavimo sustabdymą',
      'Kompiuterinė tomografija visada daroma prieš operaciją',
      'Reikėjo palaukti, kol spaudimas pakils pats',
    ],
    correct: 0,
    source: 'WSES 2020',
  },
  {
    q: 'Kodėl Pringle užspaudžiamas prieš ištraukiant peilį?',
    options: [
      'Kad peilis lengviau išsitrauktų',
      'Peilis pats tamponuoja žaizdą; ištraukus be pritekėjimo kontrolės prasideda staigus kraujavimas',
      'Pringle reikalingas tik tulžies latakams apsaugoti',
    ],
    correct: 1,
    source: 'Vanderbilt',
  },
  {
    q: 'Kodėl šąlančiam, rūgštėjančiam pacientui renkamasi žalos kontrolė?',
    options: [
      'Nes galutinė operacija visada per ilga',
      'Kad chirurgas pailsėtų',
      'Šaltis, rūgštėjimas ir blogas krešėjimas stiprina vienas kitą; trumpa operacija ir gaivinimas pirma, galutinė – vėliau',
    ],
    correct: 2,
    source: 'PMC7141982',
  },
];

interface Complication {
  id: ComplicationId;
  /** Kada suveikia (operacijos laikas s arba sekundės po sąlygos). */
  delay: number;
  armedAt: number | null;
  at: number | null;
  handled: boolean;
  quad?: TargetId;
  packedS?: number;
}

export interface MasterInfo {
  triage: { look: boolean; fast: boolean; decided: TriageId | null };
  /** Ką parodė apžiūra ir ultragarsas (tekstas). */
  findings: string[];
  pringleS: number;
  pringleOverS: number;
  critical: string[];
  decisions: number;
  why: (number | null)[];
  /** Komplikacijos (žaidėjui rodomos tik po partijos). */
  complications: { id: string; at: number | null; handled: boolean }[];
  /** Vaizdui: matoma tulžis lauke. */
  bileVisible: boolean;
  /** Vaizdui: kraujas iš naujos vietos. */
  newBleedAt: TargetId | null;
  /** Kuris meistro atvejis ir jo klausimai „kodėl“. */
  caseId: 'liver' | 'spleen' | 'organ' | 'chest' | 'thigh' | 'blast' | 'head';
  questions: WhyQuestion[];
  /** Blužnies atvejo būsena (vaizdui). */
  spleen?: Record<string, boolean>;
  /** Krūtinės atvejo būsena: drenai, ištekėjęs kiekis, sprendimas. */
  chest?: { side: 'R' | 'L'; kind: string; drains: { R: boolean; L: boolean }; drained: { R: number; L: number }; checked: boolean; decision: 'open' | 'observe' | null; pericardOpen: boolean; finger: boolean };
}

export interface MasterScore extends ScoreResult {
  passed: boolean;
  critical: string[];
  masterDeductions: { points: number; reason: string; source?: string }[];
}

const SHARP: ToolId[] = ['scalpel', 'scissors', 'kelly', 'cautery', 'needle', 'stapler', 'vascular'];
const BIG_VESSELS: TargetId[] = ['aorta', 'ivc'];

export class MasterGame extends Game {
  readonly mv: MasterVariant;
  triage: MasterInfo['triage'] = { look: false, fast: false, decided: null };
  findings: string[] = [];
  pringleS = 0;
  pringleOverS = 0;
  decisions = 0;
  why: (number | null)[] = WHY.map(() => null);
  comps: Complication[] = [];
  extraBleed = 0;
  private inexact = 0;
  private mDed: { points: number; reason: string; source?: string }[] = [];

  constructor(c: CaseData, seed: number, opts: { stab?: StabPoint } = {}) {
    const rng = mulberry32((seed ^ 0x5bd1e995) >>> 0);
    let v = MASTER_VARIANTS[Math.floor(rng() * MASTER_VARIANTS.length)]!;
    // Durtinė žaizda: papildomi sužalojimai iš anatomijos; neįprasta arterija ir atšalimas – iš meistro varianto
    if (opts.stab) v = { ...stabVariant(opts.stab, v), aberrant: v.aberrant, triad: v.triad };
    const patient = v.triad ? { ...c.patient, temp: 34.4, initialLossMl: c.patient.initialLossMl + 200 } : c.patient;
    super({ ...c, variants: [v], patient, prepSeconds: MASTER_PARAMS.prepSeconds }, seed, { stab: opts.stab });
    this.mv = v;
    // Dvi skirtingos komplikacijos iš keturių, be pranešimo
    const all: ComplicationId[] = ['knot', 'newBleed', 'bile', 'lineStop'];
    const pick: ComplicationId[] = [];
    while (pick.length < 2) {
      const id = all[Math.floor(rng() * all.length)]!;
      if (!pick.includes(id)) pick.push(id);
    }
    const quads: TargetId[] = ['quad_LUQ', 'quad_RLQ', 'quad_LLQ'];
    this.comps = pick.map((id) => ({
      id,
      delay: id === 'lineStop' ? 40 + rng() * 60 : 15 + rng() * 40,
      armedAt: null,
      at: null,
      handled: false,
      quad: id === 'newBleed' ? quads[Math.floor(rng() * quads.length)] : undefined,
      packedS: 0,
    }));
    this.events.length = 0;
    this.log('info', 'Atvejis: vyras, 34 m., durtinė pilvo žaizda, peilis žaizdoje. Daugiau nieko nežinoma.');
  }

  // ---------- Veiksmai ----------

  override apply(a: Action | { t: 'triage'; id: TriageId } | { t: 'why'; i: number; choice: number }): ActionResult {
    if (a.t === 'triage') return this.count1(this.doTriage(a.id));
    if (a.t === 'why') {
      if (this.phase !== 'ended') return this.no('Klausimai – po operacijos.');
      if (a.i < 0 || a.i >= WHY.length || this.why[a.i] !== null) return this.no('Jau atsakyta.');
      this.why[a.i] = a.choice;
      return this.yes('Atsakymas įrašytas.');
    }
    if (a.t === 'hint') return this.no('Meistro lygyje patarimų nėra.');
    if (a.t === 'begin' && this.triage.decided !== 'operate') return this.no('Pirma įvertinkite pacientą ir nuspręskite.');
    if (a.t === 'use' && a.tool === 'vascular' && a.target === 'hepatoduodenal' && this.f.pringle && this.phase === 'op' && !this.busy) {
      this.f.pringle = false;
      return this.count1(this.yes('Pringle atleistas.'));
    }
    return this.count1(super.apply(a as Action));
  }

  private count1(r: ActionResult): ActionResult {
    if (r.ok) this.decisions++;
    return r;
  }

  private doTriage(id: TriageId): ActionResult {
    if (this.phase !== 'prep') return this.no('Sprendimas jau priimtas.');
    const t = this.triage;
    if (t.decided) return this.no('Sprendimas jau priimtas.');
    if (id === 'look') {
      if (t.look) return this.waste('Jau apžiūrėta.');
      t.look = true;
      const v = this.physio.v;
      this.findings.push(`Apžiūra: dešinėje pašonkaulio srityje įsmigęs peilis, pilvas įtemptas. Oda blyški, šalta. Pulsas ${v.hr.toFixed(0)}, AKS ${v.sbp.toFixed(0)}/${v.dbp.toFixed(0)}.`);
      return this.yes('Apžiūrėta.');
    }
    if (id === 'fast') {
      if (t.fast) return this.waste('Ultragarsas jau atliktas.');
      t.fast = true;
      this.findings.push('Ultragarsas: laisvas skystis tarp kepenų ir inksto, dubenyje.');
      return this.yes('Ultragarsas atliktas.');
    }
    t.decided = id;
    if (id === 'operate') {
      if (!t.look) this.mDed.push({ points: 4, reason: 'Nuspręsta operuoti neapžiūrėjus paciento' });
      if (!t.fast) this.mDed.push({ points: 3, reason: 'Nuspręsta be ultragarso (FAST): nežinoma, kur kraujas', source: 'WSES 2020' });
      this.log('info', 'Sprendimas: skubi laparotomija.');
      return this.yes('Pacientas vežamas į operacinę.');
    }
    // Nestabilus pacientas į KT arba stebėti – kritinė klaida
    this.critical.push(id === 'ct' ? 'Nestabilus pacientas išvežtas į kompiuterinę tomografiją' : 'Nestabilus pacientas paliktas stebėti');
    this.physio.v.dead = true;
    this.physio.v.deathReason = id === 'ct'
      ? 'Širdies sustojimas kompiuterinės tomografijos kabinete: nestabilus pacientas su kraujavimu pilve turėjo būti operuojamas.'
      : 'Stebint pacientas nukraujavo: nestabilus pacientas su kraujavimu pilve turėjo būti operuojamas.';
    this.finish({ survived: false, closed: false, reason: this.physio.v.deathReason });
    return this.err('Sprendimas priimtas.', 0);
  }

  protected override use(tool: ToolId, target: TargetId, extent = 1): ActionResult {
    const bile = this.comps.find((c) => c.id === 'bile' && c.at !== null && !c.handled);
    if (bile && tool === 'needle' && target === 'liver' && this.phase === 'op') {
      if (!this.dry) bile.handled = true;
      return this.yes('Tulžies nutekėjimo vieta kepenyse susiūta.');
    }
    // Naujas kraujavimas: nuslydo pjautuvinio raiščio ligatūra – perrišti
    const nb = this.comps.find((c) => c.id === 'newBleed' && c.at !== null && !c.handled);
    if (nb && (tool === 'kelly' || tool === 'needle') && target === 'falciform' && this.phase === 'op') {
      if (!this.dry) {
        nb.handled = true;
        this.extraBleed = Math.max(0, this.extraBleed - MASTER_PARAMS.newBleedMlMin);
      }
      return this.yes('Pjautuvinio raiščio kraujuojanti vieta perrišta.');
    }
    // Meistro lygyje kiekvienas netikslus judesys kainuoja
    if (!this.dry && this.phase === 'op' && !TOOL_BY_ID[tool].allowed.includes(target) && this.inexact < 30 && !(tool === 'needle' && this.secs().includes(target))) {
      const p = Math.min(4, 30 - this.inexact);
      this.inexact += p;
      this.mDed.push({ points: p, reason: `Netikslus judesys: ${TOOL_BY_ID[tool].lt} ant „${TARGET_BY_ID[target].lt}“` });
    }
    if (!this.dry && SHARP.includes(tool) && BIG_VESSELS.includes(target) && this.phase === 'op' && this.f.peritoneumOpen) {
      this.critical.push('Sužalota didelė kraujagyslė');
      this.extraBleed += MASTER_PARAMS.vesselInjuryMlMin;
    }
    return super.use(tool, target, extent);
  }

  // ---------- Laikas ----------

  protected override stepOnce(): void {
    const wasPrep = this.phase === 'prep';
    super.stepOnce();
    if (wasPrep && this.phase === 'op' && this.triage.decided !== 'operate') {
      this.triage.decided = 'operate';
      this.mDed.push({ points: 8, reason: 'Delsta spręsti: laikas baigėsi, sprendimą priėmė kiti' });
    }
    if (this.phase !== 'op') return;
    const dt = 0.05;
    const f = this.f;
    if (f.pringle) {
      this.pringleS += dt;
      if (this.pringleS > MASTER_PARAMS.pringleLimitS) this.pringleOverS += dt;
    } else this.pringleS = 0;
    for (const c of this.comps) {
      // Sąlyga, nuo kurios skaičiuojamas uždelsimas
      if (c.armedAt === null) {
        // Naujas kraujavimas – kai servetėlės iš kvadrantų jau išimtos
        const armed = c.id === 'knot' || c.id === 'bile' || c.id === 'newBleed' ? f.sutured : f.paused;
        if (armed) c.armedAt = this.opTime;
        continue;
      }
      if (c.at === null) {
        if (this.opTime - c.armedAt < c.delay || f.tempClosed || f.skinClosed || f.fasciaClosed) continue;
        c.at = this.opTime;
        if (c.id === 'knot') f.sutured = false;
        if (c.id === 'lineStop') f.paused = false;
        if (c.id === 'newBleed') this.extraBleed += MASTER_PARAMS.newBleedMlMin;
        continue;
      }
      if (c.handled) continue;
      if (c.id === 'knot' && f.sutured) c.handled = true;
      if (c.id === 'lineStop' && f.paused) c.handled = true;
      if (c.id === 'bile' && f.decision === 'damage' && f.tempClosed) c.handled = true;

    }
  }

  override baseBleed(opts: { releaseHands?: boolean } = {}): number {
    let r = super.baseBleed(opts);
    const f = this.f;
    if (this.mv?.aberrant && f.knifeOut && f.pringle && !f.sutured && !f.liverPacked && !f.balloon) r += MASTER_PARAMS.aberrantMlMin;
    return r + (this.extraBleed ?? 0);
  }

  protected override finish(o: Outcome): void {
    if (this.phase === 'ended') return;
    if (this.deductions.some((d) => d.reason.startsWith('Paliktas neįrašytas tamponas'))) this.critical.push('Pilve paliktas daiktas');
    if (!o.survived && /kraujav|nukraujav|šokas/i.test(o.reason) && !this.critical.length) this.critical.push('Nesustabdytas kraujavimas');
    else if (!o.survived && !this.critical.length) this.critical.push('Pacientas mirė');
    super.finish(o);
  }

  // ---------- Taškai ----------

  masterScore(): MasterScore {
    const base = this.score();
    const md = [...this.mDed];
    if (this.pringleOverS > 0) {
      const p = Math.min(10, Math.ceil(this.pringleOverS / 30));
      md.push({ points: p, reason: `Pringle laikytas nepertraukiamai per ilgai (+${Math.round(this.pringleOverS)} s virš žaidimo ribos): kepenų išemija`, source: 'needs_review' });
    }
    for (const c of this.comps) {
      if (c.at === null) continue;
      const lt = { knot: 'Atsipalaidavo kepenų siūlės mazgas', newBleed: 'Nuslydo pjautuvinio raiščio ligatūra: naujas kraujavimas', bile: 'Tulžies nutekėjimas iš kepenų žaizdos', lineStop: 'Nutrūko kraujo perpylimas: krito spaudimas' }[c.id];
      if (!c.handled) md.push({ points: 15, reason: `Nepastebėta komplikacija: ${lt}` });
    }
    if (this.why.some((x) => x !== null)) {
      WHY.forEach((w, i) => {
        if (this.why[i] !== w.correct) md.push({ points: 4, reason: `Neteisingas pagrindimas: ${w.q}`, source: w.source });
      });
    }
    let total = base.total - md.reduce((s, d) => s + d.points, 0);
    total = Math.max(0, total);
    const critical = [...new Set(this.critical)];
    if (critical.length) total = Math.min(total, 30);
    return {
      ...base,
      total: Math.round(total * 10) / 10,
      passed: critical.length === 0 && base.survived && total >= 60,
      critical,
      masterDeductions: md,
    };
  }

  info(): MasterInfo {
    const bile = this.comps.find((c) => c.id === 'bile' && c.at !== null && !c.handled);
    const nb = this.comps.find((c) => c.id === 'newBleed' && c.at !== null && !c.handled);
    return {
      triage: { ...this.triage },
      findings: [...this.findings],
      pringleS: this.pringleS,
      pringleOverS: this.pringleOverS,
      critical: [...new Set(this.critical)],
      decisions: this.decisions,
      why: [...this.why],
      complications: this.comps.map((c) => ({ id: c.id, at: c.at, handled: c.handled })),
      bileVisible: !!bile,
      newBleedAt: nb ? 'falciform' : null,
      caseId: 'liver',
      questions: WHY,
    };
  }

  override snapshot(eventsTail = 40): Snapshot & { master: MasterInfo; masterScore: MasterScore | null } {
    const s = super.snapshot(eventsTail);
    const f = this.f;
    return {
      ...s,
      arterial: s.arterial || (!!this.mv.aberrant && f.knifeOut && f.pringle && !f.sutured && !f.liverPacked),
      master: this.info(),
      masterScore: this.phase === 'ended' ? this.masterScore() : null,
    };
  }
}
