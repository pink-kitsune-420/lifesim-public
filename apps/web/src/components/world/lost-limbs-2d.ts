import type { RigPalette } from '@lifesim/bundled';
import type { Rig2DActorFrame } from '../../lib/rig2d/rig2d-skeleton';

type P = { x: number; y: number };
type PaintLimb = (ctx: CanvasRenderingContext2D) => void;

const LIMBS = [
  ['leftForearm', 'lForeArm', 'lWrist', 'lHand'],
  ['rightForearm', 'rForeArm', 'rWrist', 'rHand'],
  ['leftLowerLeg', 'lShin', null, null],
  ['rightLowerLeg', 'rShin', null, null],
] as const;
/** How much of the forearm is left, and how far a hand drawn there would stick out, in figure heights. */
const LEFT = 0.4;
const HAND = 0.052;
const LINEN = '#e6dcc8';
const WOOD = '#8a6238';
const INK = 'rgba(40, 26, 24, 0.85)';
/** Arms and legs that were built, by the setting that says what they are finished in. */
const BUILT = { leftForearm: 'leftArmSlot', rightForearm: 'rightArmSlot', leftLowerLeg: 'leftLegSlot', rightLowerLeg: 'rightLegSlot' } as const;
const PLATE: Record<string, string> = {
  'bionic-matte': '#3a414e',
  'bionic-chrome': '#cfd7e3',
  'synth-skin': '#dde2ea',
  'crystal-prosthetic': '#9fd4ee',
  'chitin-armor': '#5a4632',
  'slime-gel': '#8fd6c4',
  'translucent-acrylic': '#c8dbe8',
};

/**
 * Drawn figures always have hands and feet. A lost hand is shortened here and bound in linen, and a lost foot is a
 * wooden shin in a shoe. One that was built shows its plates past the cuff. Returns how to paint them: those on the far side go behind the body.
 */
export function lostLimbs2D(frame: Rig2DActorFrame, palette: RigPalette, figureH: number): { behind: PaintLimb; front: PaintLimb } | null {
  const bits: { from: P; to: P; r: number; color: string; far: boolean }[] = [];
  for (const [key, bone, joint, anchor] of LIMBS) {
    const look = palette as unknown as Record<string, unknown>;
    const plate = PLATE[String(look[BUILT[key]])];
    const b = frame.bones[bone];
    if (!b || (look[key] !== 'residual' && !plate)) continue;
    const along = (k: number) => ({ x: b.start.x + (b.end.x - b.start.x) * k, y: b.start.y + (b.end.y - b.start.y) * k, z: b.end.z });
    // Seen from the side, the body hides the far arm. A leg is never hidden for long.
    const far = !!joint && Math.abs(Math.sin(frame.viewYawRad)) > 0.5 && b.end.z < (frame.joints.chest?.z ?? 0) - 0.04;
    if (look[key] !== 'residual') {
      const hand = (HAND * figureH) / Math.max(1, b.lengthPx);
      bits.push({
        from: along(joint ? 0.8 : 0.5),
        to: along(joint ? 1 + hand * 0.8 : 0.93),
        r: b.radiusEnd * (joint ? 1.05 : 1.15),
        color: plate!,
        far,
      });
      continue;
    }
    if (!joint) {
      bits.push({ from: along(0.42), to: along(0.93), r: b.radiusEnd * 1.15, color: WOOD, far });
      continue;
    }
    const past = (HAND * figureH) / Math.max(1, b.lengthPx);
    const [end, tip, from] = [along(LEFT), along(LEFT + past), along(LEFT * 0.35)];
    bits.push({ from, to: tip, r: b.radiusStart * 1.1, color: LINEN, far });
    Object.assign(b, { end, lengthPx: b.lengthPx * LEFT });
    frame.joints[joint] = end;
    if (frame.anchors[anchor]) Object.assign(frame.anchors[anchor], { x: end.x, y: end.y });
  }
  if (!bits.length) return null;
  const paint = (far: boolean) => (ctx: CanvasRenderingContext2D) => {
    for (const c of bits.filter((x) => x.far === far)) {
      ctx.save();
      ctx.lineCap = c.color === WOOD ? 'butt' : 'round';
      for (const [color, width] of [
        [INK, c.r * 2 + 2],
        [c.color, c.r * 2],
      ] as const) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(c.from.x, c.from.y);
        ctx.lineTo(c.to.x, c.to.y);
        ctx.stroke();
      }
      ctx.restore();
    }
  };
  return { behind: paint(true), front: paint(false) };
}
