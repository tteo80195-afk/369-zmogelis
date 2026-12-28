import { PHYSIO_DT } from '../sim/physiology';
import type { CaseData } from './caseTypes';
import { DURATION, Game, type Action, type ActionResult, type Outcome, type PrepId, type Snapshot } from './engine';
import { TARGET_BY_ID, TOOL_BY_ID, type TargetId, type ToolId } from './data';
import type { MasterInfo, MasterScore, TriageId, WhyQuestion } from './master';
import { describeEntry, type StabPoint } from './stab';

/**
 * 4 atvejis: kritimas nuo pastolių, epidurinė hematoma (Vanderbilt: Lateral Craniotomy). Hematoma didėja, kol kraujuoja
 * vidurinė smegenų dangalų arterija; pasiekus ribą išsiplečia tos pusės vyzdys, vėliau – smegenų užstrigimas (herniacija).
 * Lemiama klaida – delsimas, kai vyzdžiai nevienodi (pvz., pakartotinė KT). Skaičiai – žaidimo parametrai (needs_review).
 */

Object.assign(DURATION, {
  'scalpel@scalp': 12,
  'elevator@scalpflap': 15,
  'drill@skull': 35,
  'craniotome@boneflap': 25,
  'suction@hematoma': 12,
  'cautery@mma': 8,
  'cautery@scalp': 6,
  'needle@dura': 20,
  'needle@boneflap': 20,
  'stapler@scalp': 15,
  'needle@scalp': 25,
});

export const HEAD_WHY: WhyQuestion[] = [
  {
    q: 'Kodėl nevienodiems vyzdžiams nedaroma pakartotinė kompiuterinė tomografija prieš operaciją?',
    options: [
      'Hematoma didėja ir spaudžia smegenis; laukiant smegenys gali užstrigti – operuoti reikia nedelsiant',
      'Nes kompiuterinė tomografija kenkia',
      'Pakartotinė tomografija būtina visada',
    ],
    correct: 0,
    source: 'Projekto medicinos skirtukas (4 atvejis); Vanderbilt: Lateral Craniotomy',
  },
  {
    q: 'Iš kur dažniausiai kraujuoja epidurinė hematoma?',
    options: [
      'Iš smegenų paviršiaus venų',
      'Iš vidurinės smegenų dangalų arterijos, kai lūžęs smilkinkaulis',
      'Iš miego arterijos',
    ],
    correct: 1,
    source: 'Vanderbilt: Lateral Craniotomy',
  },
  {
    q: 'Kodėl kaulo skylės sujungiamos apatinės – paskutinės?',
    options: [
      'Kad būtų gražesnis randas',
      'Taip greičiau',
      'Apačioje (smilkinkaulyje) eina vidurinė smegenų dangalų arterija ir lengviau pažeisti kietąjį dangalą',
    ],
    correct: 2,
    source: 'Vanderbilt: Lateral Craniotomy',
  },
];

type B = { scalp: number; scalpControlled: number; mma: number; boneEdge: number; anisoMl: number; herniationMl: number; herniationDeathS: number; repeatCtS: number; residualMl: number };

export interface HeadInfo {
  side: 'R' | 'L';
  volumeMl: number;
  pupils: 'lygūs' | 'nevienodi' | 'išsiplėtę';
  positioned: boolean;
  ctRepeated: boolean;
  incised: boolean;
  scalpCaut: boolean;
  flapUp: boolean;
  burrs: boolean;
  boneOff: boolean;
  evacuated: boolean;
  mmaCoag: boolean;
  tacked: boolean;
  boneBack: boolean;
  herniated: boolean;
}

export class HeadGame extends Game {
  readonly side: 'R' | 'L';
  readonly rate: number;
  volume: number;
  positioned = false;
  ctRepeated = false;
  incised = false;
  scalpCaut = false;
  flapUp = false;
  burrs = false;
  boneOff = false;
  evacuated = false;
  mmaCoag = false;
  tacked = false;
  boneBack = false;
  herniatedAt: number | null = null;
  readonly master: boolean;
  triage: MasterInfo['triage'] = { look: false, fast: false, decided: null };
  findings: string[] = [];
  decisions = 0;
  why: (number | null)[] = HEAD_WHY.map(() => null);
  private mDed: { points: number; reason: string; source?: string }[] = [];
  private inexact = 0;

