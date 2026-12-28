import { describe, expect, it } from 'vitest';
import { freshnessStep, soakLevel, wetTarget, CLOT_SECONDS } from '../src/scene/blood';
import { SSS_OK, setWetness, tissue, TISSUE, vesselNet } from '../src/scene/textures';

describe('Audiniai ir kraujas (T25.2)', () => {
  it('šviesos sklaida įterpiama į three.js fizikinę medžiagą (šios versijos šešėliuoklis atpažintas)', () => {
    expect(SSS_OK).toBe(true);
    const m = tissue(TISSUE.liver);
    expect(m.customProgramCacheKey()).toBe('tissue-sss');
  });
  it('kraujagyslių tinklas: plonos linijos, užima 2–25 % paviršiaus, ne tuščias', () => {
    const v = vesselNet(256, 19, 8);
    const covered = v.filter((x) => x > 0.2).length / v.length;
    expect(covered).toBeGreaterThan(0.02);
    expect(covered).toBeLessThan(0.25);
  });
  it('drėgnumas keičia blizgesį: šlapias – stiprus ir lygus, sausas – silpnesnis ir šiurkštesnis', () => {
    const m = tissue(TISSUE.bowel);
    setWetness(1);
    const wet = { cc: m.clearcoat, ccr: m.clearcoatRoughness, r: m.roughness };
    setWetness(0);
    expect(m.clearcoat).toBeLessThan(wet.cc);
    expect(m.clearcoatRoughness).toBeGreaterThan(wet.ccr);
    expect(m.roughness).toBeGreaterThan(wet.r);
    setWetness(1);
  });
  it('stovintis kraujas sukreša per ~3 min., kraujuojant lieka šviežias', () => {
    let f = 1;
    for (let t = 0; t < CLOT_SECONDS; t += 0.1) f = freshnessStep(f, 0, 300, 0.1);
    expect(f).toBeLessThan(0.02);
    let g = 0.2;
    for (let t = 0; t < 40; t += 0.1) g = freshnessStep(g, 150, 300, 0.1);
    expect(g).toBeGreaterThan(0.8);
  });
  it('drėgnumas: atverta – šlapia, po 30 min. ir su servetėlėmis – sausiau', () => {
    expect(wetTarget(false, 0, 0, 0, 0)).toBe(1);
    const fresh = wetTarget(true, 0, 0.5, 0.5, 0);
    const later = wetTarget(true, 1800, 0, 0, 5);
    expect(fresh).toBeGreaterThan(later);
    expect(later).toBeGreaterThanOrEqual(0);
  });
  it('servetėlė prisigeria per 25 s', () => {
    expect(soakLevel(0)).toBe(0);
    expect(soakLevel(12.5)).toBeCloseTo(0.5);
    expect(soakLevel(60)).toBe(1);
  });
});
