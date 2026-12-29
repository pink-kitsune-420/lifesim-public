// People of the town draw too: a flower on the sign of the place they work at, a cat in chalk on a wall, a name at night.
// The rules say who, what, when and at which place. Where on its walls there is room for it is for the view to find.
import { inWindow, minuteOfDay, MINUTES_PER_DAY, routineAt, type Character, type Game, type Id, type ItemDef, type Place, type Rng, type World } from '@lifesim/engine'; // prettier-ignore
import { isDead, isLost } from '@lifesim/mod-combat';
import { diceFor, isAsleep, isStormy, ofThisAge, stayingPut } from '@lifesim/mod-core-life';
import { isPatrolGuard, lawAt } from '@lifesim/mod-governments';
import { closedPlaces, drawingsOf, TROUBLE, WHERE, type Drawing, type TownWork, type Where } from './drawings';
import { drawMotif, type MotifDef, type WallWords } from './motifs';
import { ITEMS, toolsOf, type DrawingTool } from './tools';

export const TOWN = 'drawing.town';
/** Whoever did it, nobody saw. */
export const SOMEBODY = 'somebody';
/** Minutes between two looks at what the town is up to. */
export const TOWN_STEP = 30;
/** Drawings begun in a day, in the whole town. */
const A_DAY = 2;
const A_NIGHT = 0.6;
/** The most that are up at once, and for how many days one is left. */
const mostUp = (walls: number) => Math.min(30, Math.ceil(walls * 0.9));
const DAYS = { sign: 400, wall: 45 } as const;

/** Who takes to it. Everyone else only now and then. */
const TAKES_TO_IT: Record<Id, number> = { creative: 6, curious: 2.5, flirty: 2, outgoing: 1.6, easygoing: 1.5, 'night-owl': 2, friendly: 1.3, shy: 0.7, ambitious: 0.5, hardworking: 0.5, grumpy: 0.3 }; // prettier-ignore
const keenness = (c: Character) => c.traits.reduce((k, t) => k * (TAKES_TO_IT[t] ?? 1), 1);

/** Somebody with a life of their own here. The watch has other things to do on a wall, and so has whoever isn’t themselves. */
const draws = (c: Character) => !c.isPlayer && !!c.routine && c.traits.length > 0 && !isPatrolGuard(c) && !isDead(c) && !isLost(c);

/** Places with walls onto a street that everyone may walk up to, and that nobody who plays has a say in. */
export function placesWithWalls(world: World): Place[] {
  const closed = closedPlaces(world);
  return Object.values(world.places).filter((p) => p.public && !p.hidden && !world.characters[p.owner ?? '']?.isPlayer && !closed.includes(p.id) && p.viewpoint !== 'exterior' && !p.tags.some((t) => t === 'park' || t === 'outdoors' || t === 'vehicle')); // prettier-ignore
}
/** Who spends most of their working week at each place. */
function keepers(world: World): Map<Id, Character> {
  const best = new Map<Id, { c: Character; hours: number }>();
  for (const c of Object.values(world.characters)) {
    if (c.isPlayer || !c.routine || isDead(c)) continue;
    const hours = new Map<Id, number>();
    for (const b of c.routine)
      if (b.busy) hours.set(b.at, (hours.get(b.at) ?? 0) + b.days.length * ((b.to - b.from + MINUTES_PER_DAY) % MINUTES_PER_DAY));
    for (const [at, n] of hours) if (n > (best.get(at)?.hours ?? 0)) best.set(at, { c, hours: n });
  }
  return new Map([...best].map(([at, { c }]) => [at, c]));
}
export const keeperOfPlace = (world: World, place: Id): Character | null => keepers(world).get(place) ?? null;

const pickOf = <T>(list: readonly T[], weight: (t: T) => number, dice: Rng): T | undefined => {
  let roll = dice.next() * list.reduce((n, t) => n + weight(t), 0);
  return list.find((t) => (roll -= weight(t)) <= 0) ?? list.at(-1);
};
const fits = (game: Game, it: { tags?: readonly string[] }) => ofThisAge(game, { tags: [...(it.tags ?? [])] } as unknown as ItemDef);

