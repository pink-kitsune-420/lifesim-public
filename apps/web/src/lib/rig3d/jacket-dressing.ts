import * as T from 'three';
import { timed } from '../studio/profile';
import { samplePlacement, sampleOuterwear, type OuterwearPath } from '@lifesim/bundled';
import type { GarmentAdjustments } from './garment-adjustments';

import { createGarmentHandling } from './garment-handling';
export type { DressingFinish } from './garment-handling';
/** The fitted jacket is authoritative. A private copy of its surface follows
 * the arms, then hangs from the wrists. No bone weights or fit buffers are
 * written by the transport. Only the stage owns the temporary floor pose. */
export function createJacketDressing(
  root: T.Group,
  shell: T.SkinnedMesh,
  tab: T.Mesh | undefined,
  handles: GarmentAdjustments,
  rest: T.Vector3[],
  stowed: boolean,
  stopPull: () => void,
  path: OuterwearPath,
) {
  const outline = root.getObjectByName(shell.name + '_outline');
  const width = rest[6]!.distanceTo(rest[10]!);
  const bones = shell.skeleton.bones;
  const p = shell.geometry.getAttribute('position');
  const center = rest[2]!;
  let original = handles.current;
  let cloth: T.Mesh | undefined;
  const point = new T.Vector3(),
    goal = new T.Vector3(),
    mid = new T.Vector3(),
    anchor = new T.Vector3();
  const elbows = [new T.Vector3(), new T.Vector3()];
  const wrists = [new T.Vector3(), new T.Vector3()];
  const prior = [new T.Vector3(), new T.Vector3()];
  let heldSurface = false;
  let restingHeight: number | undefined;
  function visible(worn: boolean) {
    shell.visible = worn;
    if (tab) tab.visible = worn;
    if (outline) outline.visible = worn;
  }

  function surface() {
    if (!cloth) {
      const geo = shell.geometry.clone();
      (geo.getAttribute('position') as T.BufferAttribute).setUsage(T.DynamicDrawUsage);
      // The skinned source owns both the material and the seam shading.
      geo.setAttribute('color', shell.geometry.getAttribute('color'));
      cloth = new T.Mesh(geo, shell.material);
      cloth.name = 'jacket_in_motion';
      cloth.frustumCulled = false;
      root.add(cloth);
    }
    cloth.visible = true;
    return cloth;
  }
  function render(t: number, height?: number, approach = 0) {
    if (cloth) cloth.position.z = 0;
    const { slide, gather, spread, drop: studioDrop } = sampleOuterwear(path, t);
    const placement = height !== undefined && t > 1 ? samplePlacement(2 * (t - 1), height) : undefined;
    const drop = placement?.fold ?? studioDrop;
    // After release only the actor moves. Reuse the resting vertex buffer.
    if (placement && drop === 1 && restingHeight === height && cloth?.visible) return;
    restingHeight = placement && drop === 1 ? height : undefined;
    const reuse = heldSurface && t === 1;
    heldSurface = t === 1;
    visible(slide === 0);
    if (slide === 0) {
      if (cloth) cloth.visible = false;
      return;
    }
    const geometry = surface().geometry;
    const out = geometry.getAttribute('position');
    if (drop < 1) {
      for (let k = 0; k < 2; k++) {
        root.worldToLocal(bones[8 + 4 * k]!.getWorldPosition(wrists[k]!));
        if (slide < 1) root.worldToLocal(bones[7 + 4 * k]!.getWorldPosition(elbows[k]!));
      }
      if (reuse && wrists.every((w, k) => w.distanceToSquared(prior[k]!) < 1e-12)) return;
      if (heldSurface) wrists.forEach((w, k) => prior[k]!.copy(w));
      mid.lerpVectors(wrists[0]!, wrists[1]!, 0.5);
    }
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i) - center.y,
        z = p.getZ(i) - center.z;
      const u = x / width,
        v = y / width;
      const side = x > 0 ? 0 : 1;
      // Continuous blend across the armhole, independent of bone ordering
      // within the skin weights. Collapse the length of each sleeve as the
      // cuff clears the wrist, retaining the folds and split front.
      const sleeve = T.MathUtils.smoothstep(Math.abs(u), 0.39, 0.82);
      const fold = Math.sin(16 * u + 3 * v) * width * 0.042;
      const length = path.fold * width * (0.14 + Math.max(0, 0.22 - v) * 0.82);
      if (drop < 1) {
        const wrist = wrists[side]!;
        if (slide === 1) anchor.copy(wrist);
        else anchor.lerpVectors(elbows[side]!, wrist, 0.12 + 0.88 * slide);
        goal.set(x * 0.48 + mid.x, anchor.y - length, anchor.z + z * 0.68 + fold);
        goal.x += (anchor.x - mid.x) * 0.3 * (1 - gather);
        anchor.set(wrist.x + x * 0.075, wrist.y - width * (0.02 + 0.27 * Math.abs(u)) + y * 0.18, wrist.z + z * 0.55 + fold);
        goal.lerp(anchor, sleeve);
        if (slide === 1) point.copy(goal);
        else shell.getVertexPosition(i, point).lerp(goal, slide);
        point.z += width * 0.22 * spread * (1 - slide) * (1 - sleeve);
      }
      if (drop > 0) {
        if (placement) {
          // Compress the actual shell into a supported fold. Keep its lowest
          // vertex above the selected support, including long sleeves.
          goal.set(
            Math.tanh(2.25 * u) * 0.234,
            height! + Math.max(0.002, 0.021 + fold * 0.4 + z * 0.25 + 0.045 * sleeve),
            placement.depth - 0.185 * Math.tanh((v + 0.28) * 1.9),
          );
          if (drop < 1) point.y += 0.13 * Math.sin(Math.PI * drop);
        } else
          goal.set(width * 0.92 + x * 0.39, 0.042 + fold * 0.84 + z * 0.13 + 0.057 * Math.exp(-u * u * 2), width * 0.3 + length * 0.56 + z * 0.38);
        if (drop === 1) point.copy(goal);
        else {
          point.x += (goal.x - point.x) * drop;
          point.z += (goal.z - point.z) * drop;
          point.y += (goal.y - point.y) * drop * drop;
        }
      }
      // Lift loose folds over the near edge while keeping the held shape
      // continuous. The tabletop begins 0.5 m in front of the actor.
      if (height !== undefined && height > 0 && t >= 0.5) {
        const edge = T.MathUtils.smoothstep(point.z - approach, 0.43, 0.5);
        point.y += Math.max(0, height + 0.002 - point.y) * edge;
      }
      out.setXYZ(i, point.x, point.y, point.z);
    }
    out.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
  }
  return createGarmentHandling(root, rest, stowed, {
    get cloth() {
      return cloth;
    },
    label: 'jacket surface',
    seconds: path.seconds,
    contactWidth: 0.145,
    contactHeight: 0.096,
    visible,
    render,
    phase: (t, reverse) => sampleOuterwear(path, t, reverse).phase,
    prepare() {
      handles.cancel();
      stopPull();
      original = handles.current;
    },
    restore() {
      heldSurface = false;
      handles.fit(original);
    },
    invalidate() {
      heldSurface = false;
    },
    rename(next) {
      shell.name = next ? 'stowed_jacket' : 'torso_clothing';
      if (outline) outline.name = shell.name + '_outline';
    },
    targets(t, placing) {
      const s = sampleOuterwear(path, t);
      const open = original.jacketOpenPct ?? 0;
      const closure = open + (100 - open) * s.unzip;
      if (handles.current.jacketOpenPct !== closure) timed('jacket opening', () => handles.fit({ ...original, jacketOpenPct: closure }));
      const height = path.closure === 'open' ? -0.12 : 0.08;
      const lift = ((path.gripHeight ?? height) - height) * (1 - s.spread);
      const depth = ((path.gripDepth ?? 0.49) - 0.49) * (1 - s.spread);
      const target = (sign: number) =>
        bones[2]!.localToWorld(
          new T.Vector3(
            sign * width * (path.reach + (0.66 - path.reach) * s.spread - 0.36 * s.gather),
            width *
              (lift +
                (path.closure === 'open' ? -0.12 - 0.37 * s.spread - 0.12 * s.gather : 0.08 - 0.85 * s.unzip + 0.28 * s.spread - 0.12 * s.gather)),
            width * (depth + 0.49 + 0.12 * s.spread + 0.34 * s.gather),
          ),
        );
      const left = target(1),
        right = target(-1);
      // Keep the carry grip close to the torso, including on broad frames.
      // The support reach below takes over once lowering begins.
      if (placing && s.gather > 0) {
        for (const hand of [left, right]) {
          root.worldToLocal(hand);
          hand.z -= Math.max(0, hand.z - 0.275) * s.gather;
          root.localToWorld(hand);
        }
      }

      return { left, right, grip: s.grip };
    },
    dispose() {
      cloth?.removeFromParent();
      cloth?.geometry.dispose();
      cloth = undefined;
    },
  });
}
export type JacketDressing = ReturnType<typeof createJacketDressing>;
