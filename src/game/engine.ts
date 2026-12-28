import { effectiveWeight, generatePatient, type Patient } from './patient';
import { PHYSIO_DT, Physiology, type Vitals } from '../sim/physiology';
import { mulberry32 } from '../sim/rng';
import type { CaseData, CaseVariant } from './caseTypes';
import { CHEST_ORGANS, chestSide, describeEntry, type StabPoint } from './stab';
import { INSPECT, QUADRANTS, TARGET_BY_ID, TOOLS, TOOL_BY_ID, type TargetId, type ToolId } from './data';

export type PrepId = 'fixKnife' | 'checklist' | 'orderBlood' | 'antibiotic' | 'warming' | 'prepWide' | 'prepNarrow' | 'tqCheck' | 'headPos' | 'repeatCT';

export type Action =
  | { t: 'prep'; id: PrepId }
  | { t: 'begin' }
  | { t: 'use'; tool: ToolId; target: TargetId; /** Pjūvio ilgio dalis (0–1), kai skalpelis vedamas linija. */ extent?: number }
  | { t: 'pause' }
  | { t: 'decide'; choice: 'definitive' | 'damage' }
  | { t: 'count' }
  | { t: 'drain' }
  | { t: 'tempClose' }
  | { t: 'hint' }
  | { t: 'assist'; tool: ToolId | null }
  /** Pasiruošimo metu: padėti instrumentą ant stalo arba nuimti; 'set' – standartinis rinkinys. */
  | { t: 'table'; tool: ToolId | 'set'; on: boolean }
  /** Krūtinė: pažiūrėti dreno kiekį; nuspręsti – atverti krūtinę ar stebėti. */
  | { t: 'drainCheck' }
  | { t: 'chestDecide'; choice: 'open' | 'observe' }
  /** Krūtinė: pratęsti pjūvį į pilvą (sužeisti ir pilvo organai). */
  | { t: 'extendAbdomen' }
  /** Šlaunis (T34): fasciotomijos nereikia (fasciotomija – skalpelis ant blauzdos). */
  | { t: 'noFasciotomy' };

export type Phase = 'prep' | 'op' | 'ended';
export type Category = 'steps' | 'bleeding' | 'technique' | 'instruments' | 'safety' | 'time' | 'penalty';

export const CATEGORY_LT: Record<Category, string> = {
  steps: 'Būtini žingsniai',
  bleeding: 'Kraujavimo valdymas',
  technique: 'Technika',
  instruments: 'Instrumentų pasirinkimas',
  safety: 'Sauga',
  time: 'Laikas',
  penalty: 'Baudos',
};

export const CATEGORY_MAX: Record<Exclude<Category, 'penalty'>, number> = {
  steps: 40, bleeding: 20, technique: 15, instruments: 10, safety: 10, time: 5,
};

export interface GameEvent {
  t: number;
  kind: 'step' | 'error' | 'hint' | 'info' | 'end';
  text: string;
  points?: number;
  source?: string;
}

export interface Deduction {
  category: Category;
  points: number;
  reason: string;
  source?: string;
}

export interface ScoreResult {
  total: number;
  raw: number;
  parts: Record<Exclude<Category, 'penalty'>, number>;
  penalties: number;
  deductions: Deduction[];
  survived: boolean;
  bloodLostMl: number;
}

export interface Outcome {
  survived: boolean;
  closed: boolean;
  reason: string;
}

export interface ActionResult {
  ok: boolean;
  msg: string;
}

export interface Flags {
  knifeFixed: boolean;
  /** Pleuros drenai (per diafragmą ar krūtinę pažeistam plaučiui). */
  drains: { R: boolean; L: boolean };
  checklist: boolean;
  checklistBeforeIncision: boolean;
  bloodOrdered: boolean;
  antibiotic: boolean;
  warming: boolean;
  prepWide: boolean | null;
  incision: boolean;
  peritoneumOpen: boolean;
  suctioned: boolean;
  packed: TargetId[];
  packedEver: TargetId[];
  paused: boolean;
  falciformClamped: boolean;
  falciformDivided: boolean;
  retractor: boolean;
  capsuleTear: boolean;
  handCompression: boolean;
  pringle: boolean;
  knifeOut: boolean;
  knifeEarly: boolean;
  coagulated: boolean;
  sutured: boolean;
  liverPacked: boolean;
  balloon: boolean;
  inspected: TargetId[];
  secondaryFound: boolean;
  secondaryRepaired: boolean;
  /** Rasti ir susiūti papildomi sužalojimai (keli organai). */
  secFound: TargetId[];
  secRepaired: TargetId[];
  decision: 'definitive' | 'damage' | null;
  damageIndicatedAtDecision: boolean;
  counted: boolean;
  drain: boolean;
  fasciaClosed: boolean;
  skinClosed: boolean;
  tempClosed: boolean;
  /** Ką laiko asistentas. */
  assistant: ToolId | null;
  /** Instrumentai ant stalo. */
  table: ToolId[];
}

export interface Snapshot {
  phase: Phase;
  time: number;
  prepLeft: number;
  opTime: number;
  opLeft: number;
  vitals: Vitals;
  flags: Flags;
  variant: CaseVariant;
  /** Durtinė žaizda: įdūrio vieta, kryptis ir pažeisti organai (vaizdui). */
  stab: StabPoint | null;
  /** T25.5: pacientas (išvaizdai ir aprašymui). */
  patient: Patient;
  initialLossMl: number;
  /** Atvejo failo id (kepenys, blužnis, kiti organai). */
  caseId: string;
  /** Kuri kūno sritis atverta (scenai). */
  region: 'abdomen' | 'chest' | 'thigh' | 'head';
  stepsDone: number;
  hintLevel: number;
  hintStep: number;
  /** Dabartinio žingsnio patarimo vietos (atvejis gali pritaikyti žingsnį pagal sužalojimą). */
  hintWhere: string[];
  events: GameEvent[];
  outcome: Outcome | null;
  score: ScoreResult | null;
  damageIndicated: boolean;
  incisionExtent: number;
  /** Paskutinio siurbimo laikas (s). */
  suctionAt: number;
  busy: { label: string; left: number; total: number; tool: ToolId } | null;
  /** Kada atliktas kiekvienas žingsnis (s nuo pradžios) ir ar tinkama tvarka. */
  stepTimes: (number | null)[];
  stepOrder: boolean[];
  /** Ar kraujavimas arterinis (pulsuojantis): ištrauktas peilis, neužspaustas Pringle ir nesusiūta. */
  arterial: boolean;
}

/** Ar gautas (pvz., iš tinklo) veiksmas turi teisingą formą. */
export function isValidAction(a: unknown): a is Action {
  if (!a || typeof a !== 'object') return false;
  const o = a as Record<string, unknown>;
  switch (o.t) {
    case 'prep':
      return ['fixKnife', 'checklist', 'orderBlood', 'antibiotic', 'warming', 'prepWide', 'prepNarrow', 'tqCheck', 'headPos', 'repeatCT'].includes(String(o.id));
    case 'begin': case 'pause': case 'count': case 'drain': case 'tempClose': case 'hint': case 'drainCheck': case 'extendAbdomen': case 'noFasciotomy':
      return true;
    case 'chestDecide':
      return o.choice === 'open' || o.choice === 'observe';
    case 'use':
      return typeof o.tool === 'string' && Object.hasOwn(TOOL_BY_ID, o.tool) && typeof o.target === 'string' && Object.hasOwn(TARGET_BY_ID, o.target) &&
        (o.extent === undefined || (typeof o.extent === 'number' && Number.isFinite(o.extent)));
    case 'decide':
      return o.choice === 'definitive' || o.choice === 'damage';
    case 'assist':
      return o.tool === null || (typeof o.tool === 'string' && Object.hasOwn(TOOL_BY_ID, o.tool));
    case 'table':
      return (o.tool === 'set' || (typeof o.tool === 'string' && Object.hasOwn(TOOL_BY_ID, o.tool))) && typeof o.on === 'boolean';
    default:
      return false;
  }
}

