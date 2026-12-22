import { bindFaceMarks } from '../src/lib/rig3d/skin-ink';
import { expect, it } from 'vitest';
import * as THREE from 'three';
import { decodeMark, encodeMark, resolveArtStyle, rigPaletteFromVisualSpec, type SkinMark } from '@lifesim/bundled';
import { buildProceduralAnimeRig, evaluateUniversalHuman, resolveStyleProfile } from '../src/lib/rig3d';
import { applyLiveFaceExpressions, buildHeadGeometry, buildTorsoSkinGeometry } from '../src/lib/rig3d/universal-human-data';
import { skinPoint, fittedMark, registerMarkSurface, fitExtension } from '../src/lib/rig3d/skin-pick';

const render = resolveArtStyle('soft-anime-cel').render;
function body(heightPct: string) {
  return evaluateUniversalHuman(rigPaletteFromVisualSpec({ heightPct }, { age: 24 }), render, resolveStyleProfile(render));
}

it.each(['head', 'torso'] as const)('follows a picked %s face after saving, resizing and restoring height', (part) => {
  const ev = body('100');
  const triangles = part === 'head' ? ev.asset.headTris : ev.asset.torsoTris;
  const mesh = new THREE.Mesh(part === 'head' ? buildHeadGeometry(ev) : buildTorsoSkinGeometry(ev), new THREE.MeshBasicMaterial());
  mesh.material.userData.markSurface = true;
  registerMarkSurface(mesh, part, triangles);
  const [a, b, c] = Array.from(triangles.slice(30, 33));
  const hit = skinPoint({
    object: mesh,
    point: new THREE.Vector3(),
    distance: 0,
    face: { a, b, c, normal: new THREE.Vector3(), materialIndex: 0 },
    barycoord: new THREE.Vector3(0.5, 0.25, 0.25),
  })!;
  expect(hit.anchor).toEqual({ part, face: 10, b: 0.25, c: 0.25 });
  const mark: SkinMark = { ...hit, kind: 'laceration', size: 120, angle: 359, color: '#562255', days: 730 };
  const encoded = encodeMark(mark);
  expect(encoded.length).toBeLessThanOrEqual(48);
  const saved = decodeMark(encoded)!;
  expect(encodeMark(saved)).toBe(encoded);
  for (const height of ['82', '118', '100']) {
    const next = body(height);
    const mapped = fittedMark(saved, next);
    const src = part === 'head' ? next.asset.headSrc : next.asset.torsoSrc;
    const target = new THREE.Vector3();
    for (const [i, weight] of [0.5, 0.25, 0.25].entries())
      target.addScaledVector(new THREE.Vector3().fromArray(next.bodyPos, 3 * src[triangles[30 + i]!]!), weight);
    expect(target.distanceTo(new THREE.Vector3(...mapped.point))).toBeLessThan(0.0002);
    expect(Math.hypot(...mapped.normal)).toBeCloseTo(1, 6);
  }
  const legacy = decodeMark(encodeMark({ ...mark, anchor: undefined }))!;
  expect(fittedMark(legacy, ev)).toEqual(legacy);
  const malformed = encoded.split('.');
  malformed[6] = 'zz';
  expect(decodeMark(malformed.join('.'))).toBeUndefined();
  mesh.geometry.dispose();
  mesh.material.dispose();
});

it('preserves the skin sample through jaw motion without changing the lighting mask', () => {
  const ev = body('100');
  const head = buildHeadGeometry(ev);
  const lashes = new THREE.BufferGeometry();
  lashes.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ev.lashPos), 3));
  const mask = head.getAttribute('aFaceFlatMask');
  const p = head.getAttribute('position');
  const n = head.getAttribute('normal');
  const id = 2857;
  const rest = new THREE.Vector3().fromBufferAttribute(p, id);
  const normal = new THREE.Vector3().fromBufferAttribute(n, id);
  bindFaceMarks(head);
  const values = head.getAttribute('aFaceFlatMask');
  const normals = head.getAttribute('nailBed');
  const before = new Float32Array(values.array);
  for (const amount of [0, 0.5, 1, 0.5, 0]) {
    applyLiveFaceExpressions(ev, head, lashes, { expr_mouth_open: amount });
    expect(values.getX(id)).toBe(mask.getX(id));
    expect([values.getY(id), values.getZ(id), values.getW(id)]).toEqual(rest.toArray());
    expect(new THREE.Vector3().fromBufferAttribute(normals, id)).toEqual(normal);
    expect(normals.getW(id)).toBe(-1);
    if (amount === 1) expect(new THREE.Vector3().fromBufferAttribute(p, id).distanceTo(rest)).toBeGreaterThan(0.01);
  }
  expect(values.array).toEqual(before);
  expect(new THREE.Vector3().fromBufferAttribute(p, id)).toEqual(rest);
});

