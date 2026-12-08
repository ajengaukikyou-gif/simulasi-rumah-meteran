import * as THREE from 'three';

/**
 * Menggambar layar LCD 7-segmen backlight hijau-abu khas Meteran Prabayar PLN (Itron/Hexing)
 * ke CanvasTexture 512x256 yang langsung dipetakan ke mesh METER_LCD (UV 0..1).
 */
export class MeterLcdCanvas {
  public readonly canvas: HTMLCanvasElement;
  public readonly texture: THREE.CanvasTexture;
  private ctx: CanvasRenderingContext2D;

  private mainText = '48.60';
  private unitText = 'kWh';
  private subText = 'PLN PRABAYAR • DAYA AMAN';
  private isOff = false;
  private alarmBlink = false;
  private redTraumaMode = false;
  private inputBuffer = '';
  private tempMessageUntil = 0;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 512;
    this.canvas.height = 256;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('2D context unavailable for MeterLcdCanvas');
    this.ctx = ctx;

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.flipY = false; // Wajib false untuk UV mesh dari GLTFLoader agar angka tidak terbalik!
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.render();
  }

  public setPowerOff(off: boolean) {
    if (this.isOff !== off) {
      this.isOff = off;
      this.render();
    }
  }

  public setTraumaRedDisplay(kwhText: string, blinkPhase: boolean) {
    this.isOff = false;
    this.redTraumaMode = true;
    this.alarmBlink = true;
    this.mainText = kwhText;
    this.unitText = 'kWh';
    this.subText = 'PULSA KRITIS! SEGERA ISI';
    this.render(blinkPhase);
  }

  public setDefaultDisplay(kwh: number, totalWatt: number, maxWatt: number, alarmActive: boolean) {
    this.redTraumaMode = false;
    if (Date.now() < this.tempMessageUntil || this.inputBuffer.length > 0) return;
    this.mainText = alarmActive ? '12.40' : kwh.toFixed(2);
    this.unitText = 'kWh';
    this.subText = alarmActive
      ? 'PULSA RENDAH • TEKAN TOMBOL'
      : `BEBAN ${totalWatt}W / ${maxWatt}VA`;
    this.alarmBlink = alarmActive;
    this.render();
  }

  public showInput(buffer: string) {
    this.inputBuffer = buffer;
    this.mainText = buffer.length > 10 ? buffer.slice(-10) : buffer;
    this.unitText = `${buffer.length}d`;
    this.subText = 'INPUT KODE / 20 DIGIT TOKEN';
    this.render();
  }

  public showTempMessage(main: string, unit: string, sub: string, durationMs = 2600) {
    this.inputBuffer = '';
    this.mainText = main;
    this.unitText = unit;
    this.subText = sub;
    this.tempMessageUntil = Date.now() + durationMs;
    this.render();
  }

  public clearInput() {
    this.inputBuffer = '';
  }

  public render(blinkPhase = false) {
    const { ctx, canvas } = this;
    const w = canvas.width;
    const h = canvas.height;

    if (this.isOff) {
      // Layar LCD mati total saat blackout / MCB jeglek
      ctx.fillStyle = '#1b221e';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#111613';
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, w - 10, h - 10);
      this.texture.needsUpdate = true;
      return;
    }

    // Backlight LCD (merah trauma saat Beat 6, hijau-abu klasik PLN normal)
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    if (this.redTraumaMode) {
      if (blinkPhase) {
        grad.addColorStop(0, '#ff4d4d');
        grad.addColorStop(1, '#c81e1e');
      } else {
        grad.addColorStop(0, '#d93636');
        grad.addColorStop(1, '#991b1b');
      }
    } else if (this.alarmBlink && blinkPhase) {
      grad.addColorStop(0, '#c8d6a8');
      grad.addColorStop(1, '#a9bc86');
    } else {
      grad.addColorStop(0, '#b9cf9d');
      grad.addColorStop(1, '#98b47b');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Frame dalam LCD
    ctx.strokeStyle = 'rgba(20, 35, 20, 0.28)';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    // Header atas kecil
    ctx.fillStyle = '#1c2b1b';
    ctx.font = 'bold 20px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('⚡ SPLN D3.009', 24, 38);

    ctx.textAlign = 'right';
    ctx.fillText(this.alarmBlink ? '🔔 LOW CREDIT' : '● KONEK', w - 24, 38);

    // Garis pemisah tipis
    ctx.fillStyle = 'rgba(28, 43, 27, 0.25)';
    ctx.fillRect(20, 50, w - 40, 2);

    // Ghost 888888 segmen samar khas LCD
    ctx.fillStyle = 'rgba(25, 42, 24, 0.08)';
    ctx.font = 'bold 104px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText('888888', w - 115, 166);

    // Angka utama super tajam!
    ctx.fillStyle = '#101d10';
    const fontSize = this.mainText.length > 7 ? 64 : 98;
    ctx.font = `bold ${fontSize}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'right';
    ctx.fillText(this.mainText, w - 115, 166);

    // Satuan (kWh / V / A / W)
    ctx.font = 'bold 34px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(this.unitText, w - 102, 162);

    // Footer status
    ctx.fillStyle = 'rgba(16, 29, 16, 0.85)';
    ctx.font = 'bold 21px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(this.subText, w / 2, 224);

    this.texture.needsUpdate = true;
  }

  public dispose() {
    this.texture.dispose();
  }
}
