import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import {
  alignRigToFurniture,
  applyChoreographyToRigs,
  buildProceduralAnimeRig,
  defaultChoreographyRegistry,
  FURNITURE_ANCHORS,
  getDqsWeight,
  inspectCrossings,
  measurePairArmOverlapMm,
  resolveGraphForSlots,
  sampleLiveRigSocketWorld,
  setDqsWeight,
  solveChoreographyTick,
  type Rig3DInstance,
} from '../src/lib/rig3d';
import { createContactReader } from '../src/lib/rig3d/contact-reader';

const render = resolveArtStyle('soft-anime-cel').render;

function makeRig(opts: { id: string; heightPct?: number; scale?: number; top?: string }): Rig3DInstance {
  const pal = rigPaletteFromVisualSpec(
    {
      heightPct: opts.heightPct !== undefined ? String(opts.heightPct) : '100',
      topStyle: 'tee',
      bottomStyle: 'jeans',
      shoeStyle: 'sneakers',
    },
    { actorId: opts.id, age: 26, bodyFrame: 'neutral', dressState: 'clothed' },
  );
  const rig = buildProceduralAnimeRig(opts.top ? { ...pal, top: opts.top } : pal, render);
  if (opts.scale !== undefined) rig.root.scale.setScalar(opts.scale);
  return rig;
}

function measureSeatedMeshes(rig: Rig3DInstance, front = 0.21) {
  rig.root.updateMatrixWorld(true);
  const p = new THREE.Vector3();
  let soleY = Infinity;
  let gluteSeatY = Infinity;
  let backMinZ = Infinity;
  rig.root.traverseVisible((o) => {
    if (o instanceof THREE.InstancedMesh && o.count === 0) return;
    if (!(o instanceof THREE.Mesh) || !o.geometry.index || !o.name || o.name.includes('outline') || o.userData.isStageHelper) return;
    const ids = o.geometry.getAttribute('skinIndex');
    const seen = new Set<number>(o.geometry.index.array);
    for (const i of seen) {
      o.getVertexPosition(i, p).applyMatrix4(o.matrixWorld);
      soleY = Math.min(soleY, p.y);
      if (!(o instanceof THREE.SkinnedMesh) || !ids) continue;
      const bone = o.skeleton.bones[ids.getX(i)]?.name ?? '';
      if (/^(hips|soft_glute[LR]|[lr]Thigh)$/.test(bone) && p.z - rig.root.position.z < front) {
        gluteSeatY = Math.min(gluteSeatY, p.y);
      }
      if (/^(hips|spine|chest|soft_glute[LR])$/.test(bone)) {
        backMinZ = Math.min(backMinZ, p.z);
      }
    }
  });
  return { soleY, gluteSeatY, backMinZ };
}

function runPairActivity(graphId: string, rigA: Rig3DInstance, rigB: Rig3DInstance, scaleA = 1, scaleB = 1) {
  const graph = defaultChoreographyRegistry.get(graphId)!;
  const resolved = resolveGraphForSlots(graph, ['A', 'B']);
  const rigMap = new Map<string, Rig3DInstance>([
    ['A', rigA],
    ['B', rigB],
  ]);
  const furniture = graph.furniture && graph.furniture.kind !== 'none' ? { kind: graph.furniture.kind, position: [0, 0, 0] as const } : undefined;
  let t = 0;

  const initA = graphId === 'base.couch-cuddle' ? [-0.32, 0, 0.14] : [-0.32, 0, 0];
  const initB = graphId === 'base.couch-cuddle' ? [0.32, 0, 0.14] : [0.32, 0, 0];
  const yawA = graphId === 'base.couch-cuddle' ? 0 : Math.PI / 2;
  const yawB = graphId === 'base.couch-cuddle' ? 0 : -Math.PI / 2;

  const step = (dt: number) => {
    t += dt;
    const solved = solveChoreographyTick({
      actors: [
        {
          slotId: 'A',
          roleId: resolved.roles[0]?.roleId ?? 'A',
          position: initA as [number, number, number],
          yawRad: yawA,
          scale: scaleA,
          stance: resolved.roles[0]?.preferredStances[0],
          allowContact: true,
          age: 26,
        },
        {
          slotId: 'B',
          roleId: resolved.roles[1]?.roleId ?? 'B',
          position: initB as [number, number, number],
          yawRad: yawB,
          scale: scaleB,
          stance: resolved.roles[1]?.preferredStances[0],
          allowContact: true,
          age: 26,
        },
      ],
      constraints: resolved.constraints,
      handGrips: resolved.handGrips,
      gaze: resolved.gaze,
      rhythm: resolved.rhythm,
      furniture,
      timeSeconds: t,
    });
    applyChoreographyToRigs(rigMap, solved);
    rigA.update(dt, t);
    rigB.update(dt, t);
    return solved;
  };

  step(0);
  for (let i = 0; i < 6; i++) step(1 / 60);
  return step(1 / 60);
}

