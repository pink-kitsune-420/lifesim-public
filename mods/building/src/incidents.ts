// Unified building hazards, real-world ignition triggers, carryable firefighting tools, and era-matched
// utility-coupled fire brigades for town venues (world.places) alongside player-built Houses.
// All state lives in `world.flags.buildingIncidents` via replay-safe `building.incident` events.
// Uses deterministic `diceFor` — NEVER `game.rng`.
import { dayOf, money, owns, type Game, type Id, type ItemDef, type Json, type LoreEntry, type ModApi, type World } from '@lifesim/engine';
import { climateOf, diceFor, dryAt, gasLeakIn, groundOfDistrict, isStormy, MONEY, pay, weatherOver } from '@lifesim/mod-core-life';
import { buildingFireEnabled, buildingWearMode, extinguishHouseFire, ignitePiece } from './living';
import { housesOf, patchHouse, type House } from './house';
import { awardTradeXp } from './work';

export const BUILDING_INCIDENTS = 'buildingIncidents';

export type FireCause = 'lightning' | 'chimney-soot' | 'gas-leak' | 'electrical' | 'stove' | 'spark';
export type BrigadeStyle = 'fire-engine' | 'steam-pumper' | 'bucket-cart' | 'arcane-ward' | 'foam-rover';

export interface ActiveBrigade {
  style: BrigadeStyle;
  calledAt: number;
  arrivesAt: number;
  /** Whether town water mains / hydrants supply water on scene. */
  hydrant: boolean;
  /** Time when the brigade finishes suppression and clears the street. */
  clearsAt: number;
}

export interface BuildingIncident {
  placeId: Id;
  district: Id;
  name: string;
  /** Active fire intensity 1..100 when burning. */
  fire?: number;
  cause?: FireCause;
  startedAt?: number;
  /** Accumulated rain/leak dampness 0..100. */
  damp?: number;
  gutterBlocked?: boolean;
  /** Charred/damaged percentage 0..100 requiring repair after fire suppression or rot. */
  charred?: number;
  /** Active dispatched fire brigade on the street. */
  brigade?: ActiveBrigade;
}

export const FIRE_TOOLS: readonly ItemDef[] = [
  {
    id: 'fire-extinguisher',
    label: 'Fire extinguisher',
    price: 38,
    tags: ['from:electric', 'tool', 'fire:douse', 'sold:gear', 'sold:hardware'],
    description: 'Pressurized dry-chemical cylinder for knocking down house and shop fires fast.',
  },
  {
    id: 'water-bucket',
    label: 'Water bucket',
    price: 12,
    tags: ['tool', 'fire:douse', 'sold:gear', 'sold:groceries', 'sold:smith'],
    description: 'Heavy iron-hooped bucket for dousing embers and bucket-brigade runs.',
  },
  {
    id: 'frost-ward-vial',
    label: 'Arcane frost-ward vial',
    price: 45,
    tags: ['tool', 'fire:douse', 'magic', 'sold:gear', 'sold:pharmacy'],
    description: 'Shatters into a cloud of arcane frost that snuffs magical and timber fires alike.',
  },
  {
    id: 'halon-suppressor',
    label: 'Halon foam suppressor',
    price: 65,
    tags: ['from:digital', 'tool', 'fire:douse', 'sold:gear'],
    description: 'Compact sealed-environment foam unit for stations, domes, and pressurized habitats.',
  },
];

export const BRIGADE_LABEL: Readonly<Record<BrigadeStyle, string>> = {
  'fire-engine': 'Call fire brigade',
  'steam-pumper': 'Call steam pumper',
  'bucket-cart': 'Sound watch bell',
  'arcane-ward': 'Alert Arcane Wardens',
  'foam-rover': 'Dispatch foam unit',
};

export const BRIGADE_NAME: Readonly<Record<BrigadeStyle, string>> = {
  'fire-engine': 'Fire Engine',
  'steam-pumper': 'Steam Pumper',
  'bucket-cart': 'Bucket Brigade',
  'arcane-ward': 'Arcane Ward-Cart',
  'foam-rover': 'Foam Suppression Rig',
};

export const buildingIncidentsOf = (world: World): Record<Id, BuildingIncident> =>
  (world.flags[BUILDING_INCIDENTS] as unknown as Record<Id, BuildingIncident> | undefined) ?? {};

export function incidentAt(world: World, placeId: Id | undefined): BuildingIncident | null {
  if (!placeId) return null;
  return buildingIncidentsOf(world)[placeId] ?? null;
}

