import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  artStyleForCharacter,
  artStyleOf,
  BUNDLED_MODS,
  CAST_STYLE_FLAG,
  CAST_STYLE_OPTION_ID,
  CHARACTER_ART_STYLE_OPTIONS,
  CHARACTER_STYLE_FLAG,
  chibiLook,
  compileUniversePack,
  DEFAULT_MODS,
  modsForSetting,
  packToMod,
  readCharacterStyle,
  resolveCharacterStyle,
  setCharacterChibi,
  setCharacterStyle,
  setWorldCastStyle,
  settingsIn,
  UNIVERSE_TEMPLATES,
  WORLD_SCALE_OPTION_ID,
  worldCastStyleOf,
} from '../src';

const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const start = (options?: Record<string, string>, playerExtra?: Record<string, unknown>) =>
  Game.create(content, 'city.new-in-town', {
    seed: 42,
    player: { name: 'Jules', age: 26, pronouns: 'they', ...playerExtra },
    ...(options ? { options } : {}),
  });

describe('Universe cast style & interdimensional per-character styles', () => {
  it('leaves legacy standard worlds on the exact match-art default with zero RNG draws', () => {
    const game = start();
    const rngBefore = game.rng.snapshot();
    const baseArt = artStyleOf(game);

    expect(worldCastStyleOf(game)).toBe('match-art');
    expect(game.world.flags[CAST_STYLE_FLAG]).toBeUndefined();
    expect(resolveCharacterStyle(game, game.player.id)).toEqual({
      figure: 'match-art',
      chibi3D: null,
      chibi2D: null,
      regular2D: null,
      artStyleId: null,
    });
    expect(artStyleForCharacter(game, game.player.id, baseArt)).toBe(baseArt);
    expect(game.rng.snapshot()).toEqual(rngBefore);
  });

  it('enforces full precedence for interdimensional visitors in chibi, regular, and mixed worlds', () => {
    const game = start({ [CAST_STYLE_OPTION_ID]: 'chibi-compact' });
    const me = game.player.id;
    const npc = Object.keys(game.world.characters).find((id) => id !== me)!;
    const baseArt = artStyleOf(game);

    // Locals inherit the universe cast style (chibi-compact) in both 2D and 3D
    const npcResolved = resolveCharacterStyle(game, npc);
    expect(npcResolved.figure).toBe('chibi-compact');
    expect(npcResolved.chibi3D).toBe(true);
    expect(npcResolved.chibi2D?.shape.compact).toBe(100);
    expect(artStyleForCharacter(game, npc, baseArt)).toBe(baseArt);

    // Interdimensional regular + editorial-realism player overrides chibi-compact universe
    setCharacterStyle(game, me, { figure: 'regular', artStyle: 'editorial-realism' });
    const meResolved = resolveCharacterStyle(game, me);
    expect(meResolved.figure).toBe('regular');
    expect(meResolved.chibi3D).toBe(false);
    expect(meResolved.chibi2D).toBeNull();
    expect(meResolved.artStyleId).toBe('editorial-realism');
    const meArt = artStyleForCharacter(game, me, baseArt);
    expect(meArt).not.toBe(baseArt);
    expect(meArt.id).toBe('editorial-realism');

    // Explicit chibi2D custom shape overrides regular cast style
    setWorldCastStyle(game, 'regular');
    expect(resolveCharacterStyle(game, npc).figure).toBe('regular');
    expect(resolveCharacterStyle(game, npc).chibi3D).toBe(false);
    setCharacterStyle(game, me, { artStyle: 'watercolor' });
    setCharacterChibi(game, me, chibiLook('Pip', { compact: 45, head: 110 }));
    const customResolved = resolveCharacterStyle(game, me);
    expect(customResolved.figure).toBe('chibi-custom');
    expect(customResolved.chibi3D).toBe(true);
    expect(customResolved.chibi2D?.label).toBe('Pip');
    expect(artStyleForCharacter(game, me, baseArt).render.renderStyleId).toBe('watercolor');

    // Clearing character override falls back to universe cast style cleanly
    setCharacterChibi(game, me, null);
    setCharacterStyle(game, me, null);
    expect(game.world.characters[me]!.flags[CHARACTER_STYLE_FLAG]).toBeUndefined();
    expect(resolveCharacterStyle(game, me).figure).toBe('regular');
    expect(artStyleForCharacter(game, me, baseArt)).toBe(baseArt);

    // Replay & save/load exact parity
    expect(Game.replay(content, game.log).world).toEqual(game.world);
    const loaded = Game.load(content, structuredClone(game.save()));
    expect(loaded.warnings).toEqual([]);
    expect(loaded.game.world).toEqual(game.world);
  });

  it('auto-renders chibi world & chibi-quarter enclave locals as chibi while keeping hub locals regular', () => {
    const chibiWorld = start({ [WORLD_SCALE_OPTION_ID]: 'chibi' });
    expect(resolveCharacterStyle(chibiWorld, chibiWorld.player.id).chibi3D).toBe(true);
    expect(resolveCharacterStyle(chibiWorld, chibiWorld.player.id).chibi2D).not.toBeNull();

    const base = UNIVERSE_TEMPLATES[0]!;
    const compiled = compileUniversePack({
      ...base,
      name: 'Mixed Cast World',
      scaleTradition: 'cosmopolitan',
      speciesSettlements: { mode: 'custom', enclaves: ['chibi-quarter', 'centaur-village'] },
    });
    const built = packToMod(
      compiled.packJson,
      settingsIn(BUNDLED_MODS).map((m) => m.id),
    );
    expect(built.ok, built.ok ? '' : built.errors.join(' | ')).toBe(true);
    if (!built.ok) return;

    const all = [...BUNDLED_MODS, built.mod];
    const wContent = loadMods(all, modsForSetting(all, built.mod.id, DEFAULT_MODS, DEFAULT_MODS)).content;
    const g = Game.create(wContent, `${built.mod.id}.start`, { seed: 1969, player: { name: 'Alex', age: 25, pronouns: 'they' } });

    const hubResident = `${compiled.packId}.p1`;
    const chibiResident = `${compiled.packId}.chibi-quarter-r1`;
    expect(resolveCharacterStyle(g, hubResident).figure).toBe('match-art');
    expect(resolveCharacterStyle(g, hubResident).chibi3D).toBeNull();
    expect(resolveCharacterStyle(g, chibiResident).figure).toBe('chibi-rounded');
    expect(resolveCharacterStyle(g, chibiResident).chibi3D).toBe(true);
  });

  it('resolves every CHARACTER_ART_STYLE_OPTIONS entry and applies PlayerSpec.characterStyle on game start', () => {
    const game = start(undefined, { characterStyle: { figure: 'chibi-rounded', artStyle: 'hard-cel' } });
    const baseArt = artStyleOf(game);
    expect(resolveCharacterStyle(game, game.player.id).figure).toBe('chibi-rounded');
    expect(resolveCharacterStyle(game, game.player.id).artStyleId).toBe('hard-cel');
    expect(artStyleForCharacter(game, game.player.id, baseArt).render.renderStyleId).toBe('hard-cel');

    for (const opt of CHARACTER_ART_STYLE_OPTIONS) {
      setCharacterStyle(game, game.player.id, { artStyle: opt.id });
      const resolvedArt = artStyleForCharacter(game, game.player.id, baseArt);
      expect(resolvedArt.id).toBeTruthy();
    }

    expect(() => readCharacterStyle({ badKey: 'x' })).toThrow();
    expect(() => readCharacterStyle({ artStyle: 'does-not-exist' })).toThrow();
    expect(() => readCharacterStyle({ figure: 'bad space!' })).toThrow();
  });

  it('validates castStyle and people[].characterStyle in JSON packs and Universe Builder blueprints', () => {
    const pack = packToMod({
      format: 'lifesim-pack',
      id: 'visitor-pack',
      name: 'Visitor Pack',
      version: '1.0.0',
      world: true,
      castStyle: 'chibi-rounded',
      districts: [{ id: 'sq', name: 'Square', x: 0, y: 0, description: 'Town square.' }],
      places: [
        {
          id: 'visitor-pack.home',
          name: 'Inn',
          district: 'sq',
          kind: 'home',
          tags: ['home', 'bed'],
          description: 'Cozy inn.',
          public: false,
        },
      ],
      people: [
        {
          id: 'visitor-pack.guest',
          name: 'Vesper',
          descriptor: 'a tall visitor from afar',
          pronouns: 'she',
          age: 28,
          traits: [],
          home: 'visitor-pack.home',
          bio: 'Stepped through a rift.',
          facts: [],
          secrets: [],
          money: { income: 100, rent: 20, savings: 200 },
          characterStyle: { figure: 'regular', artStyle: 'editorial-realism' },
          routine: [{ days: 'daily', from: '08:00', to: '20:00', at: 'visitor-pack.home', doing: 'resting' }],
        },
      ],
      scenarios: [
        {
          id: 'visitor-pack.start',
          label: 'Square Start',
          description: 'Chibi cast with a regular visitor.',
          startPlace: 'visitor-pack.home',
          homePlace: 'visitor-pack.home',
          startingMoney: 100,
          intro: 'Welcome.',
        },
      ],
    });
    if (!pack.ok) throw Error(pack.errors.join(', '));
    const pContent = loadMods([...BUNDLED_MODS, pack.mod], [...DEFAULT_MODS, pack.mod.id]).content;
    const g = Game.create(pContent, 'visitor-pack.start', { seed: 9, player: { name: 'Kai', age: 24, pronouns: 'he' } });
    expect(worldCastStyleOf(g)).toBe('chibi-rounded');
    expect(resolveCharacterStyle(g, g.player.id).chibi3D).toBe(true);
    expect(resolveCharacterStyle(g, 'visitor-pack.guest').chibi3D).toBe(false);
    expect(resolveCharacterStyle(g, 'visitor-pack.guest').artStyleId).toBe('editorial-realism');
    expect(Game.replay(pContent, g.log).world).toEqual(g.world);

    // Universe Builder leaves legacy templates untouched and emits castStyle when set
    const legacy = compileUniversePack(UNIVERSE_TEMPLATES[0]!);
    const legacyOpts = (legacy.packJson.scenarios as { options?: Record<string, string> }[])[0]!.options;
    expect(legacyOpts?.[CAST_STYLE_OPTION_ID]).toBeUndefined();

    const styled = compileUniversePack({ ...UNIVERSE_TEMPLATES[0]!, name: 'Stylized Reach', castStyle: 'chibi-compact' });
    expect(packToMod(styled.packJson).ok).toBe(true);
    const styledOpts = (styled.packJson.scenarios as { options?: Record<string, string> }[])[0]!.options;
    expect(styledOpts?.[CAST_STYLE_OPTION_ID]).toBe('chibi-compact');
  });
});