  constructor(c: CaseData, seed: number, opts: { stab: StabPoint; master?: boolean }) {
    super(c, seed, { stab: opts.stab, main: [] });
    const h = opts.stab.head ?? { side: 'R' as const, v0: 45, rate: 4 };
    this.side = h.side;
    this.volume = h.v0;
    this.rate = h.rate;
    this.master = !!opts.master;
    if (!this.master) this.triage.decided = 'operate';
    (this as unknown as { variant: Game['variant'] }).variant = { id: `edh-${opts.stab.i}`, lt: `Epidurinė hematoma ${this.side === 'R' ? 'dešinėje' : 'kairėje'}`, secondary: null, secondaries: [] };
    this.events.length = 0;
    this.log('info', `Atvejis: ${describeEntry(opts.stab)}. KT: epidurinė hematoma ${this.side === 'R' ? 'dešinėje' : 'kairėje'} (~${h.v0} ml). ${this.pupils() === 'lygūs' ? 'Vyzdžiai kol kas lygūs, sąmonė blogėja.' : `${this.side === 'R' ? 'Dešinysis' : 'Kairysis'} vyzdys išsiplėtęs.`}`);
  }

  private B(): B {
    return this.c.bleeding as unknown as B;
  }

  pupils(): HeadInfo['pupils'] {
    if (this.herniatedAt !== null && !this.evacuated) return 'išsiplėtę';
    return this.volume >= this.B().anisoMl && !this.evacuated ? 'nevienodi' : 'lygūs';
  }

  override region(): 'head' {
    return 'head';
  }

  override damageIndicated(): boolean {
    return false;
  }

  override baseBleed(): number {
    const b = this.B();
    let r = 0;
    if (this.incised && !this.f.skinClosed) r += this.scalpCaut || this.flapUp ? b.scalpControlled : b.scalp;
    if (this.evacuated && !this.mmaCoag && !this.boneBack) r += b.mma;
    if (this.boneOff && !this.tacked && !this.boneBack) r += b.boneEdge;
    return r;
  }

  protected override stepOnce(): void {
    const wasPrep = this.phase === 'prep';
    super.stepOnce();
    if (wasPrep && this.phase === 'op' && this.triage.decided !== 'operate') {
      this.triage.decided = 'operate';
      if (this.master) this.mDed.push({ points: 8, reason: 'Delsta spręsti: laikas baigėsi, sprendimą priėmė kiti' });
    }
    if (this.phase === 'ended') return;
    this.grow(PHYSIO_DT);
  }

  /** Hematoma didėja, kol kraujuoja arterija ir kaulas uždaras (atvėrus ir išsiurbus – nebespaudžia). */
  private grow(dt: number): void {
    const b = this.B();
    const pressing = !this.evacuated || (this.boneBack && !this.mmaCoag);
    if (!pressing) return;
    if (this.evacuated && !this.boneOff) return;
    this.volume += (this.rate / 60) * dt;
    if (this.volume >= b.herniationMl && this.herniatedAt === null) {
      this.herniatedAt = this.time;
      this.log('error', 'Abu vyzdžiai išsiplėtę, nereaguoja: smegenys užstringa.');
    }
    if (this.herniatedAt !== null && !this.evacuated && this.time - this.herniatedAt >= b.herniationDeathS && !this.physio.v.dead) {
      this.physio.v.dead = true;
      this.physio.v.deathReason = 'Smegenų užstrigimas (herniacija): hematoma pašalinta per vėlai.';
    }
  }

  override apply(a0: Action | { t: 'triage'; id: TriageId } | { t: 'why'; i: number; choice: number }): ActionResult {
    if (a0.t === 'triage') return this.count1(this.doTriage(a0.id));
    if (a0.t === 'why') {
      if (this.phase !== 'ended') return this.no('Klausimai – po operacijos.');
      if (a0.i < 0 || a0.i >= HEAD_WHY.length || this.why[a0.i] !== null) return this.no('Jau atsakyta.');
      this.why[a0.i] = a0.choice;
      return this.yes('Atsakymas įrašytas.');
    }
    const a = a0 as Action;
    if (this.master && a.t === 'hint') return this.no('Meistro lygyje patarimų nėra.');
    if (a.t === 'begin' && this.triage.decided !== 'operate') return this.no('Pirma įvertinkite pacientą ir nuspręskite.');
    if (['decide', 'drain', 'tempClose', 'drainCheck', 'chestDecide', 'extendAbdomen', 'noFasciotomy'].includes(a.t)) return this.no('Šiame atvejyje tokio veiksmo nėra.');
    return this.count1(super.apply(a));
  }

