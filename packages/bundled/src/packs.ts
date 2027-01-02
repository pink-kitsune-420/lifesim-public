// Data-only mod packs (T-801): a JSON file adds places, people, items, texts and jobs to a setting, no code and no
// build step. `packToMod` checks a pack and turns it into an ordinary mod. Its places and people arrive through
// events when a new game's player is created, so replays and saves work like any other mod's.
import { hash32 } from '@lifesim/images';
import {
  placement,
  SLOTS,
  type District,
  type LayoutPreset,
  type LoreEntry,
  fill,
  hm,
  money,
  type Character,
  type Game,
  type Hours,
  type ItemDef,
  type ModDefinition,
  type Place,
  type Pronouns,
  type RoutineBlock,
  type ScenarioLook,
  type SettingValue,
} from '@lifesim/engine';
import {
  readChibiLook,
  readCharacterDesign,
  type CharacterDesign,
  type ChibiLook,
  applyPlayerCustomizations,
  BUILTIN_SCALE_TRADITIONS,
  CAST_STYLE_OPTION_ID,
  CHARACTER_STYLE_FLAG,
  cleanFragility,
  currentSpeciesId,
  FRAGILITY_REGISTRY,
  GROUNDS,
  hasSpeciesEntry,
  MONEY,
  pay,
  readCharacterStyle,
  registerCivicLawExtension,
  registerExternalMediaGenre,
  registerExternalMovieReel,
  registerExternalScreenChannel,
  routineSpot,
  SCALE_TRADITIONS_FLAG,
  startingMoney,
  TECH_TRACKS,
  WORLD_BINDINGS_FLAG,
  WORLD_PROFILE_FLAG,
  type Budget,
  type CharacterStyleOverride,
  type CivicLawExtension,
  type ExternalScreenChannel,
  type FragilityDef,
  type Ground,
  type JobEmploymentMode,
  type JobRoleDef,
  type JobTaskBlock,
  type MediaGenreSpec,
  type MovieReel,
  type RegionKind,
  type RegionNode,
  type RegionRoute,
  type RegionRouteMode,
  type ScaleTraditionsState,
  type TechAge,
  type TechTimeline,
  type TechTrack,
  type WorldPlaceBindings,
  type WorldProfileOverride,
  type WorldVerbPlayMode,
} from '@lifesim/mod-core-life';
import { registerBusinessTemplate, type BusinessTemplateExtension } from '@lifesim/mod-industry';
import type { MagicTheme } from '@lifesim/mod-magic';
import type { PortDef, ShipDef } from '@lifesim/mod-spacecraft';
import { registerSharedActivity, endTalk } from '@lifesim/mod-ai-dialogue';
import { AXES, holdFor } from '@lifesim/mod-social';
import type { JobDef } from '@lifesim/mod-work';
import { WORLD_KITS, type WorldKitId } from './world-kits';

import { parseBoard } from '@lifesim/mod-activities';
import { boardFromPack, startBoard, type ChessSet, type BoardPack, type BoardRules } from '@lifesim/mod-activities';

import { readScene, registerScene, type ScenePack } from './pack-scenes';
import { readPackCatalog, registerPackCatalog, type PackCatalog } from './pack-catalog';
import { readPackAreas, readPackFactions, registerPackAreas, registerPackFactions } from './pack-factions';
import type { FactionDef } from '@lifesim/mod-factions';
import type { AreaDef } from '@lifesim/mod-governments';
import { readLook, readPackLooks, registerPackLooks, type PackLooks } from './pack-looks';
import { readPackMaking, registerPackMaking, type PackMaking } from './pack-making';
import { GRAVE_FEVER, turnedFlags } from '@lifesim/mod-infection';
export const PACK_FORMAT = 'lifesim-pack';
export function characterDesignPack(design: CharacterDesign) {
  const clean = readCharacterDesign(design);
  const id = 'figure-' + hash32(JSON.stringify(clean)).toString(36);
  return { format: PACK_FORMAT, id, name: clean.label, version: '1.0.0', characterDesigns: [{ id: id + '.design', ...clean }] };
}

/** Export exactly the previewed design. Different shapes can coexist even when their labels match. */
export function chibiPack(look: ChibiLook) {
  const { label, shape } = readChibiLook(look);
  const id = 'chibi-' + hash32(JSON.stringify([label, shape])).toString(36);
  return { format: PACK_FORMAT, id, name: label, version: '1.0.0', chibiShapes: [{ id: id + '.design', label, shape }] };
}

type Raw = Record<string, unknown>;
export type PackResult = { ok: true; mod: ModDefinition; pack: Pack } | { ok: false; errors: string[] };

export interface PackScenario {
  id: string;
  label: string;
  description: string;
  tags?: string[];
  /** See ScenarioDef.views. */
  views?: string[];
  /** See ScenarioDef.options. */
  options?: Record<string, SettingValue>;
  /** See ScenarioDef.look. */
  look?: ScenarioLook;
  startPlace: string;
  homePlace: string;
  startingMoney: number;
  intro: string;
}

export interface PackCalendar {
  startYear: number;
  eraSuffix?: string;
  label?: string;
}

export interface WorldHistoryEra {
  id: string;
  label: string;
  fromYear: number;
  toYear: number;
  summary: string;
}

export interface WorldHistoryEvent {
  id: string;
  year: number;
  era: string;
  kind: string;
  title: string;
  summary: string;
  factionId?: string;
  bodyId?: string;
}

export interface WorldHistoryRuin {
  id: string;
  name: string;
  formerFaction: string;
  fellYear: number;
  bodyId: string;
  summary: string;
}

export interface WorldHistoryChronicle {
  seed: number;
  startYear: number;
  dropInYear: number;
  endYear: number;
  eras: WorldHistoryEra[];
  events: WorldHistoryEvent[];
  ruins: WorldHistoryRuin[];
}

/** A pack after checking: times in minutes, days as numbers. */
export interface Pack {
  id: string;
  name: string;
  version: string;
  description?: string;
  author?: string;
  requires: Record<string, string>;
  /** Modules this has no place for: a world without engines leaves out `transport`. */
  conflicts: string[];
  /** A world of its own to pick on the title screen, rather than something added to another. */
  world: boolean;
  /** What its towns, streets and rooms are built from. An ordinary modern city without one. */
  worldKit?: WorldKitId;
  /** Default technology age id for scenarios in this pack (e.g. `primitive`, `steam`, `electric`, `digital`). */
  techAge?: string;
  /** Optional alternate-history timeline id (e.g. `steampunk`, `solarpunk`, `arcane-industrial`, `salvage`). */
  techTimeline?: string;
  /** Per-domain tech age overrides (`power`, `water`, `gas`, `comms`, `materials`, `transport`, `building`, `medicine`, `automation`). */
  techTracks?: Partial<Record<TechTrack, string>>;
  /** Custom technology ages registered by this pack into the `tech-ages` registry. */
  techAges?: TechAge[];
  /** Custom technology timelines registered by this pack into the `tech-timelines` registry. */
  techTimelines?: TechTimeline[];
  /** Custom calendar metadata (starting year, era suffix, label). */
  calendar?: PackCalendar;
  /** Separate walkable celestial bodies, realms, or orbital stations (`Ground` definitions). */
  grounds?: Ground[];
  /** Landing ports on generated/custom grounds (registered when `spacecraft` is loaded). */
  ports?: PortDef[];
  /** Player-accessible ships crossing between grounds (registered when `spacecraft` is loaded). */
  ships?: ShipDef[];
  /** Optional custom magic theme registered when `magic` is loaded. */
  magicTheme?: MagicTheme;
  /** Optional default magic level (`none`, `rare`, `common`). */
  magicLevel?: 'none' | 'rare' | 'common';
  /** Optional simulated world history chronicle stored in `world.flags.worldHistory`. */
  history?: WorldHistoryChronicle;
  boards: BoardPack[];
  scenes: ScenePack[];
  chessSets: ChessSet[];
  actions: {
    id: string;
    category: 'Social' | 'Romance';
    label: string;
    minutes: number;
    outcome: string;
    shared?: { places: string[]; companions: string[]; price: number; icon: string };
  }[];
  items: ItemDef[];
  /** Optional custom material fragility definitions (`fragility` registry). */
  fragility?: FragilityDef[];
  texts: Record<string, string[]>;
  layout?: { panels: { id: string; label: string; text: string }[]; presets: LayoutPreset[] };
  districts: District[];
  lore: LoreEntry[];
  scenarios: PackScenario[];
  places: Place[];
  people: PackPerson[];
  ties: { a: string; b: string; familiarity: number; affection: number }[];
  jobs: JobDef[];
  catalog: PackCatalog;
  /** What can be made at a bench, and what comes apart. */
  making: PackMaking;
  /** Body types and face types it adds for people to choose from. */
  looks: PackLooks;
  /** Groups people belong to. */
  factions: FactionDef[];
  /** Who runs what: the town, what it is part of, and what that is part of. */
  areas: AreaDef[];
  /** Optional explicit World Atlas nodes (`regions` registry). Omitted packs auto-derive via `buildDefaultAtlas`. */
  regions?: RegionNode[];
  /** Optional explicit inter-settlement routes (`region-routes` registry). */
  regionRoutes?: RegionRoute[];
  /** Optional composable modular job roles (`job-roles` registry). */
  jobRoles?: JobRoleDef[];
  /** Optional unified WorldProfile override persisted into the world flags. */
  worldProfile?: WorldProfileOverride;
  /** Optional explicit place-to-role semantic bindings. */
  worldBindings?: WorldPlaceBindings;
  /** Optional store-friendly business templates registered at load time. */
  businesses?: BusinessTemplateExtension[];
  /** Optional store-friendly civic law extensions registered at load time. */
  laws?: CivicLawExtension[];
  /** Optional broadcast channels shown on in-world screens. */
  mediaChannels?: ExternalScreenChannel[];
  /** Optional livestream/film genres shown in Creator Studio. */
  mediaGenres?: MediaGenreSpec[];
  /** Optional featured MovieReels playable on in-world screens. */
  movieReels?: MovieReel[];
  /** Optional explicit scale tradition overrides for districts and places declared in this pack. */
  scaleTraditionSeeds?: ScaleTraditionsState;
  /** Optional default universe cast style (`'match-art'`, `'regular'`, `'chibi-rounded'`, `'chibi-compact'`, or preset id). */
  castStyle?: string;
  /** Grave fever is about from the first day (see the infection mod). */
  outbreak: boolean;
}

export interface PackPerson {
  id: string;
  name: string;
  descriptor: string;
  pronouns: Pronouns;
  age: number;
  traits: string[];
  home: string;
  bio: string;
  facts: string[];
  secrets: string[];
  money: { income: number; rent: number; savings: number };
  routine: RoutineBlock[];
  /** Optional species model id from the species registry (kept consistent across rendering and physical profile). */
  speciesModel?: string;
  /** Optional explicit scale tradition id for human characters (e.g. `'chibi'` in a chibi enclave). */
  scaleTradition?: string;
  /** Optional interdimensional figure and art/shading style override. */
  characterStyle?: CharacterStyleOverride;
  /** Turned, this many days before the life begins. */
  lost?: number;
}

