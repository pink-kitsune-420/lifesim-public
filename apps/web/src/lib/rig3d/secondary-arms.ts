import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildLoft } from './loft';

// Model in joint space. Each section reaches the actual child pivot, including
// its forward and lateral offsets. Rounded ends overlap through flexion.
export function secondaryArmGeometry(
  segment: 'upper' | 'fore' | 'hand',
  bone: THREE.Bone,
  sign: number,
  width: number,
  height: number,
  skin: THREE.Color,
) {
  const pigment = (_t: number, _u: number, out: THREE.Color) => out.copy(skin);
  if (segment !== 'hand') {
    const end = bone.children.find((c) => c instanceof THREE.Bone)!.position;
    const upper = segment === 'upper';
    return buildLoft(
      16,
      16,
      (t, u) => {
        const angle = 2 * Math.PI * u;
        const radial = Math.sin(Math.PI * t) ** 0.36;
        const start = upper ? 0.034 : 0.022,
          finish = upper ? 0.021 : 0.015;
        const q = THREE.MathUtils.smoothstep(t, 0.11, 0.9);
        const r = width * radial * (THREE.MathUtils.lerp(start, finish, q) + 0.005 * Math.exp(-(((t - 0.35) / 0.19) ** 2)));
        const y = THREE.MathUtils.lerp(start, -finish, t) * height;
        return [end.x * t + Math.cos(angle) * r, end.y * t + y, end.z * t + Math.sin(angle) * r * 1.05];
      },
      pigment,
    );
  }
  // One draw for the palm, thumb and four relaxed digits. These follow the
  // secondary wrist only. They supply no independent grasp or permission.
  const palm = buildLoft(
    12,
    16,
    (t, u) => {
      const r = Math.sin(Math.PI * t) ** 0.4,
        angle = u * 2 * Math.PI;
      return [width * r * (0.016 + 0.013 * t) * Math.cos(angle), height * (0.012 - 0.082 * t), width * (0.014 * r * Math.sin(angle) + 0.009 * t)];
    },
    pigment,
  );
  const parts = [palm];
  for (let i = -1; i < 4; i++) {
    const thumb = i < 0;
    const length = thumb ? 0.047 : [0.056, 0.062, 0.057, 0.046][i]!;
    parts.push(
      buildLoft(
        9,
        8,
        (t, u) => {
          const r = (thumb ? 0.008 : 0.006) * Math.sin(t * Math.PI) ** 0.32 * (1.08 - 0.25 * t);
          const side = thumb ? -0.014 - 0.022 * t : (i - 1.5) * (0.0105 + 0.0018 * t);
          const curl = thumb ? 0.003 + 0.026 * t : 0.007 + 0.019 * t * t;
          return [
            width * (sign * side + r * Math.cos(u * Math.PI * 2)),
            height * ((thumb ? -0.021 : -0.054) - length * t),
            width * (curl + r * Math.sin(u * Math.PI * 2)),
          ];
        },
        pigment,
      ),
    );
  }
  const merged = mergeGeometries(parts)!;
  for (const part of parts) part.dispose();
  return merged;
}

export function animateSecondaryArm(bone: THREE.Bone, role: string, index: number, sign: number, time: number, drive: number) {
  const row = index - 2;
  const phase = time * 2.4 + row * 1.4 + sign * 1.1;
  const wave = Math.sin(phase);
  if (role === 'extraArmUpper') {
    const spread = 0.63 - 0.24 * row + 0.045 * Math.sin(time * 1.9 + sign) + drive * (0.27 + 0.17 * wave);
    bone.rotation.set(-0.35 - 0.24 * row - drive * (0.19 + 0.13 * Math.cos(phase)), sign * 0.11, sign * spread);
  } else if (role === 'extraArmFore') {
    bone.rotation.x = -0.59 + 0.055 * Math.sin(time * 2.2) - drive * (0.31 + 0.28 * Math.cos(phase - 0.55));
  } else {
    bone.rotation.set(0.14 + drive * 0.18 * wave, sign * (0.37 + drive * 0.25), -sign * 0.07);
  }
}
