import { createSeatTransfer } from './seat-transfer';
import { createContactReader } from './contact-reader';
import * as THREE from 'three';
import { stageSupport } from './stage-shadow';
import type { BodyAnimationId } from './rig3d-types';

const seatFront = 0.21;
// The rounded front of a seat, and the ankle-to-ball reach the foot rolls over.
const lipBand = 0.03,
  ballReach = 0.155;

export interface FurnitureSupport {
  bodyLoop: BodyAnimationId;
  seatHeightM: number;
  surfaceHeightM?: number;
  handTarget?: THREE.Vector3;
}

// A built-in stage surface is in actor space. Keep the root on the floor
// and fit the moving pelvis and feet instead of translating the whole actor.
export function createFurnitureFit(root: THREE.Group, bones: THREE.Bone[]) {
  let entryFreedom = 1;
  let chairHeight: number | undefined;
  let deskHeight: number | undefined;
  let anchor: FurnitureSupport | undefined;
  let from: number | undefined,
    previousSeat: number | undefined,
    elapsed = 0;
  let appliedToe = 0,
    releaseToe = 0;
  let appliedPitch = 0,
    releasePitch = 0,
    releaseDepth = 0,
    appliedDepth = 0;
  let chairChange = false,
    reseating = false,
    rising = false,
    lettingGo = false;
  const duration = () => (rising ? 0.92 : chairChange ? 0.96 : anchor?.bodyLoop === 'lying' ? 0.72 : 0.52);
  // Retain the actual height on an interrupted shift. A new preset
  // must not start at the height the old one would eventually reach.
  function supportHeight() {
    if (from === undefined || !anchor || previousSeat === undefined) return anchor?.seatHeightM;
    return THREE.MathUtils.lerp(previousSeat, anchor.seatHeightM, THREE.MathUtils.smoothstep(elapsed, 0, duration()));
  }
  function armFreedom(dt: number) {
    if (from === undefined) return 1;
    const progress = (elapsed + dt) / duration();
    if (lettingGo) return THREE.MathUtils.smoothstep(progress, 0, 0.68);
    return THREE.MathUtils.lerp(entryFreedom, 1, THREE.MathUtils.smoothstep(progress, 0, 0.48));
  }
  const cuffs = new WeakMap<THREE.SkinnedMesh, ReturnType<typeof stageSupport>>();
  const steps = createSeatTransfer(bones);
  const hips = bones[0]!;
  const thighs = [13, 16] as const;
  const shin = thighs[0] + 1,
    ankle = shin + 1;
  const inverse = new THREE.Matrix4();
  const point = new THREE.Vector3();
  const axis = new THREE.Vector3(1, 0, 0);
  const pitch = new THREE.Quaternion();
  const seatBands = new WeakMap<
    THREE.SkinnedMesh,
    { index: THREE.BufferAttribute | null; vertices: number[]; edges: number[]; height: Float64Array; depth: Float64Array }
  >();
  const matrix = new THREE.Matrix4();
  const sample = createContactReader();
  function seatHeight(front: number) {
    let low = Infinity;
    let layer = 0;
    // Include the soft pelvic weights and both sides of a trouser seam.
    for (const mesh of root.children) {
      if (!(mesh instanceof THREE.SkinnedMesh) || !mesh.visible || !/^(torso_skin|pelvis_bottoms|underwear_bottom|thigh|skirt)$/.test(mesh.name))
        continue;
      // Loose cloth compresses against the seat. Let the fitted layer
      // take the load so a moving hem cannot lift the actor on the next frame.
      if (mesh.name === 'skirt' && Number.isFinite(front)) {
        layer = 0.004;
        continue;
      }
      const g = mesh.geometry,
        weight = g.attributes.skinIndex;
      if (!weight) continue;
      let cached = seatBands.get(mesh);
      if (!cached || cached.index !== g.index) {
        const used = new Set<number>();
        for (let j = 0; j < (g.index?.count ?? weight.count); j++) {
          const i = g.index?.getX(j) ?? j;
          const joint = mesh.skeleton.bones[weight.getX(i)]?.name ?? '';
          if (/^(hips|[lr]Thigh|soft_glute[LR]|spine)$/.test(joint)) used.add(i);
        }
        // The lowest supported point can be in the middle of a triangle
        // edge. Store each drawn edge once and recompute its crossing
        // from the current deformed positions on each solve.
        const seen = new Set<number>(),
          edges: number[] = [];
        for (let j = 0; j < (g.index?.count ?? weight.count); j += 3)
          for (let k = 0; k < 3; k++) {
            const m = j + k,
              n = j + ((k + 1) % 3);
            const a = g.index?.getX(m) ?? m,
              b = g.index?.getX(n) ?? n;
            if (!used.has(a) || !used.has(b)) continue;
            const key = Math.min(a, b) * weight.count + Math.max(a, b);
            if (!seen.has(key)) {
              seen.add(key);
              edges.push(a, b);
            }
          }
        cached = { index: g.index, vertices: [...used], edges, height: new Float64Array(weight.count), depth: new Float64Array(weight.count) };
        seatBands.set(mesh, cached);
      }
      matrix.multiplyMatrices(inverse, mesh.matrixWorld);
      const { height, depth, edges } = cached;
      const read = sample(mesh);
      for (const i of cached.vertices) {
        read(i, point).applyMatrix4(matrix);
        height[i] = point.y;
        depth[i] = point.z;
        if (point.z <= front) low = Math.min(low, point.y);
      }
      if (Number.isFinite(front))
        for (let i = 0; i < edges.length; i += 2) {
          const a = edges[i]!,
            b = edges[i + 1]!;
          const za = depth[a]!,
            zb = depth[b]!;
          if (za <= front === zb <= front) continue;
          low = Math.min(low, THREE.MathUtils.lerp(height[a]!, height[b]!, (front - za) / (zb - za)));
        }
    }
    return low - layer;
  }
  const localZ = (i: number) => point.setFromMatrixPosition(bones[i]!.matrixWorld).applyMatrix4(inverse).z;
  function moveLegs(angle: number, seated: boolean) {
    // Rotating the thigh brings the knee to the required height. Keep
    // the shin and foot in their existing orientation for a seated actor.
    pitch.setFromAxisAngle(axis, angle);
    const local = hips.quaternion.clone().invert().multiply(pitch).multiply(hips.quaternion);
    for (const i of thighs) {
      const thigh = bones[i]!,
        shin = bones[i + 1]!;
      const lower = thigh.quaternion.clone().multiply(shin.quaternion);
      thigh.quaternion.premultiply(local);
      if (seated) shin.quaternion.copy(thigh.quaternion).invert().multiply(lower);
    }
    hips.updateMatrixWorld(true);
  }
  return {
    set(next?: FurnitureSupport, immediate = false) {
      if (immediate) {
        steps.reset();
        anchor = next;
        previousSeat = from = undefined;
        return;
      }
      if ((anchor || next) && (anchor?.bodyLoop !== next?.bodyLoop || anchor?.seatHeightM !== next?.seatHeightM)) {
        const previousHeight = supportHeight();
        entryFreedom = armFreedom(0);
        lettingGo = anchor?.bodyLoop === 'seated' && !next?.handTarget;
        if (anchor?.bodyLoop === 'seated' && !anchor.handTarget) entryFreedom = 0;
        const oldChair = anchor?.bodyLoop === 'seated',
          newChair = next?.bodyLoop === 'seated';
        const oldBed = anchor?.bodyLoop === 'lying';
        rising = oldBed && !newChair && next?.bodyLoop !== 'lying';
        reseating = oldChair && newChair;
        chairChange = (oldChair || newChair) && !oldBed && next?.bodyLoop !== 'lying';
        chairHeight = newChair ? next?.seatHeightM : previousHeight;
        deskHeight = (newChair ? next?.surfaceHeightM : undefined) ?? (oldChair ? anchor?.surfaceHeightM : undefined);
        if (chairChange) steps.begin(newChair);
        else steps.reset();
        from = hips.position.y;
        releasePitch = anchor?.bodyLoop === 'seated' && next?.bodyLoop !== 'seated' ? appliedPitch : 0;
        releaseDepth = appliedDepth;
        releaseToe = appliedToe;
        previousSeat = anchor?.bodyLoop === next?.bodyLoop ? previousHeight : undefined;
        elapsed = 0;
      }
      anchor = next;
    },
    // Evaluate the destination once, before the body filter blends it
    // with the previous pose. Use the actual footwear and seat edge.
    prepare(loop: BodyAnimationId, foot: (inverse: THREE.Matrix4) => number | undefined) {
      if (elapsed !== 0 || (loop !== 'seated' && loop !== 'idle' && loop !== 'leaning')) return;
      const position = hips.position.clone();
      const joints = thighs.flatMap((i) => bones.slice(i, i + 3));
      const rotations = joints.map((b) => b.quaternion.clone());
      root.updateMatrixWorld(true);
      if (loop === 'seated') this.fit(loop, foot, 1, undefined, true);
      const low = foot(inverse.copy(root.matrixWorld).invert());
      if (low !== undefined && Number.isFinite(low)) {
        hips.position.y -= low;
        steps.destination();
      }
      hips.position.copy(position);
      joints.forEach((b, i) => b.quaternion.copy(rotations[i]!));
      hips.updateMatrixWorld(true);
    },
    // A change of support must not discard the height reached on the
    // previous surface while the joints are still easing out of the pose.
    transfer(dt: number, foot: (inverse: THREE.Matrix4) => number | undefined) {
      if (from === undefined) return false;
      elapsed += dt;
      const transit = duration();
      if (dt <= 0 || elapsed >= transit) {
        steps.reset();
        from = undefined;
        return false;
      }
      const y = THREE.MathUtils.lerp(from, hips.position.y, THREE.MathUtils.smoothstep(elapsed, anchor?.bodyLoop === 'lying' ? 0.3 : 0, transit));
      if (chairChange) {
        const progress = elapsed / transit;
        const top = reseating ? supportHeight() : chairHeight;
        // While stepping around the lip, a knee below the seat cannot
        // act as a support. Only load the seat once both ankles are in
        // front of it. This also applies on an interrupted descent.
        steps.apply(
          progress,
          reseating,
          top === undefined
            ? undefined
            : (trailingDepth) => {
                if (trailingDepth <= seatFront) return 0;
                inverse.copy(root.matrixWorld).invert();
                const gap = top + (foot(inverse) ?? 0) - seatHeight(seatFront);
                return gap * THREE.MathUtils.smoothstep(trailingDepth - seatFront, 0, 0.1);
              },
        );
      }
      const sole = foot(inverse.copy(root.matrixWorld).invert());
      if (sole !== undefined && Number.isFinite(sole)) {
        const grounded = hips.position.y - sole;
        hips.position.y = chairChange ? grounded : Math.max(y, grounded);
      } else hips.position.y = y;
      hips.updateMatrixWorld(true);
      return true;
    },
    approach(dt: number) {
      if (from === undefined || dt <= 0) return 1;
      return THREE.MathUtils.smoothstep((elapsed + dt) / duration(), rising ? 0.36 : 0.09, 0.98);
    },
    freedom(dt: number) {
      return dt > 0 ? armFreedom(dt) : 1;
    },
    get seatPlane() {
      const height = anchor?.bodyLoop === 'seated' ? supportHeight() : from !== undefined && chairChange ? chairHeight : undefined;
      if (height === undefined) return;
      const weight =
        from === undefined || reseating
          ? 1
          : anchor?.bodyLoop === 'seated'
            ? THREE.MathUtils.smoothstep(elapsed / duration(), 0.55, 0.83)
            : 1 - THREE.MathUtils.smoothstep(elapsed / duration(), 0.02, 0.36);
      return weight > 0 ? { height, front: seatFront, weight } : undefined;
    },
    get deskHeight() {
      return from !== undefined && chairChange ? deskHeight : undefined;
    },
    get armLift() {
      if (reseating) return 0;
      return lettingGo ? THREE.MathUtils.smoothstep(elapsed / duration(), 0, 0.28) : 1;
    },
    get startingSeat() {
      return from !== undefined && chairChange && elapsed === 0;
    },
    get changingSeat() {
      return from !== undefined && chairChange;
    },
    get rising() {
      return from !== undefined && rising;
    },
    get period() {
      return duration();
    },
    get anchor() {
      return anchor;
    },
    release(dt: number) {
      if (from === undefined || (!releasePitch && !releaseToe) || dt <= 0) return;
      // Ease away the last seated leg correction with the authored movement.
      const remain = 1 - THREE.MathUtils.smoothstep(elapsed + dt, 0, chairChange ? duration() : 0.32);
      if (remain) {
        hips.position.z += releaseDepth * remain;
        for (const i of thighs) bones[i + 2]!.rotateX(releaseToe * remain);
        moveLegs(releasePitch * remain, true);
      }
    },
    fit(
      loop: BodyAnimationId,
      foot: (inverse: THREE.Matrix4) => number | undefined,
      weight: number,
      mantle?: (m: THREE.Matrix4) => number,
      preview = false,
    ) {
      appliedPitch = appliedDepth = appliedToe = 0;
      if (!anchor || loop !== anchor.bodyLoop || (!weight && !(chairChange && loop === 'seated'))) return false;
      inverse.copy(root.matrixWorld).invert();
      const seated = loop === 'seated';
      const bed = loop === 'lying';
      const readSole = () => {
        const low = foot(inverse);
        if (!bed || low === undefined) return low;
        // With folded paws the back of the shin can touch before the heel.
        let result = low;
        for (const mesh of root.children) {
          if (!(mesh instanceof THREE.SkinnedMesh) || !mesh.visible || mesh.name !== 'shin') continue;
          let samples = cuffs.get(mesh);
          if (!samples) {
            samples = stageSupport([mesh]);
            cuffs.set(mesh, samples);
          }
          result = Math.min(result, samples.lowestY(inverse));
        }
        return result;
      };
      if (!seated && !bed) {
        const sole = readSole();
        if (sole === undefined || !Number.isFinite(sole)) return false;
        hips.position.y -= sole * weight;
        root.updateMatrixWorld(true);
        return true;
      }
      const target = preview ? anchor.seatHeightM : (supportHeight() ?? anchor.seatHeightM);
      // Scoot toward the front edge if the leg is too short to bend over it.
      const front = bed ? Infinity : seatFront;
      if (seated) {
        // As the thigh slopes down it also loses horizontal reach.
        // Leave room for the bend behind the knee at the front edge.
        const drop = Math.max(0, target - bones[ankle]!.position.length() - 0.02);
        const upper = bones[shin]!.position.length();
        const reachLoss = upper - Math.sqrt(Math.max(0, upper * upper - 2.25 * drop * drop));
        const advance = Math.min(drop + reachLoss, 0.125);
        // When the seat is high relative to the lower leg, roll the
        // foot toward the ball instead of balancing on the seat lip.
        const footRoll = !preview && from !== undefined && chairChange ? THREE.MathUtils.smoothstep(elapsed / duration(), 0.25, 0.95) : weight;
        appliedToe = footRoll * Math.asin(Math.min(0.56, Math.max(0, drop - 0.014) / ballReach));
        for (const i of thighs) bones[i + 2]!.rotateX(appliedToe);
        appliedDepth = advance * footRoll;
        hips.position.z += appliedDepth;
        hips.updateMatrixWorld(true);
      }
      if (!weight) return true;
      const firstSole = readSole();
      if (firstSole === undefined || !Number.isFinite(firstSole)) return false;
      let sole = firstSole;
      const support = () => Math.min(seatHeight(front), bed ? (mantle?.(inverse) ?? Infinity) : Infinity);
      let seat = support();
      if (!Number.isFinite(seat)) return false;
      const initial = seat,
        gap = seated ? THREE.MathUtils.lerp(seat - sole, target, weight) : 0;
      const solveLegs = () => {
        let previousError = 0,
          previousPitch = 0;
        for (let pass = 0; pass < 5; pass++) {
          const span = localZ(seated ? shin : ankle) - localZ(thighs[0]);
          if (span < 0.1) break;
          const error = sole - seat + gap;
          if (Math.abs(error) < 0.00005) break;
          const slope = previousPitch ? (previousError - error) / previousPitch : span;
          // The derivative is the horizontal span on the first step.
          // Subsequent secants account for the moving seat contact point.
          // Leave unreachable feet hanging instead of folding a knee backwards.
          const limit = seated ? 0.72 : 0.4;
          const step = Math.atan2(error, slope > 0.1 ? slope : span) * (seated ? 1 : weight);
          const angle = THREE.MathUtils.clamp(appliedPitch + step, -limit, limit) - appliedPitch;
          if (Math.abs(angle) < 1e-6) break;
          moveLegs(angle, seated);
          appliedPitch += angle;
          previousPitch = angle;
          previousError = error;
          seat = support();
          sole = readSole() ?? sole;
          if (!seated && weight < 0.5) break;
        }
      };
      solveLegs();
      // A thigh that slopes down to the knee rests on the seat's front
      // edge and lifts the buttocks off the seat. Roll further onto the
      // ball of the foot: the knee rises until the load is behind the lip.
      for (let round = 0; seated && round < 3; round++) {
        const dip = seatHeight(seatFront - lipBand) - seat;
        if (dip < 0.0002) break;
        const reach = localZ(shin) - localZ(thighs[0]),
          lip = seatFront - localZ(thighs[0]);
        const roll = Math.asin(Math.min(0.56, Math.sin(appliedToe) + (1.15 * dip * reach) / Math.max(0.05, lip) / ballReach)) - appliedToe;
        if (roll < 1e-4) break;
        for (const i of thighs) bones[i + 2]!.rotateX(roll);
        appliedToe += roll;
        hips.updateMatrixWorld(true);
        sole = readSole() ?? sole;
        solveLegs();
      }
      hips.position.y += initial - seat + (target - initial) * weight;
      root.updateMatrixWorld(true);
      return true;
    },
  };
}
