import { mulberry32 } from '../sim/rng';
import type { CaseData } from './caseTypes';
import { TARGET_BY_ID, TOOL_BY_ID, type TargetId, type ToolId } from './data';
import { DURATION, Game, type Action, type ActionResult, type Outcome, type PrepId, type Snapshot } from './engine';
import type { MasterInfo, MasterScore, TriageId, WhyQuestion } from './master';
import { describeEntry, type StabPoint } from './stab';

/** Meistro lygio klausimai „kodėl“ (atsakomi po operacijos, kiekvienas neteisingas −4). */
export const THIGH_WHY: WhyQuestion[] = [
  {
    q: 'Kodėl turniketas atlaisvinamas tik užspaudus arteriją virš sužalojimo?',
    options: [
      'Kad koja greičiau sušiltų',
      'Atlaisvinus be kontrolės pažeista arterija iškart ima stipriai kraujuoti',
      'Turniketą galima atlaisvinti bet kada – jis nieko nekeičia',
    ],
    correct: 1,
    source: 'JTS CPG ID46 (2025); Feliciano 2017',
  },
  {
    q: 'Kodėl paruošiamos abi kojos, ne tik sužeistoji?',
    options: [
      'Kad būtų galima paimti sveikos kojos didžiąją poodinę veną arterijos pakaitalui',
      'Kad pacientas mažiau šaltų',
      'Taip paprasčiau uždėti apklotus',
    ],
    correct: 0,
    source: 'Feliciano 2017 (PMC5877918); JTS CPG ID46 (2025)',
  },
  {
    q: 'Kada vietoj pakaitalo dedamas laikinas šuntas?',
    options: [
      'Visada, nes šuntas – galutinis gydymas',
      'Niekada – šuntai šlaunyje nenaudojami',
      'Kai pacientas šąla, rūgštėja ar nestabilus: kraujotaka atkuriama greitai, ilga rekonstrukcija atidedama',
    ],
    correct: 2,
    source: 'JTS CPG ID46 (2025): žalos kontrolė, laikini šuntai',
  },
  {
    q: 'Kodėl po ilgos išemijos daroma blauzdos fasciotomija?',
    options: [
      'Atkūrus kraujotaką raumenys tinsta – be fasciotomijos spaudimas blauzdos ertmėse pažeidžia raumenis ir nervus',
      'Kad būtų lengviau čiuopti pulsą',
      'Fasciotomija daroma visada, kai yra šlaunies žaizda',
    ],
    correct: 0,
    source: 'JTS CPG ID46 (2025); Feliciano 2017',
  },
];

/**
 * T34: durtinė šlaunies žaizda. Įvykio vietoje uždėtas turniketas, peilis ištrauktas.
 * Operacinėje: pjūvis kirkšnyje ir proksimalinė kontrolė, tik tada turniketas atlaisvinamas; distalinė kontrolė,
 * krešulių šalinimas, laikinas šuntas arba pakaitalas iš sveikos kojos didžiosios poodinės venos, vena – po arterijos,
 * pulso patikra pėdoje ir sprendimas dėl fasciotomijos pagal išemijos trukmę.
 * Šaltiniai – atvejo faile (JTS CPG ID46 2025, Feliciano 2017); skaičiai – žaidimo parametrai (needs_review).
 */

// Veiksmų trukmės (s) – žaidimo sprendimas
Object.assign(DURATION, {
  'scalpel@thighskin': 10,
  'vascular@femProx': 15,
  'vascular@femDist': 12,
  'scalpel@thighwound': 10,
  'hands@tourniquet': 4,
  'forceps@femart': 5,
  'forceps@femvein': 5,
  'forceps@thighwound': 4,
  'balloon@femart': 15,
  'shunt@femart': 20,
  'scalpel@saphenous': 30,
  'needle@femart': 45,
  'needle@femvein': 30,
  'cautery@thighwound': 8,
  'hands@foot': 6,
  'scalpel@calf': 40,
  'stapler@thighskin': 12,
});

