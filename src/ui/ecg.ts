/**
 * Monitoriaus kreivės: EKG (žalia) ir pulsoksimetro pletizmograma (geltona), slenka pagal pulsą.
 * Piešiama į mažą drobę; jokių objektų nekuriama kadre.
 */
export class EcgStrip {
  readonly canvas = document.createElement('canvas');
  private readonly g: CanvasRenderingContext2D;
  private x = 0;
  private phase = 0;
  private lastY1 = 0;
  private lastY2 = 0;

  constructor(width = 220, height = 54) {
    this.canvas.width = width;
    this.canvas.height = height;
    this.canvas.className = 'ecg';
    this.g = this.canvas.getContext('2d')!;
    this.g.fillStyle = '#04100a';
    this.g.fillRect(0, 0, width, height);
  }

  private ecg(p: number): number {
    // Supaprastinta P-QRS-T forma vienam širdies ciklui (p 0–1)
    const gauss = (c: number, w: number, a: number) => a * Math.exp(-((p - c) ** 2) / (2 * w * w));
    return gauss(0.12, 0.025, 0.12) - gauss(0.235, 0.008, 0.15) + gauss(0.25, 0.01, 1) - gauss(0.27, 0.01, 0.25) + gauss(0.5, 0.05, 0.25);
  }

  private pleth(p: number, amp: number): number {
    const q = (p + 0.85) % 1;
    return amp * (Math.exp(-((q - 0.2) ** 2) / 0.008) + 0.35 * Math.exp(-((q - 0.45) ** 2) / 0.01));
  }

  /** dt sekundėmis, hr k./min., spo2 %, sbp – pletizmogramos amplitudei. */
  step(dt: number, hr: number, spo2: number, sbp: number, alive: boolean): void {
    const W = this.canvas.width, H = this.canvas.height, g = this.g;
    const speed = 50; // px/s
    let px = dt * speed;
    while (px > 0) {
      const d = Math.min(1, px);
      px -= d;
      if (alive && hr > 0) this.phase = (this.phase + (d / speed) * (hr / 60)) % 1;
      const y1 = H * 0.32 - (alive ? this.ecg(this.phase) : 0) * H * 0.26;
      const amp = alive ? Math.max(0.15, Math.min(1, sbp / 110)) * (spo2 > 85 ? 1 : 0.6) : 0;
      const y2 = H * 0.92 - this.pleth(this.phase, amp) * H * 0.32;
      g.fillStyle = '#04100a';
      g.fillRect(this.x, 0, 6, H);
      g.strokeStyle = '#40ff80';
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(this.x - d, this.lastY1);
      g.lineTo(this.x, y1);
      g.stroke();
      g.strokeStyle = '#ffd040';
      g.beginPath();
      g.moveTo(this.x - d, this.lastY2);
      g.lineTo(this.x, y2);
      g.stroke();
      this.lastY1 = y1;
      this.lastY2 = y2;
      this.x += d;
      if (this.x >= W) {
        this.x = 0;
        this.lastY1 = y1;
        this.lastY2 = y2;
      }
    }
  }
}
