// The small things spells are made of. Each works on anyone, in a fight or out of one. Other mods add their own to the
// `spell-effects` registry and put them in spells beside these.
import type { Game, Id, ModApi } from '@lifesim/engine';
import {
  bindAll,
  bleeding,
  bloodOf,
  boutOf,
  changeFighter,
  giveLimb,
  harm,
  LIMB_NAMES,
  mend,
  missing,
  setBlood,
  STRAW,
  type Blow,
  type Harm,
  type HarmKind,
  type Side,
} from '@lifesim/mod-combat';
import { conditionOf, curseById, cursesOn } from './curses';
import type { SpellDef, SpellPart } from './spells';

export const AIR_WARDED = 'air-warded';

export interface CastCtx {
  game: Game;
  by: Id;
  on: Id;
  spell: SpellDef;
  /** 1 for a practised hand where magic is common. */
  strength: number;
  /** In a bout: which of the two it lands on. */
  side: Side | null;
  /** Filled in by effects: a blow that landed, and how far the other one was driven back. */
  blow?: Blow;
  push?: number;
}
export interface SpellEffect {
  id: Id;
  /** Whether it would do anything for them now. Left out: always. */
  useful?(game: Game, on: Id, part: SpellPart): boolean;
  /** Does it. Returns what happened in a few words after a name ("stops bleeding"), or null for nothing worth saying. */
  apply(ctx: CastCtx, part: SpellPart): string | null;
}

const of = (ctx: CastCtx, part: SpellPart) => (part.amount ?? 0) * ctx.strength;
const person = (game: Game, id: Id) => id !== STRAW && !!game.world.characters[id];
const hurts = (game: Game, who: Id) =>
  Object.keys((game.char(who).flags.medicalState as { injuries?: object } | undefined)?.injuries ?? {}).length > 0;