const THIGH_TARGETS: TargetId[] = ['thighskin', 'thighwound', 'tourniquet', 'femProx', 'femDist', 'femart', 'femvein', 'saphenous', 'foot', 'calf'];
const ARTERY_LT = { cfa: 'bendroji šlaunies arterija', sfa: 'paviršinė šlaunies arterija', pfa: 'gilioji šlaunies arterija' } as const;

export interface ThighInfo {
  kind: 'artery' | 'vein' | 'muscle';
  leg: 'R' | 'L';
  artery: 'cfa' | 'sfa' | 'pfa' | null;
  vein: boolean;
  tq: boolean;
  tqChecked: boolean;
  tqEarly: boolean;
  tqMin: number;
  ischemiaMin: number;
  fasciotomyIndicated: boolean;
  prox: boolean;
  dist: boolean;
  explored: boolean;
  inspectedArt: boolean;
  inspectedVein: boolean;
  thrombectomy: boolean;
  shunt: boolean;
  harvested: boolean;
  graft: boolean;
  veinRepaired: boolean;
  muscleCaut: boolean;
  pulseChecked: boolean;
  fasc: 'done' | 'no' | null;
}

type B = { cfa: number; sfa: number; pfa: number; vein: number; muscle: number; proxOnlyFactor: number; veinProxOnlyFactor: number; controlled: number; repaired: number; muscleCauterized: number; burstArteryMl: number; burstVeinMl: number; tqMinFrom: number; tqMinTo: number; ischemiaThresholdMin: number };

export class ThighGame extends Game {
  readonly kind: ThighInfo['kind'];
  readonly leg: 'R' | 'L';
  readonly artery: ThighInfo['artery'];
  readonly vein: boolean;
  /** Kiek minučių turniketas buvo uždėtas iki operacinės (pagal sėklą). */
  tqMin: number;
  tq = true;
  tqChecked = false;
  tqEarly = false;
  prox = false;
  dist = false;
  explored = false;
  inspectedArt = false;
  inspectedVein = false;
  thrombectomy = false;
  shunt = false;
  harvested = false;
  graft = false;
  veinRepaired = false;
  muscleCaut = false;
  pulseChecked = false;
  fasc: 'done' | 'no' | null = null;
  /** Kada (žaidimo s) atkurta kojos kraujotaka. */
  flowAt: number | null = null;
  // Meistro lygis: priėmimo sprendimas, be patarimų, klausimai „kodėl“
  readonly master: boolean;
  triage: MasterInfo['triage'] = { look: false, fast: false, decided: null };
  findings: string[] = [];
  decisions = 0;
  why: (number | null)[] = THIGH_WHY.map(() => null);
  private mDed: { points: number; reason: string; source?: string }[] = [];
  private inexact = 0;

  constructor(c: CaseData, seed: number, opts: { stab: StabPoint; master?: boolean }) {
    super(c, seed, { stab: opts.stab });
    this.master = !!opts.master;
    if (!this.master) this.triage.decided = 'operate';
    const st = opts.stab;
    this.leg = st.leg ?? (st.e[0] < 0 ? 'R' : 'L');
    this.artery = st.artery ?? null;
    this.vein = st.hits.some((h) => h[0] === 'femvein');
    this.kind = this.artery ? 'artery' : this.vein ? 'vein' : 'muscle';
    const rng = mulberry32((seed ^ 0x51ab3c) >>> 0);
    const b = this.B();
    this.tqMin = Math.round(b.tqMinFrom + rng() * (b.tqMinTo - b.tqMinFrom));
    (this as unknown as { variant: Game['variant'] }).variant = {
      id: `stab-${st.i}`,
      lt: `Durtinė šlaunies žaizda ${describeEntry(st)}`,
      secondary: null,
      secondaries: [],
    };
    this.events.length = 0;
    this.log('info', `Atvejis: durtinė ${describeEntry(st)}. Įvykio vietoje uždėtas turniketas (prieš ${this.tqMin} min.), peilis ištrauktas.`);
    void mulberry32;
  }

