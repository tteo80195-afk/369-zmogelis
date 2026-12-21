import type { Action, ActionResult, Snapshot } from '../game/engine';
import type { GameClient, OpponentView } from './client';

/**
 * Dvikovos klientas: veiksmai siunčiami serveriui, kuris skaičiuoja abu pacientus.
 * Neatsakytas veiksmas persiunčiamas (serveris pasikartojimų neatlieka antrą kartą).
 * Nutrūkus ryšiui jungiamasi iš naujo su tuo pačiu žetonu; partija serveryje tęsiasi.
 */
export class DuelClient implements GameClient {
  onSnapshot: (s: Snapshot) => void = () => {};
  onOpponent: (o: OpponentView | null) => void = () => {};
  private ws: WebSocket | null = null;
  /** Didėjantis net perkrovus puslapį, kad serveris nepalaikytų naujų veiksmų pasikartojimais. */
  private seq = Date.now();
  private readonly pending = new Map<number, { a: Action; res: (r: ActionResult) => void; sent: number }>();
  private code: string | null;
  private token: string | null = null;
  private closed = false;
  private retryTimer: ReturnType<typeof setInterval>;

  constructor(
    private readonly name: string,
    room: string | null,
    private readonly status: (html: string) => void,
  ) {
    this.code = room;
    this.token = room ? sessionStorage.getItem(`tok-${room}`) : null;
    this.connect();
    this.retryTimer = setInterval(() => this.retry(), 1000);
  }

  private url(): string {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    return `${proto}://${location.host}/ws`;
  }

  private connect(): void {
    if (this.closed) return;
    const ws = new WebSocket(this.url());
    this.ws = ws;
    ws.onopen = () => {
      if (this.code) ws.send(JSON.stringify({ type: 'join', code: this.code, token: this.token, name: this.name }));
      else ws.send(JSON.stringify({ type: 'create', name: this.name }));
    };
    ws.onmessage = (ev) => this.onMsg(JSON.parse(String(ev.data)));
    ws.onclose = () => {
      if (this.closed) return;
      this.status('<p class="bad">Ryšys nutrūko. Jungiamasi iš naujo…</p>');
      setTimeout(() => this.connect(), 1000);
    };
  }

  private onMsg(m: { type: string; [k: string]: unknown }): void {
    if (m.type === 'room') {
      this.code = String(m.code);
      this.token = String(m.token);
      sessionStorage.setItem(`tok-${this.code}`, this.token);
      history.replaceState(null, '', `?room=${this.code}`);
    } else if (m.type === 'status') {
      const link = `${location.origin}${location.pathname}?room=${this.code}`;
      if (m.text === 'waiting')
        this.status(`<h3>Dvikova</h3><p>Nusiųskite varžovui nuorodą:</p><p><input readonly value="${link}" style="width:100%" onclick="this.select()"></p><p class="dim">Kambarys ${this.code}. Partija prasidės, kai varžovas prisijungs.</p>`);
      else if (m.text === 'start') this.status(`<h3>Dvikova ${this.code}</h3><p class="dim">Abu gavote tą patį pacientą. 60 s pasiruošimas.</p>`);
      else if (m.text === 'resumed') this.status(`<h3>Dvikova ${this.code}</h3><p class="dim">Prisijungėte iš naujo, partija tęsiasi.</p>`);
      else if (m.text === 'rematch-wait') this.status('<p>Laukiama, kol varžovas paspaus „Revanšas“…</p>');
    } else if (m.type === 'snap') {
      this.onSnapshot(m.snap as Snapshot);
    } else if (m.type === 'opp') {
      this.onOpponent(m.view as OpponentView);
    } else if (m.type === 'result') {
      const p = this.pending.get(Number(m.id));
      if (p) {
        this.pending.delete(Number(m.id));
        p.res(m.result as ActionResult);
      }
    } else if (m.type === 'error') {
      this.status(`<p class="bad">${String(m.msg)}</p>`);
    }
  }

  private retry(): void {
    const now = Date.now();
    for (const [id, p] of this.pending) {
      if (now - p.sent > 1000 && this.ws?.readyState === 1) {
        p.sent = now;
        this.ws.send(JSON.stringify({ type: 'action', id, action: p.a }));
      }
    }
  }

  send(a: Action): Promise<ActionResult> {
    const id = ++this.seq;
    return new Promise((res) => {
      this.pending.set(id, { a, res, sent: Date.now() });
      if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ type: 'action', id, action: a }));
    });
  }

  rematch(): void {
    this.ws?.send(JSON.stringify({ type: 'rematch' }));
  }

  dispose(): void {
    this.closed = true;
    clearInterval(this.retryTimer);
    this.ws?.close();
  }
}
