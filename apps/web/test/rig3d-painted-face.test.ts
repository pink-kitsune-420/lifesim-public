import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import {
  buildProceduralAnimeRig,
  createInkIdMaterial,
  INK_ATTR,
  INK_TAPER_ATTR,
  lipSeam,
  NEUTRAL_FACE,
  paintedFaceViewWeights,
  type InkFaceWindows,
  type PaintedFace,
} from '../src/lib/rig3d';
import { getUniversalHumanAsset } from '../src/lib/rig3d/universal-human-data';
import { preprocessDefines } from './shader-test-utils';

// Phase 4: the anime styles paint the puppet's face (eyes, brows, nose tick, mouth, blush) onto the 3D head, with
// angle cheats that blend continuously; hair gets flat fills and a shine band; editorial realism is untouched.

type Style = Parameters<typeof resolveArtStyle>[0];

function build(style: Style, traits: Record<string, string> = {}) {
  const pal = rigPaletteFromVisualSpec({ topStyle: 'tee', bottomStyle: 'jeans', hairBack: 'low-ponytail', ...traits } as never, {
    actorId: 'face-test',
    age: 30,
    dressState: 'clothed',
  });
  return buildProceduralAnimeRig(pal, resolveArtStyle(style).render);
}
const painted = (rig: ReturnType<typeof build>) => rig.paintedFace as PaintedFace | null | undefined;

/** A 2D context that accepts any call (the test runs without a DOM); records how many strokes and fills it got. */
function fakeDocument() {
  const calls = { draw: 0, curves: [] as number[], gradients: [] as string[][] };
  let startX = 0;
  let alpha = 1;
  const any: object = new Proxy(function () {}, {
    get: (_t, k) => (k === 'canvas' ? canvas : k === Symbol.toPrimitive ? () => 0 : any),
    apply: () => any,
    set: () => true,
  });
  const ctx = new Proxy(
    {},
    {
      get: (_t, k) => {
        if (k === 'createRadialGradient')
          return (_x: number, _y: number, _r: number, _cx: number, _cy: number, radius: number) => {
            const stops: string[] = [];
            // The skin atlas uses these radii for the lower lip crease and chin shadow.
            if (canvas.width === 1024 && (radius === 26 || radius === 62)) calls.gradients.push(stops);
            return { addColorStop: (_offset: number, color: string) => stops.push(color) };
          };
        if (k === 'stroke' || k === 'fill' || k === 'fillRect') return () => void calls.draw++;
        if (k === 'globalAlpha') return alpha;
        if (k === 'moveTo')
          return (x: number) => {
            startX = x;
          };
        if (k === 'quadraticCurveTo')
          return (_cx: number, _cy: number, x: number, y: number) => {
            // Only a curve across the lower face, in the painter's head-centred canvas coordinates.
            if (startX < 0 && x > 0 && y > 60) calls.curves.push(x - startX);
          };
        if (k === 'measureText') return () => ({ width: 1 });
        return any;
      },
      set: (_t, k, v) => {
        if (k === 'globalAlpha') alpha = v;
        return true;
      },
    },
  );
  const canvas = { width: 0, height: 0, style: {}, getContext: () => ctx, addEventListener() {}, removeEventListener() {} };
  return { calls, document: { createElement: () => canvas } };
}

afterEach(() => vi.unstubAllGlobals());

