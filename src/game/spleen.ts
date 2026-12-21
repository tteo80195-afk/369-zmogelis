import { mulberry32 } from '../sim/rng';
import type { CaseData, CaseVariant } from './caseTypes';
import { Game, stabVariant, type Action, type ActionResult, type Outcome, type Snapshot } from './engine';
import type { StabPoint } from './stab';
import { TARGET_BY_ID, TOOL_BY_ID, type TargetId, type ToolId } from './data';
import type { MasterInfo, MasterScore, TriageId, WhyQuestion } from './master';

/**
 * T22. Meistro atvejis „Blužnis“ (traumos blužnies šalinimas).
 * Žingsniai ir jų tvarka – projekto žurnalo lentelė (WSES 2017, JOMI 299.9, Vanderbilt).
 * Kaip ir kepenų meistro atvejyje: be patarimų, diagnozė nežinoma, 6 variantai (tarp jų stabilus pacientas,
 * kuriam teisinga – neoperuoti), 2 nepranešamos komplikacijos, 3 klausimai „kodėl“, kritinė klaida = neišlaikyta.
 * Visi skaičiai – žaidimo parametrai (needs_review).
 */

export interface SpleenVariant extends CaseVariant {
  pancreas?: boolean;
  stable?: boolean;
}

export type SpleenComplication = 'tieSlip' | 'sgBleed' | 'lineStop';

export const SPLEEN_WHY: WhyQuestion[] = [
  {
    q: 'Kodėl nestabilų pacientą vežėte tiesiai į operacinę?',
    options: [
      'Kompiuterinė tomografija visada daroma pirma',
      'Nestabiliam pacientui su kraujavimu pilve rekomenduojama operacija, ne neoperacinis gydymas',
      'Kad nereikėtų perpilti kraujo',
    ],
    correct: 1,
    source: 'WSES 2017',
  },
  {
    q: 'Kodėl traumoje pirma atpalaiduojami raiščiai, o tik tada perrišami vartai?',
    options: [
      'Atpalaidavus raiščius blužnis patraukiama į žaizdą ir vartai pasiekiami matant',
      'Raiščiai kraujuoja labiau nei vartai',
      'Tvarka nesvarbi',
    ],
    correct: 0,
    source: 'JOMI 299.9',
  },
  {
    q: 'Kada skiepijama pašalinus blužnį?',
    options: [
      'Nereikia skiepyti',
      'Iškart operacinėje',
      'Pneumokoko, hemofilės ir meningokoko vakcinos ne anksčiau kaip po 14 dienų arba prieš išrašant, jei išrašoma anksčiau',
    ],
    correct: 2,
    source: 'WSES 2017',
  },
];

export const SPLEEN_PARAMS = { needs_review: true, tieSlipMlMin: 120, sgBleedMlMin: 50, sgUnligatedMlMin: 40, vesselInjuryMlMin: 1500 };

interface SpState {
  compressed: boolean;
  srDivided: boolean;
  scDivided: boolean;
  spDivided: boolean;
  sgClamped: boolean;
  sgLigated: boolean;
  pancreasFreed: boolean;
  hilumClamped: boolean;
  removed: boolean;
  bedDone: boolean;
  capsuleTear: boolean;
  pancreasInjured: boolean;
  stomachInjured: boolean;
}

interface Comp {
  id: SpleenComplication;
  delay: number;
  armedAt: number | null;
  at: number | null;
  handled: boolean;
}

const SHARP: ToolId[] = ['scalpel', 'scissors', 'kelly', 'cautery', 'needle', 'stapler', 'vascular'];
const BIG_VESSELS: TargetId[] = ['aorta', 'ivc'];
const SPLEEN_INSPECT: TargetId[] = ['stomach', 'bowel', 'diaphragm', 'kidneyL'];

