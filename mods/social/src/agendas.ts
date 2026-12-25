// Agendas (T-403): residents want things, sometimes from you. A setting adds wants to the `agendas` registry; this
// module tracks them, offers the player a way to help when the want needs one, and when a want is resolved (or its
// deadline passes) changes the person's life: their routine, their money, where they live, when they sleep.

import { MONEY, type Budget, type Sleep } from '@lifesim/mod-core-life';
import { MINUTES_PER_DAY, type Game, type Id, type Json, type ModApi, type RoutineBlock, type World } from '@lifesim/engine';
import { phonePost } from '@lifesim/mod-phone';
import { addFact } from './gossip';
import { noteBeat } from './history';
import { AXES } from './index';

/** What a want resolving (or failing, or starting) does to someone's life. */
export interface LifeChange {
  /** Blocks added to their routine. */
  add?: RoutineBlock[];
  /** A whole new routine. */
  replace?: RoutineBlock[];
  /** Weekdays dropped from their working (busy) blocks. */
  drop?: number[];
  budget?: Partial<Budget>;
  home?: Id;
  /** A new sleep window, or null for the default. */
  sleep?: Sleep | null;
  /** News: becomes a gossip fact about them. */
  fact?: string;
}

export type WantHow =
  | {
      kind: 'ask';
      /** The player's option: "Help Sam Rivera build their coaching website" ({name} is filled in). */
      label: string;
      minutes: number;
      times: number;
      needs?: {
        familiarity?: number;
        trust?: number;
        stat?: [id: string, min: number, label: string];
        tag?: [tag: string, reason: string];
        item?: [id: Id, reason: string];
      };
    }
  | { kind: 'hours'; tag: string; n: number }
  | { kind: 'savings'; amount: number }
  | { kind: 'friend' };

export interface WantDef {
  id: string;
  who: Id;
  /** "apply for the evening art course at the library": after "wants to". */
  text: string;
  how: WantHow;
  /** Day it starts (default: from the beginning), with what changes then. */
  start?: number;
  begin?: LifeChange;
  /** Day it fails if not resolved, with what changes then. */
  deadline?: number;
  fail?: LifeChange;
  life: LifeChange;
}

export interface AgendaState {
  status: 'waiting' | 'open' | 'done' | 'failed';
  progress: number;
}

/** The want's text with `{their}` filled in: "your" on their own card, "my" in their memory, "her"/"their" for others. */
export const wantText = (w: WantDef, their: string) => w.text.replaceAll('{their}', their);

const store = (world: World) => (world.flags.agendas as unknown as Record<string, AgendaState> | undefined) ?? {};
export const defsOf = (game: Game) => game.content.customRegistry<WantDef>('agendas')?.all() ?? [];
export const agendaOf = (game: Game, id: string): AgendaState | undefined => store(game.world)[id];

/** Open wants of someone, as far as `viewer` knows (they've mentioned it once you know each other a little). */
export function wantsOf(game: Game, who: Id, viewer?: Id): WantDef[] {
  return defsOf(game).filter(
    (w) => w.who === who && agendaOf(game, w.id)?.status === 'open' && (!viewer || game.axis(who, viewer, AXES.familiarity) >= 20),
  );
}

/** The initial state for every registered want (new games and migrated saves). */
export function initialAgendas(defs: WantDef[]): Record<string, AgendaState> {
  return Object.fromEntries(defs.map((w) => [w.id, { status: w.start ? 'waiting' : 'open', progress: 0 } as AgendaState]));
}

interface Change {
  id: string;
  status: AgendaState['status'];
  who: Id;
  routine?: RoutineBlock[];
  budget?: Budget;
  home?: Id;
  sleep?: Sleep | null;
}

