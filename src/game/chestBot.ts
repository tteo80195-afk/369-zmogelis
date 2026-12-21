import type { Action } from './engine';
import { CHEST_WHY, type ChestGame } from './chest';
import { mulberry32 } from '../sim/rng';
import { TARGETS, TOOLS, type TargetId } from './data';
import type { TriageId } from './master';

const VESSELS: TargetId[] = ['aortaT', 'pulmTrunk', 'svc'];

function wait(g: ChestGame, s: number) {
  while (g.busy && g.phase !== 'ended') g.tick(0.25);
  g.tick(s);
}

/** Atidaus chirurgo eiga krūtinės durtinei žaizdai. */
export function playChest(g: ChestGame, opts: { answerWhy?: boolean; skipAbdomen?: boolean } = {}) {
  const doIt = (a: Action) => {
    if (g.phase === 'ended') return;
    g.apply(a);
    wait(g, 1.5);
  };
  const prep: Action[] = [
    { t: 'prep', id: 'fixKnife' }, { t: 'prep', id: 'checklist' }, { t: 'prep', id: 'orderBlood' }, { t: 'prep', id: 'antibiotic' },
    { t: 'prep', id: 'warming' }, { t: 'prep', id: 'prepWide' }, { t: 'table', tool: 'set', on: true }, { t: 'begin' },
  ];
  if (g.master) for (const id of ['look', 'fast', 'operate'] as const) g.apply({ t: 'triage', id });
  for (const a of prep) doIt(a);
  const secs = g.secs();
  const other = g.side === 'R' ? 'drainL' : 'drainR';
  const repair = () => {
    // Didžiosios kraujagyslės – šoninis spaustukas pirmiausia
    for (const t of secs.filter((x) => VESSELS.includes(x))) doIt({ t: 'use', tool: 'vascular', target: t });
    if (secs.includes('heart') || g.kind === 'heart') {
      doIt({ t: 'use', tool: 'scissors', target: 'pericardium' });
      if (secs.includes('heart')) doIt({ t: 'use', tool: 'hands', target: 'heart' });
    }
    doIt({ t: 'pause' });
    doIt({ t: 'use', tool: 'hands', target: 'knife' });
    for (const t of secs.filter((x) => ['heart', 'lungR', 'lungL', 'ita', ...VESSELS].includes(x))) {
      if (!VESSELS.includes(t) && t !== 'heart') doIt({ t: 'use', tool: 'forceps', target: t });
      doIt({ t: 'use', tool: 'needle', target: t });
    }
    for (const t of ['heart', 'lungR', 'lungL'] as TargetId[]) doIt({ t: 'use', tool: 'forceps', target: t });
    // Pilvo organai (per diafragmą): pratęsti pjūvį į pilvą, rasti ir susiūti
    const abd = g.abdSecs();
    if (abd.length && !opts.skipAbdomen) {
      doIt({ t: 'extendAbdomen' });
      for (const t of abd) {
        doIt({ t: 'use', tool: 'forceps', target: t });
        doIt({ t: 'use', tool: 'needle', target: t });
      }
    }
  };
  const open = () => {
    doIt({ t: 'use', tool: 'scalpel', target: 'skin' });
    doIt({ t: 'use', tool: 'saw', target: 'sternum' });
    doIt({ t: 'use', tool: 'retractor', target: 'chest' });
  };
  const close = () => {
    doIt({ t: 'use', tool: 'cautery', target: 'chest' });
    doIt({ t: 'count' });
    doIt({ t: 'use', tool: 'needle', target: 'sternum' });
    doIt({ t: 'use', tool: 'stapler', target: 'skin' });
  };
  if (g.kind === 'heart') {
    open();
    repair();
    doIt({ t: 'use', tool: 'tube', target: g.side === 'R' ? 'drainR' : 'drainL' });
    doIt({ t: 'use', tool: 'tube', target: other });
    close();
  } else {
    doIt({ t: 'use', tool: 'tube', target: g.side === 'R' ? 'drainR' : 'drainL' });
    doIt({ t: 'drainCheck' });
    const initial = Math.max(g.drainInitial.R, g.drainInitial.L);
    if (initial >= 1500) {
      doIt({ t: 'chestDecide', choice: 'open' });
      open();
      repair();
      doIt({ t: 'use', tool: 'tube', target: other });
      close();
    } else doIt({ t: 'chestDecide', choice: 'observe' });
  }
  for (let i = 0; i < 40 && g.phase !== 'ended'; i++) g.tick(30);
  if (g.master && opts.answerWhy !== false) CHEST_WHY.forEach((w, k) => g.apply({ t: 'why', i: k, choice: w.correct }));
}

/** Atsitiktinis „chirurgas“: renkasi veiksmus aklai (patikrai, kad atsitiktinumas nelaimi). */
export function playChestRandom(g: ChestGame, seed: number, n = 160) {
  const rng = mulberry32(seed);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rng() * xs.length)]!;
  for (let i = 0; i < n && g.phase !== 'ended'; i++) {
    const r = rng();
    let a: Action | { t: 'triage'; id: TriageId };
    if (r < 0.06) a = { t: 'triage', id: pick(['look', 'fast', 'operate', 'operate', 'ct', 'observe'] as TriageId[]) };
    else if (r < 0.1) a = { t: 'begin' };
    else if (r < 0.15) a = { t: 'prep', id: pick(['fixKnife', 'checklist', 'orderBlood', 'antibiotic', 'warming', 'prepWide', 'prepNarrow'] as const) };
    else if (r < 0.2) a = pick<Action>([{ t: 'pause' }, { t: 'count' }, { t: 'drainCheck' }, { t: 'chestDecide', choice: 'open' }, { t: 'chestDecide', choice: 'observe' }, { t: 'extendAbdomen' }]);
    else if (r < 0.22) a = { t: 'table', tool: 'set', on: true };
    else a = { t: 'use', tool: pick(TOOLS).id, target: pick(TARGETS).id };
    g.apply(a as Action);
    while (g.busy && (g.phase as string) !== 'ended') g.tick(0.25);
    g.tick(1 + rng() * 3);
  }
  for (let i = 0; i < 40 && g.phase !== 'ended'; i++) g.tick(30);
}