export class SpleenGame extends Game {
  readonly sv: SpleenVariant;
  sp: SpState = {
    compressed: false, srDivided: false, scDivided: false, spDivided: false, sgClamped: false, sgLigated: false,
    pancreasFreed: false, hilumClamped: false, removed: false, bedDone: false, capsuleTear: false, pancreasInjured: false, stomachInjured: false,
  };
  triage: MasterInfo['triage'] = { look: false, fast: false, decided: null };
  findings: string[] = [];
  critical: string[] = [];
  decisions = 0;
  why: (number | null)[] = SPLEEN_WHY.map(() => null);
  comps: Comp[] = [];
  extraBleed = 0;
  private inexact = 0;
  private mDed: { points: number; reason: string; source?: string }[] = [];
  /** Stabilus pacientas teisingai gydomas neoperuojant. */
  nonOperative = false;

  readonly master: boolean;

  constructor(c: CaseData, seed: number, opts: { stab?: StabPoint; master?: boolean } = {}) {
    const rng = mulberry32((seed ^ 0x2c1b3c6d) >>> 0);
    const vs = c.variants as SpleenVariant[];
    let v: SpleenVariant = vs[Math.floor(rng() * vs.length)]!;
    if (opts.stab) {
      // Durtinė žaizda: pažeisti organai iš anatomijos; kasos uodega – blužnies atvejo logika
      const hits = opts.stab.hits.map((h) => h[0]);
      const sv = stabVariant(opts.stab, vs[0]!, ['spleen', 'pancreas']);
      v = { ...sv, pancreas: hits.includes('pancreas') };
    }
    const patient = v.stable ? { ...c.patient, hr: 92, sbp: 124, dbp: 78, rr: 18, initialLossMl: 400 } : c.patient;
    super({ ...c, variants: [v], patient }, seed, {});
    this.sv = v;
    this.master = opts.master ?? !opts.stab;
    if (!this.master) this.triage.decided = 'operate';
    (this as unknown as { stab: StabPoint | null }).stab = opts.stab ?? null;
    const all: SpleenComplication[] = ['tieSlip', 'sgBleed', 'lineStop'];
    const pick: SpleenComplication[] = [];
    while (pick.length < 2) {
      const id = all[Math.floor(rng() * all.length)]!;
      if (!pick.includes(id)) pick.push(id);
    }
    this.comps = pick.map((id) => ({ id, delay: id === 'lineStop' ? 40 + rng() * 60 : 15 + rng() * 35, armedAt: null, at: null, handled: false }));
    this.events.length = 0;
    this.log('info', 'Atvejis: vyras, 28 m., peilis įsmigęs kairėje viršutinėje pilvo dalyje. Daugiau nieko nežinoma.');
  }

  // ---------- Veiksmai ----------

