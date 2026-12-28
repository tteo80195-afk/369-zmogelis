import { mulberry32 } from '../sim/rng';
import { TARGETS, TOOLS } from './data';
import type { Action } from './engine';
import type { TriageId } from './master';
import { HEAD_WHY, type HeadGame } from './head';

type HAction = Action | { t: 'triage'; id: TriageId } | { t: 'why'; i: number; choice: number };

function wait(g: HeadGame, s: number) {
  while (g.busy && g.phase !== 'ended') g.tick(0.25);
  g.tick(s);
}

/** Atidaus chirurgo eiga (Vanderbilt: Lateral Craniotomy). `repeatCT` – testui: delsimas (lemiama klaida). */
export function playHead(g: HeadGame, opts: { repeatCT?: boolean; skipMma?: boolean; answerWhy?: boolean } = {}) {
  const doIt = (a: HAction) => {
    if (g.phase === 'ended') return;
    g.apply(a as Action);
    wait(g, 1.2);
  };
  if (g.master) for (const id of ['look', 'fast', 'operate'] as const) g.apply({ t: 'triage', id });
  if (opts.repeatCT) g.apply({ t: 'prep', id: 'repeatCT' });
  const seq: HAction[] = [
    { t: 'prep', id: 'checklist' }, { t: 'prep', id: 'orderBlood' }, { t: 'prep', id: 'antibiotic' }, { t: 'prep', id: 'headPos' },
    { t: 'prep', id: 'prepWide' }, { t: 'table', tool: 'set', on: true }, { t: 'begin' },
    { t: 'use', tool: 'scalpel', target: 'scalp' }, { t: 'use', tool: 'elevator', target: 'scalpflap' },
    { t: 'use', tool: 'drill', target: 'skull' }, { t: 'use', tool: 'craniotome', target: 'boneflap' },
    { t: 'use', tool: 'suction', target: 'hematoma' },
    ...(opts.skipMma ? [] : [{ t: 'use', tool: 'cautery', target: 'mma' } as HAction]),
    { t: 'use', tool: 'suction', target: 'dura' }, { t: 'use', tool: 'needle', target: 'dura' },
    { t: 'use', tool: 'needle', target: 'boneflap' }, { t: 'count' }, { t: 'use', tool: 'stapler', target: 'scalp' },
  ];
  for (const a of seq) doIt(a);
  for (let i = 0; i < 40 && g.phase !== 'ended'; i++) g.tick(30);
  if (g.master && opts.answerWhy !== false) HEAD_WHY.forEach((w, i) => g.apply({ t: 'why', i, choice: w.correct }));
}

export function playHeadRandom(g: HeadGame, seed: number, n = 160) {
  const rng = mulberry32(seed);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rng() * xs.length)]!;
  for (let i = 0; i < n && g.phase !== 'ended'; i++) {
    const r = rng();
    let a: HAction;
    if (r < 0.05) a = { t: 'triage', id: pick(['look', 'fast', 'operate', 'operate', 'ct', 'observe'] as TriageId[]) };
    else if (r < 0.09) a = { t: 'begin' };
    else if (r < 0.15) a = { t: 'prep', id: pick(['checklist', 'orderBlood', 'antibiotic', 'headPos', 'prepWide', 'prepNarrow', 'repeatCT'] as const) };
    else if (r < 0.18) a = pick<HAction>([{ t: 'pause' }, { t: 'count' }]);
    else if (r < 0.2) a = { t: 'table', tool: 'set', on: true };
    else a = { t: 'use', tool: pick(TOOLS).id, target: pick(TARGETS).id };
    g.apply(a as Action);
    wait(g, 1 + rng() * 3);
  }
  for (let i = 0; i < 40 && g.phase !== 'ended'; i++) g.tick(30);
}
