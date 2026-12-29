// Shared helpers for the compact era & alternate-history game packs in `mods/eras`.
// Every world mutation flows through `game.emit()` so replay and save/load remain exact.
import type { JailDef } from '@lifesim/mod-jail';
import {
  hm,
  type Character,
  type CurrencyDef,
  type District,
  type ItemDef,
  type ModApi,
  type Place,
  type Pronouns,
  type RoutineBlock,
  type ShopDef,
} from '@lifesim/engine';
import {
  appearanceDescriptor,
  applyBackground,
  applyPlayerCustomizations,
  GROUNDS,
  MONEY,
  NEEDS,
  pickTraits,
  routineSpot,
  WORLD_PROFILE_FLAG,
  type BackgroundDef,
  type Budget,
  type Ground,
  type VoiceSheet,
  type WorldProfileOverride,
} from '@lifesim/mod-core-life';
import { AXES, initialAgendas, type WantDef } from '@lifesim/mod-social';
import type { JobDef, PayrollRule } from '@lifesim/mod-work';

export interface EraResident {
  id: string;
  name: string;
  descriptor: string;
  pronouns: Pronouns;
  age: number;
  traits: string[];
  home: string;
  bio: string;
  facts: string[];
  money: { income: number; rent: number; savings: number };
  routine: RoutineBlock[];
}

export interface EraPackBootstrap {
  prefix: string;
  startHour: number;
  worldKit?: string;
  techAge: string;
  techTimeline?: string;
  techTracks?: Record<string, string>;
  districts: readonly District[];
  places: readonly Place[];
  home: string;
  startMoney: number;
  startingInventory: Record<string, number>;
  startingSkills?: Record<string, number>;
  residents: readonly EraResident[];
  ties: readonly (readonly [string, string, number, number])[];
  wants: readonly WantDef[];
  currency: CurrencyDef;
  items: readonly ItemDef[];
  jobs: readonly JobDef[];
  voices: readonly VoiceSheet[];
  backgrounds: readonly BackgroundDef[];
  shops: readonly ShopDef[];
  skills?: readonly { id: string; label: string }[];
  intro: string;
  memory: string;
  hasPhone?: boolean;
  /** Optional magic configuration (`magicTheme` id and `magicLevel` default). */
  magicTheme?: string;
  magicLevel?: 'none' | 'rare' | 'common';
  /** Optional multi-body walkable celestial grounds / realms. */
  grounds?: readonly Ground[];
  /** Optional landing ports registered only when `api.isLoaded('spacecraft')`. */
  ports?: readonly { id: string; label: string; district: string; stop: string; arriving?: string }[];
  /** Optional spell teachers / books registered only when `api.isLoaded('magic')`. */
  spellTeachers?: readonly { id: string; who?: string; place?: string; label?: string; spells: readonly string[]; fee: number; says?: string }[];
  /** Optional explicit WorldProfile override (palette, screen style, soundscape, vocabulary). */
  worldProfile?: WorldProfileOverride;
  /** How people answer for things here, registered only when `api.isLoaded('jail')`. Without it: whatever suits the age. */
  jail?: JailDef;
  /** Gas network registered only when `api.isLoaded('power')`. */
  gasNet?: {
    id: string;
    name: string;
    districts: string[];
    source: { kind: 'gasworks' | 'regulator'; name: string; at?: string; far?: number };
  };
}

export const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
export const WEEKDAYS = [0, 1, 2, 3, 4];

export function makeEraResident(r: EraResident, t: number): Character {
  const budget: Budget = {
    income: r.money.income,
    payday: 4,
    rent: r.money.rent,
    rentDay: 0,
    daily: 4,
    mealOut: 6,
    mealHome: 2,
    outHour: 6,
  };
  const c: Character = {
    id: r.id,
    name: r.name,
    descriptor: r.descriptor,
    pronouns: r.pronouns,
    age: r.age,
    lod: 'abstract',
    location: r.home,
    homeId: r.home,
    stats: { [MONEY]: r.money.savings },
    inventory: {},
    conditions: {},
    traits: r.traits,
    routine: r.routine,
    flags: { facts: r.facts, budget: budget as never },
    bio: r.bio,
  };
  c.location = routineSpot(c, t)?.at ?? r.home;
  return c;
}

