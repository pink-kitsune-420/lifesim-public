// Unified 3D scene, character, building & prop exporter for LifeSim Base Edition.
// Exports clean collection-organized .glb, 3D-print .stl, and Blender Bundle .zip archives
// with portable PBR materials, optional real SkinnedMesh armatures, and zero Svelte dependencies.

import { fullExportRoot, prepareRigExport, bakeClipsToGltfAnimations } from '../rig3d/rig-export';
import * as THREE from 'three';
import { ExportMaterials, canWritePictures } from './export-materials';
import { StillCopy } from './still-copy';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';

import { createZipBlob } from '../rig3d/zip-store';
import { buildExportLicenseNotice, generateBlenderSetupScript, type BlenderSceneTimeline } from './blender-script';

export type SceneExportLayer = 'characters' | 'furniture' | 'architecture' | 'vehicles' | 'cameraAndLights';
export type SceneExportFormat = 'glb' | 'blender-zip' | 'stl';
export type CharacterRigExportMode = 'rigged' | 'baked-pose';
export type CharacterPoseExportMode = 'current-pose' | 'bind-pose';

export const SCENE_COLLECTION_NAMES = {
  characters: '01_Characters',
  furniture: '02_Furniture_Props',
  architecture: '03_Architecture',
  vehicles: '04_Vehicles',
  cameraAndLights: '05_Cameras_Lights',
} as const;

export interface SceneExportCharacterInput {
  id?: string;
  name: string;
  root: THREE.Object3D;
  isPlayer?: boolean;
  roleLabel?: string;
  passport?: Record<string, unknown> | null;
}

export interface SceneExportInputs {
  characters?: readonly SceneExportCharacterInput[];
  furnitureAndProps?: readonly THREE.Object3D[];
  architecture?: readonly THREE.Object3D[];
  vehicles?: readonly THREE.Object3D[];
  camera?: THREE.Camera | null;
  lights?: readonly THREE.Light[];
}

export interface SceneExportOptions {
  /** Brick, wood, tile and cloth as pictures on the materials. Without them everything has its plain colour. */
  textures?: boolean;
  /** Also what the camera has cut away: the near wall, the ceiling, and the front of a house one looks into. */
  whole?: boolean;
  name: string;
  format?: SceneExportFormat;
  rigMode?: CharacterRigExportMode;
  poseMode?: CharacterPoseExportMode;
  castLineupSpacingM?: number;
  includePassports?: boolean;
  includeInternalAnatomy?: boolean;
  animationClips?: readonly string[];
  layers?: Partial<Record<SceneExportLayer, boolean>>;
  radiusM?: number;
  origin?: { x: number; y: number; z: number };
  recenterToOrigin?: boolean;
  useToonShading?: boolean;
  artStyleId?: string;
  worldName?: string;
  placeName?: string;
  roomName?: string | null;
  timeLabel?: string;
  skyColorHex?: string;
  sunColorHex?: string;
  sunDirection?: readonly [number, number, number];
  sunIntensity?: number;
  appVersion?: string;
  sceneTimeline?: BlenderSceneTimeline;
}

export interface SceneExportStats {
  meshCount: number;
  triangleCount: number;
  boneCount: number;
  characterCount: number;
  lightCount: number;
  hasCamera: boolean;
  collections: string[];
}

export interface SceneExportManifest {
  format: 'lifesim-scene-export';
  version: 1;
  sceneName: string;
  exportFormat: SceneExportFormat;
  rigMode: CharacterRigExportMode;
  poseMode: CharacterPoseExportMode;
  worldName?: string;
  placeName?: string;
  roomName?: string | null;
  artStyleId?: string;
  timeLabel?: string;
  radiusM?: number;
  recenteredToOrigin: boolean;
  stats: SceneExportStats;
  files: string[];
  exportedAt: string;
}

export interface SceneExportResult {
  blob: Blob;
  filename: string;
  byteLength: number;
  manifest: SceneExportManifest;
  blenderScript?: string;
  springs?: Record<string, unknown>[];
}

export function slugifyExportName(raw: string): string {
  const cleaned = (raw || 'lifesim-scene')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'lifesim-scene';
}

