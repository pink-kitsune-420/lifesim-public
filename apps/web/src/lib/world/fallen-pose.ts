import type { JointWorldMap } from '../rig3d/rig3d-types';

/** Flat on their back where they fell, one arm flung out: feet toward +Z of the body, in metres above the ground. */
export const FALLEN_JOINTS = (() => {
  const at = (x: number, y: number, z: number) => ({ x, y, z });
  const face = (x: number, y: number, z: number) => at(x + 0.02, y, z);
  return {
    neck: at(0, 0.13, -0.42),
    head: at(0.02, 0.12, -0.57),
    nose: face(0, 0.215, -0.58),
    lEye: face(0.036, 0.2, -0.6),
    rEye: face(-0.036, 0.2, -0.6),
    lEar: face(0.075, 0.12, -0.59),
    rEar: face(-0.075, 0.12, -0.59),
    lShoulder: at(0.148, 0.12, -0.38),
    rShoulder: at(-0.148, 0.12, -0.38),
    lElbow: at(0.36, 0.06, -0.24),
    lWrist: at(0.42, 0.05, -0.01),
    rElbow: at(-0.4, 0.06, -0.47),
    rWrist: at(-0.55, 0.05, -0.66),
    lHip: at(0.094, 0.12, 0.06),
    rHip: at(-0.094, 0.12, 0.06),
    lKnee: at(0.16, 0.17, 0.47),
    lAnkle: at(0.17, 0.07, 0.88),
    rKnee: at(-0.2, 0.3, 0.42),
    rAnkle: at(-0.22, 0.07, 0.76),
  } as unknown as JointWorldMap;
})();

/** In flat views they lie more or less across the screen: end on, nobody could tell what it was. */
export const lyingYawDeg = (yawDeg: number): number => (Math.sin((yawDeg * Math.PI) / 180) >= 0 ? 78 : -78);
