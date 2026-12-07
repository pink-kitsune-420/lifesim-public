import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// T-1403: the old You column is gone from the play screen. Every fact it showed has a place: this lists where each
// one went, and checks that the component there still shows it.
const src = (name: string) => readFileSync(new URL(`../src/components/${name}`, import.meta.url), 'utf8');

const FACTS: { fact: string; where: string; file: string; shows: RegExp }[] = [
  { fact: 'your name', where: 'pause screen, Me', file: 'You.svelte', shows: /v\.name/ },
  { fact: 'mood in a word', where: 'top bar', file: 'TopBar.svelte', shows: /v\.mood\.word/ },
  { fact: 'mood in a word', where: 'pause screen, Me', file: 'You.svelte', shows: /m\.word/ },
  { fact: 'needs that matter', where: 'top bar chips', file: 'TopBar.svelte', shows: /CHIP_BELOW/ },
  { fact: 'every need, in words with trends', where: 'Stats & Me', file: 'Stats.svelte', shows: /n\.trend/ },
  { fact: 'Me renders unified Stats', where: 'pause screen, Me', file: 'You.svelte', shows: /<Stats \/>/ },
  { fact: 'conditions (caffeinated...)', where: 'pause screen, Me', file: 'You.svelte', shows: /v\.conditions/ },
  { fact: "mods' panels (job, rent, home...)", where: 'pause screen, Me', file: 'You.svelte', shows: /SLOTS\.you/ },
  { fact: 'what you carry', where: 'pause screen, Me', file: 'You.svelte', shows: /v\.items/ },
  { fact: 'skills', where: 'pause screen, Me', file: 'You.svelte', shows: /<h3[^>]*>Skills<\/h3>/ },
  { fact: 'money', where: 'top bar', file: 'TopBar.svelte', shows: /v\.money/ },
];

describe('T-1403: where the You column went', () => {
  it('the play screen has no side column, and the pause screen shows Me', () => {
    expect(src('Play.svelte')).not.toMatch(/<aside/);
    expect(src('Pause.svelte')).toMatch(/<You \/>/);
  });
  for (const f of FACTS)
    it(`${f.fact}: ${f.where}`, () => {
      expect(src(f.file)).toMatch(f.shows);
    });
});