const LOOKS: Record<MotifDef['kind'], readonly DrawingTool['look'][]> = {
  sign: ['brush', 'light'],
  mark: ['chalk', 'charcoal', 'brush', 'spray', 'light'],
  tag: ['spray', 'charcoal', 'light', 'brush'],
  note: ['chalk', 'spray', 'charcoal', 'light', 'brush'],
};
/** Something to draw, all but who and where: null where the world has nothing to draw it with. */
function make(
  game: Game,
  kind: MotifDef['kind'],
  dice: Rng,
  name: string,
  lasting = false,
): Pick<TownWork, 'tool' | 'w' | 'h' | 'strokes' | 'what'> | null {
  const items = new Set(ITEMS.filter((i) => fits(game, i)).map((i) => i.id));
  const tools = toolsOf(game).filter(
    (t) => LOOKS[kind].includes(t.look) && !(lasting && t.washes) && (items.has(t.item) || fits(game, game.content.items.get(t.item) ?? {})),
  );
  // The first look that suits it comes up most.
  const tool = pickOf(tools, (t) => 1 / (1 + LOOKS[kind].indexOf(t.look)), dice);
  const motifs = (game.content.customRegistry<MotifDef>('drawing-motifs')?.all() ?? []).filter(
    (m) => m.kind === kind && fits(game, m) && (!m.broad || tool?.look === 'spray' || tool?.look === 'brush'),
  );
  const motif = pickOf(motifs, (m) => m.weight ?? 1, dice);
  if (!tool || !motif) return null;
  const lines = (game.content.customRegistry<WallWords>('wall-words')?.all() ?? []).filter((w) => fits(game, w)).flatMap((w) => w.lines);
  const words = kind === 'tag' ? name : kind === 'note' ? (lines[Math.floor(dice.next() * lines.length)] ?? name) : '';
  const made = drawMotif(motif, dice, tool.colors, tool.widths, words);
  return { tool: tool.id, ...made, what: words ? `“${words}”` : motif.what };
}

/** Names nobody was given at birth, for walls. */
const NICKS = ['Moss', 'Kite', 'Ozz', 'Rook', 'Nix', 'Vex', 'Pepper', 'Echo', 'Sorrel', 'Zip', 'Ember', 'Finch'];

const begin = (game: Game, work: Omit<TownWork, 'at' | 'until'>, at = game.world.time, minutes = 0) =>
  game.emit('drawing.town', { ...work, at, until: at + minutes });

const allowed = (game: Game) => game.option<boolean>(TOWN) !== false && (game.option(WHERE) as Where) !== 'nobody';
const wallsToo = (game: Game) => (game.option(WHERE) as Where) === 'everywhere';
const townOf = (world: World): Drawing[] => drawingsOf(world).filter((d) => d.town);
const signed = (world: World, place: Id) => drawingsOf(world).some((d) => d.sign && d.place === place);