export function brigadeStyleFor(world: World, district?: Id): BrigadeStyle {
  const kit = String(groundOfDistrict(world, district)?.kit ?? world.flags.worldKit ?? '').toLowerCase();
  const age = String(world.flags.techAge ?? world.flags.era ?? '').toLowerCase();
  const timeline = String(world.flags.techTimeline ?? '').toLowerCase();
  const magic = String(world.flags.magicLevel ?? '').toLowerCase();
  const tag = `${kit} ${age} ${timeline}`;
  if (/\b(station|lunar|martian|otherworld|sci-?fi|space|future|orbit|colony|cyber|starfaring|automated)\b/.test(tag)) return 'foam-rover';
  if (/\b(fey|arcane|magic|myth|fantasy|highspire|glimmer|glade)\b/.test(tag) || magic === 'common' || magic === 'abundant') return 'arcane-ward';
  if (/\b(medieval|feudal|ancient|primitive|ruined|aldermere|shire|castle)\b/.test(tag)) return 'bucket-cart';
  if (/\b(steam|industrial|victorian|gaslight|brass|ironbridge|electric|188\d|189\d|190\d|191\d)\b/.test(tag)) return 'steam-pumper';
  return 'fire-engine';
}

export function brigadeQuote(
  game: Game,
  placeId: Id,
  district: Id,
  isPublicVenue = false,
): { style: BrigadeStyle; eta: number; fee: number; hydrant: boolean; note: string } {
  const style = brigadeStyleFor(game.world, district);
  const costOpt = game.content.worldOptions.has('building.cost') ? game.option<string>('building.cost') : 'fair';
  const costMult = costOpt === 'free' ? 0 : costOpt === 'cheap' ? 0.5 : 1;

  // Bucket brigades, arcane ward-carts, and sealed foam rovers do not depend on pressurized modern mains.
  if (style === 'bucket-cart' || style === 'arcane-ward' || style === 'foam-rover') {
    const fee = isPublicVenue ? 0 : Math.round(25 * costMult);
    const eta = style === 'foam-rover' ? 15 : 20;
    return {
      style,
      eta,
      fee,
      hydrant: true,
      note:
        style === 'arcane-ward'
          ? 'Arcane Wardens bring self-charging frost wards.'
          : style === 'foam-rover'
            ? 'Suppression rig carries pressurized halon foam.'
            : 'Volunteers bring water barrels and hand buckets.',
    };
  }

  const mainsDry = !!dryAt(game.world, placeId);
  const civic = (game.world.flags.civicStreets as Record<string, { works?: string }> | undefined)?.[district];
  const wellKept = civic?.works === 'well';
  if (mainsDry) {
    return {
      style,
      eta: 40,
      fee: isPublicVenue ? 0 : Math.round(55 * costMult),
      hydrant: false,
      note: 'Street mains are dry — brigade must haul onboard water tanks!',
    };
  }
  if (wellKept) {
    return {
      style,
      eta: 15,
      fee: isPublicVenue ? 0 : Math.round(15 * costMult),
      hydrant: true,
      note: 'Pressurized hydrants and well-kept streets speed response.',
    };
  }
  return {
    style,
    eta: 25,
    fee: isPublicVenue ? 0 : Math.round(35 * costMult),
    hydrant: true,
    note: 'Crew hooks up to the nearest street hydrant.',
  };
}

export function hasFireTool(game: Game, who: Id): { id: Id; label: string; consumable: boolean } | null {
  const c = game.world.characters[who];
  if (!c) return null;
  for (const [id, qty] of Object.entries(c.inventory ?? {})) {
    if ((qty ?? 0) <= 0) continue;
    const def = game.content.items.get(id);
    if (!def?.tags.includes('fire:douse')) continue;
    return { id, label: def.label, consumable: id === 'frost-ward-vial' };
  }
  return null;
}

function setIncident(game: Game, placeId: Id, incident: BuildingIncident | null): void {
  game.emit('building.incident', { placeId, incident });
}

function isPlayerSleepingAt(game: Game, placeId: Id): boolean {
  const p = game.world.characters[game.world.playerId];
  return !!p && p.location === placeId && p.activity?.action === 'core-life.sleep';
}

