import { groundPiles, rideCheck, vehicleDefs, vehiclesOf, type OwnedVehicle } from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import type { OpenWorld } from './open-world';
import { DEFAULT_PROP_COLORS, buildProp, hashText, turnParts, type PropPart } from './prop-parts';
import { RIDES, type RideSpec } from './vehicles';
import type { InteriorZone } from './world-controller';

/** Something the player left in the world: a parked vehicle or things on the ground. Every view draws the same list. */
export interface LooseThing {
  /** Changes whenever it has to be redrawn. */
  key: string;
  kind: 'vehicle' | 'item';
  /** Vehicle uid or pile id. */
  id: string;
  label: string;
  x: number;
  z: number;
  yawRad: number;
  w: number;
  d: number;
  h: number;
  /** Facing +z, unturned. */
  parts: PropPart[];
  spec?: RideSpec;
}

const PAINTS = ['#4f7ea8', '#c65f5f', '#e0c15c', '#7fa39a'];
const colours = (uid: string) => ({ ...DEFAULT_PROP_COLORS, accent: PAINTS[hashText(uid) % PAINTS.length]! });

/** How an owned vehicle handles and what it's called. */
export function rideSpecOf(game: Game, v: OwnedVehicle): RideSpec | null {
  const def = vehicleDefs(game).get(v.kind);
  const spec = def && RIDES[def.mode];
  return spec ? { ...spec, label: def.label } : null;
}

/** The parts of a thing turned to the nearest quarter, for the drawn views. */
export function turnedParts(t: Pick<LooseThing, 'parts' | 'yawRad'>): PropPart[] {
  return turnParts(t.parts, Math.round(t.yawRad / (Math.PI / 2)));
}

export function parkedVehicles(game: Game, open: OpenWorld): LooseThing[] {
  const out: LooseThing[] = [];
  const defs = game.content.customRegistry('vehicles') ? vehicleDefs(game) : null;
  if (!defs) return out;
  vehiclesOf(game, game.player.id).forEach((v, i) => {
    const spec = rideSpecOf(game, v);
    // A stolen one is gone; its owner finds out on getting there.
    if (!spec || v.at === null || v.riding || v.stolen || !defs.get(v.kind)?.parks) return;
    let at = v.spot;
    if (!at) {
      const door = open.doorOf(v.at);
      if (!door) return;
      const free = open.nearestFree(door.x + 3 + (i % 3) * 2.2, door.z + 1.2, spec.radius + 0.1);
      at = { ...free, yaw: Math.PI / 2 };
    }
    out.push({
      key: `${v.uid}:${at.x.toFixed(1)}:${at.z.toFixed(1)}`,
      kind: 'vehicle',
      id: v.uid,
      label: spec.label,
      x: at.x,
      z: at.z,
      yawRad: at.yaw,
      w: spec.w,
      d: spec.d,
      h: spec.mode === 'car' ? 1.5 : 1.1,
      parts: buildProp(spec.prop, spec.w, spec.d, colours(v.uid), 7),
      spec,
    });
  });
  return out;
}

/** Things lying on the ground in this room, or anywhere on the street. */
export function thingsOnGround(game: Game, open: OpenWorld, zone: InteriorZone): LooseThing[] {
  const place = game.player.location;
  const outdoors = zone.kind === 'exterior';
  return groundPiles(game).flatMap((p) => {
    if (outdoors ? p.room !== null : p.place !== place || p.room !== zone.room.id) return [];
    const h = hashText(p.id + p.place);
    let at = { x: p.x ?? 0, z: p.z ?? 0 };
    if (p.x === undefined || p.z === undefined) {
      // Put down in a view without positions: somewhere sensible and always the same.
      const door = outdoors ? open.doorOf(p.place) : null;
      if (outdoors && !door) return [];
      const spread = { x: ((h % 100) / 100 - 0.5) * 2.4, z: (((h >>> 8) % 100) / 100) * 1.4 };
      at = door
        ? open.nearestFree(door.x + spread.x, door.z + 1 + spread.z, 0.3)
        : zone.clampPosition(zone.bounds.minX * 0.4 + spread.x, zone.bounds.maxZ * 0.3 + spread.z, 0.2);
    }
    // Against a wall it ends up in front of it.
    at = outdoors ? open.nearestFree(at.x, at.z, 0.15) : zone.clampPosition(at.x, at.z, 0.2);
    return [
      {
        key: `${p.id}:${at.x.toFixed(1)}:${at.z.toFixed(1)}`,
        kind: 'item' as const,
        id: p.id,
        label: p.items.map((i) => (i.qty > 1 ? `${i.label} ×${i.qty}` : i.label)).join(', ') || 'Something',
        ...at,
        yawRad: 0,
        w: 0.42,
        d: 0.3,
        h: 0.4,
        parts: buildProp('parcel', 0.42, 0.3, DEFAULT_PROP_COLORS, h),
      },
    ];
  });
}

/** Why the player can't ride this one, or null. */
export function rideBlocked(game: Game, spec: RideSpec): string | null {
  const ok = rideCheck(game, game.player.id, spec.mode);
  return ok === true ? null : ok;
}