export const EFFECTS: readonly SpellEffect[] = [
  {
    id: 'staunch',
    useful: (game, on) => bleeding(game, on).length > 0,
    apply: ({ game, on }) => (person(game, on) && bindAll(game, on) ? 'the bleeding stops' : null),
  },
  {
    id: 'mend',
    useful: hurts,
    apply(ctx, part) {
      if (!person(ctx.game, ctx.on)) return null;
      const done = mend(ctx.game, ctx.on, of(ctx, part));
      return done.healed.length ? 'a wound closes and is gone' : done.eased.length ? 'the wound draws together' : null;
    },
  },
  {
    id: 'blood',
    useful: (game, on) => bloodOf(game, on) < 97,
    apply(ctx, part) {
      const was = bloodOf(ctx.game, ctx.on);
      if (was >= 97) return null;
      setBlood(ctx.game, ctx.on, Math.min(100, was + of(ctx, part)));
      return 'colour comes back';
    },
  },
  {
    id: 'breath',
    apply(ctx, part) {
      if (ctx.side) changeFighter(ctx.game, ctx.side, { breath: of(ctx, part) });
      else ctx.game.addStats(ctx.on, { 'need.energy': of(ctx, part) * 0.3 });
      return 'the breath comes back';
    },
  },
  {
    id: 'clear',
    apply(ctx, part) {
      if (!ctx.side || !(boutOf(ctx.game.world)?.[ctx.side].dazed ?? 0)) return null;
      changeFighter(ctx.game, ctx.side, { dazed: -of(ctx, part) });
      return 'the head clears';
    },
  },
  {
    id: 'breathe-water',
    useful: (game, on) => person(game, on) && !game.hasCondition(on, 'water-breathing'),
    apply(ctx, part) {
      if (!person(ctx.game, ctx.on)) return null;
      ctx.game.addCondition(ctx.on, 'water-breathing', Math.max(1, Math.round(of(ctx, part))));
      return 'the next breath tastes of the sea';
    },
  },
  {
    id: 'ward',
    useful: (game) => !!boutOf(game.world),
    apply(ctx, part) {
      if (!ctx.side) return null;
      changeFighter(ctx.game, ctx.side, { ward: Math.round(of(ctx, part)) });
      return 'the air thickens';
    },
  },
  {
    id: 'harm',
    apply(ctx, part) {
      if (!ctx.side) return null;
      const n = of(ctx, part) * (0.85 + ctx.game.rng.next() * 0.35);
      const what: Harm = { cut: 0, pierce: 0, blunt: 0, [(part.which ?? 'blunt') as HarmKind]: n };
      const zone = ['chest', 'chest', 'shoulders', 'biceps', 'abs'][Math.floor(ctx.game.rng.next() * 5)]!;
      const blow = harm(ctx.game, ctx.side, what, zone, n * 0.3);
      if (!blow) return null;
      ctx.blow = blow;
      return blow.warded && !blow.through ? 'it breaks on a ward' : blow.severity > 1 ? 'it hits hard' : 'it hits';
    },
  },
  {
    id: 'push',
    apply(ctx, part) {
      ctx.push = of(ctx, part);
      return 'it drives them back';
    },
  },
  {
    id: 'wind',
    apply(ctx, part) {
      if (ctx.side) changeFighter(ctx.game, ctx.side, { breath: -of(ctx, part) });
      return null;
    },
  },
  {
    id: 'daze',
    apply(ctx, part) {
      // Never the last straw by itself: a blow has to do that.
      const now = ctx.side ? (boutOf(ctx.game.world)?.[ctx.side].dazed ?? 0) : 0;
      if (ctx.side) changeFighter(ctx.game, ctx.side, { dazed: Math.max(0, Math.min(of(ctx, part), 97 - now)) });
      return null;
    },
  },
  {
    id: 'leech',
    apply(ctx, part) {
      const bout = boutOf(ctx.game.world);
      if (!ctx.side || !bout) return null;
      const got = Math.min(bout[ctx.side].breath, of(ctx, part));
      changeFighter(ctx.game, ctx.side, { breath: -got });
      changeFighter(ctx.game, ctx.side === 'you' ? 'them' : 'you', { breath: got });
      return 'the breath goes out of them';
    },
  },
  {
    id: 'curse',
    useful: (game, on, part) => person(game, on) && !cursesOn(game, on).some((c) => c.id === part.which),
    apply(ctx, part) {
      const curse = curseById(ctx.game, part.which ?? '');
      if (!curse || !person(ctx.game, ctx.on)) return null;
      ctx.game.addCondition(ctx.on, conditionOf(curse.id), Math.max(0.25, curse.hours * ctx.strength));
      return curse.slight ? 'the cold gets into their legs' : 'something settles on them like a coat';
    },
  },
  {
    id: 'lift',
    useful: (game, on) => cursesOn(game, on).some((c) => !c.slight),
    apply(ctx) {
      const on = cursesOn(ctx.game, ctx.on);
      for (const c of on) ctx.game.removeCondition(ctx.on, conditionOf(c.id));
      return on.length ? 'a weight goes that had been there so long it felt like part of the day' : null;
    },
  },
  {
    id: 'regrow',
    useful: (game, on) => missing(game, on).length > 0,
    apply(ctx) {
      const [limb] = missing(ctx.game, ctx.on);
      if (!limb) return null;
      giveLimb(ctx.game, ctx.on, limb);
      return `where there was nothing there is a ${LIMB_NAMES[limb]}, new and pink and whole`;
    },
  },
  {
    id: 'air-ward',
    useful: (game, on) => person(game, on) && !game.hasCondition(on, AIR_WARDED),
    apply(ctx, part) {
      if (!person(ctx.game, ctx.on)) return null;
      ctx.game.addCondition(ctx.on, AIR_WARDED, Math.max(2, Math.round(of(ctx, part))));
      return 'cool, bright air gathers around them like a bell';
    },
  },
];

export function registerEffects(api: ModApi): void {
  const reg = api.defineRegistry<SpellEffect>('spell-effects');
  for (const e of EFFECTS) reg.add(e);
}
const effectOf = (game: Game, id: Id) => game.content.customRegistry<SpellEffect>('spell-effects')?.get(id);

/** Whether a spell would do someone any good (or harm) right now. */
export const wouldHelp = (game: Game, spell: SpellDef, on: Id): boolean =>
  spell.parts.some((p) => {
    const e = effectOf(game, p.does);
    return !!e && (!e.useful || (on !== STRAW && e.useful(game, on, p)));
  });

export function applySpell(ctx: CastCtx): string[] {
  const said: string[] = [];
  for (const part of ctx.spell.parts) {
    // Once a fight is decided, the rest of the spell has nobody left to land on.
    if (ctx.blow?.winner) break;
    const words = effectOf(ctx.game, part.does)?.apply(ctx, part);
    if (words) said.push(words);
  }
  return said;
}
