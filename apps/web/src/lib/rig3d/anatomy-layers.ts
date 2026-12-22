import { hasHand, limbChoice, residualFraction } from './mobility';
import type { CharacterOptions } from '@lifesim/bundled';
import { pelvicGirdle } from './pelvic-girdle';
import { fingertip } from './finger-pad';
import type { BoneMaterial, BoneMaterials, BoneRegion } from '@lifesim/bundled';
import * as THREE from 'three';

export type AnatomyLayer = 'skeleton' | 'musculature' | 'circulation';
type Bones = Record<string, THREE.Bone | undefined>;
type Anchor = { bone: THREE.Bone; point: THREE.Vector3; local: THREE.Vector3 };
const finishes = {
  bone: { tint: 0xe9dbb9, roughness: 0.72, metalness: 0 },
  titanium: { tint: 0x8394ac, roughness: 0.36, metalness: 0.63 },
  steel: { tint: 0xc1d6e5, roughness: 0.18, metalness: 0.81 },
  bronze: { tint: 0xbc6b3f, roughness: 0.34, metalness: 0.53 },
  gold: { tint: 0xeeb043, roughness: 0.25, metalness: 0.58 },
  ceramic: { tint: 0xc8f5ff, roughness: 0.2, metalness: 0.07 },
  carbon: { tint: 0x303846, roughness: 0.47, metalness: 0.18 },
} satisfies Record<BoneMaterial, { tint: number; roughness: number; metalness: number }>;
type Segment = { region: BoneRegion; a: Anchor; b: Anchor; width: number; depth: number; color: number };

