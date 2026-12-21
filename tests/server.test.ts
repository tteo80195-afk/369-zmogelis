import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import WebSocket, { WebSocketServer } from 'ws';
import { handleConnection, startTicker } from '../server/rooms';
import { isValidAction } from '../src/game/engine';

let srv: Server;
let ticker: NodeJS.Timeout;
let url = '';

beforeAll(async () => {
  srv = createServer();
  const wss = new WebSocketServer({ server: srv, path: '/ws' });
  wss.on('connection', (ws) => handleConnection(ws));
  ticker = startTicker();
  await new Promise<void>((r) => srv.listen(0, r));
  const addr = srv.address();
  url = `ws://localhost:${typeof addr === 'object' && addr ? addr.port : 0}/ws`;
});
afterAll(() => {
  clearInterval(ticker);
  srv.close();
});

function client(): Promise<{ ws: WebSocket; msgs: any[] }> {
  return new Promise((res) => {
    const ws = new WebSocket(url);
    const msgs: any[] = [];
    ws.on('message', (d) => msgs.push(JSON.parse(String(d))));
    ws.on('open', () => res({ ws, msgs }));
  });
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('Dvikovos serverio tvirtumas', () => {
  it('veiksmų patikra atmeta neteisingus', () => {
    expect(isValidAction({ t: 'use', tool: 'scalpel', target: 'skin' })).toBe(true);
    expect(isValidAction({ t: 'use', tool: 'laser', target: 'skin' })).toBe(false);
    expect(isValidAction({ t: 'use', tool: 'scalpel', target: '__proto__' })).toBe(false);
    expect(isValidAction({ t: 'nuke' })).toBe(false);
    expect(isValidAction(null)).toBe(false);
  });

  it('šiukšlės ir neteisingi veiksmai nenuverčia serverio, partija tęsiasi', async () => {
    const a = await client();
    a.ws.send(JSON.stringify({ type: 'create', name: 'A' }));
    await wait(100);
    const code = a.msgs.find((m) => m.type === 'room').code;
    const b = await client();
    b.ws.send(JSON.stringify({ type: 'join', code, name: 'B' }));
    await wait(200);
    a.ws.send('ne json {{{');
    a.ws.send(JSON.stringify(null));
    a.ws.send(JSON.stringify({ type: 'action', id: 'x', action: { t: 'use' } }));
    a.ws.send(JSON.stringify({ type: 'action', id: 1, action: { t: 'use', tool: 'laser', target: 'skin' } }));
    a.ws.send(JSON.stringify({ type: 'action', id: 2, action: { t: 'prep', id: 'fixKnife' } }));
    await wait(300);
    const results = a.msgs.filter((m) => m.type === 'result');
    expect(results.find((r) => r.id === 1).result.ok).toBe(false);
    expect(results.find((r) => r.id === 2).result.ok).toBe(true);
    const snaps = a.msgs.filter((m) => m.type === 'snap');
    expect(snaps[snaps.length - 1].snap.flags.knifeFixed).toBe(true);
    a.ws.close();
    b.ws.close();
  });
});