describe('Phase 6E — Collision-free 3D arm IK, multi-seat grounding & seated leg anti-warp', () => {
  it('samples true live rig socket heights across mixed heights (1.58m x 1.86m)', () => {
    const shortRig = makeRig({ id: 'p6e-short', heightPct: 92 });
    const tallRig = makeRig({ id: 'p6e-tall', heightPct: 108 });
    try {
      shortRig.update(0, 0);
      tallRig.update(0, 0);
      const shortBack = sampleLiveRigSocketWorld(shortRig, 'back_upper_l');
      const tallBack = sampleLiveRigSocketWorld(tallRig, 'back_upper_l');
      const shortH = shortRig.getBoundingMetrics().height;
      const tallH = tallRig.getBoundingMetrics().height;
      expect(tallH - shortH).toBeGreaterThan(0.18);
      expect(tallBack.position.y - shortBack.position.y).toBeGreaterThan(0.12);
      expect(shortBack.normal.length()).toBeCloseTo(1, 4);
      expect(tallBack.normal.length()).toBeCloseTo(1, 4);
    } finally {
      shortRig.dispose();
      tallRig.dispose();
    }
  });

  it('achieves 0 arm-vs-arm and 0 arm-vs-partner-torso overlaps on live base.hug and base.slow-dance (same & mixed height)', () => {
    const pairs = [
      { label: 'same-height', hA: 100, hB: 100 },
      { label: 'mixed-1.58x1.86', hA: 92, hB: 108 },
    ] as const;

    for (const graphId of ['base.hug', 'base.slow-dance'] as const) {
      for (const p of pairs) {
        const rigA = makeRig({ id: `p6e-${graphId}-${p.label}-A`, heightPct: p.hA, top: '#147d87' });
        const rigB = makeRig({ id: `p6e-${graphId}-${p.label}-B`, heightPct: p.hB, top: '#ce613f' });
        try {
          rigA.update(0, 0);
          rigB.update(0, 0);
          runPairActivity(graphId, rigA, rigB);
          const report = measurePairArmOverlapMm(rigA, rigB);
          expect(report.armToArmOverlaps, `${graphId} ${p.label} arm-to-arm: ${JSON.stringify(report.worstPair)}`).toBe(0);
          expect(report.armToTorsoOverlaps, `${graphId} ${p.label} arm-to-torso: ${JSON.stringify(report.worstPair)}`).toBe(0);
          expect(report.totalOverlaps, `${graphId} ${p.label} total overlaps`).toBe(0);
          expect(report.overallMinGapMm, `${graphId} ${p.label} minGapMm ${JSON.stringify(report.worstPair)}`).toBeGreaterThanOrEqual(4);
        } finally {
          rigA.dispose();
          rigB.dispose();
        }
      }
    }
  });

  it('exposes multi-seat furniture anchors and grounds both base.couch-cuddle actors cleanly with solid backrest clearance', () => {
    expect(FURNITURE_ANCHORS.couch.seatTopY).toBeCloseTo(0.48, 3);
    expect(FURNITURE_ANCHORS.couch.backrestFrontZ).toBeCloseTo(-0.25, 3);
    expect(FURNITURE_ANCHORS.couch.armrestInsetX).toBeCloseTo(0.16, 3);
    const couchIds = FURNITURE_ANCHORS.couch.anchors.map((a) => a.id);
    expect(couchIds).toContain('furniture:couch_seat_l');
    expect(couchIds).toContain('furniture:couch_seat_c');
    expect(couchIds).toContain('furniture:couch_seat_r');
    const benchIds = FURNITURE_ANCHORS.bench.anchors.map((a) => a.id);
    expect(benchIds).toContain('furniture:bench_seat_l');
    expect(benchIds).toContain('furniture:bench_seat_r');
    const bedIds = FURNITURE_ANCHORS.bed.anchors.map((a) => a.id);
    expect(bedIds).toContain('furniture:bed_left');
    expect(bedIds).toContain('furniture:bed_right');

    const rigA = makeRig({ id: 'p6e-couch-A', top: '#147d87' });
    const rigB = makeRig({ id: 'p6e-couch-B', top: '#ce613f' });
    try {
      rigA.update(0, 0);
      rigB.update(0, 0);
      const solved = runPairActivity('base.couch-cuddle', rigA, rigB);
      // Let furnitureFit settle on both seated actors.
      for (let i = 0; i < 12; i++) {
        rigA.update(1 / 30, 0.2 + i / 30);
        rigB.update(1 / 30, 0.2 + i / 30);
      }
      const mA = measureSeatedMeshes(rigA);
      const mB = measureSeatedMeshes(rigB);

      expect(rigA.root.position.y).toBeCloseTo(0, 4);
      expect(rigB.root.position.y).toBeCloseTo(0, 4);
      expect(Math.abs(solved.actorMap.A!.yawRad)).toBeLessThan(0.05);
      expect(Math.abs(solved.actorMap.B!.yawRad)).toBeLessThan(0.05);
      expect(Math.abs(mA.gluteSeatY - 0.48) * 1000, `A glute-to-seat ${mA.gluteSeatY}`).toBeLessThanOrEqual(15);
      expect(Math.abs(mB.gluteSeatY - 0.48) * 1000, `B glute-to-seat ${mB.gluteSeatY}`).toBeLessThanOrEqual(15);
      expect(Math.abs(mA.soleY) * 1000, `A soleY ${mA.soleY}`).toBeLessThanOrEqual(10);
      expect(Math.abs(mB.soleY) * 1000, `B soleY ${mB.soleY}`).toBeLessThanOrEqual(10);
      expect(mA.backMinZ, `A backrest penetration ${mA.backMinZ}`).toBeGreaterThanOrEqual(FURNITURE_ANCHORS.couch.backrestFrontZ!);
      expect(mB.backMinZ, `B backrest penetration ${mB.backMinZ}`).toBeGreaterThanOrEqual(FURNITURE_ANCHORS.couch.backrestFrontZ!);
    } finally {
      rigA.dispose();
      rigB.dispose();
    }
  });

  it('keeps seated leg twist < 5 deg, sole tilt <= 6 deg, 0 folded leg triangles, and < 0.1 mm DQS parity across 82/100/118% heights', () => {
    const prevDqs = getDqsWeight();
    setDqsWeight(1);
    const read = createContactReader();
    try {
      for (const h of [82, 100, 118]) {
        const rig = makeRig({ id: `p6e-seated-${h}`, heightPct: h });
        try {
          rig.setAnimationState!({ bodyLoop: 'seated' });
          rig.update(0, 0);
          rig.root.updateMatrixWorld(true);

          for (const side of ['l', 'r'] as const) {
            const sgn = side === 'l' ? 1 : -1;
            const thigh = rig.root.getObjectByName(`${side}Thigh`)!;
            const shin = rig.root.getObjectByName(`${side}Shin`)!;
            const foot = rig.root.getObjectByName(`${side}Foot`)!;
            const thighDir = shin.getWorldPosition(new THREE.Vector3()).sub(thigh.getWorldPosition(new THREE.Vector3())).normalize();
            const shinDir = foot.getWorldPosition(new THREE.Vector3()).sub(shin.getWorldPosition(new THREE.Vector3())).normalize();
            const thighX = new THREE.Vector3().setFromMatrixColumn(thigh.matrixWorld, 0).normalize();
            const shinX = new THREE.Vector3().setFromMatrixColumn(shin.matrixWorld, 0).normalize();
            // Expected frontal hinge axis in actor space rotated outward by seated spread (0.12 rad).
            const expectedX = new THREE.Vector3(Math.cos(0.12), 0, -sgn * Math.sin(0.12)).normalize();
            // Measure true axial twist in the plane perpendicular to each bone's shaft axis
            // (excludes fixed rest-pose femur lateral cant dot((1,0,0), restThighDir)).
            const projPerp = (v: THREE.Vector3, axis: THREE.Vector3) => v.clone().addScaledVector(axis, -v.dot(axis)).normalize();
            const thighTwistDeg = THREE.MathUtils.radToDeg(
              Math.acos(THREE.MathUtils.clamp(projPerp(thighX, thighDir).dot(projPerp(expectedX, thighDir)), -1, 1)),
            );
            const shinTwistDeg = THREE.MathUtils.radToDeg(
              Math.acos(THREE.MathUtils.clamp(projPerp(shinX, shinDir).dot(projPerp(expectedX, shinDir)), -1, 1)),
            );
            expect(thighTwistDeg, `h=${h} ${side} thigh twist`).toBeLessThan(5);
            expect(shinTwistDeg, `h=${h} ${side} shin twist`).toBeLessThan(5);

            // Sole tilt relative to horizontal ground plane (+Y up).
            const footUp = new THREE.Vector3().setFromMatrixColumn(foot.matrixWorld, 1).normalize();
            const soleTiltDeg = THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(footUp.y, -1, 1)));
            expect(soleTiltDeg, `h=${h} ${side} sole tilt`).toBeLessThanOrEqual(6);
          }

          // Zero folded triangles & < 0.1 mm CPU/reader DQS parity on seated torso_skin.
          const torso = rig.root.getObjectByName('torso_skin') as THREE.SkinnedMesh;
          expect(inspectCrossings(torso).count, `h=${h} torso crossings`).toBe(0);
          const sample = read(torso);
          const pA = new THREE.Vector3();
          const pB = new THREE.Vector3();
          for (let i = 0; i < 60; i++) {
            const vi = Math.min(torso.geometry.attributes.position!.count - 1, i * 41);
            torso.getVertexPosition(vi, pA);
            sample(vi, pB);
            expect(pA.distanceTo(pB) * 1000, `h=${h} DQS parity`).toBeLessThan(0.1);
          }

          // Confirm chair preset still grounds cleanly.
          const chair = alignRigToFurniture(rig, 'chair');
          for (let i = 0; i < 36; i++) rig.update(1 / 30, 0.1 + i / 30);
          const mChair = measureSeatedMeshes(rig);
          expect(Math.abs(mChair.soleY) * 1000, `h=${h} chair sole`).toBeLessThanOrEqual(5);
          expect(Math.abs(mChair.gluteSeatY - chair.seatHeightM!) * 1000, `h=${h} chair seat`).toBeLessThanOrEqual(5);
        } finally {
          rig.dispose();
        }
      }
    } finally {
      setDqsWeight(prevDqs);
    }
  });
});