  override apply(a: Action | { t: 'triage'; id: TriageId } | { t: 'why'; i: number; choice: number }): ActionResult {
    if (a.t === 'triage') return this.count1(this.doTriage(a.id));
    if (a.t === 'why') {
      if (this.phase !== 'ended') return this.no('Klausimai – po operacijos.');
      if (a.i < 0 || a.i >= SPLEEN_WHY.length || this.why[a.i] !== null) return this.no('Jau atsakyta.');
      this.why[a.i] = a.choice;
      return this.yes('Atsakymas įrašytas.');
    }
    if (this.master && a.t === 'hint') return this.no('Meistro lygyje patarimų nėra.');
    if (a.t === 'begin' && this.triage.decided !== 'operate') return this.no('Pirma įvertinkite pacientą ir nuspręskite.');
    if (a.t === 'decide') return this.no('Šiame atvejyje sprendimas priimamas pašalinus blužnį.');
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
    const v = this.physio.v;
    if (id === 'look') {
      if (t.look) return this.waste('Jau apžiūrėta.');
      t.look = true;
      this.findings.push(this.sv.stable
        ? `Apžiūra: peilis įsmigęs kairėje viršutinėje pilvo dalyje, pilvas minkštas. Oda šilta. Pulsas ${v.hr.toFixed(0)}, AKS ${v.sbp.toFixed(0)}/${v.dbp.toFixed(0)}.`
        : `Apžiūra: peilis įsmigęs kairėje viršutinėje pilvo dalyje, pilvas įtemptas. Oda blyški, šalta. Pulsas ${v.hr.toFixed(0)}, AKS ${v.sbp.toFixed(0)}/${v.dbp.toFixed(0)}.`);
      return this.yes('Apžiūrėta.');
    }
    if (id === 'fast') {
      if (t.fast) return this.waste('Ultragarsas jau atliktas.');
      t.fast = true;
      this.findings.push(this.sv.stable ? 'Ultragarsas: nedaug skysčio aplink blužnį.' : 'Ultragarsas: laisvas skystis tarp blužnies ir inksto, dubenyje.');
      return this.yes('Ultragarsas atliktas.');
    }
    t.decided = id;
    if (!t.look) this.mDed.push({ points: 4, reason: 'Nuspręsta neapžiūrėjus paciento' });
    if (!t.fast) this.mDed.push({ points: 3, reason: 'Nuspręsta be ultragarso (FAST)', source: 'JOMI 299.9' });
    if (this.sv.stable) {
      if (id === 'operate') {
        this.mDed.push({ points: 15, reason: 'Stabilus pacientas operuotas: pirma rekomenduojamas neoperacinis gydymas (KT, stebėjimas, galimybė embolizuoti)', source: 'WSES 2017' });
        this.log('info', 'Sprendimas: laparotomija.');
        return this.yes('Pacientas vežamas į operacinę.');
      }
      this.nonOperative = true;
      this.finish({
        survived: true,
        closed: false,
        reason: id === 'ct'
          ? 'Stabilus pacientas: kompiuterinė tomografija ir stebėjimas – neoperacinis gydymas (WSES 2017).'
          : 'Stabilus pacientas stebimas; prieš tai reikalinga kompiuterinė tomografija (WSES 2017).',
      });
      if (id === 'observe') this.mDed.push({ points: 10, reason: 'Stebėti be kompiuterinės tomografijos', source: 'WSES 2017' });
      return this.yes('Sprendimas priimtas.');
    }
    if (id === 'operate') {
      this.log('info', 'Sprendimas: skubi laparotomija.');
      return this.yes('Pacientas vežamas į operacinę.');
    }
    this.critical.push(id === 'ct' ? 'Nestabilus pacientas išvežtas į kompiuterinę tomografiją' : 'Nestabilus pacientas paliktas stebėti');
    this.physio.v.dead = true;
    this.physio.v.deathReason = 'Nestabilus pacientas su kraujavimu pilve turėjo būti operuojamas (WSES 2017): pacientas nukraujavo.';
    this.finish({ survived: false, closed: false, reason: this.physio.v.deathReason });
    return this.err('Sprendimas priimtas.', 0);
  }