/** Būtinų žingsnių taškai (40) dalijami po lygiai visiems atvejo žingsniams. */
const STEP_TOTAL = 40;

/**
 * Eilės tvarka tikrinama tik ten, kur ji svarbi: žingsnis „ne eilės tvarka“, jei jį atliekant
 * dar neatlikta būtina sąlyga (PREREQ) arba jau atliktas žingsnis, prieš kurį jis turėjo būti (BEFORE).
 * Praleistas žingsnis praranda tik savo taškus, vėlesnių negadina.
 */
export const PREREQ: Record<number, number[]> = {
  4: [3], // pjūvis tik paruošus lauką
  5: [4],
  6: [5],
  7: [5],
  8: [5],
  9: [5],
  10: [9], // peilis traukiamas tik suspaudus kepenis ir paruošus Pringle
  11: [10],
  12: [5],
  13: [11],
  14: [6],
  15: [13, 14], // uždaroma tik nusprendus ir suskaičiavus
};
/**
 * Veiksmų trukmė sekundėmis (žaidimo sprendimas, ne medicininis standartas): kol veiksmas vyksta,
 * kitu instrumentu dirbti negalima, o kraujavimas ir šalimas tęsiasi. Rezultatas įsigalioja pabaigoje.
 */
export const DURATION: Record<string, number> = {
  'scissors@peritoneum': 5,
  'suction@*': 6,
  'sponges@quad': 4,
  'sponges@liver': 8,
  'kelly@falciform': 3,
  'needle@falciform': 8,
  'scissors@falciform': 3,
  'retractor@abdomen': 5,
  'hands@liver': 5,
  'vascular@hepatoduodenal': 6,
  'hands@knife': 4,
  'cautery@liver': 8,
  'needle@liver': 25,
  'balloon@liver': 10,
  'forceps@inspect': 6,
  'forceps@quad': 3,
  'needle@gallbladder': 20,
  'needle@duodenum': 20,
  'needle@fascia': 30,
  'stapler@skin': 12,
  // Blužnies atvejis (T22) – žaidimo sprendimas, needs_review
  'hands@spleen': 5,
  'scissors@splenorenal': 6,
  'scissors@splenocolic': 5,
  'scissors@splenophrenic': 5,
  'kelly@shortgastric': 3,
  'kelly@splenocolic': 3,
  'kelly@splenophrenic': 3,
  'needle@shortgastric': 15,
  'forceps@pancreas': 8,
  'vascular@splenichilum': 5,
  'needle@splenichilum': 25,
  'cautery@quad_LUQ': 8,
  'sponges@spleen': 6,
  'needle@diaphragm': 20,
  'needle@stomach': 20,
  'needle@bowel': 20,
};

/** Kiek laiko slaugytoja atneša instrumentą, kurio nebuvo ant stalo (s). */
export const FETCH_S = 15;

export function durationOf(tool: ToolId, target: TargetId): number {
  if (tool === 'suction') return DURATION['suction@*']!;
  if (tool === 'sponges' && QUADRANTS.includes(target)) return DURATION['sponges@quad']!;
  if (tool === 'forceps' && (INSPECT.includes(target) || target === 'kidneyL')) return DURATION['forceps@inspect']!;
  if (tool === 'forceps' && QUADRANTS.includes(target)) return DURATION['forceps@quad']!;
  return DURATION[`${tool}@${target}`] ?? 0;
}

export const BEFORE: Record<number, number[]> = {
  1: [4], // peilis įtvirtinamas prieš pjūvį
  2: [4], // saugos patikra prieš pjūvį
  7: [10], // kraujo perpylimas prieš ištraukiant peilį
  12: [15],
  14: [15],
};

export class Game {
  readonly c: CaseData;
  readonly seed: number;
  readonly variant: CaseVariant;
  readonly physio: Physiology;
  phase: Phase = 'prep';
  time = 0;
  opStart = -1;
  opTime = 0;
  readonly f: Flags;
  /** Kada atliktas kiekvienas žingsnis (s nuo pradžios) ir ar tinkama tvarka. */
  readonly stepAt: (number | null)[];
  readonly stepInOrder: boolean[];
  readonly events: GameEvent[] = [];
  readonly deductions: Deduction[] = [];
  wrongUses = 0;
  /** Kritinės klaidos (meistro lygyje – neišlaikyta) */
  critical: string[] = [];
  /** Pjūvio ilgio dalis (0–1). */
  incisionExtent = 0;
  wasted = 0;
  hintsUsed = 0;
  /** Patarimo lygis kiekvienam žingsniui (0–3). */
  readonly hintLevels: number[];
  bleedControlledAt: number | null = null;
  lastSuction = -999;
  /** Bandomasis vykdymas (dryRun): jokių nuolatinių pasekmių. */
  protected dry = false;
  /** Narkozės sukeltas AKS sumažėjimas be kraujo perpylimo (mmHg). */
  anesthesiaDrop = 0;
  /** Kiek sekundžių AKS žemiau šoko ribos. */
  shockSeconds = 0;
  outcome: Outcome | null = null;
  /** Vykstantis veiksmas: įsigalios pasibaigus laikui. */
  busy: { label: string; until: number; total: number; tool: ToolId; target: TargetId; extent: number; fetch?: boolean } | null = null;
  protected finalScore: ScoreResult | null = null;
  protected acc = 0;

  /** Durtinė žaizda (jei atvejis sugeneruotas iš 1000 dūrių). */
  readonly stab: StabPoint | null;
  protected stepW = STEP_TOTAL / 15;

  /** T25.5: pacientas (pagal sėklą): masė, krešėjimas, riebalai, sąaugos, išvaizda. */
  readonly patient: Patient;
  /** Netekta iki operacinės (pagal paciento masę), ml. */
  readonly initialLossMl: number;

  constructor(c: CaseData, seed: number, opts: { stab?: StabPoint; main?: string[]; patient?: Patient } = {}) {
    this.c = c;
    this.seed = seed;
    const rng = mulberry32(seed);
    this.stab = opts.stab ?? null;
    const v0 = c.variants[Math.floor(rng() * c.variants.length)] ?? c.variants[0]!;
    // Jei atvejo variantas jau sudarytas iš dūrio (meistro lygis), jis paliekamas
    this.variant = opts.stab && !v0.secondaries ? stabVariant(opts.stab, v0, opts.main ?? ['liver']) : v0;
    this.patient = opts.patient ?? generatePatient(seed);
    // Masė keičia kraujo tūrį pusiau; pradinis netekimas skaliuojamas – pradžios būklė lieka tokia pati
    const w = effectiveWeight(this.patient, c.patient.weightKg);
    this.initialLossMl = c.patient.initialLossMl * (w / c.patient.weightKg);
    this.physio = new Physiology({ ...c.patient, weightKg: w, initialLossMl: this.initialLossMl, coagFactor: this.patient.coagFactor });
    this.stepAt = c.steps.map(() => null);
    this.stepInOrder = c.steps.map(() => true);
    this.hintLevels = c.steps.map(() => 0);
    this.f = {
      knifeFixed: false, drains: { R: false, L: false }, checklist: false, checklistBeforeIncision: false, bloodOrdered: false, antibiotic: false,
      warming: false, prepWide: null, incision: false, peritoneumOpen: false, suctioned: false, packed: [],
      packedEver: [], paused: false, falciformClamped: false, falciformDivided: false, retractor: false,
      capsuleTear: false, handCompression: false, pringle: false, knifeOut: false, knifeEarly: false,
      coagulated: false, sutured: false, liverPacked: false, balloon: false, inspected: [], secondaryFound: false,
      secondaryRepaired: false, secFound: [], secRepaired: [], decision: null, damageIndicatedAtDecision: false, counted: false, drain: false,
      fasciaClosed: false, skinClosed: false, tempClosed: false, assistant: null, table: ['hands'],
    };
    this.log('info', `Atvejis: ${c.title.lt}. ${c.story.lt}`);
  }

