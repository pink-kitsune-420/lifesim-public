import type { Game, Id } from '@lifesim/engine';
import { isBusy, knows } from '@lifesim/mod-social';

const callback = 'How did the sketch turn out?';
const question = 'Did you sketch this café?';
const details = 'What caught your eye?';
const look = 'Can I see the sketch?';
const space = "I'll let you get back to it.";
const artist = (g: Game, who: Id) => who === 'mara' && g.char(who).descriptor.includes('paint');
const remembers = (g: Game, who: Id, me: Id) => g.memoriesOf(who, me).some((m) => m.kind === 'talk:sketch');

export const isSketchCallback = (words: string) => /\bsketch\b.*\bturn(?:ed)? out\b/i.test(words);
export const canRecallSketch = (g: Game, who: Id, me: Id) => artist(g, who) && remembers(g, who, me);
export function sketchOpening(g: Game, who: Id, me: Id): string[] | undefined {
  if (!artist(g, who)) return;
  if (remembers(g, who, me)) return [callback, "How's your day going?"];
  if (g.place(g.char(who).location).tags.includes('cafe')) return [question, 'Is it busy today?'];
}

interface Exchange {
  line: string;
  next: string[];
  remember?: boolean;
}

export function sketchExchange(g: Game, who: Id, me: Id, words: string, previous?: string): Exchange | undefined {
  const known = remembers(g, who, me);
  const busy = isBusy(g.char(who), g.world.time);
  const inThread = known && !!previous && /sketch|chair|pencil|shadow/i.test(previous);
  if (isSketchCallback(words)) {
    if (!artist(g, who) || !known) return { line: 'Which sketch do you mean?', next: ['The one of the café.', "How's your day going?"] };
    return { line: 'Remember the chair by the window? I finally got its crooked legs right.', next: [look, details] };
  }
  if (words === 'The chairs by the window.' && previous?.includes("wasn't mine"))
    return {
      line: "I see the ones you mean. You'd have to ask the person who drew them.",
      next: ["How's your day going?", 'See you later.'],
    };
  if (inThread && /can i see|show me/i.test(words))
    return {
      line: busy
        ? 'Just a peek. See that little chair in the corner? Now I need both hands for these cups.'
        : 'Here. Tilt the page a little. That pale bit is the light coming through the chair back.',
      next: [details, space],
    };
  if (inThread && /caught your eye|what.*(?:drawing|drawn)/i.test(words))
    return { line: 'The chair legs. Three straight shadows and one that wanders off on its own.', next: [look, space] };
  if (inThread && words === space)
    return { line: 'Thanks. Catch me when I can put the pencil down for a bit.', next: ["How's your day going?", 'See you later.'] };
  const asksAboutArt =
    /\b(sketch(?:ing|ed)?|draw(?:ing)?|paint(?:ed|ing)?)\b/i.test(words) && /caf[ée]|chair|window|fingers|\bthis place\b/i.test(words);
  if (!(
    asksAboutArt ||
    /paint on your (hands|fingers)/i.test(words) ||
    (words === 'The one of the café.' && previous === 'Which sketch do you mean?')
  ))
    return;
  if (!artist(g, who))
    return {
      line:
        who === 'jonas' && /flour/.test(g.char(who).descriptor)
          ? "It wasn't mine. Flour on my apron, not paint. What caught your eye?"
          : "That wasn't mine. What part were you looking at?",
      next: ['The chairs by the window.', "How's your day going?"],
    };
  return {
    line: busy
      ? 'Yes, just the chair by the window. I put the sketch away when my shift started.'
      : knows(g, me, who)
        ? 'Trust you to spot the paint! I tried sketching the window chair this time.'
        : 'Is it the paint on my fingers? Yes, I drew the chair by the window.',
    next: [details, look],
    remember: true,
  };
}
