import type { Game, Id } from '@lifesim/engine';

const activities = {
  chess: 'Played chess together',
  checkers: 'Played checkers together',
  coffee: 'Shared a coffee',
} as const;
type Encounter = keyof typeof activities;

/** These memories describe a committed activity, independently of whether anyone exchanged names. */
export function rememberEncounter(g: Game, who: Id, activity: Encounter) {
  g.remember(g.player.id, [who], activities[activity] + ' at ' + g.place(g.player.location).name + '.', { kind: 'encounter.' + activity });
}

export function lastEncounter(g: Game, who: Id, activity?: Encounter) {
  const memories = g.world.memories;
  for (let i = memories.length - 1; i >= 0; i--) {
    const memory = memories[i]!;
    if (memory.who !== g.player.id || !memory.about.includes(who)) continue;
    if (activity ? memory.kind === 'encounter.' + activity : memory.kind.startsWith('encounter.')) return memory;
  }
}

/** Volunteering a name or answering a question teaches it in one direction. An introduction goes both ways. */
export function learnResidentName(g: Game, who: Id, mutual: boolean) {
  const me = g.player.id;
  function learn(viewer: Id, person: Id) {
    if (g.rel(viewer, person).flags.knowsName) return;
    g.setRelFlag(viewer, person, 'knowsName', true);
    g.remember(viewer, [person], 'Met ' + g.char(person).name + ' at ' + g.place(g.player.location).name + '.', { kind: 'met' });
  }
  learn(me, who);
  if (mutual) learn(who, me);
}

export function rematchGreeting(g: Game, who: Id, game: 'chess' | 'checkers') {
  if (g.rel(g.player.id, who).flags.knowsName || !lastEncounter(g, who, game)) return;
  learnResidentName(g, who, false);
  return 'Good to see you again. I’m ' + g.char(who).name + ', by the way.';
}