  private count1(r: ActionResult): ActionResult {
    if (r.ok) this.decisions++;
    return r;
  }

  private delay(): ActionResult {
    // Pakartotinė KT: hematoma didėja visą tyrimo laiką
    const b = this.B();
    this.ctRepeated = true;
    const steps = Math.round(b.repeatCtS / PHYSIO_DT);
    for (let i = 0; i < steps && !this.physio.v.dead; i++) this.grow(PHYSIO_DT);
    this.critical.push('Delsta, kai vyzdžiai nevienodi (pakartotinė kompiuterinė tomografija)');
    this.deduct('penalty', 20, 'Delsta, kai vyzdžiai nevienodi: pakartotinė KT atidėjo operaciją 10 min.', 'Projekto medicinos skirtukas (4 atvejis)');
    if (this.herniatedAt !== null) this.herniatedAt = this.time - b.herniationDeathS / 2;
    return this.err(`Pakartotinė KT: hematoma padidėjo iki ~${Math.round(this.volume)} ml (−20).`, 20);
  }

  private doTriage(id: TriageId): ActionResult {
    if (this.phase !== 'prep') return this.no('Sprendimas jau priimtas.');
    const t = this.triage;
    if (t.decided) return this.no('Sprendimas jau priimtas.');
    const v = this.physio.v;
    if (id === 'look') {
      if (t.look) return this.waste('Jau apžiūrėta.');
      t.look = true;
      this.findings.push(`Apžiūra: ${this.side === 'R' ? 'dešinės' : 'kairės'} smilkinio srities sumušimas. Sąmonė blogėja; vyzdžiai ${this.pupils()}. Pulsas ${v.hr.toFixed(0)}, AKS ${v.sbp.toFixed(0)}/${v.dbp.toFixed(0)}.`);
      return this.yes('Apžiūrėta.');
    }
    if (id === 'fast') {
      if (t.fast) return this.waste('Ultragarsas jau atliktas.');
      t.fast = true;
      this.findings.push('Ultragarsas: skysčio pilve ir krūtinėje nėra. KT (skubios pagalbos skyriuje): epidurinė hematoma smilkinio srityje.');
      return this.yes('Ultragarsas atliktas.');
    }
    if (!t.look) this.mDed.push({ points: 4, reason: 'Nuspręsta neapžiūrėjus paciento' });
    if (!t.fast) this.mDed.push({ points: 3, reason: 'Nuspręsta be ultragarso' });
    if (id === 'operate') { t.decided = 'operate'; return this.yes('Pacientas vežamas į operacinę.'); }
    if (id === 'ct') { t.decided = 'operate'; return this.delay(); }
    t.decided = id;
    this.critical.push('Pacientas su didėjančia epidurine hematoma paliktas stebėti');
    this.physio.v.dead = true;
    this.physio.v.deathReason = 'Smegenų užstrigimas: hematoma nepašalinta.';
    this.finish({ survived: false, closed: false, reason: this.physio.v.deathReason });
    return this.err('Sprendimas priimtas.', 0);
  }

  protected override prep(id: PrepId): ActionResult {
    const f = this.f;
    switch (id) {
      case 'fixKnife': case 'tqCheck': case 'warming':
        if (id === 'warming') return super.prep(id);
        return this.no('Šiame atvejyje tokio veiksmo nėra.');
      case 'headPos':
        if (this.positioned) return this.no('Padėtis jau parinkta.');
        this.positioned = true;
        return this.yes(`Galva pasukta į ${this.side === 'R' ? 'kairę' : 'dešinę'} ant galvos žiedo, galūgalis pakeltas, kaklas saugomas.`);
      case 'repeatCT':
        if (this.ctRepeated) return this.no('KT jau pakartota.');
        return this.delay();
      case 'prepWide': case 'prepNarrow':
        if (f.prepWide !== null) return this.no('Laukas jau paruoštas.');
        f.prepWide = id === 'prepWide';
        return this.yes(f.prepWide ? `Nukirpti plaukai, paruošta ${this.side === 'R' ? 'dešinė' : 'kairė'} galvos pusė.` : 'Paruošta tik maža sritis virš sumušimo.');
      default:
        return super.prep(id);
    }
  }