function shouldSkipObject(obj: THREE.Object3D, whole = false): boolean {
  return Boolean(
    (whole ? (!obj.visible && !obj.userData?.cutAway) || obj.userData?.cutOpen : !obj.visible) ||
    obj.userData?.isOutline ||
    obj.userData?.isStageHelper ||
    obj.userData?.isDebugOverlay ||
    obj instanceof THREE.Sprite ||
    obj instanceof THREE.Line ||
    obj instanceof THREE.LineSegments ||
    obj instanceof THREE.Points,
  );
}

/** Bake LifeSim custom procedural shaders (cel / eye / generic color) into glTF-portable PBR MeshStandardMaterial. */
export function bakePortableMaterial(
  material: THREE.Material,
  cache: Map<THREE.Material, THREE.MeshStandardMaterial>,
  created: THREE.MeshStandardMaterial[],
): THREE.Material {
  if (material instanceof THREE.MeshStandardMaterial || material instanceof THREE.MeshBasicMaterial) return material;
  const cached = cache.get(material);
  if (cached) return cached;
  if (!(material instanceof THREE.ShaderMaterial)) {
    // Flat steps of light are for the game: elsewhere it is an ordinary material of the same colour.
    const { color, map, side, transparent, opacity, vertexColors } = material as THREE.MeshToonMaterial;
    const plain = new THREE.MeshStandardMaterial({
      color: color ?? 0xffffff,
      map: map ?? null,
      side,
      transparent,
      opacity,
      vertexColors,
      roughness: 0.82,
    });
    plain.name = material.name || 'LifeSim_Material';
    cache.set(material, plain);
    created.push(plain);
    return plain;
  }

  let result: THREE.MeshStandardMaterial;
  if (material.uniforms.uSclera) {
    result = new THREE.MeshStandardMaterial({
      color: (material.uniforms.uIrisMid?.value as THREE.Color | undefined) ?? new THREE.Color('#4f6d9a'),
      roughness: 0.22,
      metalness: 0.0,
    });
  } else if (material.uniforms.uColorBase && material.uniforms.uUseMap) {
    const map = material.uniforms.uUseMap.value ? (material.uniforms.uMap?.value as THREE.Texture | null) : null;
    result = new THREE.MeshStandardMaterial({
      color: map ? 0xffffff : ((material.uniforms.uColorBase.value as THREE.Color | undefined) ?? 0xffffff),
      ...(map ? { map } : {}),
      side: material.side,
      transparent: material.transparent,
      alphaTest: (material.uniforms.uAlphaTest?.value as number | undefined) ?? 0,
      roughness: 0.86,
      metalness: 0.0,
    });
  } else {
    const colorUniform = (material.uniforms.uColor?.value ?? material.uniforms.color?.value) as THREE.Color | number | string | undefined;
    const mapUniform = (material.uniforms.uMap?.value ?? material.uniforms.map?.value) as THREE.Texture | null | undefined;
    result = new THREE.MeshStandardMaterial({
      color: mapUniform ? 0xffffff : colorUniform !== undefined ? colorUniform : 0xd8dce3,
      ...(mapUniform ? { map: mapUniform } : {}),
      side: material.side,
      transparent: material.transparent,
      roughness: 0.82,
      metalness: 0.0,
    });
  }
  result.name = material.name || 'LifeSim_Material';
  cache.set(material, result);
  created.push(result);
  return result;
}

/** Bake a posed SkinnedMesh into a static THREE.Mesh using Three.js's built-in applyBoneTransform evaluation. */
export function bakeSkinnedMeshToStatic(
  mesh: THREE.SkinnedMesh,
  materialCache: Map<THREE.Material, THREE.MeshStandardMaterial>,
  createdMaterials: THREE.MeshStandardMaterial[],
  createdGeometries: THREE.BufferGeometry[],
): THREE.Mesh {
  mesh.updateMatrixWorld(true);
  mesh.skeleton?.update();

  const srcGeo = mesh.geometry;
  const posAttr = srcGeo.getAttribute('position');
  const bakedGeo = srcGeo.clone();
  const nextPos = bakedGeo.getAttribute('position');

  if (posAttr && nextPos) {
    const v = new THREE.Vector3();
    for (let i = 0; i < posAttr.count; i++) {
      mesh.getVertexPosition(i, v);
      nextPos.setXYZ(i, v.x, v.y, v.z);
    }
    nextPos.needsUpdate = true;
  }
  bakedGeo.morphAttributes = {};
  bakedGeo.deleteAttribute('skinIndex');
  bakedGeo.deleteAttribute('skinWeight');
  bakedGeo.computeVertexNormals();
  createdGeometries.push(bakedGeo);

  const bakedMat = Array.isArray(mesh.material)
    ? mesh.material.map((m) => bakePortableMaterial(m, materialCache, createdMaterials))
    : bakePortableMaterial(mesh.material, materialCache, createdMaterials);

  const out = new THREE.Mesh(bakedGeo, bakedMat);
  out.userData = { ...mesh.userData };
  out.name = mesh.name || 'Character_Mesh';
  out.position.copy(mesh.position);
  out.quaternion.copy(mesh.quaternion);
  out.scale.copy(mesh.scale);
  return out;
}

