import { afterEach, describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import type { ImageSource, VideoRequest, VideoSource } from '@lifesim/images';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  MOD_API_VERSION,
  anatomyExtensionsOf,
  buildActivityRoutineCutscene,
  buildAdaptiveLiveCutscene,
  buildBaseMilestoneCutscene,
  characterPortraitSvg,
  characterRigPaletteOf,
  isAdultHooksAllowed,
  isModApiCompatible,
  registerAnatomyExtension,
  registerEditionAddon,
  registerRigBodyLayerHook,
  renderCutsceneMedia,
  rigBodyLayerHooksOf,
  rigPaletteFromVisualSpec,
  setEditionAddonEnabled,
  setIdentityAnatomy,
  setPlayerVisualLook,
  unregisterAnatomyExtension,
  unregisterEditionAddon,
  unregisterRigBodyLayerHook,
  visualSpecFromCharacter,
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

    const gMinor = Game.create(content, 'city.new-in-town', {
      seed: 407,
      player: { name: 'Kid', pronouns: 'they', age: 16 },
    });
    const minorPlan = buildActivityRoutineCutscene(gMinor, showerSpec, { optionLabel: 'Take a shower' });
    expect(minorPlan.dressState).toBe('basewear');
    expect(minorPlan.uncensored).toBe(false);
  });
});
