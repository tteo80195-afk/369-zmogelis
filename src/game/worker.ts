/// <reference lib="webworker" />
import liver from '../cases/liver-knife.json';
import type { CaseData } from './caseTypes';
import { Game, type Action } from './engine';
import { MasterGame } from './master';
import { SpleenGame } from './spleen';
import spleen from '../cases/spleen-trauma.json';

/** Fiziologija ir partijos logika atskirame sraute: 20 žingsnių per sekundę, vaizdas jų nelaukia. */
let game: Game | null = null;
let last = 0;
let timer: ReturnType<typeof setInterval> | null = null;
/** Laiko pagreitis tik testams (?speed=). */
let speed = 1;

type In = { type: 'start'; seed: number; speed?: number; master?: boolean; caseId?: 'liver' | 'spleen' } | { type: 'action'; id: number; action: Action } | { type: 'stop' };

self.onmessage = (ev: MessageEvent<In>) => {
  const m = ev.data;
  if (m.type === 'start') {
    game = m.caseId === 'spleen'
      ? new SpleenGame(spleen as unknown as CaseData, m.seed)
      : m.master ? new MasterGame(liver as unknown as CaseData, m.seed) : new Game(liver as unknown as CaseData, m.seed);
    speed = Math.max(1, Math.min(20, m.speed ?? 1));
    last = performance.now();
    if (timer) clearInterval(timer);
    timer = setInterval(loop, 50);
    post();
  } else if (m.type === 'action' && game) {
    const r = game.apply(m.action);
    self.postMessage({ type: 'result', id: m.id, result: r });
    post();
  } else if (m.type === 'stop') {
    if (timer) clearInterval(timer);
    timer = null;
    game = null;
  }
};

function loop() {
  if (!game) return;
  const now = performance.now();
  const dt = Math.min(0.5, (now - last) / 1000) * (game.phase === 'op' ? speed : 1);
  last = now;
  game.tick(dt);
  post();
  if (game.phase === 'ended' && timer) {
    clearInterval(timer);
    timer = null;
  }
}

function post() {
  if (game) self.postMessage({ type: 'snap', snap: game.snapshot() });
}