  protected override stepOnce(): void {
    const wasPrep = this.phase === 'prep';
    super.stepOnce();
    if (wasPrep && this.phase === 'op' && this.triage.decided !== 'operate') {
      this.triage.decided = 'operate';
      if (this.master) this.mDed.push({ points: 8, reason: 'Delsta spręsti: laikas baigėsi, sprendimą priėmė kiti' });
    }
  }

  private B(): B {
    return this.c.bleeding as unknown as B;
  }

  override region(): 'thigh' {
    return 'thigh';
  }

  private artRestored(): boolean {
    return this.shunt || this.graft;
  }

  /** Ar kojos kraujotaka atkurta (arterija nepažeista arba sutvarkyta) ir turniketas atlaisvintas. */
  private flowOk(): boolean {
    return !this.tq && (!this.artery || this.artRestored());
  }

  ischemiaMin(): number {
    return this.tqMin + (this.flowAt ?? this.time) / 60;
  }

  fasciotomyIndicated(): boolean {
    return this.ischemiaMin() >= this.B().ischemiaThresholdMin;
  }

  override baseBleed(): number {
    const b = this.B();
    if (!this.stab) return 0;
    let r = 0;
    const clamped = this.prox && this.dist;
    if (this.artery) {
      const R = b[this.artery];
      if (this.artRestored()) r += b.repaired;
      else if (!this.tq) r += clamped ? b.controlled : this.prox ? R * b.proxOnlyFactor : R;
    }
    if (this.vein) {
      if (this.veinRepaired) r += b.repaired;
      else if (!this.tq) r += clamped ? b.controlled : this.prox ? b.vein * b.veinProxOnlyFactor : b.vein;
    }
    if (this.kind === 'muscle' && !this.tq) r += this.muscleCaut ? b.muscleCauterized : b.muscle;
    return r;
  }

  override damageIndicated(): boolean {
    const v = this.physio.v;
    return v.temp < 35 || v.ph < 7.2 || v.coag > 1.5;
  }

  override apply(a0: Action | { t: 'triage'; id: TriageId } | { t: 'why'; i: number; choice: number }): ActionResult {
    if (a0.t === 'triage') return this.count1(this.doTriage(a0.id));
    if (a0.t === 'why') {
      if (this.phase !== 'ended') return this.no('Klausimai – po operacijos.');
      if (a0.i < 0 || a0.i >= THIGH_WHY.length || this.why[a0.i] !== null) return this.no('Jau atsakyta.');
      this.why[a0.i] = a0.choice;
      return this.yes('Atsakymas įrašytas.');
    }
    const a = a0 as Action;
    if (this.master && a.t === 'hint') return this.no('Meistro lygyje patarimų nėra.');
    if (a.t === 'begin' && this.triage.decided !== 'operate') return this.no('Pirma įvertinkite pacientą ir nuspręskite.');
    return this.count1(this.apply1(a));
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
    const leg = this.leg === 'R' ? 'dešinės' : 'kairės';
    if (id === 'look') {
      if (t.look) return this.waste('Jau apžiūrėta.');
      t.look = true;
      this.findings.push(`Apžiūra: ${leg} šlaunyje durtinė žaizda, virš jos – turniketas (uždėtas prieš ${this.tqMin} min.). Pėda blyški, pulso nėra. Pulsas ${v.hr.toFixed(0)}, AKS ${v.sbp.toFixed(0)}/${v.dbp.toFixed(0)}.`);
      return this.yes('Apžiūrėta.');
    }
    if (id === 'fast') {
      if (t.fast) return this.waste('Ultragarsas jau atliktas.');
      t.fast = true;
      this.findings.push('Ultragarsas: skysčio pilve, pleuroje ir širdiplėvėje nėra.');
      return this.yes('Ultragarsas atliktas.');
    }
    t.decided = id;
    if (!t.look) this.mDed.push({ points: 4, reason: 'Nuspręsta neapžiūrėjus paciento' });
    if (!t.fast) this.mDed.push({ points: 3, reason: 'Nuspręsta be ultragarso' });
    if (id === 'operate') return this.yes('Pacientas vežamas į operacinę.');
    if (id === 'ct') {
      // Turniketas ir aiškūs kraujagyslės sužalojimo požymiai – į operacinę; tyrimas tik prailgina išemiją (žaidimo parametras)
      this.critical.push('Pacientas su turniketu ir aiškiais kraujagyslės sužalojimo požymiais vežtas į kompiuterinę tomografiją');
      this.tqMin += 45;
      t.decided = 'operate';
      return this.err('Kompiuterinė tomografija: 45 min. ilgesnė išemija. Pacientas vežamas į operacinę.', 0);
    }
    this.critical.push('Pacientas su turniketu paliktas stebėti');
    this.finish({ survived: true, closed: false, reason: 'Turniketas paliktas neoperuojant: kojos išemija, koja prarasta.' });
    return this.err('Sprendimas priimtas.', 0);
  }