/** Apply a life change: one story event that carries the resulting data, then the news and the memory. */
function change(game: Game, w: WantDef, status: AgendaState['status'], life: LifeChange | undefined, memory: string): void {
  const c = game.char(w.who);
  const data: Change = { id: w.id, status, who: w.who };
  if (life?.add || life?.replace || life?.drop) {
    let routine = structuredClone(life.replace ?? c.routine ?? []);
    if (life.drop) routine = routine.map((b) => (b.busy ? { ...b, days: b.days.filter((d) => !life.drop!.includes(d)) } : b));
    data.routine = [...routine, ...(life.add ?? [])];
  }
  if (life?.budget) data.budget = { ...(c.flags.budget as unknown as Budget), ...life.budget };
  if (life?.home) data.home = life.home;
  if (life?.sleep !== undefined) data.sleep = life.sleep;
  game.emit('agenda.change', data);
  // Good news gets posted (T-605).
  // Everyone who passes it on says who it was.
  const fact = life?.fact?.replaceAll('{player}', game.player.name);
  if (status === 'done' && fact) phonePost(game, w.who, fact, [w.who]);
  if (fact)
    addFact(game, { id: `agenda:${w.id}${status === 'done' ? '' : `:${status}`}`, about: [w.who], text: fact, kind: 'event', juicy: 3 }, [w.who]);
  game.remember(w.who, [], memory, { kind: 'agenda', salience: 6 });
}

const resolveWant = (game: Game, w: WantDef) => change(game, w, 'done', w.life, `It happened: I wanted to ${wantText(w, 'my')}, and now I have.`);