it('refits a saved mark to just the chosen wing through movement and changes of model', () => {
  const create = (speciesModel: 'dragonkin' | 'fox' | 'pixie', heightPct: string, skinMark1?: string) =>
    buildProceduralAnimeRig(rigPaletteFromVisualSpec({ speciesModel, heightPct, skinMark1 }, { age: 24 }), render);
  const original = create('dragonkin', '100');
  let encoded: string;
  try {
    const mesh = original.root.getObjectByName('species_wing_R_0') as THREE.SkinnedMesh;
    const index = mesh.geometry.index!;
    const faceIndex = 390;
    const hit = skinPoint({
      object: mesh,
      faceIndex,
      distance: 1,
      point: new THREE.Vector3(),
      face: { a: index.getX(1170), b: index.getX(1171), c: index.getX(1172), normal: new THREE.Vector3(), materialIndex: 0 },
      barycoord: new THREE.Vector3(0.25, 0.5, 0.25),
    })!;
    expect(hit.anchor).toEqual({ part: 'extension', host: 181, face: faceIndex, b: 0.5, c: 0.25 });
    encoded = encodeMark({ ...hit, size: 24, days: 0, angle: 23, color: '#9070df', kind: 'tattoo' });
  } finally {
    original.dispose();
  }
  const mark = decodeMark(encoded)!;
  for (const species of ['fox', 'pixie', 'dragonkin'] as const) {
    const rig = create(species, '118', encoded);
    try {
      const marked: string[] = [];
      rig.root.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (!mesh.isMesh) return;
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        if (materials.some((m) => (m as THREE.MeshStandardMaterial).defines?.SKIN_MARK_ROWS || m.userData.skinMarks)) marked.push(mesh.name);
      });
      expect(marked).toEqual(species === 'dragonkin' ? ['species_wing_R_0'] : []);
      if (species !== 'dragonkin') continue;
      const target = rig.root.getObjectByName('species_wing_R_0') as THREE.SkinnedMesh;
      expect(fitExtension(rig.root.getObjectByName('species_wing_L_0') as THREE.Mesh, mark)).toBeUndefined();
      const rest = fitExtension(target, mark)!;
      expect(rest.point.every(Number.isFinite)).toBe(true);
      expect(Math.hypot(...rest.normal)).toBeCloseTo(1, 6);
      for (const t of [0, 0.25, 0.5, 0.75, 1]) {
        rig.update(1 / 60, t);
        expect(fitExtension(target, mark)).toEqual(rest);
      }
    } finally {
      rig.dispose();
    }
  }
});

