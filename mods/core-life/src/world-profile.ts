// Unified WorldProfile, Capability Resolver, and Zero-Config Semantic Place-Tag Auto-Binding.
// Single source of truth for era family, vocabulary, capabilities, atmosphere, and universal
// modpack adaptation across Base Edition and optional add-ons.
// Replay-safe and deterministic — NEVER mutates `game.rng`.
import type { Game, Id, Json, Place, World } from '@lifesim/engine';
import { groundOfDistrict } from './grounds';

export const WORLD_PROFILE_FLAG = 'worldProfile';
export const WORLD_BINDINGS_FLAG = 'worldBindings';

export type WorldEraFamily = 'medieval' | 'industrial' | 'modern' | 'arcane' | 'scifi';
export type ScreenPropStyle = 'stage-board' | 'magic-lantern' | 'widescreen-tv' | 'scrying-mirror' | 'holo-wall';
export type CommsStyle = 'messenger' | 'telegraph' | 'cellular' | 'scrying' | 'holo-net';
export type WorldSoundscapeId = 'hearth-village' | 'steam-foundry' | 'modern-city' | 'arcane-chime' | 'orbital-hum';

export type WorldBooleanCapability = 'banking' | 'gridPower' | 'transit' | 'sanitation' | 'magic' | 'spaceflight' | 'law';
export type WorldCapabilityKey = 'screens' | 'comms' | WorldBooleanCapability;

export type PlaceSemanticRole = 'venue' | 'pharmacy' | 'workshop' | 'court' | 'stage' | 'market' | 'sanitation' | 'lodging' | 'park' | 'clinic';

export interface WorldCapabilities {
  screens: ScreenPropStyle;
  comms: CommsStyle;
  banking: boolean;
  gridPower: boolean;
  transit: boolean;
  sanitation: boolean;
  magic: boolean;
  spaceflight: boolean;
  law: boolean;
}

export interface WorldVocabulary {
  currencySymbol: string;
  currencyName: string;
  screenLabel: string;
  streamPlatform: string;
  studioLabel: string;
  courtLabel: string;
  caravanLabel: string;
  pharmacyLabel: string;
  venueLabel: string;
  watchTabLabel: string;
  playActionLabel: string;
  moviesHeading: string;
  channelsHeading: string;
  watchPartyHeading: string;
  startWatchPartyLabel: string;
  localMediaHeading: string;
  loadLocalLabel: string;
}

export interface WorldAtmosphere {
  soundscape: WorldSoundscapeId;
  ambientTintHex: string;
  accentHex: string;
  signPrimaryHex: string;
  signTrimHex: string;
  screenGlowHex: string;
  floorHex?: string;
  wallHex?: string;
  trimHex?: string;
  ceilingHex?: string;
  rugHex?: string;
  wallFinish?: 'panel' | 'timber' | 'stone';
  floorKind?: 'boards' | 'tiles' | 'mats' | 'rubber' | 'earth' | 'flags';
}

export interface WorldProfile {
  id: string;
  eraFamily: WorldEraFamily;
  label: string;
  packId?: string;
  vocabulary: WorldVocabulary;
  capabilities: WorldCapabilities;
  atmosphere: WorldAtmosphere;
}

export interface WorldProfileOverride {
  id?: string;
  eraFamily?: WorldEraFamily;
  label?: string;
  packId?: string;
  vocabulary?: Partial<WorldVocabulary>;
  capabilities?: Partial<WorldCapabilities>;
  atmosphere?: Partial<WorldAtmosphere>;
}

export type WorldPlaceBindings = Partial<Record<PlaceSemanticRole, readonly Id[]>>;

const VALID_ERAS: readonly WorldEraFamily[] = ['medieval', 'industrial', 'modern', 'arcane', 'scifi'];
const VALID_SCREENS: readonly ScreenPropStyle[] = ['stage-board', 'magic-lantern', 'widescreen-tv', 'scrying-mirror', 'holo-wall'];
const VALID_COMMS: readonly CommsStyle[] = ['messenger', 'telegraph', 'cellular', 'scrying', 'holo-net'];
const VALID_SOUNDSCAPES: readonly WorldSoundscapeId[] = ['hearth-village', 'steam-foundry', 'modern-city', 'arcane-chime', 'orbital-hum'];

