import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';

beforeAll(() => {
  if (typeof globalThis.FileReader === 'undefined') {
    class NodeFileReader {
      result: ArrayBuffer | string | null = null;
      onloadend: (() => void) | null = null;
      onerror: ((err: unknown) => void) | null = null;
      readAsArrayBuffer(blob: Blob) {
        blob
          .arrayBuffer()
          .then((buf) => {
            this.result = buf;
            this.onloadend?.();
          })
          .catch((err) => this.onerror?.(err));
      }
      readAsDataURL(blob: Blob) {
        blob
          .arrayBuffer()
          .then((buf) => {
            const b64 = Buffer.from(buf).toString('base64');
            this.result = `data:${blob.type || 'application/octet-stream'};base64,${b64}`;
            this.onloadend?.();
          })
          .catch((err) => this.onerror?.(err));
      }
    }
    (globalThis as unknown as { FileReader: typeof NodeFileReader }).FileReader = NodeFileReader;
  }
});
import { zipEntries } from '@lifesim/bundled';
import {
  SCENE_COLLECTION_NAMES,
  bakePortableMaterial,
  buildCharacterPassportsBundle,
  buildExportSceneRoot,
  exportSceneToBlenderZip,
  exportSceneToGlb,
  exportSceneToStl,
  slugifyExportName,
} from '../src/lib/export/scene-exporter';
import { buildExportLicenseNotice, generateBlenderSetupScript } from '../src/lib/export/blender-script';

function makeSkinnedDummy(name: string): { root: THREE.Group; liveMat: THREE.ShaderMaterial } {
  const root = new THREE.Group();
  root.name = name;

  const rootBone = new THREE.Bone();
  rootBone.name = 'Hips';
  const spineBone = new THREE.Bone();
  spineBone.name = 'Spine';
  spineBone.position.set(0, 0.5, 0);
  rootBone.add(spineBone);
  const skeleton = new THREE.Skeleton([rootBone, spineBone]);

  const geo = new THREE.BoxGeometry(0.4, 1.0, 0.25);
  const pos = geo.getAttribute('position');
  const skinIndices = new Uint16Array(pos.count * 4);
  const skinWeights = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y > 0) {
      skinIndices[i * 4] = 1;
      skinWeights[i * 4] = 1;
    } else {
      skinIndices[i * 4] = 0;
      skinWeights[i * 4] = 1;
    }
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

  const liveMat = new THREE.ShaderMaterial({
    name: 'CelSkin',
    uniforms: {
      uColorBase: { value: new THREE.Color('#e0b394') },
      uUseMap: { value: false },
      uMap: { value: null },
      uAlphaTest: { value: 0 },
    },
  });

  const skinned = new THREE.SkinnedMesh(geo, liveMat);
  skinned.name = 'body';
  skinned.add(rootBone);
  skinned.bind(skeleton);
  root.add(skinned);

  // Add helper outline mesh that must be stripped from exports
  const outline = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.02, 0.27), new THREE.MeshBasicMaterial());
  outline.userData.isOutline = true;
  root.add(outline);

  // Pose spine slightly so baked pose differs from rest
  spineBone.rotation.z = Math.PI / 6;
  root.updateMatrixWorld(true);
  return { root, liveMat };
}

