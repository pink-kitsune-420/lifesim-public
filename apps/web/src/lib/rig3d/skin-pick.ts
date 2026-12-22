import * as THREE from 'three';
import type { SkinPoint, SkinMark, SkinAnchor } from '@lifesim/bundled';
import type { EvaluatedUniversalHuman } from './universal-human-data';

type AssetPart = Exclude<SkinAnchor['part'], 'extension'>;
const surfaces = new WeakMap<THREE.Mesh, { part: AssetPart; triangles: Uint16Array; ids?: number[] }>();
export function registerMarkSurface(mesh: THREE.Mesh, part: AssetPart, triangles: Uint16Array, ids?: number[]) {
  surfaces.set(mesh, { part, triangles, ids });
}

// Each generated corner stores a pair of source vertices and the fraction
// along their edge. Recover the original face coordinates even across inlays.
type Plate = { tri: Uint16Array; faces: Uint16Array; sources: Float32Array };
const extensions = new WeakMap<THREE.Mesh, number>();
export function registerExtension(mesh: THREE.Mesh, host: number) {
  extensions.set(mesh, host);
}

// Use the same indexed rest surface as the skinned vertex shader.
// A missing part leaves its slot dormant, including on a different body.
export function fitExtension(mesh: THREE.Mesh, mark: SkinMark): SkinMark | undefined {
  const anchor = mark.anchor;
  if (anchor?.part !== 'extension' || anchor.host !== extensions.get(mesh)) return;
  const { face, b, c } = anchor;
  const index = mesh.geometry.index;
  if (!index || face * 3 + 2 >= index.count) return;
  const point = new THREE.Vector3(),
    normal = new THREE.Vector3(),
    tmp = new THREE.Vector3();
  for (const [i, w] of [1 - b - c, b, c].entries()) {
    const v = index.getX(face * 3 + i);
    point.addScaledVector(tmp.fromBufferAttribute(mesh.geometry.getAttribute('position'), v), w);
    normal.addScaledVector(tmp.fromBufferAttribute(mesh.geometry.getAttribute('normal'), v), w);
  }
  if (!normal.lengthSq()) return;
  return { ...mark, point: point.toArray(), normal: normal.normalize().toArray() };
}

const projected = new WeakMap<THREE.Mesh, (point: THREE.Vector3) => SkinAnchor | undefined>();
export function registerChassis(mesh: THREE.Mesh, locate: (point: THREE.Vector3) => SkinAnchor | undefined) {
  projected.set(mesh, locate);
}
const plates = new WeakMap<THREE.Mesh, Plate>();
export function registerPlate(mesh: THREE.Mesh, tri: Uint16Array, faces: Uint16Array, sources: Float32Array) {
  plates.set(mesh, { tri, faces, sources });
}
function plateAnchor(plate: Plate, index: number | undefined | null, vertices: number[], weights: THREE.Vector3): SkinAnchor | undefined {
  if (index == null) return;
  const face = plate.faces[index];
  if (face === undefined) return;
  const source = (v: number) => {
    let sum = 0;
    for (let k = 0; k < 3; k++) {
      const i = vertices[k]! * 3,
        f = plate.sources[i + 2]!;
      const w = weights.getComponent(k);
      if (plate.sources[i] === v) sum += w * (1 - f);
      if (plate.sources[i + 1] === v) sum += w * f;
    }
    return sum;
  };
  return { part: 'plate', face, b: source(plate.tri[3 * face + 1]!), c: source(plate.tri[3 * face + 2]!) };
}

// A rendered face index changes with clothing masks and mesh refinements.
// Use the immutable source triangle. Generated surfaces keep the positional fallback.
function anchorAt(mesh: THREE.Mesh, a: number, b: number, c: number, weights: THREE.Vector3): SkinAnchor | undefined {
  const surface = surfaces.get(mesh);
  if (!surface) return;
  const { part, triangles, ids } = surface;
  if (ids) {
    a = ids[a]!;
    b = ids[b]!;
    c = ids[c]!;
  }
  for (let i = 0; i < triangles.length; i += 3) {
    if (triangles[i] === a && triangles[i + 1] === b && triangles[i + 2] === c) return { part, face: i / 3, b: weights.y, c: weights.z };
  }
  return;
}

export function fittedMark(mark: SkinMark, ev: EvaluatedUniversalHuman): SkinMark {
  if (!mark.anchor || mark.anchor.part === 'extension') return mark;
  const { part, face, b, c } = mark.anchor;
  const { asset } = ev;
  const tri = part === 'head' ? asset.headTris : asset.torsoTris;
  const src = part === 'head' ? asset.headSrc : asset.torsoSrc;
  if (face * 3 + 2 >= tri.length) return mark;
  const point = new THREE.Vector3(),
    normal = new THREE.Vector3(),
    tmp = new THREE.Vector3();
  for (const [i, w] of [1 - b - c, b, c].entries()) {
    const v = src[tri[face * 3 + i]!]! * 3;
    point.addScaledVector(tmp.fromArray(ev.bodyPos, v), w);
    normal.addScaledVector(tmp.fromArray(ev.bodyNormals, v), w);
  }
  if (!normal.lengthSq()) return mark;
  return { ...mark, point: point.toArray(), normal: normal.normalize().toArray() };
}

// Intersect the posed surface but store barycentric coordinates evaluated
// on its bind triangle. This stays attached through bones and morph targets.
export function skinPoint(hit?: THREE.Intersection): SkinPoint | undefined {
  const mesh = hit?.object as THREE.Mesh | undefined;
  if (!mesh?.isMesh || !hit?.face || !hit.barycoord) return;
  const material = Array.isArray(mesh.material) ? mesh.material[hit.face.materialIndex] : mesh.material;
  const plate = plates.get(mesh);
  const locate = projected.get(mesh);
  const host = extensions.get(mesh);
  if (host && (hit.faceIndex == null || hit.faceIndex < 0 || hit.faceIndex >= 65536)) return;
  if (!host && !locate && !plate && !material?.userData.markSurface) return;
  const { a, b, c } = hit.face;
  const interpolate = (name: string) => {
    const attr = mesh.geometry.getAttribute(name),
      out = new THREE.Vector3();
    for (const [i, weight] of [
      [a, hit.barycoord!.x],
      [b, hit.barycoord!.y],
      [c, hit.barycoord!.z],
    ] as const)
      out.addScaledVector(new THREE.Vector3().fromBufferAttribute(attr, i), weight);
    return out;
  };
  const normal = interpolate('normal').normalize();
  if (!normal.lengthSq()) return;
  const position = interpolate(plate ? 'plateRest' : 'position');
  return {
    anchor:
      host && hit.faceIndex != null
        ? { part: 'extension', host, face: hit.faceIndex, b: hit.barycoord.y, c: hit.barycoord.z }
        : locate
          ? locate(position)
          : plate
            ? plateAnchor(plate, hit.faceIndex, [a, b, c], hit.barycoord)
            : anchorAt(mesh, a, b, c, hit.barycoord),
    point: position.toArray(),
    normal: normal.toArray(),
  };
}