const DAY_NAMES = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const SEMVER = /^\d+\.\d+\.\d+$/;

/** Check a parsed JSON pack and build its mod. Every problem is reported, with where it is. */
/** Check a pack. `settings` are the ids of worlds it could be built on top of. */
export function packToMod(json: unknown, settings: readonly string[] = []): PackResult {
  const errors: string[] = [];
  const err = (where: string, what: string) => errors.push(`${where}: ${what}`);
  if (!isObj(json)) return { ok: false, errors: ['The file is not a JSON object.'] };
  if (json.format !== PACK_FORMAT) err('format', `must be "${PACK_FORMAT}"`);
  const id = str(json.id);
  if (!id || !ID.test(id)) err('id', 'must be lowercase letters, digits and dashes, like "tea-room"');
  const name = str(json.name) ?? '';
  if (!name) err('name', 'is required');
  const version = str(json.version) ?? '';
  if (!SEMVER.test(version)) err('version', 'must look like 0.1.0');
  const prefix = `${id}.`;
  const ownId = (where: string, v: unknown): string => {
    const s = str(v);
    if (!s) err(where, 'needs an id');
    else if (!s.startsWith(prefix) || !ID.test(s.slice(prefix.length).replace(/\./g, '-'))) err(where, `id "${s}" must start with "${prefix}"`);
    return s ?? '';
  };
  const seen = new Set<string>();
  const unique = (where: string, v: string) => {
    if (seen.has(v)) err(where, `"${v}" is used twice`);
    seen.add(v);
  };

  const requires: Record<string, string> = { 'core-life': '^0.3.0', social: '^0.2.0' };
  if (json.requires !== undefined) {
    if (!isObj(json.requires)) err('requires', 'must be an object like { "city": "^0.7.0" }');
    else
      for (const [k, v] of Object.entries(json.requires)) typeof v === 'string' ? (requires[k] = v) : err(`requires.${k}`, 'must be a version range');
  }

  const actions = list(json.actions, 'actions', err).map((raw, i): Pack['actions'][number] => {
    const where = `actions[${i}]`;
    const id = ownId(where, raw.id);
    unique(where, id);
    const label = str(raw.label);
    const outcome = str(raw.outcome);
    const minutes = num(raw.minutes, 1, 600);
    if (!label) err(`${where}.label`, 'needs a label');
    if (!outcome) err(`${where}.outcome`, 'needs an outcome');
    if (!Number.isInteger(minutes)) err(`${where}.minutes`, 'must be a whole number from 1 to 600');
    if (raw.category !== 'Social' && raw.category !== 'Romance') err(`${where}.category`, 'must be "Social" or "Romance"');
    let shared: Pack['actions'][number]['shared'];
    if (raw.shared !== undefined) {
      if (!isObj(raw.shared)) err(where, 'shared must describe places and a price');
      else {
        const places = strings(raw.shared.places, where + '.shared.places', err);
        const companions = strings(raw.shared.companions ?? [], where + '.shared.companions', err);
        const price = num(raw.shared.price ?? 0, 0, 100000);
        if (!places.length || price === undefined) err(where, 'shared needs place tags and a nonnegative price');
        if (raw.category !== 'Social') err(where, 'shared activities require the Social category');
        shared = { places, companions, price: price ?? 0, icon: str(raw.shared.icon) ?? '✦' };
        requires['ai-dialogue'] ??= '^0.1.0';
      }
    }
    return {
      id,
      ...(shared ? { shared } : {}),
      label: label ?? '',
      outcome: outcome ?? '',
      minutes: minutes ?? 0,
      category: raw.category === 'Romance' ? 'Romance' : 'Social',
    };
  });

  const items: ItemDef[] = list(json.items, 'items', err).map((raw, i) => {
    const where = `items[${i}]`;
    const item: ItemDef = { id: ownId(where, raw.id), label: str(raw.label) ?? '', tags: strings(raw.tags, `${where}.tags`, err) };
    unique(where, item.id);
    if (!item.label) err(where, 'needs a label');
    if (raw.price !== undefined)
      num(raw.price, 0, 100_000) !== undefined ? (item.price = raw.price as number) : err(`${where}.price`, 'must be a number ≥ 0');
    if (raw.minutes !== undefined)
      num(raw.minutes, 1, 600) !== undefined ? (item.minutes = raw.minutes as number) : err(`${where}.minutes`, 'must be 1–600');
    if (typeof raw.description === 'string') item.description = raw.description;
    if (raw.size !== undefined)
      ['tiny', 'small', 'medium', 'large', 'bulky'].includes(raw.size as string)
        ? (item.size = raw.size as ItemDef['size'])
        : err(`${where}.size`, 'must be tiny, small, medium, large or bulky');
    if (raw.shape !== undefined) str(raw.shape) ? (item.shape = str(raw.shape)) : err(`${where}.shape`, 'must be text');
    if (raw.material !== undefined) str(raw.material) ? (item.material = str(raw.material)) : err(`${where}.material`, 'must be text');
    if (raw.liquid !== undefined) str(raw.liquid) ? (item.liquid = str(raw.liquid)) : err(`${where}.liquid`, 'must be text');
    if (raw.effects !== undefined) {
      if (!isObj(raw.effects)) err(`${where}.effects`, 'must be an object');
      else {
        const e = raw.effects;
        item.effects = {};
        if (e.stats !== undefined) {
          if (!isObj(e.stats) || Object.values(e.stats).some((v) => num(v, -100, 100) === undefined))
            err(`${where}.effects.stats`, 'must map stat ids to numbers from -100 to 100');
          else item.effects.stats = e.stats as Record<string, number>;
        }
        if (e.condition !== undefined) {
          const c = e.condition;
          if (!isObj(c) || !str(c.id) || num(c.hours, 0.1, 72) === undefined)
            err(`${where}.effects.condition`, 'must be { "id": "...", "hours": 1–72 }');
          else item.effects.condition = { id: c.id as string, hours: c.hours as number };
        }
      }
    }
    return item;
  });

  const fragility: FragilityDef[] = list(json.fragility, 'fragility', err).flatMap((raw, i) => {
    const where = `fragility[${i}]`;
    const id = str(raw.id);
    if (!id) {
      err(where, 'needs an id');
      return [];
    }
    return [
      cleanFragility({
        id,
        label: typeof raw.label === 'string' ? raw.label : undefined,
        breaksAt: typeof raw.breaksAt === 'number' ? raw.breaksAt : undefined,
        shardColor: typeof raw.shardColor === 'string' ? raw.shardColor : undefined,
        noun: typeof raw.noun === 'string' ? raw.noun : undefined,
      }),
    ];
  });

  const texts: Record<string, string[]> = {};
  if (json.texts !== undefined) {
    if (!isObj(json.texts)) err('texts', 'must map text ids to lists of lines');
    else
      for (const [k, v] of Object.entries(json.texts)) {
        if (!Array.isArray(v) || !v.length || v.some((x) => typeof x !== 'string')) err(`texts.${k}`, 'must be a non-empty list of strings');
        else texts[k] = v as string[];
      }
  }

  const rawDistrictScales: { where: string; districtId: string; traditionId: string }[] = [];
  const rawPlaceScales: { where: string; placeId: string; traditionId: string }[] = [];
  const rawPersonScales: { where: string; person: PackPerson; traditionId: string }[] = [];

  const places: Place[] = list(json.places, 'places', err).map((raw, i) => {
    const where = `places[${i}]`;
    const p: Place = {
      id: ownId(where, raw.id),
      name: str(raw.name) ?? '',
      district: str(raw.district) ?? '',
      kind: str(raw.kind) ?? 'place',
      tags: strings(raw.tags, `${where}.tags`, err),
      description: str(raw.description) ?? '',
      public: raw.public === undefined ? true : raw.public === true,
    };
    unique(where, p.id);
    if (raw.scaleTradition !== undefined) {
      const tid = str(raw.scaleTradition);
      if (!tid) err(`${where}.scaleTradition`, 'must be a scale tradition id');
      else rawPlaceScales.push({ where: `${where}.scaleTradition`, placeId: p.id, traditionId: tid });
    }
    if (!p.name) err(where, 'needs a name');
    if (!p.district) err(where, 'needs a district (one the setting has, like "oldtown")');
    if (raw.viewpoint === 'interior' || raw.viewpoint === 'exterior' || raw.viewpoint === 'mixed') p.viewpoint = raw.viewpoint;
    else if (raw.viewpoint !== undefined) err(where + '.viewpoint', 'must be interior, exterior or mixed');
    if (raw.hidden === true) p.hidden = true;
    if (raw.hours !== undefined) {
      const h = raw.hours;
      const open = isObj(h) ? time(h.open) : undefined;
      const close = isObj(h) ? time(h.close) : undefined;
      if (open === undefined || close === undefined) err(`${where}.hours`, 'must be { "open": "08:00", "close": "18:00", "days": [...] }');
      else {
        const hours: Hours = { open, close };
        if (isObj(h) && h.days !== undefined) hours.days = days(h.days, `${where}.hours.days`, err);
        p.hours = hours;
      }
    }
    if (raw.ambience !== undefined)
      p.ambience = list(raw.ambience, `${where}.ambience`, err).map((a, j) => {
        const from = time(a.from);
        const to = time(a.to);
        if (from === undefined || to === undefined || !str(a.text))
          err(`${where}.ambience[${j}]`, 'must be { "from": "HH:MM", "to": "HH:MM", "text": "..." }');
        return { from: from ?? 0, to: to ?? 0, text: str(a.text) ?? '' };
      });
    if (raw.rooms !== undefined)
      p.rooms = list(raw.rooms, `${where}.rooms`, err).map((r, j) => {
        const rid = str(r.id) ?? '';
        const rname = str(r.name) ?? '';
        const rkind = str(r.kind) ?? 'living';
        const rdesc = str(r.description) ?? '';
        if (!rid || !rname) err(`${where}.rooms[${j}]`, 'must have non-empty "id" and "name"');
        const spots = Array.isArray(r.spots)
          ? r.spots.filter(isObj).map((sp, k) => {
              const sid = str(sp.id) ?? `spot_${k}`;
              const sname = str(sp.name) ?? `Spot ${k + 1}`;
              const spPosture: 'sit' | 'stand' | 'lie' =
                sp.posture === 'sit' || sp.posture === 'stand' || sp.posture === 'lie' ? sp.posture : 'stand';
              return {
                id: sid,
                name: sname,
                posture: spPosture,
                rx: num(sp.rx, 0.1, 0.9) ?? 0.5,
                ry: num(sp.ry, 0.15, 0.82) ?? 0.5,
                ...(num(sp.capacity, 1, 6) !== undefined ? { capacity: Math.round(num(sp.capacity, 1, 6)!) } : {}),
                ...(Array.isArray(sp.tags) ? { tags: sp.tags.filter((t): t is string => typeof t === 'string') } : {}),
              };
            })
          : undefined;
        return {
          id: rid || `room_${j}`,
          name: rname || `Room ${j + 1}`,
          kind: rkind,
          description: rdesc || `${rname} inside ${p.name}.`,
          ...(num(r.level, -9, 9) ? { level: Math.round(num(r.level, -9, 9)!) } : {}),
          ...(str(r.stairs) ? { stairs: str(r.stairs) } : {}),
          ...(Array.isArray(r.tags) ? { tags: r.tags.filter((t): t is string => typeof t === 'string') } : {}),
          ...(spots?.length ? { spots } : {}),
        };
      });
    return p;
  });

  const people: PackPerson[] = list(json.people, 'people', err).map((raw, i) => {
    const where = `people[${i}]`;
    const pronouns = raw.pronouns;
    if (pronouns !== 'she' && pronouns !== 'he' && pronouns !== 'they') err(`${where}.pronouns`, 'must be "she", "he" or "they"');
    const age = num(raw.age, 18, 110);
    if (age === undefined || !Number.isInteger(age)) err(`${where}.age`, 'must be a whole number of years, 18 or older (LifeSim is adults-only)');
    const m = isObj(raw.money) ? raw.money : {};
    const person: PackPerson = {
      id: ownId(where, raw.id),
      name: str(raw.name) ?? '',
      descriptor: str(raw.descriptor) ?? '',
      pronouns: (pronouns as Pronouns) ?? 'they',
      age: age ?? 30,
      traits: strings(raw.traits, `${where}.traits`, err),
      home: str(raw.home) ?? '',
      bio: str(raw.bio) ?? '',
      facts: strings(raw.facts, `${where}.facts`, err),
      secrets: strings(raw.secrets, `${where}.secrets`, err),
      money: { income: num(m.income, 0, 1e5) ?? 350, rent: num(m.rent, 0, 1e5) ?? 150, savings: num(m.savings, 0, 1e7) ?? 500 },
      routine: list(raw.routine, `${where}.routine`, err).map((b, j) => {
        const w = `${where}.routine[${j}]`;
        const from = time(b.from);
        const to = time(b.to);
        if (from === undefined || to === undefined) err(w, '"from" and "to" must be times like "07:30"');
        if (!str(b.at)) err(w, 'needs "at": a place id');
        return {
          days: days(b.days, `${w}.days`, err),
          from: from ?? 0,
          to: to ?? 0,
          at: str(b.at) ?? '',
          doing: str(b.doing) ?? '',
          busy: b.busy === true,
          ...(str(b.act) ? { act: str(b.act) } : {}),
        };
      }),
    };
    if (raw.speciesModel !== undefined) {
      const sp = str(raw.speciesModel);
      if (!sp || !hasSpeciesEntry(sp)) err(`${where}.speciesModel`, `unknown species "${String(raw.speciesModel)}"`);
      else person.speciesModel = currentSpeciesId(sp);
    }
    if (raw.scaleTradition !== undefined) {
      const tid = str(raw.scaleTradition);
      if (!tid) err(`${where}.scaleTradition`, 'must be a scale tradition id');
      else rawPersonScales.push({ where: `${where}.scaleTradition`, person, traditionId: tid });
    }
    if (raw.characterStyle !== undefined) {
      try {
        const clean = readCharacterStyle(raw.characterStyle);
        if (clean.figure || clean.artStyle) person.characterStyle = clean;
      } catch (e) {
        err(`${where}.characterStyle`, (e as Error).message);
      }
    }
    if (raw.lost !== undefined) {
      const ago = num(raw.lost, 0, 365);
      if (ago === undefined) err(`${where}.lost`, 'must be how many days ago they turned, from 0 to 365');
      else person.lost = ago;
    }
    unique(where, person.id);
    if (!person.name) err(where, 'needs a name');
    if (!person.descriptor) err(where, 'needs a descriptor (how strangers see them: "a woman in a green apron")');
    if (!person.home) err(where, 'needs a home (a place id; hidden homes like "oldtown.homes" are fine)');
    return person;
  });

  const ties = list(json.ties, 'ties', err).map((raw, i) => {
    const t = {
      a: str(raw.a) ?? '',
      b: str(raw.b) ?? '',
      familiarity: num(raw.familiarity, 0, 100) ?? 30,
      affection: num(raw.affection, -100, 100) ?? 20,
    };
    if (!t.a || !t.b || t.a === t.b) err(`ties[${i}]`, 'needs two different people, "a" and "b"');
    return t;
  });

  const jobs: JobDef[] = list(json.jobs, 'jobs', err).map((raw, i) => {
    const where = `jobs[${i}]`;
    const job: JobDef = {
      id: ownId(where, raw.id),
      title: str(raw.title) ?? '',
      placeId: str(raw.place) ?? '',
      wagePerHour: num(raw.wage, 0, 1000) ?? 0,
      shifts: list(raw.shifts, `${where}.shifts`, err).map((s, j) => {
        const from = time(s.from);
        const to = time(s.to);
        if (from === undefined || to === undefined) err(`${where}.shifts[${j}]`, '"from" and "to" must be times like "09:00"');
        return { days: days(s.days, `${where}.shifts[${j}].days`, err), from: from ?? 0, to: to ?? 0 };
      }),
      description: str(raw.description) ?? '',
    };
    if (typeof raw.skill === 'string') job.skill = raw.skill;
    if (raw.hiring !== undefined) job.hiring = num(raw.hiring, 0, 1) ?? 0.5;
    unique(where, job.id);
    if (!job.title) err(where, 'needs a title');
    if (!job.placeId) err(where, 'needs a place');
    if (!job.wagePerHour) err(`${where}.wage`, 'must be an hourly wage above 0');
    if (!job.shifts.length) err(where, 'needs at least one shift');
    return job;
  });
  if (jobs.length) requires.work ??= '^0.1.0';

  let layout: Pack['layout'];
  if (json.layout !== undefined) {
    if (!isObj(json.layout) || json.layout.version !== 1) err('layout', 'requires version 1');
    else {
      const panels = list(json.layout.panels, 'layout.panels', err).map((p, i) => {
        const where = 'layout.panels[' + i + ']',
          key = ownId(where, p.id);
        unique(where, key);
        if (!str(p.label) || !str(p.text)) err(where, 'requires a label and text');
        return { id: key, label: str(p.label) ?? '', text: str(p.text) ?? '' };
      });
      const presets = list(json.layout.presets, 'layout.presets', err).map((p, i): LayoutPreset => {
        const where = 'layout.presets[' + i + ']',
          key = ownId(where, p.id);
        unique(where, key);
        if (!str(p.label)) err(where, 'requires a label');
        const seenPanels = new Set<string>();
        const arranged = list(p.panels, where + '.panels', err).map((raw) => {
          const panel = str(raw.id) ?? '';
          if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(panel) || seenPanels.has(panel)) err(where, 'panel IDs must be namespaced and unique');
          seenPanels.add(panel);
          for (const dim of ['width', 'height', 'x', 'y']) {
            const v = raw[dim];
            if (v !== undefined && (typeof v !== 'number' || !Number.isFinite(v) || v < (dim === 'width' || dim === 'height' ? 18 : 0) || v > 100))
              err(where, 'invalid ' + dim);
          }
          for (const k of ['floating', 'open']) if (raw[k] !== undefined && typeof raw[k] !== 'boolean') err(where, 'invalid ' + k);
          return placement(panel, raw);
        });
        const activities = p.activities;
        if (activities !== undefined && activities !== 'dock' && activities !== 'scene') err(where, 'activities must be dock or scene');
        return {
          id: key,
          label: str(p.label) ?? '',
          version: 1,
          panels: arranged,
          ...(activities === 'dock' || activities === 'scene' ? { activities } : {}),
        };
      });
      layout = { panels, presets };
    }
  }
  const boards = list(json.boards, 'boards', err).flatMap((raw, i) => {
    const where = 'boards[' + i + ']';
    const key = ownId(where + '.id', raw.id);
    unique(where, key);
    const board = parseBoard(raw, where, errors);
    return board ? [board] : [];
  });
  if (boards.length) {
    requires.activities ??= '^1.0.0';
    requires['ai-dialogue'] ??= '^0.1.0';
  }
  const scenes = list(json.scenes, 'scenes', err).flatMap((raw, i) => {
    const where = 'scenes[' + i + ']';
    unique(where, ownId(where + '.id', raw.id));
    const scene = readScene(
      raw,
      where,
      errors,
      boards.map((b) => b.id),
    );
    return scene ? [scene] : [];
  });
  if (scenes.length) requires.story ??= '^0.1.0';
  const chessSets = list(json.chessSets, 'chessSets', err).flatMap((raw, i) => {
    const where = 'chessSets[' + i + ']',
      key = ownId(where + '.id', raw.id);
    unique(where, key);
    const marks = raw.marks;
    if (
      !str(raw.title) ||
      !isObj(marks) ||
      ![...'KQRBNPkqrbnp'].every((p) => typeof marks[p] === 'string' && (marks[p] as string).trim().length > 0 && (marks[p] as string).length <= 8)
    ) {
      err(where, 'provide a title and a short mark for each white and black piece');
      return [];
    }
    return [{ id: key, title: str(raw.title)!, marks: Object.fromEntries([...'KQRBNPkqrbnp'].map((p) => [p, String(marks[p])])) }];
  });
  if (chessSets.length) requires.activities ??= '^1.0.0';
  const districts: District[] = list(json.districts, 'districts', err).map((raw, i) => {
    const where = `districts[${i}]`;
    const did = str(raw.id) ?? '';
    const dname = str(raw.name) ?? '';
    if (!did) err(`${where}.id`, 'needs a district id');
    if (!dname) err(`${where}.name`, 'needs a district name');
    const x = num(raw.x, -100, 100) ?? i * 2;
    const y = num(raw.y, -100, 100) ?? 0;
    const layout = str(raw.layout);
    const ground = str(raw.ground);
    if (raw.scaleTradition !== undefined) {
      const tid = str(raw.scaleTradition);
      if (!tid) err(`${where}.scaleTradition`, 'must be a scale tradition id');
      else rawDistrictScales.push({ where: `${where}.scaleTradition`, districtId: did, traditionId: tid });
    }
    return {
      id: did,
      name: dname,
      description: str(raw.description) ?? '',
      x,
      y,
      ...(layout ? { layout } : {}),
      ...(ground ? { ground } : {}),
    };
  });
  const lore: LoreEntry[] = list(json.lore, 'lore', err).map((raw, i) => {
    const where = `lore[${i}]`;
    const lid = ownId(where, raw.id);
    unique(where, lid);
    const title = str(raw.title) ?? '';
    const body = str(raw.body) ?? '';
    if (!title) err(`${where}.title`, 'needs a lore title');
    if (!body) err(`${where}.body`, 'needs lore body text');
    return { id: lid, title, category: str(raw.category) ?? 'Lore', body };
  });
  const looks = readPackLooks(
    list(json.bodyTypes, 'bodyTypes', err),
    list(json.faceTypes, 'faceTypes', err),
    ownId,
    err,
    list(json.chibiShapes, 'chibiShapes', err),
    list(json.characterDesigns, 'characterDesigns', err),
    list(json.scaleTraditions, 'scaleTraditions', err),
  );
  for (const [key, all] of Object.entries(looks)) all.forEach((t: { id: string }, i: number) => unique(`${key}[${i}]`, t.id));
  const validTraditions = new Set<string>([...BUILTIN_SCALE_TRADITIONS.map((t) => t.id), ...looks.scaleTraditions.map((t) => t.id)]);
  const seedDistricts: Record<string, string> = {};
  const seedBuildings: Record<string, string> = {};
  for (const entry of rawDistrictScales) {
    if (!validTraditions.has(entry.traditionId)) err(entry.where, `unknown scale tradition "${entry.traditionId}"`);
    else seedDistricts[entry.districtId] = entry.traditionId;
  }
  for (const entry of rawPlaceScales) {
    if (!validTraditions.has(entry.traditionId)) err(entry.where, `unknown scale tradition "${entry.traditionId}"`);
    else seedBuildings[entry.placeId] = entry.traditionId;
  }
  for (const entry of rawPersonScales) {
    if (!validTraditions.has(entry.traditionId)) err(entry.where, `unknown scale tradition "${entry.traditionId}"`);
    else entry.person.scaleTradition = entry.traditionId;
  }
  const scaleTraditionSeeds: ScaleTraditionsState | undefined =
    Object.keys(seedDistricts).length > 0 || Object.keys(seedBuildings).length > 0
      ? { districts: seedDistricts, buildings: seedBuildings }
      : undefined;
  const scenarios: PackScenario[] = list(json.scenarios, 'scenarios', err).map((raw, i) => {
    const where = `scenarios[${i}]`;
    const sid = ownId(where, raw.id);
    unique(where, sid);
    const label = str(raw.label) ?? '';
    const description = str(raw.description) ?? '';
    const startPlace = str(raw.startPlace) ?? places[0]?.id ?? '';
    const homePlace = str(raw.homePlace) ?? startPlace;
    if (!label) err(`${where}.label`, 'needs a scenario label');
    if (!startPlace) err(`${where}.startPlace`, 'needs a starting place id');
    const moneyVal = num(raw.startingMoney, 0, 1_000_000) ?? 500;
    const tags = strings(raw.tags, `${where}.tags`, err);
    const views = strings(raw.views, `${where}.views`, err);
    const options = Object.fromEntries(
      Object.entries((raw.options ?? {}) as Record<string, unknown>).filter((o): o is [string, SettingValue] => {
        const ok = ['string', 'number', 'boolean'].includes(typeof o[1]);
        if (!ok) err(`${where}.options.${o[0]}`, 'needs text, a number, true or false');
        return ok;
      }),
    );
    const look = readLook(raw.look, `${where}.look`, prefix, looks, err);
    return {
      id: sid,
      label,
      description,
      ...(look ? { look } : {}),
      ...(tags.length ? { tags } : {}),
      ...(views.length ? { views } : {}),
      ...(Object.keys(options).length ? { options } : {}),
      startPlace,
      homePlace,
      startingMoney: moneyVal,
      intro: str(raw.intro) ?? description,
    };
  });
  if (json.world !== undefined && typeof json.world !== 'boolean') err('world', 'must be true or false');
  // Packs from before they could say so: a life that starts, lives and has its streets in the pack itself.
  const own = (placeId: string) => places.some((p) => p.id === placeId && districts.some((d) => d.id === p.district));
  const alone = scenarios.length > 0 && scenarios.every((s) => own(s.startPlace) && own(s.homePlace));
  const world = typeof json.world === 'boolean' ? json.world : alone && !Object.keys(requires).some((k) => settings.includes(k));
  if (json.world === true && !scenarios.length) err('world', 'needs at least one scenario to begin with');
  const conflicts = strings(json.conflicts, 'conflicts', err);
  for (const c of conflicts) if (c in requires) err('conflicts', `"${c}" is also in requires`);
  const worldKit = str(json.worldKit);
  if (json.worldKit !== undefined && !(worldKit && worldKit in WORLD_KITS)) err('worldKit', `must be one of ${Object.keys(WORLD_KITS).join(', ')}`);
  let castStyle: string | undefined;
  if (json.castStyle !== undefined) {
    const cs = str(json.castStyle);
    if (!cs || cs.length > 64 || !/^[a-z0-9._-]+$/i.test(cs)) {
      err('castStyle', 'must be a valid cast style id (1-64 chars)');
    } else if (cs !== 'match-art') {
      castStyle = cs;
    }
  }
  const techAge = str(json.techAge);
  if (json.techAge !== undefined && (!techAge || !ID.test(techAge))) err('techAge', 'must be a lowercase age id like "steam" or "renaissance"');
  const techTimeline = str(json.techTimeline);
  if (json.techTimeline !== undefined && (!techTimeline || !ID.test(techTimeline)))
    err('techTimeline', 'must be a lowercase timeline id like "steampunk" or "solarpunk"');
  let techTracks: Pack['techTracks'];
  if (json.techTracks !== undefined) {
    if (!isObj(json.techTracks)) err('techTracks', 'must be an object mapping domain tracks to age ids');
    else {
      const parsed: Partial<Record<TechTrack, string>> = {};
      for (const [k, v] of Object.entries(json.techTracks)) {
        if (!(TECH_TRACKS as readonly string[]).includes(k)) err(`techTracks.${k}`, `must be one of ${TECH_TRACKS.join(', ')}`);
        else if (!str(v) || !ID.test(str(v)!)) err(`techTracks.${k}`, 'must be a lowercase age id');
        else parsed[k as TechTrack] = str(v)!;
      }
      if (Object.keys(parsed).length) techTracks = parsed;
    }
  }
  const techAges: TechAge[] = list(json.techAges, 'techAges', err).flatMap((raw, i) => {
    const where = `techAges[${i}]`;
    const aid = str(raw.id);
    const label = str(raw.label);
    const order = num(raw.order, -100, 1000);
    if (!aid || !ID.test(aid)) err(`${where}.id`, 'must be a lowercase age id');
    if (!label) err(`${where}.label`, 'is required');
    if (order === undefined) err(`${where}.order`, 'must be a number from -100 to 1000');
    if (!aid || !label || order === undefined) return [];
    return [{ id: aid, label, order, years: str(raw.years) ?? 'custom', about: str(raw.about) ?? '' }];
  });
  const techTimelines: TechTimeline[] = list(json.techTimelines, 'techTimelines', err).flatMap((raw, i) => {
    const where = `techTimelines[${i}]`;
    const tid = str(raw.id);
    const label = str(raw.label);
    if (!tid || !ID.test(tid)) err(`${where}.id`, 'must be a lowercase timeline id');
    if (!label) err(`${where}.label`, 'is required');
    const tracks: Partial<Record<TechTrack, string>> = {};
    if (raw.tracks !== undefined) {
      if (!isObj(raw.tracks)) err(`${where}.tracks`, 'must map track names to age ids');
      else
        for (const [k, v] of Object.entries(raw.tracks)) {
          if (!(TECH_TRACKS as readonly string[]).includes(k)) err(`${where}.tracks.${k}`, `must be one of ${TECH_TRACKS.join(', ')}`);
          else if (!str(v) || !ID.test(str(v)!)) err(`${where}.tracks.${k}`, 'must be a lowercase age id');
          else tracks[k as TechTrack] = str(v)!;
        }
    }
    const tags = raw.tags !== undefined ? strings(raw.tags, `${where}.tags`, err) : undefined;
    if (!tid || !label) return [];
    return [
      {
        id: tid,
        label,
        ...(str(raw.badge) ? { badge: str(raw.badge)! } : {}),
        about: str(raw.about) ?? '',
        ...(str(raw.defaultKit) ? { defaultKit: str(raw.defaultKit)! } : {}),
        ...(str(raw.defaultAge) ? { defaultAge: str(raw.defaultAge)! } : {}),
        ...(raw.magic === 'none' || raw.magic === 'low' || raw.magic === 'high' ? { magic: raw.magic } : {}),
        tracks,
        ...(tags?.length ? { tags } : {}),
      },
    ];
  });
  const making = readPackMaking(
    list(json.crafting, 'crafting', err),
    list(json.salvage, 'salvage', err),
    ownId,
    { prefix, items: new Set(items.map((i) => i.id)) },
    err,
  );
  if (making.recipes.length || making.salvage.length) requires.crafting ??= '^0.1.0';
  const factions = readPackFactions(
    list(json.factions, 'factions', err),
    ownId,
    { prefix, places: new Set(places.map((p) => p.id)), people: new Set(people.map((p) => p.id)) },
    err,
  );
  if (factions.length) requires.factions ??= '^0.1.0';
  const areas = readPackAreas(
    list(json.areas, 'areas', err),
    ownId,
    { prefix, districts: new Set(districts.map((d) => d.id)), factions: new Set(factions.map((f) => f.id)) },
    err,
  );
  if (areas.length) requires.governments ??= '^0.1.0';
  const VALID_REGION_KINDS: readonly RegionKind[] = ['planet', 'country', 'region', 'settlement'];
  const VALID_ROUTE_MODES: readonly RegionRouteMode[] = ['road', 'rail', 'water', 'air', 'trail', 'portal', 'space'];
  const rawRegionList = list(json.regions, 'regions', err);
  const declaredRegionIds = new Set(rawRegionList.map((r) => str(r.id)).filter((x): x is string => !!x));
  const regions: RegionNode[] = rawRegionList.map((raw, i): RegionNode => {
    const where = `regions[${i}]`;
    const rid = ownId(where, raw.id);
    unique(where, rid);
    const rname = str(raw.name) ?? '';
    if (!rname) err(`${where}.name`, 'is required');
    const kindRaw = str(raw.kind);
    const kind: RegionKind = VALID_REGION_KINDS.includes(kindRaw as RegionKind) ? (kindRaw as RegionKind) : 'region';
    if (!kindRaw || !VALID_REGION_KINDS.includes(kindRaw as RegionKind)) {
      err(`${where}.kind`, `must be one of ${VALID_REGION_KINDS.join(', ')}`);
    }
    const parentId = str(raw.parentId);
    if (parentId === rid) err(`${where}.parentId`, 'cannot reference itself');
    else if (parentId && parentId.startsWith(prefix) && !declaredRegionIds.has(parentId)) {
      err(`${where}.parentId`, `"${parentId}" isn't one of this pack's regions`);
    }
    const districtIds = raw.districtIds !== undefined ? strings(raw.districtIds, `${where}.districtIds`, err) : undefined;
    if (districtIds) {
      const ownDistricts = new Set(districts.map((d) => d.id));
      for (const did of districtIds) {
        if (did.startsWith(prefix) && !ownDistricts.has(did)) err(`${where}.districtIds`, `"${did}" isn't one of this pack's districts`);
      }
    }
    let coords: RegionNode['coords'];
    if (raw.coords !== undefined) {
      if (!isObj(raw.coords) || typeof raw.coords.x !== 'number' || typeof raw.coords.y !== 'number') {
        err(`${where}.coords`, 'must be { "x": number, "y": number }');
      } else {
        coords = { x: raw.coords.x, y: raw.coords.y };
      }
    }
    let governance: RegionNode['governance'];
    if (raw.governance !== undefined) {
      if (!isObj(raw.governance)) err(`${where}.governance`, 'must be an object');
      else {
        const tariffRate = raw.governance.tariffRate !== undefined ? num(raw.governance.tariffRate, 0, 0.5) : undefined;
        if (raw.governance.tariffRate !== undefined && tariffRate === undefined) {
          err(`${where}.governance.tariffRate`, 'must be a number from 0 to 0.5');
        }
        governance = {
          ...(str(raw.governance.polity) ? { polity: str(raw.governance.polity)! } : {}),
          ...(str(raw.governance.lawAreaId) ? { lawAreaId: str(raw.governance.lawAreaId)! } : {}),
          ...(tariffRate !== undefined ? { tariffRate } : {}),
        };
      }
    }
    return {
      id: rid,
      name: rname,
      kind,
      ...(parentId ? { parentId } : {}),
      ...(str(raw.groundId) ? { groundId: str(raw.groundId)! } : {}),
      ...(str(raw.currencyId) ? { currencyId: str(raw.currencyId)! } : {}),
      ...(districtIds ? { districtIds } : {}),
      ...(str(raw.worldProfile) ? { worldProfile: str(raw.worldProfile)! } : {}),
      ...(coords ? { coords } : {}),
      ...(governance ? { governance } : {}),
    };
  });
  const regionRoutes: RegionRoute[] = list(json.regionRoutes, 'regionRoutes', err).map((raw, i): RegionRoute => {
    const where = `regionRoutes[${i}]`;
    const rtid = ownId(where, raw.id);
    unique(where, rtid);
    const from = str(raw.from) ?? '';
    const to = str(raw.to) ?? '';
    if (!from) err(`${where}.from`, 'is required');
    else if (from.startsWith(prefix) && !declaredRegionIds.has(from)) err(`${where}.from`, `"${from}" isn't one of this pack's regions`);
    if (!to) err(`${where}.to`, 'is required');
    else if (to.startsWith(prefix) && !declaredRegionIds.has(to)) err(`${where}.to`, `"${to}" isn't one of this pack's regions`);
    if (from && to && from === to) err(where, '"from" and "to" must be different regions');
    const modeRaw = str(raw.mode);
    const mode: RegionRouteMode = VALID_ROUTE_MODES.includes(modeRaw as RegionRouteMode) ? (modeRaw as RegionRouteMode) : 'road';
    if (!modeRaw || !VALID_ROUTE_MODES.includes(modeRaw as RegionRouteMode)) {
      err(`${where}.mode`, `must be one of ${VALID_ROUTE_MODES.join(', ')}`);
    }
    const distanceKm = num(raw.distanceKm, 0.01, 1e9);
    if (distanceKm === undefined) err(`${where}.distanceKm`, 'must be a positive number');
    const travelMinutes = num(raw.travelMinutes, 1, 1e7);
    if (travelMinutes === undefined) err(`${where}.travelMinutes`, 'must be a positive number');
    const freightCapacity = raw.freightCapacity !== undefined ? num(raw.freightCapacity, 0, 1e7) : undefined;
    if (raw.freightCapacity !== undefined && freightCapacity === undefined) {
      err(`${where}.freightCapacity`, 'must be a number >= 0');
    }
    if (raw.active !== undefined && typeof raw.active !== 'boolean') err(`${where}.active`, 'must be true or false');
    return {
      id: rtid,
      from,
      to,
      mode,
      distanceKm: distanceKm ?? 1,
      travelMinutes: travelMinutes ?? 10,
      ...(freightCapacity !== undefined ? { freightCapacity } : {}),
      ...(typeof raw.active === 'boolean' ? { active: raw.active } : {}),
    };
  });
  const VALID_EMP_MODES: readonly JobEmploymentMode[] = ['shift', 'freelance', 'owner'];
  const VALID_PLAY_MODES: readonly WorldVerbPlayMode[] = ['hands-on', 'queued', 'managed'];
  const jobRoles: JobRoleDef[] = list(json.jobRoles, 'jobRoles', err).map((raw, i): JobRoleDef => {
    const where = `jobRoles[${i}]`;
    const roleId = ownId(where, raw.id);
    unique(where, roleId);
    const title = str(raw.title) ?? '';
    if (!title) err(`${where}.title`, 'is required');
    const wagePerHour = num(raw.wagePerHour, 0, 1e6);
    if (wagePerHour === undefined) err(`${where}.wagePerHour`, 'must be a number >= 0');
    const empRaw = Array.isArray(raw.employmentModes) ? raw.employmentModes : [];
    const employmentModes = empRaw.filter((m): m is JobEmploymentMode => typeof m === 'string' && VALID_EMP_MODES.includes(m as JobEmploymentMode));
    if (!employmentModes.length) err(`${where}.employmentModes`, `must include at least one of ${VALID_EMP_MODES.join(', ')}`);
    const playRaw = Array.isArray(raw.playModes) ? raw.playModes : ['hands-on', 'queued', 'managed'];
    const playModes = playRaw.filter((m): m is WorldVerbPlayMode => typeof m === 'string' && VALID_PLAY_MODES.includes(m as WorldVerbPlayMode));
    if (!playModes.length) err(`${where}.playModes`, `must include at least one of ${VALID_PLAY_MODES.join(', ')}`);
    const tasks: JobTaskBlock[] = list(raw.tasks, `${where}.tasks`, err).map((t, j): JobTaskBlock => {
      const tw = `${where}.tasks[${j}]`;
      const tid = str(t.id) ?? `task-${j + 1}`;
      const label = str(t.label) ?? '';
      const verbId = str(t.verbId) ?? 'cat.work';
      const minutes = num(t.minutes, 1, 1440);
      if (!label) err(`${tw}.label`, 'is required');
      if (minutes === undefined) err(`${tw}.minutes`, 'must be a positive number');
      return {
        id: tid,
        label: label || tid,
        verbId,
        minutes: Math.round(minutes ?? 30),
        ...(str(t.skillId) ? { skillId: str(t.skillId)! } : {}),
        ...(typeof t.weight === 'number' && Number.isFinite(t.weight) ? { weight: t.weight } : {}),
        ...(str(t.plantProcessId) ? { plantProcessId: str(t.plantProcessId)! } : {}),
      };
    });
    if (!tasks.length) err(`${where}.tasks`, 'must contain at least one task block');
    const freelancePay = raw.freelancePay !== undefined ? num(raw.freelancePay, 0, 1e6) : undefined;
    const ownerMarginPct = raw.ownerMarginPct !== undefined ? num(raw.ownerMarginPct, 0, 2) : undefined;
    const hireSlots = raw.hireSlots !== undefined ? num(raw.hireSlots, 1, 500) : undefined;
    return {
      id: roleId,
      title,
      ...(str(raw.description) ? { description: str(raw.description)! } : {}),
      source: 'registry',
      employmentModes: employmentModes.length ? employmentModes : ['shift'],
      playModes: playModes.length ? playModes : ['hands-on', 'queued', 'managed'],
      tasks,
      wagePerHour: wagePerHour ?? 0,
      ...(freelancePay !== undefined ? { freelancePay } : {}),
      ...(ownerMarginPct !== undefined ? { ownerMarginPct } : {}),
      ...(Array.isArray(raw.requiredTools) ? { requiredTools: raw.requiredTools.filter((x): x is string => typeof x === 'string') } : {}),
      ...(str(raw.workplaceId) ? { workplaceId: str(raw.workplaceId)! } : {}),
      ...(Array.isArray(raw.eraTags) ? { eraTags: raw.eraTags.filter((x): x is string => typeof x === 'string') } : {}),
      ...(hireSlots !== undefined ? { hireSlots: Math.round(hireSlots) } : {}),
    };
  });
  if (json.outbreak !== undefined && typeof json.outbreak !== 'boolean') err('outbreak', 'must be true or false');
  const outbreak = json.outbreak === true;
  if (people.some((p) => p.lost !== undefined) && !outbreak) err('people', '"lost" needs "outbreak": true');
  if (outbreak) requires.infection ??= '^0.1.0';
  let calendar: PackCalendar | undefined;
  if (json.calendar !== undefined) {
    if (!isObj(json.calendar) || typeof json.calendar.startYear !== 'number' || !Number.isFinite(json.calendar.startYear)) {
      err('calendar', 'must be an object with a numeric "startYear"');
    } else {
      calendar = {
        startYear: Math.round(json.calendar.startYear),
        ...(str(json.calendar.eraSuffix) ? { eraSuffix: str(json.calendar.eraSuffix)! } : {}),
        ...(str(json.calendar.label) ? { label: str(json.calendar.label)! } : {}),
      };
    }
  }
  const grounds: Ground[] = list(json.grounds, 'grounds', err).flatMap((raw, i) => {
    const where = `grounds[${i}]`;
    const gid = str(raw.id);
    const gname = str(raw.name);
    if (!gid || !ID.test(gid)) err(`${where}.id`, 'must be a lowercase ground id');
    if (!gname) err(`${where}.name`, 'is required');
    if (!gid || !gname) return [];
    const air = raw.air === 'open' || raw.air === 'kept' || raw.air === 'thin' || raw.air === 'none' ? raw.air : undefined;
    const pull = num(raw.pull, 0.05, 5);
    const size = num(raw.size, 0.1, 200_000);
    const g: Ground = {
      id: gid,
      name: gname,
      about: str(raw.about) ?? '',
      ...(str(raw.kit) ? { kit: str(raw.kit)! } : {}),
      ...(air ? { air } : {}),
      ...(Array.isArray(raw.natives) ? { natives: raw.natives.filter((x): x is string => typeof x === 'string') } : {}),
      ...(isObj(raw.land) ? { land: structuredClone(raw.land) as Ground['land'] } : {}),
      ...(raw.adrift === true ? { adrift: true } : {}),
      ...(pull !== undefined ? { pull } : {}),
      ...(isObj(raw.sky) ? { sky: structuredClone(raw.sky) as Ground['sky'] } : {}),
      ...(isObj(raw.at) && typeof raw.at.x === 'number' && typeof raw.at.y === 'number' ? { at: { x: raw.at.x, y: raw.at.y } } : {}),
      ...(isObj(raw.orbit) && typeof raw.orbit.far === 'number' && (typeof raw.orbit.around === 'string' || isObj(raw.orbit.around))
        ? { orbit: structuredClone(raw.orbit) as unknown as Ground['orbit'] }
        : {}),
      ...(size !== undefined ? { size } : {}),
      ...(isObj(raw.seen) && typeof raw.seen.color === 'string'
        ? { seen: { color: raw.seen.color, ...(typeof raw.seen.ring === 'string' ? { ring: raw.seen.ring } : {}) } }
        : {}),
    };
    return [g];
  });
  const ports: PortDef[] = list(json.ports, 'ports', err).flatMap((raw, i) => {
    const where = `ports[${i}]`;
    const pid = str(raw.id);
    const label = str(raw.label);
    const district = str(raw.district);
    const stop = str(raw.stop);
    if (!pid || !label || !district || !stop) {
      err(where, 'needs "id", "label", "district", and "stop"');
      return [];
    }
    return [{ id: pid, label, district, stop, ...(str(raw.arriving) ? { arriving: str(raw.arriving)! } : {}) }];
  });
  const ships: ShipDef[] = list(json.ships, 'ships', err).flatMap((raw, i) => {
    const where = `ships[${i}]`;
    const sid = str(raw.id);
    const passage = str(raw.passage);
    const helm = str(raw.helm);
    if (!sid || !passage || !helm) {
      err(where, 'needs "id", "passage", and "helm"');
      return [];
    }
    const speed = num(raw.speed, 0.1, 20);
    return [{ id: sid, passage, helm, ...(speed !== undefined ? { speed } : {}) }];
  });
  let magicTheme: MagicTheme | undefined;
  if (json.magicTheme !== undefined) {
    if (!isObj(json.magicTheme)) err('magicTheme', 'must be an object defining a magic theme');
    else {
      const m = json.magicTheme;
      const mid = str(m.id);
      const mlabel = str(m.label);
      const rarity = m.rarity === 'none' || m.rarity === 'rare' || m.rarity === 'common' ? m.rarity : undefined;
      if (!mid || !ID.test(mid)) err('magicTheme.id', 'must be a lowercase id');
      if (!mlabel) err('magicTheme.label', 'is required');
      if (!rarity) err('magicTheme.rarity', 'must be "none", "rare", or "common"');
      if (!isObj(m.schools)) err('magicTheme.schools', 'must map mending, warding, elements, shadow to labels');
      if (mid && mlabel && rarity && isObj(m.schools)) {
        magicTheme = {
          id: mid,
          label: mlabel,
          ...(Array.isArray(m.kits) ? { kits: m.kits.filter((x): x is string => typeof x === 'string') } : {}),
          rarity,
          energy: str(m.energy) ?? 'mana',
          craft: str(m.craft) ?? 'Magic',
          schools: {
            mending: str(m.schools.mending) ?? 'Mending',
            warding: str(m.schools.warding) ?? 'Warding',
            elements: str(m.schools.elements) ?? 'Elements',
            shadow: str(m.schools.shadow) ?? 'Shadow',
          },
          ...(isObj(m.names) ? { names: structuredClone(m.names) as MagicTheme['names'] } : {}),
          ...(Array.isArray(m.without) ? { without: m.without.filter((x): x is string => typeof x === 'string') } : {}),
          ...(isObj(m.tints) ? { tints: structuredClone(m.tints) as MagicTheme['tints'] } : {}),
        };
      }
    }
  }
  const magicLevel =
    json.magicLevel === undefined
      ? undefined
      : json.magicLevel === 'none' || json.magicLevel === 'rare' || json.magicLevel === 'common'
        ? json.magicLevel
        : (err('magicLevel', 'must be "none", "rare", or "common"'), undefined);
  let history: WorldHistoryChronicle | undefined;
  if (json.history !== undefined) {
    if (!isObj(json.history) || typeof json.history.startYear !== 'number' || typeof json.history.endYear !== 'number') {
      err('history', 'must be an object with numeric "startYear" and "endYear"');
    } else {
      history = {
        seed: typeof json.history.seed === 'number' ? json.history.seed : 1,
        startYear: Math.round(json.history.startYear),
        dropInYear: typeof json.history.dropInYear === 'number' ? Math.round(json.history.dropInYear) : Math.round(json.history.endYear),
        endYear: Math.round(json.history.endYear),
        eras: list(json.history.eras, 'history.eras', err).map((e) => ({
          id: str(e.id) ?? '',
          label: str(e.label) ?? '',
          fromYear: typeof e.fromYear === 'number' ? Math.round(e.fromYear) : 0,
          toYear: typeof e.toYear === 'number' ? Math.round(e.toYear) : 0,
          summary: str(e.summary) ?? '',
        })),
        events: list(json.history.events, 'history.events', err).map((e) => ({
          id: str(e.id) ?? '',
          year: typeof e.year === 'number' ? Math.round(e.year) : 0,
          era: str(e.era) ?? '',
          kind: str(e.kind) ?? 'event',
          title: str(e.title) ?? '',
          summary: str(e.summary) ?? '',
          ...(str(e.factionId) ? { factionId: str(e.factionId)! } : {}),
          ...(str(e.bodyId) ? { bodyId: str(e.bodyId)! } : {}),
        })),
        ruins: list(json.history.ruins, 'history.ruins', err).map((r) => ({
          id: str(r.id) ?? '',
          name: str(r.name) ?? '',
          formerFaction: str(r.formerFaction) ?? '',
          fellYear: typeof r.fellYear === 'number' ? Math.round(r.fellYear) : 0,
          bodyId: str(r.bodyId) ?? '',
          summary: str(r.summary) ?? '',
        })),
      };
    }
  }
  const catalog = readPackCatalog(json, ownId, unique, err, requires);
  // Universal WorldProfile, place bindings, living-world businesses/laws, and media studio extensions.
  let worldProfile: WorldProfileOverride | undefined;
  if (json.worldProfile !== undefined) {
    if (!json.worldProfile || typeof json.worldProfile !== 'object' || Array.isArray(json.worldProfile)) {
      err('worldProfile', 'must be an object');
    } else {
      const wp = json.worldProfile as Raw;
      worldProfile = {
        ...(str(wp.id) ? { id: str(wp.id) } : {}),
        ...(str(wp.eraFamily) ? { eraFamily: str(wp.eraFamily) as WorldProfileOverride['eraFamily'] } : {}),
        ...(str(wp.label) ? { label: str(wp.label) } : {}),
        packId: id ?? str(wp.packId),
        ...(wp.vocabulary && typeof wp.vocabulary === 'object' ? { vocabulary: wp.vocabulary as WorldProfileOverride['vocabulary'] } : {}),
        ...(wp.capabilities && typeof wp.capabilities === 'object' ? { capabilities: wp.capabilities as WorldProfileOverride['capabilities'] } : {}),
        ...(wp.atmosphere && typeof wp.atmosphere === 'object' ? { atmosphere: wp.atmosphere as WorldProfileOverride['atmosphere'] } : {}),
      };
    }
  }
  let worldBindings: WorldPlaceBindings | undefined;
  if (json.worldBindings !== undefined) {
    if (!json.worldBindings || typeof json.worldBindings !== 'object' || Array.isArray(json.worldBindings)) {
      err('worldBindings', 'must be an object mapping role names to place id arrays');
    } else {
      const wb: Record<string, string[]> = {};
      for (const [k, v] of Object.entries(json.worldBindings as Raw)) {
        if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) err(`worldBindings.${k}`, 'must be an array of place ids');
        else wb[k] = [...v] as string[];
      }
      worldBindings = wb as WorldPlaceBindings;
    }
  }
  const businesses: BusinessTemplateExtension[] = [];
  if (Array.isArray(json.businesses)) {
    json.businesses.forEach((rawB, i) => {
      const w = `businesses[${i}]`;
      if (!rawB || typeof rawB !== 'object') return err(w, 'must be an object');
      const b = rawB as Raw;
      if (b.adultOnly === true) return err(`${w}.adultOnly`, 'Base packs must remain store-friendly (adultOnly must not be true)');
      const bid = str(b.id);
      const label = str(b.label);
      if (!bid || !label) return err(w, 'needs id and label');
      businesses.push({
        id: bid,
        kind: (['shopfront', 'workshop', 'facility', 'farmstead', 'venue'].includes(String(b.kind))
          ? String(b.kind)
          : 'shopfront') as BusinessTemplateExtension['kind'],
        label,
        buyPrice: typeof b.buyPrice === 'number' && Number.isFinite(b.buyPrice) ? Math.max(50, Math.round(b.buyPrice)) : 600,
        leaseDaily: typeof b.leaseDaily === 'number' && Number.isFinite(b.leaseDaily) ? Math.max(5, Math.round(b.leaseDaily)) : 28,
        ...(Array.isArray(b.tags) ? { tags: b.tags.filter((t): t is string => typeof t === 'string') } : {}),
        ...(Array.isArray(b.defaultStockItems) ? { defaultStockItems: b.defaultStockItems.filter((t): t is string => typeof t === 'string') } : {}),
        ...(typeof b.dailyFootTraffic === 'number' ? { dailyFootTraffic: Math.max(10, Math.round(b.dailyFootTraffic)) } : {}),
        adultOnly: false,
      });
    });
  }
  const laws: CivicLawExtension[] = [];
  if (Array.isArray(json.laws)) {
    json.laws.forEach((rawL, i) => {
      const w = `laws[${i}]`;
      if (!rawL || typeof rawL !== 'object') return err(w, 'must be an object');
      const l = rawL as Raw;
      if (l.adultOnly === true) return err(`${w}.adultOnly`, 'Base packs must remain store-friendly');
      const lid = str(l.id);
      const label = str(l.label);
      if (!lid || !label || !Array.isArray(l.choices) || !l.choices.length) return err(w, 'needs id, label, and choices[]');
      const choices = l.choices
        .filter((c): c is Raw => !!c && typeof c === 'object' && !!str((c as Raw).id) && !!str((c as Raw).label))
        .map((c) => ({ id: str(c.id)!, label: str(c.label)!, says: str(c.says) ?? str(c.label)! }));
      laws.push({
        id: lid,
        label,
        about: str(l.about) ?? label,
        usual: str(l.usual) ?? choices[0]!.id,
        choices,
        adultOnly: false,
      });
    });
  }
  const mediaChannels: ExternalScreenChannel[] = [];
  if (Array.isArray(json.mediaChannels)) {
    json.mediaChannels.forEach((rawC, i) => {
      const w = `mediaChannels[${i}]`;
      if (!rawC || typeof rawC !== 'object') return err(w, 'must be an object');
      const c = rawC as Raw;
      if (c.adultOnly === true) return err(`${w}.adultOnly`, 'Base packs must remain store-friendly');
      const cid = str(c.id);
      const label = str(c.label);
      if (!cid || !label) return err(w, 'needs id and label');
      mediaChannels.push({
        id: cid,
        label,
        category: str(c.category) ?? 'Broadcast',
        accentHex: str(c.accentHex) ?? '#38bdf8',
        tagline: str(c.tagline) ?? label,
        adultOnly: false,
        ...(Array.isArray(c.frames)
          ? {
              frames: c.frames
                .filter((f): f is Raw => !!f && typeof f === 'object')
                .map((f) => ({
                  heading: str(f.heading) ?? label,
                  caption: str(f.caption) ?? '',
                  moodHex: str(f.moodHex) ?? '#0f172a',
                })),
            }
          : {}),
      });
    });
  }
  const mediaGenres: MediaGenreSpec[] = [];
  if (Array.isArray(json.mediaGenres)) {
    json.mediaGenres.forEach((rawG, i) => {
      const w = `mediaGenres[${i}]`;
      if (!rawG || typeof rawG !== 'object') return err(w, 'must be an object');
      const g = rawG as Raw;
      if (g.adultOnly === true) return err(`${w}.adultOnly`, 'Base packs must remain store-friendly');
      const gid = str(g.id);
      const label = str(g.label);
      if (!gid || !label) return err(w, 'needs id and label');
      mediaGenres.push({
        id: gid,
        label,
        baseViewers: typeof g.baseViewers === 'number' ? Math.max(10, Math.round(g.baseViewers)) : 45,
        baseTip: typeof g.baseTip === 'number' ? Math.max(5, Math.round(g.baseTip)) : 14,
        moodHex: str(g.moodHex) ?? '#1e1b4b',
        accentHex: str(g.accentHex) ?? '#38bdf8',
        adultOnly: false,
      });
    });
  }
  const movieReels: MovieReel[] = [];
  if (Array.isArray(json.movieReels)) {
    json.movieReels.forEach((rawM, i) => {
      const w = `movieReels[${i}]`;
      if (!rawM || typeof rawM !== 'object') return err(w, 'must be an object');
      const m = rawM as Raw;
      if (m.adultOnly === true) return err(`${w}.adultOnly`, 'Base packs must remain store-friendly');
      const mid = str(m.id);
      const title = str(m.title);
      if (!mid || !title) return err(w, 'needs id and title');
      const beats = Array.isArray(m.beats)
        ? m.beats
            .filter((b): b is Raw => !!b && typeof b === 'object')
            .map((b, bi) => ({
              id: str(b.id) ?? `beat:${bi + 1}`,
              heading: str(b.heading) ?? title,
              caption: str(b.caption) ?? '',
              cameraAngle: (str(b.cameraAngle) ?? 'medium') as MovieReel['beats'][number]['cameraAngle'],
              pose: str(b.pose) ?? 'stand-idle',
              moodHex: str(b.moodHex) ?? '#0f172a',
              accentHex: str(b.accentHex) ?? '#38bdf8',
              durationSec: typeof b.durationSec === 'number' ? Math.max(2, Math.min(12, b.durationSec)) : 4,
              castNames: Array.isArray(b.castNames) ? b.castNames.filter((x): x is string => typeof x === 'string') : [],
            }))
        : [];
      movieReels.push({
        id: mid,
        title,
        genreId: str(m.genreId) ?? 'cinema-talk',
        era: (str(m.era) ?? worldProfile?.eraFamily ?? 'modern') as MovieReel['era'],
        tier: m.tier === 'studio-pro' ? 'studio-pro' : 'amateur-indie',
        creatorId: str(m.creatorId) ?? id ?? 'pack',
        creatorName: str(m.creatorName) ?? name,
        castIds: [],
        rating: typeof m.rating === 'number' ? Math.max(10, Math.min(100, Math.round(m.rating))) : 78,
        boxOffice: typeof m.boxOffice === 'number' ? Math.max(0, Math.round(m.boxOffice)) : 320,
        royaltiesPerDay: typeof m.royaltiesPerDay === 'number' ? Math.max(0, Math.round(m.royaltiesPerDay)) : 12,
        releasedDay: 0,
        adultOnly: false,
        beats,
      });
    });
  }
  if (errors.length || !id) return { ok: false, errors };
  const pack: Pack = {
    id,
    name,
    version,
    description: str(json.description),
    author: str(json.author),
    requires,
    conflicts,
    world,
    ...(worldKit ? { worldKit: worldKit as WorldKitId } : {}),
    ...(castStyle ? { castStyle } : {}),
    ...(techAge ? { techAge } : {}),
    ...(techTimeline ? { techTimeline } : {}),
    ...(techTracks ? { techTracks } : {}),
    ...(techAges.length ? { techAges } : {}),
    ...(techTimelines.length ? { techTimelines } : {}),
    ...(calendar ? { calendar } : {}),
    ...(grounds.length ? { grounds } : {}),
    ...(ports.length ? { ports } : {}),
    ...(ships.length ? { ships } : {}),
    ...(magicTheme ? { magicTheme } : {}),
    ...(magicLevel ? { magicLevel } : {}),
    ...(history ? { history } : {}),
    ...(worldProfile ? { worldProfile } : {}),
    ...(worldBindings ? { worldBindings } : {}),
    ...(businesses.length ? { businesses } : {}),
    ...(laws.length ? { laws } : {}),
    ...(mediaChannels.length ? { mediaChannels } : {}),
    ...(mediaGenres.length ? { mediaGenres } : {}),
    ...(movieReels.length ? { movieReels } : {}),
    boards,
    scenes,
    chessSets,
    actions,
    ...(layout ? { layout } : {}),
    items,
    ...(fragility.length ? { fragility } : {}),
    texts,
    districts,
    lore,
    scenarios,
    places,
    people,
    ties,
    jobs,
    catalog,
    making,
    looks,
    factions,
    areas,
    ...(regions.length ? { regions } : {}),
    ...(regionRoutes.length ? { regionRoutes } : {}),
    ...(jobRoles.length ? { jobRoles } : {}),
    ...(scaleTraditionSeeds ? { scaleTraditionSeeds } : {}),
    outbreak,
  };
  return { ok: true, pack, mod: modOf(pack) };
}

