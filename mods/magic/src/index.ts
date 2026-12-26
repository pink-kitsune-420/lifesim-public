// Spells, healing and curses. Setting-free: a theme (see themes.ts) says how much magic a world has and what it is
// called there, and a setting lists who teaches it in the `spell-teachers` registry.
import { money, SLOTS, type ActionCtx, type ActionVariant, type Game, type Id, type ModDefinition, type Panel } from '@lifesim/engine';
import { MONEY, registerActionCategory, type AirSupply } from '@lifesim/mod-core-life';
import { boutOf, foeName, foeOf, other, STRAW, violenceOf, type FightEffect, type Trick, type TrickSource } from '@lifesim/mod-combat';
import { canAim, cantCast, cast, chanceOf, focusOf, knows, learn, MAGIC, magicSkill, spellHere, spellsHere, spellsOf } from './cast';
import { CURSED_FIGHTER, CURSES, cursesOn, registerCurse, type CurseDef } from './curses';
import { AIR_WARDED, registerEffects, wouldHelp } from './effects';
import { SPELLS, type SpellDef } from './spells';
import { rarityOf, registerThemes, themeOf } from './themes';

export * from './cast';
export * from './curses';
export * from './effects';
export * from './spells';
export * from './themes';

/** Someone who teaches, or a book that does. */
export interface SpellTeacher {
  id: Id;
  /** Who teaches it; leave out for a book. */
  who?: Id;
  /** The place a book is kept. */
  place?: Id;
  label?: string;
  spells: readonly Id[];
  /** What a lesson costs. */
  fee: number;
  /** What you need before any of it makes sense. */
  needs?: { stat: Id; min: number; reason: string };
  says?: string;
}

const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
const sentence = (parts: string[]) =>
  parts.length ? `${cap(parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]!)}.` : '';

/** Change how someone feels, on whichever scales this world keeps. */
const feel = (game: Game, who: Id, about: Id, by: Record<string, number>) =>
  game.relate(who, about, Object.fromEntries(Object.entries(by).filter(([axis]) => game.content.stats.has(axis))));

// ---- In a fight

const SPELLWORK: TrickSource = {
  id: 'spell',
  options(game, who, side) {
    const bout = boutOf(game.world);
    if (!bout || rarityOf(game) === 'none') return [];
    const foe = side === 'you' ? bout.foe : bout.who;
    return spellsOf(game, who).flatMap((s): Trick[] => {
      const at = canAim(s, 'foe') ? 'foe' : 'self';
      // Work that takes hours is no use now, and neither is an ill turn on a pile of straw. In the yard nobody curses anyone.
      if (!s.seconds || (at === 'foe' && !bout.real && s.school === 'shadow')) return [];
      const idle = !wouldHelp(game, s, at === 'foe' ? foe : who);
      if (idle && side === 'them') return [];
      const reason = cantCast(game, who, s) ?? (idle ? 'It would do nothing now.' : null);
      return [{ key: s.id, label: s.label, seconds: s.seconds, note: `${s.cost}`, reason, at, look: s.look, tint: s.tint }];
    });
  },
  use(game, side, key) {
    const bout = boutOf(game.world)!;
    const [by, foe] = side === 'you' ? [bout.who, bout.foe] : [bout.foe, bout.who];
    const s = spellHere(game, key);
    if (!s) return { said: 'Nothing happens.', worked: false };
    const at = canAim(s, 'foe') ? 'foe' : 'self';
    const res = cast(game, by, s, at === 'foe' ? foe : by, at === 'foe' ? other(side) : side);
    const who = side === 'you' ? 'You' : cap(foeName(game, bout.foe));
    const does = side === 'you' ? 'cast' : 'casts';
    if (!res.worked)
      return {
        said: side === 'you' ? `${s.label}: the words slip, and nothing comes.` : `${who} mutters something, and nothing comes.`,
        worked: false,
      };
    const blow = res.ctx?.blow;
    return {
      said: `${who} ${does} ${s.label.toLowerCase()}. ${sentence(res.did)}`.trim(),
      worked: true,
      ...(blow?.winner ? { winner: blow.winner, ending: blow.ending } : {}),
      ...(res.ctx?.push ? { push: res.ctx.push } : {}),
    };
  },
};

// ---- With nobody hurrying you

