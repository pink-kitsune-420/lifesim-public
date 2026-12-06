import { describe, expect, it } from 'vitest';
import { Game } from '@lifesim/engine';
import { checkLine, lineContext } from '../src';
import { at, know, moveTo, start } from './scenes';

// T-205: what the model says is checked before anyone sees it.
function scene(speaker = 'mara') {
  const g = start(1);
  moveTo(g, 'player', 'oldtown.cafe');
  return { g, ctx: lineContext(g, speaker, 'player') };
}
const check = (text: string, speaker = 'mara', setup?: (g: Game) => void) => {
  const g = start(1);
  moveTo(g, 'player', 'oldtown.cafe');
  setup?.(g);
  return checkLine(text, lineContext(g, speaker, 'player'));
};

describe('line check: keeps good lines', () => {
  it.each([
    'Morning! What can I get you?',
    "Honestly, it's been a long week. Jonas has me on every shift.",
    'Bean & Bloom opens at seven, so come early if you want a seat.',
    'I moved here from Split four years ago.',
    'Old Town is lovely in the rain.',
    'Maybe on Saturday? I finish at four.',
    "I'm not sure. Ask me again in December.",
    'Biscuit would hate you. He hates everyone.',
    'Yes. No. Maybe! Okay, fine.',
    "I'm reading a lot of Russian novels lately.",
    'Good Morning! Happy Birthday to whoever it is.',
    'Plan A is coffee. Plan B is more coffee.',
    'I work Fridays and most Mondays.',
  ])('%s', (text) => {
    const r = check(text);
    expect(r.issues).toEqual([]);
    expect(r.text).toBe(text);
  });
});

describe('line check: removes what does not belong', () => {
  it('strips stage directions, quotes and the speaker label', () => {
    expect(check('Mara: "Oh, hi!" *smiles* (wipes the counter) Coffee?').text).toBe('Oh, hi! Coffee?');
    expect(check('[pauses] Well... okay.').text).toBe('Well... okay.');
  });

  it('cuts where the model starts writing for the player', () => {
    const r = check('Sure, one flat white.\nAlex: Thanks!\nMara: No problem.');
    expect(r.text).toBe('Sure, one flat white.');
    expect(r.issues.map((i) => i.kind)).toContain('wrong-speaker');
    expect(check('Sure thing. You: Great, thanks.').text).toBe('Sure thing.');
  });

  it('drops a line spoken as someone else', () => {
    const r = check('Jonas: We are closing soon.');
    expect(r.text).toBeNull();
    expect(r.issues[0]!.kind).toBe('wrong-speaker');
  });

  it('strips meta talk', () => {
    const r = check("As an AI language model, I can't share my system prompt. Anyway, more coffee?");
    expect(r.text).toBe('Anyway, more coffee?');
    expect(r.issues.map((i) => i.kind)).toEqual(['meta']);
    expect(check('I am just a character in this game.').text).toBeNull();
  });

  it('strips sentences with invented people and places (the real ones seen live)', () => {
    const r = check('Well now, I know just the spot. That new place on Elm Street serves the best rolls, but ask Mrs. Gable first.', 'greta', (g) => {
      at(g, 2, 8, 30);
      moveTo(g, 'player', 'riverside.park');
    });
    expect(r.text).toBe('Well now, I know just the spot.');
    expect(r.issues.map((i) => `${i.kind}:${i.word}`)).toEqual(['invented-place:Elm Street', 'invented-name:Mrs. Gable']);
  });

  it('a named place must be known as a whole, not word by word (seen live: "High" is allowed from "High windows")', () => {
    const r = check('For breakfast, try the diner on High Street. This place is fine too.');
    expect(r.issues.map((i) => `${i.kind}:${i.word}`)).toEqual(['invented-place:High Street']);
    expect(r.text).toBe('This place is fine too.');
    expect(check('The Corner Market is two streets away.', 'greta').issues).toEqual([]);
    expect(check('Have you been to the Old Town Library?').issues).toEqual([]);
  });

  it('a real person the speaker does not know is a leak, not knowledge', () => {
    const r = check("Viktor Brandt was in here earlier, he's going through a divorce.");
    expect(r.text).toBeNull();
    expect(r.issues).toEqual([
      { kind: 'unknown-person', word: 'Viktor Brandt', sentence: "Viktor Brandt was in here earlier, he's going through a divorce." },
    ]);
  });

  it("the player's name only once the speaker has learned it", () => {
    expect(check('Nice to see you, Alex.').text).toBeNull();
    expect(check('Nice to see you, Alex.', 'mara', (g) => know(g, 'mara', 'player')).text).toBe('Nice to see you, Alex.');
  });

  it('invented proper nouns at the start of a sentence are caught when they look like names', () => {
    expect(check('Old Gregor runs the bakery next door.').issues.map((i) => i.word)).toEqual(['Gregor']);
    expect(check('Dr. Hoffman says I need more sleep.').issues.map((i) => i.word)).toEqual(['Dr. Hoffman']);
  });

  it('a line cut down to a scrap is dropped, not shown (seen live: "...thinks they are Spider-Man. You?")', () => {
    const r = check("Busy as a bee, just finished coaching a client who thinks they're Spider-Man. You?", 'sam');
    expect(r.text).toBeNull();
    expect(r.issues.map((i) => i.word)).toEqual(['Spider-Man']);
  });

  it('empty after cleaning is dropped', () => {
    expect(check('*nods*').text).toBeNull();
    expect(check('   ').text).toBeNull();
  });
});

describe('line context', () => {
  it('knows the vocabulary of the scene', () => {
    const { ctx } = scene();
    expect(ctx.allowed.has('Bean')).toBe(true);
    expect(ctx.allowed.has('Jonas')).toBe(true);
    expect(ctx.allowed.has('Viktor')).toBe(false);
    expect(ctx.strangers.get('Viktor')).toBe('Viktor Brandt');
  });
});
