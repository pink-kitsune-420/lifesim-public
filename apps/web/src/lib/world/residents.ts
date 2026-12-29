import {
  floorplanDoorPath,
  floorplanOfPlace,
  fallenOf,
  foeName,
  incidentAt,
  isLost,
  isStormy,
  pausedTripOf,
  residentDoing,
  residentOnStreet,
  STREET,
  toolOf,
  townLifeOf,
  heldAt,
  heldOf,
  jailer,
  judge,
  courtNow,
  courtOf,
} from '@lifesim/bundled';
import { benchIn, benchOf, besideCells, cellsOf, watchOver } from './held-here';
import { JUDGE_STEP } from './modular-building';
import type { Character, Game } from '@lifesim/engine';
import type { OpenWorld } from './open-world';
import { DRAWS } from './drawn-walls';
import { perchFor } from './perches';
import { hashText } from './prop-parts';
import type { TownWalls } from './town-walls';
import type { InteriorZone, WorldActorState } from './world-controller';
import type { WorldPortal } from './world-interfaces';

type Point = { x: number; z: number };

interface Resident {
  actor: WorldActorState;
  /** Where they're heading, and how to stand once there. */
  goal: Point & { y?: number; yaw: number; posture: WorldActorState['posture'] };
  goalKey: string;
  way: Point[];
  /** On their way out: gone once they reach the door. */
  leaving: boolean;
  /** Accumulated dt while coarse-stepping far from the player (>50 m). */
  accumDt?: number;
}

/** Indoor walking pace, in metres a second. */
const STROLL = 1.25;
/** How far along the street people are drawn. */
const SIGHT = 75;

const turnTo = (from: number, to: number, most: number) => {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  else if (d < -Math.PI) d += Math.PI * 2;
  return from + Math.max(-most, Math.min(most, d));
};

/**
 * The residents around the player, moving. The game decides where each is and what they do; this only walks them
 * there and keeps them from popping in and out of rooms.
 */
export class Residents {
  private readonly people = new Map<string, Resident>();
  private zoneId = '';
  /** The room each person at this place was in last, so they come through the right door. */
  private rooms = new Map<string, string>();
  /** The game's clock runs in whole minutes; this fills in between them. */
  private minute = -1;
  private fraction = 0;
  private checked = '';
  private stepTick = 0;

  constructor(private readonly game: Game) {}

  list(): WorldActorState[] {
    return [...this.people.values()].map((p) => this.seen(p.actor));
  }

  /** Push lightweight road-obstacle circles directly without cloning WorldActorState objects. */
  collectRoadUsers(out: { x: number; z: number; r: number }[]): void {
    for (const r of this.people.values()) {
      out.push({ x: r.actor.x, z: r.actor.z, r: 0.35 });
    }
  }

  /** Those still here to talk to. */
  present(): WorldActorState[] {
    return [...this.people.values()].filter((p) => !p.leaving).map((p) => this.seen(p.actor));
  }

  /** Called what the player knows them by, which can change while they stand there. */
  private seen(actor: WorldActorState): WorldActorState {
    return { ...actor, name: this.game.displayName(this.game.player.id, actor.id) };
  }

  /** The time to the fraction of a minute. */
  get now(): number {
    return this.game.world.time + this.fraction;
  }

  tick(dt: number, minutesPerSecond: number, running: boolean): void {
    const t = this.game.world.time;
    if (t !== this.minute) {
      // Carry over what the last minute overran by, so walking stays even.
      this.fraction = t === this.minute + 1 ? Math.max(0, Math.min(0.5, this.fraction - 1)) : 0;
      this.minute = t;
    } else if (running) this.fraction = Math.min(1.5, this.fraction + dt * minutesPerSecond);
  }

  /** Someone who isn't themselves goes by what they are now, unless you knew them. */
  private nameOf(c: Character): string {
    return isLost(c) ? foeName(this.game, c.id) : this.game.displayName(this.game.player.id, c.id);
  }

