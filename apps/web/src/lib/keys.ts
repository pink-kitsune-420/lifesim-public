// Keyboard play (T-1801): a few keys for what you do most, and never while you type. Every control is a button, so
// Tab and Enter already reach everything; these are the short way.
//   1–3  the things in Now              1–9  a scene card's choices, in order
//   A    Act (type to search; ↓ to the list)
//   P, Esc  the pause screen            ?    this list

export type KeyCommand =
  { kind: 'now'; n: number } | { kind: 'card'; n: number } | { kind: 'act' } | { kind: 'bag' } | { kind: 'pause' } | { kind: 'help' };

export interface KeyState {
  /** A small panel is open (Act, a person, help): it has its own keys (Esc closes it). */
  pop: boolean;
  /** The pause screen is open (Esc closes it). */
  pause: boolean;
  /** A scene card is open: digits pick its choices. */
  card: boolean;
  /** A conversation covers the screen: it has a text box and its own buttons. */
  talk: boolean;
}

export interface KeyLike {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  target?: EventTarget | null;
}

/** Typing somewhere: a text box, a list to pick from, or anything editable. */
export function typingIn(t: EventTarget | null | undefined): boolean {
  const el = t as (HTMLElement & { isContentEditable?: boolean }) | null | undefined;
  if (!el || typeof el.tagName !== 'string') return false;
  const tag = el.tagName.toLowerCase();
  if (tag === 'textarea' || tag === 'select' || el.isContentEditable) return true;
  if (tag !== 'input') return false;
  const type = ((el as HTMLInputElement).type ?? 'text').toLowerCase();
  return !['button', 'checkbox', 'radio', 'range', 'submit', 'reset', 'file', 'color'].includes(type);
}

export function commandFor(e: KeyLike, s: KeyState, maxNow = 3): KeyCommand | null {
  if (e.ctrlKey || e.metaKey || e.altKey || typingIn(e.target)) return null;
  if (s.pop || s.pause || s.talk) return null;
  const digit = /^[1-9]$/.test(e.key) ? Number(e.key) : 0;
  if (s.card) return digit ? { kind: 'card', n: digit } : e.key === '?' ? { kind: 'help' } : null;
  if (digit && digit <= maxNow) return { kind: 'now', n: digit };
  if (e.key === 'a' || e.key === 'A' || e.key === 'f' || e.key === 'F') return { kind: 'act' };
  if (e.key === 'b' || e.key === 'B') return { kind: 'bag' };
  if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') return { kind: 'pause' };
  if (e.key === '?') return { kind: 'help' };
  return null;
}

/** For the help list (turn-friendly Text/VN modes). */
export const KEYS: [string, string][] = [
  ['1 – 6', 'Do one of the things in Now'],
  ['1 – 9', 'In a scene, pick a choice'],
  ['A or F', 'Act: everything you can do (type to search, ↓ to the list)'],
  ['B', 'Open Bag & Pockets'],
  ['P or Esc', 'Menu: settings, save/load, Story Director…'],
  ['Esc', 'Close what is open'],
  ['Tab, Enter', 'Move between buttons and press one'],
  ['?', 'This list'],
];

/** Mode-aware shortcut list reflecting walkable controls when active. */
export function keysForMode(walkable: boolean): [string, string][] {
  if (!walkable) return KEYS;
  return [
    ['WASD / Arrows', 'Move around the room'],
    ['Shift', 'Sprint while moving'],
    ['E', 'Use the nearest station'],
    ['G', 'Take hold of furniture, or let go. While you hold it: F lifts it, Q and R turn it'],
    ['Z', 'Take a thing in your hands. Again to throw it: hold the key for a harder throw'],
    ['Shift + Z', 'Push a thing with your open hand, or knock it over. With the mouse: Shift and drag across it'],
    ['F, V', 'With a thing in your hands: set it down, put it in your bag. Q and R turn it, Page Up and Page Down hold it higher or lower'],
    ['Mouse or finger', 'Drag a thing to move it by hand. Let go with a flick to throw it. The wheel lifts it, Shift and the wheel turn it'],
    ['T', 'Talk: chat with people here'],
    ['Q and R', 'Turn the view (2D)'],
    ['Page Up / Page Down', 'Tilt the view (2D)'],
    ['0', 'Reset the camera'],
    ['F', 'Act: everything you can do (type to search, ↓ to the list)'],
    ['J K L I', 'In a bout: strike high, to the side, low, or thrust'],
    ['F, C, Space', 'In a bout: shield up, shield low, step back'],
    ['X (hold)', 'Square up to someone. Nobody is hit until you choose to'],
    ['1 – 9', 'In a fight: spells. Face to face: what to do about it'],
    ['1 – 6', 'Do one of the visible things in Now'],
    ['B', 'Open Bag & Pockets'],
    ['P or Esc', 'Menu: settings, save/load, Story Director…'],
    ['?', 'This list'],
  ];
}
