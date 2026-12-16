<script lang="ts">
  import StudioWorkspace from './StudioWorkspace.svelte';
  import { onDestroy, untrack } from 'svelte';
  import {
    parseCharacterCard,
    type CharacterPresetDef,
    type Content,
    type GarmentDef,
    type PlayerSpec,
    type Pronouns,
    type ScenarioDef,
    type SettingValue,
    type WardrobeSlotDef,
  } from '@lifesim/engine';
  import {
    type MakeupConfig,
    BODY_FRAME_OPTIONS,
    BODY_HAIR_PRESET_OPTIONS,
    chronicConditionsRegistry,
    type ChronicConditionDef,
    CHARACTER_BODY_OPTIONS,
    CHARACTER_VISUAL_OPTIONS,
    CHEST_TRAIT_OPTIONS,
    CHRONIC_CATEGORIES,
    ENDOCRINE_BASELINE_OPTIONS,
    FACIAL_HAIR_OPTIONS,
    GENDER_IDENTITY_OPTIONS,
    PLAYER_VOICE_STYLES,
    PRONOUN_DISPLAY_PRESETS,
    VOICE_PITCH_OPTIONS,
    activeEditionAddon,
    activeRelaxedPromptPolicy,
    anatomyExtensionsOf,
    characterPortraitSvg,
    stableSeed,
    characterPromptFromVisualSpec,
    describeConditionEffects,
    draftCharacterOffline,
    draftCharacterWithAI,
    editionAddonsOf,
    formatHeight,
    imageSourceFromContent,
    isAdultHooksAllowed,
    isEditionAddonEnabled,
    onEditionChange,
    providerFor,
    rigPaletteFromVisualSpec,
    resolveModularHair,
    setEditionAddonEnabled,
    visualSpecFromCharacter,
    type BodyFrameTrait,
    type CharacterVisualSpec,
    type ChestTrait,
    type CycleMode,
    type DiabetesMode,
    type FacialHairTrait,
    type GenderIdentityId,
    type MeasurementUnit,
    type ReproductiveAnatomyTrait,
    type VoicePitchTrait,
  } from '@lifesim/bundled';
  import { traitEffects } from '../lib/character-effects';
  import { session } from '../lib/session.svelte';
  import { BODY_PROPORTION_SLIDERS, formatSliderMeasure, loadMeasureUnit, saveMeasureUnit } from '../lib/units';
  import AnatomyExtensionsPanel from './AnatomyExtensionsPanel.svelte';
  import { appearancePreset } from '../lib/studio/appearance';
  import { downloadJson } from '../lib/studio/download';
  import { displayFor, initialProfile, wizardCard } from '../lib/studio/wizard-profile';
  import { createStudio } from '../lib/studio/session.svelte';
  import { timed } from '../lib/studio/profile';
  import { onOuterwearChange, onAnatomyChange } from '@lifesim/bundled';
  import StudioControl from './StudioControl.svelte';
  import StudioHistory from './StudioHistory.svelte';
  import BodyShapeControls from './BodyShapeControls.svelte';
  import { independentLook, frameFor, preserveDefaults } from '../lib/body-shape';

  import CharacterReviewStep from './CharacterReviewStep.svelte';
  import CharacterStudioStage, { type StudioPoseId, type StudioViewMode } from './CharacterStudioStage.svelte';
  import type { OralAnimationInput } from '../lib/rig3d';
  import NailFinishControls from './NailFinishControls.svelte';
  import HeadFaceControls from './HeadFaceControls.svelte';
  import ArtStylePicker from './ArtStylePicker.svelte';
  import { currentArtStyle } from '../lib/art-style.svelte';

  interface BackgroundChoice {
    id: string;
    label: string;
    description?: string;
    money?: number;
    stats?: Record<string, number>;
  }
  interface AppearanceChoice {
    id: string;
    label: string;
    options: { value: string; label: string }[];
  }

  let {
    content,
    setting,
    scenarios,
    initial,
    initialScenario,
    initialOptions = {},
    onClose,
    onStart,
  }: {
    content: Content;
    setting?: string;
    scenarios: ScenarioDef[];
    initial: PlayerSpec;
    initialScenario?: string;
    initialOptions?: Record<string, SettingValue>;
    onClose: () => void;
    onStart: (scenarioId: string, player: PlayerSpec, options: Record<string, SettingValue>) => void;
  } = $props();

  const STEPS = [
    { id: 0, label: '1. Identity & Voice' },
    { id: 1, label: '2. Body & Anatomy' },
    { id: 2, label: '3. Face, Hair & Outfit' },
    { id: 3, label: '4. Background & Health' },
    { id: 4, label: '5. Review & Start' },
  ] as const;

  let step = $state(0);
  let measureUnit = $state<MeasurementUnit>(loadMeasureUnit());
  let condSearch = $state('');
  let condCategory = $state<'all' | 'selected' | string>('all');
  let oralState = $state<OralAnimationInput>({ mode: 'auto' });
  let makeupConfig = $state<MakeupConfig | undefined>(undefined);
  let previewView = $state<StudioViewMode>('full');
  let previewPose = $state<StudioPoseId>('squat-stand');
  let previewWear = $state<string>('casual');
  let addonTick = $state(0);
  const topChoices = $derived.by(() => {
    void addonTick;
    return CHARACTER_BODY_OPTIONS.topStyle;
  });
  let pendingAddonId = $state<string | null>(null);
  const offEdition = onEditionChange(() => addonTick++);
  onDestroy(() => offEdition());
  const registeredAddons = $derived.by(() => {
    addonTick;
    return editionAddonsOf().map((addon) => ({ addon, enabled: isEditionAddonEnabled(addon.id) }));
  });
  const activeAddon = $derived.by(() => {
    addonTick;
    return activeEditionAddon(Number(age) || 0);
  });
  const allowAdultHooks = $derived.by(() => {
    addonTick;
    return isAdultHooksAllowed(Number(age) || 0);
  });
  const extraWearModes = $derived(activeAddon?.extraWearModes ?? []);

  // Registries from the active world (100% setting-free).
  const backgrounds = $derived((content.customRegistry<BackgroundChoice>('backgrounds')?.all() ?? []) as BackgroundChoice[]);
  const presets = $derived((content.customRegistry<CharacterPresetDef>('character-presets')?.all() ?? []) as CharacterPresetDef[]);
  const looks = $derived((content.customRegistry<AppearanceChoice>('appearance')?.all() ?? []) as AppearanceChoice[]);
  const slots = $derived(
    ((content.customRegistry<WardrobeSlotDef>('wardrobe-slots')?.all() ?? []) as WardrobeSlotDef[])
      .slice()
      .sort((a, b) => (a.order ?? 50) - (b.order ?? 50)),
  );
  const garments = $derived((content.customRegistry<GarmentDef>('garments')?.all() ?? []) as GarmentDef[]);
  const traitDefs = $derived(content.traits.all().filter((t) => sandbox || t.kind !== 'habit'));
  const attributeDefs = $derived(content.stats.all().filter((s) => s.kind === 'attribute' && !s.hidden));
  const skillDefs = $derived(
    content.stats
      .all()
      .filter((s) => s.kind === 'skill' && !s.skill?.parent)
      .slice(0, 8),
  );
  const worldOptions = $derived(content.worldOptions.all());
  const hasAI = $derived(!!providerFor(content));

  // Editable wizard state (captured once on mount from initial props).
  const seed = untrack(() => ({ initial, initialScenario, scenarios, initialOptions }));
  let name = $state(seed.initial.name || 'Alex');
  let pronouns = $state<Pronouns>(seed.initial.pronouns || 'they');
  let age = $state(seed.initial.age || 24);
  let bio = $state(seed.initial.bio ?? '');
  let voiceStyle = $state<string>(seed.initial.voiceStyle || 'auto');
  let voiceNote = $state<string>(seed.initial.voiceNote ?? '');
  let quirks = $state<string[]>([...(seed.initial.quirks ?? [])]);
  let quirkInput = $state('');
  let scenarioId = $state(seed.initialScenario || seed.scenarios[0]?.id || '');
  let backgroundId = $state(seed.initial.background || '');
  let traits = $state<string[]>([...(seed.initial.traits ?? [])]);
  let sandbox = $state(!!seed.initial.sandbox);
  let startingMoney = $state(seed.initial.startingMoney ?? 640);
  let skillBonus = $state<Record<string, number>>({});
  let attrValues = $state<Record<string, number>>({});
  let appearance = $state<Record<string, string>>({ ...(seed.initial.appearance ?? {}) });
  let appearanceNote = $state(seed.initial.appearanceNote ?? '');
  let visualLook = $state<CharacterVisualSpec>(
    visualSpecFromCharacter({
      id: seed.initial.name || 'player',
      name: seed.initial.name,
      pronouns: seed.initial.pronouns,
      traits: seed.initial.traits,
      flags: {
        identityAnatomy: seed.initial.identityAnatomy,
        appearance: seed.initial.appearance,
        appearanceNote: seed.initial.appearanceNote,
        visualLook: seed.initial.visualLook,
      },
    }),
  );
  let worn = $state<Record<string, string>>({ ...(seed.initial.worn ?? {}) });
  let portrait = $state<string>(seed.initial.portrait ?? '');
  let generatingPortrait = $state(false);
  let optionValues = $state<Record<string, SettingValue>>({ ...seed.initialOptions });

  const hasImageBackend = $derived(!!imageSourceFromContent(content));
  const livePortraitUrl = $derived(portrait || characterPortraitSvg(visualLook, name.trim() || 'player', name, currentArtStyle()));

  // Decoupled Gender Identity, Customizable Anatomy & Starting Health/Neurodivergence
  const initId = initialProfile(seed.initial);
  let genderIdentity = $state<GenderIdentityId>(initId.genderIdentity);
  let customGenderLabel = $state(initId.customGenderLabel);
  let pronounDisplay = $state(initId.pronounDisplay);
  let explicitDisplay = $state(initId.explicitDisplay);
  function changePronouns(next: Pronouns) {
    if (!explicitDisplay || !pronounDisplay.trim()) {
      pronounDisplay = displayFor(next);
      explicitDisplay = false;
    }
    pronouns = next;
  }
  let bodyFrame = $state<BodyFrameTrait>(initId.bodyFrame);
  let chestTrait = $state<ChestTrait>(initId.chestTrait);
  let reproductiveAnatomy = $state<ReproductiveAnatomyTrait>(initId.reproductiveAnatomy);
  let menstruates = $state(initId.menstruates);
  let voicePitch = $state<VoicePitchTrait>(initId.voicePitch);
  let facialHair = $state<FacialHairTrait>(initId.facialHair);
  let bodyHairPreset = $state<string>('moderate');
  let bodyHairEnabled = $state<boolean>(true);
  let startingCycleMode = $state<CycleMode>(initId.startingCycleMode);
  let startingDiabetesMode = $state<DiabetesMode>(initId.startingDiabetesMode);
  let startingConditions = $state<string[]>([...(seed.initial.startingConditions ?? [])]);
  let customAnatomy = $state<Record<string, string | boolean | number>>(initId.customAnatomy);
  let showFineProportions = $state(session.detailView === 'detailed');
  const shownBodySliders = $derived(showFineProportions ? BODY_PROPORTION_SLIDERS : BODY_PROPORTION_SLIDERS.filter((s) => s.tier === 'core'));

  const anatomyMods = $derived.by(() => {
    addonTick;
    return anatomyExtensionsOf({ includeAdult: allowAdultHooks });
  });
  const conditions = $derived(
    session.game ? chronicConditionsRegistry(session.game) : (content.customRegistry<ChronicConditionDef>('chronic-conditions')?.all() ?? []),
  );
  const filteredConditions = $derived.by(() => {
    const q = condSearch.trim().toLowerCase();
    return conditions.filter((c) => {
      if (condCategory === 'selected' && !startingConditions.includes(c.id)) return false;
      if (condCategory !== 'all' && condCategory !== 'selected' && c.category !== condCategory) return false;
      if (!q) return true;
      return c.label.toLowerCase().includes(q) || c.summary.toLowerCase().includes(q) || c.category.toLowerCase().includes(q);
    });
  });

  function changeProfile(style: string) {
    customAnatomy = preserveDefaults(anatomyMods, customAnatomy, liveRigPalette);
    visualLook = { ...independentLook(visualLook, liveRigPalette), chestStyle: style, chestContourPct: undefined };
  }

  const liveRigPalette = $derived.by(() => {
    const extra = extraWearModes.find((m) => m.id === previewWear);
    return timed('palette', () =>
      rigPaletteFromVisualSpec(visualLook, {
        bodyFrame,
        chestTrait,
        facialHair,
        age: Number(age) || 0,
        customAnatomy,
        context: previewWear === 'athletic' ? 'workout' : 'casual',
        dressState: extra ? extra.dressState : previewWear === 'basewear' ? 'basewear' : 'clothed',
        displayName: name.trim() || 'Alex',
      }),
    );
  });

  function goToStep(next: number) {
    step = next;
    if (next === 2) previewView = 'portrait';
  }

  function syncChestFromIdentity(val: ChestTrait) {
    chestTrait = val;
    changeProfile(val === 'post-top-surgery' ? 'post-top' : val === 'bound-compressed' ? 'bound' : val);
  }

  function syncFacialHair(val: string) {
    if (val === 'none' || val === 'light' || val === 'full') {
      facialHair = val;
      visualLook = { ...visualLook, facialHair: val === 'full' ? 'full-beard' : val === 'light' ? 'stubble' : 'none' };
    } else {
      visualLook = { ...visualLook, facialHair: val };
      facialHair = val === 'none' ? 'none' : val === 'full-beard' ? 'full' : 'light';
    }
  }

  function toggleStartingCondition(id: string) {
    startingConditions = startingConditions.includes(id) ? startingConditions.filter((x) => x !== id) : [...startingConditions, id];
  }

  // AI draft & card import/export state.
  let aiPrompt = $state('');
  let drafting = $state(false);
  let draftNotice = $state('');
  let importError = $state('');
  let cardInput = $state<HTMLInputElement>();
  let portraitInput = $state<HTMLInputElement>();

  const selectedBg = $derived(backgrounds.find((b) => b.id === backgroundId) ?? backgrounds[0]);
  const selectedScenario = $derived(scenarios.find((s) => s.id === scenarioId) ?? scenarios[0]);

  const SKILL_BUDGET = 10;
  const spentPoints = $derived(Object.values(skillBonus).reduce((s, n) => s + Math.max(0, n), 0));
  const remainingPoints = $derived(Math.max(0, SKILL_BUDGET - spentPoints));
  const maxTraits = $derived(sandbox ? 99 : 3);
  const attrBudget = $derived(attributeDefs.reduce((s, a) => s + (a.initial ?? 50), 0));
  const attrSpent = $derived(attributeDefs.reduce((s, a) => s + effectiveAttr(a.id, a.initial ?? 50), 0));
  const attrRemaining = $derived(attrBudget - attrSpent);

  function effectiveAttr(id: string, fallback = 50): number {
    return attrValues[id] ?? fallback;
  }

  function adjustAttr(id: string, delta: number, min = 0, max = 100, fallback = 50) {
    const cur = effectiveAttr(id, fallback);
    const lo = sandbox ? min : Math.max(min, 25);
    const hi = sandbox ? max : Math.min(max, 80);
    const next = Math.min(hi, Math.max(lo, cur + delta));
    const step = next - cur;
    if (!step) return;
    if (!sandbox && step > 0 && attrRemaining < step) return;
    attrValues = { ...attrValues, [id]: next };
  }

  function baseSkill(id: string): number {
    return selectedBg?.stats?.[id] ?? 10;
  }

  function effectiveSkill(id: string): number {
    return Math.min(100, Math.max(0, baseSkill(id) + (skillBonus[id] ?? 0)));
  }

  function adjustSkill(id: string, delta: number) {
    const cur = skillBonus[id] ?? 0;
    const next = cur + delta;
    if (!sandbox && delta > 0 && remainingPoints < delta) return;
    if (!sandbox && next < 0) return;
    const total = baseSkill(id) + next;
    if (total < 0 || total > 100) return;
    skillBonus = { ...skillBonus, [id]: next };
  }

  function traitBlock(id: string): string | undefined {
    if (traits.includes(id)) return undefined;
    if (sandbox) return undefined;
    if (traits.length >= maxTraits) return `Up to ${maxTraits} traits (turn on Sandbox for unlimited).`;
    const def = traitDefs.find((t) => t.id === id);
    const clash = traits.find((t) => def?.opposes?.includes(t) || traitDefs.find((d) => d.id === t)?.opposes?.includes(id));
    return clash ? `Clashes with ${traitDefs.find((d) => d.id === clash)?.label ?? clash}.` : undefined;
  }

  function toggleTrait(id: string) {
    if (traits.includes(id)) traits = traits.filter((t) => t !== id);
    else if (!traitBlock(id)) traits = [...traits, id];
  }

  function addQuirk() {
    const clean = quirkInput.trim().slice(0, 28);
    if (!clean || quirks.length >= 6 || quirks.includes(clean)) return;
    quirks = [...quirks, clean];
    quirkInput = '';
  }

  function applyDraft(p: PlayerSpec) {
    name = p.name || name;
    if (p.pronouns) changePronouns(p.pronouns);
    age = p.age || age;
    bio = p.bio ?? '';
    voiceStyle = p.voiceStyle || 'auto';
    voiceNote = p.voiceNote ?? '';
    quirks = [...(p.quirks ?? [])];
    if (p.background && backgrounds.some((b) => b.id === p.background)) backgroundId = p.background;
    traits = [...(p.traits ?? [])].filter((id) => traitDefs.some((t) => t.id === id));
    appearance = { ...appearance, ...(p.appearance ?? {}) };
    appearanceNote = p.appearanceNote ?? '';
    visualLook = visualSpecFromCharacter({
      id: p.name || name || 'player',
      name: p.name || name,
      pronouns: p.pronouns || pronouns,
      traits: p.traits ?? traits,
      flags: { appearance, appearanceNote, ...(p.visualLook ? { visualLook: p.visualLook } : {}) },
    });
    if (p.worn) worn = { ...p.worn };
    if (p.portrait) portrait = p.portrait;
    if (p.sandbox !== undefined) sandbox = !!p.sandbox;
    if (typeof p.startingMoney === 'number') startingMoney = p.startingMoney;
    const bg = backgrounds.find((b) => b.id === (p.background ?? backgroundId)) ?? backgrounds[0];
    const nextBonus: Record<string, number> = {};
    const nextAttrs: Record<string, number> = {};
    for (const [k, v] of Object.entries(p.startingStats ?? {})) {
      if (attributeDefs.some((a) => a.id === k)) {
        nextAttrs[k] = Math.round(v);
      } else {
        const diff = Math.round(v - (bg?.stats?.[k] ?? 10));
        if (diff !== 0) nextBonus[k] = diff;
      }
    }
    skillBonus = nextBonus;
    attrValues = nextAttrs;
  }

  function applyPreset(preset: CharacterPresetDef) {
    applyDraft({
      name,
      pronouns: preset.pronouns ?? pronouns,
      age: preset.age ?? age,
      background: preset.background,
      traits: preset.traits,
      bio: preset.bio,
      quirks: preset.quirks,
      appearance: preset.appearance,
      appearanceNote: preset.appearanceNote,
      startingStats: preset.startingStats,
      worn: preset.worn,
    });
    draftNotice = `Loaded “${preset.label}” archetype. Customize any detail freely.`;
  }

  async function runAIDraft(e: SubmitEvent) {
    e.preventDefault();
    if (drafting) return;
    drafting = true;
    draftNotice = '';
    try {
      const res = aiPrompt.trim() ? await draftCharacterWithAI(aiPrompt, content) : draftCharacterOffline('', content);
      applyDraft(res.player);
      draftNotice = res.note;
    } finally {
      drafting = false;
    }
  }

  function randomize() {
    const res = draftCharacterOffline('', content, Date.now() + Math.floor(Math.random() * 10000));
    applyDraft(res.player);
    draftNotice = res.note;
  }

  function randomizeLook() {
    visualLook = visualSpecFromCharacter({
      id: `${name || 'player'}:${Date.now()}:${Math.floor(Math.random() * 10000)}`,
      name,
      pronouns,
      traits,
      flags: { appearance, appearanceNote },
    });
  }

  async function generateAiPortrait() {
    const src = imageSourceFromContent(content);
    if (!src || generatingPortrait) return;
    generatingPortrait = true;
    importError = '';
    try {
      const prompt = `full-body character illustration of ${characterPromptFromVisualSpec(visualLook, { age })}${appearanceNote.trim() ? `, ${appearanceNote.trim()}` : ''}, natural warm lighting, ${currentArtStyle().ai.positive}`;
      portrait = await src.draw(
        {
          key: 'wizard:portrait',
          prompt,
          negative: activeRelaxedPromptPolicy(Number(age) || 0)
            ? 'text, watermark, blurry, deformed'
            : 'text, watermark, blurry, deformed, nudity, nsfw',
          width: 512,
          height: 768,
          seed: stableSeed('wizard', name, Number(age), JSON.stringify(visualLook)),
          ...(portrait.startsWith('data:image/') ? { characterRef: { image: portrait, weight: 0.6 } } : {}),
        },
        AbortSignal.timeout(90_000),
      );
      previewView = 'ai';
      draftNotice = 'Generated AI portrait! Switch between Full Body Rig and AI Art anytime.';
    } catch (err) {
      importError = err instanceof Error ? err.message : 'AI portrait generation failed.';
    } finally {
      generatingPortrait = false;
    }
  }

  function buildPlayerSpec(): PlayerSpec {
    const look = Object.fromEntries(looks.map((l) => [l.id, appearance[l.id] ?? l.options[0]?.value ?? '']));
    const statsOut: Record<string, number> = {};
    for (const a of attributeDefs) {
      const val = effectiveAttr(a.id, a.initial ?? 50);
      if (val !== (a.initial ?? 50)) statsOut[a.id] = val;
    }
    for (const sk of skillDefs) {
      if ((skillBonus[sk.id] ?? 0) !== 0) statsOut[sk.id] = effectiveSkill(sk.id);
    }
    const wornClean = Object.fromEntries(Object.entries(worn).filter(([, v]) => !!v));
    return {
      name: name.trim() || 'Alex',
      pronouns,
      age: Math.min(90, Math.max(18, Math.round(Number(age) || 24))),
      background: selectedBg?.id,
      traits: traits.filter((t) => traitDefs.some((d) => d.id === t)),
      ...(looks.length ? { appearance: look } : {}),
      ...(appearanceNote.trim() ? { appearanceNote: appearanceNote.trim() } : {}),
      visualLook: { ...independentLook(visualLook, liveRigPalette) },
      ...(voiceStyle && voiceStyle !== 'auto' ? { voiceStyle } : {}),
      ...(voiceNote.trim() ? { voiceNote: voiceNote.trim().slice(0, 160) } : {}),
      ...(bio.trim() ? { bio: bio.trim() } : {}),
      ...(quirks.length ? { quirks } : {}),
      ...(Object.keys(statsOut).length ? { startingStats: statsOut } : {}),
      ...(sandbox ? { sandbox: true, startingMoney: Math.max(0, Math.round(Number(startingMoney) || 0)) } : {}),
      ...(Object.keys(wornClean).length ? { worn: wornClean } : {}),
      ...(portrait ? { portrait } : {}),
      bodyHairPreset,
      bodyHairEnabled,
      identityAnatomy: {
        genderIdentity,
        ...(genderIdentity === 'custom' && customGenderLabel.trim() ? { customGenderLabel: customGenderLabel.trim() } : {}),
        pronounDisplay: pronounDisplay.trim() || displayFor(pronouns),
        bodyFrame,
        chestTrait,
        reproductiveAnatomy,
        menstruates: menstruates || startingCycleMode === 'natural',
        voicePitch,
        facialHair,
        ...(startingCycleMode !== 'off' ? { startingCycleMode } : {}),
        ...(startingDiabetesMode !== 'none' ? { startingDiabetesMode } : {}),
        ...(Object.keys(customAnatomy).length ? { customAnatomy: { ...customAnatomy } } : {}),
      },
      ...(startingConditions.length ? { startingConditions } : {}),
    };
  }

  function cardJson(writing: boolean, includePortrait: boolean) {
    const file = wizardCard(buildPlayerSpec(), { setting, scenario: selectedScenario?.id }, writing, includePortrait);
    return JSON.stringify(file, null, 2);
  }

  function exportLook() {
    const file = appearancePreset(studio);
    downloadJson('studio-appearance.json', JSON.stringify(file, null, 2));
    draftNotice = 'Saved an appearance preset with ' + Object.keys(file.values).length + ' properties.';
  }

  async function importCardFile(file: File) {
    importError = '';
    try {
      const parsed = parseCharacterCard(JSON.parse(await file.text()));
      if (!parsed.ok) {
        importError = parsed.errors.join(' ');
        return;
      }
      applyDraft(parsed.card.player);
      if (parsed.card.scenario && scenarios.some((s) => s.id === parsed.card.scenario)) scenarioId = parsed.card.scenario;
      draftNotice = `Imported character card for ${parsed.card.player.name}.`;
    } catch {
      importError = 'Could not read that JSON file.';
    }
  }

  async function uploadPortrait(file: File) {
    const img = new Image();
    const url = URL.createObjectURL(file);
    try {
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Invalid image'));
        img.src = url;
      });
      const size = 256;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const side = Math.min(img.width, img.height);
      const sx = (img.width - side) / 2;
      const sy = (img.height - side) / 2;
      ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
      portrait = canvas.toDataURL('image/webp', 0.85);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function finish() {
    if (!selectedScenario || !name.trim()) return;
    studio.track.finish();
    const opts = Object.fromEntries(Object.entries(optionValues).filter(([id]) => worldOptions.some((o) => o.id === id)));
    onStart(selectedScenario.id, buildPlayerSpec(), opts);
  }

  const studio = createStudio(
    () => ({ look: visualLook, fields: customAnatomy, traits: { bodyFrame, chestTrait, facialHair } }),
    () => liveRigPalette,
    () => anatomyMods,
    (next, ids) => {
      if (ids.some((k) => k.startsWith('lifesim.look.'))) visualLook = next.look as typeof visualLook;
      if (ids.some((k) => k.includes(':'))) customAnatomy = next.fields;
      if (ids.includes('lifesim.trait.bodyFrame')) bodyFrame = next.traits.bodyFrame as typeof bodyFrame;
      if (ids.includes('lifesim.trait.chestTrait')) chestTrait = next.traits.chestTrait as typeof chestTrait;
      if (ids.includes('lifesim.trait.facialHair')) facialHair = next.traits.facialHair as typeof facialHair;
    },
  );
  onDestroy(onOuterwearChange(() => addonTick++));
  onDestroy(onAnatomyChange(() => addonTick++));
