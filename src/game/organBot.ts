import { mulberry32 } from '../sim/rng';
import { INSPECT, QUADRANTS, TARGETS, TOOLS, type TargetId } from './data';
import type { Action } from './engine';
import type { TriageId } from './master';
import { ORGAN_WHY, type OrganGame } from './organ';
import { CHEST_ORGANS, drainTargets } from './stab';

type OAction = Action | { t: 'triage'; id: TriageId } | { t: 'why'; i: number; choice: number };
const VESSELS: TargetId[] = ['aorta', 'ivc'];

function wait(g: OrganGame, s: number) {
  while (g.busy && g.phase !== 'ended') g.tick(0.25);
  g.tick(s);
}

/** Atidaus chirurgo eiga bet kuriai durtinei žaizdai (be kepenų ir blužnies). */
export function playOrgan(g: OrganGame, opts: { react?: boolean; answerWhy?: boolean } = {}) {
  const doIt = (a: OAction) => {
    if (g.phase === 'ended') return;
    g.apply(a as Action);
    wait(g, 1.5);
    if (opts.react) {
      for (const c of g.comps) {
        if (c.at === null || c.handled || g.phase !== 'op') continue;
        if (c.id === 'lineStop' && !g.f.paused) { g.apply({ t: 'pause' }); wait(g, 1); }
        if (c.id === 'rebleed' && c.target) { g.apply({ t: 'use', tool: 'needle', target: c.target }); wait(g, 1); }
      }
    }
  };
  if (g.master) {
    doIt({ t: 'triage', id: 'look' });
    doIt({ t: 'triage', id: 'fast' });
    doIt({ t: 'triage', id: g.kind === 'wall' ? 'observe' : 'operate' });
  }
  const secs = g.secs();
  const vessel = secs.filter((t) => VESSELS.includes(t));
  const seq: OAction[] = [
    { t: 'prep', id: 'fixKnife' }, { t: 'prep', id: 'checklist' }, { t: 'prep', id: 'orderBlood' }, { t: 'prep', id: 'antibiotic' },
    { t: 'prep', id: 'warming' }, { t: 'prep', id: 'prepWide' }, { t: 'table', tool: 'set', on: true }, { t: 'begin' },
    { t: 'use', tool: 'scalpel', target: 'skin' }, { t: 'use', tool: 'scissors', target: 'peritoneum' }, { t: 'use', tool: 'suction', target: 'abdomen' },
    ...QUADRANTS.map((q): OAction => ({ t: 'use', tool: 'sponges', target: q })),
    { t: 'pause' }, { t: 'use', tool: 'retractor', target: 'abdomen' },
    ...vessel.map((v): OAction => ({ t: 'use', tool: 'vascular', target: v })),
    { t: 'use', tool: 'hands', target: 'knife' },
    ...vessel.map((v): OAction => ({ t: 'use', tool: 'needle', target: v })),
  ];
  for (const a of seq) doIt(a);
  for (const d of drainTargets(g.stab, secs)) doIt({ t: 'use', tool: 'tube', target: d });
  for (const t of secs.filter((x) => !VESSELS.includes(x) && !CHEST_ORGANS.includes(x))) {
    doIt({ t: 'use', tool: 'forceps', target: t });
    doIt({ t: 'use', tool: 'needle', target: t });
  }
  for (const t of INSPECT) doIt({ t: 'use', tool: 'forceps', target: t });
  if (g.variant.contamination) doIt({ t: 'use', tool: 'suction', target: 'abdomen' });
  const dmg = g.damageIndicated();
  doIt({ t: 'decide', choice: dmg ? 'damage' : 'definitive' });
  for (const q of QUADRANTS) doIt({ t: 'use', tool: 'forceps', target: q });
  doIt({ t: 'count' });
  if (dmg) doIt({ t: 'tempClose' });
  else for (const a of [{ t: 'drain' }, { t: 'use', tool: 'needle', target: 'fascia' }, { t: 'use', tool: 'stapler', target: 'skin' }] as OAction[]) doIt(a);
  for (let i = 0; i < 40 && g.phase !== 'ended'; i++) g.tick(30);
  if (opts.answerWhy !== false) ORGAN_WHY.forEach((w, i) => g.apply({ t: 'why', i, choice: w.correct }));
}

export function playOrganRandom(g: OrganGame, seed: number, n = 160) {
  const rng = mulberry32(seed);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rng() * xs.length)]!;
  for (let i = 0; i < n && g.phase !== 'ended'; i++) {
    const r = rng();
    let a: OAction;
    if (r < 0.06) a = { t: 'triage', id: pick(['look', 'fast', 'operate', 'operate', 'ct', 'observe'] as TriageId[]) };
    else if (r < 0.1) a = { t: 'begin' };
    else if (r < 0.15) a = { t: 'prep', id: pick(['fixKnife', 'checklist', 'orderBlood', 'antibiotic', 'warming', 'prepWide', 'prepNarrow'] as const) };
    else if (r < 0.18) a = pick<OAction>([{ t: 'pause' }, { t: 'count' }, { t: 'drain' }, { t: 'tempClose' }, { t: 'decide', choice: 'damage' }, { t: 'decide', choice: 'definitive' }]);
    else if (r < 0.2) a = { t: 'table', tool: 'set', on: true };
    else a = { t: 'use', tool: pick(TOOLS).id, target: pick(TARGETS).id };
    g.apply(a as Action);
    wait(g, 1 + rng() * 3);
  }
  for (let i = 0; i < 40 && g.phase !== 'ended'; i++) g.tick(30);
}
