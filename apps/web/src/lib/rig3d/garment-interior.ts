import { wallRuns, halfDoor, type JourneyRoom } from '../garment-journey';
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { GarmentSpace, GarmentAnchor } from '../garment-space';
import type { createGarmentStage } from './garment-stage';

type Stage = ReturnType<typeof createGarmentStage>;

/** Shared meter-space model for the overview and the handling scene.
 * Rotate the set into the actor's frame, keeping rig +Z and hand IK intact. */
export function interiorTransform(at?: GarmentAnchor) {
  const frame = new T.Matrix4().makeRotationY(-(at?.yaw ?? 0));
  if (at) frame.setPosition(new T.Vector3(-at.x, 0, -at.z).applyMatrix4(frame).add(new T.Vector3(0, 0, at.depth)));
  return frame;
}
type Active = { at: GarmentAnchor; serial: number; section?: JourneyRoom };
type Part = { matrix: T.Matrix4; color: T.Color; id?: string };

function interiorParts(room: GarmentSpace, view: T.Vector3, active?: Active) {
  const frame = interiorTransform(active?.at);
  const section = active?.section;
  if (section) frame.multiply(new T.Matrix4().makeTranslation(section.x, 0, section.z));
  const eye = view.clone().transformDirection(frame.clone().invert());
  const hw = room.width / 2,
    hd = room.depth / 2;
  const parts: Part[] = [];
  let base = frame;
  let id: string | undefined;
  const wood = '#a56e4e',
    oak = '#cb9464',
    rim = '#4a3032',
    cream = '#f2dfbf',
    metal = '#334052',
    gold = '#edb966';
  function box(x: number, y: number, z: number, w: number, h: number, d: number, color: string, roll = 0) {
    const transform = new T.Matrix4().makeRotationZ(roll);
    transform.scale(new T.Vector3(w, h, d)).setPosition(x, y, z);
    parts.push({ matrix: transform.premultiply(base), color: new T.Color(color), id });
  }
  function local(x: number, z: number, angle = 0) {
    base = new T.Matrix4().makeRotationY(angle).setPosition(x, 0, z).premultiply(frame);
  }
  id = ''; // Bare boards select the same floor pile as the numbered pin.
  box(0, -0.1, 0, 2 * hw + 0.09, 0.15, 2 * hd + 0.09, rim);
  const tile = room.kind === 'kitchen';
  const planks = Math.ceil(room.depth / 0.31);
  const board = room.depth / planks;
  for (let i = 0; i < planks; i++)
    box(
      0,
      -0.013,
      -hd + board * (i + 0.5),
      2 * hw,
      0.026,
      board - 0.003,
      tile ? ['#7b979c', '#728c93'][i % 2]! : ['#b17d59', '#bc8863', '#b68461', '#c49068'][i % 4]!,
    );
  id = undefined;
  // Only build far walls. The near corner stays open even at a low camera angle.
  const wall = tile ? '#527687' : room.kind === 'bedroom' ? '#7d637a' : '#517570';
  for (const [x, z, yaw, span] of [
    [0, eye.z > 0 ? -hd : hd, eye.z > 0 ? 0 : Math.PI, 2 * hw],
    [eye.x > 0 ? -hw : hw, 0, eye.x > 0 ? Math.PI / 2 : -Math.PI / 2, 2 * hd],
  ] as const) {
    const dx = Math.sign(x),
      dz = Math.sign(z);
    if (section?.openings.some((o) => o.dx === dx && o.dz === dz)) {
      // A waist-low cutaway keeps the approaching actor visible from either side.
      for (const run of wallRuns(section, dx, dz)) {
        local(run.x, run.z, yaw);
        const length = dx ? run.d : run.w;
        box(0, 0.26, 0, length, 0.52, 0.1, wall);
        box(0, 0.53, 0, length, 0.044, 0.13, oak);
        box(0, 0.07, 0.032, length, 0.14, 0.05, cream);
      }
      for (const o of section.openings.filter((o) => o.dx === dx && o.dz === dz)) {
        local(o.x, o.z, yaw);
        box(0, 0.005, 0, halfDoor * 2, 0.01, 0.19, oak);
        for (const sign of [-1, 1]) {
          const edge = sign * (halfDoor + 0.04);
          box(edge, 0.43, 0, 0.09, 0.86, 0.15, rim);
          box(edge, 0.86, 0, 0.11, 0.05, 0.17, gold);
        }
      }
      continue;
    }
    local(x, z, yaw);
    box(0, 1.12, -0.05, span + 0.09, 2.24, 0.1, wall);
    box(0, 0.09, 0.016, span, 0.18, 0.04, cream);
    box(0, 2.23, -0.04, span + 0.13, 0.072, 0.15, oak);
    if (!x) {
      box(-0.15, 1.43, 0.024, 1.91, 1.26, 0.05, cream);
      box(-0.15, 1.43, 0.054, 1.77, 1.12, 0.016, '#a1daf4');
      box(-0.15, 1.47, 0.07, 1.79, 0.038, 0.036, cream);
      for (const sign of [-1, 1]) box(-0.15 + sign * 0.31, 1.43, 0.07, 0.045, 1.15, 0.036, cream);
      box(-0.15, 0.79, 0.05, 2, 0.06, 0.18, oak);
    } else {
      for (const sign of [-1, 1]) {
        box(sign * 0.45, 1.43, 0.03, 0.72, 0.96, 0.045, rim);
        box(sign * 0.45, 1.43, 0.056, 0.64, 0.88, 0.016, cream);
        box(sign * 0.45, 1.43, 0.072, 0.51, 0.75, 0.02, sign > 0 ? '#cd7950' : '#426076');
        box(sign * 0.45, 1.43, 0.09, 0.27, 0.27, 0.02, gold, 0.785);
      }
    }
  }
  for (const p of room.furniture) {
    local(p.x, p.z);
    const { w, d } = p;
    if (p.type === 'plant') {
      box(0, 0.15, 0, 0.32, 0.3, 0.32, '#c26548');
      box(0, 0.3, 0, 0.36, 0.06, 0.36, cream);
      for (const i of [-1, 0, 1]) box(i * 0.115, 0.52, i * 0.07, 0.13, 0.52 - 0.08 * Math.abs(i), 0.14, i === 0 ? '#377858' : '#73a06a', -i * 0.42);
    } else if (p.type === 'sofa') {
      box(0, 0.19, 0, w, 0.24, d, '#22445a');
      box(0, 0.55, -0.34, w, 0.69, 0.24, '#32617a');
      for (const sign of [-1, 1]) {
        box(sign * 0.42, 0.385, 0.08, 0.82, 0.19, 0.72, '#517f94');
        box(sign * 0.94, 0.43, 0, 0.17, 0.46, d, '#32617a');
        box(sign * 0.59, 0.65, -0.12, 0.38, 0.38, 0.17, sign > 0 ? gold : cream, 0.19 * sign);
      }
    } else if (p.type === 'bed') {
      box(0, 0.24, 0, w, 0.38, d, rim);
      box(0, 0.59, -0.99, w, 0.91, 0.12, wood);
      box(0, 0.51, 0, w, 0.22, d, cream);
      for (const sign of [-1, 1]) box(sign * 0.39, 0.68, -0.65, 0.66, 0.14, 0.44, '#fbf2ee');
      box(0, 0.62, 0.37, w + 0.04, 0.11, 1.42, '#72919c');
      box(0, 0.691, 0.74, w + 0.03, 0.046, 0.29, '#e19c66');
    } else {
      box(0, 0.45, 0, w, 0.9, d, '#426572');
      box(0, 0.93, 0, w + 0.05, 0.06, d + 0.05, cream);
      for (const sign of [-1, 1]) box(sign * 0.45, 0.77, 0.335, 0.18, 0.03, 0.035, gold);
    }
  }
  for (const spot of room.anchors) {
    id = spot.id;
    local(spot.x, spot.z, spot.yaw);
    const h = spot.height;
    if (h) {
      const drawers = spot.id === 'dresser' || spot.slot === 'dresser';
      const cabinet = spot.id === 'counter' || drawers;
      box(0, h - 0.024, 0.04, 0.94, 0.048, 0.46, cabinet ? cream : oak);
      if (cabinet) {
        box(0, h / 2 - 0.03, 0.04, 0.88, h - 0.06, 0.4, drawers ? wood : '#32617a');
        for (let i = 0; i < 3; i++) {
          const y = h * (0.2 + 0.29 * i);
          box(0, y, -0.168, 0.81, h * 0.24, 0.025, drawers ? oak : '#4c7a8a');
          box(0, y, -0.19, 0.17, 0.024, 0.03, gold);
        }
      } else {
        box(0, h - 0.104, 0.04, 0.84, 0.11, 0.39, wood);
        box(0, h - 0.11, -0.164, 0.18, 0.03, 0.03, gold);
        for (const x of [-0.38, 0.38]) for (const z of [-0.115, 0.195]) box(x, (h - 0.12) / 2, z, 0.05, h - 0.12, 0.05, metal);
      }
    }
    const others = spot.copies.filter((c) => c.serial !== active?.serial);
    // A floor pile is one location. Keep other copies beside the active fold.
    others.slice(0, 5).forEach((copy, i) => {
      const offset = active && h === 0 ? 0.46 : 0;
      const y = h + 0.039 + i * 0.08;
      if (copy.bag && copy.band) {
        box(offset, y + 0.066, 0, 0.29, 0.205, 0.106, copy.color);
        box(offset, y + 0.01, 0, 0.292, 0.04, 0.11, copy.band);
        box(offset, y + 0.17, 0, 0.293, 0.026, 0.111, copy.band);
        for (const sign of [-1, 1]) box(offset + sign * 0.068, y + 0.203, 0, 0.153, 0.013, 0.021, copy.band, -sign * 0.25);
        return;
      }
      if (copy.band) {
        box(offset, y - 0.022, 0, 0.216, 0.03, 0.202, copy.color);
        box(offset, y - 0.005, 0, 0.219, 0.009, 0.205, copy.band);
        box(offset, y + 0.014, 0, 0.193, 0.032, 0.189, copy.color);
        return;
      }
      box(offset, y, 0, 0.42, 0.075, 0.31, copy.color);
      box(offset, y + 0.042, 0, 0.012, 0.008, 0.29, cream);
      for (const sign of [-1, 1]) {
        box(offset + sign * 0.148, y + 0.048, 0, 0.085, 0.038, 0.235, copy.color);
        box(offset + sign * 0.043, y + 0.053, 0.105, 0.085, 0.034, 0.045, cream);
      }
    });
  }
  return parts;
}

