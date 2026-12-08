import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, packToMod } from '../src';
import { equipmentSkillMultiplier, equipmentWeatherProtection, hasEquipmentTag, ownedEquipment } from '@lifesim/mod-core-life';
import { describeWorn, wardrobeWeatherProtection, wornSlots } from '@lifesim/mod-style';
import { furnitureAt, homeMealBonus, homeSkillBonus } from '@lifesim/mod-home';
import { vehiclesOf } from '@lifesim/mod-transport';

describe('Pack v2 universal catalog schemas & ownership mechanics', () => {
  it('loads declarative garments, equipment, furniture, vehicles, traits, presets, and shops from a JSON pack', () => {
    const res = packToMod({
      format: 'lifesim-pack',
      id: 'studio-kit',
      name: 'Studio Kit',
      version: '0.1.0',
      requires: { city: '^0.7.0' },
      garments: [
        {
          id: 'studio-kit.trench',
          slot: 'outerwear',
          label: 'Canvas trench coat',
          wear: 'a canvas trench coat',
          price: 95,
          fits: { interview: 0.1, date: 0.06 },
          weatherProtection: ['rain'],
        },
      ],
      equipment: [
        {
          id: 'studio-kit.camera',
          label: 'Rangefinder camera',
          slot: 'hobby',
          price: 220,
          soldAt: 'gear',
          description: 'Compact 35mm camera.',
          effects: {
            unlocksTags: ['can:photograph'],
            skillMultipliers: { 'skill.charisma': 1.15 },
            weatherProtection: ['cold'],
          },
        },
      ],
      furniture: [
        {
          id: 'studio-kit.desk',
          slot: 'desk',
          name: 'a drafting desk',
          label: 'Drafting desk',
          price: 160,
          description: 'Wide oak desk.',
          skillBonus: { 'skill.computing': 1.2 },
          mealBonus: 1.1,
        },
      ],
      vehicles: [
        {
          id: 'studio-kit.ebike',
          label: 'Cargo e-bike',
          mode: 'bike',
          price: 680,
          soldAt: 'bikes',
          parks: true,
          speedKmh: 25,
          rainProtected: false,
          description: 'Electric assist for hills.',
        },
      ],
      traits: [{ id: 'studio-kit.observant', label: 'Observant', description: 'Notices small details.' }],
      characterPresets: [
        {
          id: 'studio-kit.preset',
          label: 'Photojournalist',
          tagline: 'Always carrying a roll of film.',
          bio: 'Freelance photographer.',
          traits: ['studio-kit.observant'],
          quirks: ['golden hour'],
          startingItems: { 'studio-kit.camera': 1 },
          worn: { outerwear: 'studio-kit.trench' },
        },
      ],
      shops: [{ id: 'studio-kit.camera-shop', tag: 'shop:camera', title: 'Camera Counter', kind: 'equipment' }],
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const mods = [...BUNDLED_MODS, res.mod];
    const { content } = loadMods(mods, [...mods.filter((m) => m.id !== 'town').map((m) => m.id)]);
    const g = Game.create(content, 'city.new-in-town', {
      seed: 1,
      player: {
        name: 'Nora',
        pronouns: 'she',
        age: 26,
        bio: 'Freelance photographer.',
        quirks: ['golden hour'],
        traits: ['studio-kit.observant', 'curious', 'warm'],
        startingStats: { 'skill.computing': 25 },
        startingItems: { 'studio-kit.camera': 1, 'studio-kit.desk': 1 },
        worn: { outerwear: 'studio-kit.trench' },
        startingMoney: 900,
        sandbox: true,
      },
    });

    expect(g.player.bio).toBe('Freelance photographer.');
    expect(g.player.flags.quirks).toEqual(['golden hour']);
    expect(g.player.traits).toContain('studio-kit.observant');
    expect(g.stat(g.player.id, 'money')).toBe(900);
    expect(g.stat(g.player.id, 'skill.computing')).toBe(25);

    // Modular wardrobe + rain protection
    expect(wornSlots(g, g.player.id)).toEqual({ outerwear: 'studio-kit.trench' });
    expect(describeWorn(g, g.player.id)).toContain('canvas trench coat');
    expect(wardrobeWeatherProtection(g, g.player.id).has('rain')).toBe(true);

    // Declarative equipment effects
    expect(ownedEquipment(g, g.player.id).map((e) => e.id)).toContain('studio-kit.camera');
    expect(hasEquipmentTag(g, g.player.id, 'can:photograph')).toBe(true);
    expect(equipmentSkillMultiplier(g, g.player.id, 'skill.charisma')).toBeCloseTo(1.15);
    expect(equipmentWeatherProtection(g, g.player.id).has('cold')).toBe(true);

    // Multi-slot furniture setup + skill bonus + sell
    const setupDesk = g.options().find((o) => o.actionId === 'home.set-up' && o.variant === 'studio-kit.desk');
    expect(setupDesk?.enabled).toBe(true);
    g.perform(setupDesk!.key);
    expect(furnitureAt(g, g.player.homeId!)).toContain('studio-kit.desk');
    expect(homeSkillBonus(g, g.player.homeId!, 'skill.computing')).toBeCloseTo(1.2);
    expect(homeMealBonus(g, g.player.homeId!)).toBeCloseTo(1.1);

    const sellDesk = g.options().find((o) => o.actionId === 'home.sell' && o.variant === 'studio-kit.desk');
    expect(sellDesk?.enabled).toBe(true);
    const beforeSell = g.stat(g.player.id, 'money');
    g.perform(sellDesk!.key);
    expect(furnitureAt(g, g.player.homeId!)).not.toContain('studio-kit.desk');
    expect(g.stat(g.player.id, 'money')).toBe(beforeSell + 80);

    // Vehicle from pack registered & sellable
    expect(g.content.customRegistry('vehicles')?.get('studio-kit.ebike')).toBeTruthy();
    expect(vehiclesOf(g, g.player.id)).toEqual([]);

    // Deterministic replay equality holds across all new events & flags!
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });
});