export function igniteBuilding(game: Game, placeId: Id, cause: FireCause = 'spark', initialIntensity = 42): boolean {
  if (!buildingFireEnabled(game)) return false;
  const place = game.world.places[placeId];
  if (!place || place.hidden) return false;
  if (isPlayerSleepingAt(game, placeId)) return false;
  const prev = incidentAt(game.world, placeId);
  const next: BuildingIncident = {
    ...(prev ?? { placeId, district: place.district, name: place.name }),
    fire: Math.max(prev?.fire ?? 0, Math.min(100, Math.round(initialIntensity))),
    cause,
    startedAt: prev?.startedAt ?? game.world.time,
  };
  setIncident(game, placeId, next);
  const player = game.world.characters[game.world.playerId];
  const pDist = player ? game.world.places[player.location]?.district : undefined;
  if (player && (pDist === place.district || owns(place, player.id) || player.homeId === placeId)) {
    const why =
      cause === 'lightning'
        ? 'a lightning strike'
        : cause === 'chimney-soot'
          ? 'a chimney-soot flare-up'
          : cause === 'gas-leak'
            ? 'a gas-leak ignition'
            : cause === 'electrical'
              ? 'faulty wiring'
              : cause === 'stove'
                ? 'a stove flare-up'
                : 'a stray spark';
    game.narrate(`Smoke and flame break out at ${place.name} from ${why}!`, 'bad');
    game.interrupt(`Fire at ${place.name}!`);
  }
  return true;
}

export function douseBuildingFire(game: Game, placeId: Id, who?: Id): boolean {
  const prev = incidentAt(game.world, placeId);
  if (!prev?.fire) return false;
  const tool = who ? hasFireTool(game, who) : null;
  if (who && tool?.consumable) game.give(who, tool.id, -1);

  const next: BuildingIncident = {
    ...prev,
    charred: Math.max(prev.charred ?? 0, Math.min(90, Math.round(25 + prev.fire * 0.25))),
  };
  delete next.fire;
  delete next.cause;
  delete next.startedAt;
  if (next.brigade && next.brigade.clearsAt > game.world.time + 15) {
    next.brigade = { ...next.brigade, clearsAt: game.world.time + 15 };
  }
  setIncident(game, placeId, next);

  if (who) awardTradeXp(game, who, { carpentry: 0.5 });
  const entry: LoreEntry = {
    id: `fire-rescue:${placeId}:${dayOf(game.world.time)}`,
    title: `Fire suppressed at ${prev.name}`,
    category: 'Town',
    body: `${tool ? `Using a ${tool.label.toLowerCase()}, ` : ''}flames at ${prev.name} were brought under control before total loss.`,
    t: game.world.time,
  };
  game.emit('lore.add', { entry });
  if (who && game.char(who).isPlayer) {
    game.narrate(
      `You knock down the fire at ${prev.name}${tool ? ` with your ${tool.label.toLowerCase()}` : ''}. Scorched timber still needs repair.`,
      'good',
    );
  }
  return true;
}

export function dispatchBrigadeToPlace(
  game: Game,
  placeId: Id,
  who?: Id,
): { ok: boolean; reason?: string; fee: number; eta: number; style: BrigadeStyle; hydrant: boolean } {
  const place = game.world.places[placeId];
  const prev = incidentAt(game.world, placeId);
  if (!place || !prev?.fire) return { ok: false, reason: 'No active fire here.', fee: 0, eta: 0, style: 'fire-engine', hydrant: false };
  if (prev.brigade) {
    return { ok: false, reason: 'A brigade is already on the way.', fee: 0, eta: 0, style: prev.brigade.style, hydrant: prev.brigade.hydrant };
  }
  const isPublic = place.public && (!who || !owns(place, who));
  const quote = brigadeQuote(game, placeId, place.district, isPublic);
  if (who && quote.fee > 0 && game.stat(who, MONEY) < quote.fee) {
    return {
      ok: false,
      reason: `You need ${money(quote.fee)} for the emergency fee.`,
      fee: quote.fee,
      eta: quote.eta,
      style: quote.style,
      hydrant: quote.hydrant,
    };
  }
  if (who && quote.fee > 0) {
    pay(game, who, -quote.fee, { with: BRIGADE_NAME[quote.style], category: 'housing', note: `Fire response at ${place.name}` });
  }
  const arrivesAt = game.world.time + quote.eta;
  const brigade: ActiveBrigade = {
    style: quote.style,
    calledAt: game.world.time,
    arrivesAt,
    hydrant: quote.hydrant,
    clearsAt: arrivesAt + 30,
  };
  setIncident(game, placeId, { ...prev, brigade });
  if (who && game.char(who).isPlayer) {
    game.narrate(`${BRIGADE_NAME[quote.style]} dispatched to ${place.name} (ETA ${quote.eta} min). ${quote.note}`, quote.hydrant ? 'info' : 'warn');
  }
  return { ok: true, fee: quote.fee, eta: quote.eta, style: quote.style, hydrant: quote.hydrant };
}

