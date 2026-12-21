import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import {
  buildProceduralAnimeRig,
  createInkIdMaterial,
  INK_ATTR,
  INK_PART_CAVITY,
  INK_PART_QUIET,
  INK_PART_QUIET_MOUTH,
  INK_HULL_WIDTH_GLSL,
  inkClassOf,
  inkHullPx,
  lineArtAmount,
  registerRig3DAttachmentHook,
  resolveStyleProfile,
  unregisterRig3DAttachmentHook,
} from '../src/lib/rig3d';

// Phase 3 line art: a hull with a width in screen pixels and a per-vertex taper, part IDs for the line pass, drawn-in
// marks; editorial realism keeps the old hull.

type Style = Parameters<typeof resolveArtStyle>[0];

function build(style: Style, traits: Record<string, string> = {}, dressState: 'basewear' | 'clothed' = 'basewear') {
  const pal = rigPaletteFromVisualSpec({ topStyle: 'tee', bottomStyle: 'jeans', hairBack: 'low-ponytail', ...traits } as never, {
    actorId: 'ink-test',
    age: 30,
    dressState,
  });
  return buildProceduralAnimeRig(pal, resolveArtStyle(style).render);
}

const mesh = (rig: ReturnType<typeof build>, name: string) => rig.root.getObjectByName(name) as THREE.SkinnedMesh;

/** Vertices of a skinned mesh whose dominant bone is `bone`. */
function dominated(m: THREE.SkinnedMesh, bone: string) {
  const bi = m.skeleton.bones.findIndex((b) => b.name === bone);
  const sI = m.geometry.getAttribute('skinIndex');
  const sW = m.geometry.getAttribute('skinWeight');
  const out: number[] = [];
  for (let i = 0; i < sI.count; i++) {
    let best = -1,
      bw = -1;
    for (let k = 0; k < 4; k++)
      if (sW.getComponent(i, k) > bw) {
        bw = sW.getComponent(i, k);
        best = sI.getComponent(i, k);
      }
    if (best === bi) out.push(i);
  }
  return out;
}
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

/**
 * Runs the hull's GLSL width function (INK_HULL_WIDTH_GLSL) as JavaScript: the shader text is translated mechanically
 * (float → let, GLSL built-ins as JS), so the test measures the code the GPU runs, not a copy of it.
 */
function hullWidthFn(
  uniforms: { uInkPx: number; uInkPixelRatio: number; uInkViewport: { y: number }; uInkDepthRef: number; uInkAmount: number },
  taper: number,
) {
  const js = INK_HULL_WIDTH_GLSL.replace(/float (\w+)\(([^)]*)\)/, (_m, name, args) => `function ${name}(${args.replace(/float /g, '')})`).replace(
    /\bfloat (\w+)\s*=/g,
    'let $1 =',
  );
  const smoothstep = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
  const mix = (a: number, b: number, t: number) => a * (1 - t) + b * t;
  const f = new Function('smoothstep', 'clamp', 'mix', 'min', 'max', 'aInk', 'u', `with (u) { ${js}; return inkHullWidth; }`);
  return f(smoothstep, clamp, mix, Math.min, Math.max, { x: taper }, uniforms) as (
    oldWidth: number,
    frustumHeight: number,
    viewDepth: number,
    flatGain: number,
  ) => number;
}

