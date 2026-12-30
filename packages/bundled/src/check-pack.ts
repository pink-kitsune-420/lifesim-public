// The pack validator (T-802): checks a pack that is well-formed (packToMod passed) against the world it will join.
// Catches unknown tags, places nobody can reach, routines that can't happen, and references to things that don't
// exist. Errors mean something will not load or work; warnings are probably mistakes.
import { Game, isOpen, MINUTES_PER_DAY, type Content, type Hours, type Place } from '@lifesim/engine';
import type { Pack } from './packs';
import { auditJsonPackCoherence } from './pack-audit';

export interface PackIssue {
  severity: 'error' | 'warning';
  /** Where in the pack: "places[0].tags", "people[1].routine[2]". */
  where: string;
  message: string;
}

/** Place tags the bundled mods read (see docs/MODDING.md). A setting's own places add theirs. */
export const PLACE_TAGS = [
  'home',
  'dorm',
  'bed',
  'shower',
  'public-shower',
  'kitchen',
  'tv',
  'spare-room',
  'park',
  'outdoors',
  'gym',
  'cafe',
  'bar',
  'library',
  'laundry',
  'bank',
  'clinic',
  'hospital',
  'college',
  'driving-school',
  'paid-parking',
  'secure-parking',
  'swimming',
  'boats',
  'apothecary',
  'tavern',
  'medbay',
  'smithy',
  'cantina',
  'lounge',
  'salon',
  'stage',
  'theater',
  'theatre',
  'market',
  'spa',
  'hotel',
  'inn',
  'club',
  'court',
  'hall',
  'civic',
  'conclave',
  'tribunal',
  'wellness',
  'dispensary',
  'alchemist',
  'role:venue',
  'role:pharmacy',
  'role:workshop',
  'role:court',
  'role:stage',
  'role:market',
  'role:sanitation',
  'role:lodging',
  'role:park',
  'role:clinic',
];
export const PLACE_TAG_PREFIXES = ['shop:', 'study:', 'vehicles:'];
/** Item tags the bundled mods read, besides `sold:<what>`. */
export const ITEM_TAGS = ['food', 'snack', 'served', 'groceries', 'medicine', 'outfit', 'furniture'];

/**
 * Check `pack` against `content` (the mods it will load with, the pack itself left out) and a fresh world of
 * `scenarioId`.
 */
