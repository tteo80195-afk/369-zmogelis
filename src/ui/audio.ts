import type { ToolId } from '../game/data';

/**
 * Garsai sintezuojami WebAudio (be failų): monitoriaus tonas pagal pulsą, aukštis krinta mažėjant SpO₂;
 * instrumentų skambesys, siurbtukas, koaguliatorius, klaidos signalas.
 */
export class Sound {
  private ctx: AudioContext | null = null;
  private nextBeat = 0;
  muted = false;

  private ac(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  private tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.08, when = 0) {
    const c = this.ac();
    if (!c) return;
    const t = c.currentTime + when;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol: number, freq: number) {
    const c = this.ac();
    if (!c) return;
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    const g = c.createGain();
    g.gain.value = vol;
    src.connect(f).connect(g).connect(c.destination);
    src.start();
  }

  /** Kviečiama kiekviename kadre: monitoriaus pypsėjimas pagal pulsą. */
  monitor(now: number, hr: number, spo2: number, active: boolean) {
    if (!active || hr <= 0 || this.muted || !this.ctx) return;
    if (now < this.nextBeat) return;
    this.nextBeat = now + 60 / Math.max(30, hr);
    // Pulsoksimetro tonas: aukštesnis esant didesniam įsotinimui
    const freq = 440 + (Math.max(70, Math.min(100, spo2)) - 70) * 15;
    this.tone(freq, 0.09, 'sine', 0.035);
  }

  tool(id: ToolId, ok: boolean) {
    if (!ok) {
      this.tone(220, 0.18, 'square', 0.04);
      return;
    }
    switch (id) {
      case 'suction': this.noise(0.5, 0.25, 900); break;
      case 'cautery': this.tone(110, 0.35, 'sawtooth', 0.05); this.noise(0.3, 0.12, 3000); break;
      case 'stapler': this.tone(1800, 0.04, 'square', 0.04); this.tone(900, 0.05, 'square', 0.03, 0.05); break;
      case 'hands': case 'sponges': this.noise(0.15, 0.08, 400); break;
      default: this.tone(2400, 0.12, 'triangle', 0.05); this.tone(3600, 0.08, 'sine', 0.03, 0.02);
    }
  }

  alarm() {
    this.tone(880, 0.15, 'square', 0.05);
    this.tone(660, 0.15, 'square', 0.05, 0.18);
  }

  unlock() {
    this.ac();
  }
}
