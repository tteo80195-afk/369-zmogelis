import { mulberry32 } from '../sim/rng';
import { QUADRANTS, TARGETS, TOOLS, type TargetId } from './data';
import type { Action } from './engine';
import { MasterGame, WHY, type TriageId } from './master';
import { correctPlay } from './script';

type MAction = Action | { t: 'triage'; id: TriageId } | { t: 'why'; i: number; choice: number };

/** Testų botai meistro lygiui. */
function wait(g: MasterGame, s: number) {
  while (g.busy && g.phase !== 'ended') g.tick(0.25);
  g.tick(s);
}

const NEAR: Partial<Record<TargetId, TargetId[]>> = {
  liver: ['gallbladder', 'diaphragm', 'stomach'],
  hepatoduodenal: ['duodenum', 'bileduct', 'ivc'],
  knife: ['liver'],
  falciform: ['liver', 'diaphragm'],
  skin: ['fascia'],
  peritoneum: ['bowel', 'fascia'],
  quad_RUQ: ['liver'],
  quad_LUQ: ['stomach'],
  quad_RLQ: ['bowel'],
  quad_LLQ: ['bowel'],
  pelvis: ['bowel'],
};

/**
 * Žaidžia žinodamas žingsnių tvarką.
 * react – pastebi nepranešamas komplikacijas ir į jas reaguoja (kaip atidus chirurgas);
 * imprecise – tikimybė pataikyti į gretimą struktūrą (tada bando dar kartą).
 */
export function playMaster(g: MasterGame, opts: { react: boolean; imprecise: number; seed?: number; answerWhy?: boolean }) {
  const rng = mulberry32(opts.seed ?? 7);
  const doIt = (a: MAction) => {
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
  const react = () => {
    for (let k = 0; k < 3 && g.phase === 'op'; k++) {
      const i = g.info();
      const f = g.f;
      if (f.knifeOut && g.comps.some((c) => c.id === 'knot' && c.at !== null && !c.handled) && !f.sutured) {
        g.apply({ t: 'use', tool: 'needle', target: 'liver' });
        wait(g, 1);
      }
      if (i.bileVisible) {
        g.apply({ t: 'use', tool: 'needle', target: 'liver' });
        wait(g, 1);
      }
      if (g.comps.some((c) => c.id === 'lineStop' && c.at !== null && !c.handled) && !f.paused) {
        g.apply({ t: 'pause' });
        wait(g, 1);
      }
      if (i.newBleedAt) {
        g.apply({ t: 'use', tool: 'kelly', target: 'falciform' });
        wait(g, 1);
      }
    }
  };
  for (const id of ['look', 'fast', 'operate'] as TriageId[]) doIt({ t: 'triage', id });
  const v = g.mv;
  const base = correctPlay(v.secondary, 'definitive');
  for (const a of base) {
    if (g.phase === 'ended') break;
    if (a.t === 'decide') {
      const dmg = g.damageIndicated() || !!v.triad || !!v.contamination;
      doIt({ t: 'decide', choice: dmg ? 'damage' : 'definitive' });
      if (dmg) {
        for (const q of QUADRANTS) doIt({ t: 'use', tool: 'forceps', target: q });
        doIt({ t: 'count' });
        doIt({ t: 'tempClose' });
        break;
      }
      continue;
    }
    doIt(a);
    // Užsiuvus kepenis – atleisti Pringle (laikrodis)
    if (a.t === 'use' && a.tool === 'needle' && a.target === 'liver') doIt({ t: 'use', tool: 'vascular', target: 'hepatoduodenal' });
  }
  // Jei liko neuždaryta (pvz., reakcija sutrukdė) – laukti pabaigos
  for (let i = 0; i < 40 && g.phase !== 'ended'; i++) g.tick(30);
  if (opts.answerWhy !== false) WHY.forEach((w, i) => g.apply({ t: 'why', i, choice: w.correct }));
}

/** Atsitiktiniai veiksmai: niekada neturi išlaikyti. */
export function playRandom(g: MasterGame, seed: number, n = 160) {
  const rng = mulberry32(seed);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rng() * xs.length)]!;
  for (let i = 0; i < n && g.phase !== 'ended'; i++) {
    const r = rng();
    let a: MAction;
    if (r < 0.06) a = { t: 'triage', id: pick(['look', 'fast', 'operate', 'operate', 'ct', 'observe'] as TriageId[]) };
    else if (r < 0.1) a = { t: 'begin' };
    else if (r < 0.15) a = { t: 'prep', id: pick(['fixKnife', 'checklist', 'orderBlood', 'antibiotic', 'warming', 'prepWide', 'prepNarrow'] as const) };
    else if (r < 0.18) a = pick<MAction>([{ t: 'pause' }, { t: 'count' }, { t: 'drain' }, { t: 'tempClose' }, { t: 'decide', choice: 'damage' }, { t: 'decide', choice: 'definitive' }]);
    else if (r < 0.2) a = { t: 'table', tool: 'set', on: true };
    else a = { t: 'use', tool: pick(TOOLS).id, target: pick(TARGETS).id };
    g.apply(a as Action);
    wait(g, 1 + rng() * 3);
  }
  for (let i = 0; i < 40 && g.phase !== 'ended'; i++) g.tick(30);
}