  // ---------- Laikas ----------

  tick(dt: number): void {
    if (this.phase === 'ended') return;
    this.acc += dt;
    while (this.acc >= PHYSIO_DT - 1e-9 && (this.phase as Phase) !== 'ended') {
      this.acc -= PHYSIO_DT;
      this.stepOnce();
    }
  }

  protected stepOnce(): void {
    this.time += PHYSIO_DT;
    if (this.phase === 'prep' && this.time >= this.c.prepSeconds) this.beginOp();
    if (this.phase === 'op') this.opTime = this.time - this.opStart;
    if (this.busy && this.time >= this.busy.until - 1e-9) {
      const b = this.busy;
      this.busy = null;
      if (!b.fetch) {
        this.use(b.tool, b.target, b.extent);
        this.updateSteps();
      }
    }
    if (this.f.assistant === 'suction' && this.f.peritoneumOpen) {
      this.lastSuction = this.time;
      this.f.suctioned = true;
    }
    const base = this.baseBleed();
    const PG = this.c.physiologyGame;
    if (this.phase === 'op') {
      // Narkozė plečia kraujagysles: be perpylimo AKS krinta, perpilant grįžta
      const rate = PG.anesthesiaSbpDrop / (PG.anesthesiaDropMinutes * 60);
      this.anesthesiaDrop = this.f.paused && this.physio.v.bloodUnitsLeft > 0
        ? Math.max(0, this.anesthesiaDrop - rate * 2 * PHYSIO_DT)
        : Math.min(PG.anesthesiaSbpDrop, this.anesthesiaDrop + rate * PHYSIO_DT);
    }
    this.physio.step(PHYSIO_DT, {
      sbpOffset: this.anesthesiaDrop + this.extraSbpDrop(),
      baseBleedMlMin: base,
      abdomenOpen: this.f.peritoneumOpen && !this.f.tempClosed && !this.f.skinClosed,
      warming: this.f.warming,
      transfusing: this.f.paused,
      ventilated: this.phase === 'op',
    });
    if (this.bleedControlledAt === null && this.f.knifeOut && this.physio.v.bleedMlMin <= 10) {
      this.bleedControlledAt = this.opTime;
      this.log('info', 'Kraujavimas sustabdytas (≤ 10 ml/min).');
    }
    this.shockSeconds = this.physio.v.sbp < PG.shockDeathSbp ? this.shockSeconds + PHYSIO_DT : 0;
    if (!this.physio.v.dead && this.shockSeconds >= PG.shockDeathSeconds) {
      this.physio.v.dead = true;
      this.physio.v.deathReason = `Hemoraginis šokas: AKS žemiau ${PG.shockDeathSbp} ilgiau nei ${PG.shockDeathSeconds} s`;
    }
    if (this.physio.v.dead) {
      this.finish({ survived: false, closed: false, reason: this.physio.v.deathReason ?? 'Pacientas mirė' });
      return;
    }
    if (this.phase === 'op' && this.opTime >= this.c.operationSeconds) {
      this.finish({ survived: true, closed: false, reason: 'Baigėsi operacijos laikas (pacientas gyvas, bet pilvas neuždarytas)' });
    }
  }

  protected beginOp(): void {
    if (this.phase !== 'prep') return;
    this.phase = 'op';
    this.opStart = this.time;
    this.log('info', 'Pasiruošimas baigtas. Operacija prasideda: pacientas užmigdytas ir ventiliuojamas.');
  }

  /** Kraujavimas be krešėjimo įtakos, ml/min. Reikšmės iš atvejo failo (žaidimo parametrai). */
  baseBleed(opts: { releaseHands?: boolean } = {}): number {
    const B = this.c.bleeding;
    const f = this.f;
    let r: number;
    if (!f.knifeOut) {
      r = B.knifeIn;
      if (f.liverPacked) r = Math.min(r, B.packed);
    } else {
      r = B.knifeOutNothing;
      // Be Pringle vien rankų spaudimo nebeužtenka (kraujas teka per vartų veną ir arteriją)
      if (f.handCompression && !opts.releaseHands) r = Math.min(r, f.pringle ? B.handCompression : B.handOnlyAfterKnife);
      if (f.pringle && !opts.releaseHands) r = Math.min(r, B.pringle);
      if (f.liverPacked) r = Math.min(r, B.packed);
      if (f.balloon) r = Math.min(r, B.balloon);
      if (f.sutured) r = Math.min(r, B.ligated);
      if (f.coagulated) r *= B.coagulationFactor;
    }
    if (f.capsuleTear && !f.sutured) r += B.capsuleTear;
    r += B.secondaryInjury * this.secs().filter((t) => !f.secRepaired.includes(t)).length;
    return r;
  }

  /** Kur vyksta operacija (krūtinės atvejis perrašo). */
  region(): 'abdomen' | 'chest' | 'thigh' | 'head' {
    return 'abdomen';
  }

  /** Papildomas AKS kritimas (pvz., širdies tamponada); poklasiai perrašo. */
  protected extraSbpDrop(): number {
    return 0;
  }

  /** Papildomi pažeisti organai (vienas iš variantų arba keli iš durtinės žaizdos). */
  secs(): TargetId[] {
    const v = this.variant;
    return (v.secondaries ?? (v.secondary ? [v.secondary] : [])) as TargetId[];
  }
  /** Ar visi papildomi sužalojimai susiūti. */
  allSecRepaired(): boolean {
    return this.secs().every((t) => this.f.secRepaired.includes(t));
  }
  protected syncSec(): void {
    this.f.secondaryFound = this.f.secFound.length > 0;
    this.f.secondaryRepaired = this.allSecRepaired();
  }

  /** Žalos kontrolė indikuotina: šaltis, rūgštėjimas, blogas krešėjimas arba žarnų turinio tarša (Vanderbilt). */
  damageIndicated(): boolean {
    const v = this.physio.v;
    return v.temp < 35 || v.ph < 7.2 || v.coag > 1.5 || (!!this.variant.contamination && this.f.secondaryFound);
  }

  // ---------- Veiksmai ----------

  apply(a: Action): ActionResult {
    if (this.phase === 'ended') return this.no('Partija baigta.');
    let r: ActionResult;
    switch (a.t) {
      case 'prep': r = this.prep(a.id); break;
      case 'begin':
        if (this.phase !== 'prep') return this.no('Operacija jau vyksta.');
        this.beginOp();
        r = this.yes('Operacija pradėta anksčiau.');
        break;
      case 'use': r = this.startUse(a.tool, a.target, a.extent); break;
      case 'pause': r = this.pause(); break;
      case 'decide': r = this.decide(a.choice); break;
      case 'count': r = this.count(); break;
      case 'drain': r = this.drain(); break;
      case 'tempClose': r = this.tempClose(); break;
      case 'hint': r = this.hint(); break;
      case 'assist': r = this.assist(a.tool); break;
      case 'table': r = this.tableAct(a.tool, a.on); break;
      default: r = this.no('Šiame atvejyje tokio veiksmo nėra.');
    }
    this.updateSteps();
    return r;
  }

