import { gradeHex, type ArtStylePreset } from '@lifesim/bundled';
import type { Rig2DPuppetActorInput } from '../rig2d/rig2d-puppet';
import { evaluateRig2DFrame, type Rig2DActorFrame, type Rig2DJointName } from '../rig2d/rig2d-skeleton';
import { illustrator, illustrationForFlatStyle } from '../rig2d/illustration';
import { chibiIllustrator } from '../rig2d/chibi-illustrator';
import { fitChibi, supportsChibi } from '../rig2d/chibi-rig';
import { modelSheetFor } from '../rig2d/model-sheet-2d';
import { garbDrawing } from '../rig2d/garb-2d';
import { drawAnimeTorsoAndPelvis, drawAnimeJointedLimb, drawAnimeLimb, drawAnimeHand, drawAnimeFoot } from '../rig2d/anime-anatomy-2d';
import { drawAnimeClothing } from '../rig2d/anime-clothing-2d';
import { speciesLayers } from '../rig2d/species-layers';
import { rig2DAttachmentHooksOf } from '../rig2d/mod-hooks';
import { createZipBlob, type ZipInputFile } from '../rig3d/zip-store';
import { png } from '../scene2d/export';
import { canWear, clipsFor, samplePuppet, totalFrames, type Timeline } from '../scene2d/puppet-timeline';
import { writePsd, type PsdLayer } from './psd-writer';
import { blenderCutout } from './blender-cutout';

type XY = { x: number; y: number };
export type Part = { name: string; parent: string; pivot: XY; left: number; top: number; width: number; height: number; z: number };

export interface CutoutAnimationSample {
  frame: number;
  time: number;
  rotateDeg: number;
  dx: number;
  dy: number;
}

export interface CutoutAnimation {
  fps: number;
  frames: number;
  duration: number;
  loop: boolean;
  tracks: Record<string, CutoutAnimationSample[]>;
}

export interface PuppetExportOptions {
  scale?: 1 | 2;
  wholeLimbs?: boolean;
  bakeAnimation?: boolean;
  timeline?: Timeline;
  hiddenParts?: ReadonlySet<string>;
}

export interface InspectedPuppetLayer {
  name: string;
  group: 'Head' | 'Body';
  width: number;
  height: number;
  z: number;
  previewUrl: string;
}

const BASE_WIDTH = 768;
const BASE_HEIGHT = 1024;