</script>

<div class="wizard-backdrop" role="presentation" onclick={(e) => e.target === e.currentTarget && onClose()}>
  <div class="wizard-modal" role="dialog" aria-modal="true" aria-label="Character Wizard">
    <header class="wiz-head">
      <div>
        <h2>Character Wizard</h2>
        <p class="sub">Design your character manually, roll an archetype, or draft with AI.</p>
      </div>
      <div class="head-actions">
        <button type="button" class="ghost" onclick={randomize}>Randomize</button>
        <button type="button" class="ghost" onclick={() => cardInput?.click()}>Import card</button>
        <button type="button" class="close-btn" onclick={onClose}>Close</button>
        <input
          bind:this={cardInput}
          class="visually-hidden"
          type="file"
          accept="application/json"
          onchange={(e) => {
            const f = e.currentTarget.files?.[0];
            if (f) void importCardFile(f);
            e.currentTarget.value = '';
          }}
        />
      </div>
    </header>

    <!-- AI Assisted Draft Bar -->
    {#if step === 0}<form class="ai-bar" onsubmit={runAIDraft}>
        <label class="visually-hidden" for="wiz-ai-prompt">Describe your character</label>
        <input
          id="wiz-ai-prompt"
          type="text"
          bind:value={aiPrompt}
          placeholder="Describe who you want to play (e.g. a broke night-owl street photographer moving from the coast)…"
          maxlength="240"
          autocomplete="off"
        />
        <button type="submit" class="ai-btn" disabled={drafting}>
          {#if drafting}Drafting…{:else}{hasAI ? 'Draft with AI' : 'Draft from prompt'}{/if}
        </button>
      </form>{/if}
    {#if draftNotice}<p class="notice" role="status">{draftNotice}</p>{/if}
    {#if importError}<p class="err" role="alert">{importError}</p>{/if}

    <!-- Split-Screen Studio Workspace -->
    <StudioWorkspace page={String(step)} editing={step === 1} openEditor={() => goToStep(1)}>
      {#snippet viewport()}
        <CharacterStudioStage
          {name}
          {liveRigPalette}
          visualSpec={visualLook}
          {previewView}
          {oralState}
          {makeupConfig}
          {previewPose}
          {previewWear}
          {portrait}
          {extraWearModes}
          activeAddonLabel={activeAddon?.label ?? null}
          bodySummary={`${visualLook.bodyPreset ?? 'average'} build · ${formatHeight(Number(visualLook.heightPct ?? 100), measureUnit)} · ${visualLook.topStyle ?? 'tee'} & ${visualLook.bottomStyle ?? 'jeans'}`}
          onViewChange={(v) => (previewView = v)}
          onPoseChange={(p) => (previewPose = p)}
          onWearChange={(w) => (previewWear = w)}
          onRandomizeLook={() => {
            portrait = '';
            previewView = 'full';
            randomizeLook();
          }}
          onJumpToStyle={() => (step = 1)}
        />
      {/snippet}
      <div class="studio-controls">
        <!-- Step Switcher -->
        <nav class="step-tabs" aria-label="Wizard steps">
          {#each STEPS as s (s.id)}
            <button
              type="button"
              class="step-tab"
              class:active={step === s.id}
              aria-current={step === s.id ? 'step' : undefined}
              onclick={() => goToStep(s.id)}
            >
              {s.label}
            </button>
          {/each}
        </nav>

        {#if step === 2}<StudioHistory />{/if}
        <div class="wiz-body scroll" data-studio-scroll>
          {#if step === 0}
            {#if presets.length}
              <section class="block">
                <h3>Starter archetypes</h3>
                <div class="preset-grid">
                  {#each presets as p (p.id)}
                    <button type="button" class="preset-card" onclick={() => applyPreset(p)}>
                      <strong>{p.label}</strong>
                      <small>{p.tagline}</small>
                    </button>
                  {/each}
                </div>
              </section>
            {/if}

            <section class="block">
              <h3>Identity</h3>
              <div class="row-identity">
                <label>
                  <span>Name</span>
                  <input type="text" bind:value={name} maxlength="40" required autocomplete="off" />
                </label>
                <label>
                  <span>Pronouns</span>
                  <select value={pronouns} onchange={(e) => changePronouns(e.currentTarget.value as Pronouns)}>
                    <option value="she">she / her</option>
                    <option value="he">he / him</option>
                    <option value="they">they / them</option>
                  </select>
                </label>
                <label>
                  <span>Age</span>
                  <input type="number" bind:value={age} min="18" max="90" />
                </label>
              </div>
              <div class="row-identity">
                <label>
                  <span>Gender identity</span>
                  <select bind:value={genderIdentity}>
                    {#each GENDER_IDENTITY_OPTIONS as opt (opt.id)}
                      <option value={opt.id}>{opt.label}</option>
                    {/each}
                  </select>
                </label>
                <label>
                  <span>Pronoun display</span>
                  <input
                    type="text"
                    bind:value={pronounDisplay}
                    oninput={(e) => (explicitDisplay = !!e.currentTarget.value.trim())}
                    maxlength="28"
                    list="wiz-pronoun-presets"
                    placeholder="e.g. she/they, xe/xem"
                  />
                  <datalist id="wiz-pronoun-presets">
                    {#each PRONOUN_DISPLAY_PRESETS as p (p)}
                      <option value={p}></option>
                    {/each}
                  </datalist>
                </label>
                {#if genderIdentity === 'custom'}
                  <label>
                    <span>Custom identity</span>
                    <input type="text" bind:value={customGenderLabel} maxlength="36" placeholder="Self-described…" />
                  </label>
                {:else}
                  <label>
                    <span>Cycle / HRT start</span>
                    <select bind:value={startingCycleMode}>
                      <option value="off">Off / Not tracked</option>
                      <option value="natural">Natural 28-day cycle</option>
                      <option value="estrogen-hrt">Estrogen HRT</option>
                      <option value="testosterone-hrt">Testosterone HRT</option>
                    </select>
                  </label>
                {/if}
              </div>
              <div class="row-identity">
                <label>
                  <span>Speaking voice <small>(shapes reply suggestions &amp; AI rewrite)</small></span>
                  <select bind:value={voiceStyle}>
                    {#each PLAYER_VOICE_STYLES as opt (opt.id)}
                      <option value={opt.id}>{opt.label}</option>
                    {/each}
                  </select>
                </label>
                <label>
                  <span>Voice pitch</span>
                  <select bind:value={voicePitch}>
                    {#each VOICE_PITCH_OPTIONS as opt (opt.id)}
                      <option value={opt.id}>{opt.label}</option>
                    {/each}
                  </select>
                </label>
                <label>
                  <span>Voice nuance <small>(optional)</small></span>
                  <input type="text" bind:value={voiceNote} maxlength="160" placeholder="e.g. dry humor, coffee puns, polite when nervous" />
                </label>
              </div>
              <label class="full">
                <span>Short bio <small>(shown in Me and shared with AI dialogue)</small></span>
                <textarea rows="3" bind:value={bio} maxlength="360" placeholder="Where did you come from, and what are you hoping to build here?"
                ></textarea>
              </label>
              <div class="quirk-editor">
                <span>Personal quirks <small>(up to 6)</small></span>
                <div class="quirk-row">
                  <input
                    type="text"
                    bind:value={quirkInput}
                    maxlength="28"
                    placeholder="Add a quirk (e.g. night owl, tea snob)…"
                    onkeydown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addQuirk();
                      }
                    }}
                  />
                  <button type="button" class="ghost" disabled={!quirkInput.trim() || quirks.length >= 6} onclick={addQuirk}>Add</button>
                </div>
                {#if quirks.length}
                  <div class="chips">
                    {#each quirks as q (q)}
                      <button type="button" class="chip on" onclick={() => (quirks = quirks.filter((x) => x !== q))}>{q} ×</button>
                    {/each}
                  </div>
                {/if}
              </div>
            </section>

            {#if scenarios.length > 1}
              <section class="block">
                <h3>Starting moment</h3>
                <div class="card-grid">
                  {#each scenarios as sc (sc.id)}
                    <button type="button" class="choice-card" class:selected={selectedScenario?.id === sc.id} onclick={() => (scenarioId = sc.id)}>
                      <strong>{sc.label}</strong>
                      <small>{sc.description}</small>
                    </button>
                  {/each}
                </div>
              </section>
            {/if}
          {:else if step === 1}
            <section tabindex="-1" data-section="guided" class="block body-studio" aria-label="Full-body sizing and anatomy">
              <div class="block-head">
                <h3>Body, Sizing &amp; Anatomy</h3>
                <div class="unit-toggle" role="group" aria-label="Measurement units">
                  <button type="button" class:on={measureUnit === 'metric'} onclick={() => (measureUnit = saveMeasureUnit('metric'))}>cm</button>
                  <button type="button" class:on={measureUnit === 'imperial'} onclick={() => (measureUnit = saveMeasureUnit('imperial'))}>
                    ft/in
                  </button>
                </div>
              </div>
              <div class="row-2">
                <label>
                  <span>Body frame</span>
                  <select
                    value={bodyFrame}
                    onchange={(e) => {
                      const frame = e.currentTarget.value as BodyFrameTrait;
                      studio.choose('Change frame', { frameBlendPct: frameFor(frame) }, { bodyFrame: frame });
                    }}
                  >
                    {#each BODY_FRAME_OPTIONS as opt (opt.id)}
                      <option value={opt.id}>{opt.label}</option>
                    {/each}
                  </select>
                </label>
                <label>
                  <span>{activeAddon?.anatomyFieldLabel ?? 'Endocrine & cycle baseline'}</span>
                  <select bind:value={reproductiveAnatomy}>
                    {#each activeAddon?.anatomyOptions ?? ENDOCRINE_BASELINE_OPTIONS as opt (opt.id)}
                      <option value={opt.id}>{opt.label}</option>
                    {/each}
                  </select>
                </label>
              </div>
              <div class="preset-pills" role="group" aria-label="Body build presets">
                {#each CHARACTER_BODY_OPTIONS.bodyPreset as p (p.id)}
                  <button type="button" class="chip" class:on={(visualLook.bodyPreset ?? 'average') === p.id} onclick={() => studio.bodyPreset(p.id)}>
                    {p.label}
                  </button>
                {/each}
              </div>
              <div class="slider-grid">
                {#each shownBodySliders as sl (sl.key)}
                  <StudioControl id={'lifesim.look.' + sl.key} label={sl.label} measurement={formatSliderMeasure(visualLook, sl, measureUnit)} />
                {/each}
              </div>
              <div>
                <button
                  type="button"
                  class="fine-toggle"
                  aria-expanded={showFineProportions}
                  onclick={() => (showFineProportions = !showFineProportions)}
                >
                  {showFineProportions ? 'Hide fine proportions ▴' : 'Fine-tune all 11 proportions (+6) ▾'}
                </button>
              </div>
              <div class="quirk-editor">
                <span>Chest profile <small>(live preview on rig)</small></span>
                <div class="chips">
                  {#each CHARACTER_BODY_OPTIONS.chestStyle as cs (cs.id)}
                    <button
                      type="button"
                      class="chip"
                      class:on={(visualLook.chestStyle ?? 'flat') === cs.id}
                      onclick={() => studio.chestProfile(cs.id)}
                    >
                      {cs.label}
                    </button>
                  {/each}
                </div>
              </div>

              {#if registeredAddons.length}
                {#each registeredAddons as entry (entry.addon.id)}
                  <div class="edition-box">
                    {#if entry.enabled}
                      <span class="ed-info">{entry.addon.label} active.</span>
                      <button
                        type="button"
                        class="ghost mini-btn"
                        onclick={() => {
                          setEditionAddonEnabled(entry.addon.id, false);
                          previewWear = 'casual';
                          pendingAddonId = null;
                        }}
                      >
                        Disable {entry.addon.label}
                      </button>
                    {:else if !entry.addon.ageGate}
                      <span class="ed-info">{entry.addon.description}</span>
                      <button type="button" class="ghost mini-btn" onclick={() => setEditionAddonEnabled(entry.addon.id, true)}>
                        Enable {entry.addon.label}
                      </button>
                    {:else if pendingAddonId !== entry.addon.id}
                      <span class="ed-info">{entry.addon.description}</span>
                      <button type="button" class="ghost mini-btn" onclick={() => (pendingAddonId = entry.addon.id)}>
                        Enable {entry.addon.label} ({entry.addon.ageGate}+)…
                      </button>
                    {:else}
                      <span class="ed-info">
                        <strong>Age Confirmation ({entry.addon.ageGate}+):</strong> Confirm you are {entry.addon.ageGate}+ to enable {entry.addon
                          .label}.
                      </span>
                      <div class="btn-row">
                        <button
                          type="button"
                          class="primary mini-btn"
                          onclick={() => {
                            setEditionAddonEnabled(entry.addon.id, true);
                            pendingAddonId = null;
                          }}
                        >
                          I confirm I am {entry.addon.ageGate}+ — Enable {entry.addon.label}
                        </button>
                        <button type="button" class="ghost mini-btn" onclick={() => (pendingAddonId = null)}>Cancel</button>
                      </div>
                    {/if}
                  </div>
                {/each}
              {/if}
              {#if anatomyMods.length}
                <AnatomyExtensionsPanel extensions={anatomyMods} values={customAnatomy} unit={measureUnit} />
              {/if}
            </section>
            <BodyShapeControls look={visualLook} palette={liveRigPalette} extensions={anatomyMods} values={customAnatomy} />
          {:else if step === 2}
            <section class="block visual-builder" aria-label="Interactive visual portrait builder">
              <div class="wiz-art-style">
                <ArtStylePicker compact sample={visualLook} />
              </div>

              <HeadFaceControls
                {oralState}
                {makeupConfig}
                onMakeupChange={(next) => (makeupConfig = next)}
                onOralStateChange={(next) => {
                  oralState = next;
                  previewView = 'face';
                }}
                look={visualLook}
                onChange={(look) => {
                  portrait = '';
                  visualLook = look;
                }}
              />
              <h3>Hair, skin &amp; accessories</h3>
              <div class="swatch-groups">
                <div class="swatch-group">
                  <span>Skin tone</span>
                  <div class="swatches">
                    {#each CHARACTER_VISUAL_OPTIONS.skin as opt (opt.id)}
                      <button
                        type="button"
                        class="swatch-dot"
                        class:on={visualLook.skin === opt.id}
                        style:--swatch={opt.swatch}
                        title={opt.label}
                        aria-label={`Skin tone: ${opt.label}`}
                        aria-pressed={visualLook.skin === opt.id}
                        onclick={() => {
                          portrait = '';
                          visualLook = { ...visualLook, skin: opt.id };
                        }}
                      ></button>
                    {/each}
                  </div>
                </div>
                <div class="swatch-group">
                  <span>Hair color</span>
                  <div class="swatches">
                    {#each CHARACTER_VISUAL_OPTIONS.hairColor as opt (opt.id)}
                      <button
                        type="button"
                        class="swatch-dot"
                        class:on={visualLook.hairColor === opt.id}
                        style:--swatch={opt.swatch}
                        title={opt.label}
                        aria-label={`Hair color: ${opt.label}`}
                        aria-pressed={visualLook.hairColor === opt.id}
                        onclick={() => {
                          portrait = '';
                          visualLook = { ...visualLook, hairColor: opt.id };
                        }}
                      ></button>
                    {/each}
                  </div>
                </div>
                <div class="swatch-group">
                  <span>Eye color</span>
                  <div class="swatches">
                    {#each CHARACTER_VISUAL_OPTIONS.eyeColor as opt (opt.id)}
                      <button
                        type="button"
                        class="swatch-dot"
                        class:on={visualLook.eyeColor === opt.id}
                        style:--swatch={opt.swatch}
                        title={opt.label}
                        aria-label={`Eye color: ${opt.label}`}
                        aria-pressed={visualLook.eyeColor === opt.id}
                        onclick={() => {
                          portrait = '';
                          visualLook = { ...visualLook, eyeColor: opt.id };
                        }}
                      ></button>
                    {/each}
                  </div>
                </div>
              </div>

              <div class="row-identity">
                <label>
                  <span>Hair style</span>
                  <select
                    value={visualLook.hairStyle}
                    onchange={(e) => {
                      portrait = '';
                      visualLook = { ...visualLook, hairStyle: e.currentTarget.value, ...resolveModularHair({ hairStyle: e.currentTarget.value }) };
                    }}
                  >
                    {#each CHARACTER_VISUAL_OPTIONS.hairStyle as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
                  </select>
                </label>
                <label>
                  <span>Expression</span>
                  <select
                    value={visualLook.expression}
                    onchange={(e) => {
                      portrait = '';
                      visualLook = { ...visualLook, expression: e.currentTarget.value };
                    }}
                  >
                    {#each CHARACTER_VISUAL_OPTIONS.expression as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
                  </select>
                </label>
                <label>
                  <span>Glasses</span>
                  <select
                    value={visualLook.glasses}
                    onchange={(e) => {
                      portrait = '';
                      visualLook = { ...visualLook, glasses: e.currentTarget.value };
                    }}
                  >
                    {#each CHARACTER_VISUAL_OPTIONS.glasses as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
                  </select>
                </label>
              </div>
              <div class="row-identity">
                <label>
                  <span>Facial hair</span>
                  <select
                    value={visualLook.facialHair}
                    onchange={(e) => {
                      portrait = '';
                      syncFacialHair(e.currentTarget.value as FacialHairTrait);
                    }}
                  >
                    {#each CHARACTER_VISUAL_OPTIONS.facialHair as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
                  </select>
                </label>
                <label>
                  <span>Body hair density</span>
                  <select bind:value={bodyHairPreset}>
                    {#each BODY_HAIR_PRESET_OPTIONS as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
                  </select>
                </label>
                <label style="display:flex;align-items:center;gap:0.35rem;flex-direction:row;margin-top:1.1rem;">
                  <input type="checkbox" checked={!bodyHairEnabled} onchange={(e) => (bodyHairEnabled = !e.currentTarget.checked)} />
                  <span>No Body Hair Growth</span>
                </label>
                <label>
                  <span>Earrings</span>
                  <select
                    value={visualLook.earrings}
                    onchange={(e) => {
                      portrait = '';
                      visualLook = { ...visualLook, earrings: e.currentTarget.value };
                    }}
                  >
                    {#each CHARACTER_VISUAL_OPTIONS.earrings as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
                  </select>
                </label>
                <label>
                  <span>Freckles &amp; Glow</span>
                  <select
                    value={visualLook.freckles ?? 'none'}
                    onchange={(e) => {
                      portrait = '';
                      visualLook = { ...visualLook, freckles: e.currentTarget.value };
                    }}
                  >
                    {#each CHARACTER_VISUAL_OPTIONS.freckles as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
                  </select>
                </label>
              </div>
              <NailFinishControls
                look={visualLook}
                change={(field, value) => {
                  visualLook = { ...visualLook, [field]: value };
                }}
              />
            </section>

            <section class="block outfit-studio" aria-label="Everyday outfit and footwear">
              <h3>Everyday Outfit</h3>
              <div class="row-identity">
                <label>
                  <span>Top style</span>
                  <select
                    value={visualLook.topStyle ?? 'tee'}
                    onchange={(e) => (visualLook = { ...visualLook, topStyle: e.currentTarget.value as CharacterVisualSpec['topStyle'] })}
                  >
                    {#each topChoices as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
                  </select>
                </label>
                <label>
                  <span>Bottom style</span>
                  <select
                    value={visualLook.bottomStyle ?? 'jeans'}
                    onchange={(e) => (visualLook = { ...visualLook, bottomStyle: e.currentTarget.value as CharacterVisualSpec['bottomStyle'] })}
                  >
                    {#each CHARACTER_BODY_OPTIONS.bottomStyle as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
                  </select>
                </label>
                <label>
                  <span>Shoes</span>
                  <select
                    value={visualLook.shoeStyle ?? 'sneakers'}
                    onchange={(e) => (visualLook = { ...visualLook, shoeStyle: e.currentTarget.value as CharacterVisualSpec['shoeStyle'] })}
                  >
                    {#each CHARACTER_BODY_OPTIONS.shoeStyle as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
                  </select>
                </label>
              </div>
              <div class="swatch-groups">
                <div class="swatch-group">
                  <span>Top color</span>
                  <div class="swatches">
                    {#each CHARACTER_VISUAL_OPTIONS.outfitColor as opt (opt.id)}
                      <button
                        type="button"
                        class="swatch-dot"
                        class:on={visualLook.outfitColor === opt.id}
                        style:--swatch={opt.swatch}
                        title={`Top: ${opt.label}`}
                        aria-label={`Shirt color: ${opt.label}`}
                        aria-pressed={visualLook.outfitColor === opt.id}
                        onclick={() => (visualLook = { ...visualLook, outfitColor: opt.id })}
                      ></button>
                    {/each}
                  </div>
                </div>
                <div class="swatch-group">
                  <span>Bottom color</span>
                  <div class="swatches">
                    {#each CHARACTER_BODY_OPTIONS.bottomColor as opt (opt.id)}
                      <button
                        type="button"
                        class="swatch-dot"
                        class:on={(visualLook.bottomColor ?? 'denim') === opt.id}
                        style:--swatch={opt.swatch}
                        title={`Bottom: ${opt.label}`}
                        aria-label={`Bottom color: ${opt.label}`}
                        onclick={() => (visualLook = { ...visualLook, bottomColor: opt.id })}
                      ></button>
                    {/each}
                  </div>
                </div>
                <div class="swatch-group">
                  <span>Shoe color</span>
                  <div class="swatches">
                    {#each CHARACTER_BODY_OPTIONS.shoeColor as opt (opt.id)}
                      <button
                        type="button"
                        class="swatch-dot"
                        class:on={(visualLook.shoeColor ?? 'white') === opt.id}
                        style:--swatch={opt.swatch}
                        title={`Shoes: ${opt.label}`}
                        aria-label={`Shoe color: ${opt.label}`}
                        onclick={() => (visualLook = { ...visualLook, shoeColor: opt.id })}
                      ></button>
                    {/each}
                  </div>
                </div>
              </div>
            </section>

            <section class="block portrait-block">
              <div class="portrait-controls">
                <h3>AI Illustration &amp; Custom Upload</h3>
                <p class="hint">
                  Your custom full-body rig above renders live in minigames &amp; scenes. Optionally upload art or generate an AI portrait using your
                  look description.
                </p>
                <div class="btn-row">
                  <button type="button" class="ghost" onclick={() => portraitInput?.click()}>Upload image</button>
                  {#if hasImageBackend}
                    <button type="button" class="ghost" disabled={generatingPortrait} onclick={() => void generateAiPortrait()}>
                      {generatingPortrait ? 'Generating…' : 'Generate AI portrait'}
                    </button>
                  {/if}
                  {#if portrait}
                    <button
                      type="button"
                      class="ghost"
                      onclick={() => {
                        portrait = '';
                        previewView = 'full';
                      }}
                    >
                      Clear custom photo
                    </button>
                  {/if}
                </div>
                <input
                  bind:this={portraitInput}
                  class="visually-hidden"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onchange={(e) => {
                    const f = e.currentTarget.files?.[0];
                    if (f) {
                      void uploadPortrait(f);
                      previewView = 'ai';
                    }
                    e.currentTarget.value = '';
                  }}
                />
              </div>
            </section>

            <section class="block">
              <h3>Appearance &amp; Narrative Flavor</h3>
              {#if looks.length}
                <div class="row-2">
                  {#each looks as l (l.id)}
                    <label>
                      <span>{l.label}</span>
                      <select value={appearance[l.id] ?? l.options[0]?.value} onchange={(e) => (appearance[l.id] = e.currentTarget.value)}>
                        {#each l.options as o (o.value)}
                          <option value={o.value}>{o.label}</option>
                        {/each}
                      </select>
                    </label>
                  {/each}
                </div>
              {/if}
              <label class="full">
                <span>Appearance note <small>(optional detail for AI cutscenes, portraits &amp; dialogue)</small></span>
                <input type="text" bind:value={appearanceNote} maxlength="180" placeholder="e.g. paint smudges on knuckles, silver hoop earrings…" />
              </label>
            </section>

            {#if slots.length && garments.length}
              <section class="block">
                <h3>Starter wardrobe</h3>
                <div class="row-2">
                  {#each slots as sl (sl.id)}
                    {@const opts = garments.filter((g) => g.slot === sl.id)}
                    {#if opts.length}
                      <label>
                        <span>{sl.label}</span>
                        <select value={worn[sl.id] ?? ''} onchange={(e) => (worn = { ...worn, [sl.id]: e.currentTarget.value })}>
                          <option value="">Default / none</option>
                          {#each opts as g (g.id)}
                            <option value={g.id}>{g.label}</option>
                          {/each}
                        </select>
                      </label>
                    {/if}
                  {/each}
                </div>
              </section>
            {/if}
          {:else if step === 3}
            <section class="block sandbox-bar">
              <label class="toggle">
                <input type="checkbox" bind:checked={sandbox} />
                <span>
                  <strong>Sandbox mode</strong>
                  <small>Unlock unlimited traits, custom starting cash, and unrestricted skill levels.</small>
                </span>
              </label>
              {#if sandbox}
                <label class="cash-field">
                  <span>Starting cash</span>
                  <input type="number" min="0" max="1000000" step="50" bind:value={startingMoney} />
                </label>
              {/if}
            </section>

            {#if backgrounds.length}
              <section class="block">
                <h3>Background</h3>
                <div class="card-grid">
                  {#each backgrounds as b (b.id)}
                    <button type="button" class="choice-card" class:selected={selectedBg?.id === b.id} onclick={() => (backgroundId = b.id)}>
                      <strong>{b.label}</strong>
                      <small>{b.description ?? ''}</small>
                    </button>
                  {/each}
                </div>
              </section>
            {/if}

            <section class="block" aria-label="Universal health and neurodivergence">
              <div class="block-head">
                <h3>Health, Mental Health &amp; Neurodivergence</h3>
                <span class="badge">{startingConditions.length} active</span>
              </div>
              <p class="hint">
                Select any chronic physical, mental, neurological, or neurodivergent conditions to simulate from day one (toggleable anytime in
                Health).
              </p>
              <input
                type="search"
                class="cond-search"
                bind:value={condSearch}
                placeholder="Search ADHD, anxiety, PTSD, migraine, PCOS, diabetes, asthma…"
                aria-label="Filter starting health conditions"
              />
              <div class="cat-chips" role="group" aria-label="Condition categories">
                <button type="button" class="chip" class:on={condCategory === 'all'} onclick={() => (condCategory = 'all')}>
                  All ({conditions.length})
                </button>
                <button type="button" class="chip" class:on={condCategory === 'selected'} onclick={() => (condCategory = 'selected')}>
                  Selected ({startingConditions.length})
                </button>
                {#each CHRONIC_CATEGORIES as cat (cat.id)}
                  <button type="button" class="chip" class:on={condCategory === cat.id} onclick={() => (condCategory = cat.id)}>
                    {cat.label}
                  </button>
                {/each}
              </div>
              <div class="wiz-cond-grid" role="group" aria-label="Starting health conditions">
                {#each filteredConditions as cond (cond.id)}
                  {@const picked = startingConditions.includes(cond.id)}
                  {@const fx = describeConditionEffects(cond)}
                  <button
                    type="button"
                    class="wiz-cond-card"
                    class:on={picked}
                    aria-pressed={picked}
                    onclick={() => toggleStartingCondition(cond.id)}
                  >
                    <div class="wcc-top">
                      <strong>{picked ? '✓ ' : ''}{cond.label}</strong>
                      {#if fx.triggerLabels.length}
                        <small>Triggers: {fx.triggerLabels.slice(0, 2).join(', ')}</small>
                      {/if}
                    </div>
                    <p class="wcc-sum">{cond.summary}</p>
                    <small>Always-on traits · {fx.baselineLabel}</small>
                    <small>Linked needs · {fx.linkedNeeds.join(', ')}</small>
                    <small>When well-managed · {fx.buffChips.map((ch) => ch.label).join(', ')}</small>
                    <small>During flare · {fx.symptomName}</small>
                    <div class="wcc-fx">
                      <span class="wcc-pill sym">{fx.symptomName}</span>
                      {#each fx.flareChips.slice(0, 5) as ch (ch.label)}
                        <span class="wcc-pill {ch.kind}" title={ch.detail}>{ch.label}</span>
                      {/each}
                      {#if fx.flareChips.length > 5}
                        <span
                          class="wcc-pill"
                          title={fx.flareChips
                            .slice(5)
                            .map((c) => c.detail)
                            .join('\n')}
                        >
                          +{fx.flareChips.length - 5} more
                        </span>
                      {/if}
                      {#each fx.buffChips as ch (ch.label)}
                        <span class="wcc-pill buff" title={ch.detail}>{ch.label}</span>
                      {/each}
                    </div>
                    {#if fx.dayNote}<small class="wcc-day">{fx.dayNote}</small>{/if}
                  </button>
                {/each}
                {#if filteredConditions.length === 0}
                  <p class="hint">No conditions match “{condSearch}”.</p>
                {/if}
              </div>
            </section>

            {#if attributeDefs.length}
              <section class="block">
                <div class="block-head">
                  <h3>Core attributes</h3>
                  <span class="badge">
                    {sandbox ? 'Sandbox: free edit' : attrRemaining >= 0 ? `${attrRemaining} pts unspent` : `${Math.abs(attrRemaining)} pts over`}
                  </span>
                </div>
                <div class="skill-grid">
                  {#each attributeDefs as attr (attr.id)}
                    {@const val = effectiveAttr(attr.id, attr.initial ?? 50)}
                    {@const word = attr.describe?.(val)}
                    <div class="skill-row">
                      <div class="skill-meta">
                        <strong>{attr.label}</strong>
                        <span>{word ? `${word} · ${val}` : val}</span>
                      </div>
                      <div class="stepper">
                        <button
                          type="button"
                          aria-label={`Lower ${attr.label}`}
                          disabled={val <= (sandbox ? (attr.min ?? 0) : Math.max(attr.min ?? 0, 25))}
                          onclick={() => adjustAttr(attr.id, -5, attr.min ?? 0, attr.max ?? 100, attr.initial ?? 50)}
                        >
                          −
                        </button>
                        <progress max={attr.max ?? 100} value={val}></progress>
                        <button
                          type="button"
                          aria-label={`Raise ${attr.label}`}
                          disabled={val >= (sandbox ? (attr.max ?? 100) : Math.min(attr.max ?? 100, 80)) || (!sandbox && attrRemaining < 5)}
                          onclick={() => adjustAttr(attr.id, 5, attr.min ?? 0, attr.max ?? 100, attr.initial ?? 50)}
                        >
                          +
                        </button>
                      </div>
                      {#if attr.description}<small class="attr-desc">{attr.description}</small>{/if}
                    </div>
                  {/each}
                </div>
              </section>
            {/if}

            {#if traitDefs.length}
              <section class="block">
                <div class="block-head">
                  <h3>Personality traits</h3>
                  <span class="badge">{traits.length}{sandbox ? ' selected' : ` / ${maxTraits}`}</span>
                </div>
                <div class="trait-grid">
                  {#each traitDefs as t (t.id)}
                    {@const why = traitBlock(t.id)}
                    {@const effects = traitEffects(content, t)}
                    <button
                      type="button"
                      class="trait-card"
                      class:on={traits.includes(t.id)}
                      aria-pressed={traits.includes(t.id)}
                      disabled={!!why}
                      title={why ?? t.description}
                      onclick={() => toggleTrait(t.id)}
                    >
                      <div class="trait-top">
                        <strong>{t.label}</strong>
                        {#if t.kind === 'habit'}<span class="habit-pill">Habit</span>{/if}
                      </div>
                      <small>{t.description}</small>
                      {#if effects.length}
                        <div class="effect-pills">
                          {#each effects.slice(0, 3) as ef (ef.text)}
                            <span class="ef {ef.tone}">{ef.text}</span>
                          {/each}
                        </div>
                      {/if}
                    </button>
                  {/each}
                </div>
              </section>
            {/if}

            {#if skillDefs.length}
              <section class="block">
                <div class="block-head">
                  <h3>Starting skills</h3>
                  <span class="badge">{sandbox ? 'Sandbox: free edit' : `${remainingPoints} points left`}</span>
                </div>
                <div class="skill-grid">
                  {#each skillDefs as sk (sk.id)}
                    {@const val = effectiveSkill(sk.id)}
                    <div class="skill-row">
                      <div class="skill-meta">
                        <strong>{sk.label}</strong>
                        <span>{val}</span>
                      </div>
                      <div class="stepper">
                        <button
                          type="button"
                          aria-label={`Lower ${sk.label}`}
                          disabled={val <= 0 || (!sandbox && (skillBonus[sk.id] ?? 0) <= 0)}
                          onclick={() => adjustSkill(sk.id, sandbox ? -5 : -1)}
                        >
                          −
                        </button>
                        <progress max="100" value={val}></progress>
                        <button
                          type="button"
                          aria-label={`Raise ${sk.label}`}
                          disabled={val >= 100 || (!sandbox && remainingPoints <= 0)}
                          onclick={() => adjustSkill(sk.id, sandbox ? 5 : 1)}
                        >
                          +
                        </button>
                      </div>
                    </div>
                  {/each}
                </div>
              </section>
            {/if}
          {:else}
            <CharacterReviewStep
              {name}
              {age}
              {pronouns}
              {bio}
              {sandbox}
              {livePortraitUrl}
              selectedBgLabel={selectedBg?.label ?? 'Fresh start'}
              selectedScenarioLabel={selectedScenario?.label ?? ''}
              traitLabels={traits.map((tid) => traitDefs.find((t) => t.id === tid)?.label ?? tid)}
              healthLabels={startingConditions.map((cid) => conditions.find((c) => c.id === cid)?.label ?? cid)}
              bodySummary={`${visualLook.bodyPreset ?? 'average'} build · ${formatHeight(Number(visualLook.heightPct ?? 100), measureUnit)}`}
              {quirks}
              topSkills={skillDefs
                .filter((s) => effectiveSkill(s.id) > 0)
                .slice(0, 6)
                .map((s) => ({ id: s.id, label: s.label, value: effectiveSkill(s.id) }))}
              {worldOptions}
              {optionValues}
              {cardJson}
              hasPortrait={!!portrait}
              onExportLook={exportLook}
              onOptionChange={(id, val) => (optionValues[id] = val)}
            />
          {/if}
        </div>
      </div>
    </StudioWorkspace>

    <footer class="wiz-foot">
      <button type="button" class="ghost" disabled={step === 0} onclick={() => goToStep(Math.max(0, step - 1))}>Back</button>
      <div class="foot-right">
        {#if step < STEPS.length - 1}
          <button type="button" class="primary" onclick={() => goToStep(Math.min(STEPS.length - 1, step + 1))}>Next</button>
        {:else}
          <button type="button" class="primary" disabled={!selectedScenario || !name.trim()} onclick={finish}>Start life</button>
        {/if}
      </div>
    </footer>
  </div>
</div>

<style>
  .wizard-backdrop {
    position: fixed;
    inset: 0;
    background: var(--scrim);
    display: grid;
    place-items: center;
    padding: 0.45rem;
    z-index: var(--z-wizard);
  }
  .wizard-modal {
    width: min(100rem, 98vw);
    height: 96dvh;
    max-height: calc(100dvh - 1rem);
    background: var(--asphalt);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    box-shadow: var(--shadow-modal);
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .studio-controls {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }
  .wiz-head {
    flex: none;
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 1rem;
    padding: 1rem 1.25rem 0.75rem;
    border-bottom: 1px solid var(--line);
    flex-wrap: wrap;
  }
  .wiz-head h2 {
    margin: 0;
    font-size: var(--t-lg);
  }
  .sub {
    margin: 0.15rem 0 0;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .head-actions {
    display: flex;
    gap: 0.45rem;
    flex-wrap: wrap;
  }
  .ai-bar {
    flex: none;
    display: flex;
    gap: 0.5rem;
    padding: 0.65rem 1.25rem;
    background: var(--sunken);
    border-bottom: 1px solid var(--line);
  }
  .ai-bar input {
    flex: 1;
    min-width: 0;
    min-height: 2.5rem;
    padding: 0.35rem 0.7rem;
    background: var(--asphalt);
    color: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    font: inherit;
  }
  .ai-btn {
    min-height: 2.5rem;
    padding: 0.35rem 0.9rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--sodium);
    background: var(--sodium);
    color: var(--ink-on-accent);
    font: inherit;
    font-weight: 700;
    cursor: pointer;
    white-space: nowrap;
  }
  .notice {
    margin: 0;
    padding: 0.4rem 1.25rem;
    font-size: var(--t-xs);
    color: var(--sodium);
    background: var(--sunken);
    border-bottom: 1px solid var(--line);
  }
  .err {
    margin: 0;
    padding: 0.4rem 1.25rem;
    font-size: var(--t-xs);
    color: var(--bad);
    background: var(--sunken);
  }
  .step-tabs {
    flex: none;
    display: flex;
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
    gap: 0.38rem;
    padding: 0.58rem 1.25rem;
    border-bottom: 1px solid var(--line);
    background: var(--asphalt);
    -webkit-mask-image: linear-gradient(90deg, #000 0, #000 calc(100% - 1.25rem), transparent 100%);
    mask-image: linear-gradient(90deg, #000 0, #000 calc(100% - 1.25rem), transparent 100%);
  }
  .step-tabs::-webkit-scrollbar {
    display: none;
  }
  .unit-toggle {
    display: inline-flex;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    overflow: hidden;
    background: var(--sunken);
  }
  .unit-toggle button {
    min-height: 1.9rem;
    padding: 0.15rem 0.55rem;
    border: 0;
    background: transparent;
    color: var(--muted);
    font: inherit;
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
  }
  .unit-toggle button.on {
    background: var(--sodium-dim);
    color: var(--sodium);
  }
  .cond-search {
    width: 100%;
    min-height: 2.35rem;
    padding: 0.35rem 0.65rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-sm);
  }
  .cat-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .step-tab {
    flex: 0 0 auto;
    white-space: nowrap;
    min-height: 2.25rem;
    padding: 0.3rem 0.78rem;
    border-radius: var(--r-pill);
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--muted);
    font: inherit;
    font-size: var(--t-xs);
    font-weight: 650;
    cursor: pointer;
  }
  .step-tab.active {
    background: var(--sodium);
    border-color: var(--sodium);
    color: var(--ink-on-accent);
  }
  .wiz-body {
    flex: 1;
    min-height: 0;
    min-width: 0;
    overflow-y: auto;
    overflow-x: clip;
    padding: 1rem 1.25rem;
    display: grid;
    gap: 1.1rem;
    align-content: start;
  }
  .wiz-body > * {
    min-width: 0;
  }
  .block {
    display: grid;
    gap: 0.55rem;
  }
  .block-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  h3 {
    margin: 0;
    font-size: 0.78rem;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--muted);
  }
  .badge {
    font-size: var(--t-xs);
    color: var(--sodium);
    font-weight: 650;
  }
  .preset-grid,
  .card-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(11.5rem, 100%), 1fr));
    gap: 0.5rem;
  }
  .preset-card,
  .choice-card {
    text-align: left;
    padding: 0.65rem 0.75rem;
    border-radius: var(--r-md);
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    font: inherit;
    cursor: pointer;
  }
  .preset-card:hover,
  .choice-card:hover {
    border-color: var(--sodium);
  }
  .choice-card.selected {
    border-color: var(--sodium);
    background: var(--sodium-dim);
  }
  .preset-card strong,
  .choice-card strong {
    display: block;
    font-size: var(--t-sm);
  }
  .preset-card small,
  .choice-card small {
    display: block;
    margin-top: 0.2rem;
    font-size: var(--t-xs);
    color: var(--muted);
    line-height: 1.35;
  }
  .row-identity {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(11rem, 100%), 1fr));
    gap: 0.6rem;
    min-width: 0;
  }
  .row-3 {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(11rem, 100%), 1fr));
    gap: 0.6rem;
    min-width: 0;
  }
  .row-2 {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(12rem, 100%), 1fr));
    gap: 0.6rem;
    min-width: 0;
  }
  label {
    display: grid;
    gap: 0.25rem;
    min-width: 0;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  label input[type='text'],
  label input[type='number'],
  label select,
  label textarea,
  .quirk-row input {
    min-width: 0;
    width: 100%;
    max-width: 100%;
    box-sizing: border-box;
    min-height: 2.4rem;
    padding: 0.4rem 0.6rem;
    background: var(--sunken);
    color: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    font: inherit;
    font-size: var(--t-sm);
    text-overflow: ellipsis;
  }
  .slider-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(12rem, 100%), 1fr));
    gap: 0.65rem;
  }
  .preset-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .fine-toggle {
    min-height: 2rem;
    padding: 0.24rem 0.68rem;
    border-radius: 999px;
    border: 1px dashed var(--line);
    background: var(--sunken);
    color: var(--muted);
    font: inherit;
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
  }
  .fine-toggle:hover,
  .fine-toggle[aria-expanded='true'] {
    border-style: solid;
    border-color: var(--sodium);
    color: var(--sodium);
  }
  .quirk-editor {
    display: grid;
    gap: 0.35rem;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .quirk-row {
    display: flex;
    gap: 0.45rem;
  }
  .quirk-row input {
    flex: 1;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .chip {
    min-height: 2rem;
    padding: 0.25rem 0.7rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-xs);
    cursor: pointer;
  }
  .chip.on {
    border-color: var(--sodium);
    background: var(--sodium-dim);
  }
  .chip:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
  .sandbox-bar {
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    padding: 0.75rem 0.9rem;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.85rem;
    flex-wrap: wrap;
  }
  .toggle {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    cursor: pointer;
  }
  .toggle strong {
    display: block;
    color: var(--paper);
    font-size: var(--t-sm);
  }
  .toggle small {
    display: block;
    color: var(--muted);
  }
  .cash-field {
    min-width: 10rem;
  }
  .skill-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(14rem, 100%), 1fr));
    gap: 0.55rem;
  }
  .skill-row {
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    padding: 0.5rem 0.65rem;
    display: grid;
    gap: 0.35rem;
  }
  .skill-meta {
    display: flex;
    justify-content: space-between;
    font-size: var(--t-sm);
  }
  .stepper {
    display: flex;
    align-items: center;
    gap: 0.45rem;
  }
  .stepper button {
    width: 1.9rem;
    height: 1.9rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    font-weight: 700;
    cursor: pointer;
  }
  .stepper button:disabled {
    opacity: 0.35;
  }
  .stepper progress {
    flex: 1;
    height: 0.45rem;
    accent-color: var(--sodium);
  }
  .portrait-block {
    display: flex;
    gap: 1rem;
    align-items: center;
    flex-wrap: wrap;
  }
  .identity-hero {
    display: flex;
    gap: 0.9rem;
    align-items: center;
    flex-wrap: wrap;
    margin-bottom: 0.25rem;
  }
  .identity-hero-meta {
    flex: 1;
    min-width: 13rem;
    display: grid;
    gap: 0.35rem;
    justify-items: start;
  }
  .mini-btn {
    min-height: 2rem;
    padding: 0.22rem 0.65rem;
    font-size: var(--t-xs);
  }
  .swatch-groups {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(12rem, 100%), 1fr));
    gap: 0.65rem;
  }
  .swatch-group {
    display: grid;
    gap: 0.3rem;
  }
  .swatch-group span {
    font-size: var(--t-xs);
    color: var(--muted);
    font-weight: 600;
  }
  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .swatch-dot {
    width: 1.65rem;
    height: 1.65rem;
    border-radius: 50%;
    border: 2px solid rgb(255 255 255 / 0.2);
    background: var(--swatch, var(--muted));
    cursor: pointer;
    padding: 0;
    transition: transform 0.12s ease;
  }
  .swatch-dot.on {
    border-color: var(--sodium);
    box-shadow:
      0 0 0 2px var(--asphalt),
      0 0 0 4px var(--sodium);
  }
  .monogram {
    font-size: 1.6rem;
    font-weight: 700;
    color: var(--sodium);
  }
  .portrait-controls {
    flex: 1;
    min-width: 14rem;
    display: grid;
    gap: 0.4rem;
  }
  .hint {
    margin: 0;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .wiz-foot {
    flex: none;
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 0.8rem 1.25rem calc(0.8rem + env(safe-area-inset-bottom, 0px));
    border-top: 1px solid var(--line);
    background: var(--sunken);
  }
  .ghost,
  .close-btn,
  .primary {
    min-height: 2.5rem;
    padding: 0.4rem 0.9rem;
    border-radius: var(--r-sm);
    font: inherit;
    font-weight: 650;
    cursor: pointer;
  }
  .ghost,
  .close-btn {
    background: var(--raised);
    color: var(--paper);
    border: 1px solid var(--line);
  }
  .ghost:hover:enabled,
  .close-btn:hover {
    border-color: var(--sodium);
  }
  .primary {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border: 1px solid var(--sodium);
    font-weight: 750;
  }
  .ghost:disabled,
  .primary:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .attr-desc {
    color: var(--muted);
    font-size: 0.72rem;
    line-height: 1.3;
  }
  .trait-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(12.5rem, 100%), 1fr));
    gap: 0.5rem;
  }
  .trait-card {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.28rem;
    text-align: left;
    padding: 0.55rem 0.7rem;
    border-radius: var(--r-sm);
    background: var(--raised);
    border: 1px solid var(--line);
    color: var(--paper);
    cursor: pointer;
  }
  .trait-card:hover:enabled {
    border-color: var(--sodium);
  }
  .trait-card.on {
    border-color: var(--sodium);
    background: var(--sunken);
    box-shadow: inset 0 0 0 1px var(--sodium);
  }
  .trait-card:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .trait-top {
    width: 100%;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.4rem;
    font-size: var(--t-sm);
  }
  .trait-card small {
    color: var(--muted);
    font-size: 0.74rem;
    line-height: 1.3;
  }
  .habit-pill {
    font-size: 0.68rem;
    padding: 0.08rem 0.4rem;
    border-radius: 999px;
    background: var(--asphalt);
    color: var(--sodium);
    border: 1px solid var(--line);
  }
  .effect-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    margin-top: 0.15rem;
  }
  .ef {
    font-size: 0.68rem;
    padding: 0.08rem 0.38rem;
    border-radius: 999px;
    background: var(--asphalt);
    border: 1px solid var(--line);
    color: var(--paper);
  }
  .ef.good {
    color: var(--good);
  }
  .ef.bad {
    color: var(--bad);
  }
  .visual-builder .row-identity {
    grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
  }
  @media (max-width: 820px) {
    .studio-controls {
      flex: none;
      overflow: visible;
    }
    .wiz-body {
      flex: none;
      overflow-y: visible;
      padding: 0.8rem 0.9rem;
      gap: 0.9rem;
      -webkit-overflow-scrolling: touch;
      overscroll-behavior: contain;
    }
    .step-tabs {
      scroll-snap-type: x proximity;
    }
    .step-tab {
      scroll-snap-align: start;
      min-height: 2.35rem;
    }
    .chip,
    .fine-toggle,
    .ghost,
    .close-btn,
    .primary {
      min-height: 2.5rem;
    }
    .swatch-dot {
      width: 2.1rem;
      height: 2.1rem;
    }
    .wiz-foot {
      padding: 0.65rem 0.9rem calc(0.65rem + env(safe-area-inset-bottom, 0px));
    }
  }
  @media (max-width: 820px) and (min-height: 660px) {
    .studio-controls {
      flex: 1;
      min-height: 0;
      overflow: hidden;
    }
    .wiz-body {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
    }
  }
  @media (max-width: 640px) {
    .wizard-backdrop {
      padding: 0;
    }
    .wizard-modal {
      width: 100vw;
      max-height: 100dvh;
      height: 100dvh;
      border-radius: 0;
    }
    .step-tabs {
      padding: 0.5rem 0.85rem;
    }
    .row-3,
    .row-identity {
      grid-template-columns: 1fr;
    }
  }
  .edition-box {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.45rem;
    padding: 0.45rem 0.6rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--asphalt);
  }
  .ed-info {
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .wiz-cond-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(17.5rem, 100%), 1fr));
    gap: 0.45rem;
    max-height: 20rem;
    overflow-y: auto;
    padding-right: 0.15rem;
  }
  .wiz-cond-card {
    text-align: left;
    padding: 0.52rem 0.68rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    display: grid;
    gap: 0.28rem;
    align-content: start;
    cursor: pointer;
    font: inherit;
  }
  .wiz-cond-card:hover {
    border-color: var(--sodium);
  }
  .wiz-cond-card.on {
    border-color: var(--sodium);
    background: var(--sodium-dim);
  }
  .wcc-top {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: baseline;
    gap: 0.35rem;
  }
  .wcc-top strong {
    font-size: var(--t-sm);
  }
  .wcc-top small {
    font-size: 0.68rem;
    color: var(--muted);
  }
  .wcc-sum {
    margin: 0;
    font-size: 0.72rem;
    color: var(--muted);
    line-height: 1.32;
  }
  .wcc-fx {
    display: flex;
    flex-wrap: wrap;
    gap: 0.24rem;
  }
  .wcc-pill {
    padding: 0.08rem 0.38rem;
    border-radius: 999px;
    font-size: 0.66rem;
    font-weight: 700;
    background: var(--raised);
    border: 1px solid var(--line);
  }
  .wcc-pill.mood,
  .wcc-pill.drain {
    border-color: color-mix(in srgb, var(--bad) 50%, var(--line));
    color: var(--bad);
  }
  .wcc-pill.buff {
    border-color: color-mix(in srgb, var(--good) 50%, var(--line));
    color: var(--good);
  }
  .wiz-art-style {
    padding: 0.5rem 0.6rem;
    margin-bottom: 0.6rem;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--panel-elevated);
  }
  .wcc-day {
    display: block;
    margin-top: 0.3rem;
    color: var(--ink-dim);
    font-size: 0.78rem;
  }
  .studio-controls {
    background: var(--raised);
    border-radius: var(--r-md);
    min-height: 0;
    overflow: hidden;
  }
  .wiz-body {
    min-height: 0;
    overflow: auto;
    padding: 0.25rem 0.75rem 0.75rem;
    gap: 0.62rem;
    grid-template-columns: minmax(0, 1fr);
  }
  .step-tabs {
    padding: 0.38rem;
    scrollbar-width: thin;
  }
  @media (max-width: 960px) {
    .wizard-backdrop {
      padding: 0;
    }
    .wizard-modal {
      max-height: 100dvh;
      height: 100dvh;
      width: 100vw;
      border-radius: 0;
    }
    .wiz-head {
      align-items: center;
      padding: 0.42rem 0.6rem;
      gap: 0.32rem;
    }
    .wiz-head h2 {
      font-size: 1rem;
    }
    .wiz-head .sub {
      display: none;
    }
    .ai-bar {
      padding: 0.3rem 0.55rem;
    }
    .wiz-foot {
      padding: 0.38rem 0.6rem;
    }
    .head-actions,
    .head-actions button {
      font-size: 0.76rem;
      gap: 0.32rem;
    }
    .head-actions button {
      min-height: 2rem;
      padding: 0.25rem 0.38rem;
    }
    .studio-controls {
      flex: 1;
    }
    .wiz-body {
      flex: 1;
      overflow: auto;
      padding: 0.18rem 0.42rem 0.6rem;
    }
  }
  @media (max-height: 720px) {
    .wiz-head {
      padding: 0.42rem 0.65rem;
    }
    .wiz-head .sub {
      display: none;
    }
    .wiz-foot,
    .ai-bar {
      padding: 0.35rem 0.6rem;
    }
  }
</style>