  protected override count(): ActionResult {
    if (this.busy) return this.no(`Palaukite, kol baigsis: ${this.busy.label}.`);
    if (!this.incised) return this.no('Pjūvis dar nepadarytas.');
    this.f.counted = true;
    return this.yes('Suskaičiuota: servetėlės, adatos ir instrumentai sutampa.');
  }

  protected override dryRun(tool: ToolId, target: TargetId, extent: number): ActionResult {
    const keys = ['incised', 'scalpCaut', 'flapUp', 'burrs', 'boneOff', 'evacuated', 'mmaCoag', 'tacked', 'boneBack', 'volume'] as const;
    const saved = Object.fromEntries(keys.map((k) => [k, this[k]]));
    const crit = this.critical.length, md = this.mDed.length, inex = this.inexact;
    try {
      return super.dryRun(tool, target, extent);
    } finally {
      Object.assign(this, saved);
      this.critical.length = crit;
      this.mDed.length = md;
      this.inexact = inex;
    }
  }

  protected override use(tool: ToolId, target: TargetId, extent = 1): ActionResult {
    void extent;
    const f = this.f;
    const T = TARGET_BY_ID[target];
    const tl = TOOL_BY_ID[tool];
    if (this.phase !== 'op') return this.no('Operacija dar neprasidėjo.');
    if (!['scalp', 'scalpflap', 'skull', 'boneflap', 'hematoma', 'mma', 'dura'].includes(target)) return this.waste(`${T.lt}: šiame atvejyje operuojama galva.`);
    if (!tl.allowed.includes(target)) {
      if (this.master && !this.dry && this.inexact < 30) { const p = Math.min(4, 30 - this.inexact); this.inexact += p; this.mDed.push({ points: p, reason: `Netikslus judesys: ${tl.lt} ant „${T.lt}“` }); }
      this.wrongUses++;
      if (T.damage > 0) {
        this.deduct('penalty', T.damage, `${tl.lt} ant „${T.lt}“: sužalota`);
        return this.err(`${tl.lt} netinka: ${T.lt} sužalota (−${T.damage}).`, T.damage);
      }
      return this.err(`${tl.lt} čia netinka (−1).`, 1);
    }
    switch (`${tool}@${target}`) {
      case 'scalpel@scalp':
        if (this.incised) return this.waste('Pjūvis jau padarytas.');
        this.incised = true;
        f.incision = true;
        f.checklistBeforeIncision = f.checklist;
        if (!this.positioned) this.deduct('technique', 3, 'Pjūvis be tinkamos galvos padėties');
        return this.yes('„Klaustuko“ pjūvis iki kaulo; kraštai spaudžiami, kraujuojančios odos kraujagyslės koaguliuojamos.');
      case 'cautery@scalp':
      case 'cautery@scalpflap':
        if (!this.incised) return this.no('Pjūvis dar nepadarytas.');
        if (this.scalpCaut) return this.waste('Odos kraujavimas jau sustabdytas.');
        this.scalpCaut = true;
        return this.yes('Odos kraštų kraujavimas sustabdytas.');
      case 'elevator@scalpflap':
        if (!this.incised) return this.no('Pirma – pjūvis.');
        if (this.flapUp) return this.waste('Lopas jau pakeltas.');
        this.flapUp = true;
        return this.yes(`Oda, antkaulis ir smilkinio raumuo pakelti kartu; matomas ${this.side === 'R' ? 'dešiniojo' : 'kairiojo'} smilkinkaulio lūžis.`);
      case 'drill@skull':
        if (!this.flapUp) return this.no('Pirma pakelkite odos ir raumens lopą.');
        if (this.burrs) return this.waste('Skylės jau išgręžtos.');
        this.burrs = true;
        return this.yes('Išgręžtos 4 trepanacijos skylės; matomas tamsus krešulys po kaulu.');
      case 'craniotome@boneflap':
        if (!this.burrs) return this.no('Pirma išgręžkite trepanacijos skyles.');
        if (this.boneOff) return this.waste('Kaulo lopas jau pakeltas.');
        this.boneOff = true;
        return this.yes('Skylės sujungtos (apatinės – paskutinės), kaulo lopas pakeltas: matoma epidurinė hematoma.');
      case 'suction@hematoma':
        if (!this.boneOff) return this.no('Hematoma dar po kaulu.');
        if (this.evacuated) return this.waste('Hematoma jau pašalinta.');
        this.evacuated = true;
        this.volume = this.B().residualMl;
        return this.yes('Hematoma išsiurbta; plonas krešulys ant dangalo paliktas. Kraujuoja vidurinė smegenų dangalų arterija.');
      case 'cautery@mma':
        if (!this.evacuated) return this.no('Arterija dar po hematoma.');
        if (this.mmaCoag) return this.waste('Arterija jau užkrešuota.');
        this.mmaCoag = true;
        f.knifeOut = true;
        return this.yes('Vidurinė smegenų dangalų arterija užkrešuota bipoliniu koaguliatoriumi.');
      case 'suction@dura':
        if (!this.boneOff) return this.no('Kietasis dangalas dar po kaulu.');
        f.suctioned = true;
        this.lastSuction = this.time;
        return this.yes('Laukas praplautas, hemostazė patikrinta.');
      case 'elevator@dura':
      case 'forceps@dura':
      case 'forceps@hematoma':
        if (!this.boneOff) return this.no('Dar po kaulu.');
        return this.waste('Apžiūrėta.');
      case 'cautery@dura':
        if (!this.boneOff) return this.no('Dar po kaulu.');
        return this.waste('Kietojo dangalo paviršius koaguliuotas.');
      case 'needle@dura':
        if (!this.boneOff) return this.no('Kietasis dangalas dar po kaulu.');
        if (this.tacked) return this.waste('Dangalas jau pakabintas.');
        this.tacked = true;
        return this.yes('Kietasis dangalas pakabintas siūlais prie antkaulio kraniotomijos kraštuose.');
      case 'needle@boneflap':
        if (!this.boneOff) return this.no('Kaulo lopas dar vietoje.');
        if (!this.evacuated) return this.no('Pirma pašalinkite hematomą.');
        if (this.boneBack) return this.waste('Kaulo lopas jau grąžintas.');
        this.boneBack = true;
        if (!this.mmaCoag) this.log('error', 'Kaulas grąžintas neužkrešavus arterijos.');
        return this.yes('Kaulo lopas sulygiuotas pagal skyles ir pritvirtintas siūlais.');
      case 'stapler@scalp':
      case 'needle@scalp':
        if (!this.incised) return this.no('Pjūvis dar nepadarytas.');
        if (f.skinClosed) return this.waste('Jau uždaryta.');
        if (this.dry) return this.yes('Oda uždaryta.');
        f.fasciaClosed = true;
        f.skinClosed = true;
        this.updateSteps();
        this.tryCloseEnd();
        return this.yes('Galvos oda užsiūta.');
      default:
        return this.waste('Čia to daryti nereikia.');
    }
  }

