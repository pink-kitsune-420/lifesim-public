// The moments round a fight where there is something to decide: squared up to someone, two people fighting in front of
// you, or being asked to account for yourself. One list for every view to show.
import { money, type ActionCtx, type Game, type Id, type ModApi } from '@lifesim/engine';
import { MONEY } from '@lifesim/mod-core-life';
import { chargeOf, custodyOffer, keeperOf, payFine, serveTime, slipAway } from './aftermath';
import { boutOf, weaponOf } from './bout';
import { brawlOf, partThem, stayOut } from './brawls';
import { backDown, comeToBlows, couldFace, mayBolt, squareUp, standoffOf, talkDown } from './quarrels';
import { BARE_HANDS, styles, styleTrouble } from './styles';
import { anyoneCanFight } from './violence';

export interface Tense {
  kind: 'standoff' | 'brawl' | 'law';
  title: string;
  text: string;
  /** Who it is with: one, or the two who are at it. */
  with: Id[];
  choices: { key: string; label: string; reason: string | null; /** There is no taking this one back. */ grave: boolean }[];
}
const CHOICES: Record<Tense['kind'], readonly string[]> = {
  standoff: ['combat.back', 'combat.calm', 'combat.attack'],
  brawl: ['combat.part', 'combat.stayout'],
  law: ['combat.fine', 'combat.cell', 'combat.slip'],
};

/** What there is to decide right now, or null. */
export function tenseHere(game: Game): Tense | null {
  const me = game.player;
  if (boutOf(game.world)) return null;
  const s = standoffOf(game.world);
  const w = brawlOf(game.world);
  const c = chargeOf(game, me.id);
  const kind = s?.who === me.id ? 'standoff' : c?.caught ? 'law' : w && !w.let && w.place === me.location ? 'brawl' : null;
  if (!kind) return null;
  const choices = CHOICES[kind].flatMap((action) =>
    game.options(me.id, { action }).map((o) => ({
      key: o.key,
      label: o.label.replace(/^[^:]*: /, ''),
      reason: o.enabled ? null : (o.reason ?? 'Not now.'),
      grave: action === 'combat.attack',
    })),
  );
  if (kind === 'standoff') {
    const v = game.vars(s!.foe);
    const text = {
      scared: `${v.They} want${v.s} none of this.`,
      steady: `${v.They} ${v.is} waiting to see what you do.`,
      angry: s!.by === 'them' ? `${v.They} came looking for you.` : `${v.They} ${v.is} ready for you.`,
    }[s!.mood];
    return { kind, title: `Face to face with ${v.name}.`, text, with: [s!.foe], choices };
  }
  if (kind === 'law') {
    const called = keeperOf(game, game.player.location).called;
    return { kind, title: `${called[0]!.toUpperCase()}${called.slice(1)}.`, text: `They want an answer for ${c!.what}.`, with: [], choices };
  }
  const [a, b] = [game.vars(w!.a).name, game.vars(w!.b).name];
  return { kind, title: 'A fight.', text: `${a![0]!.toUpperCase()}${a!.slice(1)} and ${b} are at each other.`, with: [w!.a, w!.b], choices };
}

