/**
 * Dvikovos tinklo patikra (T9): du robotai žaidžia per WebSocket su 150 ms vėlinimu ir 2 % prarastų
 * žinučių; antrasis robotas partijos viduryje 8 s atsijungia ir prisijungia iš naujo.
 * Naudojimas: npx tsx scripts/duel-test.ts [ws://localhost:8080/ws]
 */
import WebSocket from 'ws';
import { correctPlay } from '../src/game/script';
import type { Action, Snapshot } from '../src/game/engine';

const URL = process.argv[2] ?? 'ws://localhost:8080/ws';
const DELAY = 150;
const LOSS = 0.02;
let dropped = 0;
let sentTotal = 0;

class Bot {
  ws!: WebSocket;
  code = '';
  token = '';
  seq = Date.now();
  snap: Snapshot | null = null;
  opp: { score: number | null; ended: boolean } | null = null;
  pending = new Map<number, { a: Action; sent: number; done: (ok: boolean) => void }>();
  started = false;
  constructor(public name: string) {}

  /** Siuntimas su vėlinimu ir praradimu abiem kryptimis. */
  private out(msg: unknown) {
    sentTotal++;
    if (Math.random() < LOSS) { dropped++; return; }
    setTimeout(() => this.ws.readyState === 1 && this.ws.send(JSON.stringify(msg)), DELAY / 2);
  }

  connect(join: string | null): Promise<void> {
    return new Promise((ok) => {
      this.ws = new WebSocket(URL);
      this.ws.on('open', () => {
        // Prisijungimo žinutė nepraleidžiama (TCP), praradimas taikomas žaidimo žinutėms
        this.ws.send(JSON.stringify(join ? { type: 'join', code: join, token: this.token || undefined, name: this.name } : { type: 'create', name: this.name }));
      });
      this.ws.on('message', (raw) => {
        sentTotal++;
        if (Math.random() < LOSS) { dropped++; return; }
        setTimeout(() => {
          const m = JSON.parse(String(raw));
          if (m.type === 'room') { this.code = m.code; this.token = m.token; ok(); }
          if (m.type === 'status' && m.text === 'start') this.started = true;
          if (m.type === 'snap') { this.snap = m.snap; this.started = true; }
          if (m.type === 'opp') this.opp = m.view;
          if (m.type === 'result') {
            const p = this.pending.get(m.id);
            if (p) { this.pending.delete(m.id); p.done(m.result.ok); }
          }
        }, DELAY / 2);
      });
    });
  }

  act(a: Action): Promise<boolean> {
    const id = ++this.seq;
    return new Promise((done) => {
      this.pending.set(id, { a, sent: Date.now(), done });
      this.out({ type: 'action', id, action: a });
    });
  }

  retry() {
    for (const [id, p] of this.pending) if (Date.now() - p.sent > 1000) { p.sent = Date.now(); this.out({ type: 'action', id, action: p.a }); }
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const a = new Bot('Robotas A');
const b = new Bot('Robotas B');
await a.connect(null);
await b.connect(a.code);
const timer = setInterval(() => { a.retry(); b.retry(); }, 200);
while (!a.snap || !b.snap) await sleep(50);
if (a.snap.variant.id !== b.snap.variant.id) throw new Error('Skirtingi variantai');
console.log(`Kambarys ${a.code}, variantas ${a.snap.variant.id}`);

async function play(bot: Bot, disconnectAt: number) {
  const s = bot.snap!;
  const acts = correctPlay(s.variant.secondaries ?? s.variant.secondary, s.variant.contamination ? 'damage' : 'definitive');
  for (let i = 0; i < acts.length; i++) {
    if (i === disconnectAt) {
      console.log(`${bot.name}: atsijungia 8 s`);
      bot.ws.terminate();
      await sleep(8000);
      await bot.connect(bot.code);
      console.log(`${bot.name}: prisijungė iš naujo`);
    }
    await bot.act(acts[i]!);
    await sleep(200);
    while (bot.snap?.busy && bot.snap.phase !== 'ended') await sleep(100);
  }
}
const t0 = Date.now();
await Promise.all([play(a, -1), play(b, 15)]);
const until = Date.now() + 30000;
while ((a.snap?.phase !== 'ended' || b.snap?.phase !== 'ended') && Date.now() < until) await sleep(100);
clearInterval(timer);
await sleep(600);
const res = {
  seconds: ((Date.now() - t0) / 1000).toFixed(1),
  dropped: `${dropped}/${sentTotal}`,
  A: { phase: a.snap?.phase, survived: a.snap?.outcome?.survived, score: a.snap?.score?.total, oppSeen: a.opp?.score },
  B: { phase: b.snap?.phase, survived: b.snap?.outcome?.survived, score: b.snap?.score?.total, oppSeen: b.opp?.score },
};
console.log(JSON.stringify(res, null, 1));
a.ws.close();
b.ws.close();
const ok = res.A.phase === 'ended' && res.B.phase === 'ended' && res.A.oppSeen === res.B.score && res.B.oppSeen === res.A.score;
console.log(ok ? 'DVIKOVA BAIGTA SĖKMINGAI' : 'KLAIDA');
process.exit(ok ? 0 : 1);