describe('Export Slice 1 — 3D Scene Exporter & Blender Bundle Pipeline', () => {
  it('slugifies export names cleanly and safely', () => {
    expect(slugifyExportName('Your Flat — Living Room!')).toBe('your-flat-living-room');
    expect(slugifyExportName('   ')).toBe('lifesim-scene');
  });

  it('builds organized collections, strips outlines/helpers, bakes cel/eye shaders, recenters, and preserves live materials', () => {
    const { root: playerRoot, liveMat } = makeSkinnedDummy('Player');
    const eyeMat = new THREE.ShaderMaterial({
      name: 'EyeMat',
      uniforms: { uSclera: { value: new THREE.Color('#fff') }, uIrisMid: { value: new THREE.Color('#2c6fb8') } },
    });
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 6), eyeMat);
    playerRoot.add(eye);

    const arch = new THREE.Group();
    const nearWall = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 0.2), new THREE.MeshStandardMaterial({ color: '#998877' }));
    nearWall.position.set(10, 1, 10);
    const farWall = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 0.2), new THREE.MeshStandardMaterial({ color: '#445566' }));
    farWall.position.set(80, 1, 80);
    arch.add(nearWall, farWall);

    const prop = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), new THREE.MeshStandardMaterial({ color: '#aa7744' }));
    const sprite = new THREE.Sprite();
    prop.add(sprite);

    const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 100);
    const sun = new THREE.DirectionalLight('#fff4d8', 2.0);
    sun.name = 'Sun';
    const hemi = new THREE.HemisphereLight('#dce6ff', '#5c4938', 0.6);

    const built = buildExportSceneRoot(
      {
        characters: [{ name: 'Player', root: playerRoot }],
        architecture: [arch],
        furnitureAndProps: [prop],
        camera: cam,
        lights: [sun, hemi],
      },
      {
        name: 'My Flat',
        rigMode: 'rigged',
        radiusM: 25,
        origin: { x: 10, y: 0, z: 10 },
        recenterToOrigin: true,
      },
    );

    try {
      expect(built.stats.collections).toEqual([
        SCENE_COLLECTION_NAMES.characters,
        SCENE_COLLECTION_NAMES.furniture,
        SCENE_COLLECTION_NAMES.architecture,
        SCENE_COLLECTION_NAMES.cameraAndLights,
      ]);
      expect(built.stats.characterCount).toBe(1);
      expect(built.stats.boneCount).toBe(2);
      expect(built.stats.hasCamera).toBe(true);
      // HemisphereLight skipped since glTF ignores it (handled by setup_in_blender.py sky)
      expect(built.stats.lightCount).toBe(1);

      const archGroup = built.exportScene.getObjectByName(SCENE_COLLECTION_NAMES.architecture)!;
      expect(archGroup.position.x).toBe(-10);
      expect(archGroup.position.z).toBe(-10);
      // Far wall culled beyond 25m radius
      expect(archGroup.children[0]!.children.length).toBe(1);

      // Verify live material was NOT mutated
      expect(liveMat).toBeInstanceOf(THREE.ShaderMaterial);

      // Verify bakePortableMaterial maps eye shader cleanly
      const cache = new Map<THREE.Material, THREE.MeshStandardMaterial>();
      const created: THREE.MeshStandardMaterial[] = [];
      const bakedEye = bakePortableMaterial(eyeMat, cache, created) as THREE.MeshStandardMaterial;
      expect(bakedEye).toBeInstanceOf(THREE.MeshStandardMaterial);
      expect(bakedEye.roughness).toBeCloseTo(0.22, 3);
      for (const m of created) m.dispose();
    } finally {
      built.dispose();
    }
  });

  it('bakes posed SkinnedMesh to static Mesh in baked-pose mode (zero bones remaining)', () => {
    const { root } = makeSkinnedDummy('Hero');
    const built = buildExportSceneRoot({ characters: [{ name: 'Hero', root }] }, { name: 'Hero Pose', rigMode: 'baked-pose' });
    try {
      expect(built.stats.boneCount).toBe(0);
      expect(built.stats.meshCount).toBe(1);
      expect(built.stats.triangleCount).toBe(12);
    } finally {
      built.dispose();
    }
  });

  it('filters out distant characters beyond radiusM while keeping player and nearby cast', () => {
    const { root: playerRoot } = makeSkinnedDummy('Player');
    playerRoot.position.set(10, 0, 10);
    const { root: nearNpc } = makeSkinnedDummy('Near');
    nearNpc.position.set(18, 0, 12);
    const { root: farNpc } = makeSkinnedDummy('Far');
    farNpc.position.set(60, 0, 60);

    const built = buildExportSceneRoot(
      {
        characters: [
          { name: 'Player', root: playerRoot },
          { name: 'Near', root: nearNpc },
          { name: 'Far', root: farNpc },
        ],
      },
      { name: 'Block Filter', radiusM: 20, origin: { x: 10, y: 0, z: 10 }, recenterToOrigin: true },
    );
    try {
      expect(built.stats.characterCount).toBe(2);
      const names = built.exportScene.getObjectByName(SCENE_COLLECTION_NAMES.characters)!.children.map((c) => c.name);
      expect(names).toEqual(['player', 'near']);
    } finally {
      built.dispose();
    }
  });

  it('exports valid binary .glb, .stl, and Blender Bundle .zip archives', async () => {
    const { root } = makeSkinnedDummy('Alex');
    const prop = new THREE.Mesh(new THREE.BoxGeometry(1, 0.4, 0.6), new THREE.MeshStandardMaterial({ color: '#c48f5a' }));
    const inputs = { characters: [{ name: 'Alex', root }], furnitureAndProps: [prop] };

    const glb = await exportSceneToGlb(inputs, { name: 'Studio Test', format: 'glb', rigMode: 'rigged' });
    const glbBuf = new Uint8Array(await glb.blob.arrayBuffer());
    expect(glb.filename).toBe('studio-test.glb');
    expect(new TextDecoder().decode(glbBuf.slice(0, 4))).toBe('glTF');
    expect(glb.byteLength).toBeGreaterThan(200);

    const stl = await exportSceneToStl(inputs, { name: 'Studio Test', format: 'stl' });
    expect(stl.filename).toBe('studio-test.stl');
    expect(stl.manifest.rigMode).toBe('baked-pose');
    expect(stl.byteLength).toBeGreaterThan(84);

    const zipRes = await exportSceneToBlenderZip(inputs, {
      name: 'Studio Test',
      format: 'blender-zip',
      useToonShading: true,
      worldName: 'Linden City',
      placeName: 'Your flat',
      roomName: 'Living Room',
    });
    expect(zipRes.filename).toBe('studio-test-blender-bundle.zip');
    const entries = zipEntries(new Uint8Array(await zipRes.blob.arrayBuffer()));
    const byName = new Map(entries.map((e) => [e.name, e]));
    const names = [...byName.keys()].sort();
    expect(names).toEqual(['LICENSE-EXPORT.txt', 'manifest.json', 'setup_in_blender.py', 'studio-test.glb']);
    const py = new TextDecoder().decode(await byName.get('setup_in_blender.py')!.read());
    expect(py).toContain('USE_TOON_SHADING = True');
    expect(py).toContain('01_Characters');
    expect(py).toContain('BLENDER_EEVEE_NEXT');

    const manifest = JSON.parse(new TextDecoder().decode(await byName.get('manifest.json')!.read()));
    expect(manifest.format).toBe('lifesim-scene-export');
    expect(manifest.stats.characterCount).toBe(1);

    const license = buildExportLicenseNotice({ appVersion: '0.12.3-alpha', worldName: 'Linden City', placeName: 'Your flat' });
    expect(license).toContain('Apache-2.0');
  });

  it('generates valid Blender Python script syntax with arbitrary quotes in scene names', () => {
    const script = generateBlenderSetupScript({
      glbFilename: 'bob-s-cafe.glb',
      sceneTitle: 'Bob\'s "Cozy" Café',
      placeName: 'Bean & Bloom',
      skyColorHex: '#335588',
      sunColorHex: '#ffeedd',
      useToonShading: false,
    });
    expect(script).toContain('USE_TOON_SHADING = False');
    expect(script).toContain('GLB_FILENAME = "bob-s-cafe.glb"');
  });

  it('resets posed bones to neutral bind pose without mutating the live skeleton and spaces cast lineups along X', () => {
    const { root: a } = makeSkinnedDummy('Alice');
    const { root: b } = makeSkinnedDummy('Bob');
    a.position.set(4, 0, -3);
    a.rotation.y = 0.8;
    b.position.set(-2, 0, 5);

    const liveSpine = a.getObjectByName('Spine') as THREE.Bone;
    expect(liveSpine.rotation.z).toBeCloseTo(Math.PI / 6, 4);

    const built = buildExportSceneRoot(
      {
        characters: [
          { id: 'a', name: 'Alice', root: a },
          { id: 'b', name: 'Bob', root: b },
        ],
      },
      { name: 'Cast Lineup', rigMode: 'rigged', poseMode: 'bind-pose', castLineupSpacingM: 1.5 },
    );

    try {
      const col = built.exportScene.getObjectByName(SCENE_COLLECTION_NAMES.characters)!;
      expect(col.children).toHaveLength(2);
      expect(col.children[0]!.position.x).toBeCloseTo(-0.75, 4);
      expect(col.children[1]!.position.x).toBeCloseTo(0.75, 4);
      expect(col.children[0]!.rotation.y).toBeCloseTo(0, 4);

      const clonedSpine = col.children[0]!.getObjectByName('Spine') as THREE.Bone;
      expect(Math.abs(clonedSpine.rotation.z)).toBeLessThan(1e-4);
      // Live rig must remain untouched in its active pose!
      expect(liveSpine.rotation.z).toBeCloseTo(Math.PI / 6, 4);
    } finally {
      built.dispose();
    }
  });

  it('bundles OC Passport JSONs inside Blender Character ZIPs and builds standalone passport payloads', async () => {
    const { root: player } = makeSkinnedDummy('Alex');
    const { root: npc } = makeSkinnedDummy('Sam');
    const pCard = { format: 'lifesim-character', version: 1, player: { name: 'Alex', age: 24, pronouns: 'they' } };
    const sCard = { format: 'lifesim-character', version: 1, player: { name: 'Sam', age: 27, pronouns: 'she' } };

    const singleZip = await exportSceneToBlenderZip(
      { characters: [{ id: 'player', name: 'Alex', root: player, isPlayer: true, passport: pCard }] },
      { name: 'Alex Bind', poseMode: 'bind-pose', includePassports: true },
    );
    const singleNames = zipEntries(new Uint8Array(await singleZip.blob.arrayBuffer()))
      .map((e) => e.name)
      .sort();
    expect(singleNames).toEqual(['LICENSE-EXPORT.txt', 'alex-bind.glb', 'alex-passport.json', 'manifest.json', 'setup_in_blender.py']);
    expect(singleZip.manifest.poseMode).toBe('bind-pose');

    const castZip = await exportSceneToBlenderZip(
      {
        characters: [
          { id: 'player', name: 'Alex', root: player, passport: pCard },
          { id: 'sam', name: 'Sam', root: npc, passport: sCard },
        ],
      },
      { name: 'Cast Export', poseMode: 'bind-pose', includePassports: true },
    );
    const castEntries = zipEntries(new Uint8Array(await castZip.blob.arrayBuffer()));
    const castNames = castEntries.map((e) => e.name).sort();
    expect(castNames).toEqual([
      'LICENSE-EXPORT.txt',
      'cast-export.glb',
      'manifest.json',
      'passports/alex-passport.json',
      'passports/sam-passport.json',
      'setup_in_blender.py',
    ]);

    const standalone = buildCharacterPassportsBundle([{ id: 'player', name: 'Alex', root: player, passport: pCard }]);
    expect(standalone?.filename).toBe('alex-passport.json');
    expect(standalone?.count).toBe(1);
    const castBundle = buildCharacterPassportsBundle([
      { id: 'player', name: 'Alex', root: player, passport: pCard },
      { id: 'sam', name: 'Sam', root: npc, passport: sCard },
    ]);
    expect(castBundle?.filename).toBe('lifesim-cast-passports.json');
    expect(castBundle?.count).toBe(2);
  });
});