export function dispatchBrigadeToHouse(
  game: Game,
  houseId: Id,
  who?: Id,
): { ok: boolean; reason?: string; fee: number; eta: number; style: BrigadeStyle; hydrant: boolean } {
  const h = housesOf(game.world)[houseId];
  if (!h?.fire || !Object.keys(h.fire).length) {
    return { ok: false, reason: 'No active fire on this building.', fee: 0, eta: 0, style: 'fire-engine', hydrant: false };
  }
  if (h.brigade) {
    return { ok: false, reason: 'A brigade is already responding.', fee: 0, eta: 0, style: h.brigade.style, hydrant: h.brigade.hydrant };
  }
  const quote = brigadeQuote(game, h.place ?? h.id, h.district, false);
  if (who && quote.fee > 0 && game.stat(who, MONEY) < quote.fee) {
    return {
      ok: false,
      reason: `You need ${money(quote.fee)} for the emergency fee.`,
      fee: quote.fee,
      eta: quote.eta,
      style: quote.style,
      hydrant: quote.hydrant,
    };
  }
  if (who && quote.fee > 0) {
    pay(game, who, -quote.fee, { with: BRIGADE_NAME[quote.style], category: 'housing', note: `Fire response at ${h.name}` });
  }
  const arrivesAt = game.world.time + quote.eta;
  const brigade: ActiveBrigade = {
    style: quote.style,
    calledAt: game.world.time,
    arrivesAt,
    hydrant: quote.hydrant,
    clearsAt: arrivesAt + 30,
  };
  patchHouse(game, h.id, { brigade });
  if (who && game.char(who).isPlayer) {
    game.narrate(`${BRIGADE_NAME[quote.style]} dispatched to ${h.name} (ETA ${quote.eta} min). ${quote.note}`, quote.hydrant ? 'info' : 'warn');
  }
  return { ok: true, fee: quote.fee, eta: quote.eta, style: quote.style, hydrant: quote.hydrant };
}

export function clearBuildingGutter(game: Game, placeId: Id, who?: Id): boolean {
  const prev = incidentAt(game.world, placeId);
  if (!prev?.gutterBlocked) return false;
  const damp = prev.damp ? Math.max(0, Math.round(prev.damp * 0.5)) : 0;
  const next: BuildingIncident = { ...prev };
  delete next.gutterBlocked;
  if (damp > 0) next.damp = damp;
  else delete next.damp;
  if (!next.fire && !next.charred && !next.damp && !next.brigade) setIncident(game, placeId, null);
  else setIncident(game, placeId, next);
  if (who && game.char(who).isPlayer) {
    game.narrate(`You clear the blocked gutters at ${prev.name} so rainwater drains cleanly away.`, 'good');
  }
  return true;
}

export function repairBuildingDamage(game: Game, placeId: Id, who?: Id): boolean {
  const prev = incidentAt(game.world, placeId);
  if (!prev || (!prev.charred && (prev.damp ?? 0) < 25)) return false;
  if (who) awardTradeXp(game, who, { carpentry: 1, masonry: 0.8 });
  const next: BuildingIncident = { ...prev };
  delete next.charred;
  delete next.damp;
  if (!next.fire && !next.gutterBlocked && !next.brigade) setIncident(game, placeId, null);
  else setIncident(game, placeId, next);
  if (who && game.char(who).isPlayer) {
    game.narrate(`You patch and repaint the damaged siding and roof at ${prev.name}.`, 'good');
  }
  return true;
}