export function registerEraCore(api: ModApi, spec: EraPackBootstrap): void {
  if (spec.jail && api.isLoaded('jail')) api.registry<JailDef>('jails').add(spec.jail);
  if (spec.gasNet && api.isLoaded('power')) {
    api
      .registry<{
        id: string;
        name: string;
        districts: string[];
        source: { kind: 'gasworks' | 'regulator'; name: string; at?: string; far?: number };
      }>('gas-nets')
      .add(spec.gasNet);
  }
  if (spec.ports?.length && api.isLoaded('spacecraft')) {
    const portReg = api.registry<{ id: string; label: string; district: string; stop: string; arriving?: string }>('ports');
    for (const p of spec.ports) portReg.add(structuredClone(p));
  }
  if (spec.spellTeachers?.length && api.isLoaded('magic')) {
    const teachReg = api.registry<{
      id: string;
      who?: string;
      place?: string;
      label?: string;
      spells: readonly string[];
      fee: number;
      says?: string;
    }>('spell-teachers');
    for (const t of spec.spellTeachers) teachReg.add(structuredClone(t));
  }
  for (const s of spec.skills ?? []) {
    api.stat({ id: s.id, label: s.label, kind: 'skill', skill: { category: 'Professional' }, min: 0, max: 100, initial: 0, format: 'level' });
  }
  api.registry<CurrencyDef>('currencies').add(spec.currency);
  for (const item of spec.items) api.item(item);
  const voiceReg = api.registry<VoiceSheet>('voices');
  for (const v of spec.voices) voiceReg.add(v);
  api.registry<PayrollRule>('payroll').add({ id: 'weekly', weekday: 4, hour: 17, allowance: 100, rate: 0.08 });
  const jobReg = api.registry<JobDef>('jobs');
  for (const j of spec.jobs) jobReg.add(j);
  const wantReg = api.registry<WantDef>('agendas');
  for (const w of spec.wants) wantReg.add(w);
  const bgReg = api.registry<BackgroundDef>('backgrounds');
  for (const bg of spec.backgrounds) bgReg.add(bg);
  const shopReg = api.registry<ShopDef>('shops');
  for (const sh of spec.shops) shopReg.add(sh);
}

export function setupEraWorld(spec: EraPackBootstrap) {
  return ({ game, player }: Parameters<Parameters<ModApi['scenario']>[0]['setup']>[0]) => {
    const t0 = hm(spec.startHour);
    game.emit('time.advance', { to: t0 });
    if (spec.worldKit) game.emit('flag.set', { key: 'worldKit', value: spec.worldKit });
    if (spec.worldProfile) game.emit('flag.set', { key: WORLD_PROFILE_FLAG, value: structuredClone(spec.worldProfile) as never });
    game.emit('flag.set', { key: 'techAge', value: spec.techAge });
    if (spec.techTimeline) game.emit('flag.set', { key: 'techTimeline', value: spec.techTimeline });
    if (spec.techTracks) game.emit('flag.set', { key: 'techTracks', value: structuredClone(spec.techTracks) });
    if (spec.magicTheme) game.emit('flag.set', { key: 'magicTheme', value: spec.magicTheme });
    if (spec.magicLevel) game.emit('flag.set', { key: 'magicLevel', value: spec.magicLevel });
    if (spec.grounds?.length) {
      game.emit('flag.set', { key: GROUNDS, value: Object.fromEntries(spec.grounds.map((g) => [g.id, structuredClone(g)])) as never });
    }
    for (const d of spec.districts) game.emit('district.add', { district: structuredClone(d) });
    for (const p of spec.places) game.emit('place.add', { place: structuredClone(p) });

    const me: Character = {
      id: 'player',
      name: player.name,
      descriptor: player.appearance ? appearanceDescriptor(player.appearance) : 'you',
      pronouns: player.pronouns,
      age: player.age,
      isPlayer: true,
      lod: 'full',
      location: spec.home,
      homeId: spec.home,
      stats: {
        ...Object.fromEntries(NEEDS.map((n) => [n.id, 74])),
        [MONEY]: spec.startMoney,
        'skill.cooking': 12,
        'skill.fitness': 18,
        'skill.charisma': 10,
        ...(spec.startingSkills ?? {}),
      },
      inventory: { ...spec.startingInventory },
      conditions: {},
      traits: pickTraits(game, player.traits, 3, !!player.sandbox),
      flags: player.appearance ? { appearance: { ...player.appearance } } : {},
    };
    game.emit('character.add', { character: me });
    game.emit('player.set', { id: me.id });
    for (const r of spec.residents) game.emit('character.add', { character: makeEraResident(r, t0) });
    for (const [a, b, fam, aff] of spec.ties) {
      for (const [x, y] of [
        [a, b],
        [b, a],
      ] as const) {
        game.relate(x, y, { [AXES.familiarity]: fam, [AXES.affection]: aff });
        game.setRelFlag(x, y, 'knowsName', true);
        if (spec.hasPhone) game.setRelFlag(x, y, 'hasNumber', true);
      }
    }
    game.emit('agenda.init', { agendas: initialAgendas([...spec.wants]) });
    const bg = applyBackground(game, me.id, player.background, spec.startMoney);
    applyPlayerCustomizations(game, me.id, player);
    game.remember(me.id, [], spec.memory, { kind: 'life', salience: 7 });
    game.narrate(spec.intro, 'scene');
    if (bg?.intro) game.narrate(bg.intro, 'scene');
  };
}
