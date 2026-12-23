// Modular Story & World Director Engine + Data-Driven Custom Storylets + Unified World Bundle.
// Gives both players and connected AI full creative agency over:
//   - Narrative Genre/Tone, Pacing, Comfort Boundaries, Freeform Director Prompt & Pinned Threads
//   - Portable JSON Custom Storylets (multi-step branching scenes playable immediately or queued into drama)
//   - Unified `.lifesim-world.json` Full World Bundle export/import combining Director, Storylets,
//     Calendar Events, Medical Rules & Custom Conditions, and Lore Codex.
// 100% deterministic, event-sourced, replay-safe, and setting-free.

import { type Game, type Id, type Json, type LoreEntry, type ModApi, type Place, type RoomDef } from '@lifesim/engine';
import { exportMedicalRulesPack, importMedicalRulesPack, type MedicalRulesPack } from './medical-sim';
import { listMinigames, registerCustomMinigame, type MinigameSpec } from './minigames';
import { customDialoguePresetsOf, registerCustomDialoguePreset, type DialoguePromptPreset } from './dialogue-presets';
import { addCustomCalendarEvent, customCalendarEventsOf, type WorldCalendarEventSpec } from './world-calendar';

export type StoryGenreId = 'cozy-slice' | 'grounded-drama' | 'romance' | 'mystery' | 'speculative' | 'custom';
export type StoryPacingId = 'manual-only' | 'quiet' | 'balanced' | 'eventful';

export interface StoryComfortBoundaries {
  avoidRomance: boolean;
  avoidJobLoss: boolean;
  avoidSevereConflict: boolean;
  cozyStakesOnly: boolean;
}

export interface StoryDirectorConfig {
  genre: StoryGenreId;
  pacing: StoryPacingId;
  /** Freeform creative note passed to the AI Director & Scene Cards (e.g. "Cozy indie cafe mystery"). */
  directorPrompt: string;
  boundaries: StoryComfortBoundaries;
  /** Up to 5 player-pinned ongoing story goals/themes. */
  pinnedThreads: string[];
  calendarEventsEnabled: boolean;
}

export const STORY_GENRE_PRESETS: readonly { id: StoryGenreId; label: string; tagline: string; defaultPrompt: string }[] = [
  {
    id: 'cozy-slice',
    label: 'Cozy Slice-of-Life',
    tagline: 'Warm everyday moments, coffee shops, friendships & gentle growth',
    defaultPrompt: 'Warm, grounded everyday moments with kind neighbors, cozy routines, and gentle personal growth.',
  },
  {
    id: 'grounded-drama',
    label: 'Grounded Drama',
    tagline: 'Realistic twists, career crossroads, honest tension & real stakes',
    defaultPrompt: 'Emotionally honest slice-of-life drama with meaningful choices, career turns, and layered relationships.',
  },
  {
    id: 'romance',
    label: 'Romance & Connection',
    tagline: 'Slow-burn chemistry, heartfelt dates & meaningful vulnerability',
    defaultPrompt: 'Warm, heartfelt character chemistry, thoughtful gestures, and slow-burn emotional closeness.',
  },
  {
    id: 'mystery',
    label: 'Neighborhood Mystery',
    tagline: 'Curious clues, local secrets, late-night discoveries & intrigue',
    defaultPrompt: 'Curious everyday mysteries, hidden local history, intriguing clues, and observant residents.',
  },
  {
    id: 'speculative',
    label: 'Speculative / Sandbox',
    tagline: 'Sci-fi, fantasy, surreal twists or your own custom genre rules',
    defaultPrompt: 'Imaginative speculative storytelling weaving wonder, strange discoveries, and personal choices together.',
  },
  {
    id: 'custom',
    label: 'Custom Director Style',
    tagline: 'Write your own tone, world vibe, and narrative rules below',
    defaultPrompt: '',
  },
];

