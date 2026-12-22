import { describe, expect, it } from 'vitest';
import { commandFor, keysForMode, typingIn } from '../src/lib/keys';

// T-1801: the keys, and never while typing.
const free = { pop: false, pause: false, card: false, talk: false };
const el = (tagName: string, type?: string, editable = false) => ({ tagName, type, isContentEditable: editable }) as unknown as EventTarget;

describe('keyboard play (T-1801)', () => {
  it('on the play screen: 1–3 Now, A/F Act, P or Esc pause, ? help', () => {
    expect(commandFor({ key: '1' }, free)).toEqual({ kind: 'now', n: 1 });
    expect(commandFor({ key: '3' }, free)).toEqual({ kind: 'now', n: 3 });
    expect(commandFor({ key: '4' }, free)).toBeNull();
    expect(commandFor({ key: 'a' }, free)).toEqual({ kind: 'act' });
    expect(commandFor({ key: 'f' }, free)).toEqual({ kind: 'act' });
    expect(commandFor({ key: 'F' }, free)).toEqual({ kind: 'act' });
    expect(commandFor({ key: 'P' }, free)).toEqual({ kind: 'pause' });
    expect(commandFor({ key: 'Escape' }, free)).toEqual({ kind: 'pause' });
    expect(commandFor({ key: '?' }, free)).toEqual({ kind: 'help' });
    expect(commandFor({ key: 'x' }, free)).toBeNull();
  });

  it('mode-aware help list reflects walkable controls', () => {
    const walkKeys = keysForMode(true).map(([k]) => k);
    expect(walkKeys).toContain('WASD / Arrows');
    expect(walkKeys).toContain('E');
    expect(walkKeys).toContain('0');
    expect(walkKeys).toContain('F');
    const textKeys = keysForMode(false).map(([k]) => k);
    expect(textKeys).toContain('A or F');
  });

  it('a scene card: digits pick its choices, nothing else runs behind it', () => {
    const card = { ...free, card: true };
    expect(commandFor({ key: '2' }, card)).toEqual({ kind: 'card', n: 2 });
    expect(commandFor({ key: '7' }, card)).toEqual({ kind: 'card', n: 7 });
    expect(commandFor({ key: 'a' }, card)).toBeNull();
    expect(commandFor({ key: 'Escape' }, card)).toBeNull();
  });

  it('never while typing, with a modifier, or with a panel, the pause screen or a conversation open', () => {
    for (const target of [el('INPUT', 'text'), el('INPUT', 'search'), el('TEXTAREA'), el('SELECT'), el('DIV', undefined, true)]) {
      expect(typingIn(target)).toBe(true);
      expect(commandFor({ key: '1', target }, free)).toBeNull();
      expect(commandFor({ key: 'a', target }, free)).toBeNull();
    }
    expect(typingIn(el('INPUT', 'checkbox'))).toBe(false);
    expect(commandFor({ key: '1', target: el('BUTTON') }, free)).toEqual({ kind: 'now', n: 1 });
    expect(commandFor({ key: '1', ctrlKey: true }, free)).toBeNull();
    expect(commandFor({ key: 'a', metaKey: true }, free)).toBeNull();
    for (const s of [{ pop: true }, { pause: true }, { talk: true }]) expect(commandFor({ key: '1' }, { ...free, ...s })).toBeNull();
  });
});
