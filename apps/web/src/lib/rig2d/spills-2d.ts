import type { RigPalette } from '@lifesim/bundled';
import type { Rig2DActorFrame } from './rig2d-skeleton';

// What has been spilled on somebody's clothes: splashes that stay with the part of the body they are on.

const noise = (seed: number, i: number): number => {
  const s = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
  return s - Math.floor(s);
};
/** Where cloth is on nearly everybody: which bone, how much of it lands there, and how far across it may go. */
const WHERE: readonly [bone: string, share: number, across: number][] = [
  ['upperSpine', 9, 0.5],
  ['lowerSpine', 7, 0.55],
  ['lThigh', 4, 0.5],
  ['rThigh', 4, 0.5],
];

export function paintSpills2D(ctx: CanvasRenderingContext2D, frame: Rig2DActorFrame, palette: RigPalette): void {
  const { stains } = palette;
  if (!stains?.length || (palette.dressState !== undefined && palette.dressState !== 'clothed')) return;
  const m = frame.pxPerMetre;
  ctx.save();
  stains.forEach(({ color, much }, layer) => {
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.84;
    WHERE.forEach(([id, share, across], part) => {
      const b = frame.bones[id];
      if (!b) return;
      const [dx, dy] = [b.end.x - b.start.x, b.end.y - b.start.y];
      const far = Math.hypot(dx, dy) || 1;
      // From behind there is only what went past.
      const count = Math.round(share * much * (frame.isBackView ? 0.35 : 1));
      for (let i = 0; i < count; i++) {
        const seed = 7 + layer * 31 + part * 5;
        const t = 0.12 + noise(seed, i) * 0.8;
        const wide = (b.radiusStart + (b.radiusEnd - b.radiusStart) * t) * across;
        const off = (noise(seed, i + 20) * 2 - 1) * wide;
        const [x, y] = [b.start.x + dx * t - (dy / far) * off, b.start.y + dy * t + (dx / far) * off];
        const r = Math.min(wide * 0.55, m * (0.007 + 0.04 * noise(seed, i + 40) ** 2 * (0.5 + much)));
        ctx.beginPath();
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2;
          const q = r * (0.8 + 0.4 * noise(seed + i, k));
          if (k) ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q * 1.2);
          else ctx.moveTo(x + Math.cos(a) * q, y + Math.sin(a) * q * 1.2);
        }
        ctx.closePath();
        ctx.fill();
      }
    });
  });
  ctx.restore();
}
