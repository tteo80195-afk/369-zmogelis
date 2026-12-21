import type { Action, ActionResult, Snapshot } from '../game/engine';
import type { GameClient, OpponentView } from './client';

/** Dvikovos klientas. Tinklas kuriamas T9; kol kas pranešama, kad neveikia. */
export class DuelClient implements GameClient {
  onSnapshot: (s: Snapshot) => void = () => {};
  onOpponent: (o: OpponentView | null) => void = () => {};
  constructor(_name: string, _room: string | null, status: (html: string) => void) {
    status('<p>Dvikova dar kuriama (T9).</p>');
  }
  send(_a: Action): Promise<ActionResult> {
    return Promise.resolve({ ok: false, msg: 'Dvikova dar neveikia' });
  }
  rematch(): void {}
  dispose(): void {}
}
