import type { Action } from './engine';
import { INSPECT, QUADRANTS, type TargetId } from './data';
import { CHEST_ORGANS } from './stab';

/** Teisinga eiga pagal medicinos skirtuką (naudojama testams ir demonstracijai). */
export function correctPlay(secondary: string | string[] | null, choice: 'definitive' | 'damage', drains: ('drainR' | 'drainL')[] = []): Action[] {
  // Krūtinės organai (per diafragmą) pilve nesiuvami – jiems pleuros drenas
  const secs = (Array.isArray(secondary) ? secondary : secondary ? [secondary] : []).filter((x) => !CHEST_ORGANS.includes(x));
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
    { t: 'use', tool: 'kelly', target: 'falciform' },
    { t: 'use', tool: 'scissors', target: 'falciform' },
    { t: 'use', tool: 'retractor', target: 'abdomen' },
    { t: 'use', tool: 'hands', target: 'liver' },
    { t: 'use', tool: 'vascular', target: 'hepatoduodenal' },
    { t: 'use', tool: 'suction', target: 'liver' },
    { t: 'use', tool: 'hands', target: 'knife' },
    { t: 'use', tool: 'cautery', target: 'liver' },
    { t: 'use', tool: 'needle', target: 'liver' },
  ];
  for (const o of [...INSPECT, ...(secs.filter((x) => !INSPECT.includes(x as TargetId)) as TargetId[])]) {
    a.push({ t: 'use', tool: 'forceps', target: o });
    if (secs.includes(o)) a.push({ t: 'use', tool: 'needle', target: o });
  }
  for (const d of drains) a.push({ t: 'use', tool: 'tube', target: d });
  a.push({ t: 'decide', choice });
  for (const q of QUADRANTS) a.push({ t: 'use', tool: 'forceps', target: q });
  a.push({ t: 'count' });
  if (choice === 'definitive') {
    a.push({ t: 'drain' }, { t: 'use', tool: 'needle', target: 'fascia' }, { t: 'use', tool: 'stapler', target: 'skin' });
  } else a.push({ t: 'tempClose' });
  return a;
}
