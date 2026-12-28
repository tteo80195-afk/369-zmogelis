/**
 * Fiziologijos modulis be vaizdo. Žingsnis 50 ms (20 kartų per sekundę).
 *
 * Kraujo netekimo klasės ir rodiklių ribos: ATLS lentelė (PMC10241213, medicinos skirtukas).
 * Mirtinoji triada (šaltis, rūgštėjimas, krešėjimas): PMC7141982.
 * Visos kitos konstantos (kreivių taškai tarp klasių ribų, greičiai, mirties riba) yra žaidimo
 * parametrai, ne medicininiai duomenys – derinami žaidžiant.
 */

export const PHYSIO_DT = 0.05;

export type AtlsClass = 1 | 2 | 3 | 4;

export interface PatientInit {
  weightKg: number;
  /** Jau netekta kraujo iki operacinės, ml. */
  initialLossMl: number;
  hr: number;
  sbp: number;
  dbp: number;
  rr: number;
  spo2: number;
  temp: number;
  /** T25.5: paciento krešėjimo daugiklis kraujavimui (numatyta 1). */
  coagFactor?: number;
}

export interface PhysioInputs {
  /** Kraujavimas be krešėjimo įtakos, ml/min. */
  baseBleedMlMin: number;
  /** Ar pilvas atvertas (šalimas greitesnis). */
  abdomenOpen: boolean;
  /** Šildymo antklodė ir kraujo šildytuvas. */
  warming: boolean;
  /** Ar šiuo metu perpilamas kraujas. */
  transfusing: boolean;
  /** Ar pacientas narkozėje ir ventiliuojamas. */
  ventilated: boolean;
  /** Papildomas AKS sumažėjimas (mmHg), pvz., narkozė be pakankamo tūrio (žaidimo parametras). */
  sbpOffset?: number;
}

export interface Vitals {
  hr: number;
  sbp: number;
  dbp: number;
  rr: number;
  spo2: number;
  temp: number;
  ph: number;
  /** Krešėjimo sutrikimo daugiklis kraujavimui (1 = normalu). */
  coag: number;
  urineMlH: number;
  lostMl: number;
  transfusedMl: number;
  /** Grynasis netekimas (netekta − perpilta) nuo viso kraujo tūrio. */
  lossFrac: number;
  atlsClass: AtlsClass;
  bleedMlMin: number;
  bloodUnitsLeft: number;
  dead: boolean;
  deathReason: string | null;
}

/** Žaidimo parametrai (ne medicininiai duomenys). */
export const PHYSIO_PARAMS = {
  /** Kraujo tūris ml/kg: ATLS lentelės ml skaičiuoti 70 kg (750 ml = 15 % → ~5000 ml). */
  ebvMlPerKg: 71.4,
  /** Kraujo perpylimo greitis, ml/min. */
  transfuseMlMin: 200,
  /** Vienas kraujo vienetas, ml. */
  unitMl: 300,
  /** Rodiklių artėjimo prie tikslo laiko konstanta, s. */
  vitalsTauS: 15,
  phTauS: 90,
  /** Temperatūros pokytis, °C/min. */
  tempBase: -0.02,
  tempOpen: -0.04,
  tempWarming: 0.05,
  tempColdBlood: -0.03,
  /** Mirties riba: grynasis netekimas nuo viso tūrio. */
  deathLossFrac: 0.55,
} as const;

type Curve = ReadonlyArray<readonly [number, number]>;

/** Kreivių taškai (netekimo dalis → reikšmė) parinkti taip, kad patektų į ATLS klasių ribas. */
const HR_CURVE: Curve = [[0, 75], [0.15, 100], [0.3, 120], [0.4, 140], [0.5, 155], [0.6, 165]];
const SBP_CURVE: Curve = [[0, 120], [0.15, 120], [0.3, 108], [0.4, 80], [0.5, 60], [0.6, 40]];
const RR_CURVE: Curve = [[0, 16], [0.15, 20], [0.3, 30], [0.4, 35], [0.5, 40]];
const URINE_CURVE: Curve = [[0, 50], [0.15, 30], [0.3, 15], [0.4, 5], [0.5, 0]];
const SPO2_CURVE: Curve = [[0, 98], [0.3, 96], [0.4, 92], [0.5, 85], [0.6, 75]];