  private actorFor(c: Character, roomId: string, at: Point & { yaw: number }): WorldActorState {
    return {
      id: c.id,
      name: this.nameOf(c),
      kind: 'npc',
      roomId,
      x: at.x,
      y: 0,
      z: at.z,
      yawRad: at.yaw,
      posture: 'stand',
      locomotion: 'idle',
      wearMode: 'clothed',
      pronouns: c.pronouns,
    };
  }

  private others(): Character[] {
    return Object.values(this.game.world.characters).filter((c) => !c.isPlayer);
  }

  private enterZone(zoneId: string): boolean {
    if (this.zoneId === zoneId) return false;
    if (this.zoneId.split(':')[0] !== zoneId.split(':')[0]) this.rooms.clear();
    this.zoneId = zoneId;
    this.people.clear();
    this.checked = '';
    return true;
  }

  /** Everyone at this place who is in the player's room, at the furniture they're using. */
  syncRoom(placeId: string, zone: InteriorZone, path: (from: Point, to: Point) => Point[]): void {
    const fresh = this.enterZone(zone.zoneId);
    const { log, world } = this.game;
    const key = `${world.time}|${log.length}|${log.at(-1)?.seq ?? 0}`;
    if (key === this.checked) return;
    this.checked = key;
    const here = new Set<string>();
    const taken: Point[] = [];
    const plan = floorplanOfPlace(world.places[placeId]);
    /** The way toward another room, which may be several rooms off, or else toward the street. */
    const doorTo = (roomId: string | undefined) => {
      const via = (id: string) => {
        const first = plan && floorplanDoorPath(plan, zone.room.id, id)?.[0];
        const next = first && (first.a === zone.room.id ? first.b : first.a);
        return next && zone.portals.find((p) => p.targetRoomId === next);
      };
      const exit = zone.portals.find((p) => p.kind === 'exit');
      return (roomId ? via(roomId) : undefined) ?? exit ?? (plan ? via(plan.entrance.roomId) : undefined) ?? zone.portals[0];
    };
    // On stairs, all the way up or down them.
    const beyond = (p: Point & Partial<Pick<WorldPortal, 'away'>>): Point => p.away ?? p;
    // Whoever has the keys is where somebody is locked up.
    const cell = zone.plan?.cell;
    const minds = cell && heldAt(world, placeId).some((id) => heldOf(world, id)?.room === zone.room.id) ? jailer(this.game)?.id : undefined;
    // And whoever decides sits where people are heard, as long as somebody is.
    const hears =
      zone.plan &&
      (heldAt(world, placeId).some((id) => heldOf(world, id)?.court && heldOf(world, id)?.room === zone.room.id) ||
        // Whoever left a pledge comes up by themselves.
        (courtNow(this.game, this.game.player.id) === 'bailed' && zone.room.id === courtOf(this.game).room))
        ? judge(this.game)?.id
        : undefined;
    for (const c of this.others()) {
      if (c.location !== placeId) continue;
      const post =
        cell && c.id === minds
          ? { at: cell.before, to: cell.stand, posture: 'stand' as const, key: 'keys', motion: 'idle', doing: 'minding the cells' }
          : c.id === hears
            ? {
                at: benchIn(zone.plan!).seat,
                to: benchIn(zone.plan!).dock,
                posture: 'sit' as const,
                key: 'bench',
                motion: 'reading',
                doing: 'hearing a case',
              }
            : null;
      if (post) {
        const goal = { ...post.at, yaw: Math.atan2(post.to.x - post.at.x, post.to.z - post.at.z), posture: post.posture };
        here.add(c.id);
        taken.push(goal);
        this.rooms.set(c.id, zone.room.id);
        const r = this.people.get(c.id);
        if (r?.goalKey === post.key && !r.leaving) continue;
        const actor = { ...(r?.actor ?? this.actorFor(c, zone.room.id, goal)), motion: post.motion, doing: post.doing };
        const made = { actor, goal, goalKey: post.key, way: r ? path(r.actor, goal) : [], leaving: false };
        this.people.set(c.id, made);
        if (!r) this.settle(made);
        continue;
      }
      const doing = residentDoing(this.game, c.id);
      const was = this.rooms.get(c.id);
      if (doing) this.rooms.set(c.id, doing.room.id);
      if (doing?.room.id !== zone.room.id) continue;
      here.add(c.id);
      const known = this.people.get(c.id);
      const goalKey = `${doing.act}:${doing.spot.id}`;
      let r = known;
      if (r?.goalKey === goalKey && !r.leaving) {
        taken.push(r.goal);
        r.actor.doing = doing.label;
        continue;
      }
      const spot = zone.spots.find((s) => s.spot.id === doing.spot.id) ?? zone.spots[0];
      const goal = perchFor(doing.spot, spot ?? { x: 0, z: 0 }, zone.plan?.props ?? [], taken, (x, z) => zone.clampPosition(x, z));
      taken.push(goal);
      if (!r) {
        // Already here when the player came in, or coming through a door now.
        const door = fresh ? undefined : doorTo(was);
        r = { actor: this.actorFor(c, zone.room.id, door ? { ...beyond(door), yaw: 0 } : goal), goal, goalKey, way: [], leaving: false };
        this.people.set(c.id, r);
        if (door) r.way = door.away ? [{ x: door.x, z: door.z }, ...path(door, goal)] : path(door, goal);
        else this.settle(r);
      } else r.way = path(r.actor, goal);
      Object.assign(r, { goal, goalKey, leaving: false });
      Object.assign(r.actor, { motion: doing.motion, doing: doing.label, spotId: doing.spot.id, name: this.nameOf(c) });
    }
    for (const [id, r] of this.people) {
      if (here.has(id) || r.leaving) continue;
      const c = world.characters[id];
      const next = c?.location === placeId ? residentDoing(this.game, id)?.room.id : undefined;
      const door = doorTo(next);
      if (!door) {
        this.people.delete(id);
        continue;
      }
      r.leaving = true;
      r.goal = { ...beyond(door), yaw: 0, posture: 'stand' };
      r.way = [...path(r.actor, door), ...(door.away ? [door.away] : [])];
    }
    for (const id of this.rooms.keys()) if (world.characters[id]?.location !== placeId) this.rooms.delete(id);
  }