it('keeps the eight arachne sockets in the shell and the forearms clear of the knees', () => {
  for (const heightPct of ['82', '100', '118']) {
    const rig = buildProceduralAnimeRig(
      rigPaletteFromVisualSpec({ speciesModel: 'arachne-insectoid', heightPct }, { age: 24, dressState: 'clothed' }),
      render,
    );
    try {
      const mesh = (suffix: string) => rig.root.getObjectByName('species_arachne_' + suffix) as THREE.Mesh;
      rig.update(0, 0);
      rig.root.updateMatrixWorld(true);
      const shells = [mesh('abdomen'), mesh('waist_bridge')];
      const body = rig.root.getObjectByName('torso_skin') as THREE.SkinnedMesh;
      const segments: THREE.Mesh[] = [];
      const ray = new THREE.Raycaster();
      for (let i = 0; i < 8; ++i) {
        const coxa = mesh('leg_' + i + '_coxa');
        const p = coxa.getWorldPosition(new THREE.Vector3());
        ray.set(p, new THREE.Vector3(0.32, 0.61, 0.72).normalize());
        expect(shells.some((m) => ray.intersectObject(m, false).length % 2 === 1)).toBe(true);
        for (const seg of ['coxa', 'femur', 'tibia']) {
          const m = mesh('leg_' + i + '_' + seg);
          segments.push(m);
          const idx = m.geometry.index!;
          const hit = skinPoint({
            object: m,
            faceIndex: 12,
            distance: 1,
            point: p,
            face: { a: idx.getX(36), b: idx.getX(37), c: idx.getX(38), normal: p, materialIndex: 0 },
            barycoord: new THREE.Vector3(0.4, 0.3, 0.3),
          })!;
          const saved = decodeMark(encodeMark({ ...hit, kind: 'scar', angle: 0, days: 0, size: 12, color: '#554477' }))!;
          expect(fitExtension(m, saved)).toBeDefined();
          expect(fitExtension(mesh('leg_' + (i ^ 1) + '_' + seg), saved)).toBeUndefined();
        }
      }
      const a = new THREE.Vector3(),
        b = new THREE.Vector3(),
        c = new THREE.Vector3(),
        v = new THREE.Vector3();
      for (const m of [...segments, ...shells]) {
        const pos = m.geometry.attributes.position!,
          idx = m.geometry.index!;
        let peak = 0;
        for (let i = 0; i < idx.count; i += 3) {
          a.fromBufferAttribute(pos, idx.getX(i));
          b.fromBufferAttribute(pos, idx.getX(i + 1));
          c.fromBufferAttribute(pos, idx.getX(i + 2));
          const longest = Math.max(a.distanceToSquared(b), a.distanceToSquared(c), b.distanceToSquared(c));
          peak = Math.max(peak, longest / b.sub(a).cross(c.sub(a)).length());
        }
        expect(peak, m.name).toBeLessThan(8);
      }
      const joints = body.geometry.getAttribute('skinIndex');
      const hands = Array.from(new Set(body.geometry.index!.array)).filter((i) =>
        /Forearm|Hand|Thumb|Index|Middle|Ring|Pinky/.test(body.skeleton.bones[joints.getX(i)]!.name),
      );
      expect(hands.length).toBeGreaterThan(100);
      const line = new THREE.Line3();
      for (let i = 0; i < 2; i++) {
        mesh('leg_' + i + '_coxa').getWorldPosition(line.start);
        mesh('leg_' + i + '_femur').getWorldPosition(line.end);
        for (const radius of [0.0354, 0.022]) {
          let clearance = Infinity;
          for (const id of hands) {
            body.getVertexPosition(id, v).applyMatrix4(body.matrixWorld);
            clearance = Math.min(clearance, line.closestPointToPoint(v, true, a).distanceTo(v) - radius);
          }
          expect(clearance, heightPct + ' leg ' + i + ' radius ' + radius).toBeGreaterThan(0);
          line.start.copy(line.end);
          mesh('leg_' + i + '_tibia').getWorldPosition(line.end);
        }
      }
    } finally {
      rig.dispose();
    }
  }
}, 30000);

it.each(['tattoo', 'adhesive'] as const)('retains the %s layer above a reflective fin through a rebuild', (kind) => {
  const create = (skinMark1?: string) =>
    buildProceduralAnimeRig(
      rigPaletteFromVisualSpec(
        {
          speciesModel: 'merfolk',
          surfaceMedium: 'titanium',
          skinMark1,
          heightPct: skinMark1 ? '118' : '100',
        },
        { age: 24 },
      ),
      render,
    );
  const initial = create();
  const part = 'species_merfolk_fin_0';
  let saved: string;
  try {
    const mesh = initial.root.getObjectByName(part) as THREE.SkinnedMesh;
    const index = mesh.geometry.index!;
    const hit = skinPoint({
      object: mesh,
      faceIndex: 602,
      distance: 1,
      point: new THREE.Vector3(),
      barycoord: new THREE.Vector3(0.2, 0.4, 0.4),
      face: { a: index.getX(1806), b: index.getX(1807), c: index.getX(1808), normal: new THREE.Vector3(), materialIndex: 0 },
    })!;
    expect(hit.anchor).toMatchObject({ host: 201, face: 602 });
    saved = encodeMark({ ...hit, kind, size: 32, days: 0, color: '#240933', angle: 34 });
  } finally {
    initial.dispose();
  }
  const rig = create(saved);
  try {
    const mesh = rig.root.getObjectByName(part) as THREE.SkinnedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    const shader = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    };
    mesh.material.onBeforeCompile(shader as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
    expect(shader.uniforms.uSurfaceMedium!.value).toBe(11);
    expect(shader.uniforms.uSkinMarks!.value).toHaveLength(4);
    expect(shader.fragmentShader.lastIndexOf('tattooWeight')).toBeGreaterThan(shader.fragmentShader.indexOf('vec3 alloy'));
    const mark = decodeMark(saved)!;
    const rest = fitExtension(mesh, mark)!;
    expect(rest.point.every(Number.isFinite)).toBe(true);
    rig.setAnimationState!({ bodyLoop: 'aquatic-swim' });
    for (let i = 0; i < 32; i++) {
      rig.update(1 / 30, i / 30);
      expect(fitExtension(mesh, mark)).toEqual(rest);
    }
  } finally {
    rig.dispose();
  }
});
