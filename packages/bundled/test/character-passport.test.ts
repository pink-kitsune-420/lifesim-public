import { describe, expect, it } from 'vitest';
import { Game, WorldHost, exportCharacterCard, loadMods, parseCharacterCard, type PlayerSpec } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  applyPassportToCharacter,
  bringNpcHere,
  characterStatureOf,
  characterStyleOf,
  effectiveItemPrice,
  modsForSetting,
  occupantProfileForCharacter,
  sandboxRulesOf,
  setCharacterStature,
  setSandboxRules,
  snapshotCharacterCard,
  summonPassportVisitor,
} from '../src/index';

const cityContent = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const medContent = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'aldermere', DEFAULT_MODS)).content;

function startCity(seed = 42, playerOverrides: Partial<PlayerSpec> = {}) {
  return Game.create(cityContent, 'city.new-in-town', {
    seed,
    player: { name: 'Lyra', pronouns: 'she', age: 26, ...playerOverrides },
  });
}

function startAldermere(seed = 99, playerOverrides: Partial<PlayerSpec> = {}) {
  return Game.create(medContent, 'aldermere.cottage', {
    seed,
    player: { name: 'Rowan', pronouns: 'they', age: 28, ...playerOverrides },
  });
}

describe('Character Passport schema & backward compatibility', () => {
  it('accepts legacy v1 character cards unchanged', () => {
    const legacy = {
      format: 'lifesim-character',
      version: 1,
      setting: 'city',
      player: {
        name: 'Sam',
        pronouns: 'they',
        age: 28,
        traits: ['kind'],
      },
    };
    const res = parseCharacterCard(legacy);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.card.player.name).toBe('Sam');
    expect(res.card.player.scaleTradition).toBeUndefined();
    expect(res.card.player.heightScale).toBeUndefined();
    expect(res.card.player.characterStyle).toBeUndefined();
  });

  it('round-trips extended stature, style, chibi2D, and figure2D fields', () => {
    const card = exportCharacterCard(
      {
        name: 'Pip',
        pronouns: 'she',
        age: 24,
        visualLook: { speciesModel: 'harpy', hairColor: 'cobalt' },
        scaleTradition: 'tall-giant',
        heightScale: 1.25,
        buildScale: 0.92,
        characterStyle: { figure: 'chibi-rounded', artStyle: 'hard-cel' },
        chibi2D: { label: 'A · Rounded', shape: { compact: 0, head: 1.2 } },
        figure2D: { format: 'lifesim.character.v1', label: 'Sharp', body: { head: 0.95 }, face: {}, details: {} },
      },
      { setting: 'city', scenario: 'city.new-in-town' },
    );
    const parsed = parseCharacterCard(card);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.card.player.scaleTradition).toBe('tall-giant');
    expect(parsed.card.player.heightScale).toBe(1.25);
    expect(parsed.card.player.buildScale).toBe(0.92);
    expect(parsed.card.player.characterStyle).toEqual({ figure: 'chibi-rounded', artStyle: 'hard-cel' });
    expect(parsed.card.player.chibi2D).toEqual({ label: 'A · Rounded', shape: { compact: 0, head: 1.2 } });
    expect(parsed.card.player.figure2D?.format).toBe('lifesim.character.v1');
  });

  it('rejects underage (< 18) passport cards', () => {
    const res = parseCharacterCard({
      format: 'lifesim-character',
      version: 1,
      player: { name: 'Kid', pronouns: 'they', age: 15 },
    });
    expect(res.ok).toBe(false);
  });

  it('excludes private identityAnatomy from exported passport cards', () => {
    const card = exportCharacterCard({
      name: 'Nora',
      pronouns: 'she',
      age: 30,
      identityAnatomy: { bodyFrame: 'feminine', customAnatomy: { secret: 1 } },
    });
    expect('identityAnatomy' in card.player).toBe(false);
  });
});

describe('Unified physical stature & body-plan overrides', () => {
  it('keeps standard 1.70 m profiles bit-for-bit unchanged', () => {
    const game = startCity();
    const p = occupantProfileForCharacter(game, game.player.id);
    expect(p.heightM).toBe(1.7);
    expect(p.widthM).toBe(0.5);
    expect(p.bodyPlan).toBe('biped');
    expect(p.needs).toEqual(['biped']);
  });

  it('honors visualLook heightPct/buildPct and custom lowerBody/wingPairs/tailStyle', () => {
    const game = startCity();
    game.setFlag(game.player.id, 'visualLook', {
      heightPct: '115',
      buildPct: '110',
      lowerBody: 'serpentine',
      wingPairs: '1',
      tailStyle: 'draconic-ridged',
    });
    const p = occupantProfileForCharacter(game, game.player.id);
    expect(p.heightM).toBeCloseTo(1.7 * 1.15, 2);
    expect(p.bodyPlan).toBe('serpentine');
    expect(p.needs).toContain('serpentine');
    expect(p.needs).toContain('winged');
    expect(p.needs).toContain('tailed');
  });

  it('applies and clears explicit character stature via replayable event', () => {
    const game = startCity();
    setCharacterStature(game, game.player.id, { scaleTradition: 'tall-giant', heightScale: 1.1 });
    expect(characterStatureOf(game, game.player.id)).toEqual({ scaleTradition: 'tall-giant', heightScale: 1.1 });
    expect(occupantProfileForCharacter(game, game.player.id).heightM).toBeCloseTo(2.25 * 1.1, 2);

    setCharacterStature(game, game.player.id, { scaleTradition: null, heightScale: 1 });
    expect(characterStatureOf(game, game.player.id)).toEqual({});
    expect(occupantProfileForCharacter(game, game.player.id).heightM).toBe(1.7);

    const replayed = Game.replay(cityContent, game.log);
    expect(replayed.world).toEqual(game.world);
  });
});