  protected prep(id: PrepId): ActionResult {
    const f = this.f;
    switch (id) {
      case 'fixKnife':
        if (f.knifeOut) return this.no('Peilis jau ištrauktas.');
        if (f.knifeFixed) return this.no('Peilis jau įtvirtintas.');
        f.knifeFixed = true;
        return this.yes('Peilis įtvirtintas tvarsčiais.');
      case 'checklist':
        if (f.checklist) return this.no('Patikra jau atlikta.');
        f.checklist = true;
        f.checklistBeforeIncision = !f.incision;
        return this.yes('Saugos patikra atlikta: tapatybė, procedūra, alergijos, kraujo netekimo rizika.');
      case 'orderBlood':
        if (f.bloodOrdered) return this.no('Kraujas jau užsakytas.');
        f.bloodOrdered = true;
        this.physio.orderBlood(this.c.bloodUnits);
        return this.yes(`Užsakyta ${this.c.bloodUnits} kraujo vienetų.`);
      case 'antibiotic':
        if (f.antibiotic) return this.no('Antibiotikas jau suleistas.');
        f.antibiotic = true;
        return this.yes('Suleistas profilaktinis antibiotikas.');
      case 'warming':
        if (f.warming) return this.no('Šildymas jau įjungtas.');
        f.warming = true;
        return this.yes('Įjungta šildymo antklodė ir kraujo šildytuvas.');
      case 'tqCheck':
        return this.no('Turniketo šiame atvejyje nėra.');
      case 'headPos':
      case 'repeatCT':
        return this.no('Šiame atvejyje tokio veiksmo nėra.');
      case 'prepWide':
      case 'prepNarrow':
        if (f.incision) return this.no('Laukas jau paruoštas, pjūvis padarytas.');
        if (f.prepWide !== null) return this.no('Laukas jau paruoštas.');
        f.prepWide = id === 'prepWide';
        return this.yes(f.prepWide ? 'Oda paruošta nuo smakro iki kelių, peilis paliktas lauke.' : 'Paruoštas tik pilvas.');
    }
  }

  /** Patikrina veiksmą; jei jis trunka, rezultatas įsigalios pabaigoje. */
  protected startUse(tool: ToolId, target: TargetId, extent = 1): ActionResult {
    if (this.busy) {
      return this.no(`Dar vyksta: ${this.busy.label} (liko ${Math.ceil(this.busy.until - this.time)} s).`);
    }
    if (this.phase === 'op' && !this.f.table.includes(tool)) {
      // Instrumento nėra ant stalo: slaugytoja atneša, tuo metu dirbti negalima
      this.f.table.push(tool);
      this.busy = { label: `Slaugytoja atneša: ${TOOL_BY_ID[tool].lt}`, until: this.time + FETCH_S, total: FETCH_S, tool, target, extent, fetch: true };
      this.log('error', `${TOOL_BY_ID[tool].lt} nebuvo ant stalo: slaugytoja atneša (${FETCH_S} s).`);
      return { ok: false, msg: `${TOOL_BY_ID[tool].lt} nėra ant stalo – slaugytoja atneša per ${FETCH_S} s.` };
    }
    const d0 = durationOf(tool, target);
    const d = d0 > 0 ? d0 + this.patientExtra(tool, target) : d0;
    if (d <= 0 || this.phase !== 'op') return this.use(tool, target, extent);
    // Bandomasis vykdymas kopijoje: ar veiksmas tinkamas (klaidos ir baudos įsigalioja iškart)
    const probe = this.dryRun(tool, target, extent);
    if (!probe.ok) return this.use(tool, target, extent);
    const T = TARGET_BY_ID[target];
    const label = `${TOOL_BY_ID[tool].lt}: ${T.lt}`;
    this.busy = { label, until: this.time + d, total: d, tool, target, extent };
    return { ok: true, msg: `${label} – ${d} s…` };
  }

  /** Atlieka veiksmą su būsenos kopija ir grąžina, ar jis būtų sėkmingas (būsena nekeičiama). */
  /** T25.5: storas riebalų sluoksnis – pjūvis ilgesnis; sąaugos – pilvaplėvę atverti ilgiau. */
  protected patientExtra(tool: ToolId, target: TargetId): number {
    if (tool === 'scalpel' && target === 'skin') return Math.max(0, Math.round((this.patient.fatMm - 20) / 10));
    if (tool === 'scissors' && target === 'peritoneum' && this.patient.adhesions) return 8;
    return 0;
  }

  protected dryRun(tool: ToolId, target: TargetId, extent: number): ActionResult {
    const saved = {
      f: structuredClone(this.f),
      events: this.events.length,
      deductions: this.deductions.length,
      wrongUses: this.wrongUses,
      wasted: this.wasted,
      lastSuction: this.lastSuction,
      incisionExtent: this.incisionExtent,
      phase: this.phase,
      outcome: this.outcome,
      stepAt: [...this.stepAt],
      stepInOrder: [...this.stepInOrder],
    };
    this.dry = true;
    const savedLost = this.physio.v.lostMl;
    let r: ActionResult;
    try {
      r = this.use(tool, target, extent);
    } finally {
      this.dry = false;
      this.physio.v.lostMl = savedLost;
    }
    saved.stepAt.forEach((v, i) => (this.stepAt[i] = v));
    saved.stepInOrder.forEach((v, i) => (this.stepInOrder[i] = v));
    Object.assign(this.f, saved.f);
    this.events.length = saved.events;
    this.deductions.length = saved.deductions;
    this.wrongUses = saved.wrongUses;
    this.wasted = saved.wasted;
    this.lastSuction = saved.lastSuction;
    this.incisionExtent = saved.incisionExtent;
    this.phase = saved.phase;
    this.outcome = saved.outcome;
    this.finalScore = null;
    return r;
  }

