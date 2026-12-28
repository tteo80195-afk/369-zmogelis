import type { CaseData } from './caseTypes';
import { INSPECT, QUADRANTS, TARGET_BY_ID, type TargetId, type ToolId } from './data';
import { Game, type Action, type ActionResult, type Outcome, type PrepId, type Snapshot } from './engine';
import type { MasterInfo, MasterScore, TriageId, WhyQuestion } from './master';
import { describeEntry, type StabPoint } from './stab';

/**
 * 6 atvejis: sprogimas, lauko ligoninė – kelios skeveldros pilve, pradurta žarna (src/cases/blast-cases.json).
 * Pacientas atvyksta šąlantis ir kraujuojantis, pilve žarnų turinys: žalos kontrolė (Vanderbilt: trumpa operacija
 * kraujavimui ir taršai sustabdyti; šąlančiam ar rūgštėjančiam). Lemiama klaida – ilgas galutinis taisymas nestabiliam.
 * Skaičiai – žaidimo parametrai (needs_review).
 */

export const BLAST_WHY: WhyQuestion[] = [
  {
    q: 'Kodėl šiam pacientui renkamasi žalos kontrolė, o ne galutinis sutvarkymas?',
    options: [
      'Nes taip greičiau galima eiti namo',
      'Jis šąla, rūgštėja ir kraujuoja: trumpa operacija sustabdo kraujavimą ir taršą, galutinis sutvarkymas – vėliau, sušilus',
      'Žalos kontrolė visada geresnė už galutinį sutvarkymą',
    ],
    correct: 1,
    source: 'Vanderbilt: Trauma Laparotomy; PMC7141982',
  },
  {
    q: 'Kodėl apžiūrima visa žarna, nors skeveldrų žaizdos odoje mažos?',
    options: [
      'Kiekviena skeveldra gali pradurti žarną keliose vietose; praleista skylė – pilvaplėvės uždegimas',
      'Kad būtų galima suskaičiuoti skeveldras',
      'Žarna apžiūrima tik tada, kai matomas jos turinys',
    ],
    correct: 0,
    source: 'Vanderbilt: Trauma Laparotomy',
  },
  {
    q: 'Kodėl po žalos kontrolės pilvas uždaromas laikinai, o ne užsiuvamas?',
    options: [
      'Kad būtų pigiau',
      'Laikinas uždarymas nereikalingas',
      'Pilve paliekamos servetėlės, žarnos tinsta; antros operacijos metu jos išimamos ir viskas sutvarkoma galutinai',
    ],
    correct: 2,
    source: 'Vanderbilt: Trauma Laparotomy',
  },
];

const HOLLOW: TargetId[] = ['bowel', 'stomach', 'duodenum', 'gallbladder', 'bileduct', 'diaphragm'];
const SOLID: TargetId[] = ['liver', 'spleen', 'kidney', 'kidneyL', 'pancreas', 'splenichilum', 'hepatoduodenal'];
const VESSELS: TargetId[] = ['aorta', 'ivc'];
type B = { organ: Record<string, number>; vessel: number; vesselClamped: number; packedOrgan: number; packedFactor: number; wall: number; repaired: number };

export class BlastGame extends Game {
  readonly master: boolean;
  triage: MasterInfo['triage'] = { look: false, fast: false, decided: null };
  findings: string[] = [];
  decisions = 0;
  why: (number | null)[] = BLAST_WHY.map(() => null);
  /** Tamponuoti parenchiminiai organai (žalos kontrolė). */
  packedOrgans: TargetId[] = [];
  clamped: TargetId[] = [];
  washed = false;
  private mDed: { points: number; reason: string; source?: string }[] = [];
  private inexact = 0;

  constructor(c: CaseData, seed: number, opts: { stab: StabPoint; master?: boolean }) {
    super(c, seed, { stab: opts.stab, main: [] });
    this.master = !!opts.master;
    if (!this.master) this.triage.decided = 'operate';
    // Peilio nėra – skeveldros (kraujavimo kontrolės laikas skaičiuojamas nuo operacijos pradžios)
    this.f.knifeOut = true;
    (this as unknown as { variant: Game['variant'] }).variant = { ...this.variant, lt: `Sprogimas: ${describeEntry(opts.stab)}`, contamination: true };
    this.events.length = 0;
    this.log('info', `Atvejis: sprogimas, ${describeEntry(opts.stab)}. Pacientas šąla, pilvas įtemptas.`);
  }

