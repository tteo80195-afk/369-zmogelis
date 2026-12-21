import { mulberry32 } from '../sim/rng';
import type { CaseData } from './caseTypes';
import { Game, type Action, type ActionResult, type Outcome, type Snapshot } from './engine';
import { INSPECT, TARGET_BY_ID, TOOL_BY_ID, type TargetId, type ToolId } from './data';
import type { MasterInfo, MasterScore, TriageId, WhyQuestion } from './master';
import { classify, describeEntry, type StabClass, type StabPoint } from './stab';

/**
 * Durtinė pilvo žaizda, kai peilis nepasiekė kepenų ir blužnies (arba pažeidė didelę kraujagyslę):
 * pažeisti organai – iš 1000 dūrių anatomijos (src/game/stab.ts). Peilis paliekamas žaizdoje iki operacinės,
 * ištraukiamas tik atvėrus pilvą (didelei kraujagyslei – užspaudus ją), visos peilio kanalo žaizdos randamos ir susiuvamos.
 * Skaičiai – žaidimo parametrai (needs_review).
 */

export const ORGAN_WHY: WhyQuestion[] = [
  {
    q: 'Kodėl peilis ištraukiamas tik operacinėje, atvėrus pilvą?',
    options: [
      'Kad būtų lengviau nuplauti žaizdą',
      'Peilis gali užspausti kraujuojančią žaizdą; ištrauktas be kontrolės – staigus kraujavimas',
      'Peilio traukti iš viso nereikia',
    ],
    correct: 1,
    source: 'Vanderbilt',
  },
  {
    q: 'Kodėl apžiūrimas visas žarnynas, nors žaizda maža?',
    options: [
      'Peilio kanalas gali pažeisti kelis organus; praleista žaizda vėliau sukelia pilvaplėvės uždegimą ar kraujavimą',
      'Kad operacija truktų ilgiau',
      'Žarnynas apžiūrimas tik vaikams',
    ],
    correct: 0,
    source: 'Vanderbilt',
  },
  {
    q: 'Kada renkamasi žalos kontrolė?',
    options: [
      'Visada, kai pažeista žarna',
      'Niekada',
      'Kai pacientas šąla, rūgštėja, blogai kreša ar yra didelė tarša – trumpa operacija, galutinė vėliau',
    ],
    correct: 2,
    source: 'PMC7141982',
  },
];

type Comp = { id: 'lineStop' | 'rebleed'; delay: number; armedAt: number | null; at: number | null; handled: boolean; target?: TargetId };

const VESSELS: TargetId[] = ['aorta', 'ivc'];
const SHARP: ToolId[] = ['scalpel', 'scissors', 'kelly', 'cautery', 'needle', 'stapler'];

export class OrganGame extends Game {
  readonly kind: StabClass;
  readonly master: boolean;
  triage: MasterInfo['triage'] = { look: false, fast: false, decided: null };
  findings: string[] = [];
  critical: string[] = [];
  decisions = 0;
  why: (number | null)[] = ORGAN_WHY.map(() => null);
  comps: Comp[] = [];
  /** Užspaustos didelės kraujagyslės. */
  clamped: TargetId[] = [];
  get vesselClamped(): boolean {
    return this.secs().filter((t) => VESSELS.includes(t)).every((t) => this.clamped.includes(t));
  }
  washed = false;
  nonOperative = false;
  private inexact = 0;
  private mDed: { points: number; reason: string; source?: string }[] = [];

  constructor(c: CaseData, seed: number, opts: { stab: StabPoint; master?: boolean }) {
    const kind = classify(opts.stab);
    // Tik pilvo sienos žaizda: pacientas stabilus
    const patient = kind === 'wall' ? { ...c.patient, hr: 88, sbp: 128, dbp: 80, rr: 16, initialLossMl: 150 } : c.patient;
    super({ ...c, patient }, seed, { stab: opts.stab, main: [] });
    this.kind = kind;
    this.master = !!opts.master;
    if (!this.master) this.triage.decided = 'operate';
    const rng = mulberry32((seed ^ 0x1b873593) >>> 0);
    const ids: Comp['id'][] = this.secs().length ? ['lineStop', 'rebleed'] : ['lineStop'];
    this.comps = ids.map((id) => ({ id, delay: id === 'lineStop' ? 40 + rng() * 60 : 20 + rng() * 40, armedAt: null, at: null, handled: false }));
    this.events.length = 0;
    this.log('info', `Atvejis: durtinė pilvo žaizda ${describeEntry(opts.stab)}, peilis žaizdoje.`);
  }