export function registerAgendas(api: ModApi): void {
  api.defineRegistry<WantDef>('agendas');

  api.event<{ rows: { id: string; by: number }[] }>({
    id: 'agenda.progress',
    noise: true,
    reduce(world, d) {
      const all = { ...store(world) };
      for (const r of d.rows) if (all[r.id]) all[r.id] = { ...all[r.id]!, progress: all[r.id]!.progress + r.by };
      world.flags.agendas = all as unknown as Json;
    },
  });
  api.event<Change>({
    id: 'agenda.change',
    reduce(world, d) {
      const all = { ...store(world) };
      all[d.id] = { ...(all[d.id] ?? { progress: 0 }), status: d.status };
      world.flags.agendas = all as unknown as Json;
      const c = world.characters[d.who];
      if (!c) return;
      if (d.routine) c.routine = structuredClone(d.routine);
      if (d.budget) c.flags.budget = structuredClone(d.budget) as unknown as Json;
      if (d.home) c.homeId = d.home;
      if (d.sleep === null) delete c.flags.sleep;
      else if (d.sleep) c.flags.sleep = structuredClone(d.sleep) as unknown as Json;
    },
  });
  api.event<{ agendas: Record<string, AgendaState> }>({
    id: 'agenda.init',
    reduce(world, d) {
      world.flags.agendas = structuredClone(d.agendas) as unknown as Json;
    },
  });

  // Hourly: time at the right kind of place counts.
  api.system({
    id: 'social.agendas.hours',
    every: 60,
    run(game) {
      const rows: { id: string; by: number }[] = [];
      for (const w of defsOf(game)) {
        if (w.how.kind !== 'hours' || agendaOf(game, w.id)?.status !== 'open') continue;
        const c = game.world.characters[w.who];
        if (c && game.world.places[c.location]?.tags.includes(w.how.tag)) rows.push({ id: w.id, by: 1 });
      }
      if (rows.length) game.emit('agenda.progress', { rows });
      for (const r of rows) {
        const w = defsOf(game).find((x) => x.id === r.id)!;
        if (w.how.kind === 'hours' && agendaOf(game, w.id)!.progress >= w.how.n) resolveWant(game, w);
      }
    },
  });

  // Daily at 05:00: wants start, savings and friendships are checked, deadlines pass.
  api.system({
    id: 'social.agendas.daily',
    every: MINUTES_PER_DAY,
    offset: 300,
    run(game) {
      if (!game.world.flags.agendas) game.emit('agenda.init', { agendas: initialAgendas(defsOf(game)) });
      const today = Math.floor(game.world.time / MINUTES_PER_DAY);
      for (const w of defsOf(game)) {
        const st = agendaOf(game, w.id);
        if (!st || !game.world.characters[w.who]) continue;
        if (st.status === 'waiting' && today >= (w.start ?? 0)) {
          change(game, w, 'open', w.begin, `I need to ${wantText(w, 'my')}.`);
          continue;
        }
        if (st.status !== 'open') continue;
        if (w.deadline !== undefined && today >= w.deadline) {
          change(game, w, 'failed', w.fail, `I wanted to ${wantText(w, 'my')}. It didn't happen.`);
          continue;
        }
        if (w.how.kind === 'savings' && game.stat(w.who, MONEY) >= w.how.amount) resolveWant(game, w);
        if (w.how.kind === 'friend') {
          const rels = game.world.relations[w.who] ?? {};
          const friend = Object.values(rels).some((r) => r.flags.friends === true);
          if (friend || game.players().some((id) => game.axis(w.who, id, AXES.affection) >= 50)) resolveWant(game, w);
        }
      }
    },
  });

  // The player's way to help with an `ask` want.
  api.action({
    id: 'social.agenda',
    label: 'Help',
    category: 'Social',
    target: 'character',
    visible: (ctx) => !!ctx.target && !ctx.target.isPlayer && wantsOf(ctx.game, ctx.target.id, ctx.actor.id).some((w) => w.how.kind === 'ask'),
    variants: (ctx) =>
      wantsOf(ctx.game, ctx.target!.id, ctx.actor.id).flatMap((w) =>
        w.how.kind === 'ask' ? [{ key: w.id, label: w.how.label.replace('{name}', ctx.game.displayName(ctx.actor.id, ctx.target!.id)) }] : [],
      ),
    minutes: (ctx) => {
      const w = defsOf(ctx.game).find((x) => x.id === ctx.variant?.key);
      return w?.how.kind === 'ask' ? w.how.minutes : 30;
    },
    available(ctx) {
      const w = defsOf(ctx.game).find((x) => x.id === ctx.variant?.key);
      if (!w || w.how.kind !== 'ask') return 'Nothing to help with.';
      const t = ctx.target!;
      if (t.activity) return `${ctx.game.vars(t.id).They} ${ctx.game.vars(t.id).is} busy.`;
      const n = w.how.needs ?? {};
      if (n.familiarity !== undefined && ctx.game.axis(t.id, ctx.actor.id, AXES.familiarity) < n.familiarity)
        return "You don't know each other well enough yet.";
      if (n.trust !== undefined && ctx.game.axis(t.id, ctx.actor.id, AXES.trust) < n.trust) {
        const v = ctx.game.vars(t.id);
        return `${v.They} ${v.s ? "doesn't" : "don't"} trust you enough with this.`;
      }
      if (n.stat && ctx.game.stat(ctx.actor.id, n.stat[0]) < n.stat[1]) return `You need ${n.stat[2]}.`;
      if (n.tag && !ctx.place.tags.includes(n.tag[0])) return n.tag[1];
      if (n.item && ctx.game.has(ctx.actor.id, n.item[0]) < 1) return n.item[1];
      return true;
    },
    perform(ctx) {
      const g = ctx.game;
      const w = defsOf(g).find((x) => x.id === ctx.variant!.key)!;
      const t = ctx.target!;
      g.emit('agenda.progress', { rows: [{ id: w.id, by: 1 }] });
      g.relate(t.id, ctx.actor.id, { [AXES.trust]: 3, [AXES.affection]: 2 });
      g.setRelFlag(t.id, ctx.actor.id, 'lastTalk', g.world.time);
      g.setRelFlag(ctx.actor.id, t.id, 'lastTalk', g.world.time);
      if (w.how.kind === 'ask' && agendaOf(g, w.id)!.progress >= w.how.times) {
        g.relate(t.id, ctx.actor.id, { [AXES.trust]: 8, [AXES.affection]: 6 });
        noteBeat(g, ctx.actor.id, t.id, 'helped', { by: ctx.actor.id });
        resolveWant(g, w);
        g.narrate(g.text('social.agenda.done', { ...g.vars(t.id), name: g.displayName(ctx.actor.id, t.id) }), 'good');
      } else {
        g.narrate(g.text('social.agenda.step', { ...g.vars(t.id), name: g.displayName(ctx.actor.id, t.id) }), 'good');
      }
    },
  });
  api.text('social.agenda.step', [
    '{Name} thanks you. "That helps. Really."',
    '"We\'re getting there," {name} says.',
    '"Thank you. One step closer."',
    '{Name} smiles. "That\'s a real help."',
    '"I owe you a coffee for that."',
  ]);
  api.text('social.agenda.done', [
    '{Name} lets out a long breath. "I couldn\'t have done that without you."',
    '"I owe you one," {name} says, and means it.',
    '"We did it. Well, you did most of it."',
    '{Name} can\'t stop smiling. "Thank you. Really."',
    '"I won\'t forget this."',
  ]);
}