export const ERA_WORLD_PROFILES: Readonly<Record<WorldEraFamily, WorldProfile>> = Object.freeze({
  medieval: Object.freeze({
    id: 'era.medieval',
    eraFamily: 'medieval',
    label: 'Hearth & Guild Realm',
    vocabulary: Object.freeze({
      currencySymbol: 'c',
      currencyName: 'coin',
      screenLabel: 'Stage Chronicle Board',
      streamPlatform: 'Bardic Chronicle',
      studioLabel: 'Stage Troupe',
      courtLabel: "Magistrate's Court",
      caravanLabel: 'Ox Caravan',
      pharmacyLabel: 'Apothecary',
      venueLabel: 'Tavern & Guildhouse',
      watchTabLabel: 'Hearth & Tales',
      playActionLabel: 'Stage Tale',
      moviesHeading: 'Troupe Tales & Chronicles',
      channelsHeading: 'Storyteller Nights',
      watchPartyHeading: 'Gather Neighbors at the Hearth',
      startWatchPartyLabel: 'Gather Listening Circle',
      localMediaHeading: 'Travelling Scrolls & Sketches',
      loadLocalLabel: 'Load Local Folio',
    }),
    capabilities: Object.freeze({
      screens: 'stage-board',
      comms: 'messenger',
      banking: true,
      gridPower: false,
      transit: false,
      sanitation: true,
      magic: false,
      spaceflight: false,
      law: true,
    }),
    atmosphere: Object.freeze({
      soundscape: 'hearth-village',
      ambientTintHex: '#f5e6cc',
      accentHex: '#d97706',
      signPrimaryHex: '#6b4226',
      signTrimHex: '#fbbf24',
      screenGlowHex: '#f59e0b',
      floorHex: '#7c5634',
      wallHex: '#e2d2b8',
      trimHex: '#5c3a21',
      ceilingHex: '#6b4226',
      rugHex: '#8b2635',
      wallFinish: 'timber',
      floorKind: 'boards',
    }),
  }),
  industrial: Object.freeze({
    id: 'era.industrial',
    eraFamily: 'industrial',
    label: 'Steam & Ironworks Era',
    vocabulary: Object.freeze({
      currencySymbol: '£',
      currencyName: 'shillings',
      screenLabel: 'Magic-Lantern Projector',
      streamPlatform: 'Magic-Lantern Show',
      studioLabel: 'Silent Reel Studio',
      courtLabel: "Alderman's Assize",
      caravanLabel: 'Steam Freight Wagon',
      pharmacyLabel: 'Dispensary & Chemist',
      venueLabel: 'Parlor & Music Hall',
      watchTabLabel: 'Lantern & Parlor',
      playActionLabel: 'Project Reel',
      moviesHeading: 'Produced & Touring Reels',
      channelsHeading: 'Lantern Programme Bills',
      watchPartyHeading: 'Invite Guests to Lantern Show',
      startWatchPartyLabel: 'Host Lantern Evening',
      localMediaHeading: 'Private Reel Cabinet',
      loadLocalLabel: 'Load Local Reel',
    }),
    capabilities: Object.freeze({
      screens: 'magic-lantern',
      comms: 'telegraph',
      banking: true,
      gridPower: true,
      transit: true,
      sanitation: true,
      magic: false,
      spaceflight: false,
      law: true,
    }),
    atmosphere: Object.freeze({
      soundscape: 'steam-foundry',
      ambientTintHex: '#e7ddd0',
      accentHex: '#ea580c',
      signPrimaryHex: '#3f3f46',
      signTrimHex: '#eab308',
      screenGlowHex: '#fb923c',
      floorHex: '#5b534c',
      wallHex: '#a3897a',
      trimHex: '#3f3f46',
      ceilingHex: '#4b4440',
      rugHex: '#7c2d12',
      wallFinish: 'stone',
      floorKind: 'boards',
    }),
  }),
  modern: Object.freeze({
    id: 'era.modern',
    eraFamily: 'modern',
    label: 'Modern Metro',
    vocabulary: Object.freeze({
      currencySymbol: '€',
      currencyName: 'credits',
      screenLabel: 'Widescreen TV',
      streamPlatform: 'Creator Livestream',
      studioLabel: 'Indie & Studio Cinema',
      courtLabel: 'Municipal Court',
      caravanLabel: 'Delivery Box-Truck',
      pharmacyLabel: 'Pharmacy & Clinic',
      venueLabel: 'Lounge & Club',
      watchTabLabel: 'TV & Watch Party',
      playActionLabel: 'Play on TV',
      moviesHeading: 'Produced & Featured Movies',
      channelsHeading: 'Broadcast Channels',
      watchPartyHeading: 'Invite Town Guests to Watch Party',
      startWatchPartyLabel: 'Start Watch Party',
      localMediaHeading: 'Server Video Library & Local Playback',
      loadLocalLabel: 'Load Local Video',
    }),
    capabilities: Object.freeze({
      screens: 'widescreen-tv',
      comms: 'cellular',
      banking: true,
      gridPower: true,
      transit: true,
      sanitation: true,
      magic: false,
      spaceflight: false,
      law: true,
    }),
    atmosphere: Object.freeze({
      soundscape: 'modern-city',
      ambientTintHex: '#e2e8f0',
      accentHex: '#38bdf8',
      signPrimaryHex: '#1e293b',
      signTrimHex: '#38bdf8',
      screenGlowHex: '#60a5fa',
    }),
  }),
  arcane: Object.freeze({
    id: 'era.arcane',
    eraFamily: 'arcane',
    label: 'Arcane & Ley-Line Realm',
    vocabulary: Object.freeze({
      currencySymbol: '¤',
      currencyName: 'glints',
      screenLabel: 'Floating Scrying Mirror',
      streamPlatform: 'Scrying-Orb Broadcast',
      studioLabel: 'Illusion Theatre',
      courtLabel: 'Arcane Conclave',
      caravanLabel: 'Ley-Barge Wagon',
      pharmacyLabel: 'Alchemist & Herbalist',
      venueLabel: 'Moonveil Salon',
      watchTabLabel: 'Mirror & Scrying',
      playActionLabel: 'Cast Vision',
      moviesHeading: 'Conjured & Archival Visions',
      channelsHeading: 'Ley-Line Frequencies',
      watchPartyHeading: 'Summon Guests to Scrying Circle',
      startWatchPartyLabel: 'Open Scrying Gathering',
      localMediaHeading: 'Personal Crystal Vault',
      loadLocalLabel: 'Load Local Vision',
    }),
    capabilities: Object.freeze({
      screens: 'scrying-mirror',
      comms: 'scrying',
      banking: true,
      gridPower: true,
      transit: true,
      sanitation: true,
      magic: true,
      spaceflight: false,
      law: true,
    }),
    atmosphere: Object.freeze({
      soundscape: 'arcane-chime',
      ambientTintHex: '#e0e7ff',
      accentHex: '#c084fc',
      signPrimaryHex: '#312e81',
      signTrimHex: '#eab308',
      screenGlowHex: '#67e8f9',
      floorHex: '#4b4e6d',
      wallHex: '#3b3766',
      trimHex: '#ca8a04',
      ceilingHex: '#2e2a55',
      rugHex: '#581c87',
      wallFinish: 'stone',
      floorKind: 'flags',
    }),
  }),
  scifi: Object.freeze({
    id: 'era.scifi',
    eraFamily: 'scifi',
    label: 'Orbital & Starfaring Frontier',
    vocabulary: Object.freeze({
      currencySymbol: '₡',
      currencyName: 'creds',
      screenLabel: 'Floating Holo-Wall',
      streamPlatform: 'Holo-Net Stream',
      studioLabel: 'Orbital Cinema',
      courtLabel: 'Station Tribunal',
      caravanLabel: 'Cargo Hover-Skiff',
      pharmacyLabel: 'MedBay & Bio-Dispensary',
      venueLabel: 'Starlight Lounge',
      watchTabLabel: 'Holo & Sync Lounge',
      playActionLabel: 'Project Holo',
      moviesHeading: 'Produced & Featured Holo-Reels',
      channelsHeading: 'Orbital Sub-Space Feeds',
      watchPartyHeading: 'Invite Crew to Holo-Sync',
      startWatchPartyLabel: 'Start Holo-Sync',
      localMediaHeading: 'Deck Media Buffer & Local Feed',
      loadLocalLabel: 'Load Local Feed',
    }),
    capabilities: Object.freeze({
      screens: 'holo-wall',
      comms: 'holo-net',
      banking: true,
      gridPower: true,
      transit: true,
      sanitation: true,
      magic: false,
      spaceflight: true,
      law: true,
    }),
    atmosphere: Object.freeze({
      soundscape: 'orbital-hum',
      ambientTintHex: '#dbeafe',
      accentHex: '#22d3ee',
      signPrimaryHex: '#0f172a',
      signTrimHex: '#38bdf8',
      screenGlowHex: '#22d3ee',
      floorHex: '#334155',
      wallHex: '#cbd5e1',
      trimHex: '#0f172a',
      ceilingHex: '#1e293b',
      rugHex: '#0e7490',
      wallFinish: 'panel',
      floorKind: 'tiles',
    }),
  }),
});