export function registerTense(api: ModApi, unfit: (game: Game, who: Id) => string | null): void {
  const facing = (ctx: ActionCtx) => {
    const s = standoffOf(ctx.game.world);
    return s?.who === ctx.actor.id ? s : null;
  };
  const held = (ctx: ActionCtx) => (ctx.actor.isPlayer ? chargeOf(ctx.game, ctx.actor.id)?.caught : false);
  const base = { category: 'Arms', minutes: 0, urgency: () => -1 } as const;

  api.action({
    ...base,
    id: 'combat.face',
    label: (ctx) => `Square up to ${ctx.game.displayName(ctx.actor.id, ctx.target!.id)}`,
    description: 'Make it plain you want a fight. Nobody is hit yet, and you can still step back.',
    target: 'character',
    // Never guessed at from something typed, and always last.
    explicitTarget: true,
    priority: 99,
    visible: (ctx) => !!ctx.actor.isPlayer && anyoneCanFight(ctx.game) && !boutOf(ctx.game.world) && !standoffOf(ctx.game.world),
    available: (ctx) =>
      couldFace(ctx.game, ctx.actor.id, ctx.target!) &&
      ![brawlOf(ctx.game.world)?.a, brawlOf(ctx.game.world)?.b].includes(ctx.target!.id) &&
      (unfit(ctx.game, ctx.actor.id) ?? true),
    perform: (ctx) => void mayBolt(ctx.game, squareUp(ctx.game, ctx.actor.id, ctx.target!.id)),
  });
  api.action({
    ...base,
    id: 'combat.back',
    label: (ctx) => (facing(ctx)?.by === 'them' ? 'Walk away' : 'Step back'),
    visible: (ctx) => !!facing(ctx),
    perform: (ctx) => backDown(ctx.game),
  });
  api.action({
    ...base,
    id: 'combat.calm',
    label: 'Talk it out',
    visible: (ctx) => facing(ctx)?.by === 'them',
    perform: (ctx) => talkDown(ctx.game),
  });
  api.action({
    ...base,
    id: 'combat.attack',
    label: 'Attack',
    searchOnly: true,
    visible: (ctx) => !!facing(ctx),
    variants(ctx) {
      const { game, actor } = ctx;
      const { them } = game.vars(facing(ctx)!.foe) as { them: string };
      const drawn = styles(game).filter((s) => s.weapons.length && !styleTrouble(game, actor.id, s, true));
      return [
        { key: BARE_HANDS, label: `Hit ${them}` },
        ...drawn.map((s) => {
          const w = weaponOf(
            game,
            s.weapons.find((id) => game.has(actor.id, id) > 0)!,
          );
          return { key: s.id, label: `Use your ${w?.label.toLowerCase() ?? s.label.toLowerCase()} on ${them}` };
        }),
      ];
    },
    available: (ctx) => unfit(ctx.game, ctx.actor.id) ?? true,
    perform: (ctx) => void comeToBlows(ctx.game, 'you', ctx.variant!.key),
  });

  const fighting = (ctx: ActionCtx) => {
    const w = brawlOf(ctx.game.world);
    return !!ctx.actor.isPlayer && !!w && w.place === ctx.actor.location;
  };
  api.action({ ...base, id: 'combat.part', label: 'Get between them', visible: fighting, perform: (ctx) => partThem(ctx.game, ctx.actor.id) });
  api.action({
    ...base,
    id: 'combat.stayout',
    label: 'Stay out of it',
    visible: (ctx) => fighting(ctx) && !brawlOf(ctx.game.world)!.let,
    perform: (ctx) => stayOut(ctx.game),
  });

  api.action({
    ...base,
    id: 'combat.fine',
    label: (ctx) => `Pay the fine (${money(chargeOf(ctx.game, ctx.actor.id)?.fine ?? 0)})`,
    visible: (ctx) => !!held(ctx) && ctx.game.content.stats.has(MONEY),
    // Where nobody is held, they take what there is.
    available: (ctx) =>
      ctx.game.stat(ctx.actor.id, MONEY) >= chargeOf(ctx.game, ctx.actor.id)!.fine || !custodyOffer(ctx.game, ctx.actor.id) || 'You don’t have it.',
    perform: (ctx) => payFine(ctx.game, ctx.actor.id),
  });
  api.action({
    ...base,
    id: 'combat.cell',
    label: (ctx) => custodyOffer(ctx.game, ctx.actor.id) ?? 'Go with them',
    visible: (ctx) => !!held(ctx) && !!custodyOffer(ctx.game, ctx.actor.id),
    perform: (ctx) => serveTime(ctx.game, ctx.actor.id),
  });
  api.action({
    ...base,
    id: 'combat.slip',
    label: 'Run for it',
    visible: (ctx) => !!held(ctx),
    perform: (ctx) => slipAway(ctx.game, ctx.actor.id),
  });
}