function modOf(pack: Pack): ModDefinition {
  return {
    id: pack.id,
    name: pack.name,
    version: pack.version,
    description:
      pack.description ??
      `A content pack: ${[count(pack.places.length, 'place'), count(pack.people.length, 'person', 'people'), count(pack.actions.length, 'action')].join(', ')}.`,
    author: pack.author,
    requires: pack.requires,
    ...(pack.conflicts.length ? { conflicts: pack.conflicts } : {}),
    loadAfter: Object.keys(pack.requires),
    tags: pack.world
      ? [
          ...new Set([
            'pack',
            'setting',
            ...(pack.techAge ? [`age:${pack.techAge}`] : []),
            ...(pack.techTimeline && pack.techTimeline !== 'standard' ? [`timeline:${pack.techTimeline}`] : []),
            ...pack.scenarios.flatMap((s) => s.tags ?? []).filter((t) => t !== 'custom'),
          ]),
        ]
      : ['pack'],
    setup(api) {
      for (const a of pack.techAges ?? []) api.registry<TechAge>('tech-ages').add(a);
      for (const tl of pack.techTimelines ?? []) api.registry<TechTimeline>('tech-timelines').add(tl);
      if (pack.magicTheme && api.isLoaded('magic')) {
        const themes = api.registry<MagicTheme>('magic-themes');
        if (!themes.get(pack.magicTheme.id)) themes.add(pack.magicTheme);
      }
      if (api.isLoaded('spacecraft')) {
        for (const p of pack.ports ?? []) api.registry<PortDef>('ports').add(p);
        for (const sh of pack.ships ?? []) api.registry<ShipDef>('ships').add(sh);
      }
      for (const set of pack.chessSets) api.registry<ChessSet>('chess-sets').add(set);
      for (const scene of pack.scenes) registerScene(api, scene);
      for (const board of pack.boards) {
        const rules = boardFromPack(board);
        api.registry<BoardRules>('board-rules').add(rules);
        registerSharedActivity(api, board.id, () => ({ label: board.title, menuCategory: 'Games', price: 'Free', icon: board.marks[0] }), {
          label: board.title,
          minutes: board.minutes,
          visible: (c) => board.venues.some((v) => c.place.tags.includes(v)),
          available: (c) => c.game.isOpen(c.place) || 'This venue is closed.',
          start(c) {
            endTalk(c.game, 'left');
            holdFor(c.game, c.target!.id, c.place.id, board.minutes + 1);
          },
          perform(c) {
            startBoard(c.game, c.target!.id, rules);
          },
        });
      }
      for (const p of pack.layout?.panels ?? [])
        api.panel({ id: p.id, slot: SLOTS.workspace, render: () => ({ title: p.label, blocks: [{ type: 'text', text: p.text }] }) });
      for (const p of pack.layout?.presets ?? []) api.registry<LayoutPreset>('layout-presets').add(p);
      for (const action of pack.actions) {
        const shared = action.shared;
        if (shared) {
          const price = shared.price ? money(shared.price, { compact: true }) : 'Free';
          registerSharedActivity(api, action.id, () => ({ label: action.label, menuCategory: action.category, price, icon: shared.icon }), {
            label: action.label,
            minutes: action.minutes,
            visible: (c) =>
              shared.places.some((tag) => c.place.tags.includes(tag)) && (!shared.companions.length || shared.companions.includes(c.target!.id)),
            available: (c) =>
              !c.game.isOpen(c.place) ? 'This place is closed.' : c.game.stat(c.actor.id, MONEY) >= shared.price || 'You need ' + price + '.',
            start(c) {
              endTalk(c.game, 'left');
              holdFor(c.game, c.target!.id, c.place.id, action.minutes + 1);
              if (shared.price) pay(c.game, c.actor.id, -shared.price, { with: c.place.name, category: 'going out', note: action.label });
            },
            perform(c) {
              const line = fill(action.outcome, c.game.vars(c.target!.id, c.actor.id));
              c.game.narrate(line, 'scene', c.actor.location);
              c.game.remember(c.target!.id, [c.actor.id], line, { kind: action.id, salience: 3 });
            },
          });
          continue;
        }
        api.action({
          id: action.id,
          category: action.category,
          minutes: action.minutes,
          target: 'character',
          label: ({ game, target, actor }) => fill(action.label, game.vars(target!.id, actor.id)),
          perform: ({ game, target, actor }) => game.narrate(fill(action.outcome, game.vars(target!.id, actor.id)), 'scene', actor.location),
        });
      }
      for (const item of pack.items) api.item(item);
      if (pack.fragility?.length) {
        const reg = api.registry<FragilityDef>(FRAGILITY_REGISTRY);
        for (const f of pack.fragility) {
          if (!reg.get(f.id)) reg.add(f);
        }
      }
      registerPackCatalog(api, pack.catalog);
      registerPackMaking(api, pack.making);
      registerPackLooks(api, pack.looks);
      registerPackFactions(api, pack.factions);
      registerPackAreas(api, pack.areas);
      if (pack.regions?.length) {
        const reg = api.registry<RegionNode>('regions');
        for (const r of pack.regions) {
          if (!reg.get(r.id)) reg.add(r);
        }
      }
      if (pack.regionRoutes?.length) {
        const reg = api.registry<RegionRoute>('region-routes');
        for (const rt of pack.regionRoutes) {
          if (!reg.get(rt.id)) reg.add(rt);
        }
      }
      if (pack.jobRoles?.length) {
        const reg = api.registry<JobRoleDef>('job-roles');
        for (const role of pack.jobRoles) {
          if (!reg.get(role.id)) reg.add(role);
        }
      }
      for (const b of pack.businesses ?? []) registerBusinessTemplate(b);
      for (const l of pack.laws ?? []) registerCivicLawExtension(l);
      for (const ch of pack.mediaChannels ?? []) registerExternalScreenChannel(ch);
      for (const g of pack.mediaGenres ?? []) registerExternalMediaGenre(g);
      for (const m of pack.movieReels ?? []) registerExternalMovieReel(m);
      for (const entry of pack.lore) api.registry<LoreEntry>('lore').add(entry);
      for (const [id, lines] of Object.entries(pack.texts)) api.text(id, lines);
      if (pack.jobs.length) {
        const jobs = api.registry<JobDef>('jobs');
        for (const j of pack.jobs) jobs.add(j);
      }
      for (const sc of pack.scenarios) {
        const scOptions: Record<string, SettingValue> = {
          ...(pack.castStyle ? { [CAST_STYLE_OPTION_ID]: pack.castStyle } : {}),
          ...(sc.options ?? {}),
          ...(pack.magicLevel ? { 'magic.level': pack.magicLevel } : {}),
        };
        api.scenario({
          id: sc.id,
          label: sc.label,
          description: sc.description,
          tags: sc.tags ?? ['custom'],
          ...(sc.views ? { views: sc.views } : {}),
          ...(Object.keys(scOptions).length ? { options: scOptions } : {}),
          ...(sc.look ? { look: sc.look } : {}),
          setup({ game, player }) {
            if (pack.worldKit) game.emit('flag.set', { key: 'worldKit', value: pack.worldKit });
            if (pack.techAge) game.emit('flag.set', { key: 'techAge', value: pack.techAge });
            if (pack.techTimeline) game.emit('flag.set', { key: 'techTimeline', value: pack.techTimeline });
            if (pack.techTracks) game.emit('flag.set', { key: 'techTracks', value: structuredClone(pack.techTracks) });
            if (pack.calendar) game.emit('flag.set', { key: 'worldCalendar', value: structuredClone(pack.calendar) });
            if (pack.magicTheme) game.emit('flag.set', { key: 'magicTheme', value: pack.magicTheme.id });
            if (pack.history) game.emit('flag.set', { key: 'worldHistory', value: structuredClone(pack.history) });
            if (pack.worldProfile) game.emit('flag.set', { key: WORLD_PROFILE_FLAG, value: structuredClone(pack.worldProfile) as never });
            if (pack.worldBindings) game.emit('flag.set', { key: WORLD_BINDINGS_FLAG, value: structuredClone(pack.worldBindings) as never });
            if (pack.grounds?.length) {
              const map = Object.fromEntries(pack.grounds.map((g) => [g.id, structuredClone(g)]));
              game.emit('flag.set', { key: GROUNDS, value: map as never });
            }
            if (pack.outbreak) game.emit('flag.set', { key: 'outbreak', value: true });
            for (const d of pack.districts) {
              if (!game.world.districts[d.id]) game.emit('district.add', { district: structuredClone(d) });
            }
            for (const p of pack.places) {
              if (game.world.places[p.id]) continue;
              const clone = structuredClone(p);
              if (clone.id === sc.homePlace) clone.owner = 'player';
              game.emit('place.add', { place: clone });
            }
            if (pack.scaleTraditionSeeds) {
              for (const [districtId, traditionId] of Object.entries(pack.scaleTraditionSeeds.districts).sort(([a], [b]) => a.localeCompare(b))) {
                if (game.world.districts[districtId]) game.emit('world.district-tradition', { districtId, traditionId });
              }
              for (const [placeId, traditionId] of Object.entries(pack.scaleTraditionSeeds.buildings).sort(([a], [b]) => a.localeCompare(b))) {
                if (game.world.places[placeId]) game.emit('world.building-tradition', { placeId, traditionId });
              }
            }
            const startAt = game.world.places[sc.startPlace] ? sc.startPlace : (Object.keys(game.world.places)[0] ?? sc.startPlace);
            const homeAt = game.world.places[sc.homePlace] ? sc.homePlace : startAt;
            const pc: Character = {
              id: 'player',
              name: player.name,
              descriptor: 'you',
              pronouns: player.pronouns,
              age: player.age,
              isPlayer: true,
              lod: 'full',
              location: startAt,
              homeId: homeAt,
              stats: { [MONEY]: startingMoney(game, sc.startingMoney) },
              inventory: {},
              conditions: {},
              traits: (player.traits ?? []).filter((t) => game.content.traits.has(t)),
              routine: [],
              flags: {},
              bio: player.bio ?? '',
            };
            game.emit('character.add', { character: pc });
            game.emit('player.set', { id: 'player' });
            applyPlayerCustomizations(game, 'player', player);
            if (sc.intro) game.narrate(sc.intro, 'scene');
          },
        });
      }
      // A new game: once the scenario has made the player, the pack's places and people move in.
      api.on('player.set', (_ev, game) => addToWorld(game, pack));
    },
  };
}

