import { QUADRANTS } from './data';
import type { Action, Game } from './engine';
import type { CaseKind } from './factory';
import type { OrganGame } from './organ';
import { playOrgan } from './organBot';
import { correctPlay } from './script';
import { drainTargets } from './stab';
import type { SpleenGame } from './spleen';
import { playSpleen } from './spleenBot';
import type { ChestGame } from './chest';
import { playChest } from './chestBot';
import type { ThighGame } from './thigh';
import { playThigh } from './thighBot';
import type { BlastGame } from './blast';
import { playBlast } from './blastBot';
import type { HeadGame } from './head';
import { playHead } from './headBot';

function wait(g: Game, s: number) {
  while (g.busy && g.phase !== 'ended') g.tick(0.25);
  g.tick(s);
}

/** Kepenų durtinė žaizda (be meistro): teisinga eiga, sprendimas pagal būklę. */
export function playLiverStab(g: Game) {
  const doIt = (a: Action) => {
    if (g.phase === 'ended') return;
    g.apply(a);
    wait(g, 1.5);
  };
  for (const a of correctPlay(g.secs(), 'definitive', drainTargets(g.stab, g.secs()))) {
    if (g.phase === 'ended') break;
    if (a.t === 'decide') {
      const dmg = g.damageIndicated();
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
  }
  for (let i = 0; i < 40 && g.phase !== 'ended'; i++) g.tick(30);
}

/** Atidus chirurgas bet kuriam iš 1000 dūrių (be meistro). */
export function playAnyStab(g: Game, kind: CaseKind) {
  if (kind === 'liver') return playLiverStab(g);
  if (kind === 'chest') return playChest(g as ChestGame);
  if (kind === 'thigh') return playThigh(g as ThighGame);
  if (kind === 'blast') return playBlast(g as BlastGame);
  if (kind === 'head') return playHead(g as HeadGame);
  if (kind === 'spleen') return playSpleen(g as SpleenGame, { react: false, imprecise: 0 });
  return playOrgan(g as OrganGame);
}