  protected use(tool: ToolId, target: TargetId, extent = 1): ActionResult {
    const f = this.f;
    const T = TARGET_BY_ID[target];
    const tool_ = TOOL_BY_ID[tool];
    if (this.phase === 'prep' && !(tool === 'hands' && target === 'knife')) {
      return this.no('Pirmiausia baikite pasiruošimą arba spauskite „Pradėti operaciją“.');
    }
    if (T.inside && !f.peritoneumOpen) return this.no(`${T.lt}: dar nepasiekiama, pilvaplėvė neatverta.`);
    if ((target === 'peritoneum' || target === 'fascia') && !f.incision) return this.no('Pirma reikia odos pjūvio.');
    // Pleuros drenas: plaučio ar vidinės krūtinės arterijos sužalojimui (pilvo atveju – per diafragmą)
    if (tool === 'tube' && (target === 'drainR' || target === 'drainL') && this.phase === 'op') {
      const side = target === 'drainR' ? 'R' : 'L';
      if (f.drains[side]) return this.waste('Drenas jau įstatytas.');
      if (!this.dry) f.drains[side] = true;
      const treat = this.secs().filter((t) => CHEST_ORGANS.includes(t) && this.stab && chestSide(this.stab, t) === side);
      if (!treat.length) {
        this.deduct('penalty', 3, 'Pleuros drenas įstatytas ne sužalotoje pusėje');
        return this.err('Drenas įstatytas, bet ne toje pusėje (−3).', 3);
      }
      if (!this.dry) {
        for (const t of treat) {
          if (!f.secFound.includes(t)) f.secFound.push(t);
          if (!f.secRepaired.includes(t)) f.secRepaired.push(t);
        }
        this.syncSec();
      }
      return this.yes(`Pleuros drenas įstatytas ${side === 'R' ? 'dešinėje' : 'kairėje'}: išteka kraujas.`);
    }
    if (tool === 'needle' && CHEST_ORGANS.includes(target) && this.secs().includes(target) && this.region() === 'abdomen') {
      return this.no(`${T.lt}: pilvo pusėje nepasiekiamas – pleuros drenas sužalotoje pusėje.`);
    }
    // Papildomo sužalojimo siuvimas (bet kuriame organe, kurį pasiekė peilis)
    if (tool === 'needle' && this.secs().includes(target) && this.phase === 'op') {
      if (!f.secFound.includes(target)) return this.waste(`${T.lt}: žaizda dar nerasta – pirma apžiūrėkite.`);
      if (f.secRepaired.includes(target)) return this.waste('Jau susiūta.');
      f.secRepaired.push(target);
      this.syncSec();
      return this.yes(`${T.lt}: žaizda susiūta.`);
    }

    if (!tool_.allowed.includes(target)) {
      const sharp: ToolId[] = ['scalpel', 'scissors', 'kelly', 'cautery', 'needle', 'stapler', 'vascular'];
      if (T.damage > 0 && sharp.includes(tool)) {
        this.deduct('penalty', T.damage, `Sužalota sveika struktūra: ${T.lt} (${tool_.lt})`);
        this.wrongUses++;
        this.deduct('instruments', 1, `Netinkamas instrumentas: ${tool_.lt} ant „${T.lt}“`);
        return this.err(`${tool_.lt} sužalojo struktūrą: ${T.lt} (−${T.damage}).`, T.damage);
      }
      if (target === 'peritoneum' && tool === 'scalpel' && !f.peritoneumOpen) {
        f.peritoneumOpen = true;
        this.deduct('penalty', 5, 'Pilvaplėvė atverta skalpeliu: pažeista žarna');
        this.wrongUses++;
        this.deduct('instruments', 1, 'Netinkamas instrumentas: skalpelis pilvaplėvei atverti');
        return this.err('Pilvaplėvė atverta skalpeliu – pažeista žarna (−5).', 5);
      }
      this.wrongUses++;
      this.deduct('instruments', 1, `Netinkamas instrumentas: ${tool_.lt} ant „${T.lt}“`);
      return this.err(`${tool_.lt} netinka šiai vietai: ${T.lt} (−1).`, 1);
    }

    switch (`${tool}@${target}`) {
      case 'scalpel@skin':
        if (f.incision) return this.waste('Pjūvis jau padarytas.');
        f.incision = true;
        this.incisionExtent = Math.max(0, Math.min(1, extent));
        if (this.incisionExtent < 0.8) {
          this.deduct('technique', 3, `Per mažas pjūvis (${Math.round(this.incisionExtent * 100)} % linijos): blogai matyti`, 'Vanderbilt');
          return this.err(`Pjūvis per mažas (${Math.round(this.incisionExtent * 100)} % linijos): blogai matyti (−3).`, 3);
        }
        return this.yes(this.region() === 'chest' ? 'Vidurinis pjūvis nuo jungo duobės iki krūtinkaulio ataugos, peilis aplenktas.' : 'Vidurinis pjūvis nuo krūtinkaulio ataugos iki gaktos, peilis aplenktas.');
      case 'scissors@peritoneum':
        if (f.peritoneumOpen) return this.waste('Pilvaplėvė jau atverta.');
        f.peritoneumOpen = true;
        return this.yes('Pilvaplėvė atsargiai atverta. Pilve daug kraujo.');
      case 'scissors@falciform':
        if (f.falciformDivided) return this.waste('Raištis jau perkirptas.');
        f.falciformDivided = true;
        if (!f.falciformClamped) {
          this.deduct('penalty', 3, 'Perkirptas nesuspaustas pjautuvinis raištis');
          return this.err('Raištis perkirptas nesuspaustas ir kraujuoja (−3).', 3);
        }
        return this.yes('Pjautuvinis raištis perkirptas.');
      case 'kelly@falciform':
      case 'needle@falciform':
        if (f.falciformClamped) return this.waste('Raištis jau suspaustas.');
        f.falciformClamped = true;
        return this.yes('Pjautuvinis raištis suspaustas ir perrištas.');
      case 'vascular@hepatoduodenal':
        if (f.pringle) return this.waste('Pringle jau užspaustas.');
        f.pringle = true;
        return this.yes('Pringle manevras: užspaustas kepenų ir dvylikapirštės raištis.');
      case 'cautery@liver':
        if (!f.knifeOut) return this.waste('Peilis dar kepenyse.');
        if (f.coagulated) return this.waste('Paviršius jau koaguliuotas.');
        f.coagulated = true;
        return this.yes('Kepenų paviršius koaguliuotas.');
      case 'cautery@skin':
      case 'cautery@fascia':
      case 'cautery@peritoneum':
        return this.yes('Smulkus kraujavimas sustabdytas.');
      case 'suction@abdomen':
      case 'suction@liver':
      case 'suction@pelvis':
      case 'suction@quad_RUQ':
      case 'suction@quad_LUQ':
      case 'suction@quad_RLQ':
      case 'suction@quad_LLQ':
        this.lastSuction = this.time;
        if (!f.suctioned) {
          f.suctioned = true;
          return this.yes('Kraujas išsiurbtas, matomumas geras.');
        }
        return this.yes('Išsiurbta, laukas švarus.');
      case 'sponges@liver':
        if (!f.knifeOut) return this.waste('Peilis dar kepenyse.');
        if (f.liverPacked) return this.waste('Kepenys jau tamponuotos.');
        f.liverPacked = true;
        return this.yes('Kepenys tamponuotos servetėlėmis.');
      case 'retractor@abdomen':
        if (f.retractor) return this.waste('Skėtiklis jau įstatytas.');
        f.retractor = true;
        if (!f.falciformDivided) {
          f.capsuleTear = true;
          this.deduct('penalty', 5, 'Skėtiklis įstatytas neperkirpus raiščio: plyšo kepenų kapsulė');
          return this.err('Traukiant kepenis plyšo jų kapsulė (−5).', 5);
        }
        return this.yes('Balfour skėtiklis įstatytas.');
      case 'needle@liver': {
        if (!f.knifeOut) return this.waste('Peilis dar kepenyse.');
        if (f.sutured) return this.waste('Jau susiūta.');
        const blind = this.physio.v.bleedMlMin > 150 && this.time - this.lastSuction > 20;
        f.sutured = true;
        if (blind) {
          this.deduct('penalty', 5, 'Aklos gilios siūlės kraujo pilname lauke pažeidė tulžies latakus');
          return this.err('Siūta aklai kraujo pilname lauke – pažeisti latakai (−5).', 5);
        }
        return this.yes('Kraujagyslės perrištos, žaizda susiūta.');
      }
      case 'needle@fascia':
        if (!f.decision) return this.no('Pirma nuspręskite: galutinis sutvarkymas ar žalos kontrolė.');
        if (f.decision === 'damage') return this.no('Pasirinkta žalos kontrolė: naudokite laikiną uždarymą.');
        if (f.fasciaClosed) return this.waste('Fascija jau susiūta.');
        f.fasciaClosed = true;
        return this.yes('Fascija susiūta.');
      case 'needle@gallbladder':
      case 'needle@duodenum':
        return this.waste(`${T.lt}: žaizdos nėra, siūti nereikia.`);
      case 'stapler@skin':
        if (!f.fasciaClosed) return this.no('Pirma susiūkite fasciją.');
        if (f.skinClosed) return this.waste('Oda jau uždaryta.');
        f.skinClosed = true;
        this.updateSteps();
        this.tryCloseEnd();
        return this.yes('Oda uždaryta segikliu.');
      case 'balloon@liver':
        if (!f.knifeOut) return this.waste('Peilis dar kepenyse.');
        if (f.balloon) return this.waste('Balionas jau įvestas.');
        f.balloon = true;
        return this.yes('Balioninis kateteris įvestas į žaizdos kanalą ir išpūstas.');
      case 'hands@liver':
        if (f.handCompression) return this.waste('Kepenys jau suspaustos.');
        f.handCompression = true;
        return this.yes('Kepenys suspaustos rankomis.');
      case 'hands@knife':
        if (f.knifeOut) return this.waste('Peilis jau ištrauktas.');
        f.knifeOut = true;
        // Staigus kraujavimas iš kanalo: be paruošto Pringle – didelis
        if (!this.dry) this.physio.burst(f.pringle ? this.c.bleeding.burstWithPringleMl : this.c.bleeding.burstNoPringleMl);
        if (!f.pringle && !this.dry) this.log('error', `Peilis ištrauktas be Pringle: staigiai netekta ~${this.c.bleeding.burstNoPringleMl} ml kraujo.`);
        if (!f.peritoneumOpen) {
          f.knifeEarly = true;
          this.deduct('penalty', 15, 'Peilis ištrauktas prieš atveriant pilvą');
          return this.err('Peilis ištrauktas prieš atveriant pilvą: staigus kraujavimas (−15).', 15);
        }
        return this.yes('Peilis ištrauktas matant jo kelią.');
      case 'hands@abdomen':
        return this.waste('Pilvas apčiuopiamas.');
      default:
        break;
    }
    // Pincetas
    if (tool === 'forceps') {
      if (INSPECT.includes(target) || this.secs().includes(target)) {
        if (f.inspected.includes(target)) return this.waste(`${T.lt} jau apžiūrėta.`);
        f.inspected.push(target);
        if (this.secs().includes(target)) {
          f.secFound.push(target);
          this.syncSec();
          return this.yes(`${T.lt}: RASTA ŽAIZDA. Ją reikia susiūti.`);
        }
        return this.yes(`${T.lt}: sveika.`);
      }
      if (QUADRANTS.includes(target)) {
        if (!f.packed.includes(target)) return this.waste(`${T.lt}: servetėlių nėra.`);
        f.packed = f.packed.filter((q) => q !== target);
        return this.yes(`${T.lt}: servetėlė išimta.`);
      }
      if (target === 'liver' && f.liverPacked) {
        f.liverPacked = false;
        return this.yes('Servetėlės nuo kepenų išimtos.');
      }
      return this.waste('Audinys palaikytas pincetu.');
    }
    if (tool === 'sponges' && QUADRANTS.includes(target)) {
      if (f.packed.includes(target)) return this.waste(`${T.lt} jau tamponuotas.`);
      f.packed.push(target);
      if (!f.packedEver.includes(target)) f.packedEver.push(target);
      return this.yes(`${T.lt} tamponuotas.`);
    }
    return this.waste('Nieko nepakito.');
  }