/** What was there before anybody came to look: painted signs, and a few walls. */
function firstOnes(game: Game): void {
  const { world } = game;
  const dice = diceFor(game, 'drawing.first');
  const back = (days: number) => world.time - Math.floor((1 + dice.next() * days) * MINUTES_PER_DAY);
  const walls = placesWithWalls(world);
  const kept = keepers(world);
  for (const p of walls) {
    const keeper = kept.get(p.id);
    if (!keeper || dice.next() > Math.min(0.9, 0.4 * keenness(keeper))) continue;
    const it = make(game, 'sign', dice, keeper.name);
    if (it) begin(game, { by: keeper.id, place: p.id, sign: true, ...it }, back(200));
  }
  if (!wallsToo(game)) return;
  const people = Object.values(world.characters).filter(draws);
  // Always one not far from home, so that it is met early.
  const home = world.places[world.characters[world.playerId]?.homeId ?? '']?.district;
  const first = walls.find((p) => p.district === home) ?? walls[0];
  for (const p of walls) {
    if (dice.next() > 0.42 && p !== first) continue;
    const by = dice.next() < 0.5 ? pickOf(people, keenness, dice) : undefined;
    const kind = by ? (dice.next() < 0.75 ? 'mark' : 'note') : (['tag', 'mark', 'note'] as const)[Math.floor(dice.next() * 3)]!;
    // Not in chalk on the first: rain may have had it since.
    const it = make(game, kind, dice, NICKS[Math.floor(dice.next() * NICKS.length)]!, p === first);
    if (it) begin(game, { by: by?.id ?? SOMEBODY, place: p.id, ...(dice.next() < 0.4 ? { beside: true as const } : {}), ...it }, back(14));
  }
}

/** Half an hour of a town's drawing: what comes up, and what somebody has had enough of. */
export function townDraws(game: Game): void {
  if (!allowed(game)) return;
  const { world } = game;
  if (!world.flags.townDrew) {
    game.emit('flag.set', { key: 'townDrew', value: true });
    return firstOnes(game);
  }
  const dice = diceFor(game, 'drawing.town');
  const up = townOf(world);
  const gone = up.filter((d) => {
    const days = (world.time - d.at) / MINUTES_PER_DAY;
    if (days > DAYS[d.sign ? 'sign' : 'wall']) return true;
    if (d.sign || days < 2 || minuteOfDay(world.time) !== 8 * 60) return false;
    // Whoever keeps the place gets the bucket out one morning, sooner where it is against the law.
    const minds = game.option<boolean>(TROUBLE) && lawAt(game, d.place!, 'walls')?.value ? 0.12 : 0.04;
    return dice.next() < minds;
  });
  if (gone.length) game.emit('drawing.gone', { ids: gone.map((d) => d.n) });
  const walls = placesWithWalls(world);
  if (!wallsToo(game) || up.length - gone.length >= mostUp(walls.length)) return;
  const tod = minuteOfDay(world.time);
  const night = inWindow(tod, 23 * 60, 4 * 60);
  if (isStormy(world) || dice.next() > (night ? A_NIGHT * TOWN_STEP * (1 / 300) : (A_DAY * TOWN_STEP) / (15 * 60))) return;
  if (night) {
    const p = walls[Math.floor(dice.next() * walls.length)];
    const it = p && make(game, dice.next() < 0.7 ? 'tag' : 'mark', dice, NICKS[Math.floor(dice.next() * NICKS.length)]!);
    if (it) begin(game, { by: SOMEBODY, place: p.id, ...(dice.next() < 0.6 ? { beside: true as const } : {}), ...it });
    return;
  }
  const open = new Set(walls.map((p) => p.id));
  const free = Object.values(world.characters).filter((c) => {
    if (!draws(c) || !open.has(c.location) || c.activity || isAsleep(game, c) || stayingPut(c, world.time)) return false;
    return !routineAt(c, world.time)?.busy && routineAt(c, world.time + 45)?.at === c.location && !drawingNow(world, c.id);
  });
  const by = pickOf(free, keenness, dice);
  if (!by) return;
  const it = make(game, dice.next() < 0.75 ? 'mark' : 'note', dice, by.name.split(' ')[0]!);
  if (!it) return;
  begin(game, { by: by.id, place: by.location, ...it }, world.time, 40);
  const { name } = world.places[by.location]!;
  game.remember(by.id, [by.id], `${by.name.split(' ')[0]} drew ${it.what} on the wall of ${name}.`, { kind: 'event', salience: 3 });
}

/** What somebody is drawing at this moment. */
export const drawingNow = (world: World, who: Id): Drawing | undefined =>
  drawingsOf(world).find((d) => d.town && d.by === who && !d.sign && d.until !== undefined && d.until > world.time && d.at <= world.time);