  private apply1(a: Action): ActionResult {
    if (a.t === 'noFasciotomy') {
      if (this.phase !== 'op') return this.no('Operacija dar neprasidėjo.');
      if (this.busy) return this.no(`Palaukite, kol baigsis: ${this.busy.label}.`);
      if (this.fasc) return this.no('Sprendimas jau priimtas.');
      this.fasc = 'no';
      const r = this.yes(`Nuspręsta fasciotomijos nedaryti (išemija ${Math.round(this.ischemiaMin())} min.).`);
      this.updateSteps();
      return r;
    }
    if (a.t === 'decide' || a.t === 'drain' || a.t === 'tempClose' || a.t === 'drainCheck' || a.t === 'chestDecide' || a.t === 'extendAbdomen') return this.no('Šiame atvejyje tokio veiksmo nėra.');
    return super.apply(a);
  }

  protected override prep(id: PrepId): ActionResult {
    const f = this.f;
    switch (id) {
      case 'fixKnife':
        return this.no('Peilio žaizdoje nėra: jis ištrauktas įvykio vietoje.');
      case 'tqCheck':
        if (this.tqChecked) return this.no('Turniketas jau patikrintas.');
        this.tqChecked = true;
        return this.yes(`Turniketas veiksmingas (pėdoje pulso nėra), uždėtas prieš ${this.tqMin} min. Laikas užrašytas.`);
      case 'prepWide':
      case 'prepNarrow':
        if (f.incision) return this.no('Laukas jau paruoštas, pjūvis padarytas.');
        if (f.prepWide !== null) return this.no('Laukas jau paruoštas.');
        f.prepWide = id === 'prepWide';
        return this.yes(f.prepWide ? 'Paruoštos abi kojos ir apatinė pilvo dalis (sveikos kojos poodinė vena – pakaitalui).' : 'Paruošta tik sužeista šlaunis.');
      default:
        return super.prep(id);
    }
  }

  protected override count(): ActionResult {
    if (this.busy) return this.no(`Palaukite, kol baigsis: ${this.busy.label}.`);
    if (!this.f.incision) return this.no('Pjūvis dar nepadarytas.');
    this.f.counted = true;
    return this.yes('Suskaičiuota: servetėlės, adatos ir instrumentai sutampa.');
  }

  protected override dryRun(tool: ToolId, target: TargetId, extent: number): ActionResult {
    const keys = ['tq', 'tqEarly', 'prox', 'dist', 'explored', 'inspectedArt', 'inspectedVein', 'thrombectomy', 'shunt', 'harvested', 'graft', 'veinRepaired', 'muscleCaut', 'pulseChecked', 'fasc', 'flowAt'] as const;
    const saved = Object.fromEntries(keys.map((k) => [k, this[k]]));
    const crit = this.critical.length;
    try {
      return super.dryRun(tool, target, extent);
    } finally {
      Object.assign(this, saved);
      this.critical.length = crit;
    }
  }

