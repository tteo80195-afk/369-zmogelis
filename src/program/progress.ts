/**
 * 26 savaičių programa (T21). Gryna logika: dienų įskaitymas, savaitės, blokai, laikrodžio keitimo aptikimas,
 * eksportas į failą ir importas su kontroline suma.
 *
 * Laiko negalima nusipirkti ar pagreitinti: diena įskaitoma tik jei tą kalendorinę dieną buvo bent 10 min.
 * tikros praktikos (matuojama performance.now, kurio nepakeičia sistemos laikrodis) ir bent vienas pratimas.
 * Jei data juda atgal arba tos pačios sesijos metu peršoka į priekį daugiau, nei praėjo tikro laiko, –
 * įrašomas įspėjimas ir ta diena neįskaitoma.
 */
export const MIN_PRACTICE_MS = 10 * 60_000;

export interface DayRecord {
  date: string; // YYYY-MM-DD (vietinė)
  practiceMs: number;
  exercises: number;
}

export interface Progress {
  version: 1;
  startedOn: string | null;
  days: DayRecord[];
  /** Paskutinis matytas laikrodis (ms) – grįžimui atgal aptikti. */
  lastWall: number;
  warnings: string[];
  /** Dabartinė išlaikymų serija: bloko id → iš eilės išlaikytų bandymų dienos (nesėkmė seriją nutraukia). */
  passes: Record<string, string[]>;
  /** Blokai, išlaikyti du kartus iš eilės skirtingomis dienomis (lieka išlaikyti). */
  done?: Record<string, boolean>;
  handScores: number[];
  caseScores: { caseId: string; score: number; date: string; critical: boolean }[];
}

export function emptyProgress(): Progress {
  return { version: 1, startedOn: null, days: [], lastWall: 0, warnings: [], passes: {}, handScores: [], caseScores: [] };
}

export function localDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export interface Session {
  /** Sesijos pradžia: laikrodis ir performance.now. */
  wall0: number;
  mono0: number;
}

/**
 * Įrašo praktikos laiką. wall – Date.now(), mono – performance.now().
 * Grąžina naują pažangą ir ar aptiktas laikrodžio keitimas.
 */
export function addPractice(p: Progress, s: Session, wall: number, mono: number, practiceMs: number, exercises: number): { p: Progress; tamper: string | null } {
  const q: Progress = structuredClone(p);
  let tamper: string | null = null;
  if (q.lastWall && wall < q.lastWall - 5 * 60_000) tamper = `Laikrodis pasuktas atgal (${localDate(q.lastWall)} → ${localDate(wall)}).`;
  const wallDelta = wall - s.wall0, monoDelta = mono - s.mono0;
  if (wallDelta - monoDelta > 60 * 60_000) tamper = `Sesijos metu data peršoko ${(wallDelta / 3_600_000).toFixed(1)} val., o praėjo ${(monoDelta / 60_000).toFixed(0)} min.`;
  if (tamper) {
    q.warnings.push(`${localDate(wall)}: ${tamper} Diena neįskaityta.`);
    return { p: q, tamper };
  }
  q.lastWall = Math.max(q.lastWall, wall);
  const date = localDate(wall);
  if (!q.startedOn) q.startedOn = date;
  const day = q.days.find((d) => d.date === date);
  if (day) {
    day.practiceMs += practiceMs;
    day.exercises += exercises;
  } else q.days.push({ date, practiceMs, exercises });
  return { p: q, tamper: null };
}

export function countedDays(p: Progress): string[] {
  return p.days.filter((d) => d.practiceMs >= MIN_PRACTICE_MS && d.exercises >= 1).map((d) => d.date).sort();
}

/** Savaitės (nuo pradžios) su bent 4 įskaitytomis dienomis. */
export function fullWeeks(p: Progress): number[] {
  if (!p.startedOn) return [];
  const start = Date.parse(`${p.startedOn}T00:00:00`);
  const byWeek = new Map<number, Set<string>>();
  for (const d of countedDays(p)) {
    const w = Math.floor((Date.parse(`${d}T00:00:00`) - start) / (7 * 86_400_000)) + 1;
    if (!byWeek.has(w)) byWeek.set(w, new Set());
    byWeek.get(w)!.add(d);
  }
  return [...byWeek.entries()].filter(([, s]) => s.size >= 4).map(([w]) => w).sort((a, b) => a - b);
}

