// Those who belong to the place where people are held: whoever has the keys, and whoever decides.
import type { Character, Game, Id } from '@lifesim/engine';
import { MONEY } from '@lifesim/mod-core-life';
import { courtOf, jailOf, jailPlace, type JailDef } from './jails';

const FIRST = ['Ada', 'Bertram', 'Clem', 'Dorrit', 'Enid', 'Frank', 'Greta', 'Hob', 'Ines', 'Jory', 'Maud', 'Otto', 'Pearl', 'Silas'];
const LAST = ['Ashdown', 'Birch', 'Crane', 'Dunmore', 'Fennick', 'Grubb', 'Holloway', 'Larch', 'Moss', 'Pike', 'Quill', 'Rook'];
const DAYS = [0, 1, 2, 3, 4, 5, 6];
export const keeperId = (j: JailDef): Id => `keeper.${j.id}`;
export const judgeId = (j: JailDef): Id => `judge.${j.id}`;
/** They are always where the cells are. */
export const isKeeper = (id: Id): boolean => id.startsWith('keeper.');
export const isStaff = (id: Id): boolean => isKeeper(id) || id.startsWith('judge.');
const there = (game: Game, j: JailDef, id: Id): Character | undefined => {
  const c = game.world.characters[id];
  return c && c.location === jailPlace(game, j)?.id ? c : undefined;
};
/** Whoever has the keys, if they are there. */
export const jailer = (game: Game, j = jailOf(game)): Character | undefined => there(game, j, keeperId(j));
export const judge = (game: Game, j = jailOf(game)): Character | undefined => there(game, j, judgeId(j));

function meet(
  game: Game,
  j: JailDef,
  id: Id,
  as: { role: string; looks: string; main: string; trim: string; doing: string },
  age: number,
  fact: string,
): void {
  const place = jailPlace(game, j);
  if (!place || game.world.characters[id]) return;
  let n = 7;
  for (const ch of `${game.world.seed}|${id}`) n = (Math.imul(n, 31) + ch.charCodeAt(0)) >>> 0;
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
      } as never,
    } satisfies Character,
  });
}
/** Whoever has the keys, from the first time somebody comes in there: till then the town knows nothing of them. */
export function meetKeeper(game: Game, j = jailOf(game)): void {
  if (j.keeper && j.long.as === 'cell') meet(game, j, keeperId(j), j.keeper, 34, 'has the keys to');
}
/** Whoever decides, from the first time somebody is heard. */
export function meetJudge(game: Game, j = jailOf(game)): void {
  const as = courtOf(game).judge;
  if (as) meet(game, j, judgeId(j), { ...as, doing: 'reading through what comes next' }, 48, 'hears people at');
}
