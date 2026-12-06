import { describe, expect, it } from 'vitest';
import { Game, hm, MINUTES_PER_DAY } from '@lifesim/engine';
import { setProvider } from '@lifesim/mod-ai';
import { AXES, makePledge, unsettled } from '@lifesim/mod-social';
import { activeTalk, approachOf, APPROACH } from '../src';
import { FakeProvider } from './fake';
import { at, content, know, moveTo, start } from './scenes';

// T-902: residents with a reason come over and open the conversation, speaking first.
const variants = (key: string) => content.texts.require(key).variants;
const filled = (line: string, template: string) =>
  new RegExp(`^${template.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{[^}]+\}/g, '.+')}$`).test(line);
const approached = (g: Game) => g.options().find((o) => o.actionId === 'talk.approached' && o.enabled);

/** Wait in steps until someone comes over (or the time is up). */
function waitForApproach(g: Game, untilT: number): void {
  while (!approachOf(g) && g.world.time < untilT) g.advance(15);
}

/** Mara broke no promise yet; on Monday morning she is told to expect the player in the park and they never come. */
function stoodUp(): Game {
  const g = start(1);
  setProvider(content, null);
  at(g, 0, 10);
  know(g, 'player', 'mara');
  for (const [a, b] of [
    ['player', 'mara'],
    ['mara', 'player'],
  ] as const)
    g.relate(a, b, { [AXES.familiarity]: 30, [AXES.affection]: 20 });
  makePledge(g, { kind: 'meet', by: 'player', to: 'mara', place: 'riverside.park', at: g.world.time + 4 * 60, due: g.world.time + 5 * 60 });
  at(g, 2, 13, 50);
  return g;
}

describe('NPCs come over', () => {
  it('a broken promise: they come over and bring it up first, with the AI off', () => {
    const g = stoodUp();
    expect(unsettled(g, 'mara', 'player')).toHaveLength(1);
    moveTo(g, 'player', 'riverside.park');
    waitForApproach(g, 2 * MINUTES_PER_DAY + hm(16));
    expect(approachOf(g)).toMatchObject({ who: 'mara', reason: 'unsettled' });
    // "Mara comes over", tagged for the UI and the sim.
    const said = g.log.filter((e) => e.type === 'narrate' && e.data.tag === APPROACH).at(-1)!;
    expect(said.data.who).toEqual(['mara']);
    const opt = approached(g)!;
    expect(opt.auto).toBe(true);
    expect(opt.listed).toBe(false);
    expect(g.perform(opt.key).ok).toBe(true);
    const talk = activeTalk(g)!;
    expect(talk.by).toBe('mara');
    expect(talk.lines[0]!.by).toBe('mara');
    expect(variants('talk.greet.unsettled.meet').some((t) => filled(talk.lines[0]!.text, t))).toBe(true);
    expect(talk.suggestions.length).toBeGreaterThan(0);
    expect(approachOf(g)).toBeUndefined();
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('a curious stranger introduces themselves', () => {
    // Greta (nosy, friendly) walks her dog in the park every morning.
    let found: Game | undefined;
    for (let seed = 1; seed <= 10 && !found; seed++) {
      const g = start(seed);
      setProvider(content, null);
      at(g, 0, 8);
      moveTo(g, 'player', 'riverside.park');
      waitForApproach(g, hm(9, 45));
      if (approachOf(g)?.who === 'greta') found = g;
    }
    expect(found, 'Greta comes over in at least one of ten mornings').toBeDefined();
    const g = found!;
    expect(approachOf(g)!.reason).toBe('stranger');
    g.perform(approached(g)!.key);
    expect(g.rel('player', 'greta').flags.knowsName).toBe(true);
    expect(g.rel('greta', 'player').flags.knowsName).toBe(true);
    expect(activeTalk(g)!.lines[0]!.text).toContain('Greta');
    // B-010: in her own pronoun.
    expect(g.memoriesOf('player').at(-1)!.text).toBe('Greta Holm came over and introduced herself at Riverside Park.');
  });

  it('the approach lapses when they are no longer together', () => {
    const g = stoodUp();
    moveTo(g, 'player', 'riverside.park');
    waitForApproach(g, 2 * MINUTES_PER_DAY + hm(16));
    expect(approachOf(g)?.who).toBe('mara');
    moveTo(g, 'player', 'oldtown.cafe');
    g.advance(15);
    expect(approachOf(g)).toBeUndefined();
    expect(approached(g)).toBeUndefined();
  });

  it('with a model, their first line is the model’s, given the reason', async () => {
    const fake = new FakeProvider();
    const g = stoodUp();
    setProvider(content, fake);
    moveTo(g, 'player', 'riverside.park');
    waitForApproach(g, 2 * MINUTES_PER_DAY + hm(16));
    const r = await g.performAsync(approached(g)!.key);
    expect(r.ok).toBe(true);
    expect(activeTalk(g)!.lines[0]).toMatchObject({ by: 'mara', text: 'Line 0 from the model.', source: 'ai' });
    const last = fake.requests[0]!.messages.at(-1)!.content;
    expect(last).toMatch(/unsettled/i);
    setProvider(content, null);
  });

  it('nobody comes over while the player is in the middle of something long', () => {
    const g = stoodUp();
    moveTo(g, 'player', 'riverside.park');
    g.emit('activity.set', { who: 'player', activity: { action: 'core-life.study', label: 'Study', from: g.world.time, until: g.world.time + 180 } });
    g.advance(120);
    expect(approachOf(g)).toBeUndefined();
  });
});
