import { mulberry32 } from '../sim/rng';

/**
 * Programos blokas „Krizės: šaltis, rūgštėjimas, kreša blogai“ (17–20 sav.).
 * Penki pacientai operacijos viduryje: reikia pasirinkti galutinį sutvarkymą arba žalos kontrolę.
 * Taisyklė ta pati kaip žaidimo variklyje (src/game/engine.ts damageIndicated): temperatūra < 35 °C,
 * pH < 7,2, krešėjimo rodiklis > 1,5 (mirtinoji triada, PMC7141982) arba žarnų turinio tarša (Vanderbilt).
 * Ribos – žaidimo parametrai, needs_review.
 */
export interface CrisisCase {
  temp: number;
  ph: number;
  /** Krešėjimo rodiklis (INR tipo santykis). */
  coag: number;
  contamination: boolean;
  /** Teisingas pasirinkimas. */
  damage: boolean;
  /** Kodėl (rodoma po atsakymo). */
  why: string;
}

export function damageIndicated(c: Pick<CrisisCase, 'temp' | 'ph' | 'coag' | 'contamination'>): boolean {
  return c.temp < 35 || c.ph < 7.2 || c.coag > 1.5 || c.contamination;
}

export function explain(c: Pick<CrisisCase, 'temp' | 'ph' | 'coag' | 'contamination'>): string {
  const r: string[] = [];
  if (c.temp < 35) r.push(`šąla (${c.temp.toFixed(1)} °C < 35)`);
  if (c.ph < 7.2) r.push(`rūgštėja (pH ${c.ph.toFixed(2)} < 7,2)`);
  if (c.coag > 1.5) r.push(`blogai kreša (${c.coag.toFixed(1)} > 1,5)`);
  if (c.contamination) r.push('žarnų turinio tarša');
  return r.length
    ? `Žalos kontrolė: ${r.join(', ')}. Trumpa operacija, gaivinimas ir šildymas, galutinis sutvarkymas vėliau (PMC7141982).`
    : 'Galutinis sutvarkymas: pacientas šiltas, pH ir krešėjimas tinkami, taršos nėra.';
}

/** Penki atvejai, maždaug pusė – žalos kontrolei; reikšmės arti ribų, kad reikėtų skaityti rodiklius. */
export function crisisSet(seed: number, n = 5): CrisisCase[] {
  const rng = mulberry32(seed >>> 0);
  const out: CrisisCase[] = [];
  for (let i = 0; i < n; i++) {
    const want = rng() < 0.5;
    let c = { temp: 35.3 + rng() * 1.5, ph: 7.22 + rng() * 0.14, coag: 1.0 + rng() * 0.45, contamination: false };
    if (want) {
      const k = Math.floor(rng() * 4);
      if (k === 0) c.temp = 33.6 + rng() * 1.3;
      if (k === 1) c.ph = 7.05 + rng() * 0.13;
      if (k === 2) c.coag = 1.6 + rng() * 0.8;
      if (k === 3) c.contamination = true;
    }
    c = { ...c, temp: Math.round(c.temp * 10) / 10, ph: Math.round(c.ph * 100) / 100, coag: Math.round(c.coag * 10) / 10 };
    out.push({ ...c, damage: damageIndicated(c), why: explain(c) });
  }
  return out;
}
