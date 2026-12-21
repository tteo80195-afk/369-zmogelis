import type { PatientInit } from '../sim/physiology';

export interface CaseStep {
  n: number;
  id: string;
  lt: string;
  tools: string;
  error: string;
  hint: { what: string; with: string; where: string[] };
  source: string;
  needs_review: boolean;
}

export interface CaseVariant {
  id: string;
  lt: string;
  secondary: string | null;
  /** Keli pažeisti organai (durtinė žaizda): kiekvieną reikia rasti ir susiūti. */
  secondaries?: string[];
  contamination?: boolean;
}

export interface CaseData {
  id: string;
  title: { lt: string; en: string };
  story: { lt: string; en: string };
  patient: PatientInit;
  patientSource: string;
  equipment: string[];
  prepSeconds: number;
  operationSeconds: number;
  bloodUnits: number;
  variants: CaseVariant[];
  variantSource: string;
  bleeding: {
    knifeIn: number;
    knifeOutNothing: number;
    handCompression: number;
    pringle: number;
    packed: number;
    balloon: number;
    ligated: number;
    capsuleTear: number;
    secondaryInjury: number;
    coagulationFactor: number;
    /** Ištraukus peilį be Pringle vien rankų spaudimas sumažina tik iki šio (ml/min). */
    handOnlyAfterKnife: number;
    /** Staigus netekimas ištraukus peilį (ml): be Pringle ir su juo. */
    burstNoPringleMl: number;
    burstWithPringleMl: number;
  };
  physiologyGame: {
    /** Narkozė be kraujo perpylimo: AKS krinta tiek mmHg per anesthesiaDropMinutes. */
    anesthesiaSbpDrop: number;
    anesthesiaDropMinutes: number;
    /** Uždarius pilvą esant mažesniam AKS pacientas miršta po operacijos. */
    closeMinSbp: number;
    /** AKS žemiau šios ribos ilgiau nei shockDeathSeconds – mirtis. */
    shockDeathSbp: number;
    shockDeathSeconds: number;
  };
  steps: CaseStep[];
  sources: { id: string; title: string; url: string }[];
}

/** Paprasta schemos patikra: atvejo failas turi visus laukus, kiekvienas žingsnis turi šaltinį. */
export function validateCase(c: unknown): string[] {
  const errs: string[] = [];
  const o = c as Partial<CaseData>;
  if (!o || typeof o !== 'object') return ['Atvejis nėra objektas'];
  for (const k of ['id', 'title', 'story', 'patient', 'prepSeconds', 'operationSeconds', 'variants', 'bleeding', 'steps'] as const) {
    if (o[k] === undefined) errs.push(`Trūksta lauko ${k}`);
  }
  if (Array.isArray(o.steps)) {
    o.steps.forEach((s, i) => {
      if (s.n !== i + 1) errs.push(`Žingsnio ${i + 1} numeris ${s.n}`);
      if (!s.source && !s.needs_review) errs.push(`Žingsnis ${s.n} be šaltinio ir be needs_review`);
      if (!s.hint?.what || !s.hint?.with || !Array.isArray(s.hint?.where)) errs.push(`Žingsnio ${s.n} patarimas neišsamus`);
    });
  }
  if (Array.isArray(o.variants) && o.variants.length === 0) errs.push('Nėra variantų');
  return errs;
}