  protected override stepCondition(n: number): boolean {
    const f = this.f;
    switch (n) {
      case 1: return this.phase !== 'prep' && !this.ctRepeated;
      case 2: return f.checklist && f.bloodOrdered && f.antibiotic;
      case 3: return this.positioned;
      case 4: return f.prepWide === true;
      case 5: return this.incised;
      case 6: return this.flapUp;
      case 7: return this.burrs;
      case 8: return this.boneOff;
      case 9: return this.evacuated;
      case 10: return this.mmaCoag;
      case 11: return this.tacked;
      case 12: return this.boneBack;
      case 13: return f.counted;
      case 14: return f.skinClosed;
      default: return false;
    }
  }
  protected override prereqOf(n: number): number[] {
    return ({ 6: [5], 7: [6], 8: [7], 9: [8], 10: [9], 11: [10], 12: [11], 14: [12, 13] } as Record<number, number[]>)[n] ?? [];
  }
  protected override beforeOf(n: number): number[] {
    return ({ 2: [5], 3: [5], 4: [5] } as Record<number, number[]>)[n] ?? [];
  }

  protected override tryCloseEnd(): void {
    const f = this.f;
    if (!f.skinClosed) return;
    let reason = '';
    if (!this.evacuated) {
      this.critical.push('Hematoma nepašalinta');
      reason = 'Hematoma nepašalinta: smegenų užstrigimas, pacientas mirė.';
    } else if (!this.mmaCoag) {
      this.critical.push('Neužkrešuota vidurinė smegenų dangalų arterija');
      reason = 'Arterija neužkrešuota: hematoma susikaupė vėl, pacientas mirė po operacijos.';
    } else {
      if (!this.boneBack) this.deduct('penalty', 10, 'Kaulo lopas negrąžintas: smegenys neapsaugotos (be priežasties)', 'Vanderbilt: Lateral Craniotomy');
      if (this.herniatedAt !== null) {
        this.critical.push('Delsta: išsivystė smegenų užstrigimas (herniacija)');
        this.deduct('penalty', 30, 'Hematoma pašalinta tik po smegenų užstrigimo: liekamasis smegenų pažeidimas');
      }
      if (this.physio.v.sbp < this.c.physiologyGame.closeMinSbp) reason = `Uždaryta esant AKS ${this.physio.v.sbp.toFixed(0)}: pacientas mirė po operacijos.`;
    }
    if (reason) this.finish({ survived: false, closed: true, reason });
    else this.finish({ survived: true, closed: true, reason: this.herniatedAt !== null ? 'Pacientas gyvas, bet smegenys buvo užstrigusios – liekamasis pažeidimas.' : 'Pacientas gyvas: hematoma pašalinta, arterija užkrešuota, kaulas grąžintas.' });
  }

