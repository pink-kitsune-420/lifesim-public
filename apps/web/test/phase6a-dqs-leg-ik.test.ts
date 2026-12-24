import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BUILTIN_POSES, resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import {
  DQS_SKINNING_PARS_GLSL,
  DEFAULT_DIGITIGRADE_LIMITS,
  DEFAULT_PLANTIGRADE_LIMITS,
  attachDqsCpuSkinning,
  blendDualQuats,
  buildProceduralAnimeRig,
  computeLegRestTargets,
  effectiveVertexDqsWeight,
  evalPackedDqsMatrix4,
  evalPackedDqsVertex,
  getDqsWeight,
  getSpeciesPostureAdapter,
  injectDqsSkinningGlsl,
  inspectCrossings,
  isLegDqsBone,
  legPole,
  listAllSpeciesPostureAdapters,
  matrixToDualQuat,
  resolveValidStance,
  setDqsWeight,
  solveLegIK2Bone,
  solveLegIK3Bone,
  solveSpineChainIK,
  transformNormalDQS,
  transformPointDQS,
  writeMatrixToDualQuat,
  DQS_STRIDE,
  type PostureBodyPlanId,
} from '../src/lib/rig3d';
import { createContactReader } from '../src/lib/rig3d/contact-reader';
import { BONE_ROM_LIMITS } from '../src/lib/rig3d/anatomy-physiology';

/**
 * Float32 simulation of the exact GLSL math in `DQS_SKINNING_PARS_GLSL` to verify
 * CPU-vs-GPU vertex parity `< 0.1 mm` across deep bends, hemisphere flips, and scales.
 */
