/**
 * T25.3: kvėpavimo ir širdies ritmo kreivės vaizdui (be three.js, testuojamos).
 * Tai vaizdo parametrai, ne medicininiai duomenys.
 */

/**
 * Plaučių išsipūtimas 0–1 dirbtinės ventiliacijos metu: įkvėpimas trečdalį ciklo (I:E = 1:2),
 * tolygus pripūtimas ir lėtesnis pasyvus iškvėpimas. rr – įpūtimų per minutę.
 */
export function breath(tS: number, rr: number): number {
  if (rr <= 0) return 0;
  const T = 60 / rr;
  const x = (((tS % T) + T) % T) / T; // 0–1 ciklo dalis
  const ti = 1 / 3;
  if (x < ti) {
    const u = x / ti;
    return u * u * (3 - 2 * u);
  }
  const u = (x - ti) / (1 - ti);
  return Math.exp(-u * 4) * (1 - u); // pasyvus iškvėpimas, pabaigoje – 0
}

/**
 * Širdies susitraukimas 0–1: trumpa sistolė (~35 % ciklo, staigus susitraukimas), ilgesnė diastolė.
 * hr – dūžių per minutę.
 */
export function heartbeat(tS: number, hr: number): number {
  if (hr <= 0) return 0;
  const T = 60 / hr;
  const x = (((tS % T) + T) % T) / T;
  const sys = 0.35;
  if (x >= sys) return 0;
  const u = x / sys;
  return Math.pow(Math.sin(u * Math.PI), 1.5);
}