// Diagnostic volumes in the live skeleton's coordinate system. Cache
// endpoints and batch by tissue, with no work for inactive layers.
export function createAnatomyLayer(
  kind: AnatomyLayer,
  root: THREE.Object3D,
  bones: Bones,
  xz: number,
  sy: number,
  biped: boolean,
  link: 'left' | 'right' | 'attached' = 'attached',
  replacements: BoneMaterials & CharacterOptions = {},
) {
  const parts: Segment[] = [];
  const anchors = new Map<string, Anchor>();
  function at(name: string, x = 0, y = 0, z = 0) {
    const key = [name, x, y, z].join('/');
    const bone = bones[name];
    if (!bone) return undefined;
    let a = anchors.get(key);
    if (!a) {
      a = { bone, local: new THREE.Vector3(x * xz, y * sy, z * xz).multiplyScalar(0.001), point: new THREE.Vector3() };
      anchors.set(key, a);
    }
    return a;
  }
  type Node = ReturnType<typeof at>;
  const ivory = 0xe9dbb9,
    red = 0xc85b55,
    deep = 0x9b343f,
    artery = 0xfd4d4d,
    vein = 0x478eff;
  let region: BoneRegion = 'boneSpine';
  function finish(key: BoneRegion): BoneMaterial {
    if (kind !== 'skeleton') return 'bone';
    const chosen = replacements[key];
    const value = !chosen || chosen === 'inherit' ? replacements.boneMaterial : chosen;
    return value && Object.hasOwn(finishes, value) ? value : 'bone';
  }
  function span(a: Node, b: Node, w: number, color = ivory, d = w) {
    if (a && b) parts.push({ region, a, b, width: w * 0.001 * xz, depth: d * 0.001 * xz, color });
  }
  function line(points: Node[], w: number, color = ivory) {
    for (let i = 1; i < points.length; i++) span(points[i - 1], points[i], w, color);
  }
  const chest = (x = 0, y = 0, z = 0) => at('chest', x, y, z);
  const hips = (x = 0, y = 0, z = 0) => at('hips', x, y, z);
  const spine = (x = 0, y = 0, z = 0) => at('spine', x, y, z);
  if (kind === 'skeleton') {
    // Start the lumbar column within the sacrum when the pelvis is present.
    const base = biped && bones.lThigh && bones.rThigh ? hips(0, 43, -34) : hips(0, 0, -24);
    line([base, spine(0, 0, -12), chest(0, 0, 14), chest(0, 144, 22), at('neck'), at('head')], 13);
    region = 'boneChest';
    span(chest(0, 123, 83), chest(0, -51, 122), 12, ivory, 6);
    region = 'boneSpine';
    for (let i = 0; i < 12; i++) {
      const a = 114 - i * 20;
      span(chest(0, a, 16), chest(0, a - 17, 16), 17, 0xd9c59e, 14);
    }
  }
  if (kind === 'musculature') {
    for (const sign of [-1, 1])
      for (let k = 0; k < 4; k++) {
        const x = sign * 27;
        span(spine(x, 176 - 62 * k, 117), spine(x, 96 - 62 * k, 117), 27, red, 10);
      }
  }
  for (const [prefix, s] of [
    ['l', 1],
    ['r', -1],
  ] as const) {
    const limb = (name: string, x = 0, y = 0, z = 0) => at(prefix + name, s * x, y, z);
    const side = prefix === 'l' ? 'left' : 'right';
    const fullArm = hasHand(replacements, side);
    const fullLeg = limbChoice(replacements, side, false) !== 'residual';
    // Retain the proximal part of the segment inside its liner. The end
    // belongs to the forearm or shin, independent of phantom wrist/foot roll.
    const endAt = (arm: boolean, x = 0, y = 0, z = 0) => {
      const child = arm ? 'Hand' : 'Foot';
      if (arm ? fullArm : fullLeg) return limb(child, x, y, z);
      const offset = bones[prefix + child]?.position;
      if (!offset) return undefined;
      return limb(
        arm ? 'Forearm' : 'Shin',
        x + (s * residualFraction * offset.x * 1000) / xz,
        (residualFraction * offset.y * 1000) / sy,
        z + (residualFraction * offset.z * 1000) / xz,
      );
    };
    const shoulder = limb('UpperArm'),
      elbow = limb('Forearm'),
      wrist = limb('Hand');
    const hip = limb('Thigh'),
      knee = limb('Shin'),
      ankle = limb('Foot');
    if (kind === 'skeleton') {
      region = 'boneJaw';
      line([at('head', s * 48, 8, 30), at('head', s * 45, -39, 43), at('head', s * 22, -55, 68), at('head', 0, -55, 75)], 9);
      region = 'boneSkull';
      span(at('head', s * 36, -12, 72), at('head', s * 12, -23, 75), 9);
      region = prefix === 'l' ? 'boneLShoulder' : 'boneRShoulder';
      span(limb('Shoulder', 54, 2, -28), chest(s * 73, -26, 11), 21, ivory, 6);
      line([chest(s * 6, 122, 83), limb('Shoulder', 65, 2, 38), shoulder], 8);
      region = prefix === 'l' ? 'boneLHumerus' : 'boneRHumerus';
      span(limb('UpperArm', 0, 12), limb('UpperArm', 0, -14), 14);
      region = prefix === 'l' ? 'boneLUlna' : 'boneRUlna';
      span(limb('Forearm', 0, 10), limb('Forearm', 0, -9), 11);
      region = prefix === 'l' ? 'boneLHand' : 'boneRHand';
      if (fullArm) span(limb('Hand', 0, 8), limb('Hand', 0, -9), 12);
      region = prefix === 'l' ? 'boneLHumerus' : 'boneRHumerus';
      const hanging = link === (prefix === 'l' ? 'left' : 'right');
      const upper = bones[prefix + 'UpperArm'];
      const forearm = bones[prefix + 'Forearm'];
      if (hanging && upper && forearm) {
        const joint = { bone: upper, local: forearm.position.clone(), point: new THREE.Vector3() };
        anchors.set('elbow', joint);
        span(shoulder, joint, 12);
      } else span(shoulder, elbow, 12);
      for (const j of [-1, 1]) {
        region = prefix === 'l' ? (j > 0 ? 'boneLRadius' : 'boneLUlna') : j > 0 ? 'boneRRadius' : 'boneRUlna';
        span(limb('Forearm', j * 6, 0, 0), endAt(true, j * 9, 0, 0), 6);
      }
      region = prefix === 'l' ? 'boneLHand' : 'boneRHand';
      if (fullArm)
        for (const finger of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) {
          const end = limb(finger + '2');
          line([wrist, limb(finger + '1'), end], 3.7);
          // The distal joint rotates the final link. Match the articulated
          // hand's bind-space endpoint even when the skin is absent.
          if (end) {
            const tip = {
              bone: end.bone,
              local: fingertip(end.bone, root.getObjectByName('torso_skin') as THREE.SkinnedMesh | undefined),
              point: new THREE.Vector3(),
            };
            anchors.set(prefix + finger + 'Tip', tip);
            span(end, tip, 3.1);
          }
        }
      region = 'boneChest';
      for (let j = 0; j < 12; j++) {
        const a = 119 - j * 19;
        const width = s * (88 + 42 * Math.sin((Math.PI * j) / 13));
        const rib: Node[] = [];
        const reach = j < 10 ? Math.PI : Math.PI * (0.72 - 0.14 * (j - 10));
        for (let k = 0; k <= 10; k++) {
          const angle = (reach * k) / 10;
          const t = (1 - Math.cos(angle)) * 0.5;
          const y = THREE.MathUtils.lerp(a, Math.max(-48, a - 28), t) - 9 * Math.sin(angle);
          const z = THREE.MathUtils.lerp(16, 86 + Math.min(j, 7) * 5, t);
          rib.push(chest(width * Math.sin(angle), y, z));
        }
        line(rib, 4.3);
      }
      if (biped) {
        region = 'bonePelvis';
        // Short links reinforce the socket, seat and medial junction.
        // The lower ring itself is a continuous hip-local surface.
        const pivot = bones[prefix + 'Thigh']?.position;
        if (pivot) {
          const x = (pivot.x * 1000) / xz,
            y = (pivot.y * 1000) / sy,
            z = (pivot.z * 1000) / xz;
          span(hips(x * 0.78, y + 10, z - 3), hips(x * 0.95, y - 16, z), 21, ivory, 20);
          span(hips(x * 0.87, y - 17, z - 9), hips(x * 0.69, y - 48, z - 9), 14, ivory, 16);
          span(hips(x * 0.69, y - 48, z - 9), hips(x * 0.48, y - 59, z + 5), 12, ivory, 13);
          span(hips(x * 0.14, y - 43, z + 61), hips(0, -36, 55), 10, ivory, 12);
        }
        region = prefix === 'l' ? 'boneLFemur' : 'boneRFemur';
        // The neck and shaft rotate together in thigh space. Preserve the
        // hip centre and the knee hinge while clearing the lower pelvic ring.
        const proximal = limb('Thigh', 27, -21);
        span(hip, proximal, 15);
        span(proximal, knee, 17);
        region = prefix === 'l' ? 'boneLTibia' : 'boneRTibia';
        span(knee, endAt(false), 13);
        region = prefix === 'l' ? 'boneLFibula' : 'boneRFibula';
        span(limb('Shin', 20), endAt(false, 16), 6);
        region = prefix === 'l' ? 'boneLTibia' : 'boneRTibia';
        span(limb('Shin', 0, 12, 12), limb('Shin', 0, -14, 12), 17, ivory, 11);
        if (!fullLeg) continue;
        region = prefix === 'l' ? 'boneLFoot' : 'boneRFoot';
        span(limb('Foot', 0, 10), limb('Foot', 0, -22, -17), 16);
        const arch = limb('Foot', 0, -16, 27);
        span(ankle, arch, 16);
        for (let toe = 0; toe < 5; toe++) {
          const x = (toe - 2) * 13;
          const joint = limb('Toe', x, 5, -18 - toe * 3);
          span(arch, joint, 5.8);
          span(joint, limb('Toe', x * 1.16, 1, 14 - toe * 4), toe ? 5 : 7);
        }
      }
    } else if (kind === 'musculature') {
      // Offset attachments follow the origin and insertion bones independently.
      for (let j = 0; j < 6; j++)
        span(chest(s * 6, 92 - j * 24, 122 + j * 6), limb('UpperArm', -16, -28, 36 - j * 4), 24, j % 2 ? 0xb95148 : red, 14);
      span(at('head', s * 46, 2, 21), chest(s * 16, 124, 120), 11, red);
      span(spine(s * 29, 188, -8), hips(s * 30, 38, -32), 19, deep);
      if (fullArm) span(limb('Hand', 2, 1, 0), limb('Middle1'), 17, red, 9);
      span(at('neck', s * 12, 8, -18), limb('UpperArm', -18, 9, -25), 26, deep, 16);
      span(limb('Shoulder', 105, 15, 3), limb('UpperArm', 28, -104, 4), 35, red);
      span(limb('UpperArm', -10, -9, 25), limb('Forearm', -4, -10, 20), 25, red);
      span(limb('UpperArm', -4, -10, -21), limb('Forearm', 0, 0, -19), 28, deep);
      span(limb('Forearm', 3, 0, 12), endAt(true, 0, 10, 9), 20, red);
      span(limb('Forearm', -5, 0, -15), endAt(true, 0, 14, -9), 21, deep);
      span(chest(s * 112, -22, 89), hips(s * 76, 56, 67), 35, deep, 19);
      span(limb('UpperArm', -33, 0, -34), spine(s * 37, 20, -21), 45, deep, 16);
      if (biped) {
        span(hips(s * 19, -8, 27), limb('Shin', -13, 100, -5), 32, deep, 19);
        span(limb('Thigh', 32, 2, 9), limb('Shin', 18, 8, 14), 33, red);
        span(hips(s * 67, 60, -48), limb('Thigh', 4, -62, -49), 57, red, 38);
        span(limb('Thigh', 0, 6, 41), limb('Shin', 0, 12, 29), 43, red, 31);
        span(limb('Thigh', -29, -11, 18), limb('Shin', -12, 8, 15), 31, deep);
        span(limb('Thigh', 8, -5, -39), limb('Shin', 5, -4, -19), 37, deep);
        span(limb('Shin', 1, -15, 19), endAt(false, 0, 12, 8), 23, red, 14);
        for (const j of [-1, 1]) span(limb('Shin', j * 12, -12, -29), endAt(false, j * 4, 63, -18), 22, j < 0 ? red : deep);
      }
    } else {
      for (const [offset, tint] of [
        [-7, artery],
        [7, vein],
      ] as const) {
        const pump = chest(9 + offset, 48, 105),
          arch = chest(offset, 106, 92);
        if (s === 1) line([arch, pump, chest(offset, -25, 75), spine(offset, 0, 52), hips(offset, 45, 32)], 6, tint);
        line([arch, chest(s * 31 + offset, 134, 83), at('neck', s * 25 + offset, 0, 12), at('head', s * 29 + offset, -13, 14)], 3.7, tint);
        line(
          [
            arch,
            limb('Shoulder', 63 + offset, 0, 16),
            limb('UpperArm', -12 + offset, 0, 3),
            limb('Forearm', -6 + offset, 0, 8),
            endAt(true, offset, 0, 4),
          ],
          3.4,
          tint,
        );
        if (fullArm)
          for (const finger of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'])
            line([limb('Hand', offset, 0, 4), limb(finger + '1', offset * 0.23), limb(finger + '2', offset * 0.23)], 1.45, tint);
        line([pump, chest(s * 55 + offset, 59, 53), chest(s * 73 + offset, 107, 64)], 4, tint);
        line([spine(offset, 0, 52), spine(s * 50 + offset, 35, 49)], 3.7, tint);
        if (biped)
          line(
            [
              hips(offset, 45, 32),
              limb('Thigh', -27 + offset, 0, 20),
              limb('Shin', -10 + offset, 0, -7),
              endAt(false, offset, 0, 8),
              fullLeg ? limb('Toe', offset, 0, 4) : undefined,
            ],
            4,
            tint,
          );
      }
    }
  }
  const profile =
    kind === 'musculature'
      ? [0.02, 0.58, 0.85, 0.98, 1, 0.96, 0.8, 0.46, 0.02]
      : kind === 'skeleton'
        ? [0, 1.1, 1.19, 0.94, 0.89, 0.94, 1.19, 1.1, 0]
        : [1, 1];
  const shape = new THREE.LatheGeometry(
    profile.map(
      (r, i) =>
        new THREE.Vector2(r, (kind === 'skeleton' ? [0, 0.018, 0.064, 0.16, 0.5, 0.84, 0.936, 0.982, 1][i]! : i / (profile.length - 1)) - 0.5),
    ),
    kind === 'circulation' ? 7 : 9,
  );
  if (kind === 'skeleton') {
    // Each zero-radius end ring needs one fan triangle per sector.
    // Keep the original attributes, UV seam and winding of the other faces.
    const index = shape.index!;
    const position = shape.getAttribute('position');
    const kept: number[] = [];
    const a = new THREE.Vector3(),
      b = new THREE.Vector3(),
      c = new THREE.Vector3();
    for (let i = 0; i < index.count; i += 3) {
      const x = index.getX(i),
        y = index.getX(i + 1),
        z = index.getX(i + 2);
      a.fromBufferAttribute(position, x);
      b.fromBufferAttribute(position, y);
      c.fromBufferAttribute(position, z);
      if (!a.equals(b) && !b.equals(c) && !c.equals(a)) kept.push(x, y, z);
    }
    shape.setIndex(kept);
  }
  // Batch by finish. No extra vertex attributes or per-frame material work.
  const groups = new Map<BoneMaterial, number[]>();
  parts.forEach((p, i) => {
    const id = finish(p.region);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push(i);
  });
  const batches = Array.from(groups, ([id, indices], index) => {
    const { tint, metalness, roughness } = finishes[id];
    const material = new THREE.MeshStandardMaterial({ metalness, roughness, side: THREE.DoubleSide });
    material.userData.inspectionRole = 'organ';
    material.name = 'study_' + id;
    const mesh = new THREE.InstancedMesh(shape, material, indices.length);
    mesh.name = 'anatomy_' + kind + (index ? '_' + id : '');
    mesh.userData.inspectionRole = 'organ';
    mesh.userData.regions = Array.from(new Set(indices.map((i) => parts[i]!.region)));
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    indices.forEach((i, k) => mesh.setColorAt(k, new THREE.Color(id === 'bone' ? parts[i]!.color : tint)));
    root.add(mesh);
    return { mesh, indices };
  });
  let pelvis: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | undefined;
  if (kind === 'skeleton' && biped && bones.hips && bones.lThigh && bones.rThigh) {
    const id = finish('bonePelvis');
    const { tint, metalness, roughness } = finishes[id];
    const geometry = pelvicGirdle(bones.lThigh.position, bones.rThigh.position, xz, sy);
    const material = new THREE.MeshStandardMaterial({ color: tint, metalness, roughness });
    material.name = 'study_' + id;
    material.userData.inspectionRole = 'organ';
    pelvis = new THREE.Mesh(geometry, material);
    pelvis.name = 'pelvic_girdle';
    pelvis.userData.inspectionRole = 'organ';
    bones.hips.add(pelvis);
  }
  let skull: THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial> | undefined;
  if (kind === 'skeleton' && bones.head) {
    const geo = new THREE.SphereGeometry(1, 44, 34);
    const pos = geo.getAttribute('position');
    const colors = new Float32Array(pos.count * 3);
    const skullId = finish('boneSkull');
    const cranial = finishes[skullId];
    const pigment = new THREE.Color(cranial.tint);
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const x = pos.getX(i) * (0.9 + 0.1 * THREE.MathUtils.smoothstep(y, -0.65, 0.3));
      const sockets = Math.exp(-(((Math.abs(x) - 0.42) / 0.225) ** 2 + ((y + 0.36) / 0.21) ** 2));
      const nose = Math.exp(-((x / 0.115) ** 2 + ((y + 0.66) / 0.2) ** 2));
      const hollow = Math.min(1, (sockets + nose) * THREE.MathUtils.smoothstep(z, 0, 0.5));
      pos.setXYZ(i, x * 0.074 * xz, (y * 0.086 + 0.051) * sy, (z * 0.092 - 0.006 - hollow * 0.025) * xz);
      pigment
        .setHex(cranial.tint)
        .multiplyScalar(1 - 0.97 * Math.sqrt(hollow))
        .toArray(colors, 3 * i);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      roughness: skullId === 'bone' ? 0.8 : cranial.roughness,
      metalness: cranial.metalness,
      vertexColors: true,
    });
    mat.userData.inspectionRole = 'organ';
    mat.name = 'study_' + skullId;
    skull = new THREE.Mesh(geo, mat);
    skull.name = 'cranial_vault';
    (bones.head.getObjectByName('species_head_skeleton') ?? bones.head).add(skull);
  }
  const inv = new THREE.Matrix4(),
    mat = new THREE.Matrix4(),
    delta = new THREE.Vector3(),
    center = new THREE.Vector3(),
    q = new THREE.Quaternion(),
    size = new THREE.Vector3(),
    up = new THREE.Vector3(0, 1, 0);
  function update(pulse: number) {
    root.updateWorldMatrix(true, false);
    inv.copy(root.matrixWorld).invert();
    for (const a of anchors.values()) a.point.copy(a.local).applyMatrix4(a.bone.matrixWorld).applyMatrix4(inv);
    for (const { mesh, indices } of batches) {
      for (let i = 0; i < indices.length; i++) {
        const p = parts[indices[i]!]!;
        delta.subVectors(p.b.point, p.a.point);
        const length = delta.length();
        q.setFromUnitVectors(up, delta.normalize());
        const swell = p.color === artery ? 1 + 0.055 * pulse : 1;
        center.lerpVectors(p.a.point, p.b.point, 0.5);
        size.set(p.width * swell, length + Math.min(length * 0.05, p.width * 0.7), p.depth * swell);
        mesh.setMatrixAt(i, mat.compose(center, q, size));
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  return {
    mesh: batches[0]?.mesh,
    // Project the same lathed links used by the skeleton renderer onto
    // a proposed contact normal. Work in wrist space before arm IK.
    handSurface(hand: THREE.Bone, normal: THREE.Vector3) {
      hand.updateWorldMatrix(true, true);
      const inverse = hand.matrixWorld.clone().invert();
      const region = hand.name === 'lHand' ? 'boneLHand' : 'boneRHand';
      let front = -Infinity;
      for (const part of parts) {
        if (part.region !== region) continue;
        const a = part.a.local.clone().applyMatrix4(part.a.bone.matrixWorld).applyMatrix4(inverse);
        const b = part.b.local.clone().applyMatrix4(part.b.bone.matrixWorld).applyMatrix4(inverse);
        const direction = b.clone().sub(a);
        const len = direction.length();
        if (len < 1e-7) continue;
        const span = len + Math.min(len * 0.05, part.width * 0.7);
        const cos = direction.dot(normal) / len;
        const halfWidth = part.width * Math.sqrt(Math.max(0, 1 - cos * cos));
        const mid = (a.dot(normal) + b.dot(normal)) * 0.5;
        for (const v of shape.parameters.points) front = Math.max(front, mid + cos * span * v.y + halfWidth * v.x);
      }
      return front;
    },
    update,
    dispose() {
      pelvis?.removeFromParent();
      pelvis?.material.dispose();
      pelvis?.geometry.dispose();
      skull?.removeFromParent();
      skull?.material.dispose();
      skull?.geometry.dispose();
      for (const { mesh } of batches) {
        mesh.removeFromParent();
        mesh.dispose();
        mesh.material.dispose();
      }
      shape.dispose();
    },
  };
}

// A linked forearm remains part of the live skeleton. Its descendants,
// finger sockets, grasp targets and held objects all inherit one transform.
export function createSkeletalBody(
  root: THREE.Group,
  bones: Bones,
  xz: number,
  sy: number,
  link: 'left' | 'right' | 'attached',
  replacements: BoneMaterials & CharacterOptions,
  biped = true,
) {
  const side = link === 'left' ? 'l' : 'r';
  const arm = link === 'attached' ? undefined : bones[side + 'Forearm'];
  const origin = arm?.position.clone();
  const layer = createAnatomyLayer('skeleton', root, bones, xz, sy, biped, link, replacements);
  const glow = new THREE.MeshStandardMaterial({ color: 0x90f8f5, emissive: 0x37e6ce, emissiveIntensity: 0.62, roughness: 0.22 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xbf8734, metalness: 0.58, roughness: 0.32 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x241b36, roughness: 0.8 });
  const details: THREE.Mesh[] = [];
  function part(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, id: string, x: number, y: number, z: number) {
    const obj = new THREE.Mesh(geo, mat);
    obj.name = 'species_undead_' + id;
    obj.position.set(x * xz, y * sy, z * xz);
    parent.add(obj);
    details.push(obj);
    return obj;
  }
  const head = bones.head?.getObjectByName('species_head_skeleton') ?? bones.head;
  if (head) {
    for (const sign of [-1, 1]) {
      part(head, new THREE.SphereGeometry(0.015 * xz, 16, 12), dark, 'socket' + sign, sign * 0.029, 0.019, 0.061).scale.set(1.18, 1, 0.78);
      part(head, new THREE.SphereGeometry(0.007 * xz, 12, 10), glow, 'wisp' + sign, sign * 0.029, 0.019, 0.073);
    }
    part(head, new THREE.OctahedronGeometry(0.011 * xz), gold, 'brow', 0, 0.063, 0.084).scale.y = 1.6;
  }
  if (arm) {
    // Broad, rounded end surrounding both forearm bones.
    part(arm, new THREE.SphereGeometry(0.022 * xz, 20, 14), glow, 'link', 0, 0, 0).scale.set(1, 0.86, 0.95);
    part(arm, new THREE.TorusGeometry(0.021 * xz, 0.004 * xz, 8, 28), gold, 'collar', 0, -0.007, 0).rotation.x = Math.PI / 2;
    if (arm.parent && origin) {
      const cap = part(arm.parent, new THREE.SphereGeometry(0.016 * xz, 16, 10), glow, 'elbow', 0, 0, 0);
      cap.position.copy(origin);
    }
  }
  function move(t: number) {
    if (!arm || !origin) return;
    arm.position.copy(origin);
    arm.position.x += (side === 'l' ? 1 : -1) * 0.115 * xz;
    arm.position.y += 0.02 * sy * Math.sin(2 * t);
    arm.position.z += 0.16 * xz;
    arm.updateWorldMatrix(true, true);
  }
  return {
    move,
    update: layer.update,
    handSurface: layer.handSurface,
    dispose() {
      if (arm && origin) arm.position.copy(origin);
      layer.dispose();
      for (const d of details) {
        d.removeFromParent();
        d.geometry.dispose();
      }
      glow.dispose();
      gold.dispose();
      dark.dispose();
    },
  };
}
