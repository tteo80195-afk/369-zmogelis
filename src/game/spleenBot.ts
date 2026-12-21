import { mulberry32 } from '../sim/rng';
import { QUADRANTS, TARGETS, TOOLS, type TargetId } from './data';
import type { Action } from './engine';
import type { TriageId } from './master';
import { SPLEEN_WHY, SpleenGame } from './spleen';
import { CHEST_ORGANS, drainTargets } from './stab';

type SAction = Action | { t: 'triage'; id: TriageId } | { t: 'why'; i: number; choice: number };

/** Teisinga blužnies atvejo eiga (pagal žurnalo lentelę). */
export function spleenPlay(secondary: string | string[] | null, pancreas: boolean, drains: ('drainR' | 'drainL')[] = []): Action[] {
  const all = Array.isArray(secondary) ? secondary : secondary ? [secondary] : [];
  const secs = all.filter((x) => !CHEST_ORGANS.includes(x));
  const a: Action[] = [
    { t: 'prep', id: 'fixKnife' },
    { t: 'prep', id: 'checklist' },
    { t: 'prep', id: 'orderBlood' },
    { t: 'prep', id: 'antibiotic' },
    { t: 'prep', id: 'warming' },
    { t: 'prep', id: 'prepWide' },
    { t: 'table', tool: 'set', on: true },
    { t: 'begin' },
    { t: 'use', tool: 'scalpel', target: 'skin' },
    { t: 'use', tool: 'scissors', target: 'peritoneum' },
    { t: 'use', tool: 'suction', target: 'abdomen' },
    ...QUADRANTS.map((q): Action => ({ t: 'use', tool: 'sponges', target: q })),
    { t: 'pause' },
    { t: 'use', tool: 'retractor', target: 'abdomen' },
    { t: 'use', tool: 'hands', target: 'spleen' },
    { t: 'use', tool: 'hands', target: 'knife' },
    { t: 'use', tool: 'scissors', target: 'splenorenal' },
    { t: 'use', tool: 'scissors', target: 'splenocolic' },
    { t: 'use', tool: 'scissors', target: 'splenophrenic' },
    { t: 'use', tool: 'kelly', target: 'shortgastric' },
    { t: 'use', tool: 'needle', target: 'shortgastric' },
    { t: 'use', tool: 'forceps', target: 'pancreas' },
    { t: 'use', tool: 'vascular', target: 'splenichilum' },
    { t: 'use', tool: 'needle', target: 'splenichilum' },
    { t: 'use', tool: 'cautery', target: 'quad_LUQ' },
  ];
  const look = ['stomach', 'bowel', 'diaphragm', 'kidneyL', ...secs.filter((x) => !['stomach', 'bowel', 'diaphragm', 'kidneyL'].includes(x))] as TargetId[];
  for (const o of look) {
    a.push({ t: 'use', tool: 'forceps', target: o });
    if (secs.includes(o)) a.push({ t: 'use', tool: 'needle', target: o });
  }
  for (const d of drains) a.push({ t: 'use', tool: 'tube', target: d });
  for (const q of QUADRANTS) a.push({ t: 'use', tool: 'forceps', target: q });
  a.push({ t: 'count' });
  if (pancreas) a.push({ t: 'drain' });
  a.push({ t: 'use', tool: 'needle', target: 'fascia' }, { t: 'use', tool: 'stapler', target: 'skin' });
  return a;
}

function wait(g: SpleenGame, s: number) {
  while (g.busy && g.phase !== 'ended') g.tick(0.25);
  g.tick(s);
}

const NEAR: Partial<Record<TargetId, TargetId[]>> = {
  spleen: ['stomach', 'kidneyL'],
  splenorenal: ['kidneyL', 'spleen'],
  splenocolic: ['bowel'],
  splenophrenic: ['diaphragm'],
  shortgastric: ['stomach'],
  splenichilum: ['pancreas', 'stomach'],
  pancreas: ['splenichilum'],
  quad_LUQ: ['stomach'],
  peritoneum: ['bowel'],
};

/** Žaidžia žinodamas tvarką; react – pastebi komplikacijas; imprecise – pataiko į gretimą struktūrą. */
export function playSpleen(g: SpleenGame, opts: { react: boolean; imprecise: number; seed?: number; answerWhy?: boolean }) {
  const rng = mulberry32(opts.seed ?? 11);
  const react = () => {
    for (let k = 0; k < 3 && g.phase === 'op'; k++) {
      const c = (id: string) => g.comps.some((x) => x.id === id && x.at !== null && !x.handled);
      if (c('tieSlip')) { g.apply({ t: 'use', tool: 'needle', target: 'splenichilum' }); wait(g, 1); }
      if (c('sgBleed')) { g.apply({ t: 'use', tool: 'needle', target: 'shortgastric' }); wait(g, 1); }
      if (c('lineStop') && !g.f.paused) { g.apply({ t: 'pause' }); wait(g, 1); }
    }
  };
  const doIt = (a: SAction) => {
    if (g.phase === 'ended') return;
    if (opts.imprecise > 0 && a.t === 'use' && rng() < opts.imprecise) {
      const near = NEAR[a.target];
      if (near) {
        g.apply({ ...a, target: near[Math.floor(rng() * near.length)]! });
        wait(g, 2);
      }
    }
    g.apply(a as Action);
    wait(g, 1.5);
    if (opts.react) react();
  };
  if (g.master) {
    doIt({ t: 'triage', id: 'look' });
    doIt({ t: 'triage', id: 'fast' });
    doIt({ t: 'triage', id: g.sv.stable ? 'ct' : 'operate' });
  }
  if (g.phase !== 'ended') for (const a of spleenPlay(g.secs(), !!g.sv.pancreas, drainTargets(g.stab, g.secs()))) doIt(a);
  for (let i = 0; i < 40 && g.phase !== 'ended'; i++) g.tick(30);
  if (opts.answerWhy !== false) SPLEEN_WHY.forEach((w, i) => g.apply({ t: 'why', i, choice: w.correct }));
}

/** Atsitiktiniai veiksmai. */
export function playSpleenRandom(g: SpleenGame, seed: number, n = 160) {
  const rng = mulberry32(seed);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rng() * xs.length)]!;
  for (let i = 0; i < n && g.phase !== 'ended'; i++) {
    const r = rng();
    let a: SAction;
    if (r < 0.06) a = { t: 'triage', id: pick(['look', 'fast', 'operate', 'operate', 'ct', 'observe'] as TriageId[]) };
    else if (r < 0.1) a = { t: 'begin' };
    else if (r < 0.15) a = { t: 'prep', id: pick(['checklist', 'orderBlood', 'antibiotic', 'warming', 'prepWide', 'prepNarrow'] as const) };
    else if (r < 0.18) a = pick<SAction>([{ t: 'pause' }, { t: 'count' }, { t: 'drain' }, { t: 'tempClose' }]);
    else if (r < 0.2) a = { t: 'table', tool: 'set', on: true };
    else a = { t: 'use', tool: pick(TOOLS).id, target: pick(TARGETS).id };
    g.apply(a as Action);
    wait(g, 1 + rng() * 3);
  }
  for (let i = 0; i < 40 && g.phase !== 'ended'; i++) g.tick(30);
}