  protected tableAct(tool: ToolId | 'set', on: boolean): ActionResult {
    if (this.phase !== 'prep') return this.no('Stalas ruošiamas pasiruošimo metu; operacijos metu instrumentą atneša slaugytoja.');
    const t = this.f.table;
    if (tool === 'set') {
      for (const x of TOOLS) if (!t.includes(x.id)) t.push(x.id);
      return this.yes(`Ant stalo padėtas standartinis rinkinys (${TOOLS.length - 1} instrumentai).`);
    }
    if (on && !t.includes(tool)) t.push(tool);
    if (!on) this.f.table = t.filter((x) => x !== tool);
    return { ok: true, msg: `${TOOL_BY_ID[tool].lt}: ${on ? 'ant stalo' : 'nuimta'}` };
  }

  protected assist(tool: ToolId | null): ActionResult {
    if (this.phase !== 'op') return this.no('Asistentas padeda tik operacijos metu.');
    if (tool === null) {
      if (this.f.assistant === 'hands') this.f.handCompression = false;
      this.f.assistant = null;
      return this.yes('Asistentas atidavė instrumentą.');
    }
    if (tool !== 'suction' && tool !== 'hands' && tool !== 'retractor') {
      return this.no(`Asistentas gali laikyti siurbtuką arba spausti kepenis; ${TOOL_BY_ID[tool].lt} lieka jums.`);
    }
    if (tool === 'hands') {
      if (!this.f.peritoneumOpen) return this.no('Pilvas dar neatvertas.');
      this.f.handCompression = true;
    }
    this.f.assistant = tool;
    return this.yes(tool === 'suction' ? 'Asistentas nuolat siurbia kraują.' : tool === 'hands' ? 'Asistentas spaudžia kepenis.' : 'Asistentas laiko skėtiklį.');
  }

  protected pause(): ActionResult {
    if (this.phase !== 'op') return this.no('Operacija dar neprasidėjo.');
    if (this.f.paused) return this.no('Kraujas jau perpilamas.');
    if (!this.f.bloodOrdered) return this.no('Kraujas neužsakytas: pirmiausia užsakykite kraują.');
    this.f.paused = true;
    return this.yes('Pauzė: anesteziologas perpila kraują per šildytuvą.');
  }

  protected decide(choice: 'definitive' | 'damage'): ActionResult {
    if (this.busy) return this.no(`Palaukite, kol baigsis: ${this.busy.label}.`);
    if (!this.f.peritoneumOpen) return this.no('Dar per anksti spręsti.');
    if (this.f.decision) return this.no('Sprendimas jau priimtas.');
    this.f.decision = choice;
    this.f.damageIndicatedAtDecision = this.damageIndicated();
    if (choice === 'definitive' && this.f.damageIndicatedAtDecision) {
      return this.err('Pasirinktas galutinis sutvarkymas, nors pacientas šąla, rūgštėja ar yra tarša.', 0);
    }
    return this.yes(choice === 'damage' ? 'Pasirinkta žalos kontrolė.' : 'Pasirinktas galutinis sutvarkymas.');
  }

  protected count(): ActionResult {
    if (this.busy) return this.no(`Palaukite, kol baigsis: ${this.busy.label}.`);
    if (!this.f.peritoneumOpen) return this.no('Pilvas dar neatvertas.');
    this.f.counted = true;
    const inside = this.f.packed.length + (this.f.liverPacked ? 1 : 0);
    return this.yes(
      `Suskaičiuota: pilve ${inside} servetėlių paketai (kvadrantuose ${this.f.packed.length}` +
        (this.f.liverPacked ? ', ant kepenų 1' : '') + '). Adatos ir instrumentai sutampa.',
    );
  }

  protected drain(): ActionResult {
    if (this.busy) return this.no(`Palaukite, kol baigsis: ${this.busy.label}.`);
    if (!this.f.peritoneumOpen) return this.no('Pilvas dar neatvertas.');
    if (this.f.decision !== 'definitive') return this.no('Drenas statomas galutinio sutvarkymo metu.');
    if (this.f.drain) return this.no('Drenas jau įstatytas.');
    this.f.drain = true;
    return this.yes('Įstatytas drenas prie kepenų.');
  }

  protected tempClose(): ActionResult {
    if (this.busy) return this.no(`Palaukite, kol baigsis: ${this.busy.label}.`);
    if (!this.f.peritoneumOpen) return this.no('Pilvas dar neatvertas.');
    if (this.f.decision !== 'damage') return this.no('Laikinas uždarymas skirtas žalos kontrolei.');
    if (this.f.tempClosed) return this.no('Jau uždaryta.');
    this.f.tempClosed = true;
    this.updateSteps();
    this.tryCloseEnd();
    return this.yes('Pilvas laikinai uždarytas neigiamo slėgio tvarsčiu.');
  }

  protected hint(): ActionResult {
    const idx = this.stepAt.findIndex((x) => x === null);
    if (idx < 0) return this.no('Visi žingsniai atlikti.');
    const lvl = this.hintLevels[idx]!;
    if (lvl >= 3) return this.no('Šiam žingsniui jau parodyti visi patarimai.');
    this.hintLevels[idx] = lvl + 1;
    this.hintsUsed++;
    const s = this.c.steps[idx]!;
    const BTN: Record<string, string> = {
      'prep:fixKnife': '„Įtvirtinti peilį“', 'prep:checklist': '„Saugos patikra“', 'prep:orderBlood': '„Užsakyti kraują“',
      'prep:antibiotic': '„Antibiotikas“', 'prep:warming': '„Šildymas“', 'prep:prepWide': '„Paruošti lauką plačiai“',
      'act:pause': '„Pauzė: perpilti kraują“', 'act:decide': 'sprendimo mygtukai', 'act:count': '„Skaičiuoti“',
      'act:drain': '„Įstatyti dreną“', 'act:tempClose': '„Laikinas uždarymas“',
    };
    const where = s.hint.where.map((w) => (Object.hasOwn(TARGET_BY_ID, w) ? TARGET_BY_ID[w as TargetId].lt : BTN[w] ?? w));
    const text = lvl === 0 ? s.hint.what : lvl === 1 ? s.hint.with : `Vieta paryškinta: ${where.join(', ')}`;
    this.deduct('penalty', 2, `Patarimas (${lvl + 1} lygis), ${s.n} žingsnis`);
    this.log('hint', `Patarimas ${s.n}.${lvl + 1}: ${text}`, 2);
    return { ok: true, msg: text };
  }