export const PLACE_ROLE_TAG_MAP: Readonly<Record<PlaceSemanticRole, readonly string[]>> = Object.freeze({
  venue: ['bar', 'club', 'tavern', 'cafe', 'spa', 'hotel', 'inn', 'cantina', 'lounge', 'salon', 'bath', 'wellness', 'role:venue'],
  pharmacy: ['shop:pharmacy', 'apothecary', 'clinic', 'hospital', 'medbay', 'dispensary', 'alchemist', 'wellness', 'role:pharmacy'],
  workshop: ['workshop', 'smithy', 'garage', 'hangar', 'foundry', 'mill', 'sawmill', 'factory', 'craft', 'shop:gear', 'role:workshop'],
  court: ['court', 'hall', 'town-hall', 'civic', 'constable', 'magistrate', 'conclave', 'tribunal', 'guildhall', 'role:court'],
  stage: ['stage', 'theater', 'theatre', 'tavern', 'club', 'bar', 'park', 'square', 'plaza', 'lounge', 'cantina', 'role:stage'],
  market: ['market', 'shop:groceries', 'shop:food', 'shop:gear', 'shop:clothes', 'bazaar', 'trading-post', 'depot', 'role:market'],
  sanitation: ['sanitation', 'sewer', 'bath', 'spa', 'public-shower', 'laundry', 'clinic', 'utility', 'role:sanitation'],
  lodging: ['hotel', 'inn', 'home', 'quarters', 'dorm', 'suites', 'habitat', 'role:lodging'],
  park: ['park', 'outdoors', 'green', 'glade', 'overlook', 'garden', 'plaza', 'square', 'role:park'],
  clinic: ['clinic', 'hospital', 'medbay', 'healer', 'infirmary', 'sanctum', 'role:clinic'],
});