function wrapDeg(deg: number): number {
  let d = deg;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return Math.round(d * 100) / 100;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function cutoutData(
  parts: Part[],
  dims: { width: number; height: number } = { width: BASE_WIDTH, height: BASE_HEIGHT },
  animation?: CutoutAnimation,
) {
  const { width, height } = dims;
  const root = { name: 'root', x: 0, y: 0 };
  const all = new Map(parts.map((p) => [p.name, p.pivot]));
  const bones = [
    root,
    ...parts.map((p) => {
      const base = all.get(p.parent) ?? { x: width / 2, y: height };
      return { name: p.name, parent: p.parent, x: round2(p.pivot.x - base.x), y: round2(base.y - p.pivot.y) };
    }),
  ];
  const slots = [...parts].sort((a, b) => a.z - b.z).map((p) => ({ name: p.name, bone: p.name, attachment: p.name }));
  const attachments = Object.fromEntries(
    parts.map((p) => [
      p.name,
      {
        [p.name]: {
          type: 'region',
          width: p.width,
          height: p.height,
          x: round2(p.left + p.width / 2 - p.pivot.x),
          y: round2(p.pivot.y - p.top - p.height / 2),
        },
      },
    ]),
  );

  const spineAnimations = animation
    ? {
        clip: {
          bones: Object.fromEntries(
            Object.entries(animation.tracks).map(([name, samples]) => [
              name,
              {
                rotate: samples.map((s) => ({ time: s.time, angle: s.rotateDeg })),
                ...(name === 'root' ? { translate: samples.map((s) => ({ time: s.time, x: s.dx, y: -s.dy })) } : {}),
              },
            ]),
          ),
        },
      }
    : {};

  const dragonAnimations = animation
    ? [
        {
          name: 'clip',
          duration: animation.frames,
          playTimes: animation.loop ? 0 : 1,
          bone: Object.entries(animation.tracks).map(([name, samples]) => ({
            name,
            rotateFrame: samples.map((s, idx) => ({
              duration: idx < samples.length - 1 ? Math.max(1, samples[idx + 1]!.frame - s.frame) : 0,
              rotate: -s.rotateDeg,
            })),
            ...(name === 'root'
              ? {
                  translateFrame: samples.map((s, idx) => ({
                    duration: idx < samples.length - 1 ? Math.max(1, samples[idx + 1]!.frame - s.frame) : 0,
                    x: s.dx,
                    y: s.dy,
                  })),
                }
              : {}),
          })),
        },
      ]
    : [];

  const spine = {
    skeleton: { spine: '3.7.94', images: 'parts/', width, height },
    bones,
    slots,
    skins: { default: attachments },
    animations: spineAnimations,
  };
  const dragon = {
    name: 'Puppet',
    version: '5.5',
    compatibleVersion: '5.5',
    frameRate: animation?.fps ?? 30,
    armature: [
      {
        name: 'Puppet',
        type: 'Armature',
        frameRate: animation?.fps ?? 30,
        bone: bones.map((b) => ({ name: b.name, ...('parent' in b ? { parent: b.parent } : {}), transform: { x: b.x, y: -b.y } })),
        slot: slots.map((s) => ({ name: s.name, parent: s.bone })),
        skin: [
          {
            name: 'default',
            slot: parts.map((p) => ({
              name: p.name,
              display: [
                {
                  name: p.name,
                  type: 'image',
                  transform: { x: round2(p.left + p.width / 2 - p.pivot.x), y: round2(p.top + p.height / 2 - p.pivot.y) },
                },
              ],
            })),
          },
        ],
        animation: dragonAnimations,
      },
    ],
  };
  return { spine, dragon, skeleton: { width, height, origin: 'top-left', bones, slots, parts, ...(animation ? { animation } : {}) } };
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}
type Painted = Part & { canvas: HTMLCanvasElement };

function crop(source: HTMLCanvasElement, w: number, h: number) {
  const data = source.getContext('2d')!.getImageData(0, 0, w, h).data;
  let left = w,
    top = h,
    right = -1,
    bottom = -1;
  for (let i = 3; i < data.length; i += 4) {
    if (!data[i]) continue;
    const j = i >>> 2,
      x = j % w,
      y = Math.floor(j / w);
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  if (right < 0) return null;
  const out = canvas(right - left + 1, bottom - top + 1);
  out.getContext('2d')!.drawImage(source, -left, -top);
  return { left, top, width: out.width, height: out.height, canvas: out };
}

function evalActorFrame(actor: Rig2DPuppetActorInput, style: ArtStylePreset, time: number, width: number, height: number) {
  const palette = { ...actor.palette };
  if (palette.dressState === 'uncensored' && !canWear(palette)) palette.dressState = 'clothed';
  const dressed = !palette.dressState || palette.dressState === 'clothed';
  const useChibi = !!actor.chibiRig && dressed && supportsChibi(palette);
  const raw = evaluateRig2DFrame({
    ...actor,
    palette,
    stageWidth: width,
    stageHeight: height,
    groundY: height * 0.9,
    figureHeightPx: height * 0.8,
    elapsedSeconds: time,
    body: style.render.body?.shape,
    body2D: useChibi ? actor.chibiRig!.body : undefined,
    modAnimations: clipsFor(palette),
  });
  let f = useChibi ? fitChibi(raw, actor.chibiRig!) : raw;
  if (!useChibi && actor.tailoredWaist !== undefined) f = { ...f, tailoredWaist: actor.tailoredWaist };
  return { f, palette, dressed, useChibi };
}

function boneAngleDeg(f: Rig2DActorFrame, from: Rig2DJointName, to: Rig2DJointName): number {
  const a = f.joints[from];
  const b = f.joints[to];
  return (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
}

const BONE_SEGMENTS: Record<string, [Rig2DJointName, Rig2DJointName]> = {
  Torso: ['hips', 'neck'],
  Head: ['neck', 'head'],
  Arm_L_UpperArm: ['lShoulder', 'lElbow'],
  Arm_L_Forearm: ['lElbow', 'lWrist'],
  Arm_L_Hand: ['lElbow', 'lWrist'],
  Arm_L: ['lShoulder', 'lWrist'],
  Arm_R_UpperArm: ['rShoulder', 'rElbow'],
  Arm_R_Forearm: ['rElbow', 'rWrist'],
  Arm_R_Hand: ['rElbow', 'rWrist'],
  Arm_R: ['rShoulder', 'rWrist'],
  Leg_L_Thigh: ['lHip', 'lKnee'],
  Leg_L_Shin: ['lKnee', 'lAnkle'],
  Leg_L_Foot: ['lKnee', 'lAnkle'],
  Leg_L: ['lHip', 'lAnkle'],
  Leg_R_Thigh: ['rHip', 'rKnee'],
  Leg_R_Shin: ['rKnee', 'rAnkle'],
  Leg_R_Foot: ['rKnee', 'rAnkle'],
  Leg_R: ['rHip', 'rAnkle'],
};

function bakeCutoutAnimation(parts: Part[], baseFrame: Rig2DActorFrame, timeline: Timeline, width: number, height: number): CutoutAnimation {
  const frames = Math.max(1, totalFrames(timeline.keys));
  const stride = frames > 60 ? Math.ceil(frames / 60) : 1;
  const sampleFrames = new Set<number>([0, frames - 1]);
  let cursor = 0;
  for (const k of timeline.keys) {
    sampleFrames.add(Math.min(frames - 1, cursor));
    cursor += k.frames;
  }
  for (let i = 0; i < frames; i += stride) sampleFrames.add(i);
  const ordered = [...sampleFrames].sort((a, b) => a - b);

  const partMap = new Map(parts.map((p) => [p.name, p]));
  const baseAngles = new Map<string, number>();
  for (const p of parts) {
    const seg = BONE_SEGMENTS[p.name];
    if (seg) baseAngles.set(p.name, boneAngleDeg(baseFrame, seg[0], seg[1]));
  }

  const tracks: Record<string, CutoutAnimationSample[]> = { root: [] };
  for (const p of parts) {
    if (BONE_SEGMENTS[p.name]) tracks[p.name] = [];
  }

  for (const fi of ordered) {
    const shot = samplePuppet(timeline.keys, fi, timeline.loop, timeline.palette, timeline.style, timeline.look);
    const { f } = evalActorFrame(shot.primary, shot.style, fi / timeline.fps, width, height);
    const t = Math.round((fi / timeline.fps) * 1000) / 1000;
    tracks.root!.push({
      frame: fi,
      time: t,
      rotateDeg: 0,
      dx: round2(f.joints.hips.x - baseFrame.joints.hips.x),
      dy: round2(f.joints.hips.y - baseFrame.joints.hips.y),
    });

    const absDeltas = new Map<string, number>([['root', 0]]);
    for (const p of parts) {
      const seg = BONE_SEGMENTS[p.name];
      if (!seg) continue;
      absDeltas.set(p.name, wrapDeg(boneAngleDeg(f, seg[0], seg[1]) - (baseAngles.get(p.name) ?? 0)));
    }
    for (const p of parts) {
      if (!BONE_SEGMENTS[p.name]) continue;
      const myAbs = absDeltas.get(p.name) ?? 0;
      let parentName = p.parent;
      while (parentName !== 'root' && !absDeltas.has(parentName)) {
        parentName = partMap.get(parentName)?.parent ?? 'root';
      }
      const parentAbs = absDeltas.get(parentName) ?? 0;
      tracks[p.name]!.push({
        frame: fi,
        time: t,
        rotateDeg: wrapDeg(myAbs - parentAbs),
        dx: 0,
        dy: 0,
      });
    }
  }

  return {
    fps: timeline.fps,
    frames,
    duration: Math.round((frames / timeline.fps) * 1000) / 1000,
    loop: timeline.loop,
    tracks,
  };
}

function paintParts(actor: Rig2DPuppetActorInput, style: ArtStylePreset, time: number, opts?: PuppetExportOptions, scaleOverride?: number) {
  const scale = scaleOverride ?? opts?.scale ?? 1;
  const width = Math.round(BASE_WIDTH * scale);
  const height = Math.round(BASE_HEIGHT * scale);
  const wholeLimbs = !!opts?.wholeLimbs;

  const { f, palette, dressed, useChibi } = evalActorFrame(actor, style, time, width, height);
  const parts: Painted[] = [];
  const features = new Map<string, HTMLCanvasElement>();
  const feature = (name: string) => {
    let entry = features.get(name);
    if (!entry) {
      entry = canvas(width, height);
      features.set(name, entry);
    }
    return entry.getContext('2d')!;
  };

  const skin = gradeHex(palette.skin, style.render);
  const top = gradeHex(palette.top, style.render);
  const bottom = gradeHex(palette.bottom, style.render);
  type Draw = (c: CanvasRenderingContext2D) => void;

  const add = (name: string, parent: string, joint: Rig2DJointName, draw: Draw, z: number, optional = false) => {
    if (opts?.hiddenParts?.has(name)) return;
    const c = canvas(width, height);
    draw(c.getContext('2d', { willReadFrequently: true })!);
    const { x, y } = f.joints[joint];
    const cropData = crop(c, width, height);
    if (optional && !cropData) return;
    parts.push({
      name,
      parent,
      pivot:
        cropData && ['Mouth', 'Eyes_L', 'Eyes_R'].includes(name)
          ? { x: cropData.left + cropData.width / 2, y: cropData.top + cropData.height / 2 }
          : { x, y },
      z,
      ...(cropData ?? { left: Math.round(x), top: Math.round(y), width: 1, height: 1, canvas: canvas(1, 1) }),
    });
  };

  const species = (c: CanvasRenderingContext2D) => speciesLayers(c, f, palette, style);
  const plan = species(canvas(1, 1).getContext('2d')!);
  const model = !useChibi && !plan.hideBipedalLegs && !plan.mounts ? modelSheetFor(palette, style, { needPelvis: !dressed }) : null;
  const sheet = model?.torso ?? null;
  const illustration = actor.illustration ?? illustrationForFlatStyle('auto', style.render);
  const makeDrawing = (c: CanvasRenderingContext2D, split?: (name: string) => CanvasRenderingContext2D) => {
    const garb = dressed && !actor.parts && palette.garb ? garbDrawing(c, f, palette.garb, style, 1) : null;
    if (useChibi) return { drawing: chibiIllustrator(c, f, palette, actor.chibiRig!, split), garb };
    return {
      drawing: illustrator(c, f, palette, style, illustration, plan.hideBipedalLegs, actor.shape, actor.parts, 1, sheet, garb, split),
      garb,
    };
  };

  // Back hair & species behind layers
  add(
    'Hair_Back',
    'Head',
    'head',
    (c) => {
      makeDrawing(c).drawing.backHair();
    },
    0,
  );
  add('Species_Back', 'Torso', 'hips', (c) => species(c).behind(), -1, true);
  add('Species_Waist', 'Torso', 'hips', (c) => species(c).lowerForeground(), 12, true);
  add(
    'Species_Front',
    'Torso',
    'hips',
    (c) => {
      const layers = species(c);
      layers.backForeground();
      layers.tailForeground(false);
    },
    36,
    true,
  );
  add('Crown', 'Head', 'head', (c) => species(c).crown(), 48, true);

  let silhouette: Path2D | undefined;
  if (dressed) {
    // Real illustrated / chibi body & hinged (or whole) limbs
    add(
      'Torso',
      'root',
      'hips',
      (c) => {
        const { drawing, garb } = makeDrawing(c);
        drawing.body();
        garb?.over();
      },
      10,
    );

    for (const side of ['l', 'r'] as const) {
      const tag = side.toUpperCase();
      const leg = 'Leg_' + tag;
      const arm = 'Arm_' + tag;
      const lz = side === 'l' ? 4 : 1;
      const az = (f.isBackView ? 22 : 36) + (side === 'l' ? 3 : 0);

      if (!plan.hideBipedalLegs) {
        if (wholeLimbs) {
          add(leg, 'Torso', `${side}Hip`, (c) => makeDrawing(c).drawing.leg(side), lz);
        } else {
          add(leg + '_Thigh', 'Torso', `${side}Hip`, (c) => makeDrawing(c).drawing.legPart(side, 'upper'), lz);
          add(leg + '_Shin', leg + '_Thigh', `${side}Knee`, (c) => makeDrawing(c).drawing.legPart(side, 'lower'), lz + 1);
          add(leg + '_Foot', leg + '_Shin', `${side}Ankle`, (c) => makeDrawing(c).drawing.legPart(side, 'foot'), lz + 2);
        }
      }
      if (plan.armPairs) {
        if (wholeLimbs) {
          add(arm, 'Torso', `${side}Shoulder`, (c) => makeDrawing(c).drawing.arm(side), az);
        } else {
          add(arm + '_UpperArm', 'Torso', `${side}Shoulder`, (c) => makeDrawing(c).drawing.armPart(side, 'upper'), az);
          add(arm + '_Forearm', arm + '_UpperArm', `${side}Elbow`, (c) => makeDrawing(c).drawing.armPart(side, 'lower'), az + 1);
          add(arm + '_Hand', arm + '_Forearm', `${side}Wrist`, (c) => makeDrawing(c).drawing.armPart(side, 'hand'), az + 2);
        }
      }
    }
  } else {
    // Basewear / Uncensored: sculpted model-sheet anatomy body paired with the modern illustrated head & hair.
    add(
      'Torso',
      'root',
      'hips',
      (c) => {
        silhouette = drawAnimeTorsoAndPelvis(c, f, palette, skin, style, undefined, { sheet });
      },
      10,
    );
    for (const side of ['l', 'r'] as const) {
      const tag = side.toUpperCase();
      const leg = 'Leg_' + tag;
      const arm = 'Arm_' + tag;
      const thigh = f.bones[side + 'Thigh']!;
      const shin = f.bones[side + 'Shin']!;
      const upper = f.bones[side + 'UpperArm']!;
      const fore = f.bones[side + 'ForeArm']!;
      const limb = (bone: typeof thigh) => (c: CanvasRenderingContext2D) => drawAnimeLimb(c, bone, skin, skin, style, f.scalePx);
      const lz = side === 'l' ? 4 : 1;
      const az = (f.isBackView ? 22 : 36) + (side === 'l' ? 3 : 0);

      if (!plan.hideBipedalLegs && thigh && shin) {
        if (wholeLimbs) {
          add(
            leg,
            'Torso',
            `${side}Hip`,
            (c) => {
              drawAnimeJointedLimb(c, thigh, shin, skin, skin, style, f.scalePx, 0.15, 0.12, true, true, undefined, { kind: 'leg', side });
              drawAnimeFoot(c, shin.end, f.facingSign, shin.radiusEnd, palette, style, f.scalePx, undefined, f, side);
            },
            lz,
          );
        } else {
          add(leg + '_Thigh', 'Torso', `${side}Hip`, limb(thigh), lz);
          add(leg + '_Shin', leg + '_Thigh', `${side}Knee`, limb(shin), lz + 1);
          add(
            leg + '_Foot',
            leg + '_Shin',
            `${side}Ankle`,
            (c) => drawAnimeFoot(c, shin.end, f.facingSign, shin.radiusEnd, palette, style, f.scalePx, undefined, f, side),
            lz + 2,
          );
        }
      }
      if (plan.armPairs && upper && fore) {
        if (wholeLimbs) {
          add(
            arm,
            'Torso',
            `${side}Shoulder`,
            (c) => {
              drawAnimeJointedLimb(c, upper, fore, skin, skin, style, f.scalePx, 0.12, 0.09, true, true, undefined, { kind: 'arm', side });
              drawAnimeHand(c, fore.end, fore.start, fore.radiusEnd, skin, palette, style, f.scalePx, side === 'l' ? 1 : -1);
            },
            az,
          );
        } else {
          add(arm + '_UpperArm', 'Torso', `${side}Shoulder`, limb(upper), az);
          add(arm + '_Forearm', arm + '_UpperArm', `${side}Elbow`, limb(fore), az + 1);
          add(
            arm + '_Hand',
            arm + '_Forearm',
            `${side}Wrist`,
            (c) => drawAnimeHand(c, fore.end, fore.start, fore.radiusEnd, skin, palette, style, f.scalePx, side === 'l' ? 1 : -1),
            az + 2,
          );
        }
      }
    }
    add(
      'Outfit',
      'Torso',
      'hips',
      (c) => {
        drawAnimeClothing(c, f, palette, top, bottom, style, plan.hideBipedalLegs, undefined, undefined, silhouette);
      },
      34,
      true,
    );
  }

  // Real illustrated / chibi head with split Eyes_L, Eyes_R, Mouth, Hair_Front, Accessories
  add(
    'Head',
    'Torso',
    'neck',
    (c) => {
      const { drawing, garb } = makeDrawing(c, feature);
      drawing.head();
      if (garb) {
        const acc = feature('Accessories');
        const prev = acc;
        void prev;
        garb.hood();
        if (!f.isBackView) garb.hat(actor.shape?.head);
      }
    },
    43,
  );

  // Merge any extra back hair captured by chibi illustrator into Hair_Back
  const extraBack = features.get('Hair_Back');
  if (extraBack) {
    const existing = parts.find((p) => p.name === 'Hair_Back');
    const merged = canvas(width, height);
    const mctx = merged.getContext('2d')!;
    if (existing) mctx.drawImage(existing.canvas, existing.left, existing.top);
    mctx.drawImage(extraBack, 0, 0);
    const mc = crop(merged, width, height);
    if (existing && mc) {
      Object.assign(existing, mc);
    } else if (mc) {
      parts.push({ name: 'Hair_Back', parent: 'Head', pivot: { x: f.joints.head.x, y: f.joints.head.y }, z: 0, ...mc });
    }
  }

  const emitFeature = (name: string, joint: Rig2DJointName, z: number, optional = false) =>
    add(
      name,
      'Head',
      joint,
      (c) => {
        const img = features.get(name);
        if (img) c.drawImage(img, 0, 0);
      },
      z,
      optional,
    );
  emitFeature('Eyes_L', 'lEye', 43.5);
  emitFeature('Eyes_R', 'rEye', 44);
  emitFeature('Mouth', 'nose', 45);
  emitFeature('Hair_Front', 'head', 46);
  emitFeature('Accessories', 'head', 47, true);

  // Active mod & age-gated 18+ attachment hook layers
  const hooks = rig2DAttachmentHooksOf({ actorAge: palette.age ?? 0, includeAdult: palette.dressState === 'uncensored' && canWear(palette) });
  hooks.forEach((hook, index) => {
    const name = 'Attachment_' + index + '_' + hook.id.replace(/[^a-z0-9_-]/gi, '_').slice(0, 36);
    for (const [slot, z] of [
      ['behind-body', -2],
      ['under-clothes', 16],
      ['over-torso', 18],
      ['over-pelvis', 20],
      ['over-clothes', 35],
      ['over-head', 49],
    ] as const) {
      const onHead = slot === 'over-head';
      add(
        name + '_' + slot,
        onHead ? 'Head' : 'Torso',
        onHead ? 'head' : 'hips',
        (ctx) => {
          const { surface, mounts } = species(ctx);
          hook.draw(slot, {
            ctx,
            frame: f,
            palette,
            style,
            surface,
            mounts,
            actorAge: palette.age,
            bodySilhouette: silhouette,
            customAnatomy: palette.customAnatomy,
            dressState: palette.dressState ?? 'clothed',
            elapsedSeconds: time,
            viewAngle: f.viewAngle,
            viewYawRad: f.viewYawRad,
            scalePx: f.scalePx,
            animationState: actor.animationState,
            oralState: actor.oralState,
          });
        },
        z + index / (hooks.length + 1),
        true,
      );
    }
  });

  return { parts, width, height, frame: f };
}

export function inspectPuppetLayers(
  actor: Rig2DPuppetActorInput,
  style: ArtStylePreset,
  time: number,
  opts?: PuppetExportOptions,
): InspectedPuppetLayer[] {
  const { parts } = paintParts(actor, style, time, { ...opts, hiddenParts: undefined }, 0.5);
  return parts
    .sort((a, b) => b.z - a.z)
    .map((p) => {
      const isHead = p.name !== 'Accessories' && (p.name === 'Head' || p.parent === 'Head');
      return {
        name: p.name,
        group: isHead ? 'Head' : 'Body',
        width: p.width * 2,
        height: p.height * 2,
        z: p.z,
        previewUrl: p.canvas.toDataURL('image/png'),
      };
    });
}

export function puppetPsd(actor: Rig2DPuppetActorInput, style: ArtStylePreset, time: number, opts?: PuppetExportOptions) {
  const { parts, width, height } = paintParts(actor, style, time, opts);
  const sorted = parts.sort((a, b) => a.z - b.z);
  const composite = canvas(width, height).getContext('2d')!;
  const head: PsdLayer[] = [];
  const body: PsdLayer[] = [];
  const limbs = new Map<string, PsdLayer[]>();
  for (const p of sorted) {
    const { left, top, width: w, height: h } = p;
    composite.drawImage(p.canvas, left, top);
    const layer = { name: p.name === 'Head' ? 'Face_Base' : p.name, left, top, image: p.canvas.getContext('2d')!.getImageData(0, 0, w, h) };
    const limb = p.name.match(/^(Arm_[LR]|Leg_[LR])_/)?.[1];
    if (limb) {
      if (!limbs.has(limb)) {
        const children: PsdLayer[] = [];
        body.push({ name: limb, children });
        limbs.set(limb, children);
      }
      limbs.get(limb)!.push(layer);
    } else if (p.name !== 'Accessories' && (p.name === 'Head' || p.parent === 'Head')) head.push(layer);
    else body.push(layer);
  }
  const bytes = writePsd(composite.getImageData(0, 0, width, height), [
    { name: 'Body', children: body },
    { name: 'Head', children: head },
  ]);
  return new Blob([bytes.buffer], { type: 'image/vnd.adobe.photoshop' });
}

export async function puppetCutout(actor: Rig2DPuppetActorInput, style: ArtStylePreset, time: number, opts?: PuppetExportOptions) {
  const { parts, width, height, frame } = paintParts(actor, style, time, opts);
  const files: ZipInputFile[] = [];
  const maxAtlasW = (opts?.scale ?? 1) >= 2 ? 4096 : 2048;
  let x = 2,
    y = 2,
    row = 0;
  const regions = parts.map((p) => {
    if (x + p.width + 2 > maxAtlasW) {
      x = 2;
      y += row + 4;
      row = 0;
    }
    const region = { name: p.name, x, y, width: p.width, height: p.height };
    x += p.width + 4;
    row = Math.max(row, p.height);
    return region;
  });
  const atlas = canvas(maxAtlasW, y + row + 2);
  const raster = async (name: string, c: HTMLCanvasElement) => files.push({ name, data: new Uint8Array(await (await png(c)).arrayBuffer()) });
  for (const [i, p] of parts.entries()) {
    const r = regions[i]!;
    atlas.getContext('2d')!.drawImage(p.canvas, r.x, r.y);
    await raster('parts/' + p.name + '.png', p.canvas);
  }
  await raster('atlas.png', atlas);

  const plainParts = parts.map(({ canvas: _c, ...p }) => p);
  const animation = opts?.bakeAnimation && opts.timeline ? bakeCutoutAnimation(plainParts, frame, opts.timeline, width, height) : undefined;
  const { spine, dragon, skeleton } = cutoutData(plainParts, { width, height }, animation);
  for (const [name, value] of Object.entries({
    'skeleton.json': { ...skeleton, atlas: regions },
    'spine-skeleton.json': spine,
    'dragonbones.json': dragon,
    'atlas.json': { name: 'Puppet', imagePath: 'atlas.png', width: atlas.width, height: atlas.height, SubTexture: regions },
  }))
    files.push({ name, data: JSON.stringify(value, null, 2) });
  files.push({ name: 'setup_2d_in_blender.py', data: blenderCutout });
  return createZipBlob(files);
}
