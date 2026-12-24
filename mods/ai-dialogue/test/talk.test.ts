import { describe, expect, it } from 'vitest';
import { Game, SLOTS } from '@lifesim/engine';
import { setProvider } from '@lifesim/mod-ai';
import { FakeProvider, followUp } from './fake';
import { activeTalk, effectOf, guessIntent, INTENTS, pastTalks, SUGGEST_NOW } from '../src';
import { at, content, moveTo, start } from './scenes';

/** A fresh game at the café with Mara on shift, and a fake model. */
function cafe(fake = new FakeProvider()) {
  const g = start(1);
  moveTo(g, 'player', 'oldtown.cafe');
  setProvider(content, fake);
  return { g, fake };
}
const key = (g: Game, action: string, variant = '') =>
  g.options().find((o) => o.actionId === action && o.target === 'mara' && (o.variant ?? '') === variant)?.key ?? `${action}|mara|${variant}`;

describe('conversations', () => {
  it('Talk is offered in the main list; replies are dialog-only', () => {
    const { g } = cafe();
    const talk = g.options().find((o) => o.actionId === 'talk.start' && o.target === 'mara')!;
    expect(talk.listed).toBe(true);
    expect(talk.label).toBe('Talk with a barista with paint on her fingers');
    expect(g.options().some((o) => o.actionId === 'talk.say')).toBe(false);
  });

  it('a 10-turn conversation with the model: every line is an event, saved, and replays', async () => {
    const { g, fake } = cafe();
    expect((await g.performAsync(key(g, 'talk.start'))).ok).toBe(true);
    expect(activeTalk(g)!.lines).toMatchObject([{ by: 'mara', text: 'Line 0 from the model.', source: 'ai' }]);
    // The line is there first; the suggestions come from a second request the UI runs right after (T-207).
    expect(activeTalk(g)!.suggestions).toEqual([]);
    expect(activeTalk(g)!.suggesting).toBe(true);
    await followUp(g);
    expect(activeTalk(g)!.suggestions.map((s) => s.text)).toEqual(['Suggestion A0', 'Suggestion B0', 'Suggestion C0']);
    expect(activeTalk(g)!.suggesting).toBeUndefined();

    const turns: [string, string, string?][] = [
      ['talk.say', 's0'],
      ['talk.type', '', 'Do you paint?'],
      ['talk.say', 'joke'],
      ['talk.say', 's1'],
      ['talk.flirt', ''],
      ['talk.type', '', 'What brought you to the city?'],
      ['talk.say', 'ask'],
      ['talk.say', 'comfort'],
      ['talk.say', 's2'],
      ['talk.type', '', 'I love the plants in here.'],
    ];
    for (const [action, variant, input] of turns) {
      const r = await g.performAsync(key(g, action, variant), undefined, { input });
      expect(r.ok, `${action} ${variant}: ${r.reason}`).toBe(true);
      await followUp(g);
    }
    const lines = activeTalk(g)!.lines;
    expect(lines).toHaveLength(21);
    expect(lines.filter((l) => l.by === 'player').map((l) => l.text)).toContain('Do you paint?');
    expect(lines.filter((l) => l.by === 'mara').every((l) => l.source === 'ai')).toBe(true);
    // One suggestions request after each of the 11 model lines, sharing the line request's system message and
    // history (so the server's prompt cache covers it), with the request for suggestions last.
    const replies = fake.requests.filter((r) => r.schemaName === 'reply');
    const asks = fake.requests.filter((r) => r.schemaName === 'suggest');
    expect(replies).toHaveLength(11);
    expect(asks).toHaveLength(11);
    expect(asks.at(-1)!.messages[0]!.content).toBe(replies.at(-1)!.messages[0]!.content);
    expect(asks.at(-1)!.messages.at(-1)!.content).toBe(`(${SUGGEST_NOW})`);
    expect(asks.at(-1)!.messages.at(-2)).toMatchObject({ role: 'assistant', content: 'Line 10 from the model.' });
    // The model saw the director prefix, the card and the history, and the player's newest line last.
    const last = replies.at(-1)!;
    expect(last.messages[0]!.content).toMatch(/You are the voice of one character/);
    expect(last.messages[0]!.content).toMatch(/## You are Mara Kovač/);
    expect(last.messages.at(-1)!.content).toMatch(
      /^I love the plants in here\.\n\n\(It is \d\d:\d\d\. Your mood toward them right now: (receptive|so-so|unreceptive)\.\n/,
    );
    expect(last.messages.filter((m) => m.role === 'assistant').length).toBeGreaterThanOrEqual(5);

    expect((await g.performAsync(key(g, 'talk.leave'))).ok).toBe(true);
    expect(activeTalk(g)).toBeUndefined();
    const past = pastTalks(g);
    expect(past).toHaveLength(1);
    expect(past[0]!.lines).toHaveLength(23);
    expect(g.memoriesOf('mara', 'player').some((m) => m.kind === 'talk')).toBe(true);

    // Replays without the model, and survives save + load + compaction.
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
    const loaded = Game.load(g.content, JSON.parse(JSON.stringify(g.save()))).game;
    expect(pastTalks(loaded)[0]!.lines).toEqual(past[0]!.lines);
    g.advance(4 * 1440);
    g.compact({ keepMinutes: 60, minFold: 10 });
    expect(pastTalks(g)[0]!.lines).toEqual(past[0]!.lines);
    setProvider(content, null);
  });

  it('the player line sent to the model is the one recorded (button phrases are picked without the RNG)', async () => {
    const { g, fake } = cafe();
    await g.performAsync(key(g, 'talk.start'));
    await g.performAsync(key(g, 'talk.say', 'joke'));
    const sent = fake.requests.at(-1)!.messages.at(-1)!.content;
    const recorded = activeTalk(g)!.lines.at(-2)!;
    expect(recorded.by).toBe('player');
    expect(sent.startsWith(`${recorded.text}\n\n(`)).toBe(true);
    setProvider(content, null);
  });

  it('with the model down, every line has a written fallback and the dialog says why', async () => {
    const fake = new FakeProvider();
    fake.down = true;
    const { g } = cafe(fake);
    expect((await g.performAsync(key(g, 'talk.start'))).ok).toBe(true);
    await g.performAsync(key(g, 'talk.say', 's0'));
    await g.performAsync(key(g, 'talk.type'), undefined, { input: 'Sorry about earlier.' });
    const lines = activeTalk(g)!.lines;
    expect(lines.filter((l) => l.by === 'mara').every((l) => l.source === 'template' && !l.text.includes('[missing'))).toBe(true);
    expect(lines.at(-2)!.intent).toBe('apologize');
    const panel = g.panels(SLOTS.dialog, { viewer: 'player' })[0]!;
    expect(panel.blocks.some((b) => b.type === 'text' && /Can't reach the AI server.*written lines/.test(b.text))).toBe(false);
    setProvider(content, null);
  });

  it('a reply dropped by the line check gets one retry that names what to leave out (T-205)', async () => {
    const fake = new FakeProvider((_req, n) => ({ say: n === 0 ? 'Try the diner on High Street.' : 'Honestly, this place is fine.' }));
    const { g } = cafe(fake);
    setProvider(content, null);
    g.perform(key(g, 'talk.start'));
    setProvider(content, fake);
    await g.performAsync(key(g, 'talk.type'), undefined, { input: 'Where can I eat?' });
    const line = activeTalk(g)!.lines.at(-1)!;
    expect(line).toMatchObject({ source: 'ai', text: 'Honestly, this place is fine.' });
    expect(line.issues).toEqual(['invented-place:High Street', 'retried']);
    expect(fake.requests).toHaveLength(2);
    expect(fake.requests[1]!.messages.at(-1)!.content).toMatch(/High Street/);
    // A second bad reply: written line, no third request.
    const stubborn = new FakeProvider(() => ({ say: 'Ask Mrs. Gable.' }));
    setProvider(content, stubborn);
    await g.performAsync(key(g, 'talk.type'), undefined, { input: 'Who knows?' });
    expect(activeTalk(g)!.lines.at(-1)!).toMatchObject({ source: 'template' });
    expect(stubborn.requests).toHaveLength(2);
    setProvider(content, null);
  });

  it('plays without the AI mod at all (sync perform, as the bot does)', () => {
    const g = start(2);
    moveTo(g, 'player', 'oldtown.cafe');
    expect(g.perform('talk.start|mara|').ok).toBe(true);
    expect(g.perform('talk.say|mara|s0').ok).toBe(true);
    expect(g.perform('talk.type|mara|', undefined, { input: 'Nice weather?' }).ok).toBe(true);
    expect(g.perform('talk.leave|mara|').ok).toBe(true);
    expect(pastTalks(g)[0]!.lines.length).toBe(7);
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });

  it('the dialog panel: transcript, suggestions, a text box, reply buttons, and "thinking" while the model works', async () => {
    let release!: () => void;
    const fake = new FakeProvider();
    const { g } = cafe(fake);
    await g.performAsync(key(g, 'talk.start'));
    // While the suggestions are on their way: the line, a note, the text box and the buttons; nobody "thinking".
    const early = g.panels(SLOTS.dialog, { viewer: 'player' })[0]!;
    expect(early.blocks.map((b) => b.type)).toEqual(['person', 'lines', 'input', 'text', 'topics', 'actions', 'activities']);
    // A stranger is a description, not a name, in the header too.
    expect(early.blocks[0]).toMatchObject({ type: 'person', name: 'A barista with paint on her fingers', exit: { key: 'talk.leave|mara|' } });
    expect(early.blocks[0]).not.toHaveProperty('initials');
    expect(JSON.stringify(early.blocks[3])).toContain('Thinking of what you might say');
    const asking = followUp(g);
    expect(g.pending?.actionId).toBe('talk.suggest');
    expect(g.panels(SLOTS.dialog, { viewer: 'player' })[0]!.waiting).toBeUndefined();
    await asking;
    const panel = g.panels(SLOTS.dialog, { viewer: 'player' })[0]!;
    expect(panel.title).toBe('Talking with a barista with paint on her fingers');
    expect(panel.blocks.map((b) => b.type)).toEqual(['person', 'lines', 'input', 'actions', 'topics', 'actions', 'activities']);
    const buttons = panel.blocks.filter((b) => b.type === 'actions').flatMap((b) => (b.type === 'actions' ? b.actions : []));
    expect(buttons.slice(0, 3).map((b) => b.label)).toEqual(['Suggestion A0', 'Suggestion B0', 'Suggestion C0']);
    const extra = buttons.find((b) => b.key === 'talk.say|mara|apologize')!;
    expect(extra.label.length).toBeGreaterThan('Apologize'.length);
    expect(extra).toMatchObject({ enabled: false, reason: 'Nothing to apologize for.' });
    const activities = panel.blocks.find((b) => b.type === 'activities');
    expect(activities?.choices.find((a) => a.label === 'Share a coffee')).toMatchObject({
      minutes: 5,
      price: '€3',
      companions: [{ who: 'mara', key: 'talk.activity|mara|coffee' }],
    });

    const slow = fake.complete.bind(fake);
    fake.complete = async (req) => {
      await new Promise<void>((r) => (release = r));
      return slow(req);
    };
    const pending = g.performAsync(key(g, 'talk.say', 's0'));
    expect(g.panels(SLOTS.dialog, { viewer: 'player' })[0]!.waiting).toBe('a barista with paint on her fingers is thinking…');
    await new Promise((r) => setTimeout(r, 0));
    release();
    await pending;
    expect(g.panels(SLOTS.dialog, { viewer: 'player' })[0]!.waiting).toBeUndefined();
    setProvider(content, null);
  });

  it('the model never decides a number: hostile replies only pick from fixed intents, each with bounded effects', async () => {
    for (const intent of INTENTS)
      for (const outcome of ['great', 'good', 'meh', 'bad'] as const)
        for (const v of Object.values(effectOf(intent, outcome))) expect(Math.abs(v)).toBeLessThanOrEqual(8);
    const { g } = cafe(new FakeProvider(() => ({ heard: 'rude', say: 'Get out.' })));
    await g.performAsync(key(g, 'talk.start'));
    const before = g.axis('mara', 'player', 'rel.tension');
    await g.performAsync(key(g, 'talk.type'), undefined, { input: 'You are useless.' });
    expect(g.axis('mara', 'player', 'rel.tension') - before).toBe(6);
    expect(g.memoriesOf('mara', 'player').some((m) => m.kind === 'conflict')).toBe(true);
    setProvider(content, null);
  });

  it('no flirting with anyone under 18: no button, flirt suggestions dropped, a typed flirt counts as rude', async () => {
    const { g } = cafe(new FakeProvider(() => ({ heard: 'flirt' })));
    // Adults-only sim: a minor can never be added through events, so inject one directly to prove this guard still fails closed.
    g.world.characters.kid = { ...structuredClone(g.char('elif')), id: 'kid', name: 'Kid', age: 16, location: 'oldtown.cafe' };
    const k = (action: string, variant = '') => `${action}|kid|${variant}`;
    expect((await g.performAsync(k('talk.start'))).ok).toBe(true);
    await followUp(g);
    expect(g.options().some((o) => o.actionId === 'talk.flirt')).toBe(false);
    // The model suggested a flirt (its third line): dropped, the other two kept.
    expect(activeTalk(g)!.suggestions.map((s) => s.intent)).toEqual(['ask', 'joke']);
    await g.performAsync(k('talk.type'), undefined, { input: 'You are cute.' });
    expect(activeTalk(g)!.lines.at(-2)!.intent).toBe('rude');
    expect(g.axis('kid', 'player', 'rel.attraction')).toBe(0);
    setProvider(content, null);
  });

  it('ends by itself when you walk away or after 30 quiet minutes', () => {
    const g = start(3);
    moveTo(g, 'player', 'oldtown.cafe');
    g.perform('talk.start|mara|');
    // Checked every 15 minutes: idle for more than 30 by the second check after the last line.
    g.advance(20);
    expect(activeTalk(g)).toBeDefined();
    g.advance(30);
    expect(activeTalk(g)).toBeUndefined();
    expect(pastTalks(g)).toHaveLength(1);
    expect(g.perform('talk.start|mara|').ok).toBe(true);
    // (Mara's routine would walk her straight back to her shift, so the player is the one who leaves.)
    moveTo(g, 'player', 'riverside.park');
    g.advance(15);
    expect(activeTalk(g)).toBeUndefined();
    expect(pastTalks(g)).toHaveLength(2);
  });

  it('a typed goodbye ends the conversation after their reply, like the Leave button', async () => {
    const { g } = cafe(new FakeProvider(() => ({ heard: 'leave', say: 'Bye, take care!' })));
    await g.performAsync(key(g, 'talk.start'));
    await g.performAsync(key(g, 'talk.type'), undefined, { input: 'Okay, I should head off.' });
    expect(activeTalk(g)).toBeUndefined();
    expect(pastTalks(g).at(-1)!.lines.at(-1)!.text).toBe('Bye, take care!');
    // Without a model, the words decide.
    setProvider(content, null);
    const g2 = start(4);
    moveTo(g2, 'player', 'oldtown.cafe');
    g2.perform('talk.start|mara|');
    g2.perform('talk.type|mara|', undefined, { input: 'Gotta go, bye!' });
    expect(activeTalk(g2)).toBeUndefined();
  });

  it('guesses typed intents without a model', () => {
    expect(guessIntent('Sorry about that')).toBe('apologize');
    expect(guessIntent('What do you do here?')).toBe('ask');
    expect(guessIntent('haha nice')).toBe('joke');
    expect(guessIntent('Shut up')).toBe('rude');
    expect(guessIntent('Gotta go, bye')).toBe('leave');
    expect(guessIntent('The plants are lovely')).toBe('chat');
  });
});