export const DEFAULT_STORY_DIRECTOR_CONFIG: StoryDirectorConfig = {
  genre: 'grounded-drama',
  pacing: 'balanced',
  directorPrompt: '',
  boundaries: {
    avoidRomance: false,
    avoidJobLoss: false,
    avoidSevereConflict: false,
    cozyStakesOnly: false,
  },
  pinnedThreads: [],
  calendarEventsEnabled: true,
};

export interface CustomStoryChoiceEffects {
  moneyDelta?: number; // clamped -200 .. +250
  energyDelta?: number; // clamped -25 .. +25
  funDelta?: number; // clamped -25 .. +30
  socialDelta?: number; // clamped -25 .. +30
  affectionDelta?: number; // clamped -15 .. +18 (when cast NPC present)
  familiarityDelta?: number; // clamped 0 .. +18
  memoryText?: string;
  conditionId?: Id;
  conditionMinutes?: number;
}

export interface CustomStoryChoiceSpec {
  id: string;
  label: string;
  outcomeText: string;
  tone?: 'scene' | 'good' | 'warn' | 'bad';
  minutes?: number;
  nextStepId?: string;
  effects?: CustomStoryChoiceEffects;
}

export interface CustomStoryStepSpec {
  id: string;
  text: string;
  tone?: 'scene' | 'good' | 'warn' | 'bad';
  choices: CustomStoryChoiceSpec[];
}

export interface CustomStoryletSpec {
  id: Id;
  title: string;
  summary: string;
  genre?: StoryGenreId;
  castMode: 'solo' | 'specific-npc' | 'any-friend';
  castNpcId?: Id;
  /** If true, the organic drama director can trigger this scene during normal play. */
  autoEligible?: boolean;
  startStepId?: string;
  steps: CustomStoryStepSpec[];
  custom?: boolean;
}

export interface CustomPlaceSpec {
  id: string;
  name: string;
  kind: string;
  description: string;
  atmosphere?: string;
  tags?: string[];
  rooms?: string[];
  openHours?: string;
  suggestedActivities?: string[];
  createdAt?: number;
}

export interface FullWorldBundleV1 {
  format: 'lifesim-world-bundle-v1';
  exportedAtDay: number;
  director: StoryDirectorConfig;
  customStorylets: CustomStoryletSpec[];
  customCalendarEvents: WorldCalendarEventSpec[];
  customMinigames?: MinigameSpec[];
  customDialoguePresets?: DialoguePromptPreset[];
  customPlaces?: CustomPlaceSpec[];
  medicalPack: MedicalRulesPack;
  lore: LoreEntry[];
}

export function storyDirectorConfigOf(game: Game): StoryDirectorConfig {
  const raw = game.world.flags.storyDirector as unknown as Partial<StoryDirectorConfig> | undefined;
  if (!raw) return structuredClone(DEFAULT_STORY_DIRECTOR_CONFIG);
  return {
    genre: raw.genre ?? DEFAULT_STORY_DIRECTOR_CONFIG.genre,
    pacing: raw.pacing ?? DEFAULT_STORY_DIRECTOR_CONFIG.pacing,
    directorPrompt: typeof raw.directorPrompt === 'string' ? raw.directorPrompt : '',
    boundaries: {
      ...DEFAULT_STORY_DIRECTOR_CONFIG.boundaries,
      ...(raw.boundaries ?? {}),
    },
    pinnedThreads: Array.isArray(raw.pinnedThreads) ? raw.pinnedThreads.filter((x) => typeof x === 'string').slice(0, 5) : [],
    calendarEventsEnabled: raw.calendarEventsEnabled ?? true,
  };
}

export function hasCustomStoryDirector(game: Game): boolean {
  const cfg = storyDirectorConfigOf(game);
  return (
    cfg.genre !== DEFAULT_STORY_DIRECTOR_CONFIG.genre ||
    cfg.pacing !== DEFAULT_STORY_DIRECTOR_CONFIG.pacing ||
    cfg.directorPrompt.trim().length > 0 ||
    cfg.pinnedThreads.length > 0 ||
    Object.values(cfg.boundaries).some(Boolean)
  );
}