/** Tick town-building hazards, real ignition triggers, rain cooling, and brigade suppression. NEVER uses `game.rng`. */
export function stepBuildingIncidents(game: Game): void {
  const wear = buildingWearMode(game);
  const fireOn = buildingFireEnabled(game);
  const w = weatherOver(game.world);
  const wet = w?.id === 'rain' || w?.id === 'storm' || !!(w as { storm?: boolean } | undefined)?.storm;
  const stormy = isStormy(game.world);
  const scale = wear === 'realistic' ? 1.2 : wear === 'gentle' ? 0.55 : 0;
  const climate = climateOf(game.world).places;
  const dice = diceFor(game, `incidents:${Math.floor(game.world.time / 30)}`);

  // 1. Update existing town-building incidents
  for (const [placeId, inc] of Object.entries(buildingIncidentsOf(game.world))) {
    let next: BuildingIncident = { ...inc };
    let changed = false;

    if (next.fire) {
      if (next.brigade && game.world.time >= next.brigade.arrivesAt) {
        const power = next.brigade.hydrant ? 55 : 35;
        const left = next.fire - power;
        if (left <= 0) {
          next.charred = Math.max(next.charred ?? 0, 28);
          delete next.fire;
          delete next.cause;
          delete next.startedAt;
          const player = game.world.characters[game.world.playerId];
          if (player) game.narrate(`${BRIGADE_NAME[next.brigade.style]} extinguished the fire at ${next.name}!`, 'good');
        } else {
          next.fire = left;
        }
        changed = true;
      } else if (wet) {
        const left = next.fire - 18;
        if (left <= 0) {
          next.charred = Math.max(next.charred ?? 0, 22);
          delete next.fire;
          delete next.cause;
          delete next.startedAt;
        } else {
          next.fire = left;
        }
        changed = true;
      } else if (fireOn) {
        const nextFire = Math.min(100, next.fire + 8);
        const nextCharred = Math.min(90, Math.max(next.charred ?? 0, Math.round(nextFire * 0.65)));
        if (nextFire !== next.fire || nextCharred !== next.charred) {
          next.fire = nextFire;
          next.charred = nextCharred;
          changed = true;
        }
      }
    }

    if (next.brigade && !next.fire && game.world.time >= next.brigade.clearsAt) {
      delete next.brigade;
      changed = true;
    }

    if (wear !== 'off') {
      if (wet && next.gutterBlocked) {
        const d = Math.min(100, (next.damp ?? 0) + Math.round(12 * scale));
        if (d !== (next.damp ?? 0)) {
          next.damp = d;
          changed = true;
        }
      } else if (!wet && (next.damp ?? 0) > 0) {
        const d = Math.max(0, (next.damp ?? 0) - 5);
        if (d === 0) delete next.damp;
        else next.damp = d;
        changed = true;
      }
    }

    if (changed) {
      if (!next.fire && !next.gutterBlocked && !next.charred && !next.damp && !next.brigade) setIncident(game, placeId, null);
      else setIncident(game, placeId, next);
    }
  }

  // 2. Real-world ignition & weather-clog triggers on town buildings
  const places = Object.values(game.world.places).filter((p) => !p.hidden && p.public && p.kind !== 'home');
  for (const p of places) {
    if (isPlayerSleepingAt(game, p.id)) continue;
    const g = groundOfDistrict(game.world, p.district);
    if (g?.adrift || g?.air === 'none') continue;
    const cur = incidentAt(game.world, p.id);

    if (wear !== 'off' && wet && !cur?.gutterBlocked && dice.next() < 0.008 * scale) {
      setIncident(game, p.id, {
        ...(cur ?? { placeId: p.id, district: p.district, name: p.name }),
        gutterBlocked: true,
        damp: Math.max(cur?.damp ?? 0, 18),
      });
      continue;
    }

    if (!fireOn || cur?.fire) continue;
    const cl = climate[p.id];
    const hasGasLeak = !!gasLeakIn(game.world, p.district);
    const sootHazard = !!cl && (cl.soot ?? 0) >= 70 && (cl.fireUntil ?? 0) > game.world.time;
    const playerCooking =
      game.world.characters[game.world.playerId]?.location === p.id &&
      game.world.characters[game.world.playerId]?.activity?.action === 'core-life.cook';

    if (hasGasLeak && dice.next() < 0.008) {
      igniteBuilding(game, p.id, 'gas-leak', 48);
    } else if (sootHazard && dice.next() < 0.015) {
      igniteBuilding(game, p.id, 'chimney-soot', 42);
    } else if (stormy && dice.next() < 0.003) {
      igniteBuilding(game, p.id, 'lightning', 46);
    } else if (playerCooking && dice.next() < 0.006) {
      igniteBuilding(game, p.id, 'stove', 34);
    }
  }

  // 3. Also tick real ignition triggers & brigade suppression on player-built Houses
  for (const h of Object.values(housesOf(game.world)) as House[]) {
    if (h.brigade && h.fire && Object.keys(h.fire).length && game.world.time >= h.brigade.arrivesAt) {
      extinguishHouseFire(game, h.id, h.own);
      const latest = housesOf(game.world)[h.id];
      if (latest?.brigade) patchHouse(game, h.id, { brigade: { ...latest.brigade, clearsAt: game.world.time + 15 } });
      continue;
    }
    if (h.brigade && (!h.fire || !Object.keys(h.fire).length) && game.world.time >= h.brigade.clearsAt) {
      patchHouse(game, h.id, {}, ['brigade']);
    }
    if (!fireOn || (h.fire && Object.keys(h.fire).length)) continue;
    if (h.place && isPlayerSleepingAt(game, h.place)) continue;
    if (h.tradeFaults?.electrical && dice.next() < 0.012) {
      ignitePiece(game, h.id, undefined, 'faulty wiring');
    } else if (h.place && (climate[h.place]?.soot ?? 0) >= 70 && (climate[h.place]?.fireUntil ?? 0) > game.world.time && dice.next() < 0.015) {
      ignitePiece(game, h.id, undefined, 'a chimney-soot flare-up');
    } else if (gasLeakIn(game.world, h.district) && dice.next() < 0.006) {
      ignitePiece(game, h.id, undefined, 'a gas-leak ignition');
    } else if (stormy && dice.next() < 0.002) {
      ignitePiece(game, h.id, undefined, 'a lightning strike');
    }
  }
}

