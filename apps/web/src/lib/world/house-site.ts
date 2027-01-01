import {
  cargoContainerId,
  cargoDef,
  cargoOf,
  cargoWeightKg,
  containerContents,
  findLand,
  HOUSE_CELL,
  houseBox,
  housesOf,
  houseToken,
  landAround,
  landToken,
  stageOf,
  toCome,
  totalPieces,
  workRemaining,
  worksOn,
  type House,
  type LandSpot,
} from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import type { Interactable } from './interactables';
import type { Care } from './street.svelte';
import type { WorldController } from './world-controller';

// A building site within reach, or a piece of land one could be on, and everything there is to do about it.

/** Opens the drawing board. */
export const DRAW = 'draw';
/** Enters hands-on world build mode. */
export const BUILD_HAND = 'build-hand';
/** How far from a wall you can stand and still be at it: further off while its yard is a building site. */
const reachOf = (h: House) => (workRemaining(h) ? 4.2 : 2.6);

const wallOf = (h: House, me: { x: number; z: number }) => {
  const b = houseBox(h);
  const at = { x: Math.max(b.minX, Math.min(b.maxX, me.x)), z: Math.max(b.minZ, Math.min(b.maxZ, me.z)) };
  return { ...at, far: Math.hypot(at.x - me.x, at.z - me.z) };
};
/** The yard of a house nobody lives in yet is no garden. */
export const inYard = (game: Game, me: { x: number; z: number }): boolean =>
  Object.values(housesOf(game.world)).some((h) => (!h.place || game.player.homeId !== h.place) && wallOf(h, me).far < 7);
export const howFar = (game: Game, h: House): string => {
  const left = toCome(game, h);
  if (!left.length) return h.place ? 'Finished' : 'All of it is up';
  const all = Math.max(1, totalPieces(h));
  return `${Math.floor(((all - left.length) / all) * 100)}% built · next: ${stageOf(left[0]!)}${h.crew ? ' · builders at it' : ''}`;
};

/** Somebody who has drawn a house, or carries what it takes to start one, is shown where it could stand. */
const wantsOne = (game: Game): boolean =>
  !!game.player.flags.houseDrawing ||
  Object.entries(game.player.inventory).some(([id, n]) => n > 0 && game.content.items.get(id)?.tags.some((t) => t === 'tool:digging'));

export function housesAbout(game: Game, ctrl: WorldController, everything: boolean): Interactable[] {
  if (!game.content.isLoaded('building')) return [];
  const me = ctrl.getPlayer();
  const who = game.player.id;
  const out: Interactable[] = [];
  const here = game.world.places[game.player.location];
  for (const h of Object.values(housesOf(game.world))) {
    if (!worksOn(game, who, h)) continue;
    const at = wallOf(h, me);
    // Where you choose instead of walking, it is a short way out of town.
    if (everything ? h.district !== here?.district : at.far > reachOf(h)) continue;
    const left = workRemaining(h);
    // Nothing left to do but live in it: the door says that.
    const done = !left && game.player.homeId === h.place && !Object.keys(h.stock).length && !game.player.flags.houseDrawing;
    if (done) continue;
    const b = houseBox(h);
    const more = landAround(game.world, b.cx, b.cz, h.id);
    out.push({
      id: `house:${h.id}`,
      kind: 'house',
      label: h.name,
      detail: howFar(game, h),
      verb: left ? 'Build' : 'See to',
      more: 'Build by hand',
      x: at.x,
      z: at.z,
      blocked: null,
      target: houseToken(h.id),
      beside: [houseToken(h.id), ...(more ? [landToken(more)] : [])],
    });
  }
  if (out.length) return out;
  const spot = everything ? roomNear(game, here?.district) : landAhead(game, ctrl);
  if (spot && (everything || wantsOne(game)))
    out.push({
      id: 'land',
      kind: 'land',
      label: 'A good piece of land',
      detail: `Room for ${spot.w * HOUSE_CELL} by ${spot.d * HOUSE_CELL} metres`,
      verb: 'Build here',
      x: spot.x,
      z: spot.z,
      blocked: null,
      target: landToken(spot),
      beside: [landToken(spot)],
    });
  return out;
}
let lastLandAhead: { gx: number; gz: number; houses: unknown; townPlan: unknown; world: unknown; spot: LandSpot | null } | null = null;
/** Land right in front of whoever is walking about. */
export function landAhead(game: Game, ctrl: WorldController): LandSpot | null {
  const me = ctrl.getPlayer();
  if (!game.content.isLoaded('building') || ctrl.getOpenWorld().chunkAt(me.x, me.z).town) return null;
  const tx = me.x + Math.sin(me.yawRad) * 5;
  const tz = me.z + Math.cos(me.yawRad) * 5;
  const gx = Math.round(tx / 2);
  const gz = Math.round(tz / 2);
  const houses = game.world.flags.houses;
  const townPlan = game.world.flags.townPlan;
  if (
    lastLandAhead &&
    lastLandAhead.world === game.world &&
    lastLandAhead.gx === gx &&
    lastLandAhead.gz === gz &&
    lastLandAhead.houses === houses &&
    lastLandAhead.townPlan === townPlan
  )
    return lastLandAhead.spot;
  const spot = landAround(game.world, tx, tz);
  lastLandAhead = { gx, gz, houses, townPlan, world: game.world, spot };
  return spot;
}
let nearby: { key: string; spot: LandSpot | null } | null = null;
function roomNear(game: Game, district: string | undefined): LandSpot | null {
  if (!district) return null;
  const key = `${game.world.seed}|${district}|${Object.keys(housesOf(game.world)).join()}`;
  if (nearby?.key !== key) {
    const sizes = [[5, 4], [4, 3], [3, 3], [2, 2]] as const; // prettier-ignore
    nearby = { key, spot: sizes.reduce<LandSpot | null>((got, [w, d]) => got ?? findLand(game.world, district, w, d), null) };
  }
  return nearby.spot;
}

