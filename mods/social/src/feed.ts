// The phone's feed (T-605), drawn into the phone mod's slot: what people the player follows have posted, and what the
// player has heard. Built only from what the player could know: posts by people whose name and number they have (or
// public notices), and facts in their own knowledge that they believe. Never secrets, never strangers' news.

import { MINUTES_PER_DAY, SLOTS, type Game, type Id, type ModApi } from '@lifesim/engine';
import { phoneOf, phonePost, stamp } from '@lifesim/mod-phone';
import { factsKnownBy } from './gossip';

const FRESH = 14 * MINUTES_PER_DAY;

/** Does `viewer` follow `who`: know their name and have their number? */
const follows = (game: Game, viewer: Id, who: Id) => {
  const f = game.rel(viewer, who).flags;
  return f.knowsName === true && f.hasNumber === true;
};

export function feedFor(game: Game, viewer: Id): { t: number; text: string; note: string }[] {
  const now = game.world.time;
  const items: { t: number; text: string; note: string }[] = [];
  for (const p of phoneOf(game).posts) {
    if (p.by === viewer) continue;
    if (p.by && !(game.world.characters[p.by] && follows(game, viewer, p.by))) continue;
    items.push({ t: p.t, text: p.by ? `${game.char(p.by).name}: ${p.text}` : p.text, note: stamp(now, p.t) });
  }
  for (const f of factsKnownBy(game, viewer)) {
    const k = f.known.find((x) => x.who === viewer)!;
    if (k.how === 'own' || k.believes === false || f.secret || f.about.includes(viewer) || now - k.t > FRESH) continue;
    const from =
      k.from && game.world.characters[k.from] && game.rel(viewer, k.from).flags.knowsName ? game.char(k.from).name.split(' ')[0] : 'someone';
    items.push({ t: k.t, text: f.text, note: `you heard it from ${from}` });
  }
  return items.sort((a, b) => b.t - a.t).slice(0, 15);
}

export function registerFeed(api: ModApi): void {
  if (!api.isLoaded('phone')) return;
  // People post their good news.
  api.on('social.bond', (ev, game) => {
    const d = ev.data as { a: Id; b: Id; kind: string };
    const [a, b] = [game.char(d.a), game.char(d.b)];
    if (d.kind === 'couple') phonePost(game, a.id, `Me and ${b.name}. It's official.`, [a.id, b.id]);
    if (d.kind === 'friends') phonePost(game, a.id, `A photo with ${b.name}, both of you squinting into the sun: "This one."`, [a.id, b.id]);
  });
  api.panel({
    id: 'social.feed',
    slot: SLOTS.phone,
    order: 20,
    render(game, ctx) {
      if (!game.world.characters[ctx.viewer]?.isPlayer) return null;
      const items = feedFor(game, ctx.viewer);
      return {
        title: 'Feed',
        blocks: items.length
          ? [{ type: 'list', items: items.map((i) => ({ text: i.text, note: i.note })) }]
          : [{ type: 'text', text: 'Nothing yet. Swap numbers with people to see what they post.', tone: 'muted' }],
      };
    },
  });
}
