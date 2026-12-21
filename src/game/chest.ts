import { mulberry32 } from '../sim/rng';
import type { CaseData } from './caseTypes';
import { Game, type Action, type ActionResult, type Outcome, type Snapshot } from './engine';
import { TARGET_BY_ID, TOOL_BY_ID, type TargetId, type ToolId } from './data';
import type { MasterInfo, MasterScore, TriageId, WhyQuestion } from './master';
import { CHEST_ORGANS, classify, describeEntry, type StabPoint } from './stab';

/**
 * Durtinė krūtinės žaizda (medicinos skirtuko 5 atvejis, tik peilis): pažeisti organai – iš 1000 dūrių anatomijos.
 * Plautis: pleuros drenas sužalotoje pusėje, dreno kiekio stebėjimas; jei iškart daugiau kaip 1500 ml – krūtinė atveriama.
 * Širdis ar didžiosios kraujagyslės: krūtinkaulio perpjovimas, širdiplėvės atvėrimas (tamponada), pirštas ant žaizdos, siūlė.
 * Krūtinė atveriama perpjaunant krūtinkaulį (žaidimo supaprastinimas, needs_review). Skaičiai – žaidimo parametrai.
 */

export const CHEST_WHY: WhyQuestion[] = [
  {
    q: 'Kodėl po dreno įstatymo būtina pažiūrėti, kiek ištekėjo kraujo?',
    options: [
      'Kad būtų galima užrašyti ligos istorijoje',
      'Jei iškart ištekėjo daugiau kaip 1500 ml, kraujavimas didelis – krūtinę reikia atverti',
      'Drenas pats sustabdo bet kokį kraujavimą',
    ],
    correct: 1,
    source: 'Medicinos skirtukas (5 atvejis)',
  },
  {
    q: 'Kodėl sužeidus širdį pirma atveriama širdiplėvė?',
    options: [
      'Širdiplėvėje susikaupęs kraujas spaudžia širdį (tamponada) – ji negali prisipildyti',
      'Kad būtų lengviau matyti plaučius',
      'Širdiplėvė visada atveriama paskutinė',
    ],
    correct: 0,
    source: 'Medicinos skirtukas (5 atvejis)',
  },
  {
    q: 'Kodėl peilis traukiamas tik operacinėje, matant žaizdą?',
    options: [
      'Kad niekas nepamatytų žaizdos',
      'Peilio traukti nereikia',
      'Peilis gali užspausti kraujuojančią žaizdą; ištrauktas be kontrolės – staigus kraujavimas',
    ],
    correct: 2,
    source: 'Vanderbilt',
  },
];

const VESSELS: TargetId[] = ['aortaT', 'pulmTrunk', 'svc'];
type Side = 'R' | 'L';

export class ChestGame extends Game {
  /** Širdis nesužeista, bet sužeista didžioji kraujagyslė: 8 žingsnis – šoninis spaustukas, ne pirštas. */
  static caseFor(c: CaseData, st: StabPoint): CaseData {
    const hit = st.hits.map((h) => h[0]);
    if (classify(st) !== 'heart' || hit.includes('heart')) return c;
    const vessels = VESSELS.filter((v) => hit.includes(v));
    const cc = structuredClone(c);
    const s8 = cc.steps.find((x) => x.id === 'finger');
    if (s8) {
      s8.lt = 'Užspausti kraujagyslę';
      s8.tools = 'Kraujagyslinis spaustukas';
      s8.hint = { ...s8.hint, what: 'Uždėkite šoninį spaustuką ant sužeistos kraujagyslės.', with: 'Kraujagyslinis spaustukas.', where: vessels.length ? vessels : ['aortaT'] };
    }
    return cc;
  }