export function interp(curve: Curve, x: number): number {
  const first = curve[0]!;
  if (x <= first[0]) return first[1];
  for (let i = 1; i < curve.length; i++) {
    const [x1, y1] = curve[i]!;
    const [x0, y0] = curve[i - 1]!;
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return curve[curve.length - 1]![1];
}

export function atlsClassOf(lossFrac: number): AtlsClass {
  if (lossFrac < 0.15) return 1;
  if (lossFrac < 0.3) return 2;
  if (lossFrac <= 0.4) return 3;
  return 4;
}

export const CONSCIOUSNESS: Record<AtlsClass, string> = {
  1: 'Kiek neramus',
  2: 'Neramus',
  3: 'Neramus, sutrikęs',
  4: 'Sutrikęs, vangus',
};

export class Physiology {
  readonly ebvMl: number;
  readonly v: Vitals;
  /** Paciento individualūs nukrypimai nuo kreivių (sklaida). */
  private readonly off: { hr: number; sbp: number; rr: number; spo2: number };
  private bloodMlAvailable = 0;
  private readonly coagFactor: number;

  constructor(init: PatientInit) {
    this.coagFactor = init.coagFactor ?? 1;
    this.ebvMl = init.weightKg * PHYSIO_PARAMS.ebvMlPerKg;
    const f = init.initialLossMl / this.ebvMl;
    this.off = {
      hr: init.hr - interp(HR_CURVE, f),
      sbp: init.sbp - interp(SBP_CURVE, f),
      rr: init.rr - interp(RR_CURVE, f),
      spo2: init.spo2 - interp(SPO2_CURVE, f),
    };
    this.v = {
      hr: init.hr,
      sbp: init.sbp,
      dbp: init.dbp,
      rr: init.rr,
      spo2: init.spo2,
      temp: init.temp,
      ph: Physiology.phTarget(f),
      coag: 1,
      urineMlH: interp(URINE_CURVE, f),
      lostMl: init.initialLossMl,
      transfusedMl: 0,
      lossFrac: f,
      atlsClass: atlsClassOf(f),
      bleedMlMin: 0,
      bloodUnitsLeft: 0,
      dead: false,
      deathReason: null,
    };
    this.v.coag = Physiology.coagOf(this.v.temp, this.v.ph) * this.coagFactor;
  }

  static phTarget(lossFrac: number): number {
    return Math.max(6.9, 7.4 - 0.9 * Math.max(0, lossFrac - 0.2));
  }

  /** Šaltis ir rūgštėjimas didina kraujavimą (žaidimo daugiklis). */
  static coagOf(temp: number, ph: number): number {
    return 1 + 0.15 * Math.max(0, 36 - temp) + 1.5 * Math.max(0, 7.3 - ph);
  }

  /** Staigus kraujo netekimas (ml), pvz., ištraukus peilį. */
  burst(ml: number): void {
    this.v.lostMl += ml;
  }

  orderBlood(units: number): void {
    this.bloodMlAvailable += units * PHYSIO_PARAMS.unitMl;
    this.v.bloodUnitsLeft = Math.round(this.bloodMlAvailable / PHYSIO_PARAMS.unitMl);
  }

  step(dt: number, inp: PhysioInputs): void {
    const v = this.v;
    if (v.dead) return;
    const P = PHYSIO_PARAMS;
    const min = dt / 60;

    v.coag = Physiology.coagOf(v.temp, v.ph) * this.coagFactor;
    v.bleedMlMin = inp.baseBleedMlMin * v.coag;
    v.lostMl += v.bleedMlMin * min;

    let transfusingNow = false;
    if (inp.transfusing && this.bloodMlAvailable > 0) {
      const ml = Math.min(this.bloodMlAvailable, P.transfuseMlMin * min);
      this.bloodMlAvailable -= ml;
      v.transfusedMl += ml;
      transfusingNow = true;
    }
    v.bloodUnitsLeft = Math.ceil(this.bloodMlAvailable / P.unitMl - 1e-9);

    const f = Math.max(0, (v.lostMl - v.transfusedMl) / this.ebvMl);
    v.lossFrac = f;
    v.atlsClass = atlsClassOf(f);

    let dTemp = P.tempBase + (inp.abdomenOpen ? P.tempOpen : 0) + (inp.warming ? P.tempWarming : 0);
    if (transfusingNow && !inp.warming) dTemp += P.tempColdBlood;
    v.temp = clamp(v.temp + dTemp * min, 32, 37.2);

    const a = 1 - Math.exp(-dt / P.vitalsTauS);
    const hrT = interp(HR_CURVE, f) + this.off.hr;
    const sbpT = interp(SBP_CURVE, f) + this.off.sbp - (inp.sbpOffset ?? 0);
    const rrT = inp.ventilated ? 14 : interp(RR_CURVE, f) + this.off.rr;
    const spo2T = inp.ventilated ? Math.min(100, interp(SPO2_CURVE, f) + 2) : interp(SPO2_CURVE, f) + this.off.spo2;
    v.hr += (hrT - v.hr) * a;
    v.sbp += (sbpT - v.sbp) * a;
    v.dbp = v.sbp * 0.68;
    v.rr += (rrT - v.rr) * a;
    v.spo2 = clamp(v.spo2 + (spo2T - v.spo2) * a, 50, 100);
    v.urineMlH += (interp(URINE_CURVE, f) - v.urineMlH) * a;
    v.ph += (Physiology.phTarget(f) - v.ph) * (1 - Math.exp(-dt / P.phTauS));

    if (f >= P.deathLossFrac) {
      v.dead = true;
      v.deathReason = 'Mirtinas kraujo netekimas';
      v.hr = 0;
      v.sbp = 0;
      v.dbp = 0;
    }
  }
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}