  protected override use(tool: ToolId, target: TargetId, extent = 1): ActionResult {
    const f = this.f;
    const sp = this.sp;
    const dry = this.dry;
    const op = this.phase === 'op';
    const T = TARGET_BY_ID[target];
    if (op && T.inside && !f.peritoneumOpen) return this.no(`${T.lt}: dar nepasiekiama, pilvaplėvė neatverta.`);
    if (op && !TOOL_BY_ID[tool].allowed.includes(target) && !dry && this.inexact < 30 && !(tool === 'needle' && this.repairable(target))) {
      const p = Math.min(4, 30 - this.inexact);
      this.inexact += p;
      this.mDed.push({ points: p, reason: `Netikslus judesys: ${TOOL_BY_ID[tool].lt} ant „${T.lt}“` });
    }
    if (!dry && op && SHARP.includes(tool) && BIG_VESSELS.includes(target) && f.peritoneumOpen) {
      this.critical.push('Sužalota didelė kraujagyslė');
      this.extraBleed += SPLEEN_PARAMS.vesselInjuryMlMin;
    }
    if (op) {
      const comp = (id: SpleenComplication) => this.comps.find((c) => c.id === id && c.at !== null && !c.handled);
      switch (`${tool}@${target}`) {
        case 'retractor@abdomen':
          if (f.retractor) return this.waste('Skėtiklis jau įstatytas.');
          f.retractor = true;
          return this.yes('Balfour skėtiklis įstatytas.');
        case 'hands@knife': {
          if (f.knifeOut) return this.waste('Peilis jau ištrauktas.');
          f.knifeOut = true;
          if (!f.peritoneumOpen) {
            f.knifeEarly = true;
            this.deduct('penalty', 15, 'Peilis ištrauktas prieš atveriant pilvą');
            return this.err('Peilis ištrauktas prieš atveriant pilvą: staigus kraujavimas (−15).', 15);
          }
          if (!sp.compressed && !sp.removed && !dry) {
            this.physio.burst((this.c.bleeding as unknown as Record<string, number>).knifeOutBurstMl!);
            this.log('error', 'Peilis ištrauktas nesuspaudus blužnies: staigus kraujavimas.');
          }
          return this.yes('Peilis ištrauktas matant jo kelią.');
        }
        case 'hands@spleen':
          if (sp.removed) return this.waste('Blužnis jau pašalinta.');
          if (sp.compressed) return this.waste('Blužnis jau laikoma.');
          sp.compressed = true;
          return this.yes('Blužnis suimta ranka ir prispausta.');
        case 'sponges@spleen':
          return super.use('sponges', 'quad_LUQ', extent);
        case 'suction@spleen':
          return super.use('suction', 'quad_LUQ', extent);
        case 'scissors@splenorenal':
          if (sp.srDivided) return this.waste('Raištis jau perkirptas.');
          sp.srDivided = true;
          return this.yes('Blužnies ir inksto raištis perkirptas.');
        case 'scissors@splenocolic':
          if (sp.scDivided) return this.waste('Raištis jau perkirptas.');
          sp.scDivided = true;
          return this.yes('Blužnies ir gaubtinės žarnos raištis perkirptas.');
        case 'kelly@splenocolic':
        case 'kelly@splenophrenic':
          return this.waste('Raištis suspaustas.');
        case 'scissors@splenophrenic':
          if (sp.spDivided) return this.waste('Raištis jau perkirptas.');
          sp.spDivided = true;
          return this.yes('Blužnies ir diafragmos raištis perkirptas.');
        case 'kelly@shortgastric':
          if (sp.sgClamped) return this.waste('Jau suspaustos.');
          sp.sgClamped = true;
          return this.yes('Trumposios skrandžio kraujagyslės suspaustos po vieną.');
        case 'needle@shortgastric': {
          const c = comp('sgBleed');
          if (c) {
            if (!dry) {
              c.handled = true;
              this.extraBleed = Math.max(0, this.extraBleed - SPLEEN_PARAMS.sgBleedMlMin);
            }
            return this.yes('Kraujuojanti trumpoji kraujagyslė perrišta.');
          }
          if (sp.sgLigated) return this.waste('Jau perrištos.');
          sp.sgLigated = true;
          if (!sp.sgClamped) {
            sp.stomachInjured = true;
            this.deduct('penalty', 5, 'Trumposios kraujagyslės perrištos masiškai, be spaustukų: pažeista skrandžio sienelė', 'Vanderbilt');
            return this.err('Masinis perrišimas – pažeista skrandžio sienelė (−5).', 5);
          }
          return this.yes('Trumposios skrandžio kraujagyslės perrištos po vieną.');
        }
        case 'forceps@pancreas':
          if (sp.pancreasFreed) return this.waste('Kasos uodega jau atskirta.');
          sp.pancreasFreed = true;
          return this.yes('Kasos uodega atskirta nuo blužnies vartų.');
        case 'vascular@splenichilum':
          if (sp.removed) return this.waste('Blužnis jau pašalinta.');
          if (sp.hilumClamped) return this.waste('Vartai jau užspausti.');
          sp.hilumClamped = true;
          if (!sp.srDivided || !sp.spDivided) {
            sp.capsuleTear = true;
            this.deduct('penalty', 5, 'Vartai pasiekti traukiant neatpalaiduotą blužnį: plyšo kapsulė', 'JOMI 299.9');
            return this.err('Traukiant neatpalaiduotą blužnį plyšo kapsulė (−5).', 5);
          }
          return this.yes('Blužnies vartai užspausti.');
        case 'needle@splenichilum': {
          const c = comp('tieSlip');
          if (c) {
            if (!dry) {
              c.handled = true;
              this.extraBleed = Math.max(0, this.extraBleed - SPLEEN_PARAMS.tieSlipMlMin);
            }
            return this.yes('Nuslydusi vartų ligatūra perrišta.');
          }
          if (sp.removed) return this.waste('Blužnis jau pašalinta.');
          sp.removed = true;
          sp.hilumClamped = false;
          sp.compressed = false;
          if (!f.decision) f.decision = 'definitive';
          if (!sp.srDivided || !sp.spDivided) {
            sp.capsuleTear = true;
            this.deduct('penalty', 5, 'Vartai perrišti neatpalaidavus raiščių: plyšo kapsulė', 'JOMI 299.9');
          }
          if (!sp.pancreasFreed || this.sv.pancreas) {
            sp.pancreasInjured = true;
            if (!sp.pancreasFreed) {
              this.deduct('penalty', 6, 'Vartai perrišti neatskyrus kasos uodegos: pažeista kasa', 'Vanderbilt');
              return this.err('Blužnis pašalinta, bet pažeista kasos uodega (−6).', 6);
            }
          }
          return this.yes('Vartų kraujagyslės perrištos, blužnis pašalinta.');
        }
        case 'cautery@quad_LUQ':
          if (!sp.removed) return this.waste('Blužnis dar vietoje.');
          if (sp.bedDone) return this.waste('Guolis jau koaguliuotas.');
          sp.bedDone = true;
          return this.yes('Blužnies guolis išsiurbtas ir koaguliuotas.');
        case 'forceps@kidneyL':
          if (f.inspected.includes('kidneyL')) return this.waste('Kairysis inkstas jau apžiūrėtas.');
          f.inspected.push('kidneyL');
          if (this.secs().includes('kidneyL')) {
            f.secFound.push('kidneyL');
            this.syncSec();
            return this.yes('Kairysis inkstas: RASTA ŽAIZDA. Ją reikia susiūti.');
          }
          return this.yes('Kairysis inkstas: sveikas.');
        case 'needle@fascia':
          if (!sp.removed) return this.no('Blužnis dar nepašalinta.');
          if (!f.decision) f.decision = 'definitive';
          break;
        default:
          break;
      }
    }
    return super.use(tool, target, extent);
  }

