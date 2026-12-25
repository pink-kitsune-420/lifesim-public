import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { BUILTIN_POSES, resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { mouthTreatmentForHead, muzzleByHead } from '../src/lib/rig3d/muzzle-fit';
import { evaluateUniversalHuman } from '../src/lib/rig3d/universal-human-data';
import { resolveStyleProfile } from '../src/lib/rig3d/style-profile';
import { paintUniversalRoughnessCanvas } from '../src/lib/rig3d/face-texture-painter';
import { drawBeak2D, drawMuzzle, muzzleSpecFor } from '../src/lib/rig2d/animal-face-2d';
import { renderRig2DStage } from '../src/lib/rig2d/rig2d-puppet';

function makeMockCanvasCtx() {
  const calls: string[] = [];
  const noop = () => {};
  const grad = { addColorStop: noop };
  const ctx: Record<string, unknown> = {
    canvas: { width: 512, height: 512 },
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    arc: noop,
    ellipse: (x: number, y: number) => {
      calls.push(`ellipse:${x.toFixed(1)},${y.toFixed(1)}`);
    },
    rect: noop,
    roundRect: noop,
    clip: noop,
    fill: noop,
    stroke: noop,
    fillRect: noop,
    clearRect: noop,
    setLineDash: noop,
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    createPattern: () => null,
    measureText: () => ({ width: 8 }),
    fillText: noop,
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

function assertClosedPositiveVolume(mesh: THREE.Mesh, label: string) {
  const geo = mesh.geometry;
  const idx = geo.getIndex()?.array;
  const pos = geo.getAttribute('position');
  expect(idx, `${label} index`).toBeDefined();
  const edges = new Map<number, number>();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  let volume = 0;
  let minAreaSq = Infinity;
  for (let i = 0; i < idx!.length; i += 3) {
    a.fromBufferAttribute(pos, idx![i]!);
    b.fromBufferAttribute(pos, idx![i + 1]!);
    c.fromBufferAttribute(pos, idx![i + 2]!);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    const n = ab.clone().cross(ac);
    minAreaSq = Math.min(minAreaSq, n.lengthSq());
    volume += a.dot(n);
    for (let j = 0; j < 3; j++) {
      const u = idx![i + j]!;
      const v = idx![i + ((j + 1) % 3)]!;
      const k = Math.min(u, v) * pos.count + Math.max(u, v);
      edges.set(k, (edges.get(k) ?? 0) + 1);
    }
  }
  expect(minAreaSq, `${label} minArea`).toBeGreaterThan(1e-20);
  expect(
    Array.from(edges.values()).every((cnt) => cnt === 2),
    `${label} closed manifold`,
  ).toBe(true);
  expect(volume, `${label} positive volume`).toBeGreaterThan(0);
}

afterEach(() => vi.unstubAllGlobals());

describe('Phase C — Integrated Species Models & Facial/Jaw/Limb Craft', () => {
  const render = resolveArtStyle('modern-anime-cel').render;
  const profile = resolveStyleProfile(render);
  const realismProfile = resolveStyleProfile(resolveArtStyle('editorial-realism').render);

  it('classifies mouth treatments and suppresses glossy lipstick roughness on plain non-human mouths', () => {
    expect(mouthTreatmentForHead('human')).toBe('human');
    expect(mouthTreatmentForHead('beak-avian')).toBe('beak');
    expect(mouthTreatmentForHead('bovine')).toBe('snout');
    expect(mouthTreatmentForHead('kobold')).toBe('snout');
    expect(mouthTreatmentForHead('frog')).toBe('creature');
    expect(mouthTreatmentForHead('shark')).toBe('creature');
    expect(mouthTreatmentForHead('insectoid-mandible')).toBe('creature');
    expect(muzzleByHead.bovine).toBeDefined();
    expect(muzzleByHead.kobold).toBeDefined();

    const makeCanvas = (calls: string[]) =>
      ({
        width: 0,
        height: 0,
        getContext: () => {
          const mock = makeMockCanvasCtx();
          mock.ctx.createRadialGradient = (() => {
            calls.push('radial');
            return { addColorStop: () => {} };
          }) as unknown as CanvasRenderingContext2D['createRadialGradient'];
          return mock.ctx;
        },
      }) as unknown as HTMLCanvasElement;

    const humanCalls: string[] = [];
    const avianCalls: string[] = [];
    const bovineCalls: string[] = [];
    paintUniversalRoughnessCanvas(makeCanvas(humanCalls), undefined, realismProfile, { headMorph: 'human', plainLips: true });
    paintUniversalRoughnessCanvas(makeCanvas(avianCalls), undefined, realismProfile, { headMorph: 'beak-avian', plainLips: true });
    paintUniversalRoughnessCanvas(makeCanvas(bovineCalls), undefined, realismProfile, { headMorph: 'bovine', plainLips: true });
    expect(humanCalls.length).toBeGreaterThan(avianCalls.length);
    expect(humanCalls.length).toBeGreaterThan(bovineCalls.length);
  });

  it('integrates bovine and kobold head-mesh snouts with zero bolted-on SphereGeometry muzzle and bilateral bovine ears', () => {
    for (const species of ['anthro-bovine', 'kobold'] as const) {
      const pal = rigPaletteFromVisualSpec({ speciesModel: species, shoeLayer: 'removed' }, { age: 24, dressState: 'clothed' });
      const ev = evaluateUniversalHuman(pal, render, profile);
      expect(ev.jawExtension, species).toBeGreaterThan(0.035);
      const rig = buildProceduralAnimeRig(pal, render);
      try {
        const muzzleName = species === 'anthro-bovine' ? 'species_muzzle_bovine' : 'species_muzzle_kobold';
        const muzzle = rig.root.getObjectByName(muzzleName) as THREE.Mesh;
        expect(muzzle, muzzleName).toBeInstanceOf(THREE.Mesh);
        expect(muzzle.geometry).not.toBeInstanceOf(THREE.SphereGeometry);
        assertClosedPositiveVolume(muzzle, muzzleName);
        if (species === 'anthro-bovine') {
          expect(rig.root.getObjectByName('species_ear_L')).toBeDefined();
          expect(rig.root.getObjectByName('species_ear_R')).toBeDefined();
        }
      } finally {
        rig.dispose();
      }
    }
  });

  it('builds refined hinged avian beak, upgraded paws/hooves/talons, and crests/manes with closed positive-volume lofts', () => {
    const cases = [
      { id: 'anthro-avian', mustHave: ['species_beak_avian', 'species_jaw_mandible_beak', 'species_hallux_l', 'species_hallux_r'] },
      { id: 'anthro-equine', mustHave: ['species_equine_mane', 'species_equine_forelock', 'species_fetlock_tuft_l', 'species_fetlock_tuft_r'] },
      { id: 'centaur', mustHave: ['species_equine_mane', 'species_equine_forelock'] },
      { id: 'anthro-canine', mustHave: ['species_cheek_ruff_L', 'species_cheek_ruff_R'] },
      { id: 'anthro-feline', mustHave: ['species_cheek_ruff_L', 'species_cheek_ruff_R'] },
      { id: 'dragonkin', mustHave: ['species_draconic_crest'] },
    ] as const;
    for (const c of cases) {
      const pal = rigPaletteFromVisualSpec({ speciesModel: c.id, shoeLayer: 'removed' }, { age: 24, dressState: 'clothed' });
      const rig = buildProceduralAnimeRig(pal, render);
      try {
        for (const name of c.mustHave) {
          const obj = rig.root.getObjectByName(name) as THREE.Mesh;
          expect(obj, `${c.id}:${name}`).toBeInstanceOf(THREE.Mesh);
          assertClosedPositiveVolume(obj, `${c.id}:${name}`);
        }
      } finally {
        rig.dispose();
      }
    }
  });

  it('keeps a horse’s forehead whole and its eyes clear in every style', () => {
    const at = (mesh: THREE.Mesh, i: number) => new THREE.Vector3().fromBufferAttribute(mesh.geometry.getAttribute('position'), i);
    for (const style of ['semi-realistic-anime', 'semi-realistic-illustrated', 'soft-anime-cel', 'editorial-realism']) {
      const look = resolveArtStyle(style).render;
      const build = (hairBangs: string) =>
        buildProceduralAnimeRig(
          rigPaletteFromVisualSpec({ speciesModel: 'anthro-equine', hairBangs } as never, { age: 24, dressState: 'clothed' }),
          look,
        );
      const rig = build('curtain');
      const bare = build('none');
      try {
        const head = rig.root.getObjectByName('head_skin') as THREE.Mesh;
        const points = Array.from({ length: head.geometry.getAttribute('position').count }, (_, i) => at(head, i));
        // The furthest forward is the end of the nose, and the brow is well behind it.
        const nose = points.reduce((a, b) => (b.z > a.z ? b : a));
        const top = Math.max(...points.map((p) => p.y));
        const brow = Math.max(...points.filter((p) => p.y > nose.y + (top - nose.y) * 0.45).map((p) => p.z));
        expect(brow, style).toBeLessThan(nose.z - 0.05);
        // One or the other hangs over the forehead, never both.
        expect(rig.root.getObjectByName('species_equine_forelock')!.visible, style).toBe(false);
        expect(bare.root.getObjectByName('species_equine_forelock')!.visible, style).toBe(true);
        // The fringe lies on the brow, not out over the nose.
        rig.root.updateMatrixWorld(true);
        const fringe = new THREE.Box3().setFromObject(rig.root.getObjectByName('hair_bangs')!);
        expect(fringe.max.z, style).toBeLessThan(brow + 0.05);
      } finally {
        rig.dispose();
        bare.dispose();
      }
    }
  });

  it('renders 2D bovine/kobold muzzles, multi-angle drawBeak2D, and full 2D puppets without throwing', () => {
    class MockPath2D {
      moveTo() {}
      lineTo() {}
      quadraticCurveTo() {}
      bezierCurveTo() {}
      arc() {}
      ellipse() {}
      rect() {}
      addPath() {}
      closePath() {}
    }
    vi.stubGlobal('Path2D', MockPath2D);
    expect(muzzleSpecFor('bovine')).not.toBeNull();
    expect(muzzleSpecFor('kobold')).not.toBeNull();
    expect(muzzleSpecFor('human')).toBeNull();
    expect(muzzleSpecFor('beak-avian')).toBeNull();

    const { ctx } = makeMockCanvasCtx();
    const ink = { skin: '#e8c4a8', edge: '#2a1d24', dark: '#543b45', weight: 2, zScale: 1, smile: 0.2, open: 0.45 };
    for (const t of [0, 0.5, 1]) {
      expect(() => drawMuzzle(ctx, muzzleSpecFor('bovine')!, t, ink)).not.toThrow();
      expect(() => drawMuzzle(ctx, muzzleSpecFor('kobold')!, t, ink)).not.toThrow();
      expect(() => drawBeak2D(ctx, t, ink)).not.toThrow();
    }

    const stylePreset = resolveArtStyle('modern-anime-cel');
    const pose = Object.values(BUILTIN_POSES)[0]!;
    for (const sp of ['anthro-bovine', 'kobold', 'anthro-avian', 'anthro-equine', 'dragonkin', 'anthro-canine'] as const) {
      const pal = rigPaletteFromVisualSpec({ speciesModel: sp, shoeLayer: 'removed' }, { age: 24, dressState: 'clothed' });
      expect(() =>
        renderRig2DStage(ctx, {
          width: 400,
          height: 480,
          style: stylePreset,
          primary: { actorId: sp, pose, palette: pal, yawDeg: 28, animationState: { bodyLoop: 'idle' } },
          elapsedSeconds: 0.4,
        }),
      ).not.toThrow();
    }
  });
});