function applySphericalFaceNormalsIfNeeded(mesh: THREE.Mesh, createdGeometries: THREE.BufferGeometry[]): void {
  const mat = mesh.material;
  if (!(mat instanceof THREE.ShaderMaterial) || !(mat.uniforms.uFaceNormalBlend?.value > 0)) return;
  const headCenter = mat.uniforms.uHeadCenterLocal?.value as THREE.Vector3 | undefined;
  if (!headCenter) return;
  const geometry = mesh.geometry.clone();
  const positions = geometry.getAttribute('position');
  const normals = geometry.getAttribute('normal');
  if (!positions || !normals) {
    geometry.dispose();
    return;
  }
  createdGeometries.push(geometry);
  const normal = new THREE.Vector3();
  const sphere = new THREE.Vector3();
  const blend = Number(mat.uniforms.uFaceNormalBlend.value);
  for (let i = 0; i < normals.count; i++) {
    sphere.fromBufferAttribute(positions, i).sub(headCenter).normalize();
    normal.fromBufferAttribute(normals, i).lerp(sphere, blend).normalize();
    normals.setXYZ(i, normal.x, normal.y, normal.z);
  }
  normals.needsUpdate = true;
  mesh.geometry = geometry;
}

function stripAndBakeTree(
  root: THREE.Object3D,
  rigMode: CharacterRigExportMode,
  materialCache: Map<THREE.Material, THREE.MeshStandardMaterial>,
  createdMaterials: THREE.MeshStandardMaterial[],
  createdGeometries: THREE.BufferGeometry[],
): void {
  const toRemove: THREE.Object3D[] = [];
  const toReplace: Array<{ oldObj: THREE.SkinnedMesh; nextObj: THREE.Mesh }> = [];

  root.traverse((obj) => {
    if (obj !== root && shouldSkipObject(obj)) {
      toRemove.push(obj);
      return;
    }
    if (obj instanceof THREE.SkinnedMesh && rigMode === 'baked-pose') {
      toReplace.push({ oldObj: obj, nextObj: bakeSkinnedMeshToStatic(obj, materialCache, createdMaterials, createdGeometries) });
      return;
    }
    if (obj instanceof THREE.Mesh) {
      applySphericalFaceNormalsIfNeeded(obj, createdGeometries);
      obj.material = Array.isArray(obj.material)
        ? obj.material.map((m) => bakePortableMaterial(m, materialCache, createdMaterials))
        : bakePortableMaterial(obj.material, materialCache, createdMaterials);
    }
  });

  for (const r of toRemove) r.parent?.remove(r);
  for (const { oldObj, nextObj } of toReplace) {
    const parent = oldObj.parent;
    if (!parent) continue;
    parent.add(nextObj);
    parent.remove(oldObj);
  }
}

function countTrianglesAndStats(root: THREE.Scene, characterCount: number, collections: string[]): SceneExportStats {
  let meshCount = 0;
  let triangleCount = 0;
  let boneCount = 0;
  let lightCount = 0;
  let hasCamera = false;
  root.traverse((obj) => {
    if (obj instanceof THREE.Bone) boneCount += 1;
    else if (obj instanceof THREE.Light) lightCount += 1;
    else if (obj instanceof THREE.Camera) hasCamera = true;
    else if (obj instanceof THREE.Mesh) {
      meshCount += 1;
      const geo = obj.geometry;
      const tri = geo.index ? geo.index.count / 3 : (geo.getAttribute('position')?.count ?? 0) / 3;
      const instances = obj instanceof THREE.InstancedMesh ? obj.count : 1;
      triangleCount += Math.round(tri * Math.max(1, instances));
    }
  });
  return { meshCount, triangleCount, boneCount, characterCount, lightCount, hasCamera, collections };
}