export function setStoryDirectorConfig(game: Game, patch: Partial<StoryDirectorConfig>): StoryDirectorConfig {
  const cur = storyDirectorConfigOf(game);
  const next: StoryDirectorConfig = {
    ...cur,
    ...patch,
    boundaries: {
      ...cur.boundaries,
      ...(patch.boundaries ?? {}),
    },
    pinnedThreads: (patch.pinnedThreads ?? cur.pinnedThreads)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 5),
    directorPrompt: (patch.directorPrompt ?? cur.directorPrompt).slice(0, 320),
  };
  game.emit('story.director.config', { config: next as unknown as Json });
  return next;
}

export function customStoryletsOf(game: Game): CustomStoryletSpec[] {
  const raw = game.world.flags.customStorylets as unknown as CustomStoryletSpec[] | undefined;
  return Array.isArray(raw) ? structuredClone(raw) : [];
}

function clampNum(v: number | undefined, lo: number, hi: number): number | undefined {
  if (typeof v !== 'number' || !Number.isFinite(v) || v === 0) return undefined;
  return Math.max(lo, Math.min(hi, Math.round(v)));
}

export function sanitizeCustomStorylet(spec: CustomStoryletSpec): CustomStoryletSpec {
  const steps = (spec.steps ?? [])
    .filter((s) => s?.id && s?.text && Array.isArray(s.choices) && s.choices.length > 0)
    .slice(0, 6)
    .map((s) => ({
      id: s.id.trim(),
      text: s.text.trim(),
      tone: s.tone ?? 'scene',
      choices: s.choices.slice(0, 4).map((ch, idx) => ({
        id: (ch.id || `c${idx + 1}`).trim(),
        label: (ch.label || 'Continue').trim(),
        outcomeText: (ch.outcomeText || 'The moment settles gently around you.').trim(),
        tone: ch.tone ?? 'scene',
        minutes: Math.max(0, Math.min(180, Math.round(ch.minutes ?? 15))),
        ...(ch.nextStepId ? { nextStepId: ch.nextStepId.trim() } : {}),
        ...(ch.effects
          ? {
              effects: {
                ...(clampNum(ch.effects.moneyDelta, -200, 250) !== undefined ? { moneyDelta: clampNum(ch.effects.moneyDelta, -200, 250) } : {}),
                ...(clampNum(ch.effects.energyDelta, -25, 25) !== undefined ? { energyDelta: clampNum(ch.effects.energyDelta, -25, 25) } : {}),
                ...(clampNum(ch.effects.funDelta, -25, 30) !== undefined ? { funDelta: clampNum(ch.effects.funDelta, -25, 30) } : {}),
                ...(clampNum(ch.effects.socialDelta, -25, 30) !== undefined ? { socialDelta: clampNum(ch.effects.socialDelta, -25, 30) } : {}),
                ...(clampNum(ch.effects.affectionDelta, -15, 18) !== undefined
                  ? { affectionDelta: clampNum(ch.effects.affectionDelta, -15, 18) }
                  : {}),
                ...(clampNum(ch.effects.familiarityDelta, 0, 18) !== undefined
                  ? { familiarityDelta: clampNum(ch.effects.familiarityDelta, 0, 18) }
                  : {}),
                ...(ch.effects.memoryText?.trim() ? { memoryText: ch.effects.memoryText.trim().slice(0, 120) } : {}),
                ...(ch.effects.conditionId?.trim()
                  ? {
                      conditionId: ch.effects.conditionId.trim(),
                      conditionMinutes: Math.max(30, Math.min(720, Math.round(ch.effects.conditionMinutes ?? 180))),
                    }
                  : {}),
              },
            }
          : {}),
      })),
    }));

  return {
    id: (spec.id || `story.custom-${Date.now()}`).trim(),
    title: (spec.title || 'Custom Scene').trim().slice(0, 64),
    summary: (spec.summary || 'A custom interactive scene.').trim().slice(0, 180),
    genre: spec.genre ?? 'custom',
    castMode: spec.castMode ?? 'solo',
    ...(spec.castNpcId ? { castNpcId: spec.castNpcId } : {}),
    autoEligible: !!spec.autoEligible,
    startStepId: spec.startStepId || steps[0]?.id || 'start',
    steps,
    custom: true,
  };
}

