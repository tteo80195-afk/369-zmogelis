import { mulberry32 } from '../sim/rng';
import { INSPECT, QUADRANTS, TARGETS, TOOLS, type TargetId } from './data';
import type { Action } from './engine';
import type { TriageId } from './master';
import { BLAST_WHY, type BlastGame } from './blast';

type BAction = Action | { t: 'triage'; id: TriageId } | { t: 'why'; i: number; choice: number };
const SOLID: TargetId[] = ['liver', 'spleen', 'kidney', 'kidneyL', 'pancreas', 'splenichilum', 'hepatoduodenal'];
const VESSELS: TargetId[] = ['aorta', 'ivc'];

function wait(g: BlastGame, s: number) {
  while (g.busy && g.phase !== 'ended') g.tick(0.25);
  g.tick(s);
}

/**
 * Atidaus chirurgo eiga sprogimo atvejui (žalos kontrolė): tamponavimas, kraujavimo sustabdymas (parenchiminiai organai –
 * servetėlės, kraujagyslė – spaustukas ir siūlė), taršos sustabdymas (skylės uždaromos), visa apžiūra, plovimas,
 * žalos kontrolė, skaičiavimas ir laikinas uždarymas. `definitive` – testui: ilgas galutinis taisymas (lemiama klaida).
 */
export function playBlast(g: BlastGame, opts: { definitive?: boolean; answerWhy?: boolean } = {}) {
  const doIt = (a: BAction) => {
    if (g.phase === 'ended') return;
    g.apply(a as Action);
    wait(g, 1.5);
  };
  if (g.master) for (const id of ['look', 'fast', 'operate'] as const) g.apply({ t: 'triage', id });
  const secs = g.secs();
  const seq: BAction[] = [
    { t: 'prep', id: 'checklist' }, { t: 'prep', id: 'orderBlood' }, { t: 'prep', id: 'antibiotic' }, { t: 'prep', id: 'warming' },
    { t: 'prep', id: 'prepWide' }, { t: 'table', tool: 'set', on: true }, { t: 'begin' },
    { t: 'use', tool: 'scalpel', target: 'skin' }, { t: 'use', tool: 'scissors', target: 'peritoneum' }, { t: 'use', tool: 'suction', target: 'abdomen' },
    ...QUADRANTS.map((q): BAction => ({ t: 'use', tool: 'sponges', target: q })),
    { t: 'pause' }, { t: 'use', tool: 'retractor', target: 'abdomen' },
  ];
  for (const a of seq) doIt(a);
  // Pirmiausia kraujavimas, tada tarša
  for (const t of secs.filter((x) => VESSELS.includes(x))) { doIt({ t: 'use', tool: 'vascular', target: t }); doIt({ t: 'use', tool: 'needle', target: t }); }
  for (const t of secs.filter((x) => SOLID.includes(x))) {
    doIt({ t: 'use', tool: 'forceps', target: t });
    doIt({ t: 'use', tool: opts.definitive ? 'needle' : 'sponges', target: t });
  }
  for (const t of secs.filter((x) => !SOLID.includes(x) && !VESSELS.includes(x))) {
    doIt({ t: 'use', tool: 'forceps', target: t });
    doIt({ t: 'use', tool: 'needle', target: t });
  }
  for (const t of INSPECT.filter((x) => !secs.includes(x))) doIt({ t: 'use', tool: 'forceps', target: t });
  doIt({ t: 'use', tool: 'suction', target: 'abdomen' });
  const dmg = !opts.definitive && g.damageIndicated();
  doIt({ t: 'decide', choice: dmg ? 'damage' : 'definitive' });
  if (!dmg) for (const q of QUADRANTS) doIt({ t: 'use', tool: 'forceps', target: q });
  doIt({ t: 'count' });
  if (dmg) doIt({ t: 'tempClose' });
  else for (const a of [{ t: 'drain' }, { t: 'use', tool: 'needle', target: 'fascia' }, { t: 'use', tool: 'stapler', target: 'skin' }] as BAction[]) doIt(a);
  for (let i = 0; i < 40 && g.phase !== 'ended'; i++) g.tick(30);
  if (g.master && opts.answerWhy !== false) BLAST_WHY.forEach((w, i) => g.apply({ t: 'why', i, choice: w.correct }));
}

export function playBlastRandom(g: BlastGame, seed: number, n = 160) {
  const rng = mulberry32(seed);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rng() * xs.length)]!;
  for (let i = 0; i < n && g.phase !== 'ended'; i++) {
    const r = rng();
    let a: BAction;
    if (r < 0.05) a = { t: 'triage', id: pick(['look', 'fast', 'operate', 'operate', 'ct', 'observe'] as TriageId[]) };
    else if (r < 0.09) a = { t: 'begin' };
    else if (r < 0.14) a = { t: 'prep', id: pick(['checklist', 'orderBlood', 'antibiotic', 'warming', 'prepWide', 'prepNarrow'] as const) };
    else if (r < 0.18) a = pick<BAction>([{ t: 'pause' }, { t: 'count' }, { t: 'drain' }, { t: 'tempClose' }, { t: 'decide', choice: 'damage' }, { t: 'decide', choice: 'definitive' }]);
    else if (r < 0.2) a = { t: 'table', tool: 'set', on: true };
    else a = { t: 'use', tool: pick(TOOLS).id, target: pick(TARGETS).id };
    g.apply(a as Action);
    wait(g, 1 + rng() * 3);
  }
  for (let i = 0; i < 40 && g.phase !== 'ended'; i++) g.tick(30);
}
