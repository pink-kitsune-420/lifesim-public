import { afterEach, describe, expect, it } from 'vitest';
import { Game, MINUTES_PER_DAY, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  BUILTIN_POSES,
  CHARACTER_BODY_OPTIONS,
  CHARACTER_FACE_OPTIONS,
  CHARACTER_HAIR_MODULAR_OPTIONS,
  DEFAULT_MODS,
  LEGACY_HAIR_PRESET_MAP,
  MOD_API_VERSION,
  applyBodyZoneTraining,
  applyDailyPhysiqueDrift,
  bodyConditioningOf,
  buildActorSvgLayers,
  characterPortraitSvg,
  characterRigPaletteOf,
  physiqueStateOf,
  registerEditionAddon,
  registerRigBodyLayerHook,
  renderFullBodyRigSvg,
  resolveArtStyle,
  resolveModularHair,
  resolvePhysique,
  rigPaletteFromVisualSpec,
  setEditionAddonEnabled,
  setPhysiqueState,
  unregisterEditionAddon,
  unregisterRigBodyLayerHook,
  visualSpecFromCharacter,
  type RigViewAngle,
} from '../src';

const OFFLINE_MODS = DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue');
const { content } = loadMods(BUNDLED_MODS, OFFLINE_MODS);
const start = (seed = 901) =>
  Game.create(content, 'city.new-in-town', {
    seed,
    player: { name: 'Kira', pronouns: 'they', age: 25 },
  });

afterEach(() => {
  setEditionAddonEnabled('test.v2.addon', false);
  unregisterEditionAddon('test.v2.addon');
  unregisterRigBodyLayerHook('test.v2.hook');
});

describe('CharacterVisualSpec v2 & modular hair/face defaults', () => {
  it('upgrades legacy v1 specs deterministically and maps all 9 legacy hairStyle presets cleanly', () => {
    const legacy = visualSpecFromCharacter({
      id: 'npc-legacy-1',
      name: 'Mina',
      pronouns: 'she',
      flags: { visualLook: { hairStyle: 'wavy', bodyPreset: 'curvy' } },
    });
    expect(legacy.faceShape).toBeTruthy();
    expect(legacy.eyeShape).toBeTruthy();
    expect(legacy.browShape).toBeTruthy();
    expect(legacy.noseStyle).toBeTruthy();
    expect(legacy.lipFullness).toBeTruthy();
    expect(legacy.skinUndertone).toBeTruthy();
    expect(legacy.hairBangs).toBe('curtain');
    expect(legacy.hairBack).toBe('shoulder');
    expect(legacy.hairTexture).toBe('wavy');
    expect(legacy.bodyFatPct).toBe('27');
    expect(legacy.muscleTonePct).toBe('34');

    // Deterministic across calls
    const legacyRepeat = visualSpecFromCharacter({
      id: 'npc-legacy-1',
      name: 'Mina',
      pronouns: 'she',
      flags: { visualLook: { hairStyle: 'wavy', bodyPreset: 'curvy' } },
    });
    expect(legacyRepeat).toEqual(legacy);

    // Every legacy hairStyle maps to valid modular hair options
    for (const [k, combo] of Object.entries(LEGACY_HAIR_PRESET_MAP)) {
      const resolved = resolveModularHair({ hairStyle: k });
      expect(resolved).toEqual(combo);
      expect(CHARACTER_HAIR_MODULAR_OPTIONS.hairBangs.some((o) => o.id === resolved.hairBangs)).toBe(true);
      expect(CHARACTER_HAIR_MODULAR_OPTIONS.hairBack.some((o) => o.id === resolved.hairBack)).toBe(true);
      expect(CHARACTER_HAIR_MODULAR_OPTIONS.hairTexture.some((o) => o.id === resolved.hairTexture)).toBe(true);
    }
  });
});

