import type { Action } from './engine';
import type { ChestGame } from './chest';
import type { TargetId } from './data';

const VESSELS: TargetId[] = ['aortaT', 'pulmTrunk', 'svc'];

function wait(g: ChestGame, s: number) {
  while (g.busy && g.phase !== 'ended') g.tick(0.25);
  g.tick(s);
}

/** Atidaus chirurgo eiga krūtinės durtinei žaizdai. */
export function playChest(g: ChestGame) {
  const doIt = (a: Action) => {
    if (g.phase === 'ended') return;
    g.apply(a);
    wait(g, 1.5);
  };
  const prep: Action[] = [
    { t: 'prep', id: 'fixKnife' }, { t: 'prep', id: 'checklist' }, { t: 'prep', id: 'orderBlood' }, { t: 'prep', id: 'antibiotic' },
    { t: 'prep', id: 'warming' }, { t: 'prep', id: 'prepWide' }, { t: 'table', tool: 'set', on: true }, { t: 'begin' },
  ];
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
    if (abd.length) {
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
}