  protected override use(tool: ToolId, target: TargetId, extent = 1): ActionResult {
    void extent;
    const f = this.f;
    const dry = this.dry;
    const T = TARGET_BY_ID[target];
    const tl = TOOL_BY_ID[tool];
    if (this.phase !== 'op') return this.no('Operacija dar neprasidėjo.');
    if (!THIGH_TARGETS.includes(target)) return this.waste(`${T.lt}: šiame atvejyje operuojama šlaunis.`);
    if (!tl.allowed.includes(target)) {
      // Netinkamas instrumentas: kraujagyslių ir audinių sužalojimas
      if (this.master && !this.dry && this.inexact < 30) {
        const pp = Math.min(4, 30 - this.inexact);
        this.inexact += pp;
        this.mDed.push({ points: pp, reason: `Netikslus judesys: ${tl.lt} ant „${T.lt}“` });
      }
      this.wrongUses++;
      if (T.damage > 0) {
        this.deduct('penalty', T.damage, `${tl.lt} ant „${T.lt}“: sužalota`);
        return this.err(`${tl.lt} netinka: ${T.lt} sužalota (−${T.damage}).`, T.damage);
      }
      return this.err(`${tl.lt} čia netinka (−1).`, 1);
    }
    const vessel = !!this.artery || this.vein;
    switch (`${tool}@${target}`) {
      case 'scalpel@thighskin':
        if (f.incision) return this.waste('Pjūvis jau padarytas.');
        f.incision = true;
        f.checklistBeforeIncision = f.checklist;
        this.incisionExtent = 1;
        return this.yes('Išilginis pjūvis kirkšnyje virš arterijos: atidengta bendroji šlaunies arterija ties kirkšnies raiščiu.');
      case 'vascular@femProx':
        if (!f.incision) return this.no('Pirmiausia – pjūvis kirkšnyje.');
        if (this.prox) return this.waste('Arterija jau užspausta.');
        this.prox = true;
        return this.yes('Proksimalinė kontrolė: bendroji šlaunies arterija užspausta ties kirkšnies raiščiu.');
      case 'hands@tourniquet': {
        if (!this.tq) return this.waste('Turniketas jau atlaisvintas.');
        this.tq = false;
        f.knifeOut = true; // kraujavimo kontrolės laikas skaičiuojamas nuo turniketo atlaisvinimo
        if (!this.artery && this.flowAt === null) this.flowAt = this.time;
        if (!this.prox && vessel) {
          const b = this.B();
          const ml = this.artery ? b.burstArteryMl : b.burstVeinMl;
          if (!dry) {
            this.tqEarly = true;
            this.physio.burst(ml);
            this.critical.push('Turniketas atlaisvintas be proksimalinės kontrolės');
          }
          this.deduct('penalty', 15, 'Turniketas atlaisvintas be proksimalinės kontrolės: staigus kraujavimas');
          return this.err(`Turniketas atlaisvintas be proksimalinės kontrolės: staigus kraujavimas (~${ml} ml, −15).`, 15);
        }
        return this.yes(this.prox ? 'Turniketas atlaisvintas: arterija užspausta virš žaizdos.' : 'Turniketas atlaisvintas.');
      }
      case 'scalpel@thighwound':
        if (this.explored) return this.waste('Žaizda jau atverta.');
        this.explored = true;
        if (!this.prox && vessel) {
          if (!this.tq && !dry) this.physio.burst(this.artery ? 250 : 120);
          this.deduct('penalty', 5, 'Hematoma atverta be proksimalinės kontrolės');
          return this.err('Pjūvis per pulsuojančią hematomą be proksimalinės kontrolės (−5).', 5);
        }
        return this.yes('Žaizda praplėsta ir atverta: matomas kanalas raumenyje ir šlaunies kraujagyslės.');
      case 'vascular@femDist':
        if (!this.explored) return this.no('Pirmiausia atverkite žaizdą.');
        if (this.dist) return this.waste('Kraujagyslės jau užspaustos žemiau žaizdos.');
        this.dist = true;
        return this.yes('Distalinė kontrolė: kraujagyslės užspaustos žemiau sužalojimo.');
      case 'forceps@femart':
        if (!this.explored) return this.no('Pirmiausia atverkite žaizdą.');
        if (this.inspectedArt) return this.waste('Arterija jau apžiūrėta.');
        this.inspectedArt = true;
        return this.yes(this.artery ? `Pažeista ${ARTERY_LT[this.artery]}: durtinė žaizda per sienelę.` : 'Šlaunies arterija nepažeista.');
      case 'forceps@femvein':
        if (!this.explored) return this.no('Pirmiausia atverkite žaizdą.');
        if (this.inspectedVein) return this.waste('Vena jau apžiūrėta.');
        this.inspectedVein = true;
        return this.yes(this.vein ? 'Pažeista šlaunies vena.' : 'Šlaunies vena nepažeista.');
      case 'forceps@thighwound':
        if (!this.explored) return this.no('Pirmiausia atverkite žaizdą.');
        return this.waste('Žaizdos kanalas eina per raumenį.');
      case 'suction@thighwound':
        if (!this.explored) return this.no('Pirmiausia atverkite žaizdą.');
        f.suctioned = true;
        this.lastSuction = this.time;
        return this.yes('Kraujas išsiurbtas, laukas matomas.');
      case 'cautery@thighwound':
        if (!this.explored) return this.no('Pirmiausia atverkite žaizdą.');
        if (this.muscleCaut) return this.waste('Raumuo jau koaguliuotas.');
        this.muscleCaut = true;
        return this.yes('Kraujuojantis raumuo koaguliuotas.');
      case 'balloon@femart':
        if (!this.artery) return this.waste('Arterija nepažeista: krešulių šalinti nereikia.');
        if (!(this.prox && this.dist)) return this.no('Pirmiausia kontrolė virš ir žemiau sužalojimo.');
        if (this.thrombectomy) return this.waste('Krešuliai jau pašalinti.');
        this.thrombectomy = true;
        return this.yes('Fogarty kateteriu pašalinti krešuliai į abi puses, praplauta heparinizuotu tirpalu.');
      case 'shunt@femart':
        if (!this.artery) return this.waste('Arterija nepažeista: šunto nereikia.');
        if (!(this.prox && this.dist)) return this.no('Pirmiausia kontrolė virš ir žemiau sužalojimo.');
        if (this.artRestored()) return this.waste('Kraujotaka jau atkurta.');
        this.shunt = true;
        this.flowAt ??= this.time;
        if (!this.thrombectomy) this.deduct('technique', 3, 'Šuntas įstatytas nepašalinus krešulių: gali užsitrombuoti', 'JTS CPG ID46');
        if (this.artery === 'pfa') this.deduct('technique', 2, 'Giliojoje šlaunies arterijoje šuntas dažnai užsitrombuoja', 'JTS CPG ID46');
        return this.yes('Įstatytas laikinas šuntas: kojos kraujotaka atkurta.');
      case 'scalpel@saphenous':
        if (this.harvested) return this.waste('Vena jau paimta.');
        if (!this.artery) return this.waste('Arterija nepažeista: pakaitalo nereikia.');
        this.harvested = true;
        if (f.prepWide === false) this.deduct('technique', 3, 'Sveika koja nebuvo paruošta: venai paimti teko perruošti lauką');
        return this.yes('Paimta sveikos kojos didžioji poodinė vena, apversta (vožtuvai) ir praplėsta heparinizuotu tirpalu.');
      case 'needle@femart':
        if (!this.artery) return this.waste('Arterija nepažeista.');
        if (!(this.prox && this.dist)) return this.no('Pirmiausia kontrolė virš ir žemiau sužalojimo.');
        if (this.graft) return this.waste('Pakaitalas jau įsiūtas.');
        if (!this.harvested) return this.no('Pašalinus pažeistą segmentą galai nesueina be įtampos: reikia pakaitalo (paimkite sveikos kojos didžiąją poodinę veną).');
        this.graft = true;
        this.shunt = false;
        this.flowAt ??= this.time;
        if (!this.thrombectomy) this.deduct('technique', 3, 'Pakaitalas įsiūtas nepašalinus krešulių', 'JTS CPG ID46');
        if (this.damageIndicated()) this.deduct('technique', 5, 'Ilga rekonstrukcija šąlančiam ar rūgštėjančiam pacientui: tiko laikinas šuntas', 'JTS CPG ID46');
        return this.yes('Įsiūtas pakaitalas iš apverstos didžiosios poodinės venos: kojos kraujotaka atkurta.');
      case 'needle@femvein':
        if (!this.vein) return this.waste('Vena nepažeista.');
        if (!(this.prox && this.dist)) return this.no('Pirmiausia kontrolė virš ir žemiau sužalojimo.');
        if (this.veinRepaired) return this.waste('Vena jau susiūta.');
        this.veinRepaired = true;
        if (this.artery && !this.artRestored()) this.deduct('technique', 3, 'Vena siūta prieš atkuriant arterijos kraujotaką', 'JTS CPG ID46');
        return this.yes('Šlaunies venos žaizda susiūta.');
      case 'hands@foot':
        if (this.tq) return this.no('Turniketas dar užveržtas: pėdoje pulso nėra.');
        if (!this.flowOk()) return this.no('Doplerio signalo pėdoje nėra: arterijos kraujotaka neatkurta.');
        if (this.pulseChecked) return this.waste('Pulsas jau patikrintas.');
        this.pulseChecked = true;
        return this.yes('Pėdoje čiuopiamas pulsas, aiškus Doplerio signalas.');
      case 'scalpel@calf':
        if (this.fasc) return this.waste('Sprendimas dėl fasciotomijos jau priimtas.');
        this.fasc = 'done';
        return this.yes(`Atlikta blauzdos fasciotomija (išemija ${Math.round(this.ischemiaMin())} min.).`);
      case 'stapler@thighskin':
        if (!f.incision) return this.no('Pjūvis dar nepadarytas.');
        if (f.skinClosed) return this.waste('Jau uždaryta.');
        if (dry) return this.yes('Pjūvis uždarytas.');
        f.fasciaClosed = true;
        f.skinClosed = true;
        this.updateSteps();
        this.tryCloseEnd();
        return this.yes('Kirkšnies pjūvis uždarytas.');
      default:
        return this.waste('Čia to daryti nereikia.');
    }
  }