describe('painted anime face (Phase 4)', () => {
  beforeEach(() => {
    vi.stubGlobal('document', fakeDocument().document);
  });

  it.each(['soft-anime-cel', 'semi-realistic-anime'] as const)('fits the complete painted %s skin shader into 16 vertex slots', (style) => {
    const rig = build(style);
    try {
      const head = rig.root.getObjectByName('head_skin') as THREE.SkinnedMesh<THREE.BufferGeometry, THREE.Material[]>;
      const mat = head.material[0]!;
      expect(mat.defines?.FACE_PAINT).toBe(1);
      expect((rig.root.getObjectByName('torso_skin') as THREE.Mesh).material).toBe(mat);
      const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
      mat.onBeforeCompile(shader as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
      const vertex = preprocessDefines(shader.vertexShader, new Set([...Object.keys(mat.defines ?? {}), 'USE_SKINNING']));
      expect(vertex).toContain('uFaceMouthWin');
      // Reserve six locations for Three's built-ins, as in the base skin material budget.
      const attributes = [...vertex.matchAll(/^\s*attribute\s+\S+\s+(\w+)\s*;/gm)].map((m) => m[1]);
      expect(attributes.length + 6, attributes.join(', ')).toBeLessThanOrEqual(16);
    } finally {
      rig.dispose();
    }
  });

  it('fades both chin shadows to transparent skin pigment without a pale ring', () => {
    const { document, calls } = fakeDocument();
    vi.stubGlobal('document', document);
    const rig = build('semi-realistic-anime', { skin: 'espresso' });
    try {
      expect(calls.gradients.length).toBeGreaterThanOrEqual(2);
      for (const [centre, edge] of calls.gradients) expect(edge).toBe(centre + '00');
    } finally {
      rig.dispose();
    }
  });

  it('keeps mesh eyes for custom optics and renderers without a canvas', () => {
    const checkMeshEyes = (traits: Record<string, string>) => {
      const rig = build('soft-anime-cel', traits);
      expect(rig.paintedFace).toBeNull();
      expect(rig.root.getObjectByName('lEyeBall')?.visible).toBe(true);
      rig.dispose();
    };
    checkMeshEyes({ leftOptic: 'camera' });
    checkMeshEyes({ rightIrisShape: 'diamond' });
    checkMeshEyes({ eyeLayout: 'third' });
    vi.unstubAllGlobals();
    checkMeshEyes({});
  });

  it('keeps a wink, pupil controls and makeup responsive while paused without restoring the meshes', () => {
    const rig = build('soft-anime-cel', { leftIrisTint: '#118822', rightIrisTint: '#770022' });
    const pf = painted(rig)!;
    const pose = (blinkL: number, pupilDilation: number) => {
      rig.setAnimationState!({ eyes: { gazeMode: 'manual', blinkL, blinkR: 0, pupilDilation } });
      rig.update(0, 0);
      return pf.stats.paints;
    };
    pose(0, 0);
    const steady = pose(0, 0);
    expect(pose(0, 0)).toBe(steady);
    expect(pose(0.02, 0)).toBe(steady + 1);
    expect(pose(0.021, 0)).toBe(steady + 2);
    expect(pose(1, 0)).toBe(steady + 3);
    expect(pose(1, 1)).toBe(steady + 4);
    rig.setMakeup!({ style: 'bold-liner' });
    expect(pf.stats.paints).toBe(steady + 5);
    rig.setHeadVisible!(false);
    rig.setHeadVisible!(true);
    rig.updateVisibility!();
    for (const name of ['lEyeBall', 'rEyeBall', 'eyelashes']) expect(rig.root.getObjectByName(name)?.visible).toBe(false);
    rig.dispose();
  });

  it('soft and semi anime paint the face: eyeballs and lashes hidden, correctives on the head, lid ink off', () => {
    for (const style of ['soft-anime-cel', 'semi-realistic-anime'] as const) {
      const rig = build(style);
      const pf = painted(rig);
      expect(pf, style).toBeTruthy();
      const head = rig.root.getObjectByName('head_skin') as THREE.SkinnedMesh;
      const names = (head.geometry.morphAttributes.position ?? []).map((a) => a.name);
      expect(names).toEqual(['paint_eye_fill', 'paint_nose_flat', 'paint_chin_sharp', 'paint_lips_flat', 'paint_lower_face', 'paint_profile_nose']);
      for (const n of ['lEyeBall', 'rEyeBall', 'eyelashes']) {
        const o = rig.root.getObjectByName(n);
        if (o) expect(o.visible, `${style} ${n}`).toBe(false);
      }
      // The line pass keeps the painted features quiet.
      const win = head.userData.inkFaceWindows as InkFaceWindows | undefined;
      expect(win).toBeTruthy();
      expect(win!.radii.x).toBeGreaterThan(0);
      expect(win!.mouth.z).toBeGreaterThan(0);
      rig.dispose();
    }
  });

  it('editorial realism keeps the realistic face: no painted face, eyeballs shown, no extra morphs or ink windows', () => {
    const rig = build('editorial-realism');
    expect(painted(rig) ?? null).toBeNull();
    const head = rig.root.getObjectByName('head_skin') as THREE.SkinnedMesh;
    expect((head.geometry.morphAttributes.position ?? []).some((a) => a.name.startsWith('paint_'))).toBe(false);
    expect(head.userData.inkFaceWindows).toBeUndefined();
    expect(rig.root.getObjectByName('lEyeBall')?.visible).toBe(true);
    rig.dispose();
  });

  it('angle cheats blend continuously: no step above 0.06 (bias 1 mm) per degree of yaw', () => {
    const keys = ['noseFlat', 'chinSharp', 'widenL', 'widenR', 'biasL', 'biasR'] as const;
    let prev = paintedFaceViewWeights(-Math.PI, 0);
    for (let d = -179; d <= 180; d++) {
      const w = paintedFaceViewWeights(THREE.MathUtils.degToRad(d), 0);
      for (const k of keys) expect(Math.abs(w[k] - prev[k]), `${k} at ${d}°`).toBeLessThan(k.startsWith('bias') ? 0.001 : 0.06);
      prev = w;
    }
    const front = paintedFaceViewWeights(0, 0);
    const threeQ = paintedFaceViewWeights(THREE.MathUtils.degToRad(-35), 0);
    const profile = paintedFaceViewWeights(THREE.MathUtils.degToRad(-90), 0);
    // Front: nose a tick, no jaw sharpening, eyes their own width.
    expect(front.noseFlat).toBeGreaterThan(0.95);
    expect(front.chinSharp).toBeLessThan(0.02);
    expect(front.widenL).toBeCloseTo(1, 5);
    // 3/4 (camera to the character's right): the far (left) eye widens and is biased over the nose bridge.
    expect(threeQ.widenL).toBeGreaterThan(1.15);
    expect(threeQ.widenR).toBe(1);
    expect(threeQ.biasL).toBeGreaterThan(threeQ.biasR);
    // Profile: the nose is back, the jaw sharp, and the far eye gives way.
    expect(profile.noseFlat).toBeLessThan(0.05);
    expect(profile.chinSharp).toBeGreaterThan(0.9);
    expect(profile.widenL).toBeLessThan(1.05);
    // Editorial amount: nothing at any angle.
    const none = paintedFaceViewWeights(0.6, 0, 0);
    expect([none.widenL, none.widenR]).toEqual([1, 1]);
    expect([none.noseFlat, none.chinSharp, none.biasL, none.biasR]).toEqual([0, 0, 0, 0]);
  });

  it('repaints on an expression change, not every frame', () => {
    const fake = fakeDocument();
    vi.stubGlobal('document', fake.document);
    const rig = build('soft-anime-cel');
    const pf = painted(rig)!;
    const before = pf.stats.paints;
    for (let i = 0; i < 5; i++) rig.update(1 / 30, i / 30);
    pf.paint(NEUTRAL_FACE);
    pf.paint(NEUTRAL_FACE);
    const steady = pf.stats.paints;
    pf.paint({ ...NEUTRAL_FACE, smile: 0.8 });
    expect(pf.stats.paints).toBe(steady + 1);
    pf.paint({ ...NEUTRAL_FACE, smile: 0.8 });
    expect(pf.stats.paints).toBe(steady + 1);
    expect(steady).toBeGreaterThanOrEqual(before);
    expect(fake.calls.draw).toBeGreaterThan(0);
    rig.dispose();
  });

  it('a muzzle keeps its own nose and mouth: no nose flattening, chin or nose/mouth windows', () => {
    const rig = build('soft-anime-cel', { speciesModel: 'anthro-canine' });
    const pf = painted(rig)!;
    expect(pf).toBeTruthy();
    const head = rig.root.getObjectByName('head_skin') as THREE.SkinnedMesh;
    const cam = new THREE.PerspectiveCamera(30, 1, 0.05, 30);
    cam.position.set(0, 1.6, 4);
    cam.lookAt(0, 1.6, 0);
    cam.updateMatrixWorld(true);
    rig.root.updateMatrixWorld(true);
    pf.view(cam, head.matrixWorld, [head]);
    expect(head.morphTargetInfluences![1]).toBe(0);
    expect(head.morphTargetInfluences![2]).toBe(0);
    expect(head.morphTargetInfluences!.slice(3)).toEqual([]);
    expect(pf.uniforms.uFaceLight.value).toBe(0);
    expect(pf.mouthOffset).toBeNull();
    const win = head.userData.inkFaceWindows as InkFaceWindows;
    expect(win.nose.z).toBe(0);
    expect(win.mouth.z).toBeLessThan(1e-5);
    expect(pf.uniforms.uFaceMouthWin.value.z).toBe(0);
    rig.dispose();
  });

  it('masks the projected cheek in both ink passes and restores it after either inspection', () => {
    const rig = build('soft-anime-cel');
    const id = createInkIdMaterial();
    try {
      const head = rig.root.getObjectByName('head_skin') as THREE.SkinnedMesh;
      const outline = rig.root.getObjectByName('head_skin_outline') as THREE.SkinnedMesh;
      const mask = head.geometry.getAttribute('aOutlineMask');
      const paintedMask = mask.array.slice();
      const depth = () => {
        id.onBeforeRender({} as THREE.WebGLRenderer, new THREE.Scene(), new THREE.Camera(), head.geometry, head, null!);
        return id.uniforms.uInkCheekDepth!.value as number;
      };
      expect(outline.geometry.getAttribute('aOutlineMask')).toBe(mask);
      const extent = depth();
      expect(extent).toBeGreaterThan(0.03);
      const frame = painted(rig)!.inkWindows.frame;
      for (const interiorPortId of ['mouth', 'digestive-study']) {
        rig.setInspectionVisibility!({ interiorPortId });
        expect(depth()).toBe(0);
        let changed = 0;
        for (let i = 0; i < mask.count; i++) {
          if (mask.getX(i) === paintedMask[i]) continue;
          const uv = new THREE.Vector3().fromBufferAttribute(head.geometry.getAttribute('position'), i).applyMatrix4(frame);
          expect(uv.z).toBeGreaterThan(-extent);
          expect(uv.y).toBeLessThan(0.6);
          expect(mask.getX(i)).toBeGreaterThan(paintedMask[i]!);
          changed++;
        }
        expect(changed).toBeGreaterThan(0);
        rig.setInspectionVisibility!({ interiorPortId: null });
        expect(depth()).toBe(extent);
        expect(mask.array).toEqual(paintedMask);
      }
    } finally {
      id.dispose();
      rig.dispose();
    }
  });

  it('rejects steep lining fragments on a painted jaw and leaves a muzzle alone', () => {
    for (const speciesModel of ['human', 'anthro-canine']) {
      const rig = build('soft-anime-cel', { speciesModel });
      try {
        const head = rig.root.getObjectByName('head_skin') as THREE.SkinnedMesh;
        const lining = (head.material as THREE.Material[])[1]!;
        const shader = { fragmentShader: THREE.ShaderLib.basic.fragmentShader };
        lining.onBeforeCompile(shader as Parameters<THREE.Material['onBeforeCompile']>[0], {} as THREE.WebGLRenderer);
        expect(shader.fragmentShader.includes('fwidth(1.0 / gl_FragCoord.w)')).toBe(speciesModel === 'human');
        expect(painted(rig)!.inkWindows.cheekDepth! > 0).toBe(speciesModel === 'human');
      } finally {
        rig.dispose();
      }
    }
  });

  it('inks a short single resting stroke and hands off to the open mouth', () => {
    const fake = fakeDocument();
    vi.stubGlobal('document', fake.document);
    const rig = build('soft-anime-cel');
    try {
      const spans = (opening: number) => {
        fake.calls.curves.length = 0;
        painted(rig)!.paint({ ...NEUTRAL_FACE, jawOpen: opening, lipPart: opening }, true);
        return fake.calls.curves.slice();
      };
      // The 512 px canvas spans 123 px between eye centres. The resting mouth spans about 39% of that.
      const closed = spans(0);
      expect(closed).toHaveLength(1);
      expect(closed[0]! / 123).toBeCloseTo(0.39, 2);
      expect(spans(0.05)).toEqual(closed);
      expect(spans(0.3)).toEqual([]);
    } finally {
      rig.dispose();
    }
  });

  it('crossfades the two nose shapes without changing face length through yaw and pitch', () => {
    for (const pitch of [-20, 4, 35]) {
      let last = 0;
      for (let yaw = 0; yaw <= 180; yaw += 2) {
        const w = paintedFaceViewWeights(THREE.MathUtils.degToRad(yaw), THREE.MathUtils.degToRad(pitch));
        expect(w.lowerFace).toBe(1);
        expect(w.profileNose + w.noseFlat).toBeCloseTo(1);
        expect(Math.abs(w.profileNose - last)).toBeLessThan(0.08);
        if (yaw <= 28) expect(w.profileNose).toBe(0);
        if (yaw >= 90) expect(w.profileNose).toBe(1);
        last = w.profileNose;
      }
    }
    const off = paintedFaceViewWeights(Math.PI / 2, 0, 0);
    expect([off.lowerFace, off.profileNose]).toEqual([0, 0]);
  });

  it('lifts both lip edges with the drawing and leaves inspection and the underlying positions alone', () => {
    const rig = build('soft-anime-cel');
    try {
      const pf = painted(rig)!;
      const head = rig.root.getObjectByName('head_skin') as THREE.SkinnedMesh;
      const cam = new THREE.OrthographicCamera();
      const influences = () => {
        pf.view(cam, head.matrixWorld, [head]);
        return head.morphTargetInfluences!.slice(3);
      };
      const pos = head.geometry.getAttribute('position');
      const original = pos.array.slice();
      const rest = head.geometry.getAttribute('aFaceFlatMask');
      const [lips, jaw, point] = head.geometry.morphAttributes.position!.slice(3);
      const offset = pf.mouthOffset!;
      expect(offset.y).toBeGreaterThan(0.005);
      expect(influences()).toEqual([1, 1, 0]);
      expect(pf.uniforms.uFaceLight.value).toBe(1);
      const win = pf.uniforms.uFaceMouthWin.value;
      let upper = 0;
      let lower = 0;
      for (let i = 0; i < rest.count; i++) {
        const uv = new THREE.Vector3(rest.getY(i), rest.getZ(i), rest.getW(i)).applyMatrix4(pf.uniforms.uFacePaintFrame.value);
        if (Math.abs(uv.x - win.x) > 0.035 || Math.abs(uv.y - win.y) > 0.009 || uv.z < 0.018) continue;
        expect(jaw!.getY(i)).toBeCloseTo(offset.y, 5);
        expect(lips!.getY(i)).toBeCloseTo(0, 6);
        if (uv.y > win.y) upper++;
        else lower++;
      }
      expect(Math.min(upper, lower)).toBeGreaterThan(0);
      expect(Math.min(...lips!.array)).toBeLessThan(-0.003);
      expect(Math.min(...point!.array)).toBeLessThan(-0.003);
      cam.rotation.y = Math.PI / 2;
      expect(influences()).toEqual([1, 1, 1]);
      rig.setInspectionVisibility!({ interiorPortId: 'mouth' });
      expect(influences()).toEqual([]);
      expect(pf.uniforms.uFaceLight.value).toBe(0);
      rig.setInspectionVisibility!({ interiorPortId: null });
      expect(influences()).toEqual([1, 1, 1]);
      expect(pos.array).toEqual(original);
    } finally {
      rig.dispose();
    }
  });

  it.each(['soft-anime-cel', 'semi-realistic-anime'] as const)('rounds both %s sockets and keeps the bridge fixed in perspective', (style) => {
    const rig = build(style);
    try {
      const head = rig.root.getObjectByName('head_skin') as THREE.SkinnedMesh;
      const pf = painted(rig)!;
      const camera = new THREE.PerspectiveCamera();
      const { origin, k } = pf.frame;
      const spacing = 123 / k;
      const pos = head.geometry.getAttribute('position');
      const point = new THREE.Vector3();
      const delta = new THREE.Vector3();
      const sample = (yaw: number) => {
        camera.position.copy(origin).add(new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)));
        camera.updateMatrixWorld(true);
        pf.view(camera, new THREE.Matrix4(), [head]);
        const depths: number[][] = [[], []];
        let tip = 0;
        for (let i = 0; i < pos.count; i++) {
          point.fromBufferAttribute(pos, i).sub(origin).divideScalar(spacing);
          if (point.z < -0.29) continue;
          const { x, y } = point;
          const socket = Math.abs(Math.abs(x) - 0.5) < 0.09 && Math.abs(y) < 0.1;
          const nose = Math.abs(x) < 0.05 && y < -0.46 && y > -0.81;
          if (!socket && !nose) continue;
          head.geometry.morphAttributes.position!.forEach((a, j) =>
            point.addScaledVector(delta.fromBufferAttribute(a, i), head.morphTargetInfluences![j]! / spacing),
          );
          if (nose) tip = Math.max(tip, point.z);
          if (socket) depths[x < 0 ? 0 : 1]!.push(point.z);
        }
        for (const d of depths) {
          expect(d.length).toBeGreaterThan(8);
          // The previous spherical fill left a step between the rim and the socket back.
          expect(Math.max(...d) - Math.min(...d)).toBeLessThan(0.07);
        }
        expect(pf.uniforms.uFaceEyeBias.value.length()).toBe(0);
        expect(pf.uniforms.uFaceEyeWiden.value.toArray()).toEqual([1, 1]);
        return tip;
      };
      const front = sample(0);
      expect(front).toBeGreaterThan(0.5);
      expect(front).toBeLessThan(0.65);
      for (const angle of [-90, -50, -28, 28, 50, 90]) expect(sample(THREE.MathUtils.degToRad(angle))).toBeCloseTo(front, 6);
      pf.view(new THREE.OrthographicCamera(), new THREE.Matrix4(), [head]);
      expect(head.morphTargetInfluences).toHaveLength(6);
      expect(pf.uniforms.uFacePaintMap.value).toBe(pf.texture);
    } finally {
      rig.dispose();
    }
  });

  it('seals both lips after speech and shades the first sliver of enamel only in perspective', () => {
    const rig = build('soft-anime-cel');
    try {
      const head = rig.root.getObjectByName('head_skin') as THREE.SkinnedMesh;
      const pf = painted(rig)!;
      const cam = new THREE.PerspectiveCamera();
      const band = rig.root.getObjectByName('teeth_band_upper') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
      const { lipRings, headSrc } = getUniversalHumanAsset();
      const rim = lipRings[0]!.map((s) => headSrc.indexOf(s));
      const color = (camera: THREE.Camera) => {
        band.material.onBeforeRender({} as THREE.WebGLRenderer, new THREE.Scene(), camera, band.geometry, band, null!);
        return band.material.color.getHexString();
      };
      const sample = (lipOpen: number) => {
        rig.setOralState!({ action: 'auto', mode: 'rest', lipOpen, jawOpen: lipOpen });
        rig.update(1 / 30, 1);
        pf.view(cam, new THREE.Matrix4(), [head]);
        const edge = (j: number) => {
          const i = rim[j]!;
          const point = new THREE.Vector3().fromBufferAttribute(head.geometry.getAttribute('position'), i);
          head.geometry.morphAttributes.position!.forEach((a, t) =>
            point.addScaledVector(new THREE.Vector3().fromBufferAttribute(a, i), head.morphTargetInfluences![t]!),
          );
          return point;
        };
        if (lipOpen === 0) {
          for (const side of [1, -1]) {
            for (const [i, j] of [0, 2, 4, 6, 8, 10, 11].entries()) {
              expect(edge((38 + side * j) % 38).distanceTo(edge(19 - side * i))).toBeLessThan(0.00001);
            }
          }
        }
        return edge(0).y - edge(19).y;
      };
      rig.setOralState!({ mode: 'speaking', action: 'speaking', speechText: 'Hello' });
      for (let i = 0; i < 12; i++) rig.update(1 / 30, i / 30);
      expect(sample(0.7)).toBeGreaterThan(0.01);
      expect(color(cam)).toBe('ffffff');
      expect(sample(0.05)).toBeGreaterThan(0);
      expect(color(cam)).toBe('6a2331');
      expect(color(new THREE.OrthographicCamera())).toBe('ffffff');
      expect(sample(0)).toBeCloseTo(0, 6);
      pf.paint({ ...NEUTRAL_FACE, jawOpen: 0.01, lipPart: -1 });
      pf.view(cam, new THREE.Matrix4(), [head]);
      expect(head.morphTargetInfluences![7]).toBeGreaterThan(0.97);
      pf.paint({ ...NEUTRAL_FACE, jawOpen: 0.01, lipPart: 0 });
      pf.view(cam, new THREE.Matrix4(), [head]);
      expect(head.morphTargetInfluences![7]).toBe(0);
    } finally {
      rig.dispose();
    }
  });

  it('keeps the tooth band on the drawn seam in both passes without moving its world transform', () => {
    const rig = build('soft-anime-cel');
    try {
      rig.setOralState!({ jawOpen: 0.6, lipOpen: 0.6 });
      rig.update(1 / 30, 1 / 30);
      rig.root.updateMatrixWorld(true);
      const tooth = rig.root.getObjectByName('teeth_band_upper') as THREE.Mesh;
      const original = tooth.matrixWorld.clone();
      const camera = new THREE.PerspectiveCamera();
      camera.rotation.y = Math.PI / 3;
      camera.updateMatrixWorld(true);
      const head = rig.root.getObjectByName('facial_rig')!;
      const expected = painted(rig)!
        .mouthOffset!.clone()
        .applyMatrix3(new THREE.Matrix3().setFromMatrix4(head.matrixWorld))
        .applyMatrix3(new THREE.Matrix3().setFromMatrix4(camera.matrixWorldInverse));
      const translation = () => new THREE.Vector3().setFromMatrixPosition(tooth.modelViewMatrix);
      tooth.modelViewMatrix.identity();
      (tooth.material as THREE.Material).onBeforeRender({} as THREE.WebGLRenderer, new THREE.Scene(), camera, tooth.geometry, tooth, null!);
      expect(translation().distanceTo(expected)).toBeLessThan(1e-7);
      tooth.modelViewMatrix.identity();
      tooth.userData.inkMouthShift(camera, tooth);
      expect(translation().distanceTo(expected)).toBeLessThan(1e-7);
      expect(tooth.matrixWorld.equals(original)).toBe(true);
      rig.setInspectionVisibility!({ interiorPortId: 'mouth' });
      tooth.modelViewMatrix.identity();
      tooth.userData.inkMouthShift(camera, tooth);
      expect(translation().length()).toBe(0);
    } finally {
      rig.dispose();
    }
  });

  // Two mouths (owner, 2026-12-20): the expressions write into the head's positions, so a lip line projected from
  // them hung still while the 3D lips parted under it. The mouth now maps from expression-free positions.
  it('the lip line is glued to the lips: the mouth maps from rest positions that opening the mouth leaves alone', () => {
    const rig = build('soft-anime-cel');
    const pf = painted(rig)!;
    const head = rig.root.getObjectByName('head_skin') as THREE.SkinnedMesh;
    for (let i = 0; i < 5; i++) rig.update(1 / 30, i / 30);
    const rest = head.geometry.getAttribute('aFaceFlatMask') as THREE.BufferAttribute;
    expect(rest.itemSize).toBe(4);
    expect(head.geometry.getAttribute('nailBed').getW(0)).toBe(-1);
    const restBefore = Float32Array.from(rest.array as Float32Array);
    rig.setOralState!({ jawOpen: 0.4, lipOpen: 0.4 });
    for (let i = 0; i < 40; i++) rig.update(1 / 30, (5 + i) / 30);
    const pos = head.geometry.getAttribute('position') as THREE.BufferAttribute;
    let moved = 0;
    for (let i = 0; i < pos.count; i++) moved = Math.max(moved, Math.abs(pos.getY(i) - rest.getZ(i)));
    expect(moved).toBeGreaterThan(0.002);
    expect(Array.from(rest.array as Float32Array)).toEqual(Array.from(restBefore));
    // The mouth window sits on the lips, clear of the nose tick, and the line's seam is close to the mouth landmark.
    const win = pf.uniforms.uFaceMouthWin.value;
    expect(win.z).toBeGreaterThan(0);
    const cy = (1 - win.y) * 512;
    expect(Math.abs(cy - pf.frame.mouth.y)).toBeLessThan(6);
    expect(cy - win.w * 512).toBeGreaterThan(pf.frame.nose.y + 10);
    rig.dispose();
  });

  it("lipSeam takes the midline between the rim's upper and lower edges", () => {
    // 38 rim points: upper centre 0 → right corner 12 → lower centre 19 → left corner 26 → back up to the centre.
    const rim: { x: number; y: number }[] = [];
    const upper = (x: number) => 100 - 4 * (1 - (x / 40) ** 2);
    const lower = (x: number) => 100 + 6 * (1 - (x / 40) ** 2);
    for (let i = 0; i <= 12; i++) rim.push({ x: (40 * i) / 12, y: upper((40 * i) / 12) });
    for (let i = 1; i <= 14; i++) rim.push({ x: 40 - (80 * i) / 14, y: lower(40 - (80 * i) / 14) });
    for (let i = 1; i < 12; i++) rim.push({ x: -40 + (40 * i) / 12, y: upper(-40 + (40 * i) / 12) });
    expect(rim.length).toBe(38);
    const seam = lipSeam(rim)!;
    expect(seam.cx).toBeCloseTo(0, 5);
    expect(seam.halfW).toBeCloseTo(40, 5);
    expect(seam.yAt(0)).toBeCloseTo(101, 1);
    expect(seam.yAt(40)).toBeCloseTo(100, 1);
    expect(lipSeam(rim.slice(0, 10))).toBeNull();
  });
});