  protected override finish(o: Outcome): void {
    if (this.phase === 'ended') return;
    if (!o.survived && !this.critical.length) this.critical.push(/užstrig|herniac/i.test(o.reason) ? 'Smegenų užstrigimas' : 'Pacientas mirė');
    super.finish(o);
  }

  masterScore(): MasterScore {
    const base = this.score();
    const md = [...this.mDed];
    if (this.why.some((x) => x !== null)) HEAD_WHY.forEach((w, i) => { if (this.why[i] !== w.correct) md.push({ points: 4, reason: `Neteisingas pagrindimas: ${w.q}`, source: w.source }); });
    let total = Math.max(0, base.total - md.reduce((s, d) => s + d.points, 0));
    const critical = [...new Set(this.critical)];
    if (critical.length) total = Math.min(total, 30);
    const survived = this.outcome ? this.outcome.survived : base.survived;
    return { ...base, total: Math.round(total * 10) / 10, survived, passed: critical.length === 0 && survived && !!this.outcome?.closed && total >= 60, critical, masterDeductions: md };
  }

  info(): MasterInfo {
    return {
      triage: { ...this.triage }, findings: [...this.findings], pringleS: 0, pringleOverS: 0, critical: [...new Set(this.critical)],
      decisions: this.decisions, why: [...this.why], complications: [], bileVisible: false, newBleedAt: null, caseId: 'head', questions: HEAD_WHY,
    };
  }

  headInfo(): HeadInfo {
    return {
      side: this.side, volumeMl: Math.round(this.volume), pupils: this.pupils(), positioned: this.positioned, ctRepeated: this.ctRepeated,
      incised: this.incised, scalpCaut: this.scalpCaut, flapUp: this.flapUp, burrs: this.burrs, boneOff: this.boneOff, evacuated: this.evacuated,
      mmaCoag: this.mmaCoag, tacked: this.tacked, boneBack: this.boneBack, herniated: this.herniatedAt !== null,
    };
  }

  override snapshot(eventsTail = 40): Snapshot & { head: HeadInfo; master?: MasterInfo; masterScore?: MasterScore | null } {
    const s = super.snapshot(eventsTail);
    const base = { ...s, arterial: this.evacuated && !this.mmaCoag && !this.boneBack, head: this.headInfo() };
    return this.master ? { ...base, master: this.info(), masterScore: this.phase === 'ended' ? this.masterScore() : null } : base;
  }
}