export function addCustomStorylet(game: Game, spec: CustomStoryletSpec): { ok: boolean; spec?: CustomStoryletSpec; message: string } {
  const clean = sanitizeCustomStorylet(spec);
  if (!clean.steps.length) {
    return { ok: false, message: 'Custom storylet needs at least one step with choices.' };
  }
  const next = [...customStoryletsOf(game).filter((x) => x.id !== clean.id), clean];
  game.emit('story.custom-storylets', { storylets: next as unknown as Json });
  return {
    ok: true,
    spec: clean,
    message: `Saved custom storylet “${clean.title}” (${clean.steps.length} step${clean.steps.length === 1 ? '' : 's'}).`,
  };
}

export function removeCustomStorylet(game: Game, id: Id): void {
  const next = customStoryletsOf(game).filter((x) => x.id !== id);
  game.emit('story.custom-storylets', { storylets: next as unknown as Json });
}

export function customPlacesOf(game: Game): CustomPlaceSpec[] {
  const raw = game.world.flags.customPlaces as unknown as CustomPlaceSpec[] | undefined;
  return Array.isArray(raw) ? structuredClone(raw) : [];
}

function slugPlaceId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  return `custom.${slug || 'place'}`;
}

function roomKindFromLabel(label: string, placeKind: string): string {
  const l = label.toLowerCase();
  if (/kitchen|pantry|bakery/.test(l)) return 'kitchen';
  if (/counter|bar|espresso/.test(l)) return placeKind === 'pub' ? 'bar' : 'counter';
  if (/seating|booth|table|nook/.test(l)) return 'seating';
  if (/patio|terrace|garden|rooftop|yard|balcony/.test(l)) return 'patio';
  if (/lounge|reading|corner|sofa/.test(l)) return 'lounge';
  if (/stack|shelf|library|book/.test(l)) return 'stacks';
  if (/gym|weight|mat|floor/.test(l)) return 'weights';
  if (/study|desk|office|studio/.test(l)) return 'study';
  return placeKind || 'lounge';
}