  // ---------- Žingsniai ----------

  protected stepCondition(n: number): boolean {
    const f = this.f;
    switch (n) {
      case 1: return f.knifeFixed;
      case 2: return f.checklist && f.bloodOrdered && f.antibiotic && f.warming;
      case 3: return f.prepWide === true;
      case 4: return f.incision;
      case 5: return f.peritoneumOpen && f.suctioned;
      case 6: return f.packedEver.length === QUADRANTS.length;
      case 7: return f.paused;
      case 8: return f.falciformDivided && f.retractor;
      case 9: return f.handCompression && f.pringle;
      case 10: return f.knifeOut;
      case 11: return f.knifeOut && (f.sutured || f.liverPacked || f.balloon);
      case 12: return INSPECT.every((o) => f.inspected.includes(o)) && this.allSecRepaired();
      case 13: return f.decision !== null;
      case 14: return f.counted;
      case 15: return f.tempClosed || (f.drain && f.fasciaClosed && f.skinClosed);
      default: return false;
    }
  }

  protected updateSteps(): void {
    for (let i = 0; i < this.c.steps.length; i++) {
      if (this.stepAt[i] !== null) continue;
      if (!this.stepCondition(i + 1)) continue;
      this.stepAt[i] = this.time;
      const n = i + 1;
      // Žurnale žymima tik tai, kas jau aišku: žingsnis atliktas po to, prieš kurį turėjo būti
      const inOrder = this.beforeOf(n).every((k) => this.stepAt[k - 1] === null || this.stepAt[k - 1] === this.time);
      this.stepInOrder[i] = inOrder;
      const s = this.c.steps[i]!;
      this.log('step', `${s.n}. ${s.lt}${inOrder ? '' : ' (ne eilės tvarka)'}`);
    }
  }

  /**
   * Galutinė eilės tvarka: būtina sąlyga pažeista tik tada, kai ji atlikta VĖLIAU; visai praleista sąlyga
   * kitų žingsnių negadina (praleistas žingsnis praranda tik savo taškus).
   */
  orderOk(i: number): boolean {
    const t = this.stepAt[i];
    if (t === null || t === undefined) return true;
    const n = i + 1;
    const pre = this.prereqOf(n).every((k) => {
      const tk = this.stepAt[k - 1];
      return tk === null || tk === undefined || tk <= t;
    });
    const before = this.beforeOf(n).every((k) => {
      const tk = this.stepAt[k - 1];
      return tk === null || tk === undefined || tk >= t;
    });
    return pre && before;
  }

  /** Būtinos sąlygos ir „prieš“ ryšiai (atvejo poklasis gali pakeisti). */
  protected prereqOf(n: number): number[] {
    return PREREQ[n] ?? [];
  }
  protected beforeOf(n: number): number[] {
    return BEFORE[n] ?? [];
  }

  /** Žingsnis, kurį žaidėjas turėtų daryti dabar (pirmas neatliktas). */
  currentStep(): number {
    const i = this.stepAt.findIndex((x) => x === null);
    return i < 0 ? this.c.steps.length + 1 : i + 1;
  }

  protected tryCloseEnd(): void {
    const f = this.f;
    const closed = f.tempClosed || (f.fasciaClosed && f.skinClosed);
    if (!closed) return;
    f.handCompression = false;
    f.pringle = false;
    // Paliktos servetėlės
    const leftQuadrant = f.packed.length;
    const leftLiver = f.liverPacked && f.decision !== 'damage';
    const unrecordedLiver = f.liverPacked && f.decision === 'damage' && !f.counted;
    if (leftQuadrant > 0 || leftLiver || unrecordedLiver) {
      this.deduct('penalty', 15, 'Paliktas neįrašytas tamponas pilve');
      this.log('error', 'Pilve paliktos neįrašytos servetėlės (−15).', 15);
    }
    if (f.decision === 'definitive' && f.damageIndicatedAtDecision) {
      this.deduct('penalty', 0, 'Sandariai užsiūtas ištinęs pilvas: padidėja jo slėgis');
    }
    const bleed = this.baseBleed({ releaseHands: true }) * this.physio.v.coag;
    let reason = '';
    if (bleed > 20) reason = `Uždaryta nesustabdžius kraujavimo (${bleed.toFixed(0)} ml/min): pacientas mirė po operacijos.`;
    else if (!this.allSecRepaired()) {
      const missed = this.secs().filter((t) => !f.secRepaired.includes(t));
      if (missed.every((t) => t === 'diaphragm')) {
        // Diafragmos žaizda nekraujuoja gausiai, bet gali neužgyti: ilgainiui pro ją į krūtinę patenka pilvo organai (BMJ 2007, PMC1790778)
        this.critical.push('Praleista diafragmos žaizda');
        this.deduct('penalty', 30, 'Praleista diafragmos žaizda: ji gali neužgyti, ilgainiui pro ją į krūtinę patenka pilvo organai (diafragmos išvarža)', 'Ahmad ir kt., BMJ 2007 (PMC1790778)');
        this.log('error', 'Praleista diafragmos žaizda (−30).', 30);
      } else reason = 'Praleista žaizda kitame organe: pacientas mirė po operacijos.';
    }
    else if (f.decision === 'definitive' && f.damageIndicatedAtDecision)
      reason = 'Ilga galutinė operacija šaltam, rūgštėjančiam pacientui: pacientas mirė.';
    else if (this.physio.v.sbp < this.c.physiologyGame.closeMinSbp)
      reason = `Uždaryta esant AKS ${this.physio.v.sbp.toFixed(0)}: nepakankamai perpilta kraujo, pacientas mirė po operacijos.`;
    if (reason) this.finish({ survived: false, closed: true, reason });
    else this.finish({ survived: true, closed: true, reason: 'Pacientas gyvas, žaizda uždaryta.' });
  }

  protected finish(o: Outcome): void {
    if (this.phase === 'ended') return;
    this.updateSteps();
    this.phase = 'ended';
    this.outcome = o;
    this.log('end', o.reason);
    this.finalScore = this.computeScore();
  }

  // ---------- Taškai ----------

  score(): ScoreResult {
    return this.finalScore ?? this.computeScore();
  }