  // ---------- Veiksmai ----------

  override apply(a: Action | { t: 'triage'; id: TriageId } | { t: 'why'; i: number; choice: number }): ActionResult {
    if (a.t === 'triage') return this.count1(this.doTriage(a.id));
    if (a.t === 'why') {
      if (this.phase !== 'ended') return this.no('Klausimai – po operacijos.');
      if (a.i < 0 || a.i >= ORGAN_WHY.length || this.why[a.i] !== null) return this.no('Jau atsakyta.');
      this.why[a.i] = a.choice;
      return this.yes('Atsakymas įrašytas.');
    }
    if (this.master && a.t === 'hint') return this.no('Meistro lygyje patarimų nėra.');
    if (a.t === 'begin' && this.triage.decided !== 'operate') return this.no('Pirma įvertinkite pacientą ir nuspręskite.');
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
    const stable = this.kind === 'wall';
    if (id === 'look') {
      if (t.look) return this.waste('Jau apžiūrėta.');
      t.look = true;
      this.findings.push(`Apžiūra: peilis įsmigęs ${describeEntry(this.stab!)}. ${stable ? 'Oda šilta, pilvas minkštas.' : 'Oda blyški, pilvas įtemptas.'} Pulsas ${v.hr.toFixed(0)}, AKS ${v.sbp.toFixed(0)}/${v.dbp.toFixed(0)}.`);
      return this.yes('Apžiūrėta.');
    }
    if (id === 'fast') {
      if (t.fast) return this.waste('Ultragarsas jau atliktas.');
      t.fast = true;
      this.findings.push(stable ? 'Ultragarsas: laisvo skysčio pilve nematyti.' : 'Ultragarsas: laisvas skystis pilve.');
      return this.yes('Ultragarsas atliktas.');
    }
    t.decided = id;
    if (!t.look) this.mDed.push({ points: 4, reason: 'Nuspręsta neapžiūrėjus paciento' });
    if (!t.fast) this.mDed.push({ points: 3, reason: 'Nuspręsta be ultragarso (FAST)' });
    if (stable) {
      // Stabilus, pilvas minkštas: stebėti ar ištirti – priimtina (needs_review); operacija – taip pat priimtina
      if (id === 'operate') {
        this.log('info', 'Sprendimas: laparotomija.');
        return this.yes('Pacientas vežamas į operacinę.');
      }
      this.nonOperative = true;
      this.finish({ survived: true, closed: false, reason: 'Stabilus pacientas: peilis ištrauktas operacinėje vietinės nejautros metu, stebima ir tiriama (needs_review).' });
      return this.yes('Sprendimas priimtas.');
    }
    if (id === 'operate') {
      this.log('info', 'Sprendimas: skubi laparotomija.');
      return this.yes('Pacientas vežamas į operacinę.');
    }
    this.critical.push(id === 'ct' ? 'Nestabilus pacientas išvežtas į kompiuterinę tomografiją' : 'Nestabilus pacientas paliktas stebėti');
    this.physio.v.dead = true;
    this.physio.v.deathReason = 'Nestabilus pacientas su durtine pilvo žaizda turėjo būti operuojamas: pacientas nukraujavo.';
    this.finish({ survived: false, closed: false, reason: this.physio.v.deathReason });
    return this.err('Sprendimas priimtas.', 0);
  }

  /** Bandomasis vykdymas neturi keisti būsenos. */
  protected override dryRun(tool: ToolId, target: TargetId, extent: number): ActionResult {
    const saved = { cl: [...this.clamped], w: this.washed, md: this.mDed.length, inexact: this.inexact, crit: this.critical.length, comps: this.comps.map((c) => ({ ...c })) };
    try {
      return super.dryRun(tool, target, extent);
    } finally {
      this.clamped = saved.cl;
      this.washed = saved.w;
      this.mDed.length = saved.md;
      this.inexact = saved.inexact;
      this.critical.length = saved.crit;
      this.comps = saved.comps;
    }
  }

