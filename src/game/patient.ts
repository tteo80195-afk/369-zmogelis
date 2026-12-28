import { mulberry32 } from '../sim/rng';

/**
 * T25.5: paciento generatorius pagal sėklą. Kartu su 1000 dūrių – daugiau nei milijonas skirtingų partijų.
 * Žaidimo eigai įtaka švelni (kad kiekvieną partiją atidus chirurgas galėtų laimėti):
 * masė keičia kraujo tūrį ir pradinį netekimą proporcingai, krešėjimas – kraujavimą ±, riebalai ir sąaugos –
 * pjūvio ir pilvaplėvės atvėrimo trukmę. Kiti dalykai keičia vaizdą ir aprašymą.
 * Skaičiai – žaidimo parametrai, ne medicininiai duomenys; anatominiai variantai pažymėti needs_review.
 */

export type Sex = 'vyras' | 'moteris';
export type Scar = 'apendektomija' | 'cholecistektomija' | 'vidurinė laparotomija' | 'cezario pjūvis' | 'išvarža';
export type BloodType = '0+' | '0−' | 'A+' | 'A−' | 'B+' | 'B−' | 'AB+' | 'AB−';

export interface Patient {
  sex: Sex;
  age: number;
  heightCm: number;
  massKg: number;
  /** Poodinio riebalų sluoksnio storis pilvo sienoje, mm. */
  fatMm: number;
  /** Odos spalva 0–5 (šviesiausia – tamsiausia). */
  skin: number;
  scars: Scar[];
  /** Sąaugos po senų operacijų (pilvaplėvę atverti ilgiau). */
  adhesions: boolean;
  /** Organų dydžio daugikliai (0,85–1,15). */
  organScale: { liver: number; spleen: number; heart: number; kidney: number };
  variants: {
    /** Kairioji kepenų skiltis: trumpa / įprasta / ilga (siekia blužnį). */
    leftLobe: 'trumpa' | 'įprasta' | 'ilga';
    /** Papildoma blužnis (needs_review). */
    accessorySpleen: boolean;
    /** Dešinioji kepenų arterija iš viršutinės pasaito arterijos (needs_review). */
    replacedRightHepatic: boolean;
  };
  bloodType: BloodType;
  /** Krešėjimo daugiklis kraujavimui (0,9–1,15; 1 – įprastas). */
  coagFactor: number;
}

/** Odos spalvos (sRGB), 6 tonai – audinio medžiagos daugiklis. */
export const SKIN_TONES = [0xf2d3c2, 0xe0b49a, 0xc98f74, 0xa86c50, 0x7d4f38, 0x5a3626];

const BLOOD: [BloodType, number][] = [['0+', 0.33], ['0−', 0.06], ['A+', 0.32], ['A−', 0.06], ['B+', 0.13], ['B−', 0.03], ['AB+', 0.05], ['AB−', 0.02]];

export function generatePatient(seed: number): Patient {
  // Atskiras srautas nuo dūrio parinkimo (kitas daugiklis), kad pacientas nepriklausytų nuo dūrio
  const r = mulberry32((Math.floor(seed) * 2654435761) >>> 0 ^ 0x9e3779b9);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)]!;
  const sex: Sex = r() < 0.75 ? 'vyras' : 'moteris';
  const age = 18 + Math.floor(r() * 68); // 18–85
  const heightCm = Math.round((sex === 'vyras' ? 166 : 154) + r() * 26);
  const bmi = 18.5 + r() * 16; // 18,5–34,5
  const massKg = Math.round(bmi * (heightCm / 100) ** 2);
  const fatMm = Math.round(Math.max(5, (bmi - 17) * 2.4 + (sex === 'moteris' ? 4 : 0) + r() * 6));
  const skin = Math.floor(r() * SKIN_TONES.length);
  const scars: Scar[] = [];
  const pool: Scar[] = ['apendektomija', 'cholecistektomija', 'vidurinė laparotomija', 'išvarža'];
  if (sex === 'moteris') pool.push('cezario pjūvis');
  const nScars = r() < 0.55 ? 0 : r() < 0.75 ? 1 : 2;
  while (scars.length < nScars) {
    const s = pick(pool);
    if (!scars.includes(s)) scars.push(s);
  }
  const adhesions = scars.some((s) => s === 'vidurinė laparotomija' || s === 'cholecistektomija') ? r() < 0.7 : scars.length > 0 && r() < 0.25;
  const sc = () => Math.round((0.85 + r() * 0.3) * 100) / 100;
  const organScale = { liver: sc(), spleen: sc(), heart: sc(), kidney: sc() };
  const lobeR = r();
  const variants = {
    leftLobe: (lobeR < 0.15 ? 'trumpa' : lobeR > 0.85 ? 'ilga' : 'įprasta') as Patient['variants']['leftLobe'],
    accessorySpleen: r() < 0.12,
    replacedRightHepatic: r() < 0.12,
  };
  let x = r(), bloodType: BloodType = '0+';
  for (const [t, p] of BLOOD) { if (x < p) { bloodType = t; break; } x -= p; }
  const coagFactor = Math.round((0.9 + r() * 0.25) * 100) / 100;
  return { sex, age, heightCm, massKg, fatMm, skin, scars, adhesions, organScale, variants, bloodType, coagFactor };
}

/** Raktas skirtingiems deriniams skaičiuoti (visi požymiai, organų dydžiai – 1 % tikslumu). */
export function patientKey(p: Patient): string {
  return [p.sex, p.age, p.massKg, p.fatMm, p.skin, p.scars.join('+'), p.adhesions ? 1 : 0, p.organScale.liver, p.organScale.spleen, p.organScale.heart, p.organScale.kidney, p.variants.leftLobe, p.variants.accessorySpleen ? 1 : 0, p.variants.replacedRightHepatic ? 1 : 0, p.bloodType, p.coagFactor].join('|');
}

/** Trumpas aprašymas įkėlimo langui ir brifingui. */
export function describePatient(p: Patient): string {
  const scar = p.scars.length ? ` Randai: ${p.scars.join(', ')}${p.adhesions ? ' (tikėtinos sąaugos)' : ''}.` : '';
  return `${p.sex === 'vyras' ? 'Vyras' : 'Moteris'}, ${p.age} m., ${p.massKg} kg, ūgis ${p.heightCm} cm, kraujo grupė ${p.bloodType}.${scar}`;
}

/**
 * Masė keičia kraujo tūrį tik pusiau (kūno sudėjimas), o pradinis netekimas skaliuojamas taip,
 * kad pradžios būklė (netekimo dalis, rodikliai) liktų atvejo aprašyme nurodyta.
 */
export function effectiveWeight(p: Patient, caseWeightKg: number): number {
  return caseWeightKg + (p.massKg - caseWeightKg) * 0.5;
}
