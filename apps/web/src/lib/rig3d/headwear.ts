import * as T from 'three';
import { sampleHeadwear, samplePlacement, type HeadwearProfile } from '@lifesim/bundled';
import { createGarmentHandling } from './garment-handling';

type Skull = { origin: T.Vector3; headH: number; headRx: number; headRz: number };

// A single open knitted shell. The rolled cuff, contrasting piping and
// gathered crown are rings in the same surface, with a continuous rib.
export function knitMesh(profile: HeadwearProfile) {
  const rings = [
    [0.93, 0.035, 0],
    [0.98, 0, 0],
    [1.03, 0.018, 0],
    [1.05, 0.065, 0],
    [1.05, 0.09, 1],
    [1.05, 0.13, 1],
    [1.05, 0.145, 0],
    [1.05, 0.23, 0],
    [1.05, 0.245, 1],
    [1.05, 0.26, 1],
    [1.04, 0.275, 0],
    [1.02, 0.298, 0],
    [0.97, 0.305, 0],
    [0.99, 0.38, 0],
    [0.99, 0.47, 0],
    [0.96, 0.58, 0],
    [0.91, 0.69, 0],
    [0.83, 0.79, 0],
    [0.68, 0.88, 0],
    [0.47, 0.95, 0],
    [0.24, 0.987, 0],
    [0, 1, 0],
  ] as const;
  const geo = new T.LatheGeometry(
    rings.map(([r, y]) => new T.Vector2(r, y)),
    96,
  );
  const pos = geo.getAttribute('position');
  const wool = new T.Color(profile.color),
    trim = new T.Color(profile.trim),
    colors = [];
  for (let i = 0; i < pos.count; i++) {
    const [r, y, accent] = rings[i % rings.length]!;
    const a = (Math.floor(i / rings.length) * Math.PI) / 48;
    const rib = Math.cos(24 * a);
    const radius = r * (1 + rib * (y < 0.31 ? 0.011 : 0.005) + 0.025 * Math.cos(8 * a) * y * y);
    pos.setXYZ(i, Math.sin(a) * radius, y, Math.cos(a) * radius);
    const tint = accent ? trim : wool;
    const shade = 0.93 + 0.07 * rib;
    colors.push(tint.r * shade, tint.g * shade, tint.b * shade);
  }
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mesh = new T.Mesh(geo, new T.MeshStandardMaterial({ side: T.DoubleSide, vertexColors: true, roughness: 0.96 }));
  mesh.name = 'worn_headwear';
  return mesh;
}

export function fittedHeadwear(head: T.Bone, skull: Skull, profile: HeadwearProfile) {
  const hat = knitMesh(profile);
  hat.position.copy(skull.origin);
  hat.position.y += skull.headH * 0.637;
  hat.scale.set(skull.headRx * 1.23 + 0.009, skull.headH * 0.535 * profile.crown, skull.headRz * 1.18 + 0.009);
  head.add(hat);
  return hat;
}

export function createHeadwearDressing(root: T.Group, bones: T.Bone[], rest: T.Vector3[], skull: Skull, profile: HeadwearProfile, stowed: boolean) {
  const head = bones[4]!;
  const worn = fittedHeadwear(head, skull, profile);
  const cloth = worn.clone();
  cloth.name = 'headwear_in_motion';
  cloth.visible = false;
  root.add(cloth);
  const held = new T.Vector3(),
    other = new T.Vector3(),
    tilt = new T.Quaternion(),
    upright = new T.Quaternion();
  const radius = worn.scale.x * profile.grip;
  const high = (s: ReturnType<typeof sampleHeadwear>, sign: number) => {
    const rim = worn.position.clone();
    rim.x += sign * radius;
    rim.y += profile.lift * s.lift + (sign === 0 ? 0 : 0.018);
    rim.z += s.forward * (worn.scale.z + 0.16);
    return head.localToWorld(rim);
  };
  const target = (s: ReturnType<typeof sampleHeadwear>, sign: number) =>
    high(s, sign).lerp(bones[2]!.localToWorld(new T.Vector3(sign * radius, -0.12, 0.27)), s.carry);
  return createGarmentHandling(root, rest, stowed, {
    cloth,
    label: 'headwear surface',
    seconds: profile.seconds,
    contactWidth: radius,
    contactHeight: 0.048,
    phase: (t, reverse) => sampleHeadwear(t, reverse).phase,
    targets(t) {
      const s = sampleHeadwear(t);
      return { left: target(s, 1), right: target(s, -1), grip: s.grip };
    },
    visible(show) {
      worn.visible = show;
    },
    render(t, height) {
      const s = sampleHeadwear(t);
      worn.visible = s.lift === 0;
      cloth.visible = !worn.visible;
      if (!cloth.visible) return;
      const support = height !== undefined && t > 1 ? samplePlacement(2 * (t - 1), height) : undefined;
      const fold = support?.fold ?? s.drop;
      bones[8]!.getWorldPosition(held);
      bones[12]!.getWorldPosition(other);
      held.lerp(other, 0.5);
      held.y -= 0.018;
      root.worldToLocal(cloth.position.copy(high(s, 0)).lerp(held, s.carry));
      root.getWorldQuaternion(tilt).invert();
      cloth.quaternion.copy(tilt).multiply(head.getWorldQuaternion(tilt)).slerp(upright, s.forward);
      cloth.scale.copy(worn.scale);
      cloth.scale.y *= T.MathUtils.lerp(1 - 0.24 * s.carry, profile.fold, fold);
      cloth.scale.z *= 1 - 0.16 * s.carry;
      if (fold) {
        other.set(support ? 0 : 0.32, (height ?? 0) + 0.003, support?.depth ?? 0.23);
        cloth.position.lerp(other, fold);
        if (height && cloth.position.z > 0.4) cloth.position.y = Math.max(height + 0.003, cloth.position.y);
      }
    },
    dispose() {
      worn.removeFromParent();
      cloth.removeFromParent();
      worn.geometry.dispose();
      worn.material.dispose();
    },
  });
}