/** Add a custom place / scene live to the running world (replay-safe & travelable via Act -> Go). */
export function addCustomPlaceLive(game: Game, spec: CustomPlaceSpec): { ok: boolean; spec?: CustomPlaceSpec; message: string } {
  const name = spec.name.trim().slice(0, 48);
  if (!name) return { ok: false, message: 'Place needs a name.' };
  const id = (spec.id && spec.id.trim()) || slugPlaceId(name);
  const kind = (spec.kind || 'cafe').trim().toLowerCase() || 'cafe';
  const curPlace = game.world.places[game.player.location];
  const fallbackDistrict = curPlace?.district ?? Object.keys(game.world.districts)[0] ?? 'downtown';
  const cleanTags = [...new Set(['custom', kind, ...(spec.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean)])];
  const exterior = ['park', 'quay', 'yard', 'plaza', 'garden', 'market', 'rooftop'].includes(kind);

  const roomDefs: RoomDef[] | undefined =
    spec.rooms && spec.rooms.length > 0
      ? spec.rooms.slice(0, 5).map((rName, idx) => {
          const rKind = roomKindFromLabel(rName, kind);
          return {
            id: `${slugPlaceId(rName).replace('custom.', '')}-${idx + 1}`,
            name: rName.trim().slice(0, 32),
            kind: rKind,
            description: spec.atmosphere?.trim() || `${rName.trim()} inside ${name}.`,
          };
        })
      : undefined;

  const place: Place = {
    id,
    name,
    district: fallbackDistrict,
    kind,
    viewpoint: exterior ? 'exterior' : 'interior',
    tags: cleanTags,
    description: (spec.description || spec.atmosphere || `${name}, a custom place in town.`).trim().slice(0, 260),
    public: true,
    ...(roomDefs?.length ? { rooms: roomDefs } : {}),
  };

  const cleanSpec: CustomPlaceSpec = {
    id,
    name,
    kind,
    description: place.description,
    ...(spec.atmosphere?.trim() ? { atmosphere: spec.atmosphere.trim().slice(0, 180) } : {}),
    tags: cleanTags,
    ...(spec.rooms?.length
      ? {
          rooms: spec.rooms
            .map((r) => r.trim())
            .filter(Boolean)
            .slice(0, 5),
        }
      : {}),
    ...(spec.openHours?.trim() ? { openHours: spec.openHours.trim() } : {}),
    ...(spec.suggestedActivities?.length ? { suggestedActivities: spec.suggestedActivities.slice(0, 4) } : {}),
    createdAt: spec.createdAt ?? game.world.time,
  };

  game.emit('place.add', { place });
  const next = [...customPlacesOf(game).filter((p) => p.id !== cleanSpec.id), cleanSpec];
  game.emit('story.custom-places', { places: next as unknown as Json });
  return { ok: true, spec: cleanSpec, message: `Added “${name}” to town — available in Travel (Go) or Visit now.` };
}

/** Move the player directly into a live place in the world (replay-safe). */
export function visitCustomPlaceLive(game: Game, placeId: Id): { ok: boolean; message: string } {
  const p = game.world.places[placeId];
  if (!p) return { ok: false, message: 'Place not found.' };
  game.emit('move', { who: game.player.id, to: placeId });
  game.narrate(`You head over to ${p.name}.`, 'scene');
  return { ok: true, message: `Arrived at ${p.name}.` };
}

/** Update any NPC's bio live via the Story & World Director Studio (replay-safe). */
export function updateNpcBioLive(game: Game, npcId: Id, bio: string): { ok: boolean; message: string } {
  const c = game.world.characters[npcId];
  if (!c || c.isPlayer) return { ok: false, message: 'Resident not found.' };
  game.emit('npc.bio.update', { who: npcId, bio: bio.trim().slice(0, 320) });
  return { ok: true, message: `Updated ${c.name}'s backstory.` };
}

/** Export a complete portable `.lifesim-world.json` combining Director, Storylets, Calendar, Medical Rules & Lore. */
export function exportFullWorldBundle(game: Game): FullWorldBundleV1 {
  const lore = ((game.world.flags.lore as unknown as LoreEntry[] | undefined) ?? []).map((e) => ({ ...e }));
  return {
    format: 'lifesim-world-bundle-v1',
    exportedAtDay: Math.floor(game.world.time / 1440),
    director: storyDirectorConfigOf(game),
    customStorylets: customStoryletsOf(game),
    customCalendarEvents: customCalendarEventsOf(game),
    customMinigames: listMinigames(game).filter((m) => m.custom),
    customDialoguePresets: customDialoguePresetsOf(game),
    customPlaces: customPlacesOf(game),
    medicalPack: exportMedicalRulesPack(game),
    lore,
  };
}

