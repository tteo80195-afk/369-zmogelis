import { describe, expect, it } from 'vitest';
import { crisisSet, damageIndicated } from '../src/program/crisis';

describe('Programos blokas „Krizės“', () => {
  it('taisyklė sutampa su žaidimo varikliu: šaltis, rūgštėjimas, krešėjimas, tarša', () => {
    const ok = { temp: 36, ph: 7.3, coag: 1.1, contamination: false };
    expect(damageIndicated(ok)).toBe(false);
    expect(damageIndicated({ ...ok, temp: 34.9 })).toBe(true);
    expect(damageIndicated({ ...ok, ph: 7.19 })).toBe(true);
    expect(damageIndicated({ ...ok, coag: 1.6 })).toBe(true);
    expect(damageIndicated({ ...ok, contamination: true })).toBe(true);
  });
  it('rinkinys: 5 atvejai, atsakymas atitinka suapvalintas reikšmes, pasitaiko abu sprendimai', () => {
    let dmg = 0, def = 0;
    for (let s = 1; s < 200; s++) {
      const set = crisisSet(s);
      expect(set).toHaveLength(5);
      for (const c of set) {
        expect(c.damage).toBe(damageIndicated(c));
        if (c.damage) dmg++;
        else def++;
      }
    }
    expect(dmg).toBeGreaterThan(200);
    expect(def).toBeGreaterThan(200);
  });
});