describe('line art: hull width in screen pixels', () => {
  it('keeps the hull the same width on screen at two zoom levels (3D and 2.5D), unlike the old hull', () => {
    const profile = resolveStyleProfile(resolveArtStyle('soft-anime-cel').render);
    const px = inkHullPx(profile);
    const viewportH = 844;
    // A silhouette vertex at the character's centre depth, its normal across the view.
    const measure = (cam: THREE.Camera, worldWidth: (frustumH: number, depth: number) => number) => {
      cam.updateMatrixWorld(true);
      const p = new THREE.Vector3(0.12, 1.1, 0);
      const view = p.clone().applyMatrix4(cam.matrixWorldInverse);
      const depth = -view.z;
      const proj = (cam as THREE.PerspectiveCamera).projectionMatrix;
      const isOrtho = proj.elements[15] > 0.5;
      const frustumH = isOrtho ? 2 / proj.elements[5] : (2 * depth) / proj.elements[5];
      const w = worldWidth(frustumH, depth);
      const a = p.clone().project(cam);
      const b = p
        .clone()
        .add(new THREE.Vector3(w, 0, 0))
        .project(cam);
      return ((b.x - a.x) / 2) * viewportH; // square viewport
    };
    const fn = hullWidthFn({ uInkPx: px, uInkPixelRatio: 1, uInkViewport: { y: viewportH }, uInkDepthRef: 6, uInkAmount: 1 }, 0);
    const oldPersp = (frustumH: number) => Math.min(0.0012 + 0.92 * 0.0014, frustumH * 0.0012) * THREE.MathUtils.smoothstep(frustumH, 0.08, 0.38);
    const results: Record<string, number[]> = { persp: [], ortho: [], oldPersp: [] };
    // Zoom 0.5 → 1.25 (2.5× closer): the old 3D hull kept a fixed width in metres once the frame was wide.
    for (const zoom of [0.5, 1.25]) {
      const pc = new THREE.PerspectiveCamera(20, 1, 0.05, 30);
      pc.zoom = zoom;
      pc.updateProjectionMatrix();
      pc.position.set(0, 1.1, 6);
      pc.lookAt(0, 1.1, 0);
      results.persp!.push(measure(pc, (h, d) => fn(0, h, d, 1)));
      results.oldPersp!.push(measure(pc, (h) => oldPersp(h)));
      const span = 2.1 / zoom;
      const oc = new THREE.OrthographicCamera(-span / 2, span / 2, span / 2, -span / 2, 0.05, 20);
      oc.position.set(0, 1.1, 6);
      oc.lookAt(0, 1.1, 0);
      oc.updateProjectionMatrix();
      results.ortho!.push(measure(oc, (h, d) => fn(0, h, d, 1)));
    }
    for (const k of ['persp', 'ortho'] as const) {
      const [z1, z2] = results[k]!;
      expect(z1!, `${k} width ≈ ${px} px`).toBeCloseTo(px, 1);
      expect(Math.abs(z2! - z1!), `${k} width changes by under 0.05 px across a 2.5× zoom`).toBeLessThan(0.05);
    }
    expect(results.oldPersp![1]! / results.oldPersp![0]!).toBeGreaterThan(1.8);
  });

  it('tapers toward the fingertips and toes, below the trunk', () => {
    const rig = build('soft-anime-cel');
    const torso = mesh(rig, 'torso_skin');
    const ink = torso.geometry.getAttribute(INK_ATTR) as THREE.BufferAttribute;
    expect(ink, 'torso_skin carries aInk').toBeTruthy();
    const taper = (bone: string) => mean(dominated(torso, bone).map((i) => ink.getX(i)));
    expect(taper('hips')).toBeLessThan(0.02);
    expect(taper('chest')).toBeLessThan(0.02);
    expect(taper('lMiddle2')).toBeGreaterThan(0.4);
    expect(taper('rIndex2')).toBeGreaterThan(0.4);
    expect(taper('lToe')).toBeGreaterThan(0.35);
    // The fingertip's hull is under 60% of the trunk's width (the GLSL scales by 1 − taper).
    const profile = resolveStyleProfile(resolveArtStyle('soft-anime-cel').render);
    const u = { uInkPx: inkHullPx(profile), uInkPixelRatio: 1, uInkViewport: { y: 844 }, uInkDepthRef: 6, uInkAmount: 1 };
    const tip = hullWidthFn(u, taper('lMiddle2'))(0, 2, 6, 1);
    const trunk = hullWidthFn(u, taper('hips'))(0, 2, 6, 1);
    expect(tip / trunk).toBeLessThan(0.6);
    rig.dispose();
  });

  it('gives hair, garments and species parts the same hull, and shows them in 3D', () => {
    const rig = build('soft-anime-cel', { speciesModel: 'anthro-canine', tailStyle: 'canine-bushy' }, 'clothed');
    const hulled = new Set<THREE.Object3D>();
    rig.root.traverse((o) => {
      if (!o.userData.isOutline) return;
      if (o.userData.sourceMesh) hulled.add(o.userData.sourceMesh as THREE.Object3D);
      if (o.parent) hulled.add(o.parent);
      expect(o.userData.visibleIn3D, `${o.name} shows in 3D`).toBe(true);
      const mats = (o as THREE.Mesh).material;
      for (const m of Array.isArray(mats) ? mats : [mats])
        expect((m as THREE.ShaderMaterial).defines?.INK_LINES, `${o.name} has the ink hull`).toBe(1);
    });
    const missing: string[] = [];
    rig.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || o.userData.isOutline || !o.visible) return;
      const cls = inkClassOf(m, rig.root);
      if ((cls === 'body' || cls === 'hair' || cls === 'separate') && !hulled.has(m)) missing.push(`${o.name}(${o.parent?.name})`);
    });
    expect(missing).toEqual([]);
    for (const n of ['species_tail_mesh_0', 'species_muzzle_canine', 'torso_clothing', 'hair_cap'])
      expect(hulled.has(rig.root.getObjectByName(n)!), n).toBe(true);
    rig.dispose();
  });
});