describe('designed hair (Phase 4)', () => {
  it('braids thin their hull where the cords cross the middle, and keep full lines along the edges', () => {
    const rig = build('soft-anime-cel', { hairBack: 'twin-braids' });
    rig.update(1 / 30, 1 / 30);
    const cap = rig.root.getObjectByName('hair_cap') as THREE.Mesh;
    const floor = cap.geometry.getAttribute(INK_TAPER_ATTR);
    const ink = cap.geometry.getAttribute(INK_ATTR);
    expect(floor).toBeTruthy();
    expect(ink).toBeTruthy();
    let thin = 0,
      full = 0;
    for (let i = 0; i < floor.count; i++) {
      if (floor.getX(i) > 0.5) thin++;
      else full++;
      expect(ink.getX(i)).toBeGreaterThanOrEqual(floor.getX(i) - 1e-6);
    }
    expect(thin).toBeGreaterThan(100);
    expect(full).toBeGreaterThan(thin * 0.3);
    rig.dispose();
  });

  it('hair shaders gain the designed fill only behind the style amount (editorial program output unchanged)', () => {
    const rig = build('soft-anime-cel');
    const cap = rig.root.getObjectByName('hair_cap') as THREE.Mesh;
    const mat = cap.material as THREE.MeshStandardMaterial;
    const shader = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    };
    mat.onBeforeCompile(shader as never, undefined as never);
    expect(shader.fragmentShader).toContain('uDesign3D > 0.0');
    expect(shader.fragmentShader).toContain('hairShineBand');
    expect((shader.uniforms.uDesign3D!.value as number) > 0).toBe(true);
    rig.dispose();
    const ed = build('editorial-realism');
    const edMat = (ed.root.getObjectByName('hair_cap') as THREE.Mesh).material as THREE.MeshStandardMaterial;
    const edShader = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    };
    edMat.onBeforeCompile(edShader as never, undefined as never);
    expect(edShader.uniforms.uDesign3D!.value).toBe(0);
    ed.dispose();
  });
});