export interface Block {
  id: string;
  weeks: [number, number];
  title: string;
  pass: string;
  /** Ar žaidime jau yra turinys šiam blokui. */
  available: boolean;
}

export const BLOCKS: Block[] = [
  { id: 'b1', weeks: [1, 4], title: 'Mazgai, siūlės, instrumentai', pass: 'Siūlės pratimas: 20 iš eilės ≥ 9,0 (prasčiausias)', available: true },
  { id: 'b2', weeks: [5, 8], title: 'Anatomija be užrašų ir jos variantai', pass: '95 % struktūrų atpažinta per 5 s', available: false },
  { id: 'b3', weeks: [9, 12], title: 'Kraujavimo stabdymas', pass: 'Kepenų atvejis: netektis iki 300 ml', available: true },
  { id: 'b4', weeks: [13, 16], title: 'Kepenys, blužnis, žarna', pass: '3 atvejai, bent 85 taškai', available: true },
  { id: 'b5', weeks: [17, 20], title: 'Krizės: šaltis, rūgštėjimas, kreša blogai', pass: 'Teisingai pasirinkta žalos kontrolė 5 iš 5', available: false },
  { id: 'b6', weeks: [21, 24], title: 'Reti variantai ir komplikacijos', pass: '4 atvejai, bent 88 taškai', available: true },
];

/**
 * Bloko bandymas: išlaikymas pratęsia seriją (viena diena – vienas įrašas), nesėkmė seriją nutraukia.
 * Blokas išlaikytas, kai serijoje yra dvi skirtingos dienos iš eilės.
 */
export function recordAttempt(p: Progress, blockId: string, date: string, passed: boolean): Progress {
  const q = structuredClone(p);
  q.done = { ...(q.done ?? {}) };
  if (!passed) {
    q.passes[blockId] = [];
    return q;
  }
  const list = q.passes[blockId] ?? [];
  if (!list.includes(date)) list.push(date);
  q.passes[blockId] = list;
  if (new Set(list).size >= 2) q.done[blockId] = true;
  return q;
}

/** Suderinamumui: išlaikymas be nesėkmės. */
export function recordPass(p: Progress, blockId: string, date: string): Progress {
  return recordAttempt(p, blockId, date, true);
}

export function blockDone(p: Progress, blockId: string): boolean {
  return !!p.done?.[blockId];
}

/** Rangas „Chirurgas“: visos sąlygos kartu. */
export function rankStatus(p: Progress) {
  const last20 = p.handScores.slice(-20);
  const hand = last20.length >= 20 ? Math.min(...last20) : null;
  const weeks = fullWeeks(p).length;
  const blocks = BLOCKS.every((b) => blockDone(p, b.id));
  const exam = p.caseScores.slice(-5);
  const examOk = exam.length === 5 && exam.every((c) => c.score >= 90 && !c.critical);
  return { hand, handOk: hand !== null && hand >= 9, weeks, weeksOk: weeks >= 26, blocks, examOk, rank: hand !== null && hand >= 9 && weeks >= 26 && blocks && examOk };
}

// ---------- Failas ----------
function checksum(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

export function exportProgress(p: Progress): string {
  const body = JSON.stringify(p);
  return JSON.stringify({ kind: 'skalpelis-pazanga', body, sum: checksum(body) }, null, 1);
}

export function importProgress(text: string): { p: Progress | null; error: string | null } {
  try {
    const o = JSON.parse(text);
    if (o.kind !== 'skalpelis-pazanga') return { p: null, error: 'Tai ne pažangos failas.' };
    if (checksum(o.body) !== o.sum) return { p: null, error: 'Failas pakeistas ranka (kontrolinė suma nesutampa).' };
    return { p: JSON.parse(o.body) as Progress, error: null };
  } catch {
    return { p: null, error: 'Failo nepavyko perskaityti.' };
  }
}
