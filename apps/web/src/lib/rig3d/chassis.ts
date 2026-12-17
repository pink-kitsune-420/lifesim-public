import * as THREE from 'three';
import { registerChassis } from './skin-pick';
import type { EvaluatedUniversalHuman } from './universal-human-data';

// Index the rest surface by height. The same projection is used for fabrication
// and for picking, so even a mark on a bevel has a stable body address.
function trunk(ev: EvaluatedUniversalHuman) {
  const { torsoTris: tri, torsoSrc: src } = ev.asset;
  const p = ev.bodyPos;
  const rows = new Map<number, number[]>();
  const bucket = (y: number) => Math.floor(y * 100);
  for (let j = 0; j < tri.length; j += 3) {
    const a = 3 * src[tri[j]!]!,
      b = 3 * src[tri[j + 1]!]!,
      c = 3 * src[tri[j + 2]!]!;
    if (Math.min(p[a]!, p[b]!, p[c]!) > 0.16 || Math.max(p[a]!, p[b]!, p[c]!) < -0.16) continue;
    const start = bucket(Math.min(p[a + 1]!, p[b + 1]!, p[c + 1]!)),
      end = bucket(Math.max(p[a + 1]!, p[b + 1]!, p[c + 1]!));
    for (let i = start; i <= end; i++) {
      let r = rows.get(i);
      if (!r) rows.set(i, (r = []));
      r.push(j);
    }
  }
  return (x: number, y: number, sign: number) => {
    let z = -Infinity * sign,
      face = -1,
      b = 0,
      c = 0;
    for (const j of rows.get(bucket(y)) ?? []) {
      const a = 3 * src[tri[j]!]!,
        u = 3 * src[tri[j + 1]!]!,
        v = 3 * src[tri[j + 2]!]!;
      const ux = p[u]! - p[a]!,
        uy = p[u + 1]! - p[a + 1]!,
        vx = p[v]! - p[a]!,
        vy = p[v + 1]! - p[a + 1]!;
      const det = ux * vy - uy * vx;
      if (sign * det < 1e-11) continue;
      const dx = x - p[a]!,
        dy = y - p[a + 1]!;
      const s = (dx * vy - dy * vx) / det,
        t = (dy * ux - dx * uy) / det;
      if (s < -1e-6 || t < -1e-6 || s + t > 1.000001) continue;
      const depth = (1 - s - t) * p[a + 2]! + s * p[u + 2]! + t * p[v + 2]!;
      if (sign * (depth - z) > 0) {
        face = j / 3;
        z = depth;
        b = s;
        c = t;
      }
    }
    return face < 0 ? undefined : { face, b, c, z };
  };
}

export function fitChassis(
  ev: EvaluatedUniversalHuman,
  skin: THREE.BufferGeometry,
  skeleton: THREE.Skeleton,
  front: THREE.Material | undefined,
  back: THREE.Material | undefined,
  light: THREE.Material,
  mount: (mesh: THREE.SkinnedMesh, parent: THREE.Object3D) => void,
) {
  const query = trunk(ev),
    tri = ev.asset.torsoTris;
  const ids = skin.getAttribute('skinIndex'),
    weights = skin.getAttribute('skinWeight');
  const bone = (name: string) => ev.asset.meta.boneNames.indexOf(name);
  const height = (name: string) => ev.joints[3 * bone(name) + 1]!;
  const chest = height('chest'),
    neck = height('neck'),
    hips = height('hips');
  const width = ev.scaleXZ,
    sy = ev.scaleY;
  function grid(name: string, mat: THREE.Material, side: number, nx: number, ny: number, shape: (u: number, v: number) => [number, number, number]) {
    const coords: number[] = [],
      indices: number[] = [],
      joints: number[] = [],
      influence: number[] = [];
    const lookup: number[] = [];
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        const [x, y, rise] = shape(i / nx, j / ny);
        const hit = query(x, y, side);
        lookup.push(hit ? coords.length / 3 : -1);
        if (!hit) continue;
        coords.push(x, y, hit.z + side * rise * 0.001);
        const blend = new Map<number, number>();
        for (const [k, w] of [1 - hit.b - hit.c, hit.b, hit.c].entries()) {
          const index = tri[hit.face * 3 + k]!;
          for (let l = 0; l < 4; l++) {
            const id = ids.getComponent(index, l);
            blend.set(id, (blend.get(id) ?? 0) + Math.max(w, 0) * weights.getComponent(index, l));
          }
        }
        const ranked = [...blend].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 4);
        const sum = ranked.reduce((total, item) => total + item[1], 0);
        for (let l = 0; l < 4; l++) {
          joints.push(ranked[l]?.[0] ?? 0);
          influence.push((ranked[l]?.[1] ?? 0) / sum);
        }
      }

    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const k = j * (nx + 1) + i,
          a = lookup[k]!,
          b = lookup[k + 1]!,
          c = lookup[k + nx + 1]!,
          d = lookup[k + nx + 2]!;
        if (Math.min(a, b, c, d) < 0) continue;
        if (side > 0) indices.push(a, b, c, b, d, c);
        else indices.push(a, c, b, b, c, d);
      }
    if (!indices.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(coords, 3));
    geo.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(joints, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(influence, 4));
    geo.setAttribute('plateRest', geo.getAttribute('position'));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new THREE.SkinnedMesh(geo, mat);
    mesh.name = 'bionic_' + name;
    mesh.frustumCulled = false;
    mesh.bind(skeleton, new THREE.Matrix4());
    registerChassis(mesh, ({ x, y }) => {
      const hit = query(x, y, side);
      if (hit) return { part: 'plate', face: hit.face, b: hit.b, c: hit.c };
    });
    mount(mesh, skeleton.bones[bone(side > 0 ? 'chest' : 'spine')]!);
  }
  const bevel = (u: number, v: number) => Math.min(1, Math.min(u, 1 - u, v, 1 - v) * 7);
  if (front) {
    const y = chest + (neck - chest) * 0.42;
    grid('torso_sternum_core', light, 1, 40, 3, (u, v) => {
      const angle = -2 * Math.PI * u,
        r = 0.02 + 0.007 * v;
      return [Math.cos(angle) * r * width, y + Math.sin(angle) * r * sy, 2.1 * Math.sin(Math.PI * v)];
    });
    for (const s of [-1, 1])
      grid('torso_clavicle_plate_' + (s < 0 ? 'R' : 'L'), front, 1, 16, 5, (u, v) => {
        const t = s < 0 ? 1 - u : u;
        return [
          s * width * (0.026 + 0.078 * t + 0.006 * v),
          y + sy * (0.006 + 0.019 * Math.sin(2.4 * t) + (0.025 - 0.01 * t) * (v - 0.5)),
          2.5 * bevel(u, v),
        ];
      });
  }
  if (back) {
    const step = (neck - hips) * 0.12;
    for (let i = 0; i < 6; i++) {
      const y = hips + (neck - hips) * 0.19 + step * i;
      grid('spine_vertebra_' + i, back, -1, 10, 12, (u, v) => {
        const x = 2 * u - 1;
        return [width * x * (0.018 + 0.007 * Math.sin(Math.PI * v)), y + step * ((v - 0.5) * 0.95 + 0.12 * x * x), 2.8 * bevel(u, v)];
      });
      if (i % 2 === 1)
        grid('spine_node_' + i, light, -1, 6, 4, (u, v) => [
          width * (u - 0.5) * (0.014 + 0.004 * Math.sin(Math.PI * v)),
          y + sy * 0.01 * (v - 0.5),
          3.15 + 0.6 * bevel(u, v),
        ]);
    }
  }
}
