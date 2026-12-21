/**
 * Kadrų statistika: vidutinis FPS ir 1 % lėčiausių kadrų FPS.
 * Neturi priklausomybių nuo DOM, todėl testuojama Vitest.
 */
export class FrameStats {
  private readonly times: Float32Array;
  private count = 0;
  private head = 0;

  constructor(private readonly capacity = 600) {
    this.times = new Float32Array(capacity);
  }

  /** Įrašo vieno kadro trukmę milisekundėmis. */
  push(ms: number): void {
    if (!Number.isFinite(ms) || ms <= 0) return;
    this.times[this.head] = ms;
    this.head = (this.head + 1) % this.capacity;
    if (this.count < this.capacity) this.count++;
  }

  get samples(): number {
    return this.count;
  }

  reset(): void {
    this.count = 0;
    this.head = 0;
  }

  /** Vidutinis kadrų dažnis. */
  avgFps(): number {
    if (this.count === 0) return 0;
    let sum = 0;
    for (let i = 0; i < this.count; i++) sum += this.times[i]!;
    return 1000 / (sum / this.count);
  }

  /** 1 % lėčiausių kadrų vidutinis FPS („1 % low“). */
  low1Fps(): number {
    if (this.count === 0) return 0;
    const arr = Array.from(this.times.subarray(0, this.count)).sort((a, b) => b - a);
    const n = Math.max(1, Math.floor(this.count * 0.01));
    let sum = 0;
    for (let i = 0; i < n; i++) sum += arr[i]!;
    return 1000 / (sum / n);
  }
}