export function buildGarmentInterior({ scene, own }: Pick<Stage, 'scene' | 'own'>, room: GarmentSpace, view: T.Vector3, active?: Active) {
  const parts = interiorParts(room, view, active);
  const geometry = own(new RoundedBoxGeometry(1, 1, 1, 1, 0.06));
  const material = own(new T.MeshStandardMaterial({ roughness: 0.86 }));
  const group = own(new T.InstancedMesh(geometry, material, parts.length));
  group.name = 'Room interior';
  parts.forEach((part, i) => {
    group.setMatrixAt(i, part.matrix);
    group.setColorAt(i, part.color);
  });
  scene.add(group);
  return { group, hit: (index: number) => parts[index]?.id };
}

// A journey uses the same unit box and material throughout. Keep the
// pickable overview separate, since its instance IDs must remain stable.
export function buildJourneyInterior(
  { scene, own }: Pick<Stage, 'scene' | 'own'>,
  sections: JourneyRoom[],
  eye: T.Vector3,
  at: GarmentAnchor,
  serial: number,
  original: ReturnType<typeof buildGarmentInterior>['group'],
) {
  const parts = sections.flatMap((section) => interiorParts(section.space, eye, { section, at, serial }));
  const { geometry, material } = original;
  geometry.computeBoundingBox();
  const boxes = parts.map((p) => geometry.boundingBox!.clone().applyMatrix4(p.matrix).expandByScalar(0.001));
  const group = own(new T.InstancedMesh(geometry, material, parts.length));
  group.name = 'Garment journey';
  group.frustumCulled = false; // Per-instance culling below replaces the aggregate sphere.
  group.instanceMatrix.setUsage(T.DynamicDrawUsage);
  group.setColorAt(0, parts[0]!.color);
  group.instanceColor!.setUsage(T.DynamicDrawUsage);
  const visible = new Int32Array(parts.length).fill(-1);
  const clip = new T.Matrix4(),
    frustum = new T.Frustum();
  original.visible = false;
  scene.add(group);
  function prepare(camera: T.OrthographicCamera) {
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let count = 0,
      changed = false;
    for (let i = 0; i < parts.length; i++) {
      if (!frustum.intersectsBox(boxes[i]!)) continue;
      if (visible[count] !== i) {
        visible[count] = i;
        const part = parts[i]!;
        group.setMatrixAt(count, part.matrix);
        group.setColorAt(count, part.color);
        changed = true;
      }
      count++;
    }
    group.count = count;
    if (changed) {
      group.instanceMatrix.needsUpdate = true;
      group.instanceColor!.needsUpdate = true;
    }
  }
  return { group, prepare };
}