  /** Bandomasis vykdymas neturi keisti blužnies būsenos, komplikacijų ir baudų. */
  protected override dryRun(tool: ToolId, target: TargetId, extent: number): ActionResult {
    const saved = { sp: { ...this.sp }, comps: this.comps.map((c) => ({ ...c })), extra: this.extraBleed, md: this.mDed.length, inexact: this.inexact, crit: this.critical.length };
    try {
      return super.dryRun(tool, target, extent);
    } finally {
      this.sp = saved.sp;
      this.comps = saved.comps;
      this.extraBleed = saved.extra;
      this.mDed.length = saved.md;
      this.inexact = saved.inexact;
      this.critical.length = saved.crit;
    }
  }

  private repairable(target: TargetId): boolean {
    return this.secs().includes(target);
  }

  // ---------- Laikas ----------

  protected override stepOnce(): void {
    const wasPrep = this.phase === 'prep';
    super.stepOnce();
    if (wasPrep && this.phase === 'op' && this.triage.decided !== 'operate') {
      this.triage.decided = 'operate';
      this.mDed.push({ points: 8, reason: 'Delsta spręsti: laikas baigėsi, sprendimą priėmė kiti' });
    }
    // Nepranešamos komplikacijos – tik meistro lygyje
    if (this.phase !== 'op' || !this.master) return;
    const f = this.f;
    for (const c of this.comps) {
      if (c.armedAt === null) {
        const armed = c.id === 'lineStop' ? f.paused : this.sp.removed;
        if (armed) c.armedAt = this.opTime;
        continue;
      }
      if (c.at === null) {
        if (this.opTime - c.armedAt < c.delay || f.tempClosed || f.fasciaClosed) continue;
        c.at = this.opTime;
        if (c.id === 'lineStop') f.paused = false;
        if (c.id === 'tieSlip') this.extraBleed += SPLEEN_PARAMS.tieSlipMlMin;
        if (c.id === 'sgBleed') this.extraBleed += SPLEEN_PARAMS.sgBleedMlMin;
        continue;
      }
      if (c.id === 'lineStop' && !c.handled && f.paused) c.handled = true;
    }
  }

