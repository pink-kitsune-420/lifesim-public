import { gradeHex, type ArtStylePreset } from '@lifesim/bundled';
import type { Rig2DPuppetActorInput } from '../rig2d/rig2d-puppet';
import { evaluateRig2DFrame, type Rig2DJointName } from '../rig2d/rig2d-skeleton';
import { drawAnimeHeadAndFace } from '../rig2d/anime-face-2d';
import { drawAnimeBackHair, drawAnimeFrontHair } from '../rig2d/anime-hair-2d';
import { drawAnimeTorsoAndPelvis, drawAnimeLimb, drawAnimeHand, drawAnimeFoot } from '../rig2d/anime-anatomy-2d';
import { drawAnimeArmSleeve, drawAnimeClothing, drawAnimeLegGarment } from '../rig2d/anime-clothing-2d';
import { speciesLayers } from '../rig2d/species-layers';
import { rig2DAttachmentHooksOf } from '../rig2d/mod-hooks';
import { createZipBlob, type ZipInputFile } from '../rig3d/zip-store';
import { png } from '../scene2d/export';
import { canWear, clipsFor } from '../scene2d/puppet-timeline';
import { writePsd, type PsdLayer } from './psd-writer';
import { blenderCutout } from './blender-cutout';

type XY = { x: number; y: number };
export type Part = { name: string; parent: string; pivot: XY; left: number; top: number; width: number; height: number; z: number };
const width = 768,
  height = 1024;