function glslFloat32DqsEval(
  boneMats: readonly THREE.Matrix4[],
  weights: readonly [number, number, number, number],
  p: THREE.Vector3,
  n?: THREE.Vector3,
): { pos: THREE.Vector3; norm?: THREE.Vector3 } {
  const f = Math.fround;
  const fromMat4 = (m: THREE.Matrix4) => {
    const e = m.elements;
    const rsx = f(Math.hypot(f(e[0]!), f(e[1]!), f(e[2]!)));
    const rsy = f(Math.hypot(f(e[4]!), f(e[5]!), f(e[6]!)));
    const rsz = f(Math.hypot(f(e[8]!), f(e[9]!), f(e[10]!)));
    const sx = rsx > 1e-8 ? rsx : 1;
    const sy = rsy > 1e-8 ? rsy : 1;
    const sz = rsz > 1e-8 ? rsz : 1;
    const c0 = [f(f(e[0]!) / sx), f(f(e[1]!) / sx), f(f(e[2]!) / sx)] as const;
    const c1 = [f(f(e[4]!) / sy), f(f(e[5]!) / sy), f(f(e[6]!) / sy)] as const;
    const c2 = [f(f(e[8]!) / sz), f(f(e[9]!) / sz), f(f(e[10]!) / sz)] as const;
    const trace = f(c0[0] + c1[1] + c2[2]);
    let qx: number, qy: number, qz: number, qw: number;
    if (trace > 0) {
      const s = f(0.5 / f(Math.sqrt(f(trace + 1))));
      qx = f(f(c1[2] - c2[1]) * s);
      qy = f(f(c2[0] - c0[2]) * s);
      qz = f(f(c0[1] - c1[0]) * s);
      qw = f(0.25 / s);
    } else if (c0[0] > c1[1] && c0[0] > c2[2]) {
      const s = f(2 * f(Math.sqrt(Math.max(f(1 + c0[0] - c1[1] - c2[2]), 1e-12))));
      qx = f(0.25 * s);
      qy = f(f(c1[0] + c0[1]) / s);
      qz = f(f(c2[0] + c0[2]) / s);
      qw = f(f(c1[2] - c2[1]) / s);
    } else if (c1[1] > c2[2]) {
      const s = f(2 * f(Math.sqrt(Math.max(f(1 + c1[1] - c0[0] - c2[2]), 1e-12))));
      qx = f(f(c1[0] + c0[1]) / s);
      qy = f(0.25 * s);
      qz = f(f(c2[1] + c1[2]) / s);
      qw = f(f(c2[0] - c0[2]) / s);
    } else {
      const s = f(2 * f(Math.sqrt(Math.max(f(1 + c2[2] - c0[0] - c1[1]), 1e-12))));
      qx = f(f(c2[0] + c0[2]) / s);
      qy = f(f(c2[1] + c1[2]) / s);
      qz = f(0.25 * s);
      qw = f(f(c0[1] - c1[0]) / s);
    }
    const ql = Math.max(f(Math.hypot(qx, qy, qz, qw)), 1e-8);
    qx = f(qx / ql);
    qy = f(qy / ql);
    qz = f(qz / ql);
    qw = f(qw / ql);
    const tx = f(e[12]!),
      ty = f(e[13]!),
      tz = f(e[14]!);
    const d = [
      f(0.5 * f(f(tx * qw) + f(ty * qz) - f(tz * qy))),
      f(0.5 * f(f(ty * qw) + f(tz * qx) - f(tx * qz))),
      f(0.5 * f(f(tz * qw) + f(tx * qy) - f(ty * qx))),
      f(0.5 * f(-f(tx * qx) - f(ty * qy) - f(tz * qz))),
    ] as const;
    return { r: [qx, qy, qz, qw] as const, d, s: [sx, sy, sz] as const };
  };

  const dqs = boneMats.map(fromMat4);
  const qRef = weights[0] > 0 ? dqs[0]!.r : weights[1] > 0 ? dqs[1]!.r : weights[2] > 0 ? dqs[2]!.r : dqs[3]!.r;
  let rx = 0,
    ry = 0,
    rz = 0,
    rw = 0,
    dx = 0,
    dy = 0,
    dz = 0,
    dw = 0,
    sx = 0,
    sy = 0,
    sz = 0,
    wSum = 0;
  for (let i = 0; i < 4; i++) {
    const w = f(weights[i]!);
    const dq = dqs[i]!;
    const dot = f(f(qRef[0] * dq.r[0]) + f(qRef[1] * dq.r[1]) + f(qRef[2] * dq.r[2]) + f(qRef[3] * dq.r[3]));
    const g = dot < 0 ? -1 : 1;
    const wg = f(w * g);
    rx = f(rx + f(dq.r[0] * wg));
    ry = f(ry + f(dq.r[1] * wg));
    rz = f(rz + f(dq.r[2] * wg));
    rw = f(rw + f(dq.r[3] * wg));
    dx = f(dx + f(dq.d[0] * wg));
    dy = f(dy + f(dq.d[1] * wg));
    dz = f(dz + f(dq.d[2] * wg));
    dw = f(dw + f(dq.d[3] * wg));
    sx = f(sx + f(dq.s[0] * w));
    sy = f(sy + f(dq.s[1] * w));
    sz = f(sz + f(dq.s[2] * w));
    wSum = f(wSum + w);
  }
  const invW = f(1 / Math.max(wSum, 1e-8));
  sx = f(sx * invW);
  sy = f(sy * invW);
  sz = f(sz * invW);
  const invLen = f(1 / Math.max(f(Math.hypot(rx, ry, rz, rw)), 1e-8));
  rx = f(rx * invLen);
  ry = f(ry * invLen);
  rz = f(rz * invLen);
  rw = f(rw * invLen);
  dx = f(dx * invLen);
  dy = f(dy * invLen);
  dz = f(dz * invLen);
  dw = f(dw * invLen);

  const vx = f(f(p.x) * sx),
    vy = f(f(p.y) * sy),
    vz = f(f(p.z) * sz);
  const tx = f(2 * f(f(rw * dx) - f(dw * rx) + f(f(ry * dz) - f(rz * dy))));
  const ty = f(2 * f(f(rw * dy) - f(dw * ry) + f(f(rz * dx) - f(rx * dz))));
  const tz = f(2 * f(f(rw * dz) - f(dw * rz) + f(f(rx * dy) - f(ry * dx))));
  const cx = f(f(ry * vz) - f(rz * vy) + f(rw * vx));
  const cy = f(f(rz * vx) - f(rx * vz) + f(rw * vy));
  const cz = f(f(rx * vy) - f(ry * vx) + f(rw * vz));
  const pos = new THREE.Vector3(
    f(vx + f(2 * f(f(ry * cz) - f(rz * cy))) + tx),
    f(vy + f(2 * f(f(rz * cx) - f(rx * cz))) + ty),
    f(vz + f(2 * f(f(rx * cy) - f(ry * cx))) + tz),
  );
  if (!n) return { pos };
  const nx = f(f(n.x) / Math.max(sx, 1e-6)),
    ny = f(f(n.y) / Math.max(sy, 1e-6)),
    nz = f(f(n.z) / Math.max(sz, 1e-6));
  const ncx = f(f(ry * nz) - f(rz * ny) + f(rw * nx));
  const ncy = f(f(rz * nx) - f(rx * nz) + f(rw * ny));
  const ncz = f(f(rx * ny) - f(ry * nx) + f(rw * nz));
  const outN = new THREE.Vector3(
    f(nx + f(2 * f(f(ry * ncz) - f(rz * ncy)))),
    f(ny + f(2 * f(f(rz * ncx) - f(rx * ncz)))),
    f(nz + f(2 * f(f(rx * ncy) - f(ry * ncx)))),
  ).normalize();
  return { pos, norm: outN };
}