  protected override stepCondition(n: number): boolean {
    const f = this.f;
    switch (n) {
      case 1: return this.tqChecked;
      case 2: return f.checklist && f.bloodOrdered && f.antibiotic && f.warming;
      case 3: return f.prepWide === true;
      case 4: return f.incision;
      case 5: return this.prox;
      case 6: return !this.tq && !this.tqEarly;
      case 7: return this.explored && (this.kind === 'muscle' || this.dist);
      case 8: return f.paused;
      case 9: return this.inspectedArt && this.inspectedVein && (!this.artery || this.thrombectomy);
      case 10:
        if (this.kind === 'muscle') return this.muscleCaut;
        return (!this.artery || this.artRestored()) && (!this.vein || this.veinRepaired);
      case 11: return this.pulseChecked;
      case 12: return this.fasc !== null;
      case 13: return f.counted;
      case 14: return f.skinClosed;
      default: return false;
    }
  }

  protected override prereqOf(n: number): number[] {
    return ({ 5: [4], 6: [5], 7: [4], 9: [7], 10: [9], 11: [10, 6], 14: [13, 11] } as Record<number, number[]>)[n] ?? [];
  }

  protected override beforeOf(n: number): number[] {
    return ({ 1: [4], 2: [4] } as Record<number, number[]>)[n] ?? [];
  }