  /** Whoever is in another room of this place, where they mean to be. */
  elsewhere(placeId: string, zone: InteriorZone): WorldActorState[] {
    const taken: Point[] = [];
    return this.others().flatMap((c) => {
      const doing = c.location === placeId ? residentDoing(this.game, c.id) : null;
      if (doing?.room.id !== zone.room.id) return [];
      const spot = zone.spots.find((s) => s.spot.id === doing.spot.id) ?? zone.spots[0];
      const at = perchFor(doing.spot, spot ?? { x: 0, z: 0 }, zone.plan?.props ?? [], taken, (x, z) => zone.clampPosition(x, z));
      taken.push(at);
      return [{ ...this.actorFor(c, zone.room.id, at), posture: at.posture, motion: doing.motion, doing: doing.label, spotId: doing.spot.id }];
    });
  }

  /** People on the pavements around the player, and those spending time at this open-air place. */
  syncStreet(
    placeId: string,
    zoneId: string,
    me: Point,
    open: OpenWorld,
    openAir: Point | null,
    drivingIds?: ReadonlySet<string>,
    walls?: TownWalls,
  ): void {
    this.enterZone(zoneId);
    const { world } = this.game;
    const seen = new Set<string>();
    const stormy = isStormy(world);
    const hasFire = !!incidentAt(world, placeId)?.fire;
    const gathering = townLifeOf(world).activeGathering;
    const gatheringHere = !!gathering && (gathering.venueId === placeId || gathering.district === world.places[placeId]?.district);
    const tod = world.time % 1440;
    const calmDaytime = !stormy && !hasFire && tod >= 420 && tod <= 1020;
    const anchor = openAir ?? (hasFire ? open.doorOf(placeId) : null);
    const gSpot = gatheringHere && anchor ? open.gatheringsNear(anchor.x, anchor.z, 28)[0] : undefined;
    const cerSpot = anchor ? open.ceremoniesNear(anchor.x, anchor.z, 28)[0] : undefined;
    const keeper = jailer(this.game)?.id;
    const decides = judge(this.game)?.id;
    const benches: Point[] = [];
    if (anchor && !hasFire)
      for (const o of open.near(anchor.x, anchor.z, 20).flatMap((c) => c.objects))
        if (o.kind === 'bench' && Math.hypot(o.x - anchor.x, o.z - anchor.z) < 14) benches.push({ x: o.x, z: o.z });
    for (const c of this.others()) {
      const drawing = hasFire || stormy ? null : (walls?.drawer(open, c.id) ?? null);
      if (drivingIds?.has(c.id) && !drawing) continue;
      const paused = pausedTripOf(c, world.time)?.paused;
      const walking = c.location === STREET ? residentOnStreet(world, c.id, this.now) : null;
      const staffMeta = c.flags.businessStaff as
        { businessId?: string; businessName?: string; placeId?: string; role?: string; shift?: 'day' | 'evening' } | undefined;
      const onStaffShift =
        !!staffMeta?.placeId &&
        staffMeta.placeId === placeId &&
        !stormy &&
        !hasFire &&
        !isLost(c) &&
        (staffMeta.shift === 'evening' ? tod >= 960 && tod < 1380 : tod >= 480 && tod < 1020);
      const keys = keeper === c.id ? watchOver(this.game, open, c.location) : null;
      const bench = decides === c.id ? benchOf(open, c.location, courtOf(this.game).room) : null;
      let at: (Point & { y?: number; yaw: number }) | null = null;
      let motion = 'idle';
      let doing = 'on the way somewhere';
      let posture: WorldActorState['posture'] = 'stand';
      let gatheredAtSpot = false;
      if (paused && paused.x !== undefined && paused.z !== undefined) {
        at = { x: paused.x, z: paused.z, yaw: Math.atan2(me.x - paused.x, me.z - paused.z) };
        motion = 'talking';
        doing = 'stopping for a word';
      } else if (keys) {
        // In front of whoever is locked up.
        const { before, stand, floorY } = keys.at;
        at = { ...before, y: floorY, yaw: Math.atan2(stand.x - before.x, stand.z - before.z) };
        doing = 'minding the cells';
        gatheredAtSpot = true;
      } else if (bench) {
        at = {
          ...bench.seat,
          y: bench.floorY + (bench.stands ? 0 : JUDGE_STEP),
          yaw: Math.atan2(bench.dock.x - bench.seat.x, bench.dock.z - bench.seat.z),
        };
        posture = bench.stands ? 'stand' : 'sit';
        motion = bench.stands ? 'idle' : 'reading';
        doing = bench.stands ? 'listening' : 'reading through what comes next';
        gatheredAtSpot = true;
      } else if (drawing) {
        at = drawing;
        motion = DRAWS[toolOf(this.game, drawing.d.tool)?.look ?? 'chalk'];
        doing = `drawing ${drawing.d.what ?? 'something'} on the wall`;
        gatheredAtSpot = true;
      } else if (walking) {
        at = walking;
        if (stormy) doing = 'hurrying out of the storm';
      } else if (onStaffShift && anchor) {
        const bSpot =
          open.businessesNear(anchor.x, anchor.z, 24).find((b) => b.businessId === staffMeta!.businessId) ??
          open.businessesNear(anchor.x, anchor.z, 24)[0];
        const base = bSpot ?? anchor;
        const h = hashText(c.id);
        const offsetX = bSpot ? 1.4 + (h % 3) * 0.55 : 2.1;
        const offsetZ = bSpot ? 1.1 : 1.5;
        const pt = open.nearestFree(base.x + offsetX, base.z + offsetZ, 0.35);
        at = { ...pt, yaw: Math.atan2(base.x - pt.x, base.z - pt.z) };
        posture = 'stand';
        motion = 'working';
        doing = `working ${staffMeta!.shift ?? 'day'} shift at ${staffMeta!.businessName ?? 'shop'}`;
        gatheredAtSpot = true;
      } else if (cerSpot && !hasFire && !isLost(c) && (cerSpot.guests.includes(c.id) || c.location === cerSpot.venueId)) {
        const gIdx = Math.max(0, cerSpot.guests.indexOf(c.id));
        const spread = (gIdx - 1) * 0.6;
        const pt = open.nearestFree(cerSpot.x + Math.sin(spread) * 2.8, cerSpot.z + 2.2 + Math.cos(spread) * 0.7, 0.35);
        at = { ...pt, yaw: Math.atan2(cerSpot.x - pt.x, cerSpot.z - pt.z) };
        posture = 'stand';
        motion = 'talking';
        doing = `celebrating ${cerSpot.label}`;
        gatheredAtSpot = true;
      } else if (calmDaytime && !hasFire && !isLost(c) && keeper !== c.id && (typeof c.flags.job === 'string' || typeof c.flags.role === 'string')) {
        // Assign shift workers, guards/constables, and farmhands to nearby modular work buildings during daytime.
        const h = hashText(c.id);
        const roleTag = `${typeof c.flags.job === 'string' ? c.flags.job : ''} ${String(c.flags.role ?? '')}`.toLowerCase();
        const workAnchors = [
          ...(/farm|barn|stable|herd/.test(roleTag)
            ? open.barnsNear(me.x, me.z, SIGHT).map((b) => ({ x: b.x, z: b.z - 2.0, label: `tending ${b.name}` }))
            : []),
          ...(/guard|watch|constable|judge|clerk|law|magistrate/.test(roleTag)
            ? open.justiceNear(me.x, me.z, SIGHT).map((j) => ({ x: j.x, z: j.z - 2.0, label: `on duty at ${j.label}` }))
            : []),
          ...(/mechanic|smith|forge|garage|engineer|wright/.test(roleTag)
            ? open.workshopsNear(me.x, me.z, SIGHT).map((w) => ({ x: w.x, z: w.z - 2.0, label: `working at ${w.label}` }))
            : []),
          ...(/factory|mill|mine|worker|foreman|warehouse|industry/.test(roleTag)
            ? open.industrySitesNear(me.x, me.z, SIGHT).map((f) => ({ x: f.x, z: f.z - 2.0, label: `working shift at ${f.label}` }))
            : []),
        ];
        if (workAnchors.length) {
          const wa = workAnchors[h % workAnchors.length]!;
          const pt = open.nearestFree(wa.x + ((h % 5) - 2) * 0.7, wa.z + (((h >>> 4) % 3) - 1) * 0.7, 0.35);
          at = { ...pt, yaw: Math.atan2(wa.x - pt.x, wa.z - pt.z) };
          posture = 'stand';
          motion = 'working';
          doing = wa.label;
          gatheredAtSpot = true;
        }
      } else if (c.location !== STREET && !isLost(c) && !hasFire) {
        // Place residents inside nearby walkable open-world buildings so cafés, shops, and homes feel alive from the street.
        const bldg = open.buildingOf(c.location);
        if (bldg && !bldg.solid && bldg.lod?.interiorBuilder && Math.hypot(bldg.x - me.x, bldg.z - me.z) < SIGHT) {
          const rms = bldg.lod.interiorBuilder().rooms.filter((r) => r.level === 0);
          if (rms.length) {
            const h = hashText(c.id);
            const rm = rms[h % rms.length]!;
            const ox = (((h >>> 3) % 5) - 2) * 0.65;
            const oz = (((h >>> 6) % 5) - 2) * 0.65;
            const pt = besideCells(cellsOf(open, c.location), open.nearestFree((rm.minX + rm.maxX) / 2 + ox, (rm.minZ + rm.maxZ) / 2 + oz, 0.35));
            at = { ...pt, y: rm.floorY, yaw: ((h % 8) * Math.PI) / 4 };
            posture = 'stand';
            motion = (['idle', 'talking', 'stretching'] as const)[h % 3]!;
            doing = `at ${world.places[c.location]?.name ?? 'inside'}`;
            gatheredAtSpot = true;
          }
        }
      }
      if (!at && anchor && c.location === placeId) {
        const h = hashText(c.id);
        const attendeeIndex = gatheringHere && gathering ? gathering.attendees.indexOf(c.id) : -1;
        const attending = attendeeIndex >= 0;
        const gardenSpot =
          calmDaytime &&
          !attending &&
          (world.places[placeId]?.tags.some((t) => t === 'farm' || t === 'park' || t === 'cottage') ? h % 2 === 0 : h % 5 === 0);
        // The first few find a bench; the rest stand about (skipping benches during fires, gatherings, or gardening).
        const bench = !hasFire && !attending && !gardenSpot && h % 3 !== 0 && !isLost(c) ? benches.shift() : undefined;
        if (bench) {
          at = { x: bench.x, z: bench.z, yaw: 0 };
          posture = 'sit';
          motion = h % 2 ? 'reading' : 'lounging';
        } else if (attending && gSpot && !hasFire && !isLost(c)) {
          gatheredAtSpot = true;
          const known = this.people.get(c.id);
          if (known?.goalKey === 'gathering') {
            at = known.goal;
          } else {
            const count = Math.max(1, gathering!.attendees.length);
            const spread = count === 1 ? 0 : (attendeeIndex / (count - 1) - 0.5) * Math.PI * 0.72;
            const r = 2.9 + (attendeeIndex % 2) * 0.55;
            const pt = open.nearestFree(gSpot.x + Math.sin(spread) * r, gSpot.z + Math.cos(spread) * r, 0.4);
            at = { ...pt, yaw: Math.atan2(gSpot.x - pt.x, gSpot.z - pt.z) };
          }
        } else {
          const a = ((h % 360) * Math.PI) / 180;
          const r = 2.4 + ((h >>> 9) % 30) / 10;
          const known = this.people.get(c.id);
          at = known?.goalKey === 'about' ? known.goal : { ...open.nearestFree(anchor.x + Math.sin(a) * r, anchor.z + Math.cos(a) * r, 0.4), yaw: a };
          motion = (['stretching', 'talking', 'idle'] as const)[h % 3]!;
        }
        if (isLost(c)) {
          // Between one noise and the next they only stand there.
          posture = 'stand';
          motion = 'adrift';
          doing = 'swaying on their feet';
        } else if (hasFire) {
          posture = 'stand';
          motion = 'idle';
          doing = 'watching the fire nervously';
        } else if (attending) {
          posture = 'stand';
          motion = gathering!.kind === 'council-debate' ? 'talking' : 'reaching';
          doing = gathering!.kind === 'council-debate' ? 'debating at the Council Forum' : 'browsing Market Day stalls';
        } else if (stormy) {
          doing = 'sheltering from the storm';
        } else if (gardenSpot) {
          posture = 'stand';
          motion = 'gardening';
          doing = 'tending herbs & flowers';
        } else doing = 'here for a while';
      }
      const down = c.location === placeId ? fallenOf(c) : null;
      if (at && down) {
        // Where they fell, or near enough.
        const was = this.people.get(c.id)?.actor;
        at = { x: was?.x ?? at.x, z: was?.z ?? at.z, yaw: was?.yawRad ?? at.yaw };
        posture = 'lie';
        motion = 'fallen';
        doing = down.how === 'dead' ? 'dead' : 'out cold';
      }
      if (!at || Math.hypot(at.x - me.x, at.z - me.z) > SIGHT) continue;
      seen.add(c.id);
      const goalKey = walking ? 'walking' : paused ? 'paused' : gatheredAtSpot ? 'gathering' : posture === 'sit' ? 'bench' : 'about';
      let r = this.people.get(c.id);
      if (!r) this.people.set(c.id, (r = { actor: this.actorFor(c, zoneId, at), goal: { ...at, posture }, goalKey, way: [], leaving: false }));
      Object.assign(r, { goal: { x: at.x, y: at.y ?? 0, z: at.z, yaw: at.yaw, posture }, goalKey });
      Object.assign(r.actor, { y: at.y ?? 0, motion, doing, name: this.nameOf(c) });
    }
    for (const id of this.people.keys()) if (!seen.has(id)) this.people.delete(id);
  }

