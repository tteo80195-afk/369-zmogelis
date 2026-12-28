import type { Action, ActionResult, Snapshot } from '../game/engine';

export interface OpponentView {
  name: string;
  phase: string;
  stepsDone: number;
  hr: number;
  sbp: number;
  spo2: number;
  lossMl: number;
  bleed: number;
  ended: boolean;
  survived: boolean | null;
  score: number | null;
  connected: boolean;
}

/** Bendra sąsaja: vienas žaidėjas (Web Worker) arba dvikova (serveris). */
export interface GameClient {
  onSnapshot: (s: Snapshot) => void;
  onOpponent: (o: OpponentView | null) => void;
  send(a: Action): Promise<ActionResult>;
  dispose(): void;
}

export class LocalClient implements GameClient {
  onSnapshot: (s: Snapshot) => void = () => {};
  onOpponent: (o: OpponentView | null) => void = () => {};
  private readonly w: Worker;
  private seq = 0;
  private readonly pending = new Map<number, (r: ActionResult) => void>();

  constructor(seed: number, speed = 1, master = false, caseId: 'liver' | 'spleen' | 'organ' | 'chest' | 'thigh' | 'blast' | 'head' | 'any' = 'any') {
    this.w = new Worker(new URL('../game/worker.ts', import.meta.url), { type: 'module' });
    this.w.onmessage = (ev: MessageEvent) => {
      const m = ev.data as { type: string; snap?: Snapshot; id?: number; result?: ActionResult };
      if (m.type === 'snap' && m.snap) this.onSnapshot(m.snap);
      else if (m.type === 'result' && m.id !== undefined && m.result) {
        this.pending.get(m.id)?.(m.result);
        this.pending.delete(m.id);
      }
    };
    this.w.onerror = (e) => {
      console.error('Skaičiavimo srauto klaida', e);
      for (const [, res] of this.pending) res({ ok: false, msg: 'Skaičiavimo klaida: perkraukite puslapį' });
      this.pending.clear();
    };
    this.w.postMessage({ type: 'start', seed, speed, master, caseId });
  }

  send(action: Action): Promise<ActionResult> {
    const id = ++this.seq;
    return new Promise((res) => {
      this.pending.set(id, res);
      this.w.postMessage({ type: 'action', id, action });
    });
  }

  dispose(): void {
    this.w.postMessage({ type: 'stop' });
    this.w.terminate();
  }
}