/** Import a portable `.lifesim-world.json` cleanly into the active world. */
export function importFullWorldBundle(game: Game, raw: unknown): { ok: boolean; message: string } {
  if (!raw || typeof raw !== 'object') return { ok: false, message: 'Invalid world bundle JSON.' };
  const b = raw as Partial<FullWorldBundleV1>;
  let counts = { storylets: 0, events: 0, lore: 0, minigames: 0, presets: 0, places: 0 };

  if (b.director && typeof b.director === 'object') {
    setStoryDirectorConfig(game, b.director);
  }
  if (b.medicalPack && typeof b.medicalPack === 'object') {
    importMedicalRulesPack(game, b.medicalPack);
  }
  for (const pl of b.customPlaces ?? []) {
    if (pl?.name) {
      if (addCustomPlaceLive(game, pl).ok) counts.places++;
    }
  }
  for (const st of b.customStorylets ?? []) {
    if (st?.id && st?.title && Array.isArray(st.steps) && st.steps.length) {
      if (addCustomStorylet(game, st).ok) counts.storylets++;
    }
  }
  for (const ev of b.customCalendarEvents ?? []) {
    if (ev?.id && ev?.title) {
      if (addCustomCalendarEvent(game, ev).ok) counts.events++;
    }
  }
  for (const mg of b.customMinigames ?? []) {
    if (mg?.id && mg?.title && mg?.mechanic) {
      registerCustomMinigame(game, mg);
      counts.minigames++;
    }
  }
  for (const dp of b.customDialoguePresets ?? []) {
    if (dp?.id && dp?.label) {
      registerCustomDialoguePreset(game, dp);
      counts.presets++;
    }
  }
  if (Array.isArray(b.lore) && b.lore.length) {
    for (const entry of b.lore) {
      if (entry?.id && entry?.title && entry?.body) {
        game.emit('world.forge.lore', { entry: entry as unknown as Json });
        counts.lore++;
      }
    }
  }
  return {
    ok: true,
    message: `Imported world bundle (${counts.storylets} storylets, ${counts.events} calendar events, ${counts.minigames} minigames, ${counts.presets} dialogue presets, ${counts.lore} lore entries + director & medical rules).`,
  };
}

export function registerStoryDirectorSystem(api: ModApi): void {
  api.event<{ config: Json }>({
    id: 'story.director.config',
    reduce(world, d) {
      world.flags.storyDirector = structuredClone(d.config);
    },
    describe: () => null,
  });

  // Per-life art style (a preset id plus optional custom overrides); renderers fall back to the browser preference.
  api.event<{ setting: Json }>({
    id: 'world.art-style',
    reduce(world, d) {
      world.flags.artStyle = structuredClone(d.setting);
    },
    describe: () => null,
  });

  api.event<{ storylets: Json }>({
    id: 'story.custom-storylets',
    reduce(world, d) {
      world.flags.customStorylets = structuredClone(d.storylets);
    },
    describe: () => null,
  });

  api.event<{ who: Id; bio: string }>({
    id: 'npc.bio.update',
    reduce(world, d) {
      const c = world.characters[d.who];
      if (c) c.bio = d.bio;
    },
    describe: () => null,
  });

  api.event<{ places: Json }>({
    id: 'story.custom-places',
    reduce(world, d) {
      world.flags.customPlaces = structuredClone(d.places);
    },
    describe: () => null,
  });

  api.event<{ presets: Json | null }>({
    id: 'story.dialogue-presets',
    reduce(world, d) {
      if (d.presets === null) delete world.flags['dialogue.customPresets'];
      else world.flags['dialogue.customPresets'] = structuredClone(d.presets);
    },
    describe: () => null,
  });

  api.event<{ minigames: Json }>({
    id: 'story.custom-minigames',
    reduce(world, d) {
      world.flags.customMinigames = structuredClone(d.minigames);
    },
    describe: () => null,
  });

  // Per-character saved wardrobe/presentation dress state (enforced via ADULT_AGE + opt-in at read time).
  api.event<{ who: Id; dressState: 'clothed' | 'basewear' | 'uncensored' }>({
    id: 'world.dress-state',
    reduce(world, d) {
      const existing =
        world.flags.dressStates && typeof world.flags.dressStates === 'object' && !Array.isArray(world.flags.dressStates)
          ? (world.flags.dressStates as Record<string, string>)
          : {};
      world.flags.dressStates = { ...existing, [d.who]: d.dressState };
    },
    describe: () => null,
  });
}