  protected computeScore(): ScoreResult {
    const v = this.physio.v;
    const f = this.f;
    const ded: Deduction[] = [];
    const survived = this.outcome ? this.outcome.survived : !v.dead;

    // Būtini žingsniai (40)
    this.stepW = STEP_TOTAL / this.c.steps.length;
    let steps = 0;
    this.c.steps.forEach((s, i) => {
      if (this.stepAt[i] === null) {
        ded.push({ category: 'steps', points: this.stepW, reason: `Neatliktas ${s.n} žingsnis: ${s.lt}. ${s.error}`, source: s.source });
      } else if (!this.orderOk(i)) {
        steps += this.stepW / 2;
        ded.push({ category: 'steps', points: this.stepW / 2, reason: `${s.n} žingsnis atliktas ne eilės tvarka: ${s.lt}`, source: s.source });
      } else steps += this.stepW;
    });

    // Kraujavimo valdymas (20): 12 už netektą kiekį, 8 už laiką iki sustabdymo
    // T25.5: ribos sąžiningos pacientui – blogesnis krešėjimas leidžia daugiau netekti, riebalai ir sąaugos – ilgiau
    const cf = this.patient.coagFactor;
    const extraT = this.patientExtra('scalpel', 'skin') + this.patientExtra('scissors', 'peritoneum');
    const opLoss = v.lostMl - this.initialLossMl;
    const lossFree = Math.round(400 * Math.max(1, cf));
    const lossPart = 12 * clamp01(1 - (opLoss - lossFree) / (1600 * Math.max(1, cf)));
    if (lossPart < 12) ded.push({ category: 'bleeding', points: 12 - lossPart, reason: `Operacijos metu netekta ${opLoss.toFixed(0)} ml kraujo (be atskaitos iki ${lossFree} ml)` });
    let timePart = 0;
    if (this.bleedControlledAt !== null) {
      timePart = 8 * clamp01(1 - (this.bleedControlledAt - 240 - extraT) / 600);
      if (timePart < 8) ded.push({ category: 'bleeding', points: 8 - timePart, reason: `Kraujavimas sustabdytas tik po ${fmtTime(this.bleedControlledAt)} (be atskaitos iki ${fmtTime(240 + extraT)})` });
    } else ded.push({ category: 'bleeding', points: 8, reason: 'Kraujavimas nebuvo sustabdytas iki ≤ 10 ml/min' });
    const bleeding = lossPart + timePart;

    // Technika (15): judesių taupumas (OSATS)
    const techLoss = Math.min(8, this.wasted * 0.5);
    if (techLoss > 0) ded.push({ category: 'technique', points: techLoss, reason: `Nereikalingi judesiai: ${this.wasted} (po 0,5)`, source: 'OSATS' });
    let technique = 15 - techLoss;
    for (const d of this.deductions) {
      if (d.category === 'technique') {
        technique -= d.points;
        ded.push(d);
      }
    }
    if (f.capsuleTear || f.knifeEarly) {
      technique -= 3;
      ded.push({ category: 'technique', points: 3, reason: 'Audiniai netausoti: kepenų žaizda padidinta' });
    }
    technique = Math.max(0, technique);

    // Instrumentai (10)
    const instruments = Math.max(0, 10 - this.wrongUses);

    // Sauga (10)
    let safety = 0;
    if (f.checklist && f.checklistBeforeIncision) safety += 4;
    else ded.push({ category: 'safety', points: 4, reason: 'Saugos patikra neatlikta prieš pjūvį', source: 'PSO saugos patikra' });
    if (f.counted) safety += 4;
    else ded.push({ category: 'safety', points: 4, reason: 'Servetėlės ir instrumentai nesuskaičiuoti prieš uždarymą' });
    if (f.prepWide) safety += 2;
    else ded.push({ category: 'safety', points: 2, reason: 'Laukas paruoštas per siauras arba neparuoštas', source: 'Vanderbilt' });

    // Laikas (5): tik pacientui išgyvenus ir uždarius
    let time = 0;
    if (survived && this.outcome?.closed) {
      time = 5 * clamp01(1 - (this.opTime - 480 - extraT) / 420);
      if (time < 5) ded.push({ category: 'time', points: 5 - time, reason: `Operacijos trukmė ${fmtTime(this.opTime)} (be atskaitos iki ${fmtTime(480 + extraT)})` });
    } else ded.push({ category: 'time', points: 5, reason: 'Laiko taškai skiriami tik išgyvenus ir uždarius pilvą' });

    // Baudos
    let penalties = 0;
    let instrLeft = 10;
    for (const d of this.deductions) {
      if (d.category === 'penalty') {
        penalties += d.points;
        if (d.points > 0) ded.push(d);
      } else if (d.category === 'instruments' && instrLeft > 0) {
        ded.push({ ...d, points: Math.min(d.points, instrLeft) });
        instrLeft -= d.points;
      }
    }

    const parts = { steps, bleeding, technique, instruments, safety, time };
    const raw = steps + bleeding + technique + instruments + safety + time - penalties;
    let total = Math.max(0, Math.min(100, raw));
    if (!survived && total > 40) {
      ded.push({ category: 'penalty', points: total - 40, reason: 'Pacientas mirė: rezultatas ne didesnis kaip 40' });
      total = 40;
    }
    return {
      total: Math.round(total * 10) / 10,
      raw,
      parts,
      penalties,
      deductions: ded,
      survived,
      bloodLostMl: v.lostMl,
    };
  }

  // ---------- Pagalbinės ----------

  protected log(kind: GameEvent['kind'], text: string, points?: number): void {
    const e: GameEvent = { t: Math.round(this.time * 10) / 10, kind, text };
    if (points !== undefined) e.points = points;
    this.events.push(e);
  }

  protected deduct(category: Category, points: number, reason: string, source?: string): void {
    const d: Deduction = { category, points, reason };
    if (source) d.source = source;
    this.deductions.push(d);
  }

  protected yes(msg: string): ActionResult {
    this.log('info', msg);
    return { ok: true, msg };
  }

  protected no(msg: string): ActionResult {
    return { ok: false, msg };
  }

  protected err(msg: string, points: number): ActionResult {
    this.log('error', msg, points);
    return { ok: false, msg };
  }

  protected waste(msg: string): ActionResult {
    this.wasted++;
    return { ok: false, msg };
  }

  snapshot(eventsTail = 40): Snapshot {
    const idx = this.stepAt.findIndex((x) => x === null);
    return {
      phase: this.phase,
      time: this.time,
      prepLeft: Math.max(0, this.c.prepSeconds - this.time),
      opTime: this.opTime,
      opLeft: Math.max(0, this.c.operationSeconds - this.opTime),
      vitals: { ...this.physio.v },
      flags: structuredClone(this.f),
      variant: this.variant,
      stab: this.stab,
      patient: this.patient,
      initialLossMl: this.initialLossMl,
      caseId: this.c.id,
      region: this.region(),
      stepsDone: this.stepAt.filter((x) => x !== null).length,
      hintLevel: idx < 0 ? 0 : this.hintLevels[idx]!,
      hintStep: idx + 1,
      hintWhere: idx < 0 ? [] : [...(this.c.steps[idx]?.hint.where ?? [])],
      events: this.events.slice(-eventsTail),
      outcome: this.outcome,
      score: this.phase === 'ended' ? this.score() : null,
      damageIndicated: this.damageIndicated(),
      incisionExtent: this.incisionExtent,
      suctionAt: this.lastSuction,
      stepTimes: [...this.stepAt],
      stepOrder: this.stepAt.map((_, i) => this.orderOk(i)),
      busy: this.busy ? { label: this.busy.label, left: Math.max(0, this.busy.until - this.time), total: this.busy.total, tool: this.busy.tool } : null,
      arterial: this.f.knifeOut && !this.f.pringle && !this.f.sutured,
    };
  }
}

function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}

export function fmtTime(s: number): string {
  const m = Math.floor(s / 60);
  const ss = Math.floor(s % 60);
  return `${m}:${ss.toString().padStart(2, '0')}`;
}

/** Variantas iš durtinės žaizdos: pažeisti organai (be pagrindinio) – papildomi sužalojimai. */
const HOLLOW = ['stomach', 'bowel', 'duodenum'];
export function stabVariant(p: StabPoint, base: CaseVariant, main: string[] = ['liver']): CaseVariant {
  // Visi peilio kanalo organai (ir per diafragmą pažeistas plautis – jam pleuros drenas)
  const secs = p.hits.map((h) => h[0]).filter((t) => !main.includes(t));
  return {
    id: `stab-${p.i}`,
    lt: `Durtinė žaizda ${describeEntry(p)}${secs.length ? `; taip pat pažeista: ${secs.length}` : ''}`,
    secondary: secs[0] ?? null,
    secondaries: secs,
    contamination: secs.some((t) => HOLLOW.includes(t)) || !!base.contamination,
  };
}
