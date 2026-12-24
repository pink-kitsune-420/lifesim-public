import { dayOf, money, skillLevel, routineAt, SLOTS, type Game, type StatDef } from '@lifesim/engine';

export type FeedKind = 'choice' | 'scene' | 'info' | 'good' | 'warn' | 'bad';
export interface FeedEntry {
  seq: number;
  t: number;
  day: number;
  kind: FeedKind;
  text: string;
}

/** What the player has read: narration plus the choices they made, newest last. */
export function feed(game: Game, limit = 90): FeedEntry[] {
  const out: FeedEntry[] = [];
  const me = game.world.playerId;
  // Lines told again later (a narrator's retelling, T-1301) show in place of the first telling.
  const retold = new Map<number, string>();
  for (let i = game.log.length - 1; i >= 0 && out.length < limit; i--) {
    const ev = game.log[i]!;
    if (!game.mine(ev)) continue;
    if (ev.type === 'narrate.revise') {
      if (!retold.has(ev.data.seq)) retold.set(ev.data.seq, ev.data.text);
    } else if (ev.type === 'narrate')
      out.push({ seq: ev.seq, t: ev.t, day: dayOf(ev.t), kind: (ev.data.kind ?? 'scene') as FeedKind, text: retold.get(ev.seq) ?? ev.data.text });
    else if (ev.type === 'activity.set' && ev.data.who === me && ev.data.activity) {
      const def = game.content.actions.get(ev.data.activity.action);
      if (def?.listed === false) continue;
      out.push({ seq: ev.seq, t: ev.t, day: dayOf(ev.t), kind: 'choice', text: ev.data.activity.label });
    } else if (ev.type === 'activity.set' && ev.data.who === me && ev.data.stopped)
      out.push({ seq: ev.seq, t: ev.t, day: dayOf(ev.t), kind: 'choice', text: `Stopped: ${ev.data.stopped}` });
  }
  return out.reverse();
}

export function fmtStat(def: StatDef | undefined, v: number): string {
  switch (def?.format) {
    case 'money':
      return money(v);
    case 'level':
      return String(skillLevel(def, v).level);
    case 'signed':
      return `${v > 0 ? '+' : ''}${Math.round(v)}`;
    default:
      return `${Math.round(v)}`;
  }
}

export function doing(game: Game, id: string): string | null {
  const c = game.char(id);
  const spot = routineAt(c, game.world.time);
  return spot && spot.at === c.location ? (spot.doing ?? null) : null;
}

/** The short lines mods add under a person's name (how they feel about you...). */
export function personLines(game: Game, id: string): string[] {
  return game
    .panels(SLOTS.personLine, { viewer: game.world.playerId, subject: id })
    .flatMap((p) => p.blocks)
    .flatMap((b) => (b.type === 'text' ? [b.text] : []));
}

export function initials(name: string): string {
  const parts = name.replace(/^(a|an|the|someone)\s+/i, '').split(/\s+/);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}