describe('line art: part IDs', () => {
  it.each(['soft-anime-cel', 'semi-realistic-anime'] as const)('keeps trouser panels in one ink class in %s', (style) => {
    const rig = build(style, {}, 'clothed');
    try {
      const ink = (name: string) => mesh(rig, name).geometry.getAttribute(INK_ATTR);
      const garment = (name: string) => Math.floor(ink(name).getY(0) / 64);
      const trousers = garment('pelvis_bottoms');
      expect(trousers).toBeGreaterThanOrEqual(2);
      expect(garment('torso_clothing')).not.toBe(trousers);
      expect(garment('shoes')).not.toBe(trousers);
      for (const panel of ['thigh', 'shin']) {
        const attr = ink(panel);
        const ids = new Set(Array.from({ length: attr.count }, (_, i) => attr.getY(i)));
        expect(new Set([...ids].map((id) => Math.floor(id / 64))), panel).toEqual(new Set([trousers]));
        // A crossed leg still needs its own occlusion contour.
        expect(ids.size).toBeGreaterThan(1);
      }
    } finally {
      rig.dispose();
    }
  });

  it('labels body parts by dominant bone, joins the head and torso at the neck, and gives garments and hair their own class', () => {
    const rig = build('semi-realistic-anime', {}, 'clothed');
    const torso = mesh(rig, 'torso_skin');
    const head = mesh(rig, 'head_skin');
    const id = (m: THREE.Mesh, i: number) => (m.geometry.getAttribute(INK_ATTR) as THREE.BufferAttribute).getY(i);
    const ids = (m: THREE.SkinnedMesh, bone: string) => new Set(dominated(m, bone).map((i) => id(m, i)));
    const trunk = ids(torso, 'hips');
    const thighL = ids(torso, 'lThigh');
    const thighR = ids(torso, 'rThigh');
    expect(trunk.size).toBe(1);
    expect(thighL.size).toBe(1);
    expect([...thighL][0]).not.toBe([...trunk][0]);
    expect([...thighL][0]).not.toBe([...thighR][0]);
    // Body parts are class 0 (id < 64): no line along a joint unless one part covers another.
    expect([...trunk][0]!).toBeLessThan(64);
    // Head and torso skin are both body (class 0): their seam is a joint between parts, inked only where one covers
    // the other; the neck carries one ID whichever mesh it is on.
    const neckH = ids(head, 'neck');
    expect(neckH.size).toBe(1);
    for (const m of [head, torso]) {
      const a = m.geometry.getAttribute(INK_ATTR) as THREE.BufferAttribute;
      for (let i = 0; i < a.count; i += 11) expect(Math.floor(a.getY(i) / 64), m.name).toBe(0);
    }
    // Garments and hair: their own classes.
    const garment = rig.root.getObjectByName('torso_clothing') as THREE.Mesh;
    const gid = id(garment, 0);
    expect(Math.floor(gid / 64)).toBeGreaterThanOrEqual(2);
    const hair = rig.root.getObjectByName('hair_cap') as THREE.Mesh;
    expect(Math.floor(id(hair, 0) / 64)).toBe(1);
    // Every ID fits a half-float target exactly.
    rig.root.traverse((o) => {
      const a = (o as THREE.Mesh).geometry?.getAttribute?.(INK_ATTR) as THREE.BufferAttribute | undefined;
      if (!a) return;
      for (let i = 0; i < a.count; i += 7) {
        expect(Number.isInteger(a.getY(i))).toBe(true);
        expect(a.getY(i)).toBeLessThan(2048);
        expect(a.getY(i)).toBeGreaterThan(0);
      }
    });
    rig.dispose();
  });
});

