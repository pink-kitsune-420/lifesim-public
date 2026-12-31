import * as THREE from 'three';

const MOSAIC_COLS = 8;
const MOSAIC_ROWS = 10;
const MOSAIC_COLORS = ['#d8b4a0', '#c99f89', '#e2c5b3', '#9aa9bf', '#7f8fa6', '#b89482', '#d2b09c', '#64748b'];

/**
 * Lightweight 3D pixelated privacy mosaic sprite rendered over torso/pelvis in base (SFW) mode
 * during shower, bath, and toilet scenes. Zero cost and hidden when inactive.
 */
export class PrivacyMosaic3D {
  readonly sprite: THREE.Sprite;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly texture: THREE.CanvasTexture;
  private readonly material: THREE.SpriteMaterial;
  private lastTick = -1;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = MOSAIC_COLS;
    this.canvas.height = MOSAIC_ROWS;
    this.ctx = this.canvas.getContext('2d');
    this.paint(0);

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.magFilter = THREE.NearestFilter;
    this.texture.minFilter = THREE.NearestFilter;
    this.texture.generateMipmaps = false;

    this.material = new THREE.SpriteMaterial({
      map: this.texture,
      transparent: true,
      opacity: 0.94,
      depthTest: false,
      depthWrite: false,
    });
    this.sprite = new THREE.Sprite(this.material);
    this.sprite.name = 'privacy-mosaic';
    this.sprite.renderOrder = 25;
    this.sprite.visible = false;
  }

  private paint(phase: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    for (let y = 0; y < MOSAIC_ROWS; y++) {
      for (let x = 0; x < MOSAIC_COLS; x++) {
        // Keep corner tiles slightly softer/transparent for a rounded blur feel
        const edge = (x === 0 || x === MOSAIC_COLS - 1) && (y === 0 || y === MOSAIC_ROWS - 1);
        ctx.clearRect(x, y, 1, 1);
        if (edge) continue;
        const hash = Math.abs(Math.imul((x * 73856093) ^ (y * 19349663) ^ (phase * 83492791), 2654435761)) >>> 0;
        ctx.fillStyle = MOSAIC_COLORS[hash % MOSAIC_COLORS.length]!;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }

  update(visible: boolean, x: number, y: number, z: number, elapsedSec: number, isChibi: boolean): void {
    this.sprite.visible = visible;
    if (!visible) return;
    const tick = Math.floor(elapsedSec * 4);
    if (tick !== this.lastTick) {
      this.lastTick = tick;
      this.paint(tick);
      this.texture.needsUpdate = true;
    }
    this.sprite.position.set(x, y, z);
    if (isChibi) this.sprite.scale.set(0.4, 0.36, 1);
    else this.sprite.scale.set(0.46, 0.66, 1);
  }

  dispose(): void {
    this.sprite.parent?.remove(this.sprite);
    this.texture.dispose();
    this.material.dispose();
  }
}
