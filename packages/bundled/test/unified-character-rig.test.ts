import { afterEach, describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import type { ImageSource, VideoRequest, VideoSource } from '@lifesim/images';
import { DIRECTOR_PREFIX, directorPrefixFor } from '@lifesim/mod-ai-dialogue';
import {
  BUNDLED_MODS,
  BUILTIN_CHRONIC_CONDITIONS,
  DEFAULT_MODS,
  MOD_API_VERSION,
  addCustomMedicalDef,
  anatomyExtensionsOf,
  buildActivityRoutineCutscene,
  buildAdaptiveLiveCutscene,
  buildBaseMilestoneCutscene,
  characterPortraitSvg,
  characterRigPaletteOf,
  chronicConditionsRegistry,
  clearCutsceneCache,
  cutsceneBeatCacheKey,
  cutsceneCacheStats,
  cutsceneStore,
  describeConditionEffects,
  formatBodyMeasure,
  formatHeight,
  formatLengthCm,
  hydrateCutsceneFromCache,
  isAdultHooksAllowed,
  isModApiCompatible,
  pregenerateCutscenes,
  registerAnatomyExtension,
  registerDialogueContextHook,
  registerEditionAddon,
  registerRigBodyLayerHook,
  renderCutsceneMedia,
  resolveDialogueContext,
  rigBodyLayerHooksOf,
  rigPaletteFromVisualSpec,
  setEditionAddonEnabled,
  setIdentityAnatomy,
  setPlayerVisualLook,
  summarizeCustomAnatomyContext,
  toggleChronicCondition,
  unregisterAnatomyExtension,
  unregisterDialogueContextHook,
  unregisterEditionAddon,
  unregisterRigBodyLayerHook,
  visualSpecFromCharacter,
  vitalsOf,
  type CharacterVisualSpec,
} from '../src';

const OFFLINE_MODS = DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue');
const { content } = loadMods(BUNDLED_MODS, OFFLINE_MODS);
const start = (seed = 404, visualLook?: Partial<CharacterVisualSpec>) =>
  Game.create(content, 'city.new-in-town', {
    seed,
    player: {
      name: 'Rowan',
      pronouns: 'they',
      age: 26,
      ...(visualLook ? { visualLook: { ...visualLook } } : {}),
    },
  });

afterEach(() => {
  setEditionAddonEnabled('test.uncensored', false);
  unregisterEditionAddon('test.uncensored');
  unregisterAnatomyExtension('test.custom.mod');
  unregisterAnatomyExtension('test.adult.mod');
  unregisterRigBodyLayerHook('test.custom.layer');
  unregisterRigBodyLayerHook('test.adult.layer');
  unregisterDialogueContextHook('test.adult.dialogue');
  cutsceneStore.reset();
});

describe('Unified Full-Body Character Rig, Edition Add-On Gating & 3-Tier Cutscenes', () => {
  it('propagates full-body visualLook proportions & outfit to portrait SVG and PoseRig palette', () => {
    const g = start(401, {
      hairStyle: 'braids',
      hairColor: 'copper',
      outfitColor: 'crimson',
      topStyle: 'hoodie',
      bottomStyle: 'skirt',
      bottomColor: 'black',
      shoeStyle: 'boots',
      chestStyle: 'subtle',
      heightPct: '110',
      buildPct: '112',
      shoulderPct: '90',
      hipPct: '115',
    });

    const spec = visualSpecFromCharacter(g.player);
    expect(spec.hairStyle).toBe('braids');
    expect(spec.topStyle).toBe('hoodie');
    expect(spec.bottomStyle).toBe('skirt');

    const pal = characterRigPaletteOf(g, g.player.id, 'casual');
    expect(pal.hairStyle).toBe('braids');
    expect(pal.topStyle).toBe('hoodie');
    expect(pal.bottomStyle).toBe('skirt');
    expect(pal.shoeStyle).toBe('boots');
    expect(pal.chestStyle).toBe('subtle');
    expect(pal.dressState).toBe('clothed');
    expect(pal.heightScale).toBeGreaterThan(1.03);
    expect(pal.hipScale).toBeGreaterThan(1);

    const svgUri = characterPortraitSvg(spec, g.player.id, g.player.name);
    expect(svgUri.startsWith('data:image/svg+xml')).toBe(true);
    const decodedSvg = decodeURIComponent(svgUri);
    expect(decodedSvg).toContain('<svg');
    expect(decodedSvg).toContain(pal.top);
  });

  it('persists setPlayerVisualLook edits cleanly through Game.replay', () => {
    const g = start(402);
    const updatedLook: CharacterVisualSpec = {
      ...visualSpecFromCharacter(g.player),
      hairStyle: 'curly',
      hairColor: 'teal',
      topStyle: 'jacket',
      bottomStyle: 'shorts',
      shoeStyle: 'sandals',
      heightPct: '90',
      chestContourPct: '37',
      frameBlendPct: '-19',
      pectoralPct: '53',
      ribWidthPct: '-31',
      ribDepthPct: '20',
      bellySoftnessPct: '52',
      abdominalPct: '75',
      chestStyle: 'developed',
    };

    setPlayerVisualLook(g, updatedLook, { appearanceNote: 'Wears silver leaf pins' });
    setIdentityAnatomy(g, g.player.id, { chestTrait: 'developed' });

    const replayed = Game.load(content, g.save()).game;
    const specAfter = visualSpecFromCharacter(replayed.player);
    expect(specAfter.hairStyle).toBe('curly');
    expect(specAfter.hairColor).toBe('teal');
    expect(specAfter.topStyle).toBe('jacket');
    expect(specAfter.bottomStyle).toBe('shorts');
    expect(specAfter.shoeStyle).toBe('sandals');
    expect(replayed.player.flags.appearanceNote).toBe('Wears silver leaf pins');

    const logReplayed = Game.replay(content, g.log);
    expect(logReplayed.world.characters[g.player.id]?.flags.appearanceNote).toBe('Wears silver leaf pins');

    const pal = characterRigPaletteOf(replayed, replayed.player.id);
    expect(pal.hairStyle).toBe('curly');
    expect(pal.topStyle).toBe('jacket');
    expect(pal).toMatchObject({
      chestContourPct: 37,
      frameBlendPct: -19,
      pectoralPct: 53,
      ribWidthPct: -31,
      ribDepthPct: 20,
      bellySoftnessPct: 52,
      abdominalPct: 75,
    });
    expect(logReplayed.world.characters[g.player.id]?.flags.visualLook).toMatchObject({
      chestContourPct: '37',
      frameBlendPct: '-19',
      pectoralPct: '53',
      ribWidthPct: '-31',
      ribDepthPct: '20',
      bellySoftnessPct: '52',
      abdominalPct: '75',
    });
    expect(pal.dressState).toBe('clothed');
  });

  it('keeps Base Edition clean and gates adultOnly extensions & layers behind enabled 18+ EditionAddon + ADULT_AGE', () => {
    const g = start(403);
    expect(isAdultHooksAllowed(26)).toBe(false);
    expect(anatomyExtensionsOf().some((e) => e.id === 'test.custom.mod')).toBe(false);

    registerAnatomyExtension({
      id: 'test.custom.mod',
      label: 'Fantasy Anatomy Mod',
      fields: [
        {
          key: 'wings',
          label: 'Wings',
          kind: 'select',
          options: [
            { id: 'none', label: 'None' },
            { id: 'feathered', label: 'Feathered' },
          ],
        },
      ],
    });
    registerAnatomyExtension({
      id: 'test.adult.mod',
      label: 'Explicit Adult Mod',
      adultOnly: true,
      fields: [{ key: 'detail', label: 'Detail', kind: 'toggle', defaultValue: true }],
    });
    registerRigBodyLayerHook({
      id: 'test.custom.layer',
      resolveLayers: ({ spec }) => [
        {
          id: 'fantasy-crest',
          slot: 'over-clothes',
          shape: 'circle',
          attrs: { cx: 100, cy: 80, r: 4, fill: spec.outfitColor ? '#f5b942' : '#ffffff' },
        },
      ],
    });
    registerRigBodyLayerHook({
      id: 'test.adult.layer',
      adultOnly: true,
      resolveLayers: () => [
        {
          id: 'adult-marker',
          slot: 'over-skin',
          shape: 'circle',
          attrs: { cx: 100, cy: 90, r: 2, fill: '#f472b6' },
        },
      ],
    });

    // Without an enabled 18+ EditionAddon, adultOnly extensions & layers stay hidden.
    expect(anatomyExtensionsOf({ includeAdult: isAdultHooksAllowed(26) }).some((e) => e.id === 'test.adult.mod')).toBe(false);
    const palBase = characterRigPaletteOf(g, g.player.id);
    expect(palBase.customBodyLayers?.some((l) => l.id === 'fantasy-crest')).toBe(true);
    expect(palBase.customBodyLayers?.some((l) => l.id === 'adult-marker')).toBe(false);

    // Registering + explicitly enabling an 18+ addon unlocks adult hooks for adults (18+), never for minors (<18).
    registerEditionAddon({
      id: 'test.uncensored',
      label: 'Uncensored',
      description: 'Test 18+ addon',
      ageGate: 18,
      promptPolicy: 'relaxed',
    });
    expect(isAdultHooksAllowed(26)).toBe(false);
    setEditionAddonEnabled('test.uncensored', true);
    expect(isAdultHooksAllowed(26)).toBe(true);
    expect(isAdultHooksAllowed(16)).toBe(false);
    expect(anatomyExtensionsOf({ includeAdult: isAdultHooksAllowed(26) }).some((e) => e.id === 'test.adult.mod')).toBe(true);

    const palAdult = characterRigPaletteOf(g, g.player.id);
    expect(palAdult.customBodyLayers?.some((l) => l.id === 'adult-marker')).toBe(true);

    expect(MOD_API_VERSION).toBe(1);
    expect(isModApiCompatible(1)).toBe(true);
    expect(isModApiCompatible(2)).toBe(false);

    registerRigBodyLayerHook({
      id: 'test.anchored.layer',
      adultOnly: true,
      resolveLayers({ customAnatomy, dressState }) {
        if (dressState !== 'uncensored') return [];
        return [
          {
            id: `chest-${String(customAnatomy?.tone ?? 'warm')}`,
            slot: 'over-skin',
            anchor: 'chest',
            shape: 'circle',
            attrs: { cx: 0, cy: 0, r: 2, fill: 'none' },
          },
        ];
      },
    });

    const palMinorDirect = rigPaletteFromVisualSpec({}, { age: 16, dressState: 'uncensored', customAnatomy: { tone: 'soft' } });
    expect(palMinorDirect.dressState).toBe('basewear');
    expect(palMinorDirect.customBodyLayers?.some((l) => l.id.startsWith('chest-'))).toBeFalsy();

    const palAdultDirect = rigPaletteFromVisualSpec({}, { age: 24, dressState: 'uncensored', customAnatomy: { tone: 'soft' } });
    expect(palAdultDirect.dressState).toBe('uncensored');
    const anchored = palAdultDirect.customBodyLayers?.find((l) => l.id === 'chest-soft');
    expect(anchored?.anchor).toBe('chest');
  });

  it('builds Tier 1 cutscenes offline and progressively upgrades to Tier 2 & Tier 3 I2V with character prompts', async () => {
    const g = start(405, { hairStyle: 'long', hairColor: 'auburn', topStyle: 'jacket', outfitColor: 'sage' });
    setPlayerVisualLook(g, visualSpecFromCharacter(g.player), { appearanceNote: 'brass compass charm' });

    const milestone = buildBaseMilestoneCutscene(g, 'arrival');
    expect(milestone.tier).toBe(1);
    expect(milestone.beats.length).toBe(3);
    expect(milestone.beats[0]!.prompt).toContain('Rowan');
    expect(milestone.beats[0]!.prompt).toContain('auburn');
    expect(milestone.beats[0]!.prompt).toContain('brass compass charm');

    const live = buildAdaptiveLiveCutscene(g, 'espresso before dawn');
    expect(live.title).toContain('espresso before dawn');
    expect(live.beats[0]!.prompt).toContain('espresso before dawn');

    const imgPrompts: string[] = [];
    const fakeImg: ImageSource = {
      id: 'fake-img',
      async draw(req) {
        imgPrompts.push(req.prompt);
        return `data:image/png;base64,FAKE_${req.key}`;
      },
    };
    const videoReqs: VideoRequest[] = [];
    const fakeVid: VideoSource = {
      id: 'fake-vid',
      async generate(req) {
        videoReqs.push(req);
        return { url: `data:video/mp4;base64,FAKE_VIDEO`, mime: 'video/mp4' };
      },
    };

    const rendered = await renderCutsceneMedia(live, {
      imageSource: fakeImg,
      videoSource: fakeVid,
      poseRefFn: () => 'data:image/png;base64,FAKE_POSE',
    });

    expect(rendered.tier).toBe(3);
    expect(imgPrompts.length).toBe(live.beats.length);
    expect(imgPrompts[0]).toContain('brass compass charm');
    expect(rendered.beats.every((b) => b.imageUrl?.startsWith('data:image/png;base64,FAKE_'))).toBe(true);
    expect(videoReqs.length).toBe(1);
    // Tier 3 Video AI should receive the Tier 2 storyboard frame for I2V consistency.
    expect(videoReqs[0]!.startImage).toBe(rendered.beats[1]!.imageUrl);
    expect(rendered.beats[1]!.videoUrl).toBe('data:video/mp4;base64,FAKE_VIDEO');
  });

  it('builds 2-beat routine shower vignettes with basewear default and 18+ gated uncensored dressState', () => {
    const g = start(406);
    const showerSpec = {
      id: 'selfcare.hygiene-refresh',
      category: 'selfcare',
      title: 'Warm Shower & Refresh',
      sceneProp: 'shower-booth',
      posePair: ['stand-shower-wash', 'stand-shower-rinse'] as const,
      outfitContext: 'selfcare',
    };

    const basePlan = buildActivityRoutineCutscene(g, showerSpec, { optionLabel: 'Take a shower' });
    expect(basePlan.kind).toBe('routine');
    expect(basePlan.vignette).toBe(true);
    expect(basePlan.beats.length).toBe(2);
    expect(basePlan.sceneProp).toBe('shower-booth');
    expect(basePlan.dressState).toBe('basewear');
    expect((basePlan.vibeChoices ?? []).length).toBeGreaterThanOrEqual(2);

    registerEditionAddon({
      id: 'test.uncensored',
      label: 'Uncensored Test',
      description: 'Test edition',
      ageGate: 18,
      extraWearModes: [{ id: 'uncensored', label: 'Figure (18+)', dressState: 'uncensored' }],
      promptPolicy: 'relaxed',
    });
    setEditionAddonEnabled('test.uncensored', true);

    const adultPlan = buildActivityRoutineCutscene(g, showerSpec, { optionLabel: 'Take a shower' });
    expect(adultPlan.dressState).toBe('uncensored');
    expect(adultPlan.uncensored).toBe(true);

    // Adults-only sim: a 16-year-old player can't start a game at all.
    expect(() => Game.create(content, 'city.new-in-town', { seed: 407, player: { name: 'Kid', pronouns: 'they', age: 16 } })).toThrow();
    // Defense in depth: force a minor age onto an adult save and prove the cutscene gate still fails closed.
    const gMinor = Game.create(content, 'city.new-in-town', { seed: 407, player: { name: 'Kid', pronouns: 'they', age: 24 } });
    gMinor.world.characters[gMinor.world.playerId]!.age = 16;
    const minorPlan = buildActivityRoutineCutscene(gMinor, showerSpec, { optionLabel: 'Take a shower' });
    expect(minorPlan.dressState).toBe('basewear');
    expect(minorPlan.uncensored).toBe(false);
  });

  it('summarizes custom chips/section anatomy extensions and gates adult dialogue hooks cleanly', () => {
    const g = start(408);
    registerEditionAddon({
      id: 'test.uncensored',
      label: 'Uncensored Test',
      description: 'Test',
      ageGate: 18,
      promptPolicy: 'relaxed',
    });
    registerAnatomyExtension({
      id: 'test.adult.mod',
      label: 'Ext Test',
      adultOnly: true,
      fields: [
        {
          section: 'Body',
          key: 'markStyle',
          label: 'Accent',
          kind: 'chips',
          promptChannel: 'visual',
          options: [
            { id: 'none', label: 'None' },
            { id: 'freckles', label: 'Shoulder freckles' },
          ],
          defaultValue: 'none',
        },
        {
          section: 'Roleplay',
          key: 'tone',
          label: 'Tone',
          kind: 'select',
          promptChannel: 'dialogue',
          options: [
            { id: 'gentle', label: 'Gentle' },
            { id: 'bold', label: 'Bold' },
          ],
          defaultValue: 'gentle',
        },
      ],
    });
    setIdentityAnatomy(g, g.player.id, {
      customAnatomy: {
        'test.adult.mod:markStyle': 'freckles',
        'test.adult.mod:tone': 'bold',
      },
    });

    // Disabled by default -> omitted and neutral prefix unchanged
    expect(summarizeCustomAnatomyContext(g, g.player.id, { includeAdult: isAdultHooksAllowed(26), channel: 'visual' })).toBe('');
    const npc = Object.values(g.world.characters).find((c) => !c.isPlayer && c.age >= 18)!;
    expect(directorPrefixFor(g, npc.id, g.player.id)).toBe(DIRECTOR_PREFIX);

    registerDialogueContextHook({
      id: 'test.adult.dialogue',
      adultOnly: true,
      resolve: ({ customAnatomy, romanceAllowed }) =>
        romanceAllowed
          ? {
              toneRule: `Custom 18+ consenting adult rule (${String(customAnatomy?.['test.adult.mod:tone'] ?? 'default')}).`,
              sceneNotes: ['Preference: gentle pacing'],
            }
          : null,
    });

    setEditionAddonEnabled('test.uncensored', true);
    expect(summarizeCustomAnatomyContext(g, g.player.id, { includeAdult: isAdultHooksAllowed(26), channel: 'visual' })).toContain(
      'Accent: Shoulder freckles',
    );
    expect(directorPrefixFor(g, npc.id, g.player.id)).toContain('Custom 18+ consenting adult rule (bold).');
    expect(resolveDialogueContext(g, npc.id, g.player.id).sceneNotes).toContain('Preference: gentle pacing');

    // Minor participant strictly blocked even when enabled
    const gMinor = Game.create(content, 'city.new-in-town', { seed: 409, player: { name: 'Kid', pronouns: 'they', age: 24 } });
    gMinor.world.characters[gMinor.world.playerId]!.age = 16;
    const npcMinor = Object.values(gMinor.world.characters).find((c) => !c.isPlayer)!;
    expect(directorPrefixFor(gMinor, npcMinor.id, gMinor.player.id)).toBe(DIRECTOR_PREFIX);
  });

  it('caches cutscenes, falls back to Base-Model plain txt2img when OpenPose throws, and supports pregeneration', async () => {
    const g = start(410);
    const plan = buildBaseMilestoneCutscene(g, 'arrival');
    let drawCount = 0;
    const seenReqs: { hasPose: boolean; prompt: string }[] = [];

    const fallbackSource: ImageSource = {
      id: 'fallback-src',
      async draw(req) {
        drawCount += 1;
        seenReqs.push({ hasPose: !!req.pose, prompt: req.prompt });
        if (req.pose) throw new Error('ControlNet OpenPose model missing');
        return `data:image/png;base64,BASE_${req.key}`;
      },
    };

    const rendered = await renderCutsceneMedia(plan, {
      imageSource: fallbackSource,
      sourceMode: 'character-model',
      allowBaseFallback: true,
      poseRefFn: () => 'data:image/png;base64,POSE',
    });

    expect(rendered.tier).toBe(2);
    expect(rendered.beats.every((b) => b.renderSource === 'base-model-fallback')).toBe(true);
    expect(seenReqs.filter((r) => r.hasPose).length).toBe(plan.beats.length);
    expect(seenReqs.filter((r) => !r.hasPose).length).toBe(plan.beats.length);

    // Re-hydrating another instance of the same template should hit cache with 0 draws
    const freshPlan = buildBaseMilestoneCutscene(g, 'arrival');
    const hydrated = await hydrateCutsceneFromCache(freshPlan, 'character-model');
    expect(hydrated.tier).toBe(2);
    expect(hydrated.beats.every((b) => b.renderSource === 'cached-base' && !!b.imageUrl)).toBe(true);

    // Character-specific draw populates character cache separately
    const okCharSource: ImageSource = {
      id: 'ok-char-src',
      async draw(req) {
        drawCount += 1;
        return `data:image/png;base64,CHAR_${req.key}`;
      },
    };
    const charRendered = await renderCutsceneMedia(freshPlan, {
      imageSource: okCharSource,
      sourceMode: 'character-model',
      poseRefFn: () => 'data:image/png;base64,POSE',
    });
    expect(charRendered.beats[0]!.renderSource).toBe('character-model');
    expect(await cutsceneStore.load(cutsceneBeatCacheKey(freshPlan, freshPlan.beats[0]!, 'character-model'))).toContain('CHAR_');

    // Batch pregeneration caches base-model beats
    const statsBeforeClear = await cutsceneCacheStats(g);
    expect(statsBeforeClear.baseCached).toBeGreaterThanOrEqual(plan.beats.length);
    const pregenRes = await pregenerateCutscenes(g, {
      mode: 'base-model',
      imageSource: okCharSource,
    });
    expect(pregenRes.total).toBeGreaterThan(plan.beats.length);
    expect(pregenRes.made + pregenRes.cached).toBe(pregenRes.total);
    expect(drawCount).toBeGreaterThan(0);
    await clearCutsceneCache();
    expect((await cutsceneCacheStats(g)).baseCached).toBe(0);
  });

  it('supports extended full-body proportions, Metric/Imperial formatters, slider anatomy summaries & 40+ universal health conditions', () => {
    expect(formatHeight(100, 'metric')).toBe('172 cm');
    expect(formatHeight(100, 'imperial')).toBe(`5'8"`);
    expect(formatLengthCm(15, 'metric')).toBe('15 cm');
    expect(formatLengthCm(15.24, 'imperial')).toBe('6.0"');
    expect(formatBodyMeasure(100, 76, 'metric')).toBe('76 cm');

    const pal = rigPaletteFromVisualSpec({
      waistPct: '82',
      chestPct: '118',
      torsoLenPct: '108',
      legLenPct: '112',
      armPct: '90',
      thighPct: '116',
      headPct: '95',
    });
    expect(pal.waistScale).toBeCloseTo(0.82, 2);
    expect(pal.chestScale).toBeCloseTo(1.18, 2);
    expect(pal.torsoLenScale).toBeCloseTo(1.08, 2);
    expect(pal.legLenScale).toBeCloseTo(1.12, 2);
    expect(pal.armScale).toBeCloseTo(0.9, 2);
    expect(pal.thighScale).toBeCloseTo(1.16, 2);
    expect(pal.headScale).toBeCloseTo(0.95, 2);

    // Universal health catalog expanded to 40+ disorders with seamless Diabetes condition syncing
    expect(BUILTIN_CHRONIC_CONDITIONS.length).toBeGreaterThanOrEqual(40);
    expect(BUILTIN_CHRONIC_CONDITIONS.some((c) => c.id === 'panic-disorder')).toBe(true);
    expect(BUILTIN_CHRONIC_CONDITIONS.some((c) => c.id === 'rheumatoid-arthritis')).toBe(true);
    expect(BUILTIN_CHRONIC_CONDITIONS.some((c) => c.id === 'diabetes-type1')).toBe(true);

    const g = start(411);
    expect(vitalsOf(g, g.player.id).diabetes.mode).toBe('none');
    toggleChronicCondition(g, g.player.id, 'diabetes-type1', true);
    expect(vitalsOf(g, g.player.id).diabetes.mode).toBe('type1');
    toggleChronicCondition(g, g.player.id, 'diabetes-type1', false);
    expect(vitalsOf(g, g.player.id).diabetes.mode).toBe('none');

    // Universal modular condition effects descriptor works across all 42 built-in and custom conditions
    for (const def of BUILTIN_CHRONIC_CONDITIONS) {
      const fx = describeConditionEffects(def);
      expect(fx.symptomName.length).toBeGreaterThan(0);
      expect(fx.symptomDesc.length).toBeGreaterThan(0);
      expect(fx.flareChips.length).toBeGreaterThan(0);
      expect(fx.triggerLabels.length).toBeGreaterThan(0);
      expect(fx.recoveryLabel).toContain('%/hr');
    }
    const adhdFx = describeConditionEffects(BUILTIN_CHRONIC_CONDITIONS.find((c) => c.id === 'adhd')!);
    expect(adhdFx.buffChips.some((b) => b.label.includes('Fun'))).toBe(true);
    expect(adhdFx.flareChips.some((f) => f.label.includes('Fun -20%'))).toBe(true);

    addCustomMedicalDef(g, {
      kind: 'condition',
      def: {
        id: 'custom.sensory-hum',
        label: 'Fluorescent Hum Sensitivity',
        category: 'neurodivergent',
        summary: 'Buzzing tubes drain energy fast unless dampened.',
        careTips: 'Wear acoustic earbuds.',
        triggerKind: 'crowds',
        flareMoodPenalty: 5,
        flareDrains: { 'need.energy': 1.15 },
      },
    });
    const customDef = chronicConditionsRegistry(g).find((c) => c.id === 'custom.sensory-hum');
    expect(customDef).toBeTruthy();
    const customFx = describeConditionEffects(customDef!);
    expect(customFx.flareChips.some((c) => c.label.includes('Energy -15%'))).toBe(true);
  });
});
