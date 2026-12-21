import { randomBytes } from 'node:crypto';
import type { WebSocket } from 'ws';
import liver from '../src/cases/liver-knife.json';
import type { CaseData } from '../src/game/caseTypes';
import { Game, isValidAction, type ActionResult } from '../src/game/engine';
import { createStabGame } from '../src/game/factory';

/**
 * Dvikovos kambariai. Serveris yra vienintelis teisėjas: abu pacientai skaičiuojami čia,
 * su ta pačia sėkla (tas pats variantas), tuo pačiu laikrodžiu. Klientai siunčia tik veiksmus.
 */
const C = liver as unknown as CaseData;
const RECONNECT_S = 60;
/** Laiko pagreitis tik testams (SPEED aplinkos kintamasis). */
const SPEED = Math.max(1, Math.min(20, Number(process.env.SPEED ?? 1)));

interface Player {
  name: string;
  token: string;
  ws: WebSocket | null;
  game: Game | null;
  lastActionId: number;
  lastResult: ActionResult | null;
  disconnectedAt: number | null;
  wantsRematch: boolean;
}

interface Room {
  code: string;
  seed: number;
  players: Player[];
  started: boolean;
  createdAt: number;
}

const rooms = new Map<string, Room>();

function code(): string {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  const b = randomBytes(6);
  for (let i = 0; i < 6; i++) s += abc[b[i]! % abc.length];
  return rooms.has(s) ? code() : s;
}

function send(ws: WebSocket | null, msg: unknown): void {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
}

function startRoom(room: Room): void {
  room.started = true;
  room.seed = randomBytes(4).readUInt32LE(0);
  for (const p of room.players) {
    // Dvikova: kepenų dūriai (174 trajektorijos), tas pats dūris abiem žaidėjams
    p.game = createStabGame(room.seed, false, ['liver']).game;
    p.lastActionId = 0;
    p.lastResult = null;
    p.wantsRematch = false;
    send(p.ws, { type: 'status', text: 'start', seed: room.seed });
  }
}