/** Put the pack's districts, places, and people into the world (through events). Skips anything already there. */
function addToWorld(game: Game, pack: Pack): void {
  const w = game.world;
  const skipped: string[] = [];
  for (const d of pack.districts) {
    if (!w.districts[d.id]) game.emit('district.add', { district: structuredClone(d) });
  }
  for (const p of pack.places) {
    if (w.places[p.id]) continue;
    if (!w.districts[p.district]) {
      skipped.push(`place "${p.id}" is in district "${p.district}", which this world doesn't have`);
      continue;
    }
    game.emit('place.add', { place: structuredClone(p) });
  }
  if (pack.scaleTraditionSeeds) {
    const existing = w.flags[SCALE_TRADITIONS_FLAG] as Partial<ScaleTraditionsState> | undefined;
    for (const [districtId, traditionId] of Object.entries(pack.scaleTraditionSeeds.districts).sort(([a], [b]) => a.localeCompare(b))) {
      if (w.districts[districtId] && existing?.districts?.[districtId] !== traditionId) {
        game.emit('world.district-tradition', { districtId, traditionId });
      }
    }
    for (const [placeId, traditionId] of Object.entries(pack.scaleTraditionSeeds.buildings).sort(([a], [b]) => a.localeCompare(b))) {
      if (w.places[placeId] && existing?.buildings?.[placeId] !== traditionId) {
        game.emit('world.building-tradition', { placeId, traditionId });
      }
    }
  }
  for (const n of pack.people) {
    if (w.characters[n.id]) continue;
    const missing = [n.home, ...n.routine.map((b) => b.at)].find((at) => !w.places[at]);
    if (missing) {
      skipped.push(`"${n.id}" lives or goes to "${missing}", which this world doesn't have`);
      continue;
    }
    const budget: Budget = { income: n.money.income, payday: 4, rent: n.money.rent, rentDay: 0, daily: 6, mealOut: 9, mealHome: 3, outHour: 6 };
    const c: Character = {
      id: n.id,
      name: n.name,
      descriptor: n.descriptor,
      pronouns: n.pronouns,
      age: n.age,
      lod: 'abstract',
      location: n.home,
      homeId: n.home,
      stats: { [MONEY]: n.money.savings },
      inventory: {},
      conditions: {},
      traits: n.traits.filter((t) => game.content.traits.get(t)),
      routine: structuredClone(n.routine),
      flags: {
        facts: [...n.facts],
        ...(n.secrets.length ? { secrets: [...n.secrets] } : {}),
        ...(n.speciesModel ? { speciesModel: n.speciesModel, visualLook: { speciesModel: n.speciesModel } } : {}),
        ...(n.scaleTradition ? { scaleTradition: n.scaleTradition } : {}),
        ...(n.characterStyle ? { [CHARACTER_STYLE_FLAG]: { ...n.characterStyle } } : {}),
        budget: budget as never,
      },
      bio: n.bio,
    };
    c.location = routineSpot(c, w.time)?.at ?? n.home;
    if (n.lost !== undefined) Object.assign(c.flags, turnedFlags(GRAVE_FEVER, w.time - n.lost * 1440));
    game.emit('character.add', { character: c });
  }
  for (const t of pack.ties) {
    if (!w.characters[t.a] || !w.characters[t.b]) continue;
    for (const [x, y] of [
      [t.a, t.b],
      [t.b, t.a],
    ]) {
      game.relate(x!, y!, { [AXES.familiarity]: t.familiarity, [AXES.affection]: t.affection });
      game.setRelFlag(x!, y!, 'knowsName', true);
    }
  }
  // Everything that fits is in; the rest is reported (the engine records a hook's error as a runtime problem).
  if (skipped.length) throw new Error(`"${pack.name}" doesn't fit this world, skipped: ${skipped.join('; ')}.`);
}