  readonly kind: 'lung' | 'heart' | 'chestwall';
  readonly master: boolean;
  readonly side: Side;
  triage: MasterInfo['triage'] = { look: false, fast: false, decided: null };
  findings: string[] = [];
  decisions = 0;
  why: (number | null)[] = CHEST_WHY.map(() => null);
  /** Kraujas pleuros ertmėse (ml), dar neišleistas. */
  hemo = { R: 0, L: 0 };
  /** Per drenus ištekėjo (ml) ir kiek ištekėjo iškart įstačius. */
  drained = { R: 0, L: 0 };
  drainInitial = { R: 0, L: 0 };
  drains = { R: false, L: false };
  checked = false;
  decision: 'open' | 'observe' | null = null;
  pericardOpen = false;
  /** Kraujas širdiplėvėje (ml) – tamponada. */
  pericardMl = 0;
  finger = false;
  clamped: TargetId[] = [];
  nonOperative = false;
  /** Pjūvis pratęstas į pilvą (pažeisti ir pilvo organai). */
  abdomenOpen = false;
  private mDed: { points: number; reason: string; source?: string }[] = [];
  private inexact = 0;

  constructor(c: CaseData, seed: number, opts: { stab: StabPoint; master?: boolean }) {
    super(ChestGame.caseFor(c, opts.stab), seed, {});
    const st = opts.stab;
    (this as unknown as { stab: StabPoint | null }).stab = st;
    const cls = classify(st);
    this.kind = cls === 'heart' ? 'heart' : cls === 'lung' ? 'lung' : 'chestwall';
    this.master = !!opts.master;
    if (!this.master) this.triage.decided = 'operate';
    // Visi peilio kanalo organai: krūtinės ir (per diafragmą) pilvo
    const inj = st.hits.map((h) => h[0]);
    const lungSide: Side | null = inj.includes('lungL') && !inj.includes('lungR') ? 'L' : inj.includes('lungR') ? 'R' : null;
    this.side = lungSide ?? (st.e[0] > 0 ? 'L' : 'R');
    // Pažeisti krūtinės organai – papildomi sužalojimai (rasti ir susiūti); pilvo organai šiame atvejyje nevertinami
    (this as unknown as { variant: Game['variant'] }).variant = {
      id: `stab-${st.i}`,
      lt: `Durtinė krūtinės žaizda ${describeEntry(st)}`,
      secondary: inj[0] ?? null,
      secondaries: inj,
    };
    // Kraujas pleuroje atvykus: priklauso nuo plaučio sužalojimo gylio (žaidimo parametras)
    const B = this.B();
    const rate = this.sideRate(this.side, true);
    this.hemo[this.side] = Math.round(this.kind === 'heart' ? 250 : rate * B.arrivalMin! + 100);
    if (this.kind === 'heart') this.pericardMl = 120;
    void mulberry32;
    this.events.length = 0;
    this.log('info', `Atvejis: durtinė krūtinės žaizda ${describeEntry(st)}, peilis žaizdoje.`);
  }

  /** Pažeisti pilvo organai (per diafragmą). */
  abdSecs(): TargetId[] {
    return this.secs().filter((t) => !CHEST_ORGANS.includes(t));
  }

  override region(): 'abdomen' | 'chest' {
    // Atvėrus pilvą – pilvo vaizdas, kol pilvo žaizdos nesusiūtos
    return this.abdomenOpen && this.abdSecs().some((t) => !this.f.secRepaired.includes(t)) ? 'abdomen' : 'chest';
  }

  private B(): Record<string, number> {
    const b = this.c.bleeding as unknown as Record<string, number>;
    return { arrivalMin: 22, ...b };
  }

  /** Plaučio žaizdos gylis (mm), kiek peilis įsmigo į plautį. */
  private lungDepth(t: TargetId): number {
    const h = this.stab!.hits.find((x) => x[0] === t);
    return h ? Math.max(0, this.stab!.len - h[1]) : 0;
  }

  /** Kraujavimas į vieną pleuros pusę (ml/min). */
  private sideRate(side: Side, ignoreKnife = false): number {
    const B = this.B();
    const f = this.f;
    let r = 2;
    const lung: TargetId = side === 'R' ? 'lungR' : 'lungL';
    for (const t of this.secs()) {
      if (f.secRepaired.includes(t)) continue;
      if (t === lung) r += Math.min(B.lungMax!, B.lungBase! + B.lungPerMm! * this.lungDepth(t));
      if (t === 'ita' && (this.stab!.e[0] > 0 ? 'L' : 'R') === side) r += B.ita!;
    }
    // Atvėrus širdiplėvę kraujas iš širdies teka į kairę pleurą
    if (side === 'L' && this.pericardOpen) r += this.cardiacRate();
    if (!f.knifeOut && !ignoreKnife) r *= B.knifeInFactor!;
    return r;
  }