const PROFILE_PRESETS = new Map<Id, WorldProfileOverride>();

export function registerWorldProfilePreset(id: Id, profile: WorldProfileOverride): void {
  if (id) PROFILE_PRESETS.set(id, profile);
}

export function unregisterWorldProfilePreset(id: Id): boolean {
  return PROFILE_PRESETS.delete(id);
}

export function worldProfilePresetOf(id: Id): WorldProfileOverride | undefined {
  return PROFILE_PRESETS.get(id);
}

function isGame(w: World | Game): w is Game {
  return typeof (w as Game).world === 'object' && typeof (w as Game).content === 'object';
}

function eraFromKitText(text: string): WorldEraFamily | null {
  const tag = text.toLowerCase();
  if (!tag.trim()) return null;
  if (/\b(fey|arcane|magic|myth|fantasy|highspire|glimmer|glade)\b/.test(tag)) return 'arcane';
  if (/\b(solarpunk|sunreach)\b/.test(tag)) return 'modern';
  if (/\b(station|lunar|martian|otherworld|sci-?fi|space|future|orbit|colony|cyber|starfaring|automated|farlight)\b/.test(tag)) {
    return 'scifi';
  }
  if (/\b(medieval|feudal|ancient|primitive|ruined|aldermere|shire|castle|village|stone-hearth)\b/.test(tag)) return 'medieval';
  if (/\b(steam|steampunk|industrial|victorian|gaslight|brass|ironbridge|new-foundry|electric|188\d|189\d|190\d|191\d)\b/.test(tag)) {
    return 'industrial';
  }
  return null;
}

export function inferWorldEraFamily(world: World, district?: Id): WorldEraFamily {
  const groundKit = district ? String(groundOfDistrict(world, district)?.kit ?? '') : '';
  const magic = String(world.flags.magicLevel ?? '').toLowerCase();
  const saved = world.flags[WORLD_PROFILE_FLAG] as unknown as Partial<WorldProfile> | undefined;

  // Explicit district ground kit takes precedence for off-world / realm hops unless magicLevel designates an arcane realm.
  const groundEra = eraFromKitText(groundKit);
  if (groundEra === 'arcane') return 'arcane';
  if (groundEra === 'scifi' && magic !== 'common' && magic !== 'abundant') return 'scifi';

  if (saved && VALID_ERAS.includes(saved.eraFamily as WorldEraFamily)) {
    return saved.eraFamily as WorldEraFamily;
  }

  const kit = String(groundOfDistrict(world, district)?.kit ?? world.flags.worldKit ?? '').toLowerCase();
  const age = String(world.flags.techAge ?? world.flags.era ?? '').toLowerCase();
  const timeline = String(world.flags.techTimeline ?? '').toLowerCase();
  const tag = `${kit} ${age} ${timeline}`;

  if (/\b(fey|arcane|magic|myth|fantasy|highspire|glimmer|glade)\b/.test(tag) || magic === 'common' || magic === 'abundant') {
    return 'arcane';
  }
  const fromTag = eraFromKitText(tag);
  return fromTag ?? 'modern';
}