// ---- small checkers ----

const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const num = (v: unknown, min: number, max: number): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : undefined;
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function list(v: unknown, where: string, err: (w: string, m: string) => void): Raw[] {
  if (v === undefined) return [];
  if (!Array.isArray(v)) {
    err(where, 'must be a list');
    return [];
  }
  return v.map((x, i) => {
    if (!isObj(x)) err(`${where}[${i}]`, 'must be an object');
    return isObj(x) ? x : {};
  });
}

function strings(v: unknown, where: string, err: (w: string, m: string) => void): string[] {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) {
    err(where, 'must be a list of strings');
    return [];
  }
  return v as string[];
}

/** "07:30" → minutes after midnight ("24:00" allowed as the end of a day). */
export function time(v: unknown): number | undefined {
  if (typeof v !== 'string') return undefined;
  const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim());
  if (!m) return undefined;
  const [h, min] = [Number(m[1]), Number(m[2])];
  if (h > 24 || min > 59 || (h === 24 && min > 0)) return undefined;
  return h === 24 ? hm(24) : hm(h, min);
}

/** [0, 2] or ["mon", "wed"], or "daily", "weekdays", "weekends". */
function days(v: unknown, where: string, err: (w: string, m: string) => void): number[] {
  if (v === 'daily') return [0, 1, 2, 3, 4, 5, 6];
  if (v === 'weekdays') return [0, 1, 2, 3, 4];
  if (v === 'weekends') return [5, 6];
  if (Array.isArray(v)) {
    const out = v.map((d) =>
      typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6
        ? d
        : typeof d === 'string'
          ? DAY_NAMES.indexOf(d.slice(0, 3).toLowerCase())
          : -1,
    );
    if (out.every((d) => d >= 0) && out.length) return [...new Set(out)].sort();
  }
  err(where, 'must be "daily", "weekdays", "weekends" or a list like ["mon", "wed"]');
  return [];
}