  private B(): B {
    return this.c.bleeding as unknown as B;
  }
  private hollow(): TargetId[] {
    return this.secs().filter((t) => HOLLOW.includes(t));
  }
  private bleeders(): TargetId[] {
    return this.secs().filter((t) => SOLID.includes(t) || VESSELS.includes(t));
  }
  /** Kraujuojantis organas sutvarkytas: susiūtas arba (parenchiminis) tamponuotas. */
  private controlled(t: TargetId): boolean {
    return this.f.secRepaired.includes(t) || this.packedOrgans.includes(t);
  }

  override baseBleed(opts: { releaseHands?: boolean } = {}): number {
    void opts;
    if (!this.stab) return 0;
    const b = this.B();
    let r = b.wall;
    for (const t of this.secs()) {
      if (this.f.secRepaired.includes(t)) { r += b.repaired; continue; }
      if (VESSELS.includes(t)) { r += this.clamped.includes(t) ? b.vesselClamped : b.vessel; continue; }
      if (this.packedOrgans.includes(t)) { r += b.packedOrgan; continue; }
      r += b.organ[t] ?? 12;
    }
    // Visi kvadrantai ir dubuo tamponuoti – kraujavimas mažesnis (servetėlės spaudžia)
    if (QUADRANTS.every((q) => this.f.packed.includes(q))) r *= b.packedFactor;
    return r;
  }