export function defaultWorldProfileForEra(era: WorldEraFamily): WorldProfile {
  const base = ERA_WORLD_PROFILES[era] ?? ERA_WORLD_PROFILES.modern;
  return {
    id: base.id,
    eraFamily: base.eraFamily,
    label: base.label,
    vocabulary: { ...base.vocabulary },
    capabilities: { ...base.capabilities },
    atmosphere: { ...base.atmosphere },
  };
}

function mergeProfile(base: WorldProfile, override?: WorldProfileOverride | null): WorldProfile {
  if (!override || typeof override !== 'object') return base;
  const eraFamily = VALID_ERAS.includes(override.eraFamily as WorldEraFamily) ? (override.eraFamily as WorldEraFamily) : base.eraFamily;
  const eraBase = eraFamily === base.eraFamily ? base : defaultWorldProfileForEra(eraFamily);
  const ovCap = override.capabilities ?? {};
  const ovVoc = override.vocabulary ?? {};
  const ovAtm = override.atmosphere ?? {};

  return {
    id: typeof override.id === 'string' && override.id.trim() ? override.id.trim() : eraBase.id,
    eraFamily,
    label: typeof override.label === 'string' && override.label.trim() ? override.label.trim() : eraBase.label,
    ...(typeof override.packId === 'string' && override.packId.trim()
      ? { packId: override.packId.trim() }
      : base.packId
        ? { packId: base.packId }
        : {}),
    vocabulary: {
      currencySymbol:
        typeof ovVoc.currencySymbol === 'string' && ovVoc.currencySymbol.trim()
          ? ovVoc.currencySymbol.trim().slice(0, 6)
          : eraBase.vocabulary.currencySymbol,
      currencyName:
        typeof ovVoc.currencyName === 'string' && ovVoc.currencyName.trim()
          ? ovVoc.currencyName.trim().slice(0, 24)
          : eraBase.vocabulary.currencyName,
      screenLabel:
        typeof ovVoc.screenLabel === 'string' && ovVoc.screenLabel.trim() ? ovVoc.screenLabel.trim().slice(0, 40) : eraBase.vocabulary.screenLabel,
      streamPlatform:
        typeof ovVoc.streamPlatform === 'string' && ovVoc.streamPlatform.trim()
          ? ovVoc.streamPlatform.trim().slice(0, 40)
          : eraBase.vocabulary.streamPlatform,
      studioLabel:
        typeof ovVoc.studioLabel === 'string' && ovVoc.studioLabel.trim() ? ovVoc.studioLabel.trim().slice(0, 40) : eraBase.vocabulary.studioLabel,
      courtLabel:
        typeof ovVoc.courtLabel === 'string' && ovVoc.courtLabel.trim() ? ovVoc.courtLabel.trim().slice(0, 40) : eraBase.vocabulary.courtLabel,
      caravanLabel:
        typeof ovVoc.caravanLabel === 'string' && ovVoc.caravanLabel.trim()
          ? ovVoc.caravanLabel.trim().slice(0, 40)
          : eraBase.vocabulary.caravanLabel,
      pharmacyLabel:
        typeof ovVoc.pharmacyLabel === 'string' && ovVoc.pharmacyLabel.trim()
          ? ovVoc.pharmacyLabel.trim().slice(0, 40)
          : eraBase.vocabulary.pharmacyLabel,
      venueLabel:
        typeof ovVoc.venueLabel === 'string' && ovVoc.venueLabel.trim() ? ovVoc.venueLabel.trim().slice(0, 40) : eraBase.vocabulary.venueLabel,
      watchTabLabel:
        typeof ovVoc.watchTabLabel === 'string' && ovVoc.watchTabLabel.trim()
          ? ovVoc.watchTabLabel.trim().slice(0, 40)
          : eraBase.vocabulary.watchTabLabel,
      playActionLabel:
        typeof ovVoc.playActionLabel === 'string' && ovVoc.playActionLabel.trim()
          ? ovVoc.playActionLabel.trim().slice(0, 40)
          : eraBase.vocabulary.playActionLabel,
      moviesHeading:
        typeof ovVoc.moviesHeading === 'string' && ovVoc.moviesHeading.trim()
          ? ovVoc.moviesHeading.trim().slice(0, 60)
          : eraBase.vocabulary.moviesHeading,
      channelsHeading:
        typeof ovVoc.channelsHeading === 'string' && ovVoc.channelsHeading.trim()
          ? ovVoc.channelsHeading.trim().slice(0, 60)
          : eraBase.vocabulary.channelsHeading,
      watchPartyHeading:
        typeof ovVoc.watchPartyHeading === 'string' && ovVoc.watchPartyHeading.trim()
          ? ovVoc.watchPartyHeading.trim().slice(0, 60)
          : eraBase.vocabulary.watchPartyHeading,
      startWatchPartyLabel:
        typeof ovVoc.startWatchPartyLabel === 'string' && ovVoc.startWatchPartyLabel.trim()
          ? ovVoc.startWatchPartyLabel.trim().slice(0, 40)
          : eraBase.vocabulary.startWatchPartyLabel,
      localMediaHeading:
        typeof ovVoc.localMediaHeading === 'string' && ovVoc.localMediaHeading.trim()
          ? ovVoc.localMediaHeading.trim().slice(0, 60)
          : eraBase.vocabulary.localMediaHeading,
      loadLocalLabel:
        typeof ovVoc.loadLocalLabel === 'string' && ovVoc.loadLocalLabel.trim()
          ? ovVoc.loadLocalLabel.trim().slice(0, 40)
          : eraBase.vocabulary.loadLocalLabel,
    },
    capabilities: {
      screens: VALID_SCREENS.includes(ovCap.screens as ScreenPropStyle) ? (ovCap.screens as ScreenPropStyle) : eraBase.capabilities.screens,
      comms: VALID_COMMS.includes(ovCap.comms as CommsStyle) ? (ovCap.comms as CommsStyle) : eraBase.capabilities.comms,
      banking: typeof ovCap.banking === 'boolean' ? ovCap.banking : eraBase.capabilities.banking,
      gridPower: typeof ovCap.gridPower === 'boolean' ? ovCap.gridPower : eraBase.capabilities.gridPower,
      transit: typeof ovCap.transit === 'boolean' ? ovCap.transit : eraBase.capabilities.transit,
      sanitation: typeof ovCap.sanitation === 'boolean' ? ovCap.sanitation : eraBase.capabilities.sanitation,
      magic: typeof ovCap.magic === 'boolean' ? ovCap.magic : eraBase.capabilities.magic,
      spaceflight: typeof ovCap.spaceflight === 'boolean' ? ovCap.spaceflight : eraBase.capabilities.spaceflight,
      law: typeof ovCap.law === 'boolean' ? ovCap.law : eraBase.capabilities.law,
    },
    atmosphere: {
      soundscape: VALID_SOUNDSCAPES.includes(ovAtm.soundscape as WorldSoundscapeId)
        ? (ovAtm.soundscape as WorldSoundscapeId)
        : eraBase.atmosphere.soundscape,
      ambientTintHex:
        typeof ovAtm.ambientTintHex === 'string' && /^#[0-9a-f]{6}$/i.test(ovAtm.ambientTintHex)
          ? ovAtm.ambientTintHex
          : eraBase.atmosphere.ambientTintHex,
      accentHex: typeof ovAtm.accentHex === 'string' && /^#[0-9a-f]{6}$/i.test(ovAtm.accentHex) ? ovAtm.accentHex : eraBase.atmosphere.accentHex,
      signPrimaryHex:
        typeof ovAtm.signPrimaryHex === 'string' && /^#[0-9a-f]{6}$/i.test(ovAtm.signPrimaryHex)
          ? ovAtm.signPrimaryHex
          : eraBase.atmosphere.signPrimaryHex,
      signTrimHex:
        typeof ovAtm.signTrimHex === 'string' && /^#[0-9a-f]{6}$/i.test(ovAtm.signTrimHex) ? ovAtm.signTrimHex : eraBase.atmosphere.signTrimHex,
      screenGlowHex:
        typeof ovAtm.screenGlowHex === 'string' && /^#[0-9a-f]{6}$/i.test(ovAtm.screenGlowHex)
          ? ovAtm.screenGlowHex
          : eraBase.atmosphere.screenGlowHex,
      ...(typeof ovAtm.floorHex === 'string' && /^#[0-9a-f]{6}$/i.test(ovAtm.floorHex)
        ? { floorHex: ovAtm.floorHex }
        : eraBase.atmosphere.floorHex
          ? { floorHex: eraBase.atmosphere.floorHex }
          : {}),
      ...(typeof ovAtm.wallHex === 'string' && /^#[0-9a-f]{6}$/i.test(ovAtm.wallHex)
        ? { wallHex: ovAtm.wallHex }
        : eraBase.atmosphere.wallHex
          ? { wallHex: eraBase.atmosphere.wallHex }
          : {}),
      ...(typeof ovAtm.trimHex === 'string' && /^#[0-9a-f]{6}$/i.test(ovAtm.trimHex)
        ? { trimHex: ovAtm.trimHex }
        : eraBase.atmosphere.trimHex
          ? { trimHex: eraBase.atmosphere.trimHex }
          : {}),
      ...(typeof ovAtm.ceilingHex === 'string' && /^#[0-9a-f]{6}$/i.test(ovAtm.ceilingHex)
        ? { ceilingHex: ovAtm.ceilingHex }
        : eraBase.atmosphere.ceilingHex
          ? { ceilingHex: eraBase.atmosphere.ceilingHex }
          : {}),
      ...(typeof ovAtm.rugHex === 'string' && /^#[0-9a-f]{6}$/i.test(ovAtm.rugHex)
        ? { rugHex: ovAtm.rugHex }
        : eraBase.atmosphere.rugHex
          ? { rugHex: eraBase.atmosphere.rugHex }
          : {}),
      ...(ovAtm.wallFinish === 'panel' || ovAtm.wallFinish === 'timber' || ovAtm.wallFinish === 'stone'
        ? { wallFinish: ovAtm.wallFinish }
        : eraBase.atmosphere.wallFinish
          ? { wallFinish: eraBase.atmosphere.wallFinish }
          : {}),
      ...(ovAtm.floorKind && ['boards', 'tiles', 'mats', 'rubber', 'earth', 'flags'].includes(ovAtm.floorKind)
        ? { floorKind: ovAtm.floorKind }
        : eraBase.atmosphere.floorKind
          ? { floorKind: eraBase.atmosphere.floorKind }
          : {}),
    },
  };
}