export function registerBuildingIncidents(api: ModApi): void {
  for (const item of FIRE_TOOLS) api.item(item);

  api.event<{ placeId: Id; incident: BuildingIncident | null }>({
    id: 'building.incident',
    noise: true,
    reduce(world, d) {
      const prev = { ...buildingIncidentsOf(world) };
      if (d.incident) prev[d.placeId] = structuredClone(d.incident);
      else delete prev[d.placeId];
      world.flags[BUILDING_INCIDENTS] = prev as unknown as Json;
    },
    describe: (d) => (d.incident?.fire ? `Fire at ${d.incident.name}` : d.incident?.gutterBlocked ? `Blocked gutters at ${d.incident.name}` : null),
  });

  api.action({
    id: 'building.douse-town-fire',
    label: 'Douse fire',
    category: 'Building',
    primary: true,
    minutes: 15,
    visible: (ctx) => !!ctx.actor.isPlayer && !!incidentAt(ctx.game.world, ctx.place.id)?.fire,
    perform(ctx) {
      douseBuildingFire(ctx.game, ctx.place.id, ctx.actor.id);
    },
  });

  api.action({
    id: 'building.call-town-brigade',
    label: 'Call fire brigade',
    category: 'Building',
    minutes: 5,
    visible: (ctx) => {
      if (!ctx.actor.isPlayer) return false;
      const inc = incidentAt(ctx.game.world, ctx.place.id);
      return !!inc?.fire && !inc.brigade;
    },
    variants: (ctx) => {
      const q = brigadeQuote(ctx.game, ctx.place.id, ctx.place.district, ctx.place.public && !owns(ctx.place, ctx.actor.id));
      return [
        {
          key: q.style,
          label: `${BRIGADE_LABEL[q.style]}${q.fee > 0 ? ` (${money(q.fee)})` : ' (civic)'}`,
          description: `ETA ${q.eta} min. ${q.note}`,
        },
      ];
    },
    available(ctx) {
      const q = brigadeQuote(ctx.game, ctx.place.id, ctx.place.district, ctx.place.public && !owns(ctx.place, ctx.actor.id));
      return ctx.game.stat(ctx.actor.id, MONEY) >= q.fee ? true : `You need ${money(q.fee)} for the emergency fee.`;
    },
    perform(ctx) {
      dispatchBrigadeToPlace(ctx.game, ctx.place.id, ctx.actor.id);
    },
  });

  api.action({
    id: 'building.clear-town-gutter',
    label: 'Clear blocked gutters',
    category: 'Building',
    minutes: 20,
    visible: (ctx) => !!ctx.actor.isPlayer && !!incidentAt(ctx.game.world, ctx.place.id)?.gutterBlocked,
    perform(ctx) {
      clearBuildingGutter(ctx.game, ctx.place.id, ctx.actor.id);
    },
  });

  api.action({
    id: 'building.repair-town-damage',
    label: 'Repair building damage',
    category: 'Building',
    minutes: 30,
    visible: (ctx) => {
      if (!ctx.actor.isPlayer) return false;
      const inc = incidentAt(ctx.game.world, ctx.place.id);
      return !!inc && ((inc.charred ?? 0) > 0 || (inc.damp ?? 0) >= 25);
    },
    perform(ctx) {
      repairBuildingDamage(ctx.game, ctx.place.id, ctx.actor.id);
    },
  });
}