  override apply(a0: Action | { t: 'triage'; id: TriageId } | { t: 'why'; i: number; choice: number }): ActionResult {
    if (a0.t === 'triage') return this.count1(this.doTriage(a0.id));
    if (a0.t === 'why') {
      if (this.phase !== 'ended') return this.no('Klausimai – po operacijos.');
      if (a0.i < 0 || a0.i >= BLAST_WHY.length || this.why[a0.i] !== null) return this.no('Jau atsakyta.');
      this.why[a0.i] = a0.choice;
      return this.yes('Atsakymas įrašytas.');
    }
    const a = a0 as Action;
    if (this.master && a.t === 'hint') return this.no('Meistro lygyje patarimų nėra.');
    if (a.t === 'begin' && this.triage.decided !== 'operate') return this.no('Pirma įvertinkite pacientą ir nuspręskite.');
    if (a.t === 'drainCheck' || a.t === 'chestDecide' || a.t === 'extendAbdomen' || a.t === 'noFasciotomy') return this.no('Šiame atvejyje tokio veiksmo nėra.');
    return this.count1(super.apply(a));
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
      this.findings.push(`Apžiūra: ${describeEntry(this.stab!)}, pilvas įtemptas, oda šalta ir blyški. Pulsas ${v.hr.toFixed(0)}, AKS ${v.sbp.toFixed(0)}/${v.dbp.toFixed(0)}, temperatūra ${v.temp.toFixed(1)} °C.`);
      return this.yes('Apžiūrėta.');
    }
    if (id === 'fast') {
      if (t.fast) return this.waste('Ultragarsas jau atliktas.');
      t.fast = true;
      this.findings.push('Ultragarsas: skystis pilve.');
      return this.yes('Ultragarsas atliktas.');
    }
    t.decided = id;
    if (!t.look) this.mDed.push({ points: 4, reason: 'Nuspręsta neapžiūrėjus paciento' });
    if (!t.fast) this.mDed.push({ points: 3, reason: 'Nuspręsta be ultragarso' });
    if (id === 'operate') return this.yes('Pacientas vežamas į operacinę.');
    this.critical.push(id === 'ct' ? 'Nestabilus pacientas išvežtas į kompiuterinę tomografiją' : 'Nestabilus pacientas paliktas stebėti');
    this.physio.v.dead = true;
    this.physio.v.deathReason = 'Nestabilus pacientas su skeveldromis pilve turėjo būti operuojamas iškart.';
    this.finish({ survived: false, closed: false, reason: this.physio.v.deathReason });
    return this.err('Sprendimas priimtas.', 0);
  }

  protected override stepOnce(): void {
    const wasPrep = this.phase === 'prep';
    super.stepOnce();
    if (wasPrep && this.phase === 'op' && this.triage.decided !== 'operate') {
      this.triage.decided = 'operate';
      if (this.master) this.mDed.push({ points: 8, reason: 'Delsta spręsti: laikas baigėsi, sprendimą priėmė kiti' });
    }
  }

  protected override prep(id: PrepId): ActionResult {
    if (id === 'fixKnife' || id === 'tqCheck') return this.no('Peilio ir turniketo nėra: sužeidė skeveldros.');
    return super.prep(id);
  }

  protected override dryRun(tool: ToolId, target: TargetId, extent: number): ActionResult {
    const saved = { po: [...this.packedOrgans], cl: [...this.clamped], w: this.washed, md: this.mDed.length, inexact: this.inexact };
    try {
      return super.dryRun(tool, target, extent);
    } finally {
      this.packedOrgans = saved.po;
      this.clamped = saved.cl;
      this.washed = saved.w;
      this.mDed.length = saved.md;
      this.inexact = saved.inexact;
    }
  }

  protected override use(tool: ToolId, target: TargetId, extent = 1): ActionResult {
    const f = this.f;
    const op = this.phase === 'op';
    if (this.master && op && !this.dry && this.inexact < 30) {
      const allowed = (['scalpel', 'scissors', 'kelly', 'cautery', 'needle', 'stapler', 'vascular'] as ToolId[]).includes(tool) && TARGET_BY_ID[target].damage > 0 && !this.secs().includes(target) && !(tool === 'needle' && target === 'fascia');
      if (allowed) { const p = Math.min(4, 30 - this.inexact); this.inexact += p; this.mDed.push({ points: p, reason: `Netikslus judesys: ${target}` }); }
    }
    if (op && f.peritoneumOpen) {
      // Parenchiminių organų tamponavimas (žalos kontrolė)
      if (tool === 'sponges' && SOLID.includes(target) && this.secs().includes(target)) {
        if (!f.secFound.includes(target)) return this.waste(`${TARGET_BY_ID[target].lt}: žaizda dar nerasta – pirma apžiūrėkite.`);
        if (this.controlled(target)) return this.waste('Jau sutvarkyta.');
        this.packedOrgans.push(target);
        if (!f.packedEver.includes(target)) f.packedEver.push(target);
        return this.yes(`${TARGET_BY_ID[target].lt}: užkimšta servetėlėmis (žalos kontrolė).`);
      }
      // Didelė kraujagyslė: spaustukas prieš siūlę
      if (tool === 'vascular' && VESSELS.includes(target) && this.secs().includes(target)) {
        if (this.clamped.includes(target)) return this.waste('Jau užspausta.');
        this.clamped.push(target);
        if (!f.secFound.includes(target)) f.secFound.push(target);
        this.syncSec();
        return this.yes(`${TARGET_BY_ID[target].lt}: užspausta šoniniu spaustuku.`);
      }
      if (tool === 'needle' && VESSELS.includes(target) && this.secs().includes(target) && !this.clamped.includes(target) && !f.secRepaired.includes(target)) {
        return this.no('Kraujuoja per stipriai: pirma užspauskite kraujagyslę.');
      }
      // Skėtiklis: pjautuvinio raiščio perkirpti nereikia (kepenų atvejo taisyklė čia netaikoma)
      if (tool === 'retractor' && target === 'abdomen') {
        if (f.retractor) return this.waste('Skėtiklis jau įstatytas.');
        f.retractor = true;
        return this.yes('Balfour skėtiklis įstatytas.');
      }
      // Plovimas: po visų skylių uždarymo
      if (tool === 'suction' && target === 'abdomen' && f.suctioned && this.hollow().every((t) => f.secRepaired.includes(t)) && this.hollow().length && !this.washed) {
        this.washed = true;
        this.lastSuction = this.time;
        return this.yes('Pilvas išplautas šiltu tirpalu ir išsiurbtas.');
      }
    }
    return super.use(tool, target, extent);
  }

  protected override stepCondition(n: number): boolean {
    const f = this.f;
    switch (n) {
      case 1: return f.checklist && f.bloodOrdered && f.antibiotic && f.warming;
      case 2: return f.prepWide === true;
      case 3: return f.incision;
      case 4: return f.peritoneumOpen && f.suctioned;
      case 5: return QUADRANTS.every((q) => f.packedEver.includes(q));
      case 6: return f.paused;
      case 7: return f.retractor;
      case 8: return this.secs().every((t) => f.secFound.includes(t));
      case 9: return this.bleeders().every((t) => this.controlled(t)) && this.secs().every((t) => f.secFound.includes(t));
      case 10: return this.hollow().every((t) => f.secRepaired.includes(t)) && this.secs().every((t) => f.secFound.includes(t));
      case 11: return INSPECT.every((o) => f.inspected.includes(o));
      case 12: return this.washed || !this.hollow().length;
      case 13: return f.decision !== null;
      case 14: return f.counted;
      case 15: return f.tempClosed || (f.drain && f.fasciaClosed && f.skinClosed);
      default: return false;
    }
  }

  protected override prereqOf(n: number): number[] {
    return ({ 4: [3], 5: [4], 7: [4], 8: [4], 9: [8], 10: [8], 11: [4], 12: [10], 13: [4], 15: [13, 14] } as Record<number, number[]>)[n] ?? [];
  }
  protected override beforeOf(n: number): number[] {
    return ({ 1: [3], 2: [3], 6: [10] } as Record<number, number[]>)[n] ?? [];
  }

  protected override tryCloseEnd(): void {
    const f = this.f;
    const closed = f.tempClosed || (f.fasciaClosed && f.skinClosed);
    if (!closed) return;
    // Žalos kontrolė: servetėlės lieka pilve, jei suskaičiuotos ir įrašytos; galutinis – jos turi būti išimtos
    const left = f.packed.length + this.packedOrgans.length;
    if (left > 0 && (f.decision !== 'damage' || !f.counted)) {
      this.deduct('penalty', 15, 'Paliktas neįrašytas tamponas pilve');
      this.log('error', 'Pilve paliktos neįrašytos servetėlės (−15).', 15);
      this.critical.push('Paliktas daiktas');
    }
    const bleed = this.baseBleed() * this.physio.v.coag;
    const missed = this.secs().filter((t) => !this.controlled(t));
    let reason = '';
    if (bleed > 20 && !(f.decision === 'damage' && f.tempClosed && missed.length === 0)) reason = `Uždaryta nesustabdžius kraujavimo (${bleed.toFixed(0)} ml/min): pacientas mirė po operacijos.`;
    else if (missed.length) {
      this.critical.push('Praleista skeveldros žaizda');
      reason = `Praleista žaizda (${missed.map((t) => TARGET_BY_ID[t].lt).join(', ')}): pacientas mirė po operacijos.`;
    } else if (f.decision === 'definitive' && f.damageIndicatedAtDecision) {
      if (!this.critical.includes('Ilgas galutinis taisymas nestabiliam pacientui')) this.critical.push('Ilgas galutinis taisymas nestabiliam pacientui');
      reason = 'Ilgas galutinis taisymas šąlančiam, rūgštėjančiam pacientui: išsivystė mirtinoji triada, pacientas mirė.';
    } else if (this.physio.v.sbp < this.c.physiologyGame.closeMinSbp) reason = `Uždaryta esant AKS ${this.physio.v.sbp.toFixed(0)}: nepakankamai perpilta kraujo, pacientas mirė po operacijos.`;
    if (reason) this.finish({ survived: false, closed: true, reason });
    else this.finish({ survived: true, closed: true, reason: f.tempClosed ? 'Pacientas gyvas: pilvas laikinai uždarytas, reanimacijoje šildomas ir gaivinamas; galutinis sutvarkymas – antros operacijos metu.' : 'Pacientas gyvas, pilvas uždarytas.' });
  }

  protected override finish(o: Outcome): void {
    if (this.phase === 'ended') return;
    if (!o.survived && !this.critical.length) this.critical.push(/kraujav|šokas/i.test(o.reason) ? 'Nesustabdytas kraujavimas' : 'Pacientas mirė');
    super.finish(o);
  }

  masterScore(): MasterScore {
    const base = this.score();
    const md = [...this.mDed];
    if (this.why.some((x) => x !== null)) BLAST_WHY.forEach((w, i) => { if (this.why[i] !== w.correct) md.push({ points: 4, reason: `Neteisingas pagrindimas: ${w.q}`, source: w.source }); });
    let total = Math.max(0, base.total - md.reduce((s, d) => s + d.points, 0));
    const critical = [...new Set(this.critical)];
    if (critical.length) total = Math.min(total, 30);
    const survived = this.outcome ? this.outcome.survived : base.survived;
    return { ...base, total: Math.round(total * 10) / 10, survived, passed: critical.length === 0 && survived && !!this.outcome?.closed && total >= 60, critical, masterDeductions: md };
  }

  info(): MasterInfo {
    return {
      triage: { ...this.triage }, findings: [...this.findings], pringleS: 0, pringleOverS: 0, critical: [...new Set(this.critical)],
      decisions: this.decisions, why: [...this.why], complications: [], bileVisible: false, newBleedAt: null, caseId: 'blast', questions: BLAST_WHY,
    };
  }

  override snapshot(eventsTail = 40): Snapshot & { master?: MasterInfo; masterScore?: MasterScore | null; blast?: { packedOrgans: TargetId[]; washed: boolean } } {
    const s = super.snapshot(eventsTail);
    const base = { ...s, arterial: this.secs().some((t) => VESSELS.includes(t) && !this.clamped.includes(t) && !this.f.secRepaired.includes(t)), blast: { packedOrgans: [...this.packedOrgans], washed: this.washed } };
    return this.master ? { ...base, master: this.info(), masterScore: this.phase === 'ended' ? this.masterScore() : null } : base;
  }
}
