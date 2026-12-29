// Drawing on walls and signs: by hand, stroke by stroke, saved with the world and seen by everyone in it. Setting-free:
// what there is to draw with follows from how far a world has got, and what comes of it from its laws.
import { MINUTES_PER_DAY, owns, type ActionCtx, type Game, type Id, type Json, type ModDefinition } from '@lifesim/engine';
import { isAsleep, registerActionCategory, say, snowOn, weatherOver, worldPositionOf } from '@lifesim/mod-core-life';
import type { LawDef } from '@lifesim/mod-governments';
import {
  closedPlaces,
  drawingOf,
  drawingsOf,
  fitWork,
  TROUBLE,
  WHERE,
  whyNot,
  without,
  withFound,
  withTownWork,
  withWork,
  type Drawing,
  type Found,
  type TownWork,
  type Work,
} from './drawings';
import { ASKS } from './asking';
import { metresOf } from './strokes';
import { ITEMS, SCRUBBER, toolOf, TOOLS, toolsHeld, type DrawingTool } from './tools';
import { MOTIFS, WORDS, type MotifDef, type WallWords } from './motifs';
import { drawingNow, TOWN, TOWN_STEP, townDraws } from './townsfolk';
import { answerFor, TROUBLE_LINES, WALLS_LAW } from './trouble';

export * from './asking';
export * from './drawings';
export * from './motifs';
export * from './strokes';
export * from './townsfolk';
export * from './tools';
export * from './trace';
export * from './trouble';

/** How long somebody was at it, by how much they drew: the variants of `drawing.draw`, in minutes. */
export const SPELLS = { quick: 10, while: 25, long: 50 } as const;
export type Spell = keyof typeof SPELLS;
export const spellOf = (metres: number): Spell => (metres < 8 ? 'quick' : metres < 40 ? 'while' : 'long');
export const DRAW = 'drawing.draw';
export const drawKey = (work: Pick<Work, 'strokes' | 'w' | 'h'>): string => `${DRAW}||${spellOf(metresOf(work.strokes, work.w, work.h))}`;
/** How near a wall you have to be to work on it. */
const NEAR_M = 6;

/** What the view has ready to go up, for the next `drawing.draw`. It leaves the browser only as that action's `prepared`. */
let ready: Omit<Work, 'by'> | null = null;
export const readyWork = (work: Omit<Work, 'by'> | null): void => void (ready = work);

/** Drawings within a few steps of where somebody stands, nearest first. */
export function drawingsNear(game: Game, who: Id, metres = NEAR_M): Drawing[] {
  const at = worldPositionOf(game.world, who);
  if (!at || at.room !== null) return [];
  const far = (d: Drawing) => Math.hypot(d.x - at.x, d.z - at.z);
  return drawingsOf(game.world)
    .filter((d) => (!d.town || d.found) && far(d) <= metres)
    .sort((a, b) => far(a) - far(b));
}
/** The ones somebody would rather not see. */
const NONE: readonly number[] = [];
export const hiddenFrom = (game: Game, who: Id): readonly number[] =>
  (game.world.characters[who]?.flags.hiddenDrawings as number[] | undefined) ?? NONE;

const washes = (game: Game, d: Drawing) => !!toolOf(game, d.tool)?.washes;
const what = (game: Game, d: Drawing) =>
  d.sign
    ? 'painted sign'
    : d.what
      ? `${d.what.replace(/^(a|an|the) /, '')} on the wall`
      : `${(toolOf(game, d.tool)?.label ?? 'paint').toLowerCase()} on the wall`;
const madeBy = (game: Game, who: Id, d: Drawing) => (d.by === who ? 'yours' : game.world.characters[d.by] ? `by ${game.displayName(who, d.by)}` : 'nobody knows whose'); // prettier-ignore

/** Uses up some of what it was drawn with. */
function useUp(game: Game, who: Id, tool: DrawingTool, metres: number): void {
  if (!tool.metres) return;
  const used = { ...((game.world.characters[who]?.flags.drawnWith as Record<Id, number> | undefined) ?? {}) };
  const sum = (used[tool.item] ?? 0) + metres;
  const empty = Math.min(Math.floor(sum / tool.metres), game.has(who, tool.item));
  if (empty > 0) game.give(who, tool.item, -empty);
  used[tool.item] = Math.round(sum - empty * tool.metres);
  game.setFlag(who, 'drawnWith', used);
}

