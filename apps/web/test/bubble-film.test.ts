import * as THREE from 'three';
import { expect, it } from 'vitest';
import { resolveArtStyle, rigPaletteFromVisualSpec, visualSpecFromCharacter } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { bubbleBreath, createBubbleFilm } from '../src/lib/rig3d/bubble-film';
import { traceFilm, type FilmFragment } from '../src/lib/rig3d/surface-burst';

it.each([30, 60, 120])('integrates the breath and returns without a burst at %i Hz', (hz) => {
  const root = new THREE.Group(),
    head = new THREE.Bone(),
    face = new THREE.Mesh();
  root.add(head, face);
  const f = createBubbleFilm({
    root,
    head,
    face,
    lip: () => new THREE.Vector3(),
    chest: () => undefined,
    drawBack: true,
    radius: 0.055,
    color: '#ff66aa',
  });
  try {
    let flow = 0,
      peak = 0,
      min = 0;
    for (let i = 1; i <= hz * 4; i++) {
      f.update(1 / hz);
      const b = bubbleBreath(i / hz, false, true);
      flow += b.flow / hz;
      peak = Math.max(peak, f.stats.radiusMm);
      min = Math.min(min, f.stats.flowMlPerSec);
      expect(f.stats.launched).toBe(0);
      expect(flow).toBeCloseTo(b.volume, 1);
    }
    expect(peak).toBeCloseTo(55);
    expect(flow).toBeCloseTo(0, 3);
    expect(min).toBeLessThan(0);
    expect(f.stats.radiusMm).toBe(0);
    f.update(0);
    expect(f.stats.seconds).toBeCloseTo(4);
  } finally {
    f.dispose();
    face.geometry.dispose();
    for (const material of [face.material].flat()) material.dispose();
  }
  expect(root.getObjectByName('bubble_film')).toBeUndefined();
});

it('retains first impacts and leaves missed ballistic fragments unbound', () => {
  const near = new THREE.Mesh(new THREE.PlaneGeometry(1, 1)),
    far = near.clone();
  far.position.z = -0.03;
  far.updateMatrixWorld();
  const paths: FilmFragment[] = [0.02, 1.2].map((x) => ({
    start: new THREE.Vector3(x, 0, 0.08),
    velocity: new THREE.Vector3(0, 0, -1),
    radius: 0.004,
  }));
  traceFilm(paths, [
    { mesh: far, partner: true },
    { mesh: near, partner: false },
  ]);
  expect(paths[1]!.impact).toBeUndefined();
  const hit = paths[0]!.impact!;
  expect(hit.surface).toBe(near);
  expect(hit.flight).toBeCloseTo(0.08, 5);
  expect(hit.weights.toArray().reduce((a, b) => a + b)).toBeCloseTo(1);
  near.geometry.dispose();
  for (const material of [near.material].flat()) material.dispose();
});

it('keeps the lip anchor in sync and restores body, gum and style selections independently', () => {
  const render = resolveArtStyle('soft-anime-cel').render;
  for (const motionStyle of ['authored', 'natural', 'exaggerated'] as const) {
    const saved = { speciesModel: 'bubblegum', bubbleGum: 'large-return', motionStyle };
    const spec = visualSpecFromCharacter({ id: 'look', flags: { visualLook: saved } });
    expect(spec).toMatchObject(saved);
    const pal = rigPaletteFromVisualSpec(spec, { age: 24, dressState: 'clothed' });
    const rig = buildProceduralAnimeRig(pal, render);
    try {
      rig.root.rotation.y = 0.2;
      rig.setAnimationState?.({ bodyLoop: 'talking' });
      for (let i = 0; i < 12; i++) rig.update(1 / 30, i / 30);
      const lip = rig.getInteractionSockets!().mouthContact.position;
      const mount = rig.getInspectionPort!('mouth')!.frameAt(0).position;
      expect(mount.distanceTo(lip)).toBeLessThan(0.006);
      expect(rig.root.getObjectByName('bubble_film')!.userData.style).toBe(motionStyle);
    } finally {
      rig.dispose();
    }
  }
});
