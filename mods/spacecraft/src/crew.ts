// Crewed missions, realm-portal companions, and off-world habitat colonists.
// Event-sourced via `world.flags.colonyResidents` and `world.flags.portalCrew` so `Game.replay` matches identically.
import { type Game, type Id, type LoreEntry, type ModApi, type World } from '@lifesim/engine';
import { groundAt, groundOfDistrict, groundsOf } from '@lifesim/mod-core-life';
import { builtSpaceSitesOf } from './ports';
import { isMagicSpaceEnabled, missionOf, ROCKET_VEHICLES, vehiclesFor } from './rockets';

export const COLONY_RESIDENTS = 'colonyResidents';
export const PORTAL_CREW = 'portalCrew';
const MAX_PORTAL_CREW = 3;

export type ColonistRole = 'geologist' | 'engineer' | 'botanist' | 'arcanist';

export interface ColonyResident {
  charId: Id;
  groundId: Id;
  houseId: Id;
  placeId: Id;
  role: ColonistRole;
  settledAt: number;
  originHomeId: Id | null;
}

export interface CrewCandidate {
  id: Id;
  name: string;
  eligible: boolean;
  reason: string | null;
  familiarity: number;
  present: boolean;
  settledOn: Id | null;
}

export const colonyResidentsOf = (world: World): Record<Id, ColonyResident> =>
  (world.flags[COLONY_RESIDENTS] as unknown as Record<Id, ColonyResident> | undefined) ?? {};

export const colonistsOnGround = (world: World, groundId: Id | null): ColonyResident[] =>
  groundId ? Object.values(colonyResidentsOf(world)).filter((r) => r.groundId === groundId) : [];

export const colonistBoostOf = (world: World, groundId: Id | null): number => 1 + Math.min(0.75, colonistsOnGround(world, groundId).length * 0.25);

export const portalCrewOf = (world: World): Id[] => (world.flags[PORTAL_CREW] as unknown as Id[] | undefined) ?? [];

export function habitatDomesOnGround(world: World, groundId: Id | null): { id: Id; houseId: Id; placeId: Id; district: Id; name: string }[] {
  if (!groundId) return [];
  const out: { id: Id; houseId: Id; placeId: Id; district: Id; name: string }[] = [];
  const seenPlaces = new Set<Id>();
  for (const s of Object.values(builtSpaceSitesOf(world))) {
    if (s.kind !== 'habitat-dome') continue;
    const g = groundOfDistrict(world, s.district);
    if (g?.id !== groundId) continue;
    out.push({ id: s.id, houseId: s.houseId, placeId: s.placeId, district: s.district, name: s.name });
    seenPlaces.add(s.placeId);
  }
  const playerId = world.playerId;
  for (const p of Object.values(world.places)) {
    if (seenPlaces.has(p.id)) continue;
    if (!p.tags.includes('pressurized') || p.owner !== playerId) continue;
    const g = groundOfDistrict(world, p.district);
    if (g?.id !== groundId) continue;
    out.push({ id: `dome:${p.id}`, houseId: p.id, placeId: p.id, district: p.district, name: p.name });
    seenPlaces.add(p.id);
  }
  return out;
}

export function eligibleCrewFor(game: Game, actorId: Id, maxExtra?: number, alreadySelected: readonly Id[] = []): CrewCandidate[] {
  const actor = game.world.characters[actorId];
  if (!actor) return [];
  const actorGround = groundAt(game.world, actor.location)?.id ?? null;
  const residents = colonyResidentsOf(game.world);
  const selected = new Set(alreadySelected);
  const out: CrewCandidate[] = [];

  for (const c of Object.values(game.world.characters)) {
    if (c.isPlayer || c.flags.dead) continue;
    const rel = game.rel(actorId, c.id);
    const familiarity = game.axis(actorId, c.id, 'rel.familiarity');
    const cGround = groundAt(game.world, c.location)?.id ?? null;
    const present = c.location === actor.location;
    const settled = residents[c.id] ?? null;
    const knows = !!rel.flags.knowsName || familiarity >= 5 || present || (!!actor.homeId && c.homeId === actor.homeId);

    let eligible = true;
    let reason: string | null = null;
    if (settled) {
      eligible = false;
      reason = 'Settled as off-world colonist';
    } else if (actorGround !== null && cGround !== null && actorGround !== cGround) {
      eligible = false;
      reason = 'On another world';
    } else if (!knows) {
      eligible = false;
      reason = 'Get to know them first';
    } else if (selected.has(c.id)) {
      eligible = false;
      reason = 'Already on crew roster';
    } else if (maxExtra !== undefined && selected.size >= maxExtra) {
      eligible = false;
      reason = 'Crew bay full';
    }

    out.push({
      id: c.id,
      name: c.name,
      eligible,
      reason,
      familiarity,
      present,
      settledOn: settled?.groundId ?? null,
    });
  }

  return out.sort(
    (a, b) =>
      Number(b.eligible) - Number(a.eligible) ||
      Number(b.present) - Number(a.present) ||
      b.familiarity - a.familiarity ||
      a.name.localeCompare(b.name),
  );
}