function hasLoadedMod(mods: unknown, id: string): boolean {
  if (!mods) return false;
  if (Array.isArray(mods)) return mods.some((m) => (typeof m === 'string' ? m === id : (m as { id?: string })?.id === id));
  if (typeof (mods as { has?: (k: string) => boolean }).has === 'function') return (mods as { has: (k: string) => boolean }).has(id);
  return false;
}

export function resolveWorldProfile(worldOrGame: World | Game, district?: Id): WorldProfile {
  const world = isGame(worldOrGame) ? worldOrGame.world : worldOrGame;
  const era = inferWorldEraFamily(world, district);
  const base = defaultWorldProfileForEra(era);

  const saved = world.flags[WORLD_PROFILE_FLAG] as unknown as WorldProfileOverride | undefined;
  const groundKit = district ? String(groundOfDistrict(world, district)?.kit ?? '') : '';
  const groundEra = eraFromKitText(groundKit);
  const groundOverridesEra = !!groundEra && groundEra !== saved?.eraFamily;

  let resolved = groundOverridesEra ? base : mergeProfile(base, saved);

  if (isGame(worldOrGame)) {
    const mods = worldOrGame.content.mods;
    if (mods && (Array.isArray(mods) || typeof (mods as { has?: unknown }).has === 'function')) {
      const cap = { ...resolved.capabilities };
      if (!hasLoadedMod(mods, 'bank')) cap.banking = false;
      if (!hasLoadedMod(mods, 'power')) cap.gridPower = false;
      if (!hasLoadedMod(mods, 'transport')) cap.transit = false;
      if (!hasLoadedMod(mods, 'water')) cap.sanitation = false;
      if (!hasLoadedMod(mods, 'governments')) cap.law = false;
      if (hasLoadedMod(mods, 'magic') && String(world.flags.magicLevel ?? '').toLowerCase() !== 'none') {
        cap.magic = cap.magic || era === 'arcane' || String(world.flags.magicLevel ?? '').toLowerCase() === 'common';
      }
      if (!hasLoadedMod(mods, 'magic')) cap.magic = false;
      if (!hasLoadedMod(mods, 'spacecraft')) cap.spaceflight = false;
      resolved = { ...resolved, capabilities: cap };
    }
  }
  return resolved;
}