export const drawing: ModDefinition = {
  id: 'drawing',
  name: 'Drawing',
  version: '0.1.0',
  description: 'Paint your own sign, or draw, chalk and spray on walls. It stays there, until the rain or somebody with a brush gets to it.',
  requires: { 'core-life': '^0.3.2' },
  optional: { combat: '^0.2.0', governments: '^0.1.0' },
  settings: [
    {
      id: ASKS,
      label: 'Have drawings thought up by your picture AI',
      type: 'boolean',
      default: false,
      description:
        'Adds a line to the drawing board where you say what it should be. Your own picture server (see the AI & Art setup) makes a picture, and it is turned into strokes for you to change and draw. Nothing is sent until you ask.',
    },
  ],
  setup(api) {
    const tools = api.defineRegistry<DrawingTool>('drawing-tools');
    for (const t of TOOLS) tools.add(t);
    const motifs = api.defineRegistry<MotifDef>('drawing-motifs');
    for (const m of MOTIFS) motifs.add(m);
    const words = api.defineRegistry<WallWords>('wall-words');
    for (const w of WORDS) words.add(w);
    for (const i of ITEMS) if (!api.content.items.has(i.id)) api.item(i);
    for (const [id, lines] of Object.entries(TROUBLE_LINES)) api.text(id, lines);
    const law = api.isLoaded('governments') && api.isLoaded('combat');
    if (law) api.registry<LawDef>('laws').add(WALLS_LAW);
    registerActionCategory(api, { id: 'Drawing', group: 'living', order: 127, description: 'Signs, walls, and what is on them' });
    api.worldOption({
      id: WHERE,
      label: 'Drawing on walls',
      type: 'select',
      default: 'everywhere',
      anytime: true,
      options: [
        { value: 'everywhere', label: 'Anywhere' },
        { value: 'own', label: 'Only on what is yours' },
        { value: 'nobody', label: 'Nowhere' },
      ],
      description: 'Where players can draw, chalk and spray. Owners can keep others off their own walls either way.',
    });
    api.worldOption({
      id: TROUBLE,
      label: 'Graffiti can get you into trouble',
      type: 'boolean',
      default: true,
      anytime: true,
      description: 'Where there are laws, being seen drawing on somebody else’s wall can mean a fine or a cell.',
    });

    api.worldOption({
      id: TOWN,
      label: 'People in town draw too',
      type: 'boolean',
      default: true,
      anytime: true,
      description: 'They dress up the signs of the places they work at, chalk on walls, and spray them at night.',
    });

    // Another player's browser can send these too, so each checks for itself what it is given.
    api.event<Work>({
      id: 'drawing.made',
      noise: true,
      reduce(world, d) {
        const next = withWork(world, d);
        if (next) world.flags.drawings = next as unknown as Json;
      },
    });
    api.event<TownWork>({
      id: 'drawing.town',
      noise: true,
      reduce(world, d) {
        const next = withTownWork(world, d);
        if (next) world.flags.drawings = next as unknown as Json;
      },
    });
    api.event<Found>({
      id: 'drawing.found',
      noise: true,
      reduce(world, d) {
        const next = withFound(world, d);
        if (next) world.flags.drawings = next as unknown as Json;
      },
    });
    api.event<{ ids: number[] }>({
      id: 'drawing.gone',
      noise: true,
      reduce(world, d) {
        if (!Array.isArray(d.ids) || !world.flags.drawings) return;
        world.flags.drawings = without(world, d.ids) as unknown as Json;
      },
    });
    api.event<{ who: Id; place: Id; closed: boolean }>({
      id: 'drawing.closed',
      noise: true,
      reduce(world, d) {
        if (!owns(world.places[d.place], d.who)) return;
        const rest = closedPlaces(world).filter((p) => p !== d.place);
        world.flags.undrawable = d.closed ? [...rest, d.place] : rest;
      },
    });

    api.system({
      id: 'drawing.weather',
      every: 60,
      run(game) {
        const wet = weatherOver(game.world)?.id === 'rain' || snowOn(game.world);
        const gone = drawingsOf(game.world).filter((d) => {
          const age = game.world.time - d.at;
          return !d.sign && washes(game, d) && ((wet && age >= 60) || age > 21 * MINUTES_PER_DAY);
        });
        if (gone.length) game.emit('drawing.gone', { ids: gone.map((d) => d.n) });
      },
    });

    api.system({ id: 'drawing.town', every: TOWN_STEP, run: townDraws });

    const me = (ctx: ActionCtx) => ctx.actor.id;
    const base = { category: 'Drawing' } as const;
    // Done by hand in the views you walk about in; those hand over what was drawn.
    api.action({
      ...base,
      id: DRAW,
      label: 'Draw',
      listed: false,
      visible: (ctx) => !!ctx.actor.isPlayer && toolsHeld(ctx.game, me(ctx)).length > 0,
      variants: () => Object.keys(SPELLS).map((key) => ({ key, label: 'Draw' })),
      available: (ctx) => (ctx.game.option(WHERE) === 'nobody' ? 'Drawing on walls is switched off in this world.' : true),
      minutes: (ctx) => SPELLS[ctx.variant?.key as Spell] ?? SPELLS.quick,
      prepare: async () => {
        const work = ready;
        ready = null;
        return (work ?? undefined) as unknown as Json | undefined;
      },
      perform(ctx) {
        const { game } = ctx;
        const who = me(ctx);
        const work = ctx.prepared && typeof ctx.prepared === 'object' ? fitWork({ ...(ctx.prepared as object), by: who }) : null;
        const tool = work && toolOf(game, work.tool);
        if (!work || !tool || !game.has(who, tool.item)) return game.narrate('You look at the wall for a while, and nothing comes to you.', 'info');
        const no = whyNot(game.world, who, work.place, work.sign);
        if (no) return game.narrate(no, 'warn');
        const at = worldPositionOf(game.world, who);
        if (at && Math.hypot(at.x - work.x, at.z - work.z) > NEAR_M + work.w / 2) return game.narrate('You are too far from that wall now.', 'warn');
        game.emit('drawing.made', work);
        const made = drawingsOf(game.world).at(-1);
        if (!made || made.by !== who || made.strokes !== work.strokes) return;
        const metres = metresOf(work.strokes, work.w, work.h);
        useUp(game, who, tool, metres);
        game.addStats(who, { 'need.fun': Math.min(16, 5 + metres / 5), 'need.energy': -Math.min(6, 1 + metres / 15) });
        game.narrate(
          say(game, work.sign ? 'drawing.sign' : 'drawing.done', { place: game.world.places[work.place ?? '']?.name ?? '' }, { who }),
          'good',
        );
        if (law) answerFor(game, who, made, SPELLS[ctx.variant?.key as Spell] ?? SPELLS.quick);
      },
    });

    const near = (ctx: ActionCtx) => (ctx.actor.isPlayer ? drawingsNear(ctx.game, me(ctx)) : []);
    const chosen = (ctx: ActionCtx) => drawingOf(ctx.game.world, Number(ctx.variant?.key));
    api.action({
      ...base,
      id: 'drawing.clean',
      label: 'Get a drawing off the wall',
      visible: (ctx) => near(ctx).length > 0,
      variants: (ctx) =>
        near(ctx).map((d) => ({
          key: String(d.n),
          label: d.sign ? 'Take the painted sign down' : `Scrub off the ${what(ctx.game, d)} (${madeBy(ctx.game, me(ctx), d)})`,
        })),
      available(ctx) {
        const d = chosen(ctx);
        if (!d) return 'It is gone.';
        if (d.sign) return owns(ctx.game.world.places[d.place ?? ''], me(ctx)) || 'The sign belongs to somebody else.';
        if (!washes(ctx.game, d) && !ctx.game.has(me(ctx), SCRUBBER)) return 'It takes a bucket and a scrubbing brush.';
        return ctx.game.stat(me(ctx), 'need.energy') >= 5 || 'You are too tired to scrub.';
      },
      minutes(ctx) {
        const d = chosen(ctx);
        if (!d) return 5;
        const hard = washes(ctx.game, d) ? 0.4 : 1;
        return d.sign ? 10 : Math.round((10 + Math.min(50, metresOf(d.strokes, d.w, d.h) * 1.2)) * hard);
      },
      perform(ctx) {
        const { game } = ctx;
        const d = chosen(ctx);
        if (!d) return;
        const who = me(ctx);
        const underTheirHands = d.town && drawingNow(game.world, d.by) === d;
        game.emit('drawing.gone', { ids: [d.n] });
        if (!d.sign) game.addStats(who, { 'need.energy': -5, 'need.hygiene': -4 });
        const owner = game.world.places[d.place ?? '']?.owner;
        const theirs = owner && owner !== who && d.by !== who ? game.world.characters[owner] : undefined;
        if (theirs && !theirs.isPlayer) game.relate(theirs.id, who, { 'rel.affection': 3 });
        if (underTheirHands) game.relate(d.by, who, { 'rel.affection': -5 });
        game.narrate(d.sign ? 'You take it down. The old name is still underneath.' : say(game, 'drawing.cleaned', {}, { who }), 'info');
      },
    });
    /** Theirs, and they are here to be told so: at the wall this minute, or in the same room as you. */
    const praised = (ctx: ActionCtx) => {
      const { game } = ctx;
      const indoors = worldPositionOf(game.world, me(ctx))?.room !== null;
      const beside = near(ctx);
      return drawingsOf(game.world).filter((d) => {
        const maker = d.found ? game.world.characters[d.by] : undefined;
        if (!maker || isAsleep(game, maker) || (maker.flags.praised as number[] | undefined)?.includes(d.n)) return false;
        return drawingNow(game.world, maker.id) === d ? beside.includes(d) : indoors && maker.location === ctx.place.id;
      });
    };
    api.action({
      ...base,
      id: 'drawing.praise',
      label: 'Say you like what somebody drew',
      visible: (ctx) => praised(ctx).length > 0,
      variants: (ctx) =>
        praised(ctx).map((d) => ({
          key: String(d.n),
          label: `Tell ${ctx.game.displayName(me(ctx), d.by)} you like ${d.sign ? 'the sign they painted' : `their ${what(ctx.game, d)}`}`,
        })),
      minutes: 5,
      perform(ctx) {
        const { game } = ctx;
        const d = chosen(ctx);
        const maker = d && game.world.characters[d.by];
        if (!maker) return;
        game.relate(maker.id, me(ctx), { 'rel.affection': 4, 'rel.trust': 1 });
        const was = ((maker.flags.praised as number[] | undefined) ?? []).filter((n) => drawingOf(game.world, n));
        game.setFlag(maker.id, 'praised', [...was, d.n]);
        game.narrate(
          say(
            game,
            drawingNow(game.world, maker.id) ? 'drawing.praised-now' : 'drawing.praised',
            { name: game.displayName(me(ctx), maker.id) },
            { who: maker.id },
          ),
          'good',
        );
      },
    });
    api.action({
      ...base,
      id: 'drawing.hide',
      label: 'Don’t show me a drawing',
      visible: (ctx) => near(ctx).some((d) => d.by !== me(ctx)),
      variants: (ctx) =>
        near(ctx)
          .filter((d) => d.by !== me(ctx))
          .map((d) => ({
            key: String(d.n),
            label: `${hiddenFrom(ctx.game, me(ctx)).includes(d.n) ? 'Show' : 'Hide'} the ${what(ctx.game, d)} (${madeBy(ctx.game, me(ctx), d)})`,
            description: 'Only for you. Everyone else still sees it.',
          })),
      minutes: 0,
      perform(ctx) {
        const { game } = ctx;
        const n = Number(ctx.variant?.key);
        const was = hiddenFrom(game, me(ctx));
        // Those that are gone need no hiding.
        const still = was.filter((k) => k !== n && drawingOf(game.world, k));
        game.setFlag(me(ctx), 'hiddenDrawings', was.includes(n) ? still : [...still, n]);
      },
    });
    api.action({
      ...base,
      id: 'drawing.walls',
      label: (ctx) =>
        closedPlaces(ctx.game.world).includes(ctx.place.id) ? 'Let others draw on your walls' : 'Keep others from drawing on your walls',
      visible: (ctx) => !!ctx.actor.isPlayer && owns(ctx.place, me(ctx)) && ctx.game.option(WHERE) === 'everywhere' && !!ctx.game.world.seats,
      minutes: 0,
      perform(ctx) {
        const closed = !closedPlaces(ctx.game.world).includes(ctx.place.id);
        ctx.game.emit('drawing.closed', { who: me(ctx), place: ctx.place.id, closed });
        ctx.game.narrate(closed ? 'Nobody but you can draw on it now.' : 'Anybody can draw on it now.', 'info');
      },
    });

    api.text('drawing.done', [
      'You step back to look. It is yours, and it is up there for everyone.',
      'Your arm aches and there is colour on your sleeve. It looks right.',
      'Closer to it than you meant to be, you have to walk backwards to see what you have done.',
    ]);
    api.text('drawing.sign', [
      'You climb down and look up. {place} has a sign made by hand now.',
      'The last letter is a little smaller than the first. Nobody will mind but you.',
    ]);
    api.text('drawing.praised', ['{name} looks at the wall as if somebody else had done it, and smiles.', '“That? It took me ten minutes.” It took longer than that. {name} is pleased.', '“You’re the first to say so,” says {name}, and stands a little straighter.']); // prettier-ignore
    api.text('drawing.praised-now', ['{name} doesn’t turn round. “Wait until it’s done.” But the next line is a braver one.', '“Is it? The left side is wrong.” {name} goes on, and doesn’t change the left side.']); // prettier-ignore
    api.text('drawing.cleaned', ['It comes off a streak at a time. What is left could be the weather.', 'You scrub until the wall is wet and only a wall.', 'Your knuckles are raw, and you can still see where it was if you know.']); // prettier-ignore
  },
};
