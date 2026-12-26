import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, TECH_AGES, TECH_TIMELINES } from '@lifesim/bundled';
import type { FrameKind } from '../src/frame';
import { machinesFor } from '../src/machines';
import { METHODS, methodsFor } from '../src/methods';
import { PARTS, partsFor } from '../src/parts';
import { cargoFor } from '../src/cargo';
import { FITTING_METHODS, fittingMethodFor } from '../src/trades';
import { usualParts } from '../src/house';

const player = { name: 'Wren Hale', pronouns: 'she' as const, age: 27 };
const createCity = () => Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', { seed: 5, player });
const KINDS: FrameKind[] = ['footing', 'floor', 'post', 'wall', 'low', 'beam', 'stairs', 'ladder', 'roof'];

describe('historical construction eras & alternate-history techniques', () => {
  it('guarantees every FrameKind has at least one build method in every age and every timeline', () => {
    const g = createCity();
    for (const age of TECH_AGES) {
      g.emit('flag.set', { key: 'techAge', value: age.id });
      g.emit('flag.set', { key: 'techTimeline', value: 'standard' });
      for (const kind of KINDS) {
        expect(methodsFor(g, { kind, part: 'any' }).length, `${kind} in ${age.id}`).toBeGreaterThan(0);
      }
    }
    for (const tl of TECH_TIMELINES) {
      g.emit('flag.set', { key: 'techAge', value: tl.defaultAge ?? 'connected' });
      g.emit('flag.set', { key: 'techTimeline', value: tl.id });
      for (const kind of KINDS) {
        expect(methodsFor(g, { kind, part: 'any' }).length, `${kind} in ${tl.id}`).toBeGreaterThan(0);
      }
    }
  });

  it('guarantees every `of` prefix in METHODS and FITTING_METHODS matches a real PARTS id', () => {
    for (const m of METHODS) {
      for (const prefix of m.of ?? []) {
        expect(
          PARTS.some((p) => p.id.startsWith(prefix)),
          `METHODS.${m.id} prefix ${prefix}`,
        ).toBe(true);
      }
    }
    for (const f of FITTING_METHODS) {
      for (const prefix of f.of ?? []) {
        expect(
          PARTS.some((p) => p.id.startsWith(prefix)),
          `FITTING_METHODS.${f.id} prefix ${prefix}`,
        ).toBe(true);
      }
    }
  });

  it('exposes authentic parts, methods, fittings and machines for historical & alt-history eras', () => {
    const g = createCity();

    // Primitive: rammed earth, adobe, hide roof, firepit hearth.
    g.emit('flag.set', { key: 'techAge', value: 'primitive' });
    g.emit('flag.set', { key: 'techTimeline', value: 'standard' });
    expect(partsFor(g, 'wall').some((p) => p.id === 'wall.adobe')).toBe(true);
    expect(methodsFor(g, { kind: 'wall', part: 'wall.adobe' }).some((m) => m.id === 'wall.adobe')).toBe(true);
    expect(fittingMethodFor(g, 'chimney', 'chimney.firepit').id).toBe('fit.chimney-firepit');
    expect(usualParts(g).wall).toBe('wall.adobe');

    // Renaissance: hand-crane still available, slate roof & ashlar vaults.
    g.emit('flag.set', { key: 'techAge', value: 'renaissance' });
    expect(machinesFor(g).some((m) => m.id === 'hand-crane')).toBe(true);
    expect(partsFor(g, 'roof').some((p) => p.id === 'roof.slate')).toBe(true);
    expect(methodsFor(g, { kind: 'floor', part: 'floor.vault' }).some((m) => m.id === 'floor.stone-vault')).toBe(true);
    expect(fittingMethodFor(g, 'plumbing', 'plumbing.aqueduct').id).toBe('fit.plumbing-aqueduct');

    // 1st Industrial (Steam): cast iron, wrought iron, mill brick, boiler flue.
    g.emit('flag.set', { key: 'techAge', value: 'steam' });
    expect(partsFor(g, 'post').some((p) => p.id === 'post.cast-iron')).toBe(true);
    expect(methodsFor(g, { kind: 'beam', part: 'beam.wrought-iron' }).some((m) => m.id === 'iron.cast-wrought')).toBe(true);
    expect(fittingMethodFor(g, 'chimney', 'chimney.boiler').id).toBe('fit.chimney-boiler');

    // 2nd Industrial (Electric): reinforced concrete & knob-and-tube wiring.
    g.emit('flag.set', { key: 'techAge', value: 'electric' });
    expect(methodsFor(g, { kind: 'wall', part: 'wall.reinforced-concrete' }).some((m) => m.id === 'concrete.reinforced')).toBe(true);
    expect(fittingMethodFor(g, 'wiring', 'wiring.knob-tube').id).toBe('fit.wiring-knob-tube');

    // 3rd Industrial (Digital): prefab concrete, drywall, PVC.
    g.emit('flag.set', { key: 'techAge', value: 'digital' });
    expect(methodsFor(g, { kind: 'wall', part: 'wall.prefab' }).some((m) => m.id === 'panel.prefab-concrete')).toBe(true);
    expect(fittingMethodFor(g, 'plumbing', 'plumbing.pvc').id).toBe('fit.plumbing-pvc');

    // Steampunk timeline: brass-riveted frames, copper roofs, pneumatic conduit, steam crane, no digital crane.
    g.emit('flag.set', { key: 'techAge', value: 'steam' });
    g.emit('flag.set', { key: 'techTimeline', value: 'steampunk' });
    expect(partsFor(g, 'wall').some((p) => p.id === 'wall.brass-riveted')).toBe(true);
    expect(methodsFor(g, { kind: 'wall', part: 'wall.brass-riveted' }).some((m) => m.id === 'steampunk.brass-rivet')).toBe(true);
    expect(fittingMethodFor(g, 'wiring', 'wiring.pneumatic').id).toBe('fit.wiring-pneumatic');
    expect(usualParts(g).roof).toBe('roof.copper-dome');

    // Solarpunk timeline: mass timber, glulam, living roofs, DC microgrid.
    g.emit('flag.set', { key: 'techAge', value: 'connected' });
    g.emit('flag.set', { key: 'techTimeline', value: 'solarpunk' });
    expect(partsFor(g, 'roof').some((p) => p.id === 'roof.living')).toBe(true);
    expect(methodsFor(g, { kind: 'wall', part: 'wall.mass-timber' }).some((m) => m.id === 'solarpunk.mass-timber')).toBe(true);
    expect(fittingMethodFor(g, 'wiring', 'wiring.microgrid').id).toBe('fit.wiring-microgrid');

    // Arcane-Industrial: rune-bonded stone, crystal conduits, alchemy cistern.
    g.emit('flag.set', { key: 'techAge', value: 'renaissance' });
    g.emit('flag.set', { key: 'techTimeline', value: 'arcane-industrial' });
    expect(partsFor(g, 'wall').some((p) => p.id === 'wall.rune-stone')).toBe(true);
    expect(methodsFor(g, { kind: 'wall', part: 'wall.rune-stone' }).some((m) => m.id === 'arcane.rune-bond')).toBe(true);
    expect(fittingMethodFor(g, 'wiring', 'wiring.crystal-conduit').id).toBe('fit.wiring-crystal');
    expect(fittingMethodFor(g, 'plumbing', 'plumbing.alchemy-cistern').id).toBe('fit.plumbing-alchemy');

    // Track override decouples transport cargo vehicles and automation bots independently of building age.
    g.emit('flag.set', { key: 'techAge', value: 'medieval' });
    g.emit('flag.set', { key: 'techTimeline', value: 'standard' });
    g.emit('flag.set', { key: 'techTracks', value: { transport: 'electric', automation: 'automated' } });
    expect(cargoFor(g).some((c) => c.id === 'lorry')).toBe(true);
    expect(machinesFor(g).some((m) => m.id === 'builder-bot')).toBe(true);
    expect(methodsFor(g, { kind: 'wall', part: 'wall.wattle' }).some((m) => m.id === 'bots.crew')).toBe(true);
  });
});
