import type { ChibiLook, RigPalette } from '@lifesim/bundled';
import type { JointWorldMap } from '../rig3d/rig3d-types';
import { body2DOf, reshapeJoints, type Body2D } from './body-2d';
import type { Rig2DActorFrame } from './rig2d-skeleton';

export interface ChibiRig {
  look: ChibiLook;
  key: string;
  body: Body2D;
  height: number;
  radius: number;
}
const built = new WeakMap<ChibiLook, ChibiRig>();

/** All dimensions refer to the same standing pose. Units are metres. Camera zoom never changes a design. */
export function chibiRig(look: ChibiLook): ChibiRig {
  const had = built.get(look);
  if (had) return had;
  const p = look.shape;
  const k = p.compact / 100;
  const radius = ((0.26 + 0.058 * k) * p.head) / 100;
  const body: Body2D = {
    ...body2DOf({})!,
    leg: ((0.51 - 0.168 * k) * p.legs) / 100,
    torso: 0.66 + 0.085 * k,
    shoulder: (0.79 * p.width) / 100,
    hip: ((0.73 + 0.16 * k) * p.width) / 100,
    neckLen: 0.5,
    head: (radius - 0.012) / 0.115,
    upperArm: ((0.54 - 0.085 * k) * p.arms) / 100,
    foreArm: ((0.47 - 0.06 * k) * p.arms) / 100,
  };
  const height = 0.07 + 0.824 * body.leg + 0.5 * body.torso + 2 * radius;
  const result = { look, key: JSON.stringify(p), body, height, radius };
  built.set(look, result);
  return result;
}

export function supportsChibi(p: RigPalette) {
  return (p.lowerBody ?? 'humanoid') === 'humanoid' && (!p.speciesModel || p.speciesModel === 'human') && (!p.headMorph || p.headMorph === 'human');
}

/** Let the hands clear the shirt and fan the legs out a little in a free gait. Leave activity targets alone, and hands that are on
 *  something. */
export function chibiPose(from: JointWorldMap, rig: ChibiRig, walking: boolean, hands?: { left?: unknown; right?: unknown }): JointWorldMap {
  const out = reshapeJoints(from, rig.body);
  if (out === from || !walking) return out;
  const k = rig.look.shape.compact / 100;
  for (const s of ['l', 'r'] as const) {
    const sign = s === 'l' ? 1 : -1;
    const sh = out[`${s}Shoulder`],
      el = out[`${s}Elbow`],
      wr = out[`${s}Wrist`];
    if (sh && el && wr && !(s === 'l' ? hands?.left : hands?.right)) {
      const a = sign * (0.57 + 0.24 * k),
        dx = el.x - sh.x,
        dy = el.y - sh.y;
      const mx = dx * (Math.cos(a) - 1) - dy * Math.sin(a),
        my = dx * Math.sin(a) + dy * (Math.cos(a) - 1);
      el.x += mx;
      el.y += my;
      wr.x += mx;
      wr.y += my;
    }
    const knee = out[`${s}Knee`],
      ankle = out[`${s}Ankle`];
    if (knee && ankle) {
      const spread = 0.034 + 0.025 * k;
      ankle.x += sign * spread;
      knee.x += sign * spread * 0.48;
    }
  }
  return out;
}

/** Place the chin at the collar, including when the head is larger than the standard rig's drawing limits. */
export function fitChibi(frame: Rig2DActorFrame, rig: ChibiRig): Rig2DActorFrame {
  const { head, neck } = frame.joints;
  const radius = rig.radius * frame.pxPerMetre;
  const scale = radius / Math.max(0.001, Math.hypot(head.x - neck.x, head.y - neck.y));
  const x = neck.x + (head.x - neck.x) * scale,
    y = neck.y + (head.y - neck.y) * scale;
  return { ...frame, chibiRig: rig, headRadiusPx: radius, joints: { ...frame.joints, head: { ...head, x, y } } };
}
