import { journeyRoute, type Journey } from '../garment-journey';
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  handlingProfile,
  characterRigPaletteOf,
  outerwearPathsOf,
  rigPaletteFromVisualSpec,
  visualSpecFromCharacter,
  type PieceLook,
} from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import { createGarmentStage } from './garment-stage';
import { approachStride, type GarmentSpace } from '../garment-space';
import { carryClearance } from './garment-clearance';
import { carryRoute } from '../garment-route';
import { interiorTransform, buildGarmentInterior, buildJourneyInterior, footShadows } from './garment-interior';
import type { Rig3DInstance } from './rig3d-types';
import type { DressingFinish } from './jacket-dressing';

type Piece = { item: string; equipped: boolean; kind: string; look?: PieceLook };
export function placementPath(piece: Piece, style?: string) {
  const paths = outerwearPathsOf().filter((p) => p.item === piece.item);
  const preferred = piece.look?.topStyle ?? style;
  return paths.find((p) => p.style === preferred) ?? (piece.look ? undefined : paths[0]);
}

/** A private clothed fitting of this particular copy. Neither a preview nor
 * changing a gameplay equipment slot mutates the player's cosmetic outfit. */
export function placementPalette(game: Game, piece: Piece) {
  const spec = visualSpecFromCharacter(game.player);
  const base = characterRigPaletteOf(game, game.player.id, 'casual', { dressState: 'clothed', garb: false });
  const profile = handlingProfile(piece.item);
  if (profile?.family === 'shoulder-bag') return { ...base, handlingBag: { profile, stowed: !piece.equipped } };
  if (profile) return { ...base, handlingHeadwear: { profile, stowed: !piece.equipped } };
  const path = placementPath(piece, spec.topStyle);
  if (!path) throw Error('Missing outerwear profile.');
  const look = piece.look;
  const selected = piece.equipped && path.style === spec.topStyle;
  const handles = look ?? (selected ? spec : undefined);
  const garment = rigPaletteFromVisualSpec({
    ...spec,
    topStyle: path.style,
    topLayer: piece.equipped ? 'worn' : 'removed',
    outfitColor: look?.outfitColor ?? spec.outfitColor,
    leftCuffPct: String(handles?.leftCuffPct ?? 0),
    rightCuffPct: String(handles?.rightCuffPct ?? 0),
    jacketOpenPct: String(handles?.jacketOpenPct ?? 0),
  });
  return {
    ...base,
    topStyle: garment.topStyle,
    topLayer: garment.topLayer,
    top: garment.top,
    topAccent: garment.topAccent,
    stowedJacket: garment.stowedJacket,
    garmentAdjustments: garment.garmentAdjustments,
  };
}

export type RoomPlacement = { space: GarmentSpace; id: string; serial: number; skipWalk: boolean };

/** Drive a private rig only. Gameplay does not receive a move until the
 * viewer's separate confirmation button runs the original action key. */
export function placementMotion(rig: Rig3DInstance, origin: 'worn' | 'carried' | 'surface', height: number, distance: number) {
  const dressing = rig.dressing;
  if (!dressing) throw Error('Unsupported garment');
  let elapsed = 0,
    gap = distance;
  let result: Parameters<DressingFinish>[0] | undefined;
  dressing.handle(origin, height, (outcome) => {
    result = outcome;
  });
  if (gap > 0) rig.setAnimationState?.({ bodyLoop: 'walk' });
  return {
    get gap() {
      return gap;
    },
    decide: dressing.decide,
    step(dt: number) {
      if (!result) {
        elapsed += dt;
        if (gap > 0) {
          const stride = approachStride(distance, elapsed, dressing.stepLength);
          gap = distance * (1 - stride.progress);
          dressing.setStride(gap ? stride : undefined);
          rig.root.position.z = -gap;
          rig.root.updateMatrixWorld(true);
          dressing.approach(gap);
          if (!gap) rig.setAnimationState?.({ bodyLoop: 'idle' });
        }
        rig.update(dt, elapsed);
      }
      return {
        result,
        held: dressing.held,
        phase: gap > 0 ? (origin === 'carried' ? 'Carrying garment' : 'Walking to garment spot') : dressing.phase,
      };
    },
  };
}

/** Continue a held pickup in the same room frame. Only the root moves.
 * No second rig, cloth, scene, or gameplay inventory is involved. */
