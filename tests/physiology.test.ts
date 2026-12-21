import { describe, expect, it } from 'vitest';
import { Physiology, PHYSIO_DT, atlsClassOf, type PhysioInputs, type PatientInit } from '../src/sim/physiology';

const healthy: PatientInit = { weightKg: 70, initialLossMl: 0, hr: 75, sbp: 120, dbp: 80, rr: 16, spo2: 98, temp: 36.8 };
const calm: PhysioInputs = { baseBleedMlMin: 0, abdomenOpen: false, warming: false, transfusing: false, ventilated: false };

function run(p: Physiology, seconds: number, inp: PhysioInputs) {
  for (let t = 0; t < seconds; t += PHYSIO_DT) p.step(PHYSIO_DT, inp);
}

/** Netekus duoto kiekio ir rodikliams nusistovėjus. */
function settledAt(lossMl: number) {
  const p = new Physiology({ ...healthy, initialLossMl: 0 });
  p.v.lostMl = lossMl;
  run(p, 120, calm);
  return p.v;
}

describe('ATLS kraujo netekimo klasės (70 kg)', () => {
  it('I klasė: < 750 ml, pulsas < 100, kvėpavimas 14–20, spaudimas normalus', () => {
    const v = settledAt(600);
    expect(v.atlsClass).toBe(1);
    expect(v.hr).toBeLessThan(100);
    expect(v.rr).toBeGreaterThanOrEqual(14);
    expect(v.rr).toBeLessThanOrEqual(20);
    expect(v.sbp).toBeGreaterThan(110);
    expect(v.urineMlH).toBeGreaterThan(30);
  });
  it('II klasė: 750–1500 ml, pulsas 100–120, kvėpavimas 20–30, spaudimas normalus', () => {
    const v = settledAt(1100);
    expect(v.atlsClass).toBe(2);
    expect(v.hr).toBeGreaterThanOrEqual(100);
    expect(v.hr).toBeLessThanOrEqual(120);
    expect(v.rr).toBeGreaterThanOrEqual(20);
    expect(v.rr).toBeLessThanOrEqual(30);
    expect(v.sbp).toBeGreaterThan(105);
  });
  it('III klasė: 1500–2000 ml, pulsas 120–140, kvėpavimas 30–40, spaudimas sumažėjęs', () => {
    const v = settledAt(1800);
    expect(v.atlsClass).toBe(3);
    expect(v.hr).toBeGreaterThanOrEqual(120);
    expect(v.hr).toBeLessThanOrEqual(140);
    expect(v.rr).toBeGreaterThanOrEqual(30);
    expect(v.rr).toBeLessThanOrEqual(40);
    expect(v.sbp).toBeLessThan(105);
    expect(v.sbp).toBeGreaterThan(75);
  });
  it('IV klasė: > 2000 ml, pulsas > 140, kvėpavimas > 35, spaudimas labai sumažėjęs', () => {
    const v = settledAt(2300);
    expect(v.atlsClass).toBe(4);
    expect(v.hr).toBeGreaterThan(140);
    expect(v.rr).toBeGreaterThan(35);
    expect(v.sbp).toBeLessThan(75);
  });
  it('klasių ribos', () => {
    expect(atlsClassOf(0.1)).toBe(1);
    expect(atlsClassOf(0.2)).toBe(2);
    expect(atlsClassOf(0.35)).toBe(3);
    expect(atlsClassOf(0.45)).toBe(4);
  });
});

describe('Atvejo pacientas ir gerėjimas', () => {
  const patient: PatientInit = { weightKg: 75, initialLossMl: 1700, hr: 128, sbp: 85, dbp: 60, rr: 32, spo2: 95, temp: 35.4 };

  it('pradiniai rodikliai atitinka atvejo kortelę ir III klasę', () => {
    const p = new Physiology(patient);
    expect(p.v.atlsClass).toBe(3);
    expect(p.v.hr).toBe(128);
    expect(p.v.sbp).toBe(85);
  });

  it('sustabdžius kraujavimą ir perpylus kraujo rodikliai gerėja palaipsniui, ne šuoliu', () => {
    const p = new Physiology(patient);
    p.orderBlood(6);
    const hrs: number[] = [];
    const sbps: number[] = [];
    for (let s = 0; s < 240; s++) {
      run(p, 1, { baseBleedMlMin: 5, abdomenOpen: true, warming: true, transfusing: true, ventilated: true });
      hrs.push(p.v.hr);
      sbps.push(p.v.sbp);
    }
    // Per pirmą sekundę pokytis mažas.
    expect(Math.abs(hrs[0]! - 128)).toBeLessThan(3);
    // Monotoniškai gerėja.
    for (let i = 1; i < hrs.length; i++) {
      expect(hrs[i]!).toBeLessThanOrEqual(hrs[i - 1]! + 1e-9);
      expect(sbps[i]!).toBeGreaterThanOrEqual(sbps[i - 1]! - 1e-9);
    }
    expect(p.v.hr).toBeLessThan(115);
    expect(p.v.sbp).toBeGreaterThan(95);
    expect(p.v.atlsClass).toBeLessThan(3);
  });

  it('be kraujo sustabdymo ištrauktas peilis (400 ml/min) per kelias minutes baigiasi mirtimi', () => {
    const p = new Physiology(patient);
    let t = 0;
    while (!p.v.dead && t < 600) {
      p.step(PHYSIO_DT, { baseBleedMlMin: 400, abdomenOpen: true, warming: false, transfusing: false, ventilated: true });
      t += PHYSIO_DT;
    }
    expect(p.v.dead).toBe(true);
    expect(t).toBeLessThan(240);
  });

  it('mirtinoji triada: šaltis ir rūgštėjimas didina kraujavimą, šildymas mažina šalimą', () => {
    expect(Physiology.coagOf(34, 7.1)).toBeGreaterThan(Physiology.coagOf(36.5, 7.35));
    const cold = new Physiology(patient);
    const warm = new Physiology(patient);
    run(cold, 300, { ...calm, abdomenOpen: true });
    run(warm, 300, { ...calm, abdomenOpen: true, warming: true });
    expect(warm.v.temp).toBeGreaterThan(cold.v.temp);
  });
});