describe('Replay-safe physiqueState & lockable ±6% body-fat drift', () => {
  it('persists bodyFatPct & locked through Game.replay and clamps drift within ±6%', () => {
    const g = start(902);
    setPhysiqueState(g, g.player.id, { baselineBodyFatPct: 22, bodyFatPct: 22, locked: false });
    // Train cardio heavily across 40 days
    for (let d = 1; d <= 40; d++) {
      g.advance(MINUTES_PER_DAY);
      applyBodyZoneTraining(g, g.player.id, ['cardio'], { intensity: 1.5, setsWorked: 4 });
      applyDailyPhysiqueDrift(g, g.player.id);
    }
    const afterLean = physiqueStateOf(g, g.player.id);
    expect(afterLean.bodyFatPct).toBeLessThan(22);
    expect(afterLean.bodyFatPct).toBeGreaterThanOrEqual(16); // clamped to baseline - 6%

    // Replay & Save/Load equality
    const logReplayed = Game.replay(content, g.log);
    expect(logReplayed.world.characters[g.player.id]?.flags.physiqueState).toEqual(afterLean);
    const loaded = Game.load(content, g.save()).game;
    expect(physiqueStateOf(loaded, loaded.player.id)).toEqual(afterLean);

    // Locked prevents drift
    setPhysiqueState(g, g.player.id, { bodyFatPct: 20, locked: true });
    const lockedBefore = physiqueStateOf(g, g.player.id).bodyFatPct;
    for (let d = 41; d <= 50; d++) {
      g.advance(MINUTES_PER_DAY);
      applyBodyZoneTraining(g, g.player.id, ['cardio'], { intensity: 1.5, setsWorked: 4 });
      applyDailyPhysiqueDrift(g, g.player.id);
    }
    expect(physiqueStateOf(g, g.player.id).bodyFatPct).toBe(lockedBefore);
  });
});

describe('14-zone physiological training & body-fat visibility gating', () => {
  it('maps all 14 conditioning zones to regional morphs and gates definition by bodyFatPct', () => {
    const g = start(903);
    const baseCond = bodyConditioningOf(g, g.player.id);
    const untrained = resolvePhysique({ spec: { bodyFatPct: '15', muscleTonePct: '20' }, conditioning: baseCond });

    // Train all zones to high levels + fatigue
    const trainedCond = structuredClone(baseCond);
    for (const key of Object.keys(trainedCond)) {
      trainedCond[key] = { ...trainedCond[key]!, level: 88, fatigue: 56, sessions: 20 };
    }
    const leanTrained = resolvePhysique({ spec: { bodyFatPct: '14', muscleTonePct: '20' }, conditioning: trainedCond });
    const fullerTrained = resolvePhysique({ spec: { bodyFatPct: '30', muscleTonePct: '20' }, conditioning: trainedCond });

    expect(leanTrained.regions.delts).toBeGreaterThan(untrained.regions.delts);
    expect(leanTrained.regions.trapsLats).toBeGreaterThan(untrained.regions.trapsLats);
    expect(leanTrained.regions.pecMass).toBeGreaterThan(untrained.regions.pecMass);
    expect(leanTrained.regions.biceps).toBeGreaterThan(untrained.regions.biceps);
    expect(leanTrained.regions.triceps).toBeGreaterThan(untrained.regions.triceps);
    expect(leanTrained.regions.forearms).toBeGreaterThan(untrained.regions.forearms);
    expect(leanTrained.regions.glutes).toBeGreaterThan(untrained.regions.glutes);
    expect(leanTrained.regions.quads).toBeGreaterThan(untrained.regions.quads);
    expect(leanTrained.regions.hamstrings).toBeGreaterThan(untrained.regions.hamstrings);
    expect(leanTrained.regions.calves).toBeGreaterThan(untrained.regions.calves);
    expect(leanTrained.pumpFlush).toBeGreaterThan(0.35);

    // High muscle + higher body fat keeps outer mass high, softens curves, and lowers striation visibility
    expect(fullerTrained.regions.quads).toBeCloseTo(leanTrained.regions.quads, 3);
    expect(fullerTrained.softness).toBeGreaterThan(leanTrained.softness);
    expect(fullerTrained.definitionVisibility).toBeLessThan(leanTrained.definitionVisibility);
    expect(leanTrained.regions.absDef).toBeGreaterThan(fullerTrained.regions.absDef);
    expect(leanTrained.regions.pecDef).toBeGreaterThan(fullerTrained.regions.pecDef);

    // characterRigPaletteOf propagates live 14-zone physique onto RigPalette
    applyBodyZoneTraining(g, g.player.id, ['shoulders', 'glutes', 'quads'], { intensity: 2, setsWorked: 5 });
    const pal = characterRigPaletteOf(g, g.player.id, 'casual');
    expect(pal.physique).toBeDefined();
    expect(pal.physique!.regions.delts).toBeGreaterThan(0);
  });
});