export function setWorldProfile(game: Game, override: WorldProfileOverride): WorldProfile {
  const current = resolveWorldProfile(game);
  const next = mergeProfile(current, override);
  game.setFlag(undefined, WORLD_PROFILE_FLAG, next as unknown as Json);
  return next;
}

export function ensureWorldProfileSnapshot(game: Game): WorldProfile {
  const existing = game.world.flags[WORLD_PROFILE_FLAG] as unknown as Partial<WorldProfile> | undefined;
  if (existing && typeof existing === 'object' && VALID_ERAS.includes(existing.eraFamily as WorldEraFamily)) {
    return resolveWorldProfile(game);
  }
  const snap = resolveWorldProfile(game);
  game.setFlag(undefined, WORLD_PROFILE_FLAG, snap as unknown as Json);
  return snap;
}

export function hasWorldCapability(worldOrGame: World | Game, cap: WorldBooleanCapability): boolean {
  return Boolean(resolveWorldProfile(worldOrGame).capabilities[cap]);
}

export function worldPlaceBindingsOf(world: World): WorldPlaceBindings {
  const raw = world.flags[WORLD_BINDINGS_FLAG] as unknown as WorldPlaceBindings | undefined;
  return raw && typeof raw === 'object' ? raw : {};
}

export function setWorldPlaceBindings(game: Game, bindings: WorldPlaceBindings): WorldPlaceBindings {
  const cur = worldPlaceBindingsOf(game.world);
  const next: Record<string, Id[]> = {};
  for (const [k, v] of Object.entries(cur)) {
    if (Array.isArray(v)) next[k] = [...v];
  }
  for (const [k, v] of Object.entries(bindings)) {
    if (Array.isArray(v)) next[k] = [...new Set(v.filter((id): id is Id => typeof id === 'string' && id.length > 0))];
  }
  game.setFlag(undefined, WORLD_BINDINGS_FLAG, next as unknown as Json);
  return next as WorldPlaceBindings;
}