  private settle(r: Resident): void {
    Object.assign(r.actor, {
      x: r.goal.x,
      y: r.goal.y ?? 0,
      z: r.goal.z,
      yawRad: r.goal.yaw,
      posture: r.goal.posture,
      locomotion: 'idle',
      speedMps: 0,
      forwardSpeedMps: 0,
      distanceDeltaM: 0,
    });
  }

  /** Someone is here now, whatever the game last said. */
  put(id: string, at: { x: number; z: number; yawRad: number }): void {
    const r = this.people.get(id);
    if (r) Object.assign(r.actor, { x: at.x, z: at.z, yawRad: at.yawRad });
  }

  /** Move everyone a little closer to where the game says they are. */
  step(dt: number, outdoors: boolean, focus?: { x: number; z: number }): void {
    this.stepTick++;
    for (const [id, r] of this.people) {
      const { actor, goal } = r;
      const from = { x: actor.x, z: actor.z };
      if (outdoors) {
        let useDt = dt;
        if (focus) {
          const dx = actor.x - focus.x;
          const dz = actor.z - focus.z;
          if (dx * dx + dz * dz > 2500) {
            r.accumDt = (r.accumDt ?? 0) + dt;
            if ((this.stepTick + hashText(id)) % 4 !== 0) continue;
            useDt = r.accumDt;
            r.accumDt = 0;
          } else if (r.accumDt) {
            useDt += r.accumDt;
            r.accumDt = 0;
          }
        }
        const gap = Math.hypot(goal.x - actor.x, goal.z - actor.z);
        // Far off means the clock jumped: be there, don't race.
        const k = gap > 6 ? 1 : Math.min(1, useDt * 7);
        actor.x += (goal.x - actor.x) * k;
        actor.y = goal.y ?? 0;
        actor.z += (goal.z - actor.z) * k;
        const walked = gap > 6 ? 0 : Math.hypot(actor.x - from.x, actor.z - from.z);
        const speed = useDt > 0 ? walked / useDt : 0;
        const walking = r.goalKey === 'walking' && speed > 0.12;
        actor.yawRad = turnTo(actor.yawRad, goal.yaw, useDt * 6);
        this.moving(actor, walking ? walked : 0, walking ? speed : 0);
        actor.posture = goal.posture;
        continue;
      }
      while (r.way.length && Math.hypot(r.way[0]!.x - actor.x, r.way[0]!.z - actor.z) < 0.06) r.way.shift();
      const next = r.way[0];
      if (next) {
        const dist = Math.hypot(next.x - actor.x, next.z - actor.z);
        const move = Math.min(dist, STROLL * dt);
        const yaw = Math.atan2(next.x - actor.x, next.z - actor.z);
        actor.x += ((next.x - actor.x) / dist) * move;
        actor.z += ((next.z - actor.z) / dist) * move;
        actor.yawRad = turnTo(actor.yawRad, yaw, dt * 8);
        actor.posture = 'stand';
        this.moving(actor, move, dt > 0 ? move / dt : 0);
      } else if (r.leaving) this.people.delete(id);
      else {
        actor.x = goal.x;
        actor.z = goal.z;
        actor.yawRad = turnTo(actor.yawRad, goal.yaw, dt * 6);
        actor.posture = goal.posture;
        this.moving(actor, 0, 0);
      }
    }
  }

  private moving(actor: WorldActorState, metres: number, speed: number): void {
    actor.locomotion = metres > 0 ? (speed > 2.6 ? 'run' : 'walk') : 'idle';
    actor.speedMps = speed;
    actor.forwardSpeedMps = speed;
    actor.strafeSpeedMps = 0;
    actor.distanceDeltaM = metres;
  }
}
