// Pressurized surface rovers & arcane ley-carriages for off-world exploration and realm crossings.
// Self-contained (zero dependency on `mods/transport`) and entirely event-sourced for exact replay & multiplayer safety.
import { money, type Game, type Id, type ModApi, type World } from '@lifesim/engine';
import { groundAt, groundsOf, MONEY, pay, round5, type AirSupply, type Ground, type TravelMode } from '@lifesim/mod-core-life';
import { builtSpaceSitesOf } from './ports';
import { isMagicSpaceEnabled, missionOf } from './rockets';

export type RoverKind = 'surface-rover' | 'ley-carriage';

export const SURFACE_ROVERS = 'surfaceRovers';

export interface RoverDef {
  id: RoverKind;
  label: string;
  about: string;
  arcane?: boolean;
  deployFee: number;
  buyPrice: number;
  capacity: number;
  speedKmh: number;
  minutesPerKm: number;
  w: number;
  d: number;
  h: number;
}

export interface SurfaceRover {
  uid: Id;
  kind: RoverKind;
  own: Id;
  groundId: Id;
  at: Id;
  spot?: { x: number; z: number; yaw: number };
  rider?: Id;
  charge: number;
  deployedAt: number;
  owned?: boolean;
}

export const ROVER_DEFS: Record<RoverKind, RoverDef> = {
  'surface-rover': {
    id: 'surface-rover',
    label: 'Pressurized Surface Rover',
    about: 'Six-wheeled exploration rover with sealed cabin air, roof solar array, headlights, and rear sample rack.',
    deployFee: 120,
    buyPrice: 420,
    capacity: 24,
    speedKmh: 28,
    minutesPerKm: 2.4,
    w: 2.4,
    d: 4.8,
    h: 3.6,
  },
  'ley-carriage': {
    id: 'ley-carriage',
    label: 'Arcane Ley-Carriage',
    about: 'Carved brass-and-timber carriage buoyed by crystal air-ward rings, a rune lantern, and specimen panniers.',
    arcane: true,
    deployFee: 90,
    buyPrice: 320,
    capacity: 20,
    speedKmh: 30,
    minutesPerKm: 2.2,
    w: 2.2,
    d: 4.2,
    h: 2.8,
  },
};

export const roversOf = (world: World): Record<Id, SurfaceRover> =>
  (world.flags[SURFACE_ROVERS] as unknown as Record<Id, SurfaceRover> | undefined) ?? {};

export const roverContainerId = (uid: Id): Id => `rover:${uid}`;

export const roversOnGround = (world: World, groundId: Id | null, own?: Id): SurfaceRover[] =>
  Object.values(roversOf(world)).filter((r) => (!groundId || r.groundId === groundId) && (!own || r.own === own));

export const ridingRover = (world: World, who: Id): SurfaceRover | null => Object.values(roversOf(world)).find((r) => r.rider === who) ?? null;

export function roverKindForGround(game: Game, ground: Ground | null): RoverKind {
  if (!ground) return 'surface-rover';
  if (ground.kit === 'fey') return 'ley-carriage';
  if (ground.kit === 'lunar' && ground.land?.grows === 'crystals') return 'ley-carriage';
  if (isMagicSpaceEnabled(game) && ground.land?.grows === 'crystals') return 'ley-carriage';
  return 'surface-rover';
}

function hasPadOrDomeOnGround(game: Game, groundId: Id): boolean {
  for (const s of Object.values(builtSpaceSitesOf(game.world))) {
    if (
      game.world.districts[s.district]?.ground === groundId &&
      (s.kind === 'launch-pad' || s.kind === 'habitat-dome' || s.kind === 'realm-portal')
    ) {
      return true;
    }
  }
  return Object.values(game.world.places).some(
    (p) =>
      game.world.districts[p.district]?.ground === groundId &&
      (p.tags.includes('launch-site') || p.tags.includes('pressurized') || p.tags.includes('realm-portal')),
  );
}

export function ownsRoverKind(world: World, who: Id, kind: RoverKind): boolean {
  return Object.values(roversOf(world)).some((r) => r.own === who && r.kind === kind && !!r.owned);
}