// Runtime helpers can contain cycles and references to other actors. Give Three a read-only
// view with portable extras, then rebind each skin to the corresponding cloned joints.
function cloneSkinned(source: THREE.Object3D) {
  const copies = new Map<THREE.Object3D, THREE.Object3D>();
  function visit(o: THREE.Object3D): THREE.Object3D {
    const view = Object.create(o) as THREE.Object3D;
    view.userData = {};
    for (const key of ['isOutline', 'isStageHelper', 'isDebugOverlay', 'blenderBoneGroup', 'isInternalAnatomy', 'spring']) {
      if (o.userData[key] !== undefined) view.userData[key] = structuredClone(o.userData[key]);
    }
    const copy = view.clone(false);
    copies.set(o, copy);
    for (const child of o.children) copy.add(visit(child));
    return copy;
  }
  const clone = visit(source);
  for (const [original, copy] of copies) {
    if (original instanceof THREE.SkinnedMesh && copy instanceof THREE.SkinnedMesh) {
      const skeleton = original.skeleton;
      const bones = skeleton.bones.map((b: THREE.Bone) => copies.get(b) as THREE.Bone);
      copy.bind(
        new THREE.Skeleton(
          bones,
          skeleton.boneInverses.map((m: THREE.Matrix4) => m.clone()),
        ),
        original.bindMatrix,
      );
    }
  }
  return clone;
}

export interface BuiltExportScene {
  exportScene: THREE.Scene;
  animations: THREE.AnimationClip[];
  springs: Record<string, unknown>[];
  stats: SceneExportStats;
  dispose: () => void;
}