export function houseCare(game: Game, id: string): Care | null {
  const [what, ...rest] = id.split(':');
  const h = what === 'house' ? housesOf(game.world)[rest.join(':')] : undefined;
  if (what === 'house' && !h) return null;
  // What can't be done for one reason is said once, not for every length of it.
  const barred = new Set<string>();
  const choices = game
    .options(game.player.id)
    .filter((o) =>
      h
        ? o.actionId.startsWith('building.') && o.variant?.startsWith(`${h.id}/`)
        : o.actionId === 'building.start' || o.actionId === 'building.ready',
    )
    .filter((o) => {
      const said = `${o.actionId}|${o.reason}`;
      if (o.enabled || !barred.has(said)) return !!barred.add(o.enabled ? '' : said);
      return false;
    })
    .map((o) => ({ key: o.key, label: o.label, reason: o.enabled ? null : (o.reason ?? 'Not now.') }));
  const all = h ? Math.max(1, totalPieces(h)) : 0;
  const left = h ? workRemaining(h) : 0;
  return {
    id,
    name: h?.name ?? 'A good piece of land',
    feeling: h ? howFar(game, h) : 'What will it be?',
    needs: left ? [{ label: 'Built', value: ((all - left) / all) * 100 }] : [],
    choices: [
      ...(h ? [{ key: BUILD_HAND, label: 'Build by hand (place, work, paint)…', reason: null }] : []),
      ...choices,
      { key: DRAW, label: h ? 'Change the drawing…' : 'Draw your own…', reason: null },
    ],
  };
}
export function cargoCare(game: Game, target: string): Care | null {
  const uid = target.startsWith('cargo:') ? target.slice('cargo:'.length) : target;
  const cv = cargoOf(game.world)[uid];
  const def = cv && cargoDef(game, cv.kind);
  if (!cv || !def) return null;
  const items = Object.entries(containerContents(game, cargoContainerId(uid))).filter(([, n]) => n > 0);
  const weightKg = cargoWeightKg(game, uid);
  const summary = items.length
    ? items.map(([id, n]) => `${n}× ${game.content.items.get(id)?.label.toLowerCase() ?? id}`).join(', ')
    : 'Empty cargo bed';
  const choices = game
    .options(game.player.id)
    .filter(
      (o) => o.actionId.startsWith('building.cargo-') && (o.variant?.startsWith(`${uid}|`) || o.variant === uid || o.variant?.endsWith(`/${uid}`)),
    )
    .map((o) => ({ key: o.key, label: o.label, reason: o.enabled ? null : (o.reason ?? 'Not now.') }));
  return {
    id: `cargo:${uid}`,
    name: def.label,
    feeling: `${weightKg} / ${def.maxKg} kg · ${summary}`,
    needs: [{ label: 'Load', value: def.maxKg > 0 ? Math.min(100, (weightKg / def.maxKg) * 100) : 0 }],
    choices,
    ...(choices.length ? {} : { none: 'Nothing to load or unload here yet.' }),
  };
}

/** What somebody looks like doing it. Talk and paperwork look like nothing. */
export function workMotion(game: Game, key: string): 'gardening' | 'hammering' | 'sawing' | null {
  if (key.startsWith('building.gather')) return 'gardening';
  if (!key.startsWith('building.work')) return null;
  const h = housesOf(game.world)[key.split('|')[2]!.split('/')[0]!];
  const next = h && toCome(game, h)[0];
  if (!next || next.kind !== 'piece') return 'hammering';
  return next.piece.kind === 'footing' ? 'gardening' : next.piece.kind === 'floor' ? 'sawing' : 'hammering';
}