interface Casting {
  spell: SpellDef;
  on: Id;
}
function castings(ctx: ActionCtx): Casting[] {
  const { game, actor } = ctx;
  if (boutOf(game.world)?.who === actor.id) return [];
  const others = game.presentAt(actor.location, actor.id).filter((c) => c.age >= 18);
  return spellsOf(game, actor.id).flatMap((spell) => [
    ...(canAim(spell, 'self') && wouldHelp(game, spell, actor.id) ? [{ spell, on: actor.id }] : []),
    ...(canAim(spell, 'other') ? others.filter((c) => wouldHelp(game, spell, c.id)).map((c) => ({ spell, on: c.id })) : []),
  ]);
}
const asVariant = (game: Game, me: Id, c: Casting): ActionVariant => ({
  key: `${c.spell.id}>${c.on}`,
  label: `${c.spell.label}: ${c.on === me ? 'yourself' : game.displayName(me, c.on)}`,
});

function castQuietly(ctx: ActionCtx): void {
  const { game, actor } = ctx;
  const [id, on] = ctx.variant!.key.split('>') as [Id, Id];
  const s = spellHere(game, id);
  if (!s) return;
  const me = on === actor.id;
  const name = game.displayName(actor.id, on);
  const res = cast(game, actor.id, s, on);
  if (!res.worked) {
    game.narrate(`${s.label}. You do everything right, as far as you can tell, and nothing comes.`, 'info');
    return;
  }
  game.narrate(`${s.label}${me ? '' : `, for ${name}`}. ${sentence(res.did) || 'You feel it go.'}`, s.school === 'shadow' ? 'warn' : 'good');
  if (me) return;
  if (s.school !== 'shadow') {
    feel(game, on, actor.id, { 'rel.affection': 5, 'rel.familiarity': 3 });
    game.remember(on, [actor.id], `${cap(game.char(actor.id).name)} healed me.`, { kind: 'event', salience: 7 });
    return;
  }
  // Laying something on a person is an ill turn, and the clumsier you are the likelier they know whose it was.
  if (game.rng.next() > 0.25 + magicSkill(game, actor.id) / 130) {
    feel(game, on, actor.id, { 'rel.tension': 25, 'rel.affection': -15 });
    game.remember(on, [actor.id], `${cap(game.char(actor.id).name)} laid something on me. I felt it, and I saw their face.`, {
      kind: 'event',
      salience: 9,
    });
    game.narrate(`${cap(name)} looks up, straight at you. They know.`, 'bad');
  }
}

/** Lessons to be had here: people who are present, and books that are kept here. */
export function lessonsHere(game: Game, who: Id): { teacher: SpellTeacher; spell: SpellDef }[] {
  if (rarityOf(game) === 'none') return [];
  const here = game.char(who).location;
  const present = new Set(game.presentAt(here, who).map((c) => c.id));
  const all = game.content.customRegistry<SpellTeacher>('spell-teachers')?.all() ?? [];
  const out = all
    .filter((t) => (t.who ? present.has(t.who) : t.place === here))
    .flatMap((teacher) => teacher.spells.flatMap((id) => (knows(game, who, id) ? [] : [{ teacher, spell: spellHere(game, id) }])))
    .flatMap((l) => (l.spell ? [{ teacher: l.teacher, spell: l.spell }] : []));
  // Where magic is common, any library has a shelf of it.
  if (rarityOf(game) === 'common' && game.world.places[here]?.tags.includes('library')) {
    const book: SpellTeacher = { id: 'library', place: here, spells: [], fee: 0 };
    for (const spell of spellsHere(game))
      if (!knows(game, who, spell.id) && !out.some((l) => l.spell.id === spell.id)) out.push({ teacher: book, spell });
  }
  return out;
}
const lessonKey = (l: { teacher: SpellTeacher; spell: SpellDef }) => `${l.teacher.id}>${l.spell.id}`;
const lessonOf = (ctx: ActionCtx) => lessonsHere(ctx.game, ctx.actor.id).find((l) => lessonKey(l) === ctx.variant!.key);