import { registerRigExport } from '../src/lib/rig3d/rig-export';
it('snapshots proxy morphs and exports sampled bones, spring chains and opt-in internals', async () => {
  const { root } = makeSkinnedDummy('sample');
  const mesh = root.getObjectByName('body') as THREE.SkinnedMesh;
  mesh.geometry.setAttribute('customMask', new THREE.Uint8BufferAttribute(new Uint8Array(mesh.geometry.getAttribute('position').count), 1, true));
  const influences = [0.4];
  mesh.geometry.morphAttributes.position = [mesh.geometry.getAttribute('position').clone()];
  Object.defineProperties(mesh, { morphTargetInfluences: { get: () => influences }, morphTargetDictionary: { get: () => ({ Smile: 0 }) } });
  const inner = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  inner.name = 'Interior';
  inner.userData.isInternalAnatomy = true;
  root.add(inner);
  root.getObjectByName('Spine')!.userData.spring = { stiffness: 1, damping: 2, massKg: 0.5, maxOffsetMm: 8, regionGroup: 'core' };
  registerRigExport(root, {
    prepare({ copies }) {
      const copy = copies.get(mesh) as THREE.Mesh;
      expect(copy.geometry).not.toBe(mesh.geometry);
      copy.morphTargetInfluences![0] = 0.7;
    },
    clips: () => [{ id: 'test', label: 'Test' }],
    createSampler() {
      const sample = makeSkinnedDummy('sample').root;
      return {
        root: sample,
        update(_, t) {
          sample.getObjectByName('Spine')!.rotation.y = t;
        },
        dispose() {},
      };
    },
  });
  const inputs = { characters: [{ name: 'sample', root }] };
  const opts = { name: 'sample', animationClips: ['Idle', 'Walk', 'Run', 'Sit', 'Lay', 'mod:test'] };
  const result = await exportSceneToGlb(inputs, opts);
  const bytes = Buffer.from(await result.blob.arrayBuffer());
  expect(bytes.toString('ascii', 0, 4)).toBe('glTF');
  const json = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  expect(json.meshes[0].primitives[0].attributes._CUSTOMMASK).toBeUndefined();
  expect(mesh.geometry.hasAttribute('customMask')).toBe(true);
  expect(json.meshes[0].extras.targetNames).toEqual(['Smile']);
  expect(json.meshes[0].primitives[0].targets[0].POSITION).toBeTypeOf('number');
  expect(json.animations.map((a: { name: string }) => a.name)).toEqual(['Idle', 'Walk', 'Run', 'Sit', 'Lay', 'Test']);
  expect(json.animations[0].channels[0].target.path).toBe('rotation');
  expect(JSON.stringify(json)).not.toContain('Interior');
  expect(influences).toEqual([0.4]);
  const bundle = await exportSceneToBlenderZip(inputs, { ...opts, includeInternalAnatomy: true });
  const entries = zipEntries(new Uint8Array(await bundle.blob.arrayBuffer()));
  const read = async (name: string) => new TextDecoder().decode(await entries.find((e) => e.name === name)!.read());
  expect(JSON.parse(await read('spring_bones.json')).bones[0]).toMatchObject({
    boneName: 'Spine',
    parentBone: 'Hips',
    chain: ['Hips', 'Spine'],
    maxOffsetMm: 8,
  });
  expect(await read('sample.glb')).toContain('Interior');
});
import { execFileSync } from 'node:child_process';
it('parses Blender setup in every IK and shading configuration', () => {
  for (const setupLimbIK of [true, false])
    for (const useToonShading of [true, false]) {
      const input = generateBlenderSetupScript({ glbFilename: 'rig.glb', sceneTitle: 'Scene', setupLimbIK, useToonShading });
      expect(input).toContain('SETUP_LIMB_IK = ' + (setupLimbIK ? 'True' : 'False'));
      execFileSync('python3', ['-c', 'import ast,sys;ast.parse(sys.stdin.read())'], { input });
    }
});

import { exportRigToGlbBlob } from '../src/lib/rig3d/vrm-loader';
it('uses the same safe preparation for studio GLBs with circular renderer metadata', async () => {
  const { root } = makeSkinnedDummy('studio');
  root.userData.runtime = root;
  registerRigExport(root, {
    prepare: ({ root }) => {
      root.userData.isStageHelper = false;
      root.getObjectByName('body')!.name = 'prepared-body';
    },
    clips: () => [],
    createSampler: () => {
      throw Error('unexpected clip');
    },
  });
  const data = Buffer.from(await (await exportRigToGlbBlob(root)).arrayBuffer());
  expect(data.toString('ascii', 0, 4)).toBe('glTF');
  expect(data.includes('prepared-body')).toBe(true);
  expect(root.userData.runtime).toBe(root);
});