/** Build a clean, collection-organized THREE.Scene ready for GLTFExporter or STLExporter without mutating live objects. */
export function buildExportSceneRoot(inputs: SceneExportInputs, opts: SceneExportOptions): BuiltExportScene {
  const layers = {
    characters: opts.layers?.characters ?? true,
    furniture: opts.layers?.furniture ?? true,
    architecture: opts.layers?.architecture ?? true,
    vehicles: opts.layers?.vehicles ?? true,
    cameraAndLights: opts.layers?.cameraAndLights ?? opts.format !== 'stl',
  };
  const rigMode: CharacterRigExportMode = opts.format === 'stl' ? 'baked-pose' : (opts.rigMode ?? 'rigged');
  const poseMode: CharacterPoseExportMode = opts.poseMode ?? 'current-pose';
  const recenter = opts.recenterToOrigin ?? true;
  const originVec = opts.origin ? new THREE.Vector3(opts.origin.x, opts.origin.y, opts.origin.z) : null;

  const animations: THREE.AnimationClip[] = [];
  const springs: Record<string, unknown>[] = [];
  const exportScene = new THREE.Scene();
  exportScene.name = slugifyExportName(opts.name);

  const materialCache = new Map<THREE.Material, THREE.MeshStandardMaterial>();
  const cleanup: Array<() => void> = [];
  const createdMaterials: THREE.MeshStandardMaterial[] = [];
  const createdGeometries: THREE.BufferGeometry[] = [];
  const collections: string[] = [];

  const attachCollection = (name: string, skipRecenter = false): THREE.Group => {
    const group = new THREE.Group();
    group.name = name;
    if (recenter && originVec && !skipRecenter) group.position.set(-originVec.x, -originVec.y, -originVec.z);
    exportScene.add(group);
    collections.push(name);
    return group;
  };

  let characterCount = 0;
  if (layers.characters && inputs.characters?.length) {
    const eligible: SceneExportCharacterInput[] = [];
    const chPos = new THREE.Vector3();
    for (let i = 0; i < inputs.characters.length; i++) {
      const ch = inputs.characters[i]!;
      if (shouldSkipObject(ch.root)) continue;
      ch.root.updateWorldMatrix(true, true);
      if (poseMode !== 'bind-pose' && i > 0 && opts.radiusM && opts.radiusM > 0 && originVec) {
        ch.root.getWorldPosition(chPos);
        if (Math.hypot(chPos.x - originVec.x, chPos.z - originVec.z) > opts.radiusM) continue;
      }
      eligible.push(ch);
    }

    if (eligible.length > 0) {
      const isLineup = poseMode === 'bind-pose';
      const col = attachCollection(SCENE_COLLECTION_NAMES.characters, isLineup);
      const spacing = opts.castLineupSpacingM ?? 1.35;
      const startX = eligible.length > 1 ? -((eligible.length - 1) * spacing) / 2 : 0;

      for (let i = 0; i < eligible.length; i++) {
        const ch = eligible[i]!;
        const live = rigMode === 'rigged' ? fullExportRoot(ch.root, cleanup) : ch.root;
        const clone = cloneSkinned(live);
        prepareRigExport(live, clone, createdGeometries);
        clone.traverse((o) => {
          if (o.userData.isInternalAnatomy) o.visible = opts.includeInternalAnatomy === true;
        });
        clone.updateMatrixWorld(true);
        clone.name = slugifyExportName(ch.name || 'character');

        if (poseMode === 'bind-pose') {
          const resetSkeletons = new Set<THREE.Skeleton>();
          clone.traverse((obj) => {
            if (obj instanceof THREE.SkinnedMesh && obj.skeleton && !resetSkeletons.has(obj.skeleton)) {
              resetSkeletons.add(obj.skeleton);
              obj.skeleton.pose();
            }
          });
          clone.position.set(startX + i * spacing, 0, 0);
          clone.rotation.set(0, 0, 0);
          clone.updateMatrixWorld(true);
        }

        stripAndBakeTree(clone, rigMode, materialCache, createdMaterials, createdGeometries);
        if (rigMode === 'rigged') {
          for (const clip of bakeClipsToGltfAnimations(live, clone, opts.animationClips ?? [])) {
            const existing = animations.find((a) => a.name === clip.name);
            if (existing) existing.tracks.push(...clip.tracks);
            else animations.push(clip);
          }
          clone.traverse((o) => {
            if (!(o instanceof THREE.Bone) || !o.userData.spring) return;
            const chain: string[] = [];
            for (let b: THREE.Object3D | null = o; b instanceof THREE.Bone; b = b.parent) chain.unshift(b.name);
            springs.push({ ...o.userData.spring, character: clone.name, boneName: o.name, parentBone: o.parent?.name, chain });
          });
        }
        // A strand of hair or an earring: called after what it belongs to.
        clone.traverse((o) => {
          if (!o.name && o.parent) o.name = `${o.parent.name || clone.name} ${o.parent.children.indexOf(o) + 1}`;
        });
        col.add(clone);
        characterCount += 1;
      }
    }
  }

  const surfaces = new ExportMaterials(opts.format !== 'stl' && (opts.textures ?? canWritePictures()));
  const still = new StillCopy({
    materials: surfaces,
    shapes: createdGeometries,
    skip: (o) => shouldSkipObject(o, opts.whole),
    bake: (o) => stripAndBakeTree(o, 'baked-pose', materialCache, createdMaterials, createdGeometries),
    ...(opts.radiusM && opts.radiusM > 0 && originVec ? { near: { at: originVec, radius: opts.radiusM } } : {}),
  });
  for (const obj of inputs.furnitureAndProps ?? []) still.take(obj, 'furniture');
  for (const obj of inputs.architecture ?? []) still.take(obj, 'structure');
  for (const obj of inputs.vehicles ?? []) still.take(obj, 'vehicle', 'vehicle');
  for (const [sort, layer] of [
    ['furniture', 'furniture'],
    ['structure', 'architecture'],
    ['vehicle', 'vehicles'],
  ] as const) {
    const all = still.of(sort);
    if (layers[layer] && all.length) attachCollection(SCENE_COLLECTION_NAMES[layer]).add(...all);
  }

  if (layers.cameraAndLights && opts.format !== 'stl') {
    const hasCam = Boolean(inputs.camera);
    const validLights = (inputs.lights ?? []).filter(
      (l) => l instanceof THREE.DirectionalLight || l instanceof THREE.PointLight || l instanceof THREE.SpotLight,
    );
    if (hasCam || validLights.length > 0) {
      const col = attachCollection(SCENE_COLLECTION_NAMES.cameraAndLights);
      if (inputs.camera) {
        inputs.camera.updateWorldMatrix(true, false);
        const camClone = inputs.camera.clone();
        camClone.name = 'Active_Camera';
        col.add(camClone);
      }
      for (let i = 0; i < validLights.length; i++) {
        const src = validLights[i]!;
        const lightClone = src.clone(false);
        lightClone.name = src.name || `Light_${i + 1}`;
        col.add(lightClone);
      }
    }
  }

  exportScene.updateMatrixWorld(true);
  const stats = countTrianglesAndStats(exportScene, characterCount, collections);
  return {
    exportScene,
    animations,
    springs,
    stats,
    dispose: () => {
      for (const release of cleanup) release();
      for (const m of createdMaterials) m.dispose();
      for (const g of createdGeometries) g.dispose();
      surfaces.dispose();
    },
  };
}