export const magic: ModDefinition = {
  id: 'magic',
  name: 'Spells and curses',
  version: '0.1.0',
  description: 'Healing, wards, fire and frost, curses and how to lift them. How much magic there is, and what it is called, depends on the world.',
  requires: { 'core-life': '^0.3.2', combat: '^0.2.0' },
  tags: ['magic', 'combat', 'health'],
  setup(api) {
    const spells = api.defineRegistry<SpellDef>('spells');
    for (const s of SPELLS) spells.add(s);
    api.defineRegistry<SpellTeacher>('spell-teachers');
    api.defineRegistry<CurseDef>('curses');
    for (const c of CURSES) registerCurse(api, c);
    registerEffects(api);
    registerThemes(api);
    api.condition({
      id: AIR_WARDED,
      label: 'Air-warded',
      description: 'A woven envelope of fresh air holds steady against thin atmospheres and vacuum.',
      tone: 'good',
      category: 'physical',
    });
    api.registry<AirSupply>('air-supplies').add({
      id: 'air-ward-spell',
      label: 'Air ward',
      copes: 'none',
      has: (game, who) => game.hasCondition(who, AIR_WARDED),
    });
    api.registry<FightEffect>('fight-effects').add(CURSED_FIGHTER);
    api.registry<TrickSource>('fight-tricks').add(SPELLWORK);
    registerActionCategory(api, { id: 'Magic', group: 'living', order: 125, description: 'Spells, healing and curses' });
    api.stat({ id: MAGIC, label: 'Magic', kind: 'skill', skill: { category: 'Mental' }, min: 0, max: 100, initial: 0, format: 'level' });

    api.action({
      id: 'magic.cast',
      label: 'Cast a spell',
      category: 'Magic',
      primary: true,
      visible: (ctx) => !!ctx.actor.isPlayer && castings(ctx).length > 0,
      variants: (ctx) => castings(ctx).map((c) => asVariant(ctx.game, ctx.actor.id, c)),
      available(ctx) {
        const s = spellHere(ctx.game, ctx.variant!.key.split('>')[0]!);
        return s ? (cantCast(ctx.game, ctx.actor.id, s) ?? true) : 'Not here.';
      },
      minutes: (ctx) => spellHere(ctx.game, ctx.variant?.key.split('>')[0] ?? '')?.minutes ?? 5,
      perform: castQuietly,
    });
    api.action({
      id: 'magic.learn',
      label: 'Learn a spell',
      category: 'Magic',
      primary: true,
      visible: (ctx) => !!ctx.actor.isPlayer && lessonsHere(ctx.game, ctx.actor.id).length > 0,
      variants: (ctx) =>
        lessonsHere(ctx.game, ctx.actor.id).map((l) => ({
          key: lessonKey(l),
          label: `${l.spell.label}${l.teacher.fee ? ` (${money(l.teacher.fee)})` : ''}`,
        })),
      available(ctx) {
        const l = lessonOf(ctx);
        const { game: g, actor } = ctx;
        if (!l) return 'Nobody here teaches that.';
        const { fee, needs } = l.teacher;
        if (needs && g.stat(actor.id, needs.stat) < needs.min) return needs.reason;
        if (fee && g.stat(actor.id, MONEY) < fee) return `A lesson costs ${money(fee)}.`;
        if (magicSkill(g, actor.id) + 20 < l.spell.level) return 'You aren’t ready for that one. Practise what you know.';
        return g.stat(actor.id, 'need.energy') < 15 ? "You're too tired to learn anything." : true;
      },
      minutes: 120,
      perform(ctx) {
        const l = lessonOf(ctx);
        const { game: g, actor } = ctx;
        if (!l) return;
        if (l.teacher.fee) g.addStats(actor.id, { [MONEY]: -l.teacher.fee });
        learn(g, actor.id, l.spell.id);
        g.addStats(actor.id, { [MAGIC]: 2, 'need.energy': -8 });
        if (l.teacher.who) feel(g, l.teacher.who, actor.id, { 'rel.familiarity': 5, 'rel.affection': 2 });
        g.narrate(`${l.teacher.says ? `${l.teacher.says} ` : ''}You have learned ${l.spell.label.toLowerCase()}. ${l.spell.description}`, 'good');
        g.remember(actor.id, l.teacher.who ? [l.teacher.who] : [], `Learned ${l.spell.label.toLowerCase()}.`, { kind: 'skill', salience: 6 });
      },
    });

    api.panel({
      id: 'magic.spells',
      slot: SLOTS.me,
      order: 44,
      render(game, ctx) {
        const known = spellsOf(game, ctx.viewer);
        const on = cursesOn(game, ctx.viewer);
        if (!known.length && !on.length) return null;
        const theme = themeOf(game);
        const skill = magicSkill(game, ctx.viewer);
        const blocks: Panel['blocks'] = [
          {
            type: 'list',
            items: [
              ...(known.length ? [{ text: cap(theme.energy), note: `${Math.round(focusOf(game, ctx.viewer))} of 100` }] : []),
              ...on.map((c) => ({ text: c.label, note: c.description })),
              ...known.map((s) => ({
                text: s.label,
                note: `${theme.schools[s.school]} · costs ${s.cost} · works ${Math.round(chanceOf(skill, s.level) * 100)}% of the time`,
              })),
            ],
          },
        ];
        return { title: theme.craft, blocks };
      },
    });
  },
};

/** Whether someone here fights with spells: for views that want to show it. */
export const isCaster = (game: Game, who: Id): boolean =>
  who !== STRAW && violenceOf(game) !== 'training' && !!foeOf(game, who) && spellsOf(game, who).length > 0;