export function roverDeployFee(game: Game, ground: Ground | null, kind: RoverKind, who: Id): number {
  const def = ROVER_DEFS[kind];
  if (ownsRoverKind(game.world, who, kind)) return 0;
  if (ground) {
    const m = missionOf(game.world);
    if (m && m.phase === 'landed' && m.targetGround === ground.id) {
      if (kind === 'surface-rover' && (m.vehicleId === 'lunar-lander' || m.vehicleId === 'deep-cruiser')) return 0;
      if (kind === 'ley-carriage' && m.vehicleId === 'aether-vessel') return 0;
    }
  }
  const here = game.world.places[game.world.characters[who]?.location ?? ''];
  if (kind === 'ley-carriage' && here?.tags.includes('realm-portal')) return 0;
  const discount = ground && hasPadOrDomeOnGround(game, ground.id) ? 0.7 : 1;
  return Math.round(def.deployFee * discount);
}

export function deployRoverOnGround(game: Game, who: Id, ground: Ground, kind: RoverKind, owned = false): SurfaceRover {
  const placeId = game.char(who).location;
  const uid = `rv-${game.world.time}-${kind}-${ground.id}-${Object.keys(roversOf(game.world)).length + 1}`;
  const rover: SurfaceRover = {
    uid,
    kind,
    own: who,
    groundId: ground.id,
    at: placeId,
    charge: 100,
    deployedAt: game.world.time,
    ...(owned || ownsRoverKind(game.world, who, kind) ? { owned: true } : {}),
  };
  game.emit('spacecraft.rover-set', { rover });
  return rover;
}

export function takeRover(game: Game, who: Id, uid: Id): void {
  const cur = roversOf(game.world)[uid];
  if (!cur) return;
  const { spot: _left, ...rest } = cur;
  game.emit('spacecraft.rover-set', {
    rover: { ...rest, rider: who, at: game.char(who).location },
  });
}

export function parkRover(game: Game, who: Id, spot?: { x: number; z: number; yaw: number }, at?: Id): void {
  const cur = ridingRover(game.world, who);
  if (!cur) return;
  const { rider: _done, spot: _oldSpot, ...rest } = cur;
  game.emit('spacecraft.rover-set', {
    rover: {
      ...rest,
      at: at ?? game.char(who).location,
      ...(spot ? { spot } : {}),
    },
  });
}

/** It stands somewhere else now, though nobody drove it there. */
export function moveRover(game: Game, uid: Id, spot: { x: number; z: number; yaw: number }, at?: Id): void {
  const cur = roversOf(game.world)[uid];
  if (cur && !cur.rider) game.emit('spacecraft.rover-set', { rover: { ...cur, ...(at ? { at } : {}), spot } });
}

export function drainRoverCharge(game: Game, uid: Id, amount: number): void {
  const cur = roversOf(game.world)[uid];
  if (!cur || amount <= 0) return;
  const next = Math.max(0, Math.min(100, Math.round(cur.charge - amount)));
  if (next === cur.charge) return;
  game.emit('spacecraft.rover-set', { rover: { ...cur, charge: next } });
}

export function tickRoverCharge(game: Game): void {
  for (const r of Object.values(roversOf(game.world))) {
    if (r.charge >= 100 || r.rider) continue;
    const place = game.world.places[r.at];
    const ground = groundsOf(game.world)[r.groundId];
    const atBase =
      !!place?.tags.includes('launch-site') ||
      !!place?.tags.includes('pressurized') ||
      !!place?.tags.includes('realm-portal') ||
      ground?.kit === 'fey';
    const gain = atBase ? 25 : 15;
    const next = Math.min(100, r.charge + gain);
    if (next !== r.charge) game.emit('spacecraft.rover-set', { rover: { ...r, charge: next } });
  }
}

export function canDeployRoverHere(game: Game, placeId: Id): Ground | null {
  const g = groundAt(game.world, placeId);
  if (!g || g.adrift || g.id === 'open-space') return null;
  const place = game.world.places[placeId];
  const offWorld = g.id !== 'earth';
  const hasSite = !!place && (place.tags.includes('launch-site') || place.tags.includes('realm-portal') || place.tags.includes('pressurized'));
  if (offWorld || hasSite || g.kit === 'lunar' || g.kit === 'martian' || g.kit === 'fey' || g.kit === 'otherworld') {
    return g;
  }
  return null;
}

