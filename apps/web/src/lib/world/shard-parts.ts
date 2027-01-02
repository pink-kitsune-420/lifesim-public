import { shardsOf, type ShardPatch } from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import type { HouseRoomZone } from './house-furnish';
import type { OpenWorld } from './open-world';
import { box, seededRandom, shade, type PropPart } from './prop-parts';
import { ON_FLOOR } from './stain-shapes';
import type { LooseThing } from './street-things';
import type { InteriorZone } from './world-controller';

const cached = new WeakMap<ShardPatch, PropPart[]>();
const GLASS_LIKE = new Set(['glass', 'crystal']);

/** Deterministic cluster of flat shards lying on the floor within `s.r` metres. */
export function shardParts(s: ShardPatch): PropPart[] {
  const hit = cached.get(s);
  if (hit) return hit;
  const rnd = seededRandom(s.n * 2654435761 + 17);
  const count = 6 + Math.floor(rnd() * 5);
  const parts: PropPart[] = [];
  const glass = GLASS_LIKE.has(s.material);
  for (let i = 0; i < count; i++) {
    const angle = rnd() * Math.PI * 2;
    const dist = Math.sqrt(rnd()) * s.r * 0.85;
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    const w = 0.04 + rnd() * 0.05;
    const h = 0.008 + rnd() * 0.012;
    const d = 0.03 + rnd() * 0.045;
    const yaw = rnd() * Math.PI;
    const base = s.accent && i % 3 === 1 ? s.accent : s.color;
    const c = shade(base, (rnd() - 0.5) * 0.22);
    parts.push({ ...box(x, ON_FLOOR + 0.004, z, w, h, d, c), yaw });
  }
  if (glass) {
    for (let i = 0; i < 2; i++) {
      const a = rnd() * Math.PI * 2;
      const dist = rnd() * s.r * 0.55;
      parts.push({ ...box(Math.cos(a) * dist, ON_FLOOR + 0.008, Math.sin(a) * dist, 0.025, 0.006, 0.018, '#f2fbff'), yaw: rnd() * Math.PI });
    }
  }
  cached.set(s, parts);
  return parts;
}

/** Broken piece clusters visible in the current room or outdoors. */
export function shardsOnGround(game: Game, open: OpenWorld, zone: InteriorZone, modRoom?: HouseRoomZone | null): LooseThing[] {
  const place = game.player.location;
  const outdoors = zone.kind === 'exterior';
  const modPlace = modRoom?.placeId ?? place;
  return shardsOf(game.world).flatMap((s) => {
    const match = outdoors
      ? s.room === null || (!!modRoom && s.place === modPlace && s.room === modRoom.roomId)
      : s.place === place && s.room === zone.room.id;
    if (!match) return [];
    const ground = outdoors && s.room === null ? open.groundAt(s.x, s.z) : (modRoom?.floorY ?? 0);
    return [
      {
        key: `shards:${s.n}`,
        kind: 'shards' as const,
        id: String(s.n),
        label: `Broken ${s.label.toLowerCase()}`,
        x: s.x,
        y: ground + (s.y ?? 0),
        z: s.z,
        yawRad: 0,
        w: s.r * 2,
        d: s.r * 2,
        h: 0.02,
        parts: shardParts(s),
      },
    ];
  });
}
