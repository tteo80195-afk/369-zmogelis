import type { FaAction, FaSituation } from './types';

/**
 * „Ko nedaryti“ logika be vaizdo. Pusė taškų – už žalos išvengimą (Stop etapas ir nepasirinkti žalingi veiksmai),
 * pusė – už teisingus veiksmus ranka (kokybė) ir, suaugusiems, laiką.
 */
export interface StopResult {
  caught: string[];
  missed: string[];
  falseAlarms: string[];
}

export function judgeStop(s: FaSituation, marked: Set<string>): StopResult {
  const caught: string[] = [], missed: string[] = [], falseAlarms: string[] = [];
  for (const a of s.actions) {
    if (a.harmful && marked.has(a.id)) caught.push(a.id);
    else if (a.harmful) missed.push(a.id);
    else if (marked.has(a.id)) falseAlarms.push(a.id);
  }
  return { caught, missed, falseAlarms };
}

export interface ScoreInput {
  stop: StopResult;
  harmfulChosen: number;
  /** Užduočių kokybė 0–1 kiekvienai. */
  taskQuality: number[];
  /** 0–1, kiek laiko liko (suaugusiems); vaikams 1. */
  timeLeftFrac: number;
}

export interface FaScore {
  total: number;
  harm: number;
  doing: number;
  lines: { pts: number; text: string }[];
}

export function scoreSituation(s: FaSituation, i: ScoreInput): FaScore {
  const harmfulCount = Math.max(1, s.actions.filter((a) => a.harmful).length);
  const lines: { pts: number; text: string }[] = [];
  // Žalos išvengimas (50): Stop etapas 35, nepasirinkti žalingi veiksmai 15
  const stopPts = 35 * (i.stop.caught.length / harmfulCount) - 3 * i.stop.falseAlarms.length;
  if (i.stop.missed.length) lines.push({ pts: -(35 * i.stop.missed.length) / harmfulCount, text: `Neatpažinti žalingi veiksmai: ${i.stop.missed.length}` });
  if (i.stop.falseAlarms.length) lines.push({ pts: -3 * i.stop.falseAlarms.length, text: `Teisingi veiksmai pažymėti kaip žalingi: ${i.stop.falseAlarms.length}` });
  const choosePts = Math.max(0, 15 - 5 * i.harmfulChosen);
  if (i.harmfulChosen) lines.push({ pts: -(15 - choosePts), text: `Pasirinkti žalingi veiksmai: ${i.harmfulChosen}` });
  const harm = Math.max(0, Math.min(50, stopPts + choosePts));
  // Veiksmai (50): kokybė 42, laikas 8
  const q = i.taskQuality.length ? i.taskQuality.reduce((a, b) => a + b, 0) / i.taskQuality.length : 0;
  const qualityPts = 42 * q;
  if (q < 0.999) lines.push({ pts: -(42 - qualityPts), text: `Veiksmų kokybė ${(q * 100).toFixed(0)} %` });
  const timePts = 8 * Math.max(0, Math.min(1, i.timeLeftFrac));
  if (timePts < 7.99) lines.push({ pts: -(8 - timePts), text: 'Užtrukta' });
  const doing = qualityPts + timePts;
  return { total: Math.round((harm + doing) * 10) / 10, harm, doing, lines };
}

/** Vaikams rodomos tik eilutės su šaltiniu; needs_review paslepiamos. */
export function visibleActions(s: FaSituation): FaAction[] {
  return s.actions.filter((a) => s.audience !== 'vaikams' || (!a.needs_review && a.sources.length > 0));
}

// ---------- Kartojimas po 1, 3 ir 7 dienų ----------

export interface ReviewItem {
  sit: string;
  action: string;
  /** Kitas kartojimas (ms nuo 1970). */
  due: number;
  /** Kiek kartų iš eilės atpažinta teisingai (3 – išmokta). */
  streak: number;
}

const DAY = 86_400_000;
export const INTERVALS_D = [1, 3, 7];

/** Suklystas veiksmas įtraukiamas (arba grąžinamas į pradžią) – kartoti po 1 dienos. */
export function scheduleMiss(items: ReviewItem[], sit: string, action: string, now: number): ReviewItem[] {
  const rest = items.filter((x) => !(x.sit === sit && x.action === action));
  return [...rest, { sit, action, due: now + INTERVALS_D[0]! * DAY, streak: 0 }];
}

