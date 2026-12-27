import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting, settingScenarios } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { primitiveRidgePoles } from '../src/lib/world/era-buildings';
import { OpenWorld } from '../src/lib/world/open-world';
import { buildPartsMesh, createWorldMaterials } from '../src/lib/world/prop-mesh';
import { buildTrainCarSpecs } from '../src/lib/world/rail-props';
import { placeBubbles } from '../src/lib/world/speech';
import { treeCoversHouse } from '../src/lib/world/street-scene';

describe('things that looked broken in the world', () => {
  it('keeps the depot, its sign and its platform out of the way of the train', () => {
    for (const setting of ['city', 'ironbridge', 'brassworks', 'sunreach', 'highspire']) {
      const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS));
      const game = Game.create(content, settingScenarios(content, setting)[0]!.id, { seed: 3, player: { name: 'Wren', pronouns: 'she', age: 27 } });
      const open = new OpenWorld(game.world);
      open.refresh();
      open.chunk(0, 0);
      const chunk = [...open.built()].find((c) => c.railCorridor)!;
      const rail = chunk.railCorridor!;
      const depot = chunk.objects.find((o) => o.id.endsWith(':rail-depot'))!;
      const side = rail.z - Math.max(...buildTrainCarSpecs(rail.era).map((c) => c.d)) / 2;
      for (const parts of [depot.parts, depot.lod!.far!, depot.lod!.nearBuilder!()])
        expect(Math.max(...parts.map((p) => depot.z + p.z + p.d / 2)), setting).toBeLessThan(side);
    }
  });

  it('brings hut poles out at the peak of the roof, not through its slope', () => {
    const h = 2.6;
    const poles = primitiveRidgePoles(0, 0, 0, h).filter((p) => p.s === 'limb');
    expect(poles).toHaveLength(4);
    for (const p of poles) {
      expect(p.y).toBeGreaterThan(h * 0.8);
      expect(p.y + p.h).toBeGreaterThan(h);
      expect(Math.hypot(p.x + p.lean![0], p.z + p.lean![1])).toBeLessThan(0.5);
    }
  });

  it('gives wheels a round rim', () => {
    const mats = createWorldMaterials({ cel: true, ink: null });
    const wheel = buildTrainCarSpecs('modern')[0]!.parts.find((p) => p.s === 'ball')!;
    const mesh = buildPartsMesh([{ x: 0, y: 0, z: 0, parts: [wheel] }], mats);
    const rim = new Set<string>();
    mesh.traverse((n) => {
      const pos = (n as THREE.Mesh).geometry?.getAttribute('position');
      for (let i = 0; pos && i < pos.count; i++) {
        const [x, y] = [pos.getX(i) - wheel.x, pos.getY(i) - wheel.y - wheel.h / 2];
        if (Math.hypot(x, y) > wheel.w * 0.49) rim.add(Math.round((Math.atan2(y, x) * 180) / Math.PI + 360).toString());
      }
    });
    expect(rim.size).toBeGreaterThanOrEqual(14);
    mats.dispose();
  });

  it('takes away only the trees between the camera and an opened house', () => {
    const house = { x: 0, z: 0, w: 15, d: 10 };
    const south = { x: 0, y: 8, z: 14 };
    const tree = (x: number, z: number) => ({ x, z, h: 5.3 });
    expect(treeCoversHouse(tree(4, 8), house, south)).toBe(true);
    expect(treeCoversHouse(tree(4, -8), house, south)).toBe(false);
    expect(treeCoversHouse(tree(14, 8), house, south)).toBe(false);
    expect(treeCoversHouse(tree(4, 30), house, south)).toBe(false);
    // From the other side it is the other tree.
    expect(treeCoversHouse(tree(4, -8), house, { x: 0, y: 8, z: -14 })).toBe(true);
    // From straight above nothing stands in front.
    expect(treeCoversHouse(tree(4, 8), house, { x: 0, y: 20, z: 0 })).toBe(false);
  });

  it('keeps speech bubbles clear of the buttons', () => {
    const buttons = { x: 420, y: 340, w: 170, h: 50 };
    const [b] = placeBubbles([{ x: 500, y: 390, w: 160, h: 40 }], 600, 400, [], 6, [buttons]);
    expect(b!.y + 40).toBeLessThanOrEqual(buttons.y);
    // One that isn't in the way stays over its speaker.
    const [c] = placeBubbles([{ x: 200, y: 390, w: 160, h: 40 }], 600, 400, [], 6, [buttons]);
    expect(c!.y).toBe(350);
  });
});