  override baseBleed(opts: { releaseHands?: boolean } = {}): number {
    const B = this.c.bleeding as unknown as Record<string, number>;
    const f = this.f;
    const sp = this.sp;
    if (!sp) return 0;
    let r: number;
    if (sp.removed) r = sp.bedDone ? B.removed! : B.bedOozing!;
    else if (!f.peritoneumOpen) r = B.closed!;
    else if (!f.knifeOut) r = Math.min(B.knifeIn!, sp.compressed ? B.handCompression! : B.knifeIn!);
    else {
      r = B.open!;
      if (f.packed.includes('quad_LUQ')) r = Math.min(r, B.packedLUQ!);
      if (sp.compressed && !opts.releaseHands) r = Math.min(r, B.handCompression!);
      if (sp.hilumClamped) r = Math.min(r, B.hilumClamped!);
      if (sp.capsuleTear) r += B.capsuleTear!;
    }
    if (sp.removed && !sp.sgLigated) r += SPLEEN_PARAMS.sgUnligatedMlMin;
    if (this.sv) r += B.secondaryInjury! * this.secs().filter((t) => !f.secRepaired.includes(t)).length;
    r += this.extraBleed ?? 0;
    if (this.sv?.stable) r *= B.stableFactor!;
    return r;
  }

  override damageIndicated(): boolean {
    const v = this.physio.v;
    return v.temp < 35 || v.ph < 7.2 || v.coag > 1.5;
  }

  // ---------- Žingsniai ----------

  protected override stepCondition(n: number): boolean {
    const f = this.f;
    const sp = this.sp;
    if (!sp) return false;
    switch (n) {
      case 1: return f.knifeFixed;
      case 2: return f.checklist;
      case 3: return f.bloodOrdered && f.antibiotic && f.warming;
      case 4: return f.prepWide === true;
      case 5: return f.incision;
      case 6: return f.peritoneumOpen && f.suctioned;
      case 7: return f.packedEver.length === 5;
      case 8: return f.paused;
      case 9: return f.retractor && sp.compressed;
      case 10: return f.knifeOut;
      case 11: return sp.srDivided;
      case 12: return sp.scDivided;
      case 13: return sp.spDivided && sp.sgLigated;
      case 14: return sp.removed && sp.pancreasFreed;
      case 15: return sp.bedDone;
      case 16: return SPLEEN_INSPECT.every((o) => f.inspected.includes(o)) && this.allSecRepaired();
      case 17: return f.counted && f.fasciaClosed && f.skinClosed && (!sp.pancreasInjured || f.drain);
      default: return false;
    }
  }