function buildManifest(opts: SceneExportOptions, format: SceneExportFormat, stats: SceneExportStats, files: string[]): SceneExportManifest {
  return {
    format: 'lifesim-scene-export',
    version: 1,
    sceneName: opts.name || 'LifeSim Scene',
    exportFormat: format,
    rigMode: format === 'stl' ? 'baked-pose' : (opts.rigMode ?? 'rigged'),
    poseMode: opts.poseMode ?? 'current-pose',
    ...(opts.worldName ? { worldName: opts.worldName } : {}),
    ...(opts.placeName ? { placeName: opts.placeName } : {}),
    ...(opts.roomName !== undefined ? { roomName: opts.roomName } : {}),
    ...(opts.artStyleId ? { artStyleId: opts.artStyleId } : {}),
    ...(opts.timeLabel ? { timeLabel: opts.timeLabel } : {}),
    ...(opts.radiusM ? { radiusM: opts.radiusM } : {}),
    recenteredToOrigin: opts.recenterToOrigin ?? true,
    stats,
    files,
    exportedAt: new Date().toISOString(),
  };
}

/** Build a standalone JSON export payload for one or more OC Passports (`lifesim-character` cards). */
export function buildCharacterPassportsBundle(characters: readonly SceneExportCharacterInput[]): {
  filename: string;
  json: string;
  count: number;
} | null {
  const withPassports = characters.filter((c): c is SceneExportCharacterInput & { passport: Record<string, unknown> } => Boolean(c.passport));
  if (withPassports.length === 0) return null;
  if (withPassports.length === 1) {
    const only = withPassports[0]!;
    return {
      filename: `${slugifyExportName(only.name || 'character')}-passport.json`,
      json: JSON.stringify(only.passport, null, 2),
      count: 1,
    };
  }
  return {
    filename: `lifesim-cast-passports.json`,
    json: JSON.stringify(
      {
        format: 'lifesim-cast-passports',
        version: 1,
        exportedAt: new Date().toISOString(),
        characters: withPassports.map((c) => ({
          id: c.id ?? slugifyExportName(c.name),
          name: c.name,
          passport: c.passport,
        })),
      },
      null,
      2,
    ),
    count: withPassports.length,
  };
}

/** Export a scene as a portable binary glTF 2.0 `.glb` Blob. */
export async function exportSceneToGlb(inputs: SceneExportInputs, opts: SceneExportOptions): Promise<SceneExportResult> {
  const slug = slugifyExportName(opts.name);
  const filename = `${slug}.glb`;
  const built = buildExportSceneRoot(inputs, { ...opts, format: 'glb' });
  try {
    const exporter = new GLTFExporter();
    const out = await exporter.parseAsync(built.exportScene, { binary: true, animations: built.animations });
    const blob =
      out instanceof ArrayBuffer ? new Blob([out], { type: 'model/gltf-binary' }) : new Blob([JSON.stringify(out)], { type: 'model/gltf+json' });
    const manifest = buildManifest(opts, 'glb', built.stats, [filename]);
    return { blob, filename, byteLength: blob.size, manifest, springs: built.springs };
  } finally {
    built.dispose();
  }
}

/** Export a posed scene or character as a binary `.stl` mesh ready for 3D printing. */
export async function exportSceneToStl(inputs: SceneExportInputs, opts: SceneExportOptions): Promise<SceneExportResult> {
  const slug = slugifyExportName(opts.name);
  const filename = `${slug}.stl`;
  const built = buildExportSceneRoot(inputs, {
    ...opts,
    format: 'stl',
    rigMode: 'baked-pose',
    layers: { ...opts.layers, cameraAndLights: false },
  });
  try {
    // Programs for 3D printing count in millimetres, and up is z.
    built.exportScene.rotation.x = Math.PI / 2;
    built.exportScene.scale.setScalar(1000);
    built.exportScene.updateMatrixWorld(true);
    const exporter = new STLExporter();
    const raw = exporter.parse(built.exportScene, { binary: true }) as unknown as DataView | ArrayBuffer | Uint8Array;
    let blob: Blob;
    if (raw instanceof DataView) {
      const copy = new Uint8Array(raw.byteLength);
      copy.set(new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength));
      blob = new Blob([copy.buffer], { type: 'model/stl' });
    } else if (raw instanceof Uint8Array) {
      const copy = new Uint8Array(raw.byteLength);
      copy.set(raw);
      blob = new Blob([copy.buffer], { type: 'model/stl' });
    } else {
      blob = new Blob([raw], { type: 'model/stl' });
    }
    const manifest = buildManifest(opts, 'stl', built.stats, [filename]);
    return { blob, filename, byteLength: blob.size, manifest };
  } finally {
    built.dispose();
  }
}

