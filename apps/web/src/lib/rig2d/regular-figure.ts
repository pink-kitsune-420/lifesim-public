import { mixHexColors } from './anime-style-helpers';
import type { ArtStylePreset, CharacterDesign, RigPalette } from '@lifesim/bundled';
import type { JointWorldMap } from '../rig3d/rig3d-types';
import { body2DOf, headRise, reshapeJoints, type Body2D } from './body-2d';

const figures = new WeakMap<CharacterDesign, ReturnType<typeof buildFigure>>();
function buildFigure(design: CharacterDesign, art: ArtStylePreset) {
  const key = JSON.stringify(design);
  const shape = { ...design.body };
  const body = body2DOf(shape)!;
  const height = 0.07 + 0.824 * body.leg + 0.52 * body.torso + 0.151 * headRise(body) + 0.115 * body.head;
  const style: ArtStylePreset = {
    ...art,
    render: { ...art.render, body: { id: key, shape }, face: { id: key, shape: { ...design.face }, like: design.like } },
  };
  return { art, key, height, body, shape, style, details: design.details };
}

/** Keep regular 2D designs active across dress states. Clothed-only 2D chibis yield when undressed. */
export function pickIndividual2D<C, R>(
  dressState: RigPalette['dressState'],
  chibi: C | null,
  regular: R | null,
): { kind: 'chibi'; value: C } | { kind: 'regular'; value: R } | null {
  const clothed = !dressState || dressState === 'clothed';
  if (clothed && chibi) return { kind: 'chibi', value: chibi };
  if (regular) return { kind: 'regular', value: regular };
  return null;
}

/** Cache immutable saved designs. Editor drafts are read anew as their controls move. */
export function regularFigure(design: CharacterDesign, art: ArtStylePreset) {
  const cached = figures.get(design);
  if (cached?.art === art) return cached;
  const figure = buildFigure(design, art);
  if (Object.isFrozen(design)) figures.set(design, figure);
  return figure;
}
export function regularPalette(p: RigPalette, details: CharacterDesign['details']): RigPalette {
  const out = { ...p, ...details };
  if (details.glassesStyle) out.glasses = details.glassesStyle !== 'none';
  if (details.skin) {
    out.upperSkin = undefined;
    out.skinShade = mixHexColors(details.skin, '#432637', 0.24);
  }
  return out;
}

/** Meet both trouser legs at the hem. In profile their projections overlap and need no extra patch. */
export function trouserFit(halfGap: number, thigh: number, hipHalf: number) {
  const span = Math.max(halfGap + thigh + 0.35, hipHalf * 0.865) + 0.25;
  return { span, bridge: halfGap > thigh * 0.48 ? halfGap + thigh * 0.32 : 0 };
}

/** Rotate the relaxed arm at the shoulder so that wide hips do not swallow the hands. Never move an activity target, or a hand that is
 *  on something. */
export function regularPose(joints: JointWorldMap, body: Body2D, free: boolean, hands?: { left?: unknown; right?: unknown }) {
  const out = reshapeJoints(joints, body);
  if (!free || out === joints) return out;
  for (const side of ['l', 'r'] as const) {
    if (side === 'l' ? hands?.left : hands?.right) continue;
    const shoulder = out[`${side}Shoulder`];
    const elbow = out[`${side}Elbow`];
    const wrist = out[`${side}Wrist`];
    if (!shoulder || !elbow || !wrist) continue;
    const sign = side === 'l' ? 1 : -1;
    const reach = Math.max(0.2, shoulder.y - wrist.y);
    const clearance = 0.1 * body.hip + 0.086 * body.thigh + 0.052 * body.arm;
    const angle = sign * Math.min(0.35, Math.max(0, (clearance - sign * wrist.x) / reach));
    for (const point of [elbow, wrist]) {
      const dx = point.x - shoulder.x,
        dy = point.y - shoulder.y;
      point.x = shoulder.x + dx * Math.cos(angle) - dy * Math.sin(angle);
      point.y = shoulder.y + dx * Math.sin(angle) + dy * Math.cos(angle);
    }
  }
  return out;
}