describe('Phase 6A — Dual-Quaternion Skinning (CPU + GLSL parity)', () => {
  it('matches CPU vs float32 GLSL-equivalent DQS within < 0.1 mm under deep bends, antipodal flips, and non-uniform scale', () => {
    const mats = [
      new THREE.Matrix4().compose(
        new THREE.Vector3(0.05, 0.42, -0.02),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0.15, 0.25, -0.08)),
        new THREE.Vector3(1.17, 1.17, 1.17),
      ),
      new THREE.Matrix4().compose(
        new THREE.Vector3(0.12, 0.18, 0.08),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(2.45, -0.35, 0.2)), // >140 deg bend
        new THREE.Vector3(1.17, 1.17, 1.17),
      ),
      new THREE.Matrix4().compose(
        new THREE.Vector3(-0.04, 0.55, 0.03),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(-3.0, 0.4, 0.15)), // near-antipodal hemisphere flip
        new THREE.Vector3(1.08, 0.96, 1.12),
      ),
      new THREE.Matrix4().compose(
        new THREE.Vector3(0.0, 0.0, 0.0),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0.0, Math.PI * 0.98, 0.0)),
        new THREE.Vector3(1.0, 1.0, 1.0),
      ),
    ];

    const dqs = mats.map((m) => matrixToDualQuat(m));
    const weightSets: [number, number, number, number][] = [
      [1, 0, 0, 0],
      [0.5, 0.5, 0, 0],
      [0.35, 0.45, 0.15, 0.05],
      [0.2, 0.3, 0.4, 0.1],
      [0, 0.6, 0, 0.4],
    ];
    const pts = [new THREE.Vector3(0.08, 0.02, 0.1), new THREE.Vector3(-0.11, 0.19, -0.06), new THREE.Vector3(0.0, -0.34, 0.05)];
    const norm = new THREE.Vector3(0.3, 0.5, 0.8).normalize();

    let maxPosErrMm = 0;
    let minNormDot = 1;
    for (const w of weightSets) {
      const cpuDq = blendDualQuats(dqs, w);
      for (const p of pts) {
        const cpuPos = transformPointDQS(cpuDq, p);
        const cpuNorm = transformNormalDQS(cpuDq, norm);
        const gpu = glslFloat32DqsEval(mats, w, p, norm);
        maxPosErrMm = Math.max(maxPosErrMm, cpuPos.distanceTo(gpu.pos) * 1000);
        minNormDot = Math.min(minNormDot, cpuNorm.dot(gpu.norm!));
      }
    }
    expect(maxPosErrMm).toBeLessThan(0.1);
    expect(minNormDot).toBeGreaterThan(0.9999);

    // Verify evalPackedDqsMatrix4 matches evalPackedDqsVertex within < 1e-6 m
    const packed = new Float64Array(4 * DQS_STRIDE);
    for (let i = 0; i < 4; i++) {
      writeMatrixToDualQuat(mats[i]!.elements, 0, packed, i * DQS_STRIDE);
    }
    const mat4 = new THREE.Matrix4();
    const outArr = new Float64Array(3);
    for (const w of weightSets) {
      evalPackedDqsMatrix4(packed, 0, 1, 2, 3, w[0], w[1], w[2], w[3], mat4);
      for (const p of pts) {
        evalPackedDqsVertex(packed, 0, 1, 2, 3, w[0], w[1], w[2], w[3], p.x, p.y, p.z, false, outArr);
        const viaMat = p.clone().applyMatrix4(mat4);
        const viaVtx = new THREE.Vector3(outArr[0]!, outArr[1]!, outArr[2]!);
        expect(viaMat.distanceTo(viaVtx)).toBeLessThan(1e-6);
      }
    }
  });

  it('preserves single-bone affine transform to < 0.001 mm under root scale 1.17 and preserves volume on 135 deg twist/bend', () => {
    const m0 = new THREE.Matrix4().compose(
      new THREE.Vector3(0.2, 0.5, -0.1),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0.1, 0.2, 0.3)),
      new THREE.Vector3(1.17, 1.17, 1.17),
    );
    const p = new THREE.Vector3(0.12, -0.24, 0.09);
    const exact = p.clone().applyMatrix4(m0);
    const dqPos = transformPointDQS(matrixToDualQuat(m0), p);
    expect(dqPos.distanceTo(exact) * 1000).toBeLessThan(0.001);

    // 50/50 135-degree twist around Y at a joint cylinder ring of radius 0.10 m
    const ringPt = new THREE.Vector3(0.1, 0, 0);
    const baseM = new THREE.Matrix4().identity();
    const twistM = new THREE.Matrix4().makeRotationY((135 * Math.PI) / 180);
    const lbsPt = ringPt.clone().applyMatrix4(baseM).multiplyScalar(0.5).addScaledVector(ringPt.clone().applyMatrix4(twistM), 0.5);
    const dqsPt = transformPointDQS(blendDualQuats([matrixToDualQuat(baseM), matrixToDualQuat(twistM)], [0.5, 0.5]), ringPt);
    expect(lbsPt.length()).toBeLessThan(0.045); // LBS loses >55% radius
    expect(dqsPt.length()).toBeCloseTo(0.1, 5); // DQS preserves 100% radius
  });

  it('handles hemisphere sign flips consistently across antipodal quaternions', () => {
    const qA = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.1);
    const qB = qA.clone().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI * 1.98);
    // qA and qB represent nearly the same rotation (~3.6 deg apart) in opposite hemispheres.
    expect(qA.dot(qB)).toBeLessThan(0);
    const mA = new THREE.Matrix4().makeRotationFromQuaternion(qA);
    const mB = new THREE.Matrix4().makeRotationFromQuaternion(qB);
    const blended = blendDualQuats([matrixToDualQuat(mA), matrixToDualQuat(mB)], [0.5, 0.5]);
    const p = transformPointDQS(blended, new THREE.Vector3(0, 0, 1));
    expect(p.z).toBeGreaterThan(0.99);
    expect(p.length()).toBeCloseTo(1, 5);
  });

  it('injects GLSL DQS chunk idempotently without removing skinMatrix', () => {
    const sample = `
      #include <common>
      #include <skinning_pars_vertex>
      void main() {
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        vec3 spN = (skinMatrix * vec4(normal, 0.0)).xyz;
        #include <skinning_vertex>
      }
    `;
    const once = injectDqsSkinningGlsl(sample);
    const twice = injectDqsSkinningGlsl(once);
    expect(once).toBe(twice);
    expect(once).toContain('uDqsWeight');
    expect(once).toContain('uDqsLegOnly');
    expect(once).toContain('dqsLegBoneMask');
    expect(once).toContain('dqsBlend4');
    expect(once).toContain('dqsTransformPoint');
    expect(once).toContain('dqsTransformNormal');
    expect(once).toContain('#include <skinnormal_vertex>');
    expect(DQS_SKINNING_PARS_GLSL).toContain('dqsMat3ToQuat');
  });

  it('masks leg-only DQS smoothly across knee/shin/ankle/toe while keeping upper-body and hip-crease bones exact LBS', () => {
    // Knee/shin/ankle/toe bones (14, 15, 17, 18, 39, 40) vs upper-body & pelvis/thigh crease (0, 6, 7, 13, 16)
    expect(isLegDqsBone(14)).toBe(true);
    expect(isLegDqsBone(15)).toBe(true);
    expect(isLegDqsBone(17)).toBe(true);
    expect(isLegDqsBone(18)).toBe(true);
    expect(isLegDqsBone(39)).toBe(true);
    expect(isLegDqsBone(40)).toBe(true);
    expect(isLegDqsBone(0)).toBe(false);
    expect(isLegDqsBone(6)).toBe(false);
    expect(isLegDqsBone(7)).toBe(false);
    expect(isLegDqsBone(13)).toBe(false);

    // Upper-body elbow blend & pelvis/thigh crease -> 0% DQS (exact LBS)
    expect(effectiveVertexDqsWeight(1, true, 6, 7, 0, 0, 0.8, 0.2, 0, 0)).toBe(0);
    expect(effectiveVertexDqsWeight(1, true, 0, 13, 0, 0, 0.6, 0.4, 0, 0)).toBe(0);
    // Knee/shin/calf/ankle vertex (kneeW >= 0.35) -> 100% DQS
    expect(effectiveVertexDqsWeight(1, true, 13, 14, 0, 0, 0.5, 0.5, 0, 0)).toBe(1);
    expect(effectiveVertexDqsWeight(1, true, 14, 15, 0, 0, 0.65, 0.35, 0, 0)).toBe(1);
    // Thigh-to-knee transition (kneeW = 0.175 -> smoothstep(0.0, 0.35, 0.175) = 0.5)
    expect(effectiveVertexDqsWeight(1, true, 13, 14, 0, 0, 0.825, 0.175, 0, 0)).toBeCloseTo(0.5, 5);
    // Global override (legOnly = false) -> full 100% everywhere
    expect(effectiveVertexDqsWeight(1, false, 6, 7, 0, 0, 0.8, 0.2, 0, 0)).toBe(1);
  });

  it('maintains parity between attachDqsCpuSkinning, contact-reader, and inspectCrossings across uDqsWeight', () => {
    const prev = getDqsWeight();
    try {
      const geo = new THREE.BufferGeometry();
      geo.setIndex([0, 1, 2]);
      geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.2, 0, 0, 0, 0.2, 0], 3));
      geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0], 4));
      geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute([0.5, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0.5, 0.5, 0, 0], 4));
      const mesh = new THREE.SkinnedMesh(geo, new THREE.MeshBasicMaterial());
      const b0 = new THREE.Bone();
      const b1 = new THREE.Bone();
      mesh.add(b0, b1);
      mesh.bind(new THREE.Skeleton([b0, b1]));
      b1.rotation.z = Math.PI * 0.78;
      mesh.userData.dqsWeight = 1;
      attachDqsCpuSkinning(mesh);
      mesh.updateMatrixWorld(true);

      const reader = createContactReader()(mesh);
      const pMesh = mesh.getVertexPosition(1, new THREE.Vector3());
      const pRead = reader(1, new THREE.Vector3());
      expect(pMesh.distanceTo(pRead) * 1000).toBeLessThan(0.001);
      expect(pMesh.length()).toBeCloseTo(0.2, 5);

      // uDqsWeight = 0 falls back to LBS
      mesh.userData.dqsWeight = 0;
      const pLbs = mesh.getVertexPosition(1, new THREE.Vector3());
      expect(pLbs.length()).toBeLessThan(0.1);

      // Midpoint check at uDqsWeight = 0.5
      mesh.userData.dqsWeight = 0.5;
      const pMid = mesh.getVertexPosition(1, new THREE.Vector3());
      expect(pMid.distanceTo(pLbs.clone().lerp(pMesh, 0.5)) * 1000).toBeLessThan(0.001);
      expect(inspectCrossings(mesh).count).toBe(0);

      geo.dispose();
      mesh.material.dispose();
      mesh.skeleton.dispose();
    } finally {
      setDqsWeight(prev);
    }
  });
});

