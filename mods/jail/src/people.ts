// Those who belong to the place where people are held: whoever has the keys, and whoever decides.
import { minuteOfDay, type Character, type Game, type Id } from '@lifesim/engine';
import { MONEY } from '@lifesim/mod-core-life';
import { courtOf, courtPlace, jailOf, jailPlace, type JailDef } from './jails';

const FIRST = ['Ada', 'Bertram', 'Clem', 'Dorrit', 'Enid', 'Frank', 'Greta', 'Hob', 'Ines', 'Jory', 'Maud', 'Otto', 'Pearl', 'Silas'];
const LAST = ['Ashdown', 'Birch', 'Crane', 'Dunmore', 'Fennick', 'Grubb', 'Holloway', 'Larch', 'Moss', 'Pike', 'Quill', 'Rook'];
const DAYS = [0, 1, 2, 3, 4, 5, 6];
export const keeperId = (j: JailDef): Id => `keeper.${j.id}`;
/** And the one who has them at night. */
export const nightKeeperId = (j: JailDef): Id => `${keeperId(j)}.night`;
export const judgeId = (j: JailDef): Id => `judge.${j.id}`;
/** They are always where the cells are. */
export const isKeeper = (id: Id): boolean => id.startsWith('keeper.');
export const isStaff = (id: Id): boolean => isKeeper(id) || id.startsWith('judge.');
/** Whoever decides is where people are heard, everybody else where the cells are. */
const whereabouts = (game: Game, j: JailDef, id: Id) => (isKeeper(id) ? jailPlace(game, j) : courtPlace(game, j));
const there = (game: Game, j: JailDef, id: Id): Character | undefined => {
  const c = game.world.characters[id];
  return c && c.location === whereabouts(game, j, id)?.id ? c : undefined;
};
/** From seven in the morning the one, from nine at night the other. */
const night = (game: Game): boolean => minuteOfDay(game.world.time) < 7 * 60 || minuteOfDay(game.world.time) >= 21 * 60;
/** Whoever has the keys right now, if they are there. */
export function jailer(game: Game, j = jailOf(game)): Character | undefined {
  const [day, late] = [there(game, j, keeperId(j)), there(game, j, nightKeeperId(j))];
  return night(game) ? (late ?? day) : (day ?? late);
}
/** Whether they are asleep in the back, with the other one on duty. */
export const offDuty = (game: Game, id: Id): boolean => isKeeper(id) && !!jailer(game) && jailer(game)!.id !== id;

/** What they are like: whether they let things pass, listen at the door, or can be talked round. */
export type Temper = 'kind' | 'strict' | 'greedy' | 'easy';
const TEMPERS: readonly Temper[] = ['kind', 'strict', 'greedy', 'easy'];
const numberOf = (game: Game, id: Id): number => {
  let n = 7;
  for (const ch of `${game.world.seed}|${id}`) n = (Math.imul(n, 31) + ch.charCodeAt(0)) >>> 0;
  return n;
};
export function temperOf(game: Game, id: Id): Temper {
  const own = TEMPERS[(numberOf(game, id.replace(/\.night$/, '')) >>> 5) % 4]!;
  // The two of them are never alike.
  return id.endsWith('.night') ? TEMPERS[(TEMPERS.indexOf(own) + 1 + ((numberOf(game, id) >>> 5) % 3)) % 4]! : own;
}
/** How readily they hear what is going on in a cell. */
const HEARS: Readonly<Record<Temper, number>> = { kind: 0.3, strict: 0.55, greedy: 0.4, easy: 0.25 };
/** Whoever is awake at night goes round, and is at the other end of the corridor most of the time. */
export const hears = (game: Game, k: Character): number => HEARS[temperOf(game, k.id)] * (night(game) ? 0.4 : 1);
/** In the small hours most of them nod off. */
export const dozing = (game: Game, k: Character): boolean => {
  const at = minuteOfDay(game.world.time);
  return (at >= 22 * 60 || at < 6 * 60) && temperOf(game, k.id) !== 'strict';
};
export const judge = (game: Game, j = jailOf(game)): Character | undefined => there(game, j, judgeId(j));

function meet(
  game: Game,
  j: JailDef,
  id: Id,
  as: { role: string; looks: string; main: string; trim: string; doing: string },
  age: number,
  fact: string,
  more: Record<string, unknown> = {},
): void {
  const place = whereabouts(game, j, id);
  if (!place || game.world.characters[id]) return;
  const n = numberOf(game, id);
  const pronouns = n & 1 ? 'she' : 'he';
  game.emit('character.add', {
    character: {
      id,
      name: `${FIRST[(n >>> 3) % FIRST.length]} ${LAST[(n >>> 9) % LAST.length]}`,
      descriptor: as.looks,
      pronouns,
      age: age + ((n >>> 14) % 24),
      lod: 'abstract',
      location: place.id,
      homeId: place.id,
      stats: { [MONEY]: 380 },
      inventory: {},
      conditions: {},
      traits: ['patient'],
      routine: [{ days: DAYS, from: 0, to: 23 * 60 + 55, at: place.id, doing: as.doing }],
      flags: {
        // Dressed as the watch is.
        patrolGuard: { areaId: '', slot: 0, role: as.role, eraStyle: '', uniformMain: as.main, uniformTrim: as.trim },
        job: as.role,
        facts: [`${pronouns} ${fact} ${place.name}`],
        ...more,
      } as never,
    } satisfies Character,
  });
}
/** Whoever has the keys, from the first time somebody comes in there: till then the town knows nothing of them. */
export function meetKeeper(game: Game, j = jailOf(game)): void {
  if (!j.keeper || j.long.as !== 'cell') return;
  meet(game, j, keeperId(j), j.keeper, 34, 'has the keys to');
  meet(game, j, nightKeeperId(j), { ...j.keeper, role: `${j.keeper.role}, nights` }, 26, 'has the keys at night to', { sleep: { from: 7, to: 21 } });
}
/** Whoever decides, from the first time somebody is heard. */
export function meetJudge(game: Game, j = jailOf(game)): void {
  const as = courtOf(game).judge;
  if (as) meet(game, j, judgeId(j), { ...as, doing: 'reading through what comes next' }, 48, 'hears people at');
}