/** Teisingai atpažinus: kitas intervalas (3, tada 7 d.); po trečio karto pašalinama. */
export function scheduleHit(items: ReviewItem[], sit: string, action: string, now: number): ReviewItem[] {
  const out: ReviewItem[] = [];
  for (const x of items) {
    if (!(x.sit === sit && x.action === action)) {
      out.push(x);
      continue;
    }
    const streak = x.streak + 1;
    if (streak >= 3) continue;
    out.push({ ...x, streak, due: now + INTERVALS_D[streak]! * DAY });
  }
  return out;
}

export function dueItems(items: ReviewItem[], now: number): ReviewItem[] {
  return items.filter((x) => x.due <= now);
}

/** Situacijos patikra (testams ir įkėlimui). */
export function validateSituation(s: FaSituation, knownSources: Set<string>): string[] {
  const e: string[] = [];
  if (!s.id || !s.title || !s.intro) e.push(`${s.id}: trūksta id, pavadinimo ar įžangos`);
  if (s.actions.length < 4 || s.actions.length > 6) e.push(`${s.id}: veiksmų turi būti 4–6`);
  const harmful = s.actions.filter((a) => a.harmful);
  if (harmful.length * 2 < s.actions.length) e.push(`${s.id}: bent pusė veiksmų turi būti klaidos`);
  if (s.audience === 'suaugusiems' && harmful.length < 3) e.push(`${s.id}: suaugusiems bent 3 tikėtinos klaidos`);
  if (s.audience === 'vaikams') {
    const vis = visibleActions(s);
    if (vis.filter((a) => a.harmful).length * 2 < vis.length) e.push(`${s.id}: vaikams matomų veiksmų bent pusė turi būti klaidos`);
    if (vis.filter((a) => a.harmful).length < 2) e.push(`${s.id}: vaikams bent 2 matomos klaidos`);
  }
  for (const a of s.actions) {
    if (a.harmful && (!a.consequence || !a.reason || !a.alternative || !a.lesson)) e.push(`${s.id}/${a.id}: žalingam reikia pasekmės, priežasties, alternatyvos ir pamokos`);
    if (!a.needs_review && a.sources.length === 0) e.push(`${s.id}/${a.id}: be šaltinio ir be needs_review`);
    for (const src of a.sources) if (!knownSources.has(src)) e.push(`${s.id}/${a.id}: nežinomas šaltinis ${src}`);
    if (a.until && !s.tasks.some((t) => t.id === a.until)) e.push(`${s.id}/${a.id}: until nurodo nežinomą žingsnį ${a.until}`);
  }
  for (const t of s.tasks) {
    if (!t.needs_review && t.sources.length === 0) e.push(`${s.id}/${t.id}: užduotis be šaltinio`);
    for (const src of t.sources) if (!knownSources.has(src)) e.push(`${s.id}/${t.id}: nežinomas šaltinis ${src}`);
  }
  if (s.tasks.length === 0) e.push(`${s.id}: nėra teisingų veiksmų`);
  for (const v of s.variants ?? []) {
    if (v.sources.length === 0) e.push(`${s.id}/${v.id}: variantas be šaltinio`);
    for (const src of v.sources) if (!knownSources.has(src)) e.push(`${s.id}/${v.id}: nežinomas šaltinis ${src}`);
  }
  return e;
}

/** Parenka atsitiktinį variantą (jei yra): įžanga ir 112 taisyklė. */
export function applyVariant(s: FaSituation, rnd: number): FaSituation & { variant?: string } {
  if (!s.variants?.length) return s;
  const v = s.variants[Math.min(s.variants.length - 1, Math.floor(rnd * s.variants.length))]!;
  return { ...s, intro: v.intro, call112: v.call112, variant: v.id };
}

/** Ar dabar reikia pirma paskambinti 112, kol neatsivers kitas veiksmas. */
export function needs112Gate(s: FaSituation, taskIdx: number, called: boolean, kids: boolean): boolean {
  if (called) return false;
  if (s.tasks[taskIdx]?.call112) return true;
  // Vaikams pirmas žingsnis – pašaukti suaugusįjį, todėl 112 reikalaujama nuo antro
  return s.call112 === 'immediate' && (!kids || taskIdx >= 1);
}
