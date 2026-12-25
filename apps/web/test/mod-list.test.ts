import { describe, expect, it } from 'vitest';
import { withNewMods } from '../src/lib/mod-list';

describe('modules for a returning player', () => {
  const defaults = ['needs', 'combat', 'firearms'];
  it('gain a new one that is on by default, once', () => {
    expect(withNewMods(['needs', 'combat'], defaults, null)).toEqual(['needs', 'combat', 'firearms']);
    expect(withNewMods(['needs', 'combat'], defaults, defaults)).toEqual(['needs', 'combat']);
  });
  it('keep off what was turned off, and keep what they added themselves', () => {
    expect(withNewMods(['needs', 'my-pack'], defaults, null)).toEqual(['needs', 'my-pack', 'firearms']);
    expect(withNewMods(['needs'], [...defaults, 'blasters'], defaults)).toEqual(['needs', 'blasters']);
  });
});
