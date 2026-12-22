import * as THREE from 'three';
import { colliderBoundingRadiusMm, normalizeColliderShape, placeCollider, placedCorePoint, placedSignedDistanceMm } from './collider-shapes';
import type { Rig3DOrificeRegistry } from './orifice-system';
import { SHAPE_CONTACT_SPRING_SHARE, shapeBulgeWidthMm, type Rig3DSkinContact, type SkinContactSystem } from './skin-contacts';
import type { Rig3DSceneCollider, SoftTissueSystem } from './soft-tissue';

export interface RigColliderContactsDeps {
  allowAdultContent: boolean;
  parametricProp: THREE.Object3D;
  paramBodyMesh: THREE.Mesh;
  getOrificeRegistry: () => Rig3DOrificeRegistry;
  sceneObjectsColliders: () => readonly Rig3DSceneCollider[];
  skeleton: THREE.Skeleton;
  torsoMesh: THREE.SkinnedMesh;
  torsoGeo: THREE.BufferGeometry;
  coreBoneCount: number;
  coreSearchBones: readonly number[];
  getSoftTissue: () => SoftTissueSystem | null;
  getSkinContacts: () => SkinContactSystem | null;
}

export function createRigColliderContacts(deps: RigColliderContactsDeps) {
  const {
    allowAdultContent,
    parametricProp,
    paramBodyMesh,
    getOrificeRegistry,
    sceneObjectsColliders,
    skeleton,
    torsoMesh,
    torsoGeo,
    coreBoneCount,
    coreSearchBones,
    getSoftTissue,
    getSkinContacts,
  } = deps;

  const sceneColliders = new Map<string, Rig3DSceneCollider[]>();
  const exportedColliderProviders = new Map<string, () => Rig3DSceneCollider | Rig3DSceneCollider[] | null>();
  const _cm = new THREE.Matrix4();
  const _cp = new THREE.Vector3();
  const _cq = new THREE.Quaternion();
  const _cs = new THREE.Vector3();
  const _propScale = new THREE.Vector3();
  const _unitScale = new THREE.Vector3(1, 1, 1);

  /** The held prop (the Lab's cylinder / oval / food) is a capsule collider while it shows. */
  const heldPropColliders = (): Rig3DSceneCollider[] => {
    if (!parametricProp.visible || !paramBodyMesh.visible) return [];
    paramBodyMesh.updateWorldMatrix(true, false);
    // The body mesh is a unit cylinder scaled to the prop (0.01 m → scale·10 mm), its axis along local +Y.
    const radiusMm = Math.max(paramBodyMesh.scale.x, paramBodyMesh.scale.z) * 10;
    const halfLengthMm = paramBodyMesh.scale.y * 5;
    const m = new THREE.Matrix4();
    paramBodyMesh.matrixWorld.decompose(_cp, _cq, _propScale);
    m.compose(_cp, _cq, _unitScale);
    return [{ id: 'held-prop', shape: { kind: 'capsule', radiusMm, halfLengthMm }, matrixWorld: m }];
  };

  const normalizeProviderCollider = (raw: unknown): Rig3DSceneCollider | null => {
    if (!raw || typeof raw !== 'object') return null;
    const c = raw as Partial<Rig3DSceneCollider> & { center?: THREE.Vector3; radius?: number };
    if (c.adultOnly && !allowAdultContent) return null;
    if (c.matrixWorld && c.shape && c.id) return c as Rig3DSceneCollider;
    if (c.center && Number.isFinite(c.radius) && c.id) {
      return {
        id: c.id,
        shape: { kind: 'sphere', radiusMm: Math.max(2, c.radius! * 1000) },
        matrixWorld: new THREE.Matrix4().makeTranslation(c.center.x, c.center.y, c.center.z),
        ...(c.adultOnly ? { adultOnly: true } : {}),
      };
    }
    return null;
  };

  const getExportedColliders = (): Rig3DSceneCollider[] => {
    const softTissue = getSoftTissue();
    const out: Rig3DSceneCollider[] = softTissue ? softTissue.exportColliders() : [];
    for (const provider of exportedColliderProviders.values()) {
      try {
        const res = provider();
        if (!res) continue;
        if (Array.isArray(res)) {
          for (const item of res) {
            const norm = normalizeProviderCollider(item);
            if (norm) out.push(norm);
          }
        } else {
          const norm = normalizeProviderCollider(res);
          if (norm) out.push(norm);
        }
      } catch {
        // Isolate attachment collider errors
      }
    }
    return out;
  };

  const activeSceneColliders = (): Rig3DSceneCollider[] =>
    [...sceneColliders.values()].flat().concat(heldPropColliders(), getOrificeRegistry().getPropColliders(), sceneObjectsColliders());

  const skinningMatrix = (bi: number, out: THREE.Matrix4) =>
    out.multiplyMatrices(skeleton.bones[bi]!.matrixWorld, skeleton.boneInverses[bi]!).multiply(torsoMesh.bindMatrix);

  /** A world matrix into torso bind space through one bone's skinning, kept rigid. */
  const toBindSpace = (bi: number, world: THREE.Matrix4) => {
    const m = skinningMatrix(bi, _cm).invert().multiply(world);
    m.decompose(_cp, _cq, _cs);
    return { position: _cp.clone(), rotation: _cq.clone() };
  };

  /** Core skeleton bones by distance from a world point. */
  const coreBonesByDistance = (p: THREE.Vector3) =>
    coreSearchBones
      .filter((bi) => skeleton.bones[bi])
      .map((bi) => ({ bi, d: p.distanceTo(skeleton.bones[bi]!.getWorldPosition(_cs)) }))
      .sort((a, b) => a.d - b.d)
      .map((e) => e.bi);

  /** The skeleton bone (not a soft-tissue spring) that carries most of a torso vertex. */
  const dominantCoreBone = (vertex: number, fallback: number) => {
    const si = torsoGeo.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
    const sw = torsoGeo.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
    if (!si || !sw || vertex < 0 || vertex >= si.count) return fallback;
    let best = fallback;
    let bestW = 0;
    for (let k = 0; k < 4; k++) {
      const bi = si.getComponent(vertex, k);
      const w = sw.getComponent(vertex, k);
      if (bi < coreBoneCount && w > bestW) ((bestW = w), (best = bi));
    }
    return best;
  };

  const updateColliderSkinContacts = () => {
    const skinContacts = getSkinContacts();
    if (!skinContacts) return;
    const softTissue = getSoftTissue();
    const list: Rig3DSkinContact[] = [];
    for (const c of activeSceneColliders()) {
      if (c.skin === false || c.shape.kind === 'plane') continue;
      const center = new THREE.Vector3().setFromMatrixPosition(c.matrixWorld);
      const bound = colliderBoundingRadiusMm(c.shape);
      // Into bind space through the skeleton bone that carries the skin under the solid.
      const allowMultiBone = c.id.startsWith('orifice:');
      const pushedBones = new Set<number>();
      for (const cand of coreBonesByDistance(center).slice(0, 4)) {
        let bi = cand;
        let mapped: {
          position: THREE.Vector3;
          rotation: THREE.Quaternion;
          snap: { point: THREE.Vector3; normal: THREE.Vector3; index: number };
        } | null = null;
        for (let pass = 0; pass < 3; pass++) {
          const m = toBindSpace(bi, c.matrixWorld);
          const placedHere = placeCollider(c.shape, new THREE.Matrix4().compose(m.position, m.rotation, _unitScale));
          // Nearest skin to the solid's core, refined once from the first skin point found.
          let snap = skinContacts.snapToSkin(m.position, (bound + 30) / 1000);
          if (snap) snap = skinContacts.snapToSkin(placedCorePoint(placedHere, snap.point), (bound + 30) / 1000) ?? snap;
          if (!snap) break;
          const dom = dominantCoreBone(snap.index, bi);
          if (dom === bi) {
            mapped = { ...m, snap };
            break;
          }
          bi = dom;
        }
        if (!mapped || pushedBones.has(bi)) continue;
        pushedBones.add(bi);
        const { position, rotation, snap } = mapped;
        const placed = placeCollider(c.shape, new THREE.Matrix4().compose(position, rotation, _unitScale));
        // Not touching yet: the solid is farther from the nearest skin than its bulge ring reaches.
        if (placedSignedDistanceMm(placed, snap.point) > 3 * shapeBulgeWidthMm(c.shape)) continue;
        list.push({
          id: allowMultiBone ? `${c.id}:${bi}` : c.id,
          mode: 'shape',
          worldPoint: snap.point,
          normal: snap.normal,
          space: 'model',
          radiusMm: Math.min(150, bound + 4 * shapeBulgeWidthMm(c.shape)),
          shape: c.shape,
          shapeCenter: position,
          shapeRotation: rotation,
          springShare: SHAPE_CONTACT_SPRING_SHARE,
          recoverySec: 0.2,
          adultOnly: c.adultOnly,
        });
        if (!allowMultiBone) break;
      }
    }
    // Soft bodies pressing on each other: each one's skin flattens against the plane between them.
    for (const p of softTissue?.pairContacts() ?? []) {
      for (const [id, dir] of [
        [p.a, -1],
        [p.b, 1],
      ] as const) {
        const body = softTissue?.list().find((b) => b.id === id);
        if (!body) continue;
        const n = p.normal.clone().multiplyScalar(-dir);
        const rot = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
        const world = new THREE.Matrix4().compose(p.point, rot, _unitScale);
        const { position, rotation } = toBindSpace(body.boneIndex, world);
        const snap = skinContacts.snapToSkin(position, 0.06);
        if (!snap) continue;
        list.push({
          id: `pair:${p.a}:${p.b}:${id}`,
          mode: 'shape',
          worldPoint: snap.point,
          normal: snap.normal,
          space: 'model',
          radiusMm: Math.min(150, body.tissueRadiusMm * 1.6),
          shape: { kind: 'plane', radiusMm: 1 },
          shapeCenter: position,
          shapeRotation: rotation,
          springShare: 0,
          recoverySec: 0.2,
        });
      }
    }
    skinContacts.setSourceContacts('scene-colliders', list);
  };

  return {
    sceneColliders,
    exportedColliderProviders,
    getExportedColliders,
    activeSceneColliders,
    updateColliderSkinContacts,
    setSceneColliders(source: string, colliders: readonly Rig3DSceneCollider[]) {
      const key = String(source).slice(0, 60);
      const valid: Rig3DSceneCollider[] = [];
      for (const c of colliders ?? []) {
        const shape = normalizeColliderShape(c?.shape);
        const el = (c?.matrixWorld as { elements?: ArrayLike<number> } | undefined)?.elements;
        if (!shape || !el || el.length !== 16 || !Array.from(el).every(Number.isFinite) || typeof c.id !== 'string') continue;
        if (c.adultOnly && !allowAdultContent) continue;
        valid.push({ ...c, id: `${key}:${c.id.slice(0, 60)}`, shape, matrixWorld: new THREE.Matrix4().fromArray(Array.from(el)) });
      }
      if (valid.length) sceneColliders.set(key, valid);
      else sceneColliders.delete(key);
    },
    getSceneColliders: () => activeSceneColliders().map((c) => ({ ...c, matrixWorld: c.matrixWorld.clone() })),
    clear() {
      exportedColliderProviders.clear();
      sceneColliders.clear();
    },
  };
}
