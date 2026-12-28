import { mulberry32 } from '../sim/rng';
import { TARGETS, TOOLS } from './data';
import type { Action } from './engine';
import { THIGH_WHY, type ThighGame } from './thigh';
import type { TriageId } from './master';

function wait(g: ThighGame, s: number) {
  while (g.busy && g.phase !== 'ended') g.tick(0.25);
  g.tick(s);
}

/**
 * Atidaus chirurgo eiga šlaunies dūriui: turniketas paliekamas iki proksimalinės ir distalinės kontrolės,
 * šuntas nestabiliam pacientui, pakaitalas iš sveikos kojos – stabiliam, vena po arterijos, pulsas, fasciotomija pagal išemiją.
 * `earlyRelease` – testui: turniketas atlaisvinamas iškart po pjūvio, be kontrolės.
 */
export function playThigh(g: ThighGame, opts: { earlyRelease?: boolean; shunt?: boolean; answerWhy?: boolean } = {}) {
  const doIt = (a: Action) => {
    if (g.phase === 'ended') return;
    g.apply(a);
    wait(g, 1.5);
  };
  const prep: Action[] = [
    { t: 'prep', id: 'tqCheck' }, { t: 'prep', id: 'checklist' }, { t: 'prep', id: 'orderBlood' }, { t: 'prep', id: 'antibiotic' },
    { t: 'prep', id: 'warming' }, { t: 'prep', id: 'prepWide' }, { t: 'table', tool: 'set', on: true }, { t: 'begin' },
  ];
  if (g.master) for (const id of ['look', 'fast', 'operate'] as const) g.apply({ t: 'triage', id });
  for (const a of prep) doIt(a);
  doIt({ t: 'use', tool: 'scalpel', target: 'thighskin' });
  if (opts.earlyRelease) doIt({ t: 'use', tool: 'hands', target: 'tourniquet' });
  doIt({ t: 'use', tool: 'vascular', target: 'femProx' });
  doIt({ t: 'pause' });
  doIt({ t: 'use', tool: 'scalpel', target: 'thighwound' });
  doIt({ t: 'use', tool: 'vascular', target: 'femDist' });
  doIt({ t: 'use', tool: 'hands', target: 'tourniquet' });
  doIt({ t: 'use', tool: 'forceps', target: 'femart' });
  doIt({ t: 'use', tool: 'forceps', target: 'femvein' });
  if (g.artery) {
    doIt({ t: 'use', tool: 'balloon', target: 'femart' });
    if (opts.shunt || g.damageIndicated()) doIt({ t: 'use', tool: 'shunt', target: 'femart' });
    else {
      doIt({ t: 'use', tool: 'scalpel', target: 'saphenous' });
      doIt({ t: 'use', tool: 'needle', target: 'femart' });
    }
  }
  if (g.vein) doIt({ t: 'use', tool: 'needle', target: 'femvein' });
  if (g.kind === 'muscle') doIt({ t: 'use', tool: 'cautery', target: 'thighwound' });
  doIt({ t: 'use', tool: 'hands', target: 'foot' });
  doIt(g.fasciotomyIndicated() ? { t: 'use', tool: 'scalpel', target: 'calf' } : { t: 'noFasciotomy' });
  doIt({ t: 'count' });
  doIt({ t: 'use', tool: 'stapler', target: 'thighskin' });
  for (let i = 0; i < 40 && g.phase !== 'ended'; i++) g.tick(30);
  if (g.master && opts.answerWhy !== false) THIGH_WHY.forEach((w, k) => g.apply({ t: 'why', i: k, choice: w.correct }));
}

/** Atsitiktinis „chirurgas“: renkasi veiksmus aklai (patikrai, kad atsitiktinumas nelaimi). */
export function playThighRandom(g: ThighGame, seed: number, n = 160) {
  const rng = mulberry32(seed);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rng() * xs.length)]!;
  for (let i = 0; i < n && g.phase !== 'ended'; i++) {
    const r = rng();
    let a: Action;
    if (r < 0.03 && g.master) { g.apply({ t: 'triage', id: pick(['look', 'fast', 'operate', 'operate', 'ct', 'observe'] as TriageId[]) }); continue; }
    if (r < 0.06) a = { t: 'begin' };
    else if (r < 0.1) a = { t: 'prep', id: pick(['tqCheck', 'checklist', 'orderBlood', 'antibiotic', 'warming', 'prepWide', 'prepNarrow'] as const) };
    else if (r < 0.15) a = pick<Action>([{ t: 'pause' }, { t: 'count' }, { t: 'noFasciotomy' }]);
    else if (r < 0.17) a = { t: 'table', tool: 'set', on: true };
    else a = { t: 'use', tool: pick(TOOLS).id, target: pick(TARGETS).id };
    g.apply(a);
    while (g.busy && (g.phase as string) !== 'ended') g.tick(0.25);
    g.tick(1 + rng() * 3);
  }
  for (let i = 0; i < 40 && g.phase !== 'ended'; i++) g.tick(30);
}