export function roomMotion(rig: Rig3DInstance, room: RoomPlacement, motion: ReturnType<typeof placementMotion>) {
  const at = room.space.anchors.find((a) => a.id === room.id)!;
  const frame = interiorTransform(at);
  let route: ReturnType<typeof carryRoute>,
    elapsed = 0,
    walking = false,
    used = false;
  let reason = 'The grip changed during travel.';
  const report = (text: string) => {
    reason = text;
  };
  let clear = carryClearance(room.space, frame, undefined, report);
  let blocked = false,
    position: { x: number; z: number; yaw: number } | undefined;
  let label = '';
  return {
    get blocked() {
      return blocked;
    },
    get position() {
      return position;
    },
    travel(id: string, journey?: Journey) {
      if (used || !rig.dressing?.held) return false;
      const plan = journey ? journeyRoute(journey, rig.dressing.stepLength) : carryRoute(room.space, at.id, id, rig.dressing.stepLength);
      if (!plan) return false;
      if (journey) clear = carryClearance(room.space, frame, journey, report);
      const dest = journey?.dest ?? room.space.anchors.find((a) => a.id === id)!;
      rig.dressing.retarget(dest.height);
      used = true;
      label = journey ? journey.rooms.at(-1)!.space.name + ' · ' + dest.label : dest.label;
      route = plan;
      return true;
    },
    decide(choice: Parameters<typeof motion.decide>[0]) {
      if (!route && !blocked) {
        rig.dressing?.setStride();
        motion.decide(choice);
      }
    },
    step(dt: number) {
      const moving = !!route && !room.skipWalk;
      if (route) {
        elapsed += dt;
        const p = route.sample(room.skipWalk ? Infinity : elapsed);
        position = p;
        rig.root.position.set(p.x, 0, p.z).applyMatrix4(frame);
        rig.root.rotation.y = p.yaw - at.yaw;
        rig.root.updateMatrixWorld(true);
        if (walking !== p.walking) {
          walking = p.walking;
          rig.setAnimationState?.({ bodyLoop: walking ? 'walk' : 'idle' });
        }
        rig.dressing!.setStride(p.stride);
        if (p.done) route = undefined;
      }
      const state = motion.step(dt);
      if (moving && !state.result && !clear(rig)) {
        blocked = true;
        route = undefined;
      }
      if (blocked) return { ...state, held: false, blocked: true, reason };
      return route && !state.result ? { ...state, held: false, phase: 'Carrying to ' + label } : state;
    },
  };
}
export function createPlacementScene(
  canvas: HTMLCanvasElement,
  game: Game,
  piece: Piece,
  height: number,
  render: Parameters<typeof createGarmentStage>[2],
  room?: RoomPlacement,
) {
  const palette = placementPalette(game, piece);
  const extra = palette.handlingHeadwear?.profile.lift ?? 0;
  const stage = createGarmentStage(canvas, [palette], render);
  const { rigs, scene, camera, own, head, paint, dispose } = stage;
  try {
    const rig = rigs[0]!;
    const at = room?.space.anchors.find((a) => a.id === room.id);
    if (room && (!at || at.height !== height)) throw Error('Room support changed');
    const origin = piece.equipped ? 'worn' : piece.kind === 'floor' ? 'surface' : 'carried';
    const motion = placementMotion(rig, origin, height, room && !room.skipWalk && at ? at.walk : 0);
    if (room && at) {
      const eye = new T.Vector3(3.6, 2.03, 1.74);
      const original = buildGarmentInterior(stage, room.space, eye, { at, serial: room.serial });
      let prepare: ReturnType<typeof buildJourneyInterior>['prepare'] | undefined;
      const ground = footShadows(stage);
      const focus = new T.Vector3();
      const redraw = () => {
        if (handling.blocked) return;
        const joints = rig.getJointWorldPositions();
        if (joints.lAnkle && joints.rAnkle) ground(joints.lAnkle, joints.rAnkle, rig.root.rotation.y);
        const gap = motion.gap;
        const { position, rotation } = rig.root;
        focus.set(position.x + 0.24 * Math.sin(rotation.y), head * 0.47 + extra * 0.5, position.z + 0.24 * Math.cos(rotation.y) + gap * 0.47);
        camera.position.copy(focus).add(eye);
        camera.lookAt(focus);
        paint(head * 0.615 + extra * 0.55 + gap * 0.25, 0.94 + gap * 0.66, prepare);
      };
      const handling = roomMotion(rig, room, motion);
      return {
        redraw,
        dispose,
        ...handling,
        travel(id: string, journey?: Journey) {
          if (!handling.travel(id, journey)) return false;
          if (journey) {
            prepare = buildJourneyInterior(stage, journey.rooms, eye, at, room.serial, original.group).prepare;
          }
          return true;
        },
        get position() {
          return handling.position;
        },
      };
    }
    const mat = (color: string) => own(new T.MeshStandardMaterial({ color, roughness: 0.86 }));
    const wood = mat('#98674c'),
      frame = mat('#334860'),
      brass = mat('#cc995e');
    function box(w: number, h: number, d: number, x: number, y: number, z: number, material: T.Material) {
      const part = new T.Mesh(own(new RoundedBoxGeometry(w, h, d, 2, 0.009)), material);
      part.position.set(x, y, z);
      scene.add(part);
    }
    box(2.35, 0.045, 2.2, 0, -0.023, 0.14, mat('#405068'));
    if (height > 0) {
      box(0.88, 0.045, 0.46, 0, height - 0.0225, 0.73, wood);
      box(0.78, 0.09, 0.36, 0, height - 0.09, 0.73, frame);
      box(0.15, 0.016, 0.03, 0, height - 0.09, 0.92, brass);
      for (const x of [-0.355, 0.355]) for (const z of [0.56, 0.89]) box(0.042, height - 0.08, 0.042, x, (height - 0.08) / 2, z, frame);
    }
    camera.position.set(2.4, head * 1.27, 3.3);
    camera.lookAt(0, head * 0.48 + extra * 0.5, 0.26);
    const redraw = () => paint(head * 0.564 + extra * 0.65, 0.79);
    return { redraw, dispose, position: undefined, travel: undefined, step: motion.step, decide: motion.decide };
  } catch (e) {
    dispose();
    throw e;
  }
}
