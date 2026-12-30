import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import { shortActorLabel } from '../src/components/world/world-stage-state';
import { OpenWorld } from '../src/lib/world/open-world';
import { buildPowerProp, POWER_SIZES } from '../src/lib/world/power-props';
import { stationMovers } from '../src/lib/world/station-movers';
import { isForegroundPlant, treeCoversHouse } from '../src/lib/world/street-scene';

function bootSetting(setting: string) {
  const mods = modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  const sc = content.scenarios.all().find((s) => content.scenarios.ownerOf(s.id) === setting)!;
  return Game.create(content, sc.id, { seed: 7, player: { name: 'Wren', pronouns: 'she', age: 26 } });
}

describe('Stage 1B world polish', () => {
  it('keeps long stranger descriptors like "tired-looking woman" unclipped in 2D name tags', () => {
    const label = shortActorLabel('a tired-looking woman walking home', false);
    expect(label).toBe('tired-looking woman');
    expect(label.length).toBeGreaterThan(16);
    const src = readFileSync(resolve(__dirname, '../src/components/world/WorldStage2D.svelte'), 'utf8');
    expect(src).not.toContain('actor.shortName.slice(0, 16)');
    const puppetSrc = readFileSync(resolve(__dirname, '../src/lib/rig2d/rig2d-puppet.ts'), 'utf8');
    expect(puppetSrc).not.toContain('label.slice(0, 16)');
  });

  it('clears parked cars, bushes, and hedges from prison fronts and foreground occlusion', () => {
    expect(isForegroundPlant({ kind: 'tree' })).toBe(true);
    expect(isForegroundPlant({ kind: 'bush' })).toBe(true);
    expect(isForegroundPlant({ kind: 'hedge' })).toBe(true);
    expect(isForegroundPlant({ kind: 'bench' })).toBe(false);
    // Low bush right in front of the prison front should be flagged as covering it in 2D Side.
    expect(treeCoversHouse({ x: 0, z: 12, h: 0.9 }, { x: 0, z: 0, w: 40, d: 20 }, { x: 0, y: 12, z: 80 })).toBe(true);

    const game = bootSetting('city');
    const open = new OpenWorld(game.world);
    const prisons = [open.chunk(0, 0), open.chunk(0, 1), open.chunk(1, 0), open.chunk(-1, 0)].flatMap((c) =>
      c.objects.filter((o) => o.kind === 'building' && o.blueprint?.archetype === 'prison').map((p) => ({ p, objects: c.objects })),
    );
    for (const { p, objects } of prisons) {
      const blocking = objects.filter(
        (o) =>
          (o.kind === 'car' || isForegroundPlant(o)) && Math.abs(o.x - p.x) <= p.w / 2 + 2 && o.z >= p.z + p.d / 2 - 0.5 && o.z <= p.z + p.d / 2 + 16,
      );
      expect(blocking).toEqual([]);
    }
  });

  it('spawns 3D power-station chimney and cooling-tower smoke cleanly above each rim', () => {
    const chParts = buildPowerProp('chimney', ...POWER_SIZES.chimney);
    const chTop = Math.max(...chParts.map((p) => p.y + p.h));
    const ctParts = buildPowerProp('cooling-tower', ...POWER_SIZES['cooling-tower']);
    const ctTop = Math.max(...ctParts.filter((p) => p.s === 'cyl').map((p) => p.y + p.h));
    expect(chTop).toBeCloseTo(40.4, 1);
    expect(ctTop).toBeCloseTo(30.5, 1);
    expect(stationMovers).toBeTypeOf('function');

    const src = readFileSync(resolve(__dirname, '../src/lib/world/station-movers.ts'), 'utf8');
    const chMatch = src.match(/chimney:\s*\{\s*up:\s*([\d.]+)/);
    const ctMatch = src.match(/'cooling-tower':\s*\{\s*up:\s*([\d.]+)/);
    expect(Number(chMatch?.[1])).toBeGreaterThanOrEqual(chTop);
    expect(Number(ctMatch?.[1])).toBeGreaterThanOrEqual(ctTop);
  });
});