export function checkPack(pack: Pack, content: Content, scenarioId: string): PackIssue[] {
  const issues: PackIssue[] = [];
  const error = (where: string, message: string) => issues.push({ severity: 'error', where, message });
  const warn = (where: string, message: string) => issues.push({ severity: 'warning', where, message });
  const world = Game.create(content, scenarioId, { seed: 1, player: { name: 'Check', pronouns: 'they', age: 30 } }).world;

  const places = new Map<string, Place>([...Object.entries(world.places), ...pack.places.map((p) => [p.id, p] as const)]);
  const districtIds = new Set([...Object.keys(world.districts), ...pack.districts.map((d) => d.id)]);
  for (const [index, board] of pack.boards.entries()) {
    if (!Array.from(places.values()).some((p) => board.venues.some((tag) => p.tags.includes(tag))))
      error('boards[' + index + '].venues', 'No eligible venue in this setting.');
  }
  const people = new Set([...Object.keys(world.characters), ...pack.people.map((p) => p.id)]);
  const worldTags = new Set(Object.values(world.places).flatMap((p) => p.tags));
  const knownPlaceTag = (t: string) => PLACE_TAGS.includes(t) || worldTags.has(t) || PLACE_TAG_PREFIXES.some((p) => t.startsWith(p));
  const allItems = [...content.items.all(), ...pack.items];
  const itemTags = new Set([...ITEM_TAGS, ...content.items.all().flatMap((i) => i.tags)]);
  const sold = new Set(allItems.flatMap((i) => i.tags.filter((t) => t.startsWith('sold:')).map((t) => t.slice(5))));
  const shops = new Set([...places.values()].flatMap((p) => p.tags.filter((t) => t.startsWith('shop:')).map((t) => t.slice(5))));
  const stat = (id: string) => !!content.stats.get(id);

  // ---- places: tags, and whether anyone can get there ----
  pack.places.forEach((p, i) => {
    const w = `places[${i}]`;
    for (const t of p.tags) {
      if (t.startsWith('shop:') && !sold.has(t.slice(5)))
        warn(`${w}.tags`, `"${t}": no item is tagged "sold:${t.slice(5)}", so the shop sells nothing`);
      else if (t.startsWith('study:') && !stat(t.slice(6))) warn(`${w}.tags`, `"${t}": there is no stat "${t.slice(6)}" to study`);
      else if (!knownPlaceTag(t)) warn(`${w}.tags`, `"${t}" isn't a tag any loaded mod reads${hint(t, [...PLACE_TAGS, ...worldTags])}`);
    }
    if (!districtIds.has(p.district)) error(`${w}.district`, `"${p.district}" isn't a district in this world (${[...districtIds].join(', ')})`);
    if (!p.public && !p.owner && !p.hidden) warn(w, `"${p.id}" is private with no owner, so nobody can go there; make it public or hidden`);
    if (p.hours && neverOpen(p.hours)) warn(`${w}.hours`, `"${p.id}" is never open`);
  });

  // ---- items ----
  pack.items.forEach((it, i) => {
    const w = `items[${i}]`;
    for (const t of it.tags) {
      if (t.startsWith('sold:')) {
        if (!shops.has(t.slice(5))) warn(`${w}.tags`, `"${t}": no place is tagged "shop:${t.slice(5)}", so nobody sells it`);
      } else if (!itemTags.has(t)) warn(`${w}.tags`, `"${t}" isn't an item tag any loaded mod reads${hint(t, [...itemTags])}`);
    }
    for (const s of Object.keys(it.effects?.stats ?? {}))
      if (!stat(s))
        error(
          `${w}.effects.stats`,
          `"${s}" isn't a stat${hint(
            s,
            content.stats.all().map((x) => x.id),
          )}`,
        );
    const cond = it.effects?.condition?.id;
    if (cond && !content.conditions.get(cond)) warn(`${w}.effects.condition`, `"${cond}" isn't a condition any loaded mod defines`);
    if (it.tags.includes('served') && !pack.texts[`served.${it.id}`] && !content.texts.get(`served.${it.id}`))
      warn(w, `served item "${it.id}" has no "served.${it.id}" text, so the player gets a plain line`);
  });

  // ---- people and their routines ----
  pack.people.forEach((n, i) => {
    const w = `people[${i}]`;
    if (!places.has(n.home)) error(`${w}.home`, `"${n.home}" isn't a place in this world or the pack`);
    for (const t of n.traits)
      if (!content.traits.get(t))
        warn(
          `${w}.traits`,
          `"${t}" isn't a trait${hint(
            t,
            content.traits.all().map((x) => x.id),
          )}`,
        );
    if (!n.routine.length) warn(`${w}.routine`, `${n.name} has no routine, so they never leave home`);
    n.routine.forEach((b, j) => {
      const wb = `${w}.routine[${j}]`;
      const place = places.get(b.at);
      if (!place) error(wb, `"${b.at}" isn't a place in this world or the pack`);
      if (!b.days.length) warn(wb, 'has no days');
      if (b.from === b.to) warn(wb, 'starts and ends at the same time');
      // Staff come in before opening and stay after closing; only a block with no open minute at all is wrong.
      if (b.busy && place?.hours) {
        const closed = b.days.find((d) => closedThroughout(place.hours!, d, b.from, b.to));
        if (closed !== undefined) warn(wb, `working at ${place.name} on ${DAYS[closed]} from ${clock(b.from)}, but it's closed the whole time`);
      }
      n.routine.forEach((o, k) => {
        if (k <= j) return;
        const day = b.days.find((d) => o.days.includes(d) && overlaps(b.from, b.to, o.from, o.to));
        if (day !== undefined) warn(wb, `overlaps routine[${k}] on ${DAYS[day]}: they can't be in two places`);
      });
    });
  });

  // ---- ties and jobs ----
  pack.ties.forEach((t, i) => {
    for (const who of [t.a, t.b]) if (!people.has(who)) error(`ties[${i}]`, `"${who}" isn't a person in this world or the pack`);
  });
  pack.jobs.forEach((j, i) => {
    const w = `jobs[${i}]`;
    const place = places.get(j.placeId);
    if (!place) error(`${w}.place`, `"${j.placeId}" isn't a place in this world or the pack`);
    if (j.skill && !stat(j.skill))
      error(
        `${w}.skill`,
        `"${j.skill}" isn't a stat${hint(
          j.skill,
          content.stats.all().map((x) => x.id),
        )}`,
      );
    j.shifts.forEach((s, k) => {
      const closed = place?.hours ? s.days.find((d) => closedThroughout(place.hours!, d, s.from, s.to)) : undefined;
      if (closed !== undefined)
        warn(`${w}.shifts[${k}]`, `${DAYS[closed]} ${clock(s.from)}–${clock(s.to)}: ${place!.name} is closed the whole shift`);
    });
  });

  // ---- universal worldBindings & living-world / media extensions ----
  if (pack.worldBindings) {
    for (const [role, ids] of Object.entries(pack.worldBindings)) {
      if (!Array.isArray(ids)) continue;
      ids.forEach((pid, idx) => {
        if (!places.has(pid)) warn(`worldBindings.${role}[${idx}]`, `"${pid}" isn't a place in this world or pack`);
      });
    }
  }
  const seenExt = new Set<string>();
  const checkUniqueExt = (section: string, list: readonly { id: string }[] | undefined) => {
    list?.forEach((entry, i) => {
      const key = `${section}:${entry.id}`;
      if (seenExt.has(key)) error(`${section}[${i}].id`, `duplicate id "${entry.id}"`);
      seenExt.add(key);
    });
  };
  checkUniqueExt('businesses', pack.businesses);
  checkUniqueExt('laws', pack.laws);
  checkUniqueExt('mediaChannels', pack.mediaChannels);
  checkUniqueExt('mediaGenres', pack.mediaGenres);
  checkUniqueExt('movieReels', pack.movieReels);

  // ---- World Atlas regions & regionRoutes ----
  if (pack.regions?.length || pack.regionRoutes?.length) {
    const regionMap = new Map<string, typeof pack.regions extends (infer T)[] | undefined ? T : never>();
    const knownGrounds = new Set([
      ...Object.keys((world.flags.grounds as Record<string, unknown> | undefined) ?? {}),
      ...(pack.grounds ?? []).map((g) => g.id),
    ]);
    pack.regions?.forEach((r, i) => {
      const w = `regions[${i}]`;
      if (regionMap.has(r.id)) error(`${w}.id`, `duplicate region id "${r.id}"`);
      regionMap.set(r.id, r);
      for (const did of r.districtIds ?? []) {
        if (!districtIds.has(did)) error(`${w}.districtIds`, `"${did}" isn't a district in this world or pack`);
      }
      if (r.groundId && knownGrounds.size > 0 && !knownGrounds.has(r.groundId)) {
        warn(`${w}.groundId`, `"${r.groundId}" isn't a ground in this world or pack`);
      }
    });
    pack.regions?.forEach((r, i) => {
      const w = `regions[${i}]`;
      if (!r.parentId) return;
      if (!regionMap.has(r.parentId)) {
        error(`${w}.parentId`, `"${r.parentId}" isn't a region in this pack`);
        return;
      }
      const seen = new Set<string>([r.id]);
      let cur = regionMap.get(r.parentId);
      while (cur) {
        if (seen.has(cur.id)) {
          error(`${w}.parentId`, `cycle detected in region hierarchy at "${cur.id}"`);
          break;
        }
        seen.add(cur.id);
        cur = cur.parentId ? regionMap.get(cur.parentId) : undefined;
      }
    });
    const seenRoutes = new Set<string>();
    pack.regionRoutes?.forEach((rt, i) => {
      const w = `regionRoutes[${i}]`;
      if (seenRoutes.has(rt.id)) error(`${w}.id`, `duplicate route id "${rt.id}"`);
      seenRoutes.add(rt.id);
      if (!regionMap.has(rt.from)) error(`${w}.from`, `"${rt.from}" isn't a region in this pack`);
      if (!regionMap.has(rt.to)) error(`${w}.to`, `"${rt.to}" isn't a region in this pack`);
      if (rt.from === rt.to) error(w, `"from" and "to" cannot both be "${rt.from}"`);
      if (!(rt.distanceKm > 0)) error(`${w}.distanceKm`, 'must be > 0');
      if (!(rt.travelMinutes > 0)) error(`${w}.travelMinutes`, 'must be > 0');
    });
  }

  // ---- Composable modular jobRoles ----
  if (pack.jobRoles?.length) {
    const validEmp = new Set(['shift', 'freelance', 'owner']);
    const seenRoles = new Set<string>();
    pack.jobRoles.forEach((role, i) => {
      const w = `jobRoles[${i}]`;
      if (seenRoles.has(role.id)) error(`${w}.id`, `duplicate job role id "${role.id}"`);
      seenRoles.add(role.id);
      if (!role.tasks.length) error(`${w}.tasks`, 'must contain at least one task block');
      if (!role.employmentModes.length || role.employmentModes.some((m) => !validEmp.has(m))) {
        error(`${w}.employmentModes`, 'must only use shift, freelance, or owner');
      }
      if (!(role.wagePerHour >= 0)) error(`${w}.wagePerHour`, 'must be >= 0');
    });
  }

  for (const msg of auditJsonPackCoherence(pack)) {
    warn('worldProfile', msg);
  }
  return issues;
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const clock = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
/** Closed for every quarter hour of a block on day `d` (a block ending before it starts runs past midnight). */
function closedThroughout(h: Hours, d: number, from: number, to: number): boolean {
  const len = to > from ? to - from : to + MINUTES_PER_DAY - from;
  for (let m = 0; m < len; m += 15) if (isOpen(h, d * MINUTES_PER_DAY + from + m)) return false;
  return true;
}
const neverOpen = (h: Hours) => (h.days !== undefined && h.days.length === 0) || h.open === h.close;
/** Two windows in one day (an end before the start wraps past midnight). */
function overlaps(a1: number, a2: number, b1: number, b2: number): boolean {
  const span = (f: number, t: number): [number, number][] =>
    t > f
      ? [[f, t]]
      : [
          [f, 1440],
          [0, t],
        ];
  return span(a1, a2).some(([x1, x2]) => span(b1, b2).some(([y1, y2]) => x1 < y2 && y1 < x2));
}

/** " (did you mean "cafe"?)" for a close match. */
function hint(word: string, known: string[]): string {
  let best = '';
  let bestD = Infinity;
  for (const k of new Set(known)) {
    const d = distance(word, k);
    if (d < bestD) [best, bestD] = [k, d];
  }
  return best && bestD <= Math.max(2, Math.floor(word.length / 3)) ? ` (did you mean "${best}"?)` : '';
}

function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j]!;
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length]!;
}