  protected override use(tool: ToolId, target: TargetId, extent = 1): ActionResult {
    const f = this.f;
    const op = this.phase === 'op';
    const T = TARGET_BY_ID[target];
    const secs = this.secs();
    if (op && T.inside && !f.peritoneumOpen) return this.no(`${T.lt}: dar nepasiekiama, pilvaplėvė neatverta.`);
    if (this.master && op && !this.dry && this.inexact < 30 && !TOOL_BY_ID[tool].allowed.includes(target) && !(secs.includes(target) && (tool === 'needle' || tool === 'vascular'))) {
      const p = Math.min(4, 30 - this.inexact);
      this.inexact += p;
      this.mDed.push({ points: p, reason: `Netikslus judesys: ${TOOL_BY_ID[tool].lt} ant „${T.lt}“` });
    }
    if (op) {
      // Didelė kraujagyslė: pirma kontrolė spaustuku, tik tada siuvimas
      if (VESSELS.includes(target) && secs.includes(target)) {
        if (tool === 'vascular') {
          if (this.clamped.includes(target)) return this.waste('Jau užspausta.');
          this.clamped.push(target);
          if (!f.secFound.includes(target)) {
            f.secFound.push(target);
            this.syncSec();
          }
          return this.yes(`${T.lt}: kontrolė virš ir žemiau žaizdos.`);
        }
        if (tool === 'needle' && !this.clamped.includes(target)) {
          if (!this.dry) this.critical.push('Didelė kraujagyslė siūta be kontrolės');
          this.deduct('penalty', 10, `${T.lt}: siūta be kontrolės kraujo pilname lauke`);
          return this.err('Siūta be kontrolės – kraujavimas nesustabdomas (−10).', 10);
        }
      } else if (!this.dry && SHARP.includes(tool) && VESSELS.includes(target) && f.peritoneumOpen) {
        this.critical.push('Sužalota didelė kraujagyslė');
      }
      switch (`${tool}@${target}`) {
        case 'retractor@abdomen':
          if (f.retractor) return this.waste('Skėtiklis jau įstatytas.');
          f.retractor = true;
          return this.yes('Balfour skėtiklis įstatytas.');
        case 'hands@knife': {
          if (f.knifeOut) return this.waste('Peilis jau ištrauktas.');
          f.knifeOut = true;
          const vessel = secs.some((t) => VESSELS.includes(t));
          if (!f.peritoneumOpen) {
            f.knifeEarly = true;
            this.deduct('penalty', 15, 'Peilis ištrauktas prieš atveriant pilvą');
            return this.err('Peilis ištrauktas prieš atveriant pilvą (−15).', 15);
          }
          if (vessel && !this.vesselClamped && !this.dry) {
            this.physio.burst((this.c.bleeding as unknown as Record<string, number>).vesselBurstMl!);
            this.log('error', 'Peilis ištrauktas be kraujagyslės kontrolės: staigus kraujavimas.');
          }
          return this.yes('Peilis ištrauktas matant jo kelią.');
        }
        case 'suction@abdomen':
          if (f.knifeOut && this.allSecRepaired() && !this.washed) {
            this.washed = true;
            this.lastSuction = this.time;
            return this.yes('Pilvas išplautas ir išsiurbtas.');
          }
          break;
        default:
          break;
      }
    }
    return super.use(tool, target, extent);
  }

  // ---------- Laikas ----------

  protected override stepOnce(): void {
    const wasPrep = this.phase === 'prep';
    super.stepOnce();
    if (wasPrep && this.phase === 'op' && this.triage.decided !== 'operate') {
      this.triage.decided = 'operate';
      if (this.master) this.mDed.push({ points: 8, reason: 'Delsta spręsti: laikas baigėsi, sprendimą priėmė kiti' });
    }
    if (this.phase !== 'op' || !this.master) return;
    const f = this.f;
    for (const c of this.comps) {
      if (c.armedAt === null) {
        const armed = c.id === 'lineStop' ? f.paused : f.secRepaired.length > 0;
        if (armed) c.armedAt = this.opTime;
        continue;
      }
      if (c.at === null) {
        if (this.opTime - c.armedAt < c.delay || f.tempClosed || f.fasciaClosed) continue;
        c.at = this.opTime;
        if (c.id === 'lineStop') f.paused = false;
        if (c.id === 'rebleed') {
          // Susiūta vieta vėl kraujuoja: siūlė praleidžia
          c.target = f.secRepaired[0];
          f.secRepaired = f.secRepaired.filter((t) => t !== c.target);
          this.syncSec();
        }
        continue;
      }
      if (c.handled) continue;
      if (c.id === 'lineStop' && f.paused) c.handled = true;
      if (c.id === 'rebleed' && c.target && f.secRepaired.includes(c.target)) c.handled = true;
    }
  }