/** Export a full Blender Bundle `.zip` containing `<slug>.glb`, `setup_in_blender.py`, `manifest.json`, and `LICENSE-EXPORT.txt`. */
export async function exportSceneToBlenderZip(inputs: SceneExportInputs, opts: SceneExportOptions): Promise<SceneExportResult> {
  const slug = slugifyExportName(opts.name);
  const glbFilename = `${slug}.glb`;
  const zipFilename = `${slug}-blender-bundle.zip`;
  const glbResult = await exportSceneToGlb(inputs, { ...opts, format: 'glb' });
  const glbBytes = new Uint8Array(await glbResult.blob.arrayBuffer());

  const blenderScript = generateBlenderSetupScript({
    glbFilename,
    sceneTitle: opts.name || 'LifeSim Scene',
    worldName: opts.worldName,
    placeName: opts.placeName,
    roomName: opts.roomName,
    useToonShading: opts.useToonShading,
    skyColorHex: opts.skyColorHex,
    sunColorHex: opts.sunColorHex,
    sunDirection: opts.sunDirection,
    sunIntensity: opts.sunIntensity,
    artStyleId: opts.artStyleId,
    sceneTimeline: opts.sceneTimeline,
  });

  const passportEntries: Array<{ name: string; data: string }> = [];
  if (opts.includePassports !== false && (opts.layers?.characters ?? true) && inputs.characters?.length) {
    const withPassports = inputs.characters.filter(
      (c): c is SceneExportCharacterInput & { passport: Record<string, unknown> } => !shouldSkipObject(c.root) && Boolean(c.passport),
    );
    const usedNames = new Set<string>();
    for (const ch of withPassports) {
      let base = slugifyExportName(ch.name || 'character');
      if (usedNames.has(base)) {
        let n = 2;
        while (usedNames.has(`${base}-${n}`)) n += 1;
        base = `${base}-${n}`;
      }
      usedNames.add(base);
      const entryName = withPassports.length === 1 ? `${base}-passport.json` : `passports/${base}-passport.json`;
      passportEntries.push({ name: entryName, data: JSON.stringify(ch.passport, null, 2) });
    }
  }

  const physics = glbResult.springs?.length
    ? [{ name: 'spring_bones.json', data: JSON.stringify({ version: 1, bones: glbResult.springs }, null, 2) }]
    : [];
  const files = [
    glbFilename,
    ...physics.map((p) => p.name),
    'setup_in_blender.py',
    ...passportEntries.map((p) => p.name),
    'manifest.json',
    'LICENSE-EXPORT.txt',
  ];
  const manifest = buildManifest(opts, 'blender-zip', glbResult.manifest.stats, files);
  const license = buildExportLicenseNotice({ appVersion: opts.appVersion, worldName: opts.worldName, placeName: opts.placeName });

  const blob = createZipBlob([
    { name: glbFilename, data: glbBytes },
    { name: 'setup_in_blender.py', data: blenderScript },
    ...physics,
    ...passportEntries,
    { name: 'manifest.json', data: JSON.stringify(manifest, null, 2) },
    { name: 'LICENSE-EXPORT.txt', data: license },
  ]);
  return { blob, filename: zipFilename, byteLength: blob.size, manifest, blenderScript };
}

/** Dispatch helper across `.glb`, `.stl`, and Blender Bundle `.zip`. */
export function exportScene(inputs: SceneExportInputs, opts: SceneExportOptions): Promise<SceneExportResult> {
  if (opts.format === 'stl') return exportSceneToStl(inputs, opts);
  if (opts.format === 'blender-zip') return exportSceneToBlenderZip(inputs, opts);
  return exportSceneToGlb(inputs, opts);
}

/** Trigger a browser file download for an exported Blob and revoke its object URL safely afterward. */
export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