describe('line art: open painted mouth', () => {
  // Owner, 2026-12-20: the even black ring around an open mouth looked odd. The mouth interior now goes into the IDs as
  // the cavity, so the line pass inks the lips like a drawn mouth (upper line, light lower one) and the background
  // silhouette stays as it was.
  it('reserves the quiet, mouth and cavity parts, and the ID program tags a cavity object', () => {
    expect(new Set([INK_PART_QUIET, INK_PART_QUIET_MOUTH, INK_PART_CAVITY]).size).toBe(3);
    const rig = build('soft-anime-cel');
    rig.root.traverse((o) => {
      const a = (o as THREE.Mesh).geometry?.getAttribute?.(INK_ATTR) as THREE.BufferAttribute | undefined;
      if (!a) return;
      for (let i = 0; i < a.count; i += 7) expect([INK_PART_QUIET, INK_PART_QUIET_MOUTH, INK_PART_CAVITY], o.name).not.toContain(a.getY(i) % 64);
    });
    const mat = createInkIdMaterial();
    expect(mat.vertexShader).toContain(`uInkCavity > 0.5 ? ${INK_PART_CAVITY}.0`);
    const call = (o: THREE.Object3D) => mat.onBeforeRender({} as never, {} as never, {} as never, {} as never, o as never, {} as never);
    const tooth = new THREE.Mesh();
    tooth.userData.inkCavity = true;
    call(tooth);
    expect(mat.uniforms.uInkCavity!.value).toBe(1);
    call(new THREE.Mesh());
    expect(mat.uniforms.uInkCavity!.value).toBe(0);
    mat.dispose();
    rig.dispose();
  });
});

describe('line art: drawn-in marks', () => {
  const markMesh = (rig: ReturnType<typeof build>) => rig.root.getObjectByName('ink_marks') as THREE.SkinnedMesh | undefined;

  it('draws collarbone, knee and navel marks on the skin for the anime styles', () => {
    const rig = build('soft-anime-cel');
    const m = markMesh(rig);
    expect(m, 'ink_marks mesh').toBeTruthy();
    expect(m!.userData.isInkMark).toBe(true);
    // Each mark is a 9-sample ribbon (18 vertices); collarbones and knees on both sides, plus the navel.
    expect(m!.geometry.getAttribute('position').count).toBeGreaterThanOrEqual(18 * 5);
    // Marks fade by angle: every vertex carries a facing range.
    const style = m!.geometry.getAttribute('aMarkStyle') as THREE.BufferAttribute;
    for (let i = 0; i < style.count; i++) expect(style.getY(i)).toBeLessThan(style.getZ(i));
    rig.dispose();
  });

  it('skips knee marks on a taur (no human knees) and adds mod marks through the generic hook', () => {
    const human = build('soft-anime-cel');
    const centaur = build('soft-anime-cel', { speciesModel: 'centaur' });
    const count = (rig: ReturnType<typeof build>) => markMesh(rig)?.geometry.getAttribute('position').count ?? 0;
    expect(count(centaur)).toBeLessThan(count(human));
    human.dispose();
    centaur.dispose();

    let off: (() => void) | undefined;
    const hook = {
      id: 'ink-mark-test',
      mount: (ctx: { registerInkMark?: (id: string, spec: { points: THREE.Vector3[] }) => () => void }) => {
        off = ctx.registerInkMark?.('test.mark', { points: [new THREE.Vector3(0.03, 1.2, 0.2), new THREE.Vector3(-0.03, 1.2, 0.2)] });
      },
    };
    registerRig3DAttachmentHook(hook as never);
    try {
      const rig = build('soft-anime-cel');
      const before = count(rig);
      expect(off, 'the hook got registerInkMark').toBeTypeOf('function');
      off!();
      rig.update(1 / 30, 1 / 30);
      expect(count(rig)).toBeLessThan(before);
      rig.dispose();
    } finally {
      unregisterRig3DAttachmentHook('ink-mark-test');
    }
  });
});