  private cardiacRate(): number {
    const B = this.B();
    const f = this.f;
    let r = 0;
    for (const t of this.secs()) {
      if (f.secRepaired.includes(t)) continue;
      if (t === 'heart') r += this.finger ? B.heartFinger! : B.heart!;
      if (VESSELS.includes(t)) r += this.clamped.includes(t) ? B.heartFinger! : B.vessel!;
    }
    return f.knifeOut ? r : r * B.knifeInFactor!;
  }

  // ---------- Veiksmai ----------

  override apply(a: Action | { t: 'triage'; id: TriageId } | { t: 'why'; i: number; choice: number }): ActionResult {
    if (a.t === 'triage') return this.count1(this.doTriage(a.id));
    if (a.t === 'why') {
      if (this.phase !== 'ended') return this.no('Klausimai – po operacijos.');
      if (a.i < 0 || a.i >= CHEST_WHY.length || this.why[a.i] !== null) return this.no('Jau atsakyta.');
      this.why[a.i] = a.choice;
      return this.yes('Atsakymas įrašytas.');
    }
    if (this.master && a.t === 'hint') return this.no('Meistro lygyje patarimų nėra.');
    if (a.t === 'begin' && this.triage.decided !== 'operate') return this.no('Pirma įvertinkite pacientą ir nuspręskite.');
    if (a.t === 'decide' || a.t === 'tempClose' || a.t === 'drain') return this.no('Šiame atvejyje tokio veiksmo nėra.');
    if (a.t === 'drainCheck') {
      const r = this.drainCheck();
      this.updateSteps();
      return this.count1(r);
    }
    if (a.t === 'extendAbdomen') {
      if (!this.f.peritoneumOpen) return this.no('Pirma atverkite krūtinę.');
      if (!this.abdSecs().length) return this.no('Pilvo organai nepažeisti.');
      if (this.abdomenOpen) return this.no('Pilvas jau atvertas.');
      this.abdomenOpen = true;
      this.log('info', 'Pjūvis pratęstas į pilvą.');
      return this.count1(this.yes('Pjūvis pratęstas į pilvą: matomi pilvo organai.'));
    }
    if (a.t === 'chestDecide') {
      const r = this.chestDecide(a.choice);
      this.updateSteps();
      return this.count1(r);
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
    const v = this.physio.v;
    if (id === 'look') {
      if (t.look) return this.waste('Jau apžiūrėta.');
      t.look = true;
      this.findings.push(`Apžiūra: peilis įsmigęs krūtinėje ${describeEntry(this.stab!)}. Kvėpavimas ${this.kind === 'heart' ? 'tolygus' : `susilpnėjęs ${this.side === 'R' ? 'dešinėje' : 'kairėje'}`}${this.kind === 'heart' ? ', kaklo venos išsipūtusios' : ''}. Pulsas ${v.hr.toFixed(0)}, AKS ${v.sbp.toFixed(0)}/${v.dbp.toFixed(0)}.`);
      return this.yes('Apžiūrėta.');
    }
    if (id === 'fast') {
      if (t.fast) return this.waste('Ultragarsas jau atliktas.');
      t.fast = true;
      this.findings.push(this.kind === 'heart' ? 'Ultragarsas: skystis širdiplėvėje.' : `Ultragarsas: skystis ${this.side === 'R' ? 'dešinėje' : 'kairėje'} pleuroje.`);
      return this.yes('Ultragarsas atliktas.');
    }
    t.decided = id;
    if (!t.look) this.mDed.push({ points: 4, reason: 'Nuspręsta neapžiūrėjus paciento' });
    if (!t.fast) this.mDed.push({ points: 3, reason: 'Nuspręsta be ultragarso' });
    if (id === 'operate') return this.yes('Pacientas vežamas į operacinę.');
    this.critical.push(id === 'ct' ? 'Nestabilus pacientas išvežtas į kompiuterinę tomografiją' : 'Nestabilus pacientas paliktas stebėti');
    this.physio.v.dead = true;
    this.physio.v.deathReason = 'Pacientas su durtine krūtinės žaizda turėjo būti gydomas iškart operacinėje.';
    this.finish({ survived: false, closed: false, reason: this.physio.v.deathReason });
    return this.err('Sprendimas priimtas.', 0);
  }

  private drainCheck(): ActionResult {
    if (this.phase !== 'op') return this.no('Operacija dar neprasidėjo.');
    if (!this.drains.R && !this.drains.L) return this.no('Drenas dar neįstatytas.');
    this.checked = true;
    const part = (s: Side) => this.drains[s] ? `${s === 'R' ? 'Dešinysis' : 'Kairysis'} drenas: iškart ${this.drainInitial[s].toFixed(0)} ml, iš viso ${this.drained[s].toFixed(0)} ml` : '';
    const msg = [part('R'), part('L')].filter(Boolean).join('; ');
    this.log('info', msg);
    return this.yes(msg);
  }

  private chestDecide(choice: 'open' | 'observe'): ActionResult {
    if (this.phase !== 'op') return this.no('Operacija dar neprasidėjo.');
    if (this.decision) return this.no('Sprendimas jau priimtas.');
    if (this.kind === 'heart' && choice === 'observe') {
      this.decision = 'observe';
      this.critical.push('Širdies žaizda nestebima – reikia atverti krūtinę');
      this.physio.v.dead = true;
      this.physio.v.deathReason = 'Širdies tamponada: krūtinė neatverta, širdis sustojo.';
      this.finish({ survived: false, closed: false, reason: this.physio.v.deathReason });
      return this.err('Sprendimas priimtas.', 0);
    }
    if (choice === 'observe' && !this.drains[this.side]) return this.no(`Pirma įstatykite pleuros dreną sužalotoje (${this.side === 'R' ? 'dešinėje' : 'kairėje'}) pusėje.`);
    if (!this.checked && this.master) this.critical.push('Sprendimas priimtas nepažiūrėjus dreno kiekio');
    if (!this.checked) this.deduct('penalty', 15, 'Nestebimas dreno kiekis: sprendimas priimtas nepažiūrėjus, kiek ištekėjo', 'Medicinos skirtukas (5 atvejis)');
    this.decision = choice;
    const initial = Math.max(this.drainInitial.R, this.drainInitial.L);
    const need = this.kind === 'heart' || initial >= this.B().openRule!;
    if (choice === 'observe') {
      if (need) {
        this.critical.push('Delsta atverti krūtinę, nors iškart ištekėjo daugiau kaip 1500 ml');
        this.physio.v.dead = true;
        this.physio.v.deathReason = 'Krūtinė neatverta: kraujavimas iš plaučio tęsėsi, pacientas nukraujavo.';
        this.finish({ survived: false, closed: false, reason: this.physio.v.deathReason });
        return this.err('Sprendimas priimtas.', 0);
      }
      // Stebima: drenas lieka, peilis ištraukiamas operacinėje, kraujavimas iš plaučio sustoja (žaidimo supaprastinimas)
      this.nonOperative = true;
      for (let i = 6; i < this.stepAt.length; i++) if (this.stepAt[i] === null) this.stepAt[i] = this.time;
      // Neoperuojant: nėra ką skaičiuoti, žaizda sutvarkoma, kraujavimas laikomas sustojusiu (needs_review)
      this.f.knifeOut = true;
      this.f.counted = true;
      if (this.bleedControlledAt === null) this.bleedControlledAt = this.opTime;
      // Krūtinės sužalojimai gydomi drenu; pilvo (per diafragmą) – ne: stebint jie lieka nesutvarkyti
      const missed = this.abdSecs().filter((t) => !this.f.secRepaired.includes(t));
      for (const t of this.secs()) if (!missed.includes(t) && !this.f.secRepaired.includes(t)) this.f.secRepaired.push(t);
      this.syncSec();
      if (missed.length) {
        const names = missed.map((t) => TARGET_BY_ID[t].lt).join(', ');
        this.critical.push(`Praleistas pilvo sužalojimas per diafragmą: ${names}`);
        this.deduct('penalty', 30, `Peilis perėjo diafragmą, bet pilvas neištirtas: liko nesutvarkyta ${names}. Diafragmos žaizda gali neužgyti, ilgainiui pro ją į krūtinę patenka pilvo organai`, 'Ahmad ir kt., BMJ 2007 (PMC1790778)');
        this.finish({ survived: true, closed: true, reason: `Stebima, bet praleista: ${names}. Pacientą teks operuoti dar kartą.` });
        return this.err('Sprendimas: stebėti.', 0);
      }
      this.finish({ survived: true, closed: true, reason: `Stebima: drenas ${this.side === 'R' ? 'dešinėje' : 'kairėje'}, iškart ištekėjo ${initial.toFixed(0)} ml (mažiau kaip 1500 ml), peilis ištrauktas operacinėje.` });
      return this.yes('Sprendimas: stebėti.');
    }
    if (!need) this.deduct('penalty', 5, `Krūtinė atverta, nors iškart ištekėjo ${initial.toFixed(0)} ml (mažiau kaip 1500 ml)`, 'Medicinos skirtukas (5 atvejis)');
    return this.yes('Sprendimas: atverti krūtinę.');
  }

  protected override use(tool: ToolId, target: TargetId, extent = 1): ActionResult {
    const f = this.f;
    const op = this.phase === 'op';
    const T = TARGET_BY_ID[target];
    const secs = this.secs();
    const dry = this.dry;
    if (this.master && op && !dry && this.inexact < 30 && !TOOL_BY_ID[tool].allowed.includes(target)) {
      const p = Math.min(4, 30 - this.inexact);
      this.inexact += p;
      this.mDed.push({ points: p, reason: `Netikslus judesys: ${TOOL_BY_ID[tool].lt} ant „${T.lt}“` });
    }
    if (op) {
      const inside = T.inside && target !== 'chest';
      if (inside && !f.peritoneumOpen) return this.no(`${T.lt}: dar nepasiekiama, krūtinė neatverta.`);
      switch (`${tool}@${target}`) {
        case 'tube@drainR':
        case 'tube@drainL': {
          const s: Side = target === 'drainR' ? 'R' : 'L';
          if (this.drains[s]) return this.waste('Drenas jau įstatytas.');
          if (!dry) {
            this.drains[s] = true;
            f.drains[s] = true;
            this.drainInitial[s] = this.hemo[s];
            this.drained[s] += this.hemo[s];
            this.hemo[s] = 0;
          }
          const injured = s === this.side || f.peritoneumOpen;
          if (!injured) {
            this.deduct('penalty', 3, 'Drenas įstatytas ne sužalotoje pusėje');
            return this.err('Drenas įstatytas, bet ne toje pusėje (−3).', 3);
          }
          return this.yes(`Pleuros drenas įstatytas ${s === 'R' ? 'dešinėje' : 'kairėje'}.`);
        }
        case 'scalpel@skin':
          if (this.kind !== 'heart' && this.decision !== 'open') return this.no('Pirma nuspręskite, ar atverti krūtinę.');
          break;
        case 'saw@sternum':
          if (!f.incision) return this.no('Pirma reikia odos pjūvio.');
          if (f.peritoneumOpen) return this.waste('Krūtinkaulis jau perpjautas.');
          f.peritoneumOpen = true;
          return this.yes('Krūtinkaulis perpjautas.');
        case 'retractor@chest':
        case 'retractor@sternum':
          if (!f.peritoneumOpen) return this.no('Pirma perpjaukite krūtinkaulį.');
          if (f.retractor) return this.waste('Skėtiklis jau įstatytas.');
          f.retractor = true;
          return this.yes('Skėtiklis įstatytas, krūtinė atverta.');
        case 'scissors@pericardium':
          if (this.pericardOpen) return this.waste('Širdiplėvė jau atverta.');
          if (!dry) {
            this.pericardOpen = true;
            this.pericardMl = 0;
          }
          if (!secs.includes('heart') && !f.secFound.includes('heart')) return this.yes('Širdiplėvė atverta: kraujo nėra.');
          if (!dry && !f.secFound.includes('heart') && secs.includes('heart')) {
            f.secFound.push('heart');
            f.inspected.push('heart');
            this.syncSec();
          }
          return this.yes('Širdiplėvė atverta: išsiliejo kraujas, matoma širdies žaizda.');
        case 'hands@heart':
          if (!this.pericardOpen) return this.no('Pirma atverkite širdiplėvę.');
          if (!secs.includes('heart') || f.secRepaired.includes('heart')) return this.waste('Širdis neplyšusi.');
          if (this.finger) return this.waste('Žaizda jau užspausta.');
          this.finger = true;
          return this.yes('Širdies žaizda užspausta pirštu.');
        case 'needle@heart':
          if (!this.pericardOpen) return this.no('Pirma atverkite širdiplėvę.');
          if (secs.includes('heart') && !this.finger && !dry) this.deduct('technique', 3, 'Širdis siūta neužspaudus žaizdos pirštu: daug kraujo lauke');
          break;
        case 'hands@knife':
          if (f.knifeOut) return this.waste('Peilis jau ištrauktas.');
          if (!f.peritoneumOpen && this.decision !== 'observe') {
            f.knifeOut = true;
            f.knifeEarly = true;
            if (!dry) this.physio.burst(this.B().knifeOutBurstMl!);
            this.deduct('penalty', 15, 'Peilis ištrauktas neatvėrus krūtinės');
            return this.err('Peilis ištrauktas neatvėrus krūtinės: staigus kraujavimas (−15).', 15);
          }
          f.knifeOut = true;
          return this.yes('Peilis ištrauktas matant jo kelią.');
        case 'needle@sternum':
          if (!f.peritoneumOpen) return this.no('Krūtinkaulis neperpjautas.');
          if (f.fasciaClosed) return this.waste('Krūtinkaulis jau sutvirtintas.');
          f.fasciaClosed = true;
          f.retractor = false;
          return this.yes('Krūtinkaulis sutvirtintas vielomis.');
        case 'forceps@heart':
        case 'forceps@lungR':
        case 'forceps@lungL':
          if (!secs.includes(target)) {
            if (f.inspected.includes(target)) return this.waste(`${T.lt} jau apžiūrėta.`);
            f.inspected.push(target);
            return this.yes(`${T.lt}: sveika.`);
          }
          break;
        case 'cautery@chest':
          this.lastSuction = this.time;
          f.suctioned = true;
          return this.yes('Kraujavimo vietos koaguliuotos, krūtinė išsiurbta.');
        case 'suction@chest':
          this.lastSuction = this.time;
          f.suctioned = true;
          return this.yes('Krūtinė išsiurbta.');
        default:
          if (tool === 'vascular' && VESSELS.includes(target)) {
            if (this.clamped.includes(target)) return this.waste('Jau užspausta.');
            if (!dry) this.clamped.push(target);
            if (secs.includes(target) && !f.secFound.includes(target) && !dry) {
              f.secFound.push(target);
              this.syncSec();
            }
            return this.yes(`${T.lt}: šoninis spaustukas uždėtas.`);
          }
          if (tool === 'needle' && VESSELS.includes(target) && secs.includes(target) && !this.clamped.includes(target)) {
            if (!dry) this.critical.push('Didelė kraujagyslė siūta be kontrolės');
            this.deduct('penalty', 10, `${T.lt}: siūta be kontrolės`);
            return this.err('Siūta be kontrolės – kraujavimas nesustabdomas (−10).', 10);
          }
          if (tool === 'stapler' && (target === 'lungR' || target === 'lungL') && secs.includes(target)) {
            if (!f.secFound.includes(target)) return this.waste(`${T.lt}: žaizda dar nerasta – pirma apžiūrėkite.`);
            if (f.secRepaired.includes(target)) return this.waste('Jau susiūta.');
            if (!dry) {
              f.secRepaired.push(target);
              this.syncSec();
            }
            return this.yes(`${T.lt}: žaizdos kanalas atvertas ir susiūtas aparatu.`);
          }
          break;
      }
    }
    return super.use(tool, target, extent);
  }

  /** Bandomasis vykdymas neturi keisti krūtinės būsenos. */
  protected override dryRun(tool: ToolId, target: TargetId, extent: number): ActionResult {
    const saved = { hemo: { ...this.hemo }, drained: { ...this.drained }, di: { ...this.drainInitial }, drains: { ...this.drains }, po: this.pericardOpen, pm: this.pericardMl, fi: this.finger, cl: [...this.clamped], md: this.mDed.length, inexact: this.inexact, crit: this.critical.length };
    try {
      return super.dryRun(tool, target, extent);
    } finally {
      Object.assign(this, { hemo: saved.hemo, drained: saved.drained, drainInitial: saved.di, drains: saved.drains, pericardOpen: saved.po, pericardMl: saved.pm, finger: saved.fi, clamped: saved.cl, inexact: saved.inexact });
      this.mDed.length = saved.md;
      this.critical.length = saved.crit;
    }
  }

  // ---------- Laikas ----------

  protected override stepOnce(): void {
    const wasPrep = this.phase === 'prep';
    super.stepOnce();
    if (wasPrep && this.phase === 'op' && this.triage.decided !== 'operate') {
      this.triage.decided = 'operate';
      if (this.master) this.mDed.push({ points: 8, reason: 'Delsta spręsti: laikas baigėsi, sprendimą priėmė kiti' });
    }
    if (this.phase === 'ended') return;
    const dt = 0.05 / 60;
    for (const s of ['R', 'L'] as Side[]) {
      const ml = this.sideRate(s) * dt;
      if (this.drains[s] || this.f.peritoneumOpen) this.drained[s] += ml;
      else this.hemo[s] += ml;
    }
    // Širdiplėvė: kol neatverta, kraujas kaupiasi joje (tamponada)
    if (!this.pericardOpen && this.kind === 'heart') this.pericardMl = Math.min(this.B().pericardCap! * 1.6, this.pericardMl + this.cardiacRate() * dt);
  }

  protected override extraSbpDrop(): number {
    // Tamponada: kuo daugiau kraujo širdiplėvėje, tuo labiau krinta spaudimas; atvėrus – praeina
    if (this.pericardOpen || this.kind !== 'heart') return 0;
    return Math.min(45, Math.max(0, this.pericardMl - 60) * this.B().tamponadeSbpPerMl!);
  }

  override baseBleed(opts: { releaseHands?: boolean } = {}): number {
    if (!this.stab || !this.hemo) return 0;
    const fingerWas = this.finger;
    if (opts.releaseHands) this.finger = false;
    let r = this.sideRate('R') + this.sideRate('L') + (this.pericardOpen ? 0 : this.cardiacRate());
    // Pilvo organų kraujavimas (žaidimo parametrai)
    const ABD: Record<string, number> = { liver: 60, spleen: 60, ivc: 150, aorta: 200, kidney: 40, kidneyL: 40, stomach: 15, bowel: 12, duodenum: 12, pancreas: 25, diaphragm: 8 };
    for (const t of this.abdSecs()) if (!this.f.secRepaired.includes(t)) r += (ABD[t] ?? 12) * (this.f.knifeOut ? 1 : 0.35);
    this.finger = fingerWas;
    return r;
  }

  override damageIndicated(): boolean {
    return false;
  }

  // ---------- Žingsniai ----------

  protected override stepCondition(n: number): boolean {
    const f = this.f;
    if (!this.hemo) return false;
    const inspected = (['heart', 'lungR', 'lungL'] as TargetId[]).every((o) => f.inspected.includes(o) || (o === 'heart' && this.pericardOpen));
    const closed = f.fasciaClosed && f.skinClosed;
    if (this.kind === 'heart') {
      switch (n) {
        case 1: return f.knifeFixed;
        case 2: return f.checklist && f.bloodOrdered && f.antibiotic && f.warming;
        case 3: return f.prepWide === true;
        case 4: return f.incision;
        case 5: return f.peritoneumOpen;
        case 6: return f.retractor || (f.peritoneumOpen && f.fasciaClosed);
        case 7: return this.pericardOpen;
        case 8: {
          // Laikina kontrolė: širdies žaizda – pirštu, didžioji kraujagyslė – šoniniu spaustuku
          const hs = this.secs();
          if (hs.includes('heart')) return this.finger || f.secRepaired.includes('heart');
          const v = hs.filter((t) => VESSELS.includes(t));
          return v.length > 0 && v.every((t) => this.clamped.includes(t) || f.secRepaired.includes(t));
        }
        case 9: return f.paused;
        case 10: return f.knifeOut && this.allSecRepaired();
        case 11: return inspected;
        case 12: return this.drains.R || this.drains.L;
        case 13: return f.suctioned && this.allSecRepaired();
        case 14: return f.counted;
        case 15: return closed;
        default: return false;
      }
    }
    switch (n) {
      case 1: return f.knifeFixed;
      case 2: return f.checklist && f.bloodOrdered && f.antibiotic && f.warming;
      case 3: return f.prepWide === true;
      case 4: return this.drains[this.side];
      case 5: return this.checked;
      case 6: return this.decision !== null;
      case 7: return f.incision;
      case 8: return f.peritoneumOpen;
      case 9: return f.retractor || (f.peritoneumOpen && f.fasciaClosed);
      case 10: return f.knifeOut && this.allSecRepaired();
      case 11: return inspected;
      case 12: return f.paused;
      case 13: return this.drains.R && this.drains.L;
      case 14: return f.counted;
      case 15: return closed;
      default: return false;
    }
  }

  protected override prereqOf(n: number): number[] {
    const t: Record<number, number[]> = this.kind === 'heart'
      ? { 4: [3], 5: [4], 6: [5], 7: [6], 8: this.secs().includes('heart') ? [7] : [6], 10: [8], 11: [6], 12: [10], 13: [10], 15: [14] }
      : { 5: [4], 6: [5], 7: [6], 8: [7], 9: [8], 10: [9], 11: [9], 13: [10], 15: [14] };
    return t[n] ?? [];
  }

  protected override beforeOf(n: number): number[] {
    return (this.kind === 'heart' ? { 1: [4], 2: [4] } : { 1: [4], 2: [4] } as Record<number, number[]>)[n] ?? [];
  }

  protected override tryCloseEnd(): void {
    const f = this.f;
    if (!(f.fasciaClosed && f.skinClosed)) return;
    this.finger = false;
    super.tryCloseEnd();
  }

  protected override finish(o: Outcome): void {
    if (this.phase === 'ended') return;
    if (this.deductions.some((d) => d.reason.startsWith('Paliktas neįrašytas tamponas'))) this.critical.push('Paliktas daiktas');
    if (!o.survived && !this.critical.length) this.critical.push(/kraujav|nukraujav|šokas|tamponada/i.test(o.reason) ? 'Nesustabdytas kraujavimas' : 'Pacientas mirė');
    super.finish(o);
  }

  // ---------- Taškai ----------

  masterScore(): MasterScore {
    const base = this.score();
    const md = [...this.mDed];
    if (this.why.some((x) => x !== null)) {
      CHEST_WHY.forEach((w, i) => {
        if (this.why[i] !== w.correct) md.push({ points: 4, reason: `Neteisingas pagrindimas: ${w.q}`, source: w.source });
      });
    }
    let total = Math.max(0, base.total - md.reduce((s, d) => s + d.points, 0));
    const critical = [...new Set(this.critical)];
    if (critical.length) total = Math.min(total, 30);
    const survived = this.outcome ? this.outcome.survived : base.survived;
    return { ...base, total: Math.round(total * 10) / 10, survived, passed: critical.length === 0 && survived && total >= 60, critical, masterDeductions: md };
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
      complications: [],
      bileVisible: false,
      newBleedAt: null,
      caseId: 'chest',
      questions: CHEST_WHY,
      chest: {
        side: this.side,
        kind: this.kind,
        drains: { ...this.drains },
        drained: { R: Math.round(this.drained.R), L: Math.round(this.drained.L) },
        checked: this.checked,
        decision: this.decision,
        pericardOpen: this.pericardOpen,
        finger: this.finger,
      },
    };
  }

  override snapshot(eventsTail = 40): Snapshot & { master: MasterInfo; masterScore: MasterScore | null } {
    const s = super.snapshot(eventsTail);
    return { ...s, arterial: this.kind === 'heart' && this.pericardOpen && !this.finger && !this.allSecRepaired(), master: this.info(), masterScore: this.phase === 'ended' && this.master ? this.masterScore() : null };
  }
}