  override baseBleed(opts: { releaseHands?: boolean } = {}): number {
    void opts;
    const B = this.c.bleeding as unknown as { knifeInFactor: number; vesselKnifeIn: number; vesselOpen: number; vesselClamped: number; wall: number; organ: Record<string, number> };
    const f = this.f;
    if (!B?.organ || !this.stab) return 0;
    let r = B.wall;
    for (const t of this.secs()) {
      if (f.secRepaired.includes(t)) continue;
      if (VESSELS.includes(t)) r += !f.knifeOut ? B.vesselKnifeIn : this.vesselClamped ? B.vesselClamped : B.vesselOpen;
      else r += (B.organ[t] ?? 15) * (f.knifeOut ? 1 : B.knifeInFactor);
    }
    if (f.packed.length >= 3 && !this.secs().some((t) => VESSELS.includes(t) && !f.secRepaired.includes(t))) r *= 0.6;
    return r;
  }

  // ---------- Žingsniai ----------

  protected override stepCondition(n: number): boolean {
    const f = this.f;
    if (this.washed === undefined) return false;
    const vessel = this.secs().some((t) => VESSELS.includes(t));
    const allInspected = [...INSPECT, ...this.secs()].every((o) => f.inspected.includes(o) || (VESSELS.includes(o) && f.secFound.includes(o)));
    switch (n) {
      case 1: return f.knifeFixed;
      case 2: return f.checklist && f.bloodOrdered && f.antibiotic && f.warming;
      case 3: return f.prepWide === true;
      case 4: return f.incision;
      case 5: return f.peritoneumOpen && f.suctioned;
      case 6: return f.packedEver.length === 5;
      case 7: return f.paused;
      case 8: return f.retractor;
      case 9: return f.knifeOut && (!vessel || this.vesselClamped);
      case 10: return f.knifeOut && this.allSecRepaired();
      case 11: return allInspected;
      case 12: return !this.variant.contamination || this.washed;
      case 13: return f.decision !== null;
      case 14: return f.counted;
      case 15: return f.tempClosed || (f.drain && f.fasciaClosed && f.skinClosed);
      default: return false;
    }
  }

  protected override prereqOf(n: number): number[] {
    return ({ 4: [3], 5: [4], 6: [5], 7: [5], 8: [5], 9: [8], 10: [9], 11: [5], 12: [10], 13: [5], 14: [6], 15: [13, 14] } as Record<number, number[]>)[n] ?? [];
  }

  protected override beforeOf(n: number): number[] {
    return ({ 1: [4], 2: [4], 7: [9] } as Record<number, number[]>)[n] ?? [];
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
    const lt = { lineStop: 'Nutrūko kraujo perpylimas: krito spaudimas', rebleed: 'Susiūta vieta vėl kraujuoja' };
    for (const c of this.comps) if (c.at !== null && !c.handled) md.push({ points: 15, reason: `Nepastebėta komplikacija: ${lt[c.id]}` });
    if (this.why.some((x) => x !== null)) {
      ORGAN_WHY.forEach((w, i) => {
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
      passed: critical.length === 0 && survived && total >= 60 &&
        (!this.nonOperative || (this.triage.look && this.triage.fast && ORGAN_WHY.every((w, i) => this.why[i] === w.correct))),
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
      caseId: 'organ',
      questions: ORGAN_WHY,
    };
  }

  override snapshot(eventsTail = 40): Snapshot & { master: MasterInfo; masterScore: MasterScore | null } {
    const s = super.snapshot(eventsTail);
    const vessel = this.secs().some((t) => VESSELS.includes(t) && !this.f.secRepaired.includes(t));
    return { ...s, arterial: vessel && this.f.knifeOut && !this.vesselClamped, master: this.info(), masterScore: this.phase === 'ended' && this.master ? this.masterScore() : null };
  }
}