describe('line art: texture-cut overlays', () => {
  // A mod's body-hair shell is cut out by its texture. Its rectangular geometry once got a hull and a hair-class edge in
  // the ID pass, which drew a square of ink near the groin.
  it('draws a see-through, alpha-cut surface with the part under it: no hull, body class', () => {
    const hook = {
      id: 'ink-overlay-test',
      mount: (ctx: { root: THREE.Object3D; bonesByName?: Record<string, THREE.Bone> }) => {
        const group = new THREE.Group();
        group.name = 'mod_coat_hair';
        const shell = new THREE.Mesh(
          new THREE.PlaneGeometry(0.11, 0.08, 6, 4),
          new THREE.MeshStandardMaterial({ transparent: true, alphaTest: 0.02, opacity: 0.86, depthWrite: false, side: THREE.DoubleSide }),
        );
        shell.name = 'mod_coat_shell';
        const lock = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.06, 0.02), new THREE.MeshStandardMaterial());
        lock.name = 'mod_coat_lock';
        group.add(shell, lock);
        (ctx.bonesByName?.hips ?? ctx.root).add(group);
        return () => group.removeFromParent();
      },
    };
    registerRig3DAttachmentHook(hook as never);
    try {
      const rig = build('soft-anime-cel');
      rig.update(1 / 30, 1 / 30);
      const shell = rig.root.getObjectByName('mod_coat_shell') as THREE.Mesh;
      const lock = rig.root.getObjectByName('mod_coat_lock') as THREE.Mesh;
      expect(shell, 'the hook mounted the shell').toBeTruthy();
      expect(inkClassOf(shell, rig.root)).toBe('detail');
      expect(
        shell.children.some((c) => c.userData.isOutline),
        'no hull on the shell',
      ).toBe(false);
      const ink = shell.geometry.getAttribute(INK_ATTR);
      expect(ink, 'the shell is in the ID pass').toBeTruthy();
      expect(Math.floor(ink.getY(0) / 64), 'body class, like the skin under it').toBe(0);
      // An opaque mesh in the same "hair" group keeps its hair hull.
      expect(inkClassOf(lock, rig.root)).toBe('hair');
      expect(
        lock.children.some((c) => c.userData.isOutline),
        'the opaque lock keeps its hull',
      ).toBe(true);
      rig.dispose();
    } finally {
      unregisterRig3DAttachmentHook('ink-overlay-test');
    }
  });
});

describe('line art: editorial realism keeps the old look', () => {
  it('has no line art: no aInk, no ink hull define, no marks, amount 0', () => {
    const profile = resolveStyleProfile(resolveArtStyle('editorial-realism').render);
    expect(lineArtAmount(profile)).toBe(0);
    const rig = build('editorial-realism', {}, 'clothed');
    rig.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      expect(m.geometry.getAttribute(INK_ATTR), `${o.name} has no aInk`).toBeUndefined();
      expect(o.name).not.toBe('ink_marks');
      if (o.userData.isOutline)
        for (const mat of Array.isArray(m.material) ? m.material : [m.material])
          expect((mat as THREE.ShaderMaterial).defines?.INK_LINES).toBeUndefined();
    });
    rig.dispose();
  });
});