// Soft contact cues under the walking rig, without shadow map passes.
export function footShadows({ own, scene }: Pick<Stage, 'scene' | 'own'>) {
  const geometry = own(new T.PlaneGeometry(0.44, 0.58, 12, 12).rotateX(-Math.PI / 2));
  const uv = geometry.getAttribute('uv');
  const colors = new T.BufferAttribute(new Float32Array(uv.count * 4), 4);
  for (let i = 0; i < uv.count; i++) {
    const r2 = (uv.getX(i) - 0.5) ** 2 + (uv.getY(i) - 0.5) ** 2;
    colors.setXYZW(i, 1, 1, 1, Math.max(0, 1 - 4 * r2) ** 2 * 0.52);
  }
  geometry.setAttribute('color', colors);
  const material = own(new T.MeshBasicMaterial({ color: '#211526', vertexColors: true, transparent: true, depthWrite: false }));
  const feet = [new T.Mesh(geometry, material), new T.Mesh(geometry, material)];
  scene.add(...feet);
  return (left: T.Vector3, right: T.Vector3, yaw = 0) => {
    for (const [i, ankle] of [left, right].entries()) {
      const shadow = feet[i]!;
      shadow.rotation.y = yaw;
      shadow.position.set(ankle.x + 0.055 * Math.sin(yaw), 0.002, ankle.z + 0.055 * Math.cos(yaw));
      shadow.scale.setScalar(T.MathUtils.clamp(1.12 - ankle.y, 0.57, 1));
    }
  };
}

export function overviewCamera(camera: T.OrthographicCamera, room: GarmentSpace) {
  const eye = new T.Vector3(3.2, 6.8, 7);
  camera.position.copy(eye);
  camera.lookAt(0, 0.48, 0);
  camera.updateMatrixWorld();
  const bounds = new T.Box3();
  for (const x of [-room.width / 2, room.width / 2])
    for (const z of [-room.depth / 2, room.depth / 2])
      for (const y of [0, 2.3]) {
        bounds.expandByPoint(new T.Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse));
      }
  const center = bounds.getCenter(new T.Vector3());
  camera.position.add(new T.Vector3(center.x, center.y, 0).applyQuaternion(camera.quaternion));
  camera.updateMatrixWorld();
  return { eye, vertical: (bounds.max.y - bounds.min.y) * 0.52, horizontal: (bounds.max.x - bounds.min.x) * 0.52 };
}