export function handleConnection(ws: WebSocket): void {
  let me: Player | null = null;
  let room: Room | null = null;

  ws.on('message', (raw) => {
    try {
      onMessage(raw);
    } catch (e) {
      // Vienas blogas pranešimas neturi nuversti serverio kitiems kambariams
      console.error('Klaida apdorojant pranešimą:', e);
      send(ws, { type: 'error', msg: 'Serverio klaida apdorojant veiksmą' });
    }
  });

  const onMessage = (raw: unknown) => {
    if (String(raw).length > 4096) return;
    let m: { type: string; [k: string]: unknown };
    try {
      m = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (!m || typeof m !== 'object') return;
    if (m.type === 'create') {
      const r: Room = { code: code(), seed: 0, players: [], started: false, createdAt: Date.now() };
      me = newPlayer(String(m.name ?? 'Chirurgas'), ws);
      r.players.push(me);
      rooms.set(r.code, r);
      room = r;
      send(ws, { type: 'room', code: r.code, token: me.token, you: 0 });
      send(ws, { type: 'status', text: 'waiting' });
    } else if (m.type === 'join') {
      const r = rooms.get(String(m.code ?? '').toUpperCase());
      if (!r) return send(ws, { type: 'error', msg: 'Kambarys nerastas' });
      const existing = r.players.find((p) => p.token === m.token);
      if (existing) {
        // Prisijungimas iš naujo
        existing.ws = ws;
        existing.disconnectedAt = null;
        me = existing;
        room = r;
        send(ws, { type: 'room', code: r.code, token: existing.token, you: r.players.indexOf(existing) });
        send(ws, { type: 'status', text: r.started ? 'resumed' : 'waiting' });
        return;
      }
      if (r.players.length >= 2) return send(ws, { type: 'error', msg: 'Kambarys pilnas' });
      me = newPlayer(String(m.name ?? 'Chirurgas'), ws);
      r.players.push(me);
      room = r;
      send(ws, { type: 'room', code: r.code, token: me.token, you: 1 });
      startRoom(r);
    } else if (m.type === 'action' && me?.game) {
      const id = Number(m.id);
      if (!Number.isFinite(id)) return;
      // Pasikartojantis (persiųstas) veiksmas: grąžinamas tas pats rezultatas, neatliekamas antrą kartą
      if (id <= me.lastActionId) {
        send(ws, { type: 'result', id, result: me.lastResult ?? { ok: false, msg: 'Pasikartojantis veiksmas' } });
        return;
      }
      if (!isValidAction(m.action)) {
        send(ws, { type: 'result', id, result: { ok: false, msg: 'Neteisingas veiksmas' } });
        return;
      }
      const result = me.game.apply(m.action);
      me.lastActionId = id;
      me.lastResult = result;
      // Būsena iškart po veiksmo, kad žaidėjas iškart matytų pokytį (ir eigos juostą)
      send(ws, { type: 'snap', snap: me.game.snapshot() });
      send(ws, { type: 'result', id, result });
    } else if (m.type === 'rematch' && me && room) {
      me.wantsRematch = true;
      if (room.players.length === 2 && room.players.every((p) => p.wantsRematch)) startRoom(room);
      else send(ws, { type: 'status', text: 'rematch-wait' });
    }
  };

  ws.on('close', () => {
    if (me) {
      me.ws = null;
      me.disconnectedAt = Date.now();
    }
  });
}

function newPlayer(name: string, ws: WebSocket): Player {
  return {
    name: name.slice(0, 20),
    token: randomBytes(12).toString('hex'),
    ws,
    game: null,
    lastActionId: 0,
    lastResult: null,
    disconnectedAt: null,
    wantsRematch: false,
  };
}

function oppView(p: Player) {
  const g = p.game;
  const s = g?.snapshot(0);
  return {
    name: p.name,
    phase: s?.phase === 'prep' ? 'pasiruošimas' : s?.phase === 'op' ? 'operacija' : 'baigta',
    stepsDone: s?.stepsDone ?? 0,
    hr: s?.vitals.hr ?? 0,
    sbp: s?.vitals.sbp ?? 0,
    spo2: s?.vitals.spo2 ?? 0,
    lossMl: s?.vitals.lostMl ?? 0,
    bleed: s?.vitals.bleedMlMin ?? 0,
    ended: s?.phase === 'ended',
    survived: s?.outcome ? s.outcome.survived : null,
    score: s?.score ? s.score.total : null,
    connected: p.ws !== null,
  };
}

let last = Date.now();
let tickNo = 0;
/** Serverio laikrodis: 20 žingsnių per sekundę visiems kambariams. */
export function startTicker(): NodeJS.Timeout {
  return setInterval(() => {
    const now = Date.now();
    const dt = Math.min(0.5, (now - last) / 1000);
    last = now;
    tickNo++;
    for (const [codeId, r] of rooms) {
      if (r.players.every((p) => p.ws === null && p.disconnectedAt !== null && now - p.disconnectedAt > 10 * 60_000)) {
        rooms.delete(codeId);
        continue;
      }
      for (const p of r.players) {
        p.game?.tick(p.game.phase === 'op' ? dt * SPEED : dt);
      }
      if (tickNo % 2 === 0) {
        for (const p of r.players) {
          if (!p.game) continue;
          send(p.ws, { type: 'snap', snap: p.game.snapshot() });
        }
      }
      if (tickNo % 5 === 0 && r.players.length === 2) {
        const [a, b] = r.players as [Player, Player];
        send(a.ws, { type: 'opp', view: oppView(b), reconnectLeft: b.disconnectedAt ? Math.max(0, RECONNECT_S - (now - b.disconnectedAt) / 1000) : null });
        send(b.ws, { type: 'opp', view: oppView(a), reconnectLeft: a.disconnectedAt ? Math.max(0, RECONNECT_S - (now - a.disconnectedAt) / 1000) : null });
      }
    }
  }, 50);
}

export function roomCount(): number {
  return rooms.size;
}