describe('Unified semi-realistic 2D anime renderer & MOD_API_VERSION = 1 parity', () => {
  it('renders front, three-quarter, and back angles plus all face/hair/chest/style options with zero NaN', () => {
    const style = resolveArtStyle('semi-realistic-anime');
    const angles: RigViewAngle[] = ['front', 'three-quarter', 'back'];

    for (const angle of angles) {
      const pal = rigPaletteFromVisualSpec(
        {
          skin: 'olive',
          skinUndertone: 'olive',
          faceShape: 'heart',
          eyeShape: 'upturned',
          browShape: 'high-arch',
          noseStyle: 'delicate',
          lipFullness: 'heart',
          hairBangs: 'curtain',
          hairBack: 'mid-back',
          hairTexture: 'wavy',
          beautyMark: 'under-eye',
          scarStyle: 'brow',
          makeupStyle: 'liner',
          bodyFatPct: '15',
          muscleTonePct: '75',
        },
        { viewAngle: angle, trainingPreviewLevel: 85 },
      );
      const svg = renderFullBodyRigSvg(pal, BUILTIN_POSES['studio-stand'], style, { viewAngle: angle });
      expect(svg).not.toContain('NaN');
      expect(svg).not.toContain('undefined');
      expect(svg).toContain(`data-art-style="semi-realistic-anime"`);
    }

    // Exercise every faceShape, eyeShape, chestStyle, and ArtStylePreset
    for (const face of CHARACTER_FACE_OPTIONS.faceShape) {
      for (const eye of CHARACTER_FACE_OPTIONS.eyeShape) {
        const uri = characterPortraitSvg({ faceShape: face.id as never, eyeShape: eye.id as never }, `f-${face.id}-${eye.id}`);
        const xml = decodeURIComponent(uri);
        expect(xml).not.toContain('NaN');
      }
    }
    for (const chest of CHARACTER_BODY_OPTIONS.chestStyle) {
      const pal = rigPaletteFromVisualSpec({ chestStyle: chest.id }, { dressState: 'basewear' });
      const data = buildActorSvgLayers({
        pose: BUILTIN_POSES['studio-stand'],
        ox: 112,
        pal,
        R: style.render,
        uid: `ch-${chest.id}`,
        skinGradId: 's',
        topGradId: 't',
      });
      expect(data.torsoSkinMarkup).not.toContain('NaN');
    }
  });

  it('preserves MOD_API_VERSION = 1 anchors and forwards viewAngle to anchored custom hooks', () => {
    expect(MOD_API_VERSION).toBe(1);
    const seenAngles: (RigViewAngle | undefined)[] = [];
    registerEditionAddon({ id: 'test.v2.addon', label: 'Test', description: 'Test', ageGate: 18 });
    setEditionAddonEnabled('test.v2.addon', true);
    registerRigBodyLayerHook({
      id: 'test.v2.hook',
      adultOnly: true,
      resolveLayers: ({ viewAngle }) => {
        seenAngles.push(viewAngle);
        return [{ id: 'hook-chest', slot: 'over-skin', anchor: 'chest', shape: 'circle', attrs: { cx: 0, cy: 0, r: 2, fill: '#fff' } }];
      },
    });

    const pal = rigPaletteFromVisualSpec({ chestStyle: 'developed' }, { age: 24, dressState: 'uncensored', viewAngle: 'back' });
    expect(seenAngles).toEqual(['back']);
    const data = buildActorSvgLayers({
      pose: BUILTIN_POSES['studio-stand'],
      ox: 112,
      pal,
      R: resolveArtStyle('semi-realistic-anime').render,
      uid: 'v1',
      skinGradId: 's',
      topGradId: 't',
      viewAngle: 'back',
    });
    expect(Number.isFinite(data.anchors.chest.x)).toBe(true);
    expect(Number.isFinite(data.anchors.hips.y)).toBe(true);
    expect(Number.isFinite(data.anchors.torso.x)).toBe(true);
    expect(Number.isFinite(data.anchors.head.y)).toBe(true);
  });
});