export function resolvePlaceRoles(place: Place | undefined | null, bindings?: WorldPlaceBindings): PlaceSemanticRole[] {
  if (!place) return [];
  const tags = (place.tags ?? []).map((t) => String(t).toLowerCase());
  const kind = String(place.kind ?? '').toLowerCase();
  const out = new Set<PlaceSemanticRole>();

  for (const [role, roleTags] of Object.entries(PLACE_ROLE_TAG_MAP) as [PlaceSemanticRole, readonly string[]][]) {
    const explicit = bindings?.[role];
    if (Array.isArray(explicit) && explicit.includes(place.id)) {
      out.add(role);
      continue;
    }
    if (roleTags.some((rt) => tags.includes(rt) || kind === rt)) {
      out.add(role);
      continue;
    }
    if (role === 'market' && tags.some((t) => t.startsWith('shop:'))) {
      out.add('market');
    }
  }
  return [...out];
}

export function placesMatchingRole(world: World, role: PlaceSemanticRole, opts?: { district?: Id; publicOnly?: boolean }): Place[] {
  const bindings = worldPlaceBindingsOf(world);
  const publicOnly = opts?.publicOnly !== false;
  return Object.values(world.places)
    .filter((p) => {
      if (publicOnly && (!p.public || p.hidden)) return false;
      if (opts?.district && p.district !== opts.district) return false;
      return resolvePlaceRoles(p, bindings).includes(role);
    })
    .sort((a, b) => a.id.localeCompare(b.id));
}

export function resolveMissingPackFallback(game: Game): { missingPackId: string | null; fallbackProfile: WorldProfile; notice: string | null } {
  const saved = game.world.flags[WORLD_PROFILE_FLAG] as unknown as Partial<WorldProfile> | undefined;
  const packId = typeof saved?.packId === 'string' && saved.packId.trim() ? saved.packId.trim() : null;
  const fallbackProfile = resolveWorldProfile(game);
  if (!packId) return { missingPackId: null, fallbackProfile, notice: null };
  const loaded = hasLoadedMod(game.content.mods, packId);
  if (loaded) return { missingPackId: null, fallbackProfile, notice: null };
  return {
    missingPackId: packId,
    fallbackProfile,
    notice: `Pack "${packId}" is not loaded — gracefully using saved "${fallbackProfile.label}" (${fallbackProfile.eraFamily}) defaults.`,
  };
}