export function cutoutData(parts: Part[]) {
  const root = { name: 'root', x: 0, y: 0 };
  const all = new Map(parts.map((p) => [p.name, p.pivot]));
  const bones = [
    root,
    ...parts.map((p) => {
      const base = all.get(p.parent) ?? { x: width / 2, y: height };
      return { name: p.name, parent: p.parent, x: p.pivot.x - base.x, y: base.y - p.pivot.y };
    }),
  ];
  const slots = [...parts].sort((a, b) => a.z - b.z).map((p) => ({ name: p.name, bone: p.name, attachment: p.name }));
  const attachments = Object.fromEntries(
    parts.map((p) => [
      p.name,
      { [p.name]: { type: 'region', width: p.width, height: p.height, x: p.left + p.width / 2 - p.pivot.x, y: p.pivot.y - p.top - p.height / 2 } },
    ]),
  );
  const spine = { skeleton: { spine: '3.7.94', images: 'parts/', width, height }, bones, slots, skins: { default: attachments }, animations: {} };
  const dragon = {
    name: 'Puppet',
    version: '5.5',
    compatibleVersion: '5.5',
    frameRate: 30,
    armature: [
      {
        name: 'Puppet',
        type: 'Armature',
        frameRate: 30,
        bone: bones.map((b) => ({ name: b.name, ...('parent' in b ? { parent: b.parent } : {}), transform: { x: b.x, y: -b.y } })),
        slot: slots.map((s) => ({ name: s.name, parent: s.bone })),
        skin: [
          {
            name: 'default',
            slot: parts.map((p) => ({
              name: p.name,
              display: [{ name: p.name, type: 'image', transform: { x: p.left + p.width / 2 - p.pivot.x, y: p.top + p.height / 2 - p.pivot.y } }],
            })),
          },
        ],
        animation: [],
      },
    ],
  };
  return { spine, dragon, skeleton: { width, height, origin: 'top-left', bones, slots, parts } };
}
function canvas(w = width, h = height) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}
type Painted = Part & { canvas: HTMLCanvasElement };
function crop(source: HTMLCanvasElement) {
  const data = source.getContext('2d')!.getImageData(0, 0, width, height).data;
  let left = width,
    top = height,
    right = -1,
    bottom = -1;
  for (let i = 3; i < data.length; i += 4) {
    if (!data[i]) continue;
    const j = i >>> 2,
      x = j % width,
      y = Math.floor(j / width);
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
function paintParts(actor: Rig2DPuppetActorInput, style: ArtStylePreset, time: number) {
  const palette = { ...actor.palette };
  if (palette.dressState === 'uncensored' && !canWear(palette)) palette.dressState = 'clothed';
  const f = evaluateRig2DFrame({
    ...actor,
    palette,
    stageWidth: width,
    stageHeight: height,
    groundY: height * 0.9,
    figureHeightPx: height * 0.8,
    elapsedSeconds: time,
    body: style.render.body?.shape,
    modAnimations: clipsFor(palette),
  });
  const parts: Painted[] = [];
  const features = new Map<string, HTMLCanvasElement>();
  const skin = gradeHex(palette.skin, style.render),
    hair = gradeHex(palette.hair, style.render),
    top = gradeHex(palette.top, style.render),
    bottom = gradeHex(palette.bottom, style.render);
  type Draw = (c: CanvasRenderingContext2D) => void;
  const add = (name: string, parent: string, joint: Rig2DJointName, draw: Draw, z: number, optional = false) => {
    const c = canvas();
    draw(c.getContext('2d', { willReadFrequently: true })!);
    const { x, y } = f.joints[joint];
    const cropData = crop(c);
    if (optional && !cropData) return;
    parts.push({
      name,
      parent,
      // Eyes and lips shift in the illustrated face at yaw and pitch. Pivot on
      // the painted feature itself, with a joint fallback for a hidden layer.
      pivot:
        cropData && ['Mouth', 'Eyes_L', 'Eyes_R'].includes(name)
          ? { x: cropData.left + cropData.width / 2, y: cropData.top + cropData.height / 2 }
          : { x, y },
      z,
      ...(cropData ?? { left: Math.round(x), top: Math.round(y), width: 1, height: 1, canvas: canvas(1, 1) }),
    });
  };
  let silhouette: Path2D | undefined;
  add(
    'Torso',
    'root',
    'hips',
    (c) => {
      silhouette = drawAnimeTorsoAndPelvis(c, f, palette, skin, style);
    },
    10,
  );
  add('Head', 'Torso', 'neck', (c) => drawAnimeHeadAndFace(c, f, palette, skin, style, undefined, feature), 43);
  function feature(name: string) {
    let entry = features.get(name);
    if (!entry) {
      entry = canvas();
      features.set(name, entry);
    }
    return entry.getContext('2d')!;
  }
  add('Hair_Back', 'Head', 'head', (c) => drawAnimeBackHair(c, f, palette, hair, style), 0);
  add('Hair_Front', 'Head', 'head', (c) => drawAnimeFrontHair(c, f, palette, hair, style), 46);
  const species = (c: CanvasRenderingContext2D) => speciesLayers(c, f, palette, style);
  const plan = species(canvas().getContext('2d')!);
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
  for (const side of ['l', 'r'] as const) {
    const tag = side.toUpperCase(),
      leg = 'Leg_' + tag,
      arm = 'Arm_' + tag;
    const thigh = f.bones[side + 'Thigh']!,
      shin = f.bones[side + 'Shin']!,
      upper = f.bones[side + 'UpperArm']!,
      fore = f.bones[side + 'ForeArm']!;
    const limb = (bone: typeof thigh) => (c: CanvasRenderingContext2D) => drawAnimeLimb(c, bone, skin, skin, style, f.scalePx);
    const lz = side === 'l' ? 4 : 1,
      az = (f.isBackView ? 22 : 36) + (side === 'l' ? 3 : 0);
    // A garment that spans a hinge needs two independently bound regions.
    const fabric = (bone: typeof thigh, color: string, start: number, end: number) => (c: CanvasRenderingContext2D) =>
      drawAnimeLimb(
        c,
        { ...bone, radiusStart: bone.radiusStart * start, radiusEnd: bone.radiusEnd * end },
        color,
        color,
        style,
        f.scalePx,
        0.04,
        false,
        true,
      );
    if (!plan.hideBipedalLegs && thigh && shin) {
      add(leg + '_Thigh', 'Torso', `${side}Hip`, limb(thigh), lz);
      add(leg + '_Shin', leg + '_Thigh', `${side}Knee`, limb(shin), lz + 1);
      add(
        leg + '_Foot',
        leg + '_Shin',
        `${side}Ankle`,
        (c) => drawAnimeFoot(c, shin.end, f.facingSign, shin.radiusEnd, palette, style, f.scalePx, undefined, f, side),
        lz + 2,
      );
      const pants = palette.bottomStyle ?? 'jeans';
      if (palette.dressState === 'clothed' && !/skirt/i.test(pants)) {
        const shorts = /short/i.test(pants);
        add(
          leg + '_Pants',
          leg + '_Thigh',
          `${side}Hip`,
          shorts ? (c) => drawAnimeLegGarment(c, f, side, palette, bottom, style) : fabric(thigh, bottom, 1.1, 1.1),
          lz + 1.4,
        );
        if (!shorts) add(leg + '_Cuff', leg + '_Shin', `${side}Knee`, fabric(shin, bottom, 1.1, 1.16), lz + 1.6);
      }
    }
    if (plan.armPairs && upper && fore) {
      add(arm + '_UpperArm', 'Torso', `${side}Shoulder`, limb(upper), az);
      add(arm + '_Forearm', arm + '_UpperArm', `${side}Elbow`, limb(fore), az + 1);
      add(
        arm + '_Hand',
        arm + '_Forearm',
        `${side}Wrist`,
        (c) => drawAnimeHand(c, fore.end, fore.start, fore.radiusEnd, skin, palette, style, f.scalePx, side === 'l' ? 1 : -1),
        az + 2,
      );
      const shirt = palette.topStyle ?? 'tee';
      if (palette.dressState === 'clothed' && !/tank|camisole/i.test(shirt)) {
        const long = /long-sleeve|hoodie|jacket|button|sweater/i.test(shirt);
        add(
          arm + '_Sleeve',
          arm + '_UpperArm',
          `${side}Shoulder`,
          long ? fabric(upper, top, 1.14, 1.14) : (c) => drawAnimeArmSleeve(c, f, side, palette, top, style),
          az + 1.4,
        );
        if (long) add(arm + '_Cuff', arm + '_Forearm', `${side}Elbow`, fabric(fore, top, 1.16, 1.2), az + 1.6);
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
  );
  const face = (name: string, joint: Rig2DJointName, z: number) =>
    add(
      name,
      'Head',
      joint,
      (c) => {
        const img = features.get(name);
        if (img) c.drawImage(img, 0, 0);
      },
      z,
    );
  face('Eyes_L', 'lEye', 43.5);
  face('Eyes_R', 'rEye', 44);
  face('Mouth', 'nose', 45);
  face('Accessories', 'head', 47);
  const hooks = rig2DAttachmentHooksOf({ actorAge: palette.age ?? 0, includeAdult: palette.dressState === 'uncensored' && canWear(palette) });
  hooks.forEach((hook, index) => {
    const name = 'Attachment_' + index + '_' + hook.id.replace(/[^a-z0-9_-]/gi, '_').slice(0, 36);
    // Keep each painted slot independent so a foreground detail cannot end up behind the face.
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
  return parts;
}

export function puppetPsd(actor: Rig2DPuppetActorInput, style: ArtStylePreset, time: number) {
  const parts = paintParts(actor, style, time).sort((a, b) => a.z - b.z);
  const composite = canvas().getContext('2d')!;
  const head: PsdLayer[] = [],
    body: PsdLayer[] = [];
  const limbs = new Map<string, PsdLayer[]>();
  for (const p of parts) {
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

export async function puppetCutout(actor: Rig2DPuppetActorInput, style: ArtStylePreset, time: number) {
  const parts = paintParts(actor, style, time);
  const files: ZipInputFile[] = [];
  let x = 2,
    y = 2,
    row = 0;
  const regions = parts.map((p) => {
    if (x + p.width + 2 > 2048) {
      x = 2;
      y += row + 4;
      row = 0;
    }
    const region = { name: p.name, x, y, width: p.width, height: p.height };
    x += p.width + 4;
    row = Math.max(row, p.height);
    return region;
  });
  const atlas = canvas(2048, y + row + 2);
  const raster = async (name: string, c: HTMLCanvasElement) => files.push({ name, data: new Uint8Array(await (await png(c)).arrayBuffer()) });
  for (const [i, p] of parts.entries()) {
    const r = regions[i]!;
    atlas.getContext('2d')!.drawImage(p.canvas, r.x, r.y);
    await raster('parts/' + p.name + '.png', p.canvas);
  }
  await raster('atlas.png', atlas);
  const { spine, dragon, skeleton } = cutoutData(parts.map(({ canvas, ...p }) => p));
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