describe('Phase 6A — Pole-constrained Leg IK & Spine Chain IK', () => {
  it('converges 2-bone plantigrade Leg IK within anatomical ROM and resists inward pole flip', () => {
    const hip = new THREE.Vector3(0.1, 0.9, 0);
    const cases = [
      { name: 'kneel', target: new THREE.Vector3(0.12, 0.06, -0.38), hipY: 0.52 },
      { name: 'squat-deep', target: new THREE.Vector3(0.15, 0.05, 0.04), hipY: 0.44 },
      { name: 'seated', target: new THREE.Vector3(0.13, 0.05, 0.4), hipY: 0.54 },
      { name: 'over-extended', target: new THREE.Vector3(0.1, -0.4, 0), hipY: 0.9 },
      { name: 'over-compressed', target: new THREE.Vector3(0.1, 0.85, 0), hipY: 0.9 },
    ];
    for (const c of cases) {
      hip.y = c.hipY;
      // Intentionally supply an inward (valgus) pole to verify anti-flip correction.
      const res = solveLegIK2Bone({
        side: 'l',
        hipPos: hip,
        ankleTarget: c.target,
        upperLen: 0.42,
        lowerLen: 0.42,
        poleDir: new THREE.Vector3(-0.6, 0, 0.8),
      });
      expect(Number.isFinite(res.kneePos.x)).toBe(true);
      expect(res.kneeFlexRad).toBeGreaterThanOrEqual(DEFAULT_PLANTIGRADE_LIMITS.kneeFlexMinRad - 1e-4);
      expect(res.kneeFlexRad).toBeLessThanOrEqual(DEFAULT_PLANTIGRADE_LIMITS.kneeFlexMaxRad + 1e-4);
      expect(res.kneePos.x).toBeGreaterThan(hip.x - 0.02); // prevented inward midline collapse
      expect(Math.abs(res.kneePos.distanceTo(hip) - 0.42)).toBeLessThan(0.001);
      expect(Math.abs(res.resolvedAnklePos.distanceTo(res.kneePos) - 0.42)).toBeLessThan(0.001);
    }
    expect(legPole('l', 0.2).x).toBeGreaterThan(0);
    expect(legPole('r', 0.2).x).toBeLessThan(0);
  });

  it('converges 3-bone digitigrade Leg IK with elevated posterior hock and preserved segment lengths', () => {
    const hip = new THREE.Vector3(0.1, 0.92, 0);
    const toe = new THREE.Vector3(0.12, 0.02, 0.05);
    const res = solveLegIK3Bone({
      side: 'l',
      hipPos: hip,
      toeTarget: toe,
      femurLen: 0.4,
      tibiaLen: 0.4,
      metatarsalLen: 0.18,
      hockRatio: 0.55,
      springBias: 0.36,
    });
    expect(res.kneePos.z).toBeGreaterThan(hip.z); // knee bends anteriorly
    expect(res.hockPos.z).toBeLessThan(toe.z); // hock bends posteriorly
    expect(res.hockPos.y).toBeGreaterThan(toe.y + 0.08); // hock elevated off ground
    expect(res.kneeFlexRad).toBeGreaterThanOrEqual(DEFAULT_DIGITIGRADE_LIMITS.kneeFlexMinRad - 1e-4);
    expect(res.kneeFlexRad).toBeLessThanOrEqual(DEFAULT_DIGITIGRADE_LIMITS.kneeFlexMaxRad + 1e-4);
    expect(Math.abs(res.kneePos.distanceTo(hip) - 0.4)).toBeLessThan(0.001);
    expect(Math.abs(res.hockPos.distanceTo(res.kneePos) - 0.4)).toBeLessThan(0.001);
    expect(Math.abs(res.resolvedToePos.distanceTo(res.hockPos) - 0.18)).toBeLessThan(0.001);
  });

  it('distributes spine chain pitch/yaw/roll strictly within BONE_ROM_LIMITS', () => {
    const res = solveSpineChainIK({
      targetEuler: new THREE.Euler(1.8, 1.5, 1.2, 'XYZ'),
      pelvisPos: new THREE.Vector3(0, 0.9, 0),
      chestTargetPos: new THREE.Vector3(0.1, 1.24, 0.16),
      spineLen: 0.16,
      chestLen: 0.22,
    });
    expect(res.clamped).toBe(true);
    for (const [name, euler] of [
      ['hips', res.hipsEuler],
      ['spine', res.spineEuler],
      ['chest', res.chestEuler],
    ] as const) {
      const lim = BONE_ROM_LIMITS[name]!;
      expect(euler.x).toBeGreaterThanOrEqual(lim.minX - 1e-6);
      expect(euler.x).toBeLessThanOrEqual(lim.maxX + 1e-6);
      expect(euler.y).toBeGreaterThanOrEqual(lim.minY - 1e-6);
      expect(euler.y).toBeLessThanOrEqual(lim.maxY + 1e-6);
      expect(euler.z).toBeGreaterThanOrEqual(lim.minZ - 1e-6);
      expect(euler.z).toBeLessThanOrEqual(lim.maxZ + 1e-6);
    }
    expect(Number.isFinite(res.residualMm)).toBe(true);
  });
});

