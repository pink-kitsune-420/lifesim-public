import { expect, it } from 'vitest';
import { resolveArtStyle, rigPaletteFromVisualSpec, visualSpecFromCharacter } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { applyPatch, characterRegistry, project } from '../src/lib/studio/character';
import { StudioDocument } from '../src/lib/studio/document';
import { biteSeconds, gumMotion } from '../src/lib/rig3d/gum-motion';

it('persists a custom gum color and pace through Studio and the visual look', () => {
  const registry = characterRegistry([]);
  const look = { gumColor: '#29cfbd', bubbleGum: 'return', gumChew: 'brisk' } as const;
  const source = { look: {}, fields: {}, traits: {} };
  const doc = new StudioDocument(registry, project(registry, source));
  const patch = project(registry, { ...source, look });
  doc.setMany(patch, 'Choose gum');
  expect(applyPatch(source, doc.current).look).toMatchObject(look);
  expect(() => doc.set('lifesim.look.gumColor', 'red')).toThrow();
  const restored = visualSpecFromCharacter({ id: 'a', flags: { visualLook: applyPatch(source, doc.current).look } });
  expect(restored).toMatchObject(look);
  expect(rigPaletteFromVisualSpec(restored)).toMatchObject(look);
  expect(visualSpecFromCharacter({ id: 'a', flags: { visualLook: { gumColor: '#abcdef00', gumChew: 'bad' } } })).not.toHaveProperty('gumColor');
});

it.each(['slow', 'regular', 'brisk'] as const)('alternates sides and opens on the upstroke at %s pace', (pace) => {
  const beat = biteSeconds(pace);
  const closed = gumMotion(0, pace, 'natural', true);
  const next = gumMotion(beat, pace, 'natural', true);
  expect(next.side).toBe(-closed.side);
  expect(next.jaw).toBeCloseTo(closed.jaw, 8);
  expect(gumMotion(beat * 0.56, pace, 'natural', true).jaw).toBeGreaterThan(closed.jaw + 0.2);
  expect(gumMotion(beat * 3, pace, 'natural', false).fade).toBeCloseTo(0, 8);
});

it('uses the oral rig for chewing without a film and clears the wad for a manual mouth action', () => {
  const rig = buildProceduralAnimeRig(
    rigPaletteFromVisualSpec({ bubbleGum: 'chew', gumColor: '#29cfbd' }, { age: 24, dressState: 'clothed' }),
    resolveArtStyle('soft-anime-cel').render,
  );
  try {
    rig.update(0.016, 0.38);
    const wad = rig.root.getObjectByName('chewing_gum')!;
    expect(wad.visible).toBe(true);
    expect(wad.parent?.name).toBe('lower_oral_pivot');
    expect(rig.root.getObjectByName('bubble_film')).toBeUndefined();
    rig.setAnimationState?.({ oral: { action: 'yawn' } });
    rig.update(0.016, 0.4);
    expect(wad.visible).toBe(false);
  } finally {
    rig.dispose();
  }
});

it('ignores paused wall time and keeps chewing phase across resume', () => {
  const rig = buildProceduralAnimeRig(
    rigPaletteFromVisualSpec({ bubbleGum: 'chew' }, { age: 24, dressState: 'clothed' }),
    resolveArtStyle('soft-anime-cel').render,
  );
  try {
    const wad = rig.root.getObjectByName('chewing_gum')!;
    rig.update(0.04, 0.04);
    const jaw = wad.userData.jaw;
    rig.setPlayback?.({ paused: true });
    rig.update(0.04, 15);
    expect(wad.userData.jaw).toBe(jaw);
    rig.setPlayback?.({ paused: false });
    rig.update(0.04, 15.04);
    expect(wad.userData.jaw).toBeCloseTo(gumMotion(0.08, undefined, undefined, true).jaw, 8);
  } finally {
    rig.dispose();
  }
});