  protected override prereqOf(n: number): number[] {
    return ({ 5: [4], 6: [5], 7: [6], 8: [6], 9: [6], 10: [9], 11: [9], 12: [9], 13: [9], 14: [11, 12, 13], 15: [14], 16: [6], 17: [15, 16] } as Record<number, number[]>)[n] ?? [];
  }

  protected override beforeOf(n: number): number[] {
    return ({ 1: [5], 2: [5], 3: [5], 8: [14] } as Record<number, number[]>)[n] ?? [];
  }

  protected override tryCloseEnd(): void {
    const f = this.f;
    if (!(f.tempClosed || (f.fasciaClosed && f.skinClosed))) return;
    if (this.sp.pancreasInjured && !f.drain && !this.mDed.some((d) => d.reason.startsWith('Įtarus kasos'))) {
      this.mDed.push({ points: 10, reason: 'Įtarus kasos pažeidimą neįstatytas drenas', source: 'Vanderbilt' });
    }
    super.tryCloseEnd();
  }

  protected override finish(o: Outcome): void {
    if (this.phase === 'ended') return;
    if (this.deductions.some((d) => d.reason.startsWith('Paliktas neįrašytas tamponas'))) this.critical.push('Pilve paliktas daiktas');
    if (!o.survived && !this.critical.length) this.critical.push(/kraujav|nukraujav|šokas/i.test(o.reason) ? 'Nesustabdytas kraujavimas' : 'Pacientas mirė');
    super.finish(o);
  }

  // ---------- Taškai ----------

  masterScore(): MasterScore {
    const base = this.score();
    const md = [...this.mDed];
    const lt: Record<SpleenComplication, string> = {
      tieSlip: 'Nuslydo vartų ligatūra: kraujavimas grįžo',
      sgBleed: 'Kraujuoja trumpoji skrandžio kraujagyslė',
      lineStop: 'Nutrūko kraujo perpylimas: krito spaudimas',
    };
    for (const c of this.comps) if (c.at !== null && !c.handled) md.push({ points: 15, reason: `Nepastebėta komplikacija: ${lt[c.id]}` });
    if (this.why.some((x) => x !== null)) {
      SPLEEN_WHY.forEach((w, i) => {
        if (this.why[i] !== w.correct) md.push({ points: 4, reason: `Neteisingas pagrindimas: ${w.q}`, source: w.source });
      });
    }
    const start = this.nonOperative ? 100 : base.total;
    let total = Math.max(0, start - md.reduce((s, d) => s + d.points, 0));
    const critical = [...new Set(this.critical)];
    if (critical.length) total = Math.min(total, 30);
    const survived = this.outcome ? this.outcome.survived : base.survived;
    return {
      ...base,
      total: Math.round(total * 10) / 10,
      survived,
      // Neoperacinis gydymas įskaitomas tik įvertinus pacientą ir teisingai pagrindus sprendimą
      passed: critical.length === 0 && survived && total >= 60 &&
        (!this.nonOperative || (this.triage.look && this.triage.fast && SPLEEN_WHY.every((w, i) => this.why[i] === w.correct))),
      critical,
      masterDeductions: md,
    };
  }

  info(): MasterInfo {
    return {
      triage: { ...this.triage },
      findings: [...this.findings],
      pringleS: 0,
      pringleOverS: 0,
      critical: [...new Set(this.critical)],
      decisions: this.decisions,
      why: [...this.why],
      complications: this.comps.map((c) => ({ id: c.id, at: c.at, handled: c.handled })),
      bileVisible: false,
      newBleedAt: null,
      caseId: 'spleen',
      questions: SPLEEN_WHY,
      spleen: { ...this.sp },
    };
  }

  override snapshot(eventsTail = 40): Snapshot & { master: MasterInfo; masterScore: MasterScore | null } {
    const s = super.snapshot(eventsTail);
    return { ...s, arterial: !this.sp.removed && this.f.peritoneumOpen && !this.sp.hilumClamped && !this.sv.stable, master: this.info(), masterScore: this.phase === 'ended' ? this.masterScore() : null };
  }
}