  protected override tryCloseEnd(): void {
    const f = this.f;
    if (!f.skinClosed) return;
    let reason = '';
    const bleed = this.baseBleed() * this.physio.v.coag;
    if (this.tq) {
      this.critical.push('Paliktas užveržtas turniketas');
      this.deduct('penalty', 30, 'Pjūvis uždarytas palikus užveržtą turniketą: kojos išemija');
    }
    if (bleed > 20) reason = `Uždaryta nesustabdžius kraujavimo (${bleed.toFixed(0)} ml/min): pacientas mirė po operacijos.`;
    else {
      if (this.artery && !this.artRestored()) {
        this.critical.push('Arterijos kraujotaka neatkurta');
        this.deduct('penalty', 40, 'Arterijos kraujotaka neatkurta: kojos išemija, amputacija');
      }
      if (this.vein && !this.veinRepaired) this.deduct('penalty', 10, 'Šlaunies vena nesutvarkyta');
      if (this.fasciotomyIndicated() && this.fasc !== 'done') {
        this.critical.push('Praleista fasciotomija');
        this.deduct('penalty', 20, `Po ${Math.round(this.ischemiaMin())} min. išemijos fasciotomija nepadaryta: blauzdos ertmių sindromas`, 'JTS CPG ID46; Feliciano 2017');
      }
      if (this.physio.v.sbp < this.c.physiologyGame.closeMinSbp) reason = `Uždaryta esant AKS ${this.physio.v.sbp.toFixed(0)}: nepakankamai perpilta kraujo, pacientas mirė po operacijos.`;
    }
    if (reason) this.finish({ survived: false, closed: true, reason });
    else this.finish({ survived: true, closed: true, reason: this.artery && !this.artRestored() ? 'Pacientas gyvas, bet koja be kraujotakos.' : 'Pacientas gyvas, koja gauna kraujo, pjūvis uždarytas.' });
  }