export function registerRovers(api: ModApi): void {
  api.event<{ rover: SurfaceRover }>({
    id: 'spacecraft.rover-set',
    reduce(world, d) {
      world.flags[SURFACE_ROVERS] = { ...roversOf(world), [d.rover.uid]: structuredClone(d.rover) } as never;
    },
  });
  api.event<{ uid: Id }>({
    id: 'spacecraft.rover-remove',
    reduce(world, d) {
      const next = { ...roversOf(world) };
      delete next[d.uid];
      world.flags[SURFACE_ROVERS] = next as never;
    },
  });

  api.registry<AirSupply>('air-supplies').add({
    id: 'rover-cabin',
    label: 'Pressurized rover cabin',
    copes: 'none',
    has: (game, who) => !!ridingRover(game.world, who),
  });

  const modes = api.registry<TravelMode>('travel-modes');
  for (const def of Object.values(ROVER_DEFS)) {
    modes.add({
      id: def.id,
      label: def.arcane ? 'Ley-Carriage' : 'Surface Rover',
      verb: def.arcane ? 'Glide' : 'Drive rover',
      order: def.arcane ? 52 : 51,
      exposed: false,
      minutes: (km) => round5(Math.max(5, km * def.minutesPerKm + 2)),
      available(game, who, from) {
        const g = groundAt(game.world, from.id);
        if (!g) return false;
        const found = roversOnGround(game.world, g.id, who).find((r) => r.kind === def.id);
        if (!found) return false;
        if (found.charge <= 5) return `${def.label} needs a short solar or pad recharge (${found.charge}%).`;
        return true;
      },
      arrive(game, who, from, to, km) {
        const g = groundAt(game.world, from.id);
        const found = g ? roversOnGround(game.world, g.id, who).find((r) => r.kind === def.id) : undefined;
        if (!found) return;
        const drain = Math.min(8, Math.max(1, Math.round(km * 1.5)));
        const { spot: _old, rider: _r, ...rest } = found;
        game.emit('spacecraft.rover-set', {
          rover: { ...rest, at: to.id, charge: Math.max(0, found.charge - drain) },
        });
      },
    });
  }

  api.action({
    id: 'spacecraft.deploy-rover',
    label: 'Deploy surface rover',
    category: 'Travel',
    description: 'Unpack a pressurized Surface Rover (or Arcane Ley-Carriage on crystal/fey grounds) for surface exploration.',
    visible: (ctx) => !!ctx.actor.isPlayer && !!canDeployRoverHere(ctx.game, ctx.place.id),
    variants(ctx) {
      const g = canDeployRoverHere(ctx.game, ctx.place.id);
      if (!g) return [];
      const kind = roverKindForGround(ctx.game, g);
      const def = ROVER_DEFS[kind];
      const fee = roverDeployFee(ctx.game, g, kind, ctx.actor.id);
      return [
        {
          key: kind,
          label: kind === 'ley-carriage' ? `Summon ${def.label}` : `Deploy ${def.label}`,
          description: fee === 0 ? `${def.about} Ready in bay (free).` : `${def.about} Requisition fee: ${money(fee)}.`,
        },
      ];
    },
    available(ctx) {
      const g = canDeployRoverHere(ctx.game, ctx.place.id);
      if (!g) return 'Cannot deploy a rover here.';
      const existing = roversOnGround(ctx.game.world, g.id, ctx.actor.id);
      if (existing.length > 0) return 'Already deployed on this ground.';
      const kind = (ctx.variant?.key as RoverKind | undefined) ?? roverKindForGround(ctx.game, g);
      const fee = roverDeployFee(ctx.game, g, kind, ctx.actor.id);
      return ctx.game.stat(ctx.actor.id, MONEY) >= fee ? true : `Needs ${money(fee)} to deploy ${ROVER_DEFS[kind].label}.`;
    },
    minutes: 15,
    perform(ctx) {
      const g = canDeployRoverHere(ctx.game, ctx.place.id);
      if (!g) return;
      const kind = (ctx.variant?.key as RoverKind | undefined) ?? roverKindForGround(ctx.game, g);
      const def = ROVER_DEFS[kind];
      const fee = roverDeployFee(ctx.game, g, kind, ctx.actor.id);
      if (fee > 0) {
        pay(ctx.game, ctx.actor.id, -fee, { with: 'Outpost Logistics', category: 'transport', note: `Deploy ${def.label}` });
      }
      deployRoverOnGround(ctx.game, ctx.actor.id, g, kind);
      ctx.game.narrate(
        kind === 'ley-carriage'
          ? `${def.label} shimmers onto ${g.name}, air-ward lantern steady and panniers ready.`
          : `${def.label} rolls clear of the pad on ${g.name}. Cabin seals lock at 1 atm; solar array unfolds.`,
        'good',
      );
    },
  });

  api.action({
    id: 'spacecraft.buy-rover',
    label: 'Purchase personal rover',
    category: 'Travel',
    description: 'Own a Surface Rover or Ley-Carriage outright so future off-world deployments cost nothing.',
    visible(ctx) {
      if (!ctx.actor.isPlayer) return false;
      const g = groundAt(ctx.world, ctx.place.id);
      const nearSite =
        ctx.place.tags.includes('launch-site') || ctx.place.tags.includes('realm-portal') || Object.keys(groundsOf(ctx.world)).length > 1;
      return !!g && nearSite && !g.adrift;
    },
    variants(ctx) {
      const magic = isMagicSpaceEnabled(ctx.game);
      return Object.values(ROVER_DEFS)
        .filter((d) => !d.arcane || magic)
        .map((d) => ({
          key: d.id,
          label: `Buy ${d.label}`,
          description: `${d.about} ${money(d.buyPrice)} (free deployments afterwards).`,
        }));
    },
    available(ctx) {
      const kind = ctx.variant?.key as RoverKind | undefined;
      if (!kind || !ROVER_DEFS[kind]) return 'Pick a vehicle.';
      if (ownsRoverKind(ctx.game.world, ctx.actor.id, kind)) return `You already own a ${ROVER_DEFS[kind].label}.`;
      const price = ROVER_DEFS[kind].buyPrice;
      return ctx.game.stat(ctx.actor.id, MONEY) >= price ? true : `Needs ${money(price)}.`;
    },
    minutes: 20,
    perform(ctx) {
      const kind = ctx.variant?.key as RoverKind | undefined;
      if (!kind || !ROVER_DEFS[kind]) return;
      const def = ROVER_DEFS[kind];
      const g = groundAt(ctx.world, ctx.place.id) ?? Object.values(groundsOf(ctx.world))[0];
      if (!g) return;
      pay(ctx.game, ctx.actor.id, -def.buyPrice, { with: 'Vehicle Bay', category: 'transport', note: `Purchase ${def.label}` });
      deployRoverOnGround(ctx.game, ctx.actor.id, g, kind, true);
      ctx.game.narrate(`Purchased ${def.label}. It is now parked here and ready for free off-world deployment.`, 'good');
    },
  });

  api.action({
    id: 'spacecraft.board-rover',
    label: 'Board rover cabin',
    category: 'Travel',
    description: 'Step inside the pressurized cabin of your deployed rover for full life-support protection.',
    visible(ctx) {
      if (!ctx.actor.isPlayer || ridingRover(ctx.world, ctx.actor.id)) return false;
      const g = groundAt(ctx.world, ctx.place.id);
      return !!g && roversOnGround(ctx.world, g.id, ctx.actor.id).some((r) => r.at === ctx.place.id && !r.rider);
    },
    minutes: 2,
    perform(ctx) {
      const g = groundAt(ctx.world, ctx.place.id);
      const found = g ? roversOnGround(ctx.world, g.id, ctx.actor.id).find((r) => r.at === ctx.place.id && !r.rider) : undefined;
      if (!found) return;
      takeRover(ctx.game, ctx.actor.id, found.uid);
      const def = ROVER_DEFS[found.kind];
      ctx.game.narrate(
        found.kind === 'ley-carriage'
          ? `You step aboard your ${def.label}. The crystal air-ward closes gently around you (${found.charge}% charge).`
          : `You seal the hatch inside your ${def.label}. Pressurized cabin air hums steadily (${found.charge}% charge).`,
        'good',
      );
    },
  });

  api.action({
    id: 'spacecraft.park-rover',
    label: 'Disembark & park rover',
    category: 'Travel',
    description: 'Exit the rover cabin and leave it parked right here.',
    visible: (ctx) => !!ctx.actor.isPlayer && !!ridingRover(ctx.world, ctx.actor.id),
    minutes: 2,
    perform(ctx) {
      const cur = ridingRover(ctx.world, ctx.actor.id);
      if (!cur) return;
      parkRover(ctx.game, ctx.actor.id);
      ctx.game.narrate(`You step out and park the ${ROVER_DEFS[cur.kind].label} here (${cur.charge}% charge).`, 'info');
    },
  });
}