function nextColonistRole(world: World, groundId: Id): ColonistRole {
  const g = groundsOf(world)[groundId];
  if (g?.kit === 'fey' || g?.land?.grows === 'crystals') return 'arcanist';
  const roles: ColonistRole[] = ['geologist', 'engineer', 'botanist'];
  const count = colonistsOnGround(world, groundId).length;
  return roles[count % roles.length]!;
}

export function registerCrew(api: ModApi): void {
  api.event<{ resident: ColonyResident }>({
    id: 'spacecraft.colonist-settle',
    reduce(world, d) {
      world.flags[COLONY_RESIDENTS] = {
        ...colonyResidentsOf(world),
        [d.resident.charId]: structuredClone(d.resident),
      } as never;
      const ch = world.characters[d.resident.charId];
      if (ch) {
        ch.homeId = d.resident.placeId;
        ch.location = d.resident.placeId;
      }
    },
  });
  api.event<{ charId: Id }>({
    id: 'spacecraft.colonist-recall',
    reduce(world, d) {
      const residents = { ...colonyResidentsOf(world) };
      const prev = residents[d.charId];
      if (!prev) return;
      delete residents[d.charId];
      world.flags[COLONY_RESIDENTS] = residents as never;
      const ch = world.characters[d.charId];
      if (ch) ch.homeId = prev.originHomeId ?? undefined;
    },
  });
  api.event<{ ids: Id[] }>({
    id: 'spacecraft.portal-crew',
    reduce(world, d) {
      world.flags[PORTAL_CREW] = [...new Set(d.ids)] as never;
    },
  });

  api.action({
    id: 'spacecraft.crew-invite',
    label: 'Invite crew member',
    category: 'Travel',
    description: 'Add a known acquaintance, friend, or household member to the active mission crew.',
    visible(ctx) {
      if (!ctx.actor.isPlayer) return false;
      const m = missionOf(ctx.world);
      return !!m && (m.phase === 'prep' || m.phase === 'fueled');
    },
    variants(ctx) {
      const m = missionOf(ctx.world);
      if (!m) return [];
      const vDef = [...vehiclesFor(ctx.game), ...ROCKET_VEHICLES].find((v) => v.id === m.vehicleId);
      const maxExtra = Math.max(0, (vDef?.crewCap ?? 1) - 1);
      return eligibleCrewFor(ctx.game, ctx.actor.id, maxExtra, m.crewIds ?? [])
        .filter((c) => c.eligible || (m.crewIds ?? []).includes(c.id))
        .map((c) => ({
          key: c.id,
          label: `Invite ${c.name}`,
          description: c.eligible ? `Familiarity ${Math.round(c.familiarity)} · ready for launch.` : (c.reason ?? 'Unavailable.'),
        }));
    },
    available(ctx) {
      const m = missionOf(ctx.world);
      if (!m) return 'No active mission.';
      const vDef = [...vehiclesFor(ctx.game), ...ROCKET_VEHICLES].find((v) => v.id === m.vehicleId);
      const maxExtra = Math.max(0, (vDef?.crewCap ?? 1) - 1);
      const cid = ctx.variant?.key;
      if (!cid) return 'Pick someone to invite.';
      const cand = eligibleCrewFor(ctx.game, ctx.actor.id, maxExtra, m.crewIds ?? []).find((c) => c.id === cid);
      return cand?.eligible ? true : (cand?.reason ?? 'Cannot invite right now.');
    },
    minutes: 5,
    perform(ctx) {
      const m = missionOf(ctx.world);
      const cid = ctx.variant?.key;
      if (!m || !cid) return;
      const crewIds = [...new Set([...(m.crewIds ?? []), cid])];
      const name = ctx.game.world.characters[cid]?.name ?? cid;
      ctx.game.emit('spacecraft.mission', {
        mission: {
          ...m,
          crewIds,
          stageLog: [...m.stageLog, `${name} joined the crew manifest.`],
        },
      });
      ctx.game.narrate(`${name} joins the crew manifest aboard ${m.vehicleLabel}.`, 'good');
    },
  });

  api.action({
    id: 'spacecraft.crew-remove',
    label: 'Remove crew member',
    category: 'Travel',
    description: 'Stand down a crew member before ignition.',
    visible(ctx) {
      if (!ctx.actor.isPlayer) return false;
      const m = missionOf(ctx.world);
      return !!m && (m.phase === 'prep' || m.phase === 'fueled') && (m.crewIds?.length ?? 0) > 0;
    },
    variants(ctx) {
      const m = missionOf(ctx.world);
      return (m?.crewIds ?? []).map((cid) => ({
        key: cid,
        label: `Remove ${ctx.game.world.characters[cid]?.name ?? cid}`,
        description: 'Remove from the upcoming flight.',
      }));
    },
    minutes: 2,
    perform(ctx) {
      const m = missionOf(ctx.world);
      const cid = ctx.variant?.key;
      if (!m || !cid) return;
      const crewIds = (m.crewIds ?? []).filter((id) => id !== cid);
      const name = ctx.game.world.characters[cid]?.name ?? cid;
      ctx.game.emit('spacecraft.mission', {
        mission: {
          ...m,
          crewIds,
          stageLog: [...m.stageLog, `${name} stepped off the crew manifest.`],
        },
      });
      ctx.game.narrate(`${name} steps down from the ${m.vehicleLabel} manifest.`, 'info');
    },
  });

  api.action({
    id: 'spacecraft.portal-invite',
    label: 'Invite portal companion',
    category: 'Travel',
    description: 'Ask a companion to accompany you through the Realm Portal.',
    visible: (ctx) => !!ctx.actor.isPlayer && isMagicSpaceEnabled(ctx.game) && ctx.place.tags.includes('realm-portal'),
    variants(ctx) {
      const current = portalCrewOf(ctx.world);
      return eligibleCrewFor(ctx.game, ctx.actor.id, MAX_PORTAL_CREW, current)
        .filter((c) => c.eligible)
        .map((c) => ({
          key: c.id,
          label: `Invite ${c.name}`,
          description: `Familiarity ${Math.round(c.familiarity)} · ready to cross.`,
        }));
    },
    available(ctx) {
      const cid = ctx.variant?.key;
      if (!cid) return 'Choose a companion.';
      const current = portalCrewOf(ctx.world);
      const cand = eligibleCrewFor(ctx.game, ctx.actor.id, MAX_PORTAL_CREW, current).find((c) => c.id === cid);
      return cand?.eligible ? true : (cand?.reason ?? 'Unavailable.');
    },
    minutes: 5,
    perform(ctx) {
      const cid = ctx.variant?.key;
      if (!cid) return;
      const next = [...new Set([...portalCrewOf(ctx.world), cid])].slice(0, MAX_PORTAL_CREW);
      ctx.game.emit('spacecraft.portal-crew', { ids: next });
      ctx.game.narrate(`${ctx.game.world.characters[cid]?.name ?? cid} agrees to step through the portal with you.`, 'good');
    },
  });

  api.action({
    id: 'spacecraft.portal-dismiss',
    label: 'Dismiss portal companion',
    category: 'Travel',
    description: 'Part ways with a companion currently traveling with you through portals.',
    visible: (ctx) => !!ctx.actor.isPlayer && portalCrewOf(ctx.world).length > 0,
    variants(ctx) {
      return portalCrewOf(ctx.world).map((cid) => ({
        key: cid,
        label: `Dismiss ${ctx.game.world.characters[cid]?.name ?? cid}`,
        description: 'No longer follows through realm portals.',
      }));
    },
    minutes: 2,
    perform(ctx) {
      const cid = ctx.variant?.key;
      if (!cid) return;
      const next = portalCrewOf(ctx.world).filter((id) => id !== cid);
      ctx.game.emit('spacecraft.portal-crew', { ids: next });
      ctx.game.narrate(`${ctx.game.world.characters[cid]?.name ?? cid} stays behind.`, 'info');
    },
  });

  api.action({
    id: 'spacecraft.settle-colonist',
    label: 'Settle habitat colonist',
    category: 'Travel',
    description: 'Assign an accompanying crew member to live inside a completed habitat dome, boosting local ISRU and surveys.',
    visible(ctx) {
      if (!ctx.actor.isPlayer) return false;
      const g = groundAt(ctx.world, ctx.place.id);
      if (!g || g.id === 'earth' || g.id === 'open-space') return false;
      const domes = habitatDomesOnGround(ctx.world, g.id);
      if (!domes.length) return false;
      const settled = colonyResidentsOf(ctx.world);
      const m = missionOf(ctx.world);
      const pool = new Set<Id>([
        ...(m?.phase === 'landed' && m.targetGround === g.id ? (m.crewIds ?? []) : []),
        ...portalCrewOf(ctx.world),
        ...ctx.game.presentAt(ctx.place.id, ctx.actor.id).map((c) => c.id),
      ]);
      return [...pool].some((cid) => !settled[cid] && !ctx.world.characters[cid]?.isPlayer && !ctx.world.characters[cid]?.flags.dead);
    },
    variants(ctx) {
      const g = groundAt(ctx.world, ctx.place.id);
      if (!g) return [];
      const domes = habitatDomesOnGround(ctx.world, g.id);
      const settled = colonyResidentsOf(ctx.world);
      const m = missionOf(ctx.world);
      const pool = new Set<Id>([
        ...(m?.phase === 'landed' && m.targetGround === g.id ? (m.crewIds ?? []) : []),
        ...portalCrewOf(ctx.world),
        ...ctx.game.presentAt(ctx.place.id, ctx.actor.id).map((c) => c.id),
      ]);
      const out: { key: string; label: string; description: string }[] = [];
      for (const cid of pool) {
        const ch = ctx.world.characters[cid];
        if (!ch || ch.isPlayer || ch.flags.dead || settled[cid]) continue;
        for (const dome of domes) {
          out.push({
            key: `${cid}~${dome.id}`,
            label: `Settle ${ch.name} in ${dome.name}`,
            description: '+25% local ISRU & survey yield on this ground.',
          });
        }
      }
      return out;
    },
    minutes: 15,
    perform(ctx) {
      const g = groundAt(ctx.world, ctx.place.id);
      const [cid, domeId] = (ctx.variant?.key ?? '').split('~');
      if (!g || !cid || !domeId) return;
      const dome = habitatDomesOnGround(ctx.world, g.id).find((d) => d.id === domeId);
      const ch = ctx.world.characters[cid];
      if (!dome || !ch) return;
      const role = nextColonistRole(ctx.world, g.id);
      const resident: ColonyResident = {
        charId: cid,
        groundId: g.id,
        houseId: dome.houseId,
        placeId: dome.placeId,
        role,
        settledAt: ctx.game.world.time,
        originHomeId: ch.homeId ?? null,
      };
      ctx.game.emit('spacecraft.colonist-settle', { resident });
      const entry: LoreEntry = {
        id: `colony:${g.id}:${cid}`,
        title: `First Settlers: ${ch.name} on ${g.name}`,
        category: 'Colony',
        body: `${ch.name} took up residence inside ${dome.name} as ${role}, anchoring a lasting outpost on ${g.name}.`,
        t: ctx.game.world.time,
      };
      ctx.game.emit('lore.add', { entry });
      ctx.game.narrate(`${ch.name} settles into ${dome.name} on ${g.name} as ${role} (+25% local ISRU & survey yield).`, 'good');
      ctx.game.remember(ctx.actor.id, [cid], `Settled ${ch.name} inside ${dome.name} on ${g.name}.`, { kind: 'life', salience: 7 });
    },
  });

  api.action({
    id: 'spacecraft.recall-colonist',
    label: 'Recall colonist from dome',
    category: 'Travel',
    description: 'Recall a settled colonist so they can board your return flight home.',
    visible(ctx) {
      if (!ctx.actor.isPlayer) return false;
      const g = groundAt(ctx.world, ctx.place.id);
      return !!g && colonistsOnGround(ctx.world, g.id).length > 0;
    },
    variants(ctx) {
      const g = groundAt(ctx.world, ctx.place.id);
      return colonistsOnGround(ctx.world, g?.id ?? null).map((r) => ({
        key: r.charId,
        label: `Recall ${ctx.world.characters[r.charId]?.name ?? r.charId}`,
        description: `Currently settled as ${r.role}.`,
      }));
    },
    minutes: 10,
    perform(ctx) {
      const cid = ctx.variant?.key;
      if (!cid) return;
      const name = ctx.world.characters[cid]?.name ?? cid;
      ctx.game.emit('spacecraft.colonist-recall', { charId: cid });
      const m = missionOf(ctx.world);
      if (m && m.phase === 'landed') {
        const vDef = [...vehiclesFor(ctx.game), ...ROCKET_VEHICLES].find((v) => v.id === m.vehicleId);
        const maxExtra = Math.max(0, (vDef?.crewCap ?? 1) - 1);
        const crewIds = m.crewIds ?? [];
        if (!crewIds.includes(cid) && crewIds.length < maxExtra) {
          ctx.game.emit('spacecraft.mission', {
            mission: {
              ...m,
              crewIds: [...crewIds, cid],
              stageLog: [...m.stageLog, `${name} boarded from the habitat for the return trip.`],
            },
          });
        }
      }
      ctx.game.narrate(`${name} packs their gear and steps out of the habitat dome, ready to travel.`, 'info');
    },
  });
}