describe('Cross-pack passport snapshot, summon, replay & host safety', () => {
  it('snapshots an OC in city and summons them cleanly into aldermere with exact replay and zero RNG drift', () => {
    const cityGame = startCity(77, {
      name: 'Kestrel',
      pronouns: 'she',
      age: 27,
      scaleTradition: 'tall-giant',
      heightScale: 1.12,
      characterStyle: { figure: 'chibi-rounded', artStyle: 'hard-cel' },
      visualLook: { speciesModel: 'centaur', hairColor: 'amber' },
    });

    const card = snapshotCharacterCard(cityGame, cityGame.player.id, { includeWriting: true });
    expect(card.player.name).toBe('Kestrel');
    expect(card.player.visualLook?.speciesModel).toBe('centaur');
    expect(card.player.scaleTradition).toBe('tall-giant');
    expect(card.player.characterStyle).toEqual({ figure: 'chibi-rounded', artStyle: 'hard-cel' });

    const medGame = startAldermere(99);
    const rngBefore = JSON.stringify(medGame.rng.snapshot());
    const summoned = summonPassportVisitor(medGame, card, { introduce: true });
    expect(summoned.ok).toBe(true);
    if (!summoned.ok) return;

    const npc = medGame.world.characters[summoned.id]!;
    expect(npc.isPlayer).toBeFalsy();
    expect(npc.location).toBe(medGame.player.location);
    expect(npc.age).toBeGreaterThanOrEqual(18);
    expect(medGame.rel(medGame.player.id, summoned.id).flags.knowsName).toBe(true);
    expect(characterStyleOf(medGame, summoned.id)).toEqual({ figure: 'chibi-rounded', artStyle: 'hard-cel' });
    expect(characterStatureOf(medGame, summoned.id)).toEqual({ scaleTradition: 'tall-giant', heightScale: 1.12 });
    expect(JSON.stringify(medGame.rng.snapshot())).toBe(rngBefore);

    // Second summon gets a deterministic suffixed id.
    const second = summonPassportVisitor(medGame, card, { settleLocally: true });
    expect(second.ok).toBe(true);
    if (second.ok) {
      expect(second.id).not.toBe(summoned.id);
      expect(medGame.world.characters[second.id]?.flags.settledVisitor).toBe(true);
    }

    // Exact replay parity.
    const replayed = Game.replay(medContent, medGame.log);
    expect(replayed.world).toEqual(medGame.world);

    // Apply passport directly to an existing character works cleanly.
    applyPassportToCharacter(medGame, medGame.player.id, card);
    expect(characterStyleOf(medGame, medGame.player.id)).toEqual({ figure: 'chibi-rounded', artStyle: 'hard-cel' });
  });

  it('passes multiplayer WorldHost validation for summoned passport visitors', () => {
    const game = startCity(123);
    const host = new WorldHost(game);
    host.enter(game.world.playerId);
    const probe = startCity(123);
    const beforeLen = probe.log.length;
    const card = exportCharacterCard({
      name: 'Vesper',
      pronouns: 'they',
      age: 29,
      characterStyle: { figure: 'regular', artStyle: 'watercolor' },
    });
    const res = summonPassportVisitor(probe, card);
    expect(res.ok).toBe(true);
    const deltaEvents = probe.log.slice(beforeLen).map((e) => ({ type: e.type, data: e.data }));
    expect(deltaEvents.some((e) => e.type === 'character.add')).toBe(true);
    const accepted = host.change(game.world.playerId, { n: 1, minutes: 0, events: deltaEvents });
    expect(accepted).toBe(true);
  });
});

describe('Live sandbox roleplay rules', () => {
  it('defaults off and leaves standard shop prices and need drains unchanged', () => {
    const game = startCity();
    expect(sandboxRulesOf(game)).toEqual({ freezeNeeds: false, freeShopping: false, freeEdit: false });
    const shop = Object.values(game.world.places).find((p) => p.tags.includes('shop:cafe')) ?? Object.values(game.world.places)[0]!;
    const item = game.content.items.all().find((i) => (i.price ?? 0) > 0)!;
    expect(effectiveItemPrice(game, shop.id, item)).toBeGreaterThan(0);
  });

  it('freezeNeeds halts need decay and freeShopping sets effective item prices to 0', () => {
    const game = startCity(55);
    const shop = Object.values(game.world.places).find((p) => p.tags.includes('shop:cafe')) ?? Object.values(game.world.places)[0]!;
    const item = game.content.items.all().find((i) => (i.price ?? 0) > 0)!;

    setSandboxRules(game, { freezeNeeds: true, freeShopping: true });
    expect(effectiveItemPrice(game, shop.id, item)).toBe(0);

    const foodBefore = game.stat(game.player.id, 'need.food');
    const energyBefore = game.stat(game.player.id, 'need.energy');
    game.advance(360);
    expect(game.stat(game.player.id, 'need.food')).toBe(foodBefore);
    expect(game.stat(game.player.id, 'need.energy')).toBe(energyBefore);

    const otherNpc = Object.values(game.world.characters).find((c) => !c.isPlayer && c.id !== game.player.id)!;
    expect(bringNpcHere(game, otherNpc.id)).toBe(true);
    expect(game.world.characters[otherNpc.id]!.location).toBe(game.player.location);

    setSandboxRules(game, { freezeNeeds: false, freeShopping: false });
    expect(game.world.flags.sandboxRules).toBeUndefined();
    expect(Game.replay(cityContent, game.log).world).toEqual(game.world);
  });
});