describe('Phase 6A — Species Posture Adapter & Deep-Flexion Rig Integration', () => {
  it('covers all 7 body plans with valid stances, ground heights, tail envelopes, and partner offsets', () => {
    const expected: PostureBodyPlanId[] = [
      'plantigrade',
      'digitigrade',
      'quadruped-centaur',
      'serpentine-lamia',
      'arachnid',
      'merfolk-tail',
      'cecaelia-tentacles',
    ];
    const all = listAllSpeciesPostureAdapters();
    expect(all.map((a) => a.bodyPlan)).toEqual(expected);

    for (const adapter of all) {
      expect(adapter.validRestStances.length).toBeGreaterThan(0);
      expect(adapter.escalationLadder.length).toBeGreaterThan(0);
      expect(adapter.groundHeightRangeM.min).toBeLessThanOrEqual(adapter.groundHeightRangeM.rest);
      expect(adapter.groundHeightRangeM.rest).toBeLessThanOrEqual(adapter.groundHeightRangeM.max);
      expect(adapter.preferredPartnerOffsetM.front).toBeGreaterThan(0.3);
      expect(adapter.tailAvoidanceEnvelope.rearRadiusM).toBeGreaterThan(0);
      const targets = computeLegRestTargets(adapter, 'kneel', 0.1, 0.82, 1);
      expect(targets.hipHeightM).toBeGreaterThanOrEqual(adapter.groundHeightRangeM.min - 1e-5);
      expect(targets.hipHeightM).toBeLessThanOrEqual(adapter.groundHeightRangeM.max + 1e-5);
    }

    expect(resolveValidStance(getSpeciesPostureAdapter('serpentine'), 'kneel')).toBe('coil-elevate');
    expect(resolveValidStance(getSpeciesPostureAdapter('aquatic-fin'), 'kneel')).toBe('sit');
    expect(getSpeciesPostureAdapter('digitigrade').legIkMode).toBe('3bone-digitigrade');
    expect(getSpeciesPostureAdapter('biped').legIkMode).toBe('2bone');
  });

  it('keeps deep-flexion biped and digitigrade poses finite, outward-aligned, and DQS/CPU synced (< 0.1 mm)', () => {
    const render = resolveArtStyle('semi-realistic-anime').render;
    const prev = getDqsWeight();
    setDqsWeight(1);
    try {
      const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({}, { age: 28 }), render);
      try {
        const torso = rig.root.getObjectByName('torso_skin') as THREE.SkinnedMesh;
        const read = createContactReader();
        const checkState = (label: string) => {
          rig.root.updateMatrixWorld(true);
          const lKnee = rig.root.getObjectByName('lShin')!.getWorldPosition(new THREE.Vector3());
          const rKnee = rig.root.getObjectByName('rShin')!.getWorldPosition(new THREE.Vector3());
          expect(lKnee.x, `${label} outward knee`).toBeGreaterThan(rKnee.x + 0.08);
          const sample = read(torso);
          const pA = new THREE.Vector3();
          const pB = new THREE.Vector3();
          for (let i = 0; i < 60; i++) {
            const vi = Math.min(torso.geometry.attributes.position!.count - 1, i * 37);
            torso.getVertexPosition(vi, pA);
            sample(vi, pB);
            expect(Number.isFinite(pA.x)).toBe(true);
            expect(pA.distanceTo(pB) * 1000, `${label} reader parity`).toBeLessThan(0.1);
          }
        };

        for (const loop of ['kneeling', 'kneeling-spread', 'all-fours'] as const) {
          rig.setAnimationState!({ bodyLoop: loop });
          rig.update(0, 0);
          checkState(loop);
        }
        for (const poseKey of ['squat-deep', 'sit-couch-relax'] as const) {
          rig.applyPose(BUILTIN_POSES[poseKey]!);
          rig.update(0, 0);
          checkState(poseKey);
        }
      } finally {
        rig.dispose();
      }

      for (const speciesModel of ['dragonkin', 'lizardfolk-reptilian', 'anthro-equine'] as const) {
        const digRig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ speciesModel }, { age: 28 }), render);
        try {
          digRig.setAnimationState!({ bodyLoop: 'idle' });
          digRig.update(0, 0);
          digRig.root.updateMatrixWorld(true);
          const lKnee = digRig.root.getObjectByName('lShin')!.getWorldPosition(new THREE.Vector3());
          const rKnee = digRig.root.getObjectByName('rShin')!.getWorldPosition(new THREE.Vector3());
          const lHock = digRig.root.getObjectByName('lFoot')!.getWorldPosition(new THREE.Vector3());
          expect(lKnee.x, speciesModel).toBeGreaterThan(rKnee.x + 0.08);
          expect(lHock.z, `${speciesModel} hock posterior`).toBeLessThan(lKnee.z);
        } finally {
          digRig.dispose();
        }
      }
    } finally {
      setDqsWeight(prev);
    }
  });
});
