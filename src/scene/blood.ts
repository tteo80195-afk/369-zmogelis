/**
 * T25.2: kraujo krešėjimo ir audinių drėgnumo taisyklės (be three.js, kad būtų galima testuoti).
 * Tai vaizdo parametrai, ne medicininiai duomenys.
 */

/** Kiek laiko (s) stovintis kraujas ertmėje tamsėja iki krešulio spalvos. */
export const CLOT_SECONDS = 180;

/**
 * Kraujo šviežumas 0–1 (1 – ką tik ištekėjęs, ryškus; 0 – sukrešėjęs, tamsus ir matinis).
 * Šviežias kraujas „atskiedžia“ stovintį pagal kiekį, stovintis krešėja tolygiai.
 */
export function freshnessStep(fresh: number, bleedMlMin: number, poolMl: number, dt: number): number {
  const added = (bleedMlMin / 60) * dt * 3;
  return Math.min(1, Math.max(0, fresh + added / Math.max(60, poolMl) - dt / CLOT_SECONDS));
}

/**
 * Audinių drėgnumo tikslas 0–1: ką tik atverta – šlapia, laikui bėgant džiūsta,
 * kraujas ertmėje ir kraujavimas drėkina, servetėlės nusausina.
 */
export function wetTarget(open: boolean, opTimeS: number, poolLevel: number, bleedNear: number, packs: number): number {
  if (!open) return 1;
  return Math.max(0, Math.min(1, 0.3 + 0.35 * Math.exp(-opTimeS / 900) + 0.3 * poolLevel + 0.2 * bleedNear - 0.06 * packs));
}

/** Servetėlės prisigėrimas 0–1 per ~25 s žaidimo laiko. */
export function soakLevel(secondsInPlace: number): number {
  return Math.max(0, Math.min(1, secondsInPlace / 25));
}