  protected override finish(o: Outcome): void {
    if (this.phase === 'ended') return;
    if (!o.survived && !this.critical.length) this.critical.push(/kraujav|šokas/i.test(o.reason) ? 'Nesustabdytas kraujavimas' : 'Pacientas mirė');
    super.finish(o);
  }

  masterScore(): MasterScore {
    const base = this.score();
    const md = [...this.mDed];
    if (this.why.some((x) => x !== null)) {
      THIGH_WHY.forEach((w, i) => {
        if (this.why[i] !== w.correct) md.push({ points: 4, reason: `Neteisingas pagrindimas: ${w.q}`, source: w.source });
      });
    }
    let total = Math.max(0, base.total - md.reduce((s, d) => s + d.points, 0));
    const critical = [...new Set(this.critical)];
    if (critical.length) total = Math.min(total, 30);
    const survived = this.outcome ? this.outcome.survived : base.survived;
    return { ...base, total: Math.round(total * 10) / 10, survived, passed: critical.length === 0 && survived && !!this.outcome?.closed && total >= 60, critical, masterDeductions: md };
  }

  info(): MasterInfo {
    return {
      triage: { ...this.triage }, findings: [...this.findings], pringleS: 0, pringleOverS: 0, critical: [...new Set(this.critical)],
      decisions: this.decisions, why: [...this.why], complications: [], bileVisible: false, newBleedAt: null, caseId: 'thigh', questions: THIGH_WHY,
    };
  }

  thighInfo(): ThighInfo {
    return {
      kind: this.kind, leg: this.leg, artery: this.artery, vein: this.vein, tq: this.tq, tqChecked: this.tqChecked, tqEarly: this.tqEarly,
      tqMin: this.tqMin, ischemiaMin: Math.round(this.ischemiaMin()), fasciotomyIndicated: this.fasciotomyIndicated(),
      prox: this.prox, dist: this.dist, explored: this.explored, inspectedArt: this.inspectedArt, inspectedVein: this.inspectedVein,
      thrombectomy: this.thrombectomy, shunt: this.shunt, harvested: this.harvested, graft: this.graft, veinRepaired: this.veinRepaired,
      muscleCaut: this.muscleCaut, pulseChecked: this.pulseChecked, fasc: this.fasc,
    };
  }

  override snapshot(eventsTail = 40): Snapshot & { thigh: ThighInfo; master?: MasterInfo; masterScore?: MasterScore | null } {
    const s = super.snapshot(eventsTail);
    const R = this.artery && !this.artRestored() && !this.tq && !(this.prox && this.dist);
    const base = { ...s, arterial: !!R, thigh: this.thighInfo() };
    return this.master ? { ...base, master: this.info(), masterScore: this.phase === 'ended' ? this.masterScore() : null } : base;
  }
}
