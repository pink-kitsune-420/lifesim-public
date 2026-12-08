// The pause screen's pieces (T-1406): section icons, and its notes (what's new) from mods' SLOTS.notes panels.

import { SLOTS, type Game, type PauseSection } from '@lifesim/engine';

/** Stroke icons, 24x24. */
export const ICONS: Record<PauseSection, string> = {
  me: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4 4-6 8-6s7 2 8 6',
  goals: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01',
  people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2 20c.8-3.4 3.4-5 7-5s6.2 1.6 7 5M16 4.5a3.5 3.5 0 0 1 0 6.5M18 15c2 .6 3.4 2.2 4 5',
  journal: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11M9 8h6',
  money: 'M3 7h18v12H3zM3 11h18M16 15h2',
  jobs: 'M4 8h16v11H4zM9 8V5h6v3M4 13h16',
  settings: 'M4 6h16M4 12h16M4 18h16M8 4v4M15 10v4M10 16v4',
};

/** The button's icon for a look's `icon` word. */
export const LOOK_ICONS: Record<string, string> = {
  phone: 'M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM11 18h2',
  bag: 'M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2',
  menu: 'M4 6h16M4 12h16M4 18h16',
  web: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20',
};

export interface Note {
  /** Changes when the note says something new, so the badge counts it again. */
  key: string;
  title: string;
  text: string;
  opens?: string;
}

export function pauseNotes(game: Game): Note[] {
  return game.panels(SLOTS.notes, { viewer: game.world.playerId }).flatMap((p) => {
    const text = p.blocks.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join(' ');
    const title = p.title ?? text;
    if (!title) return [];
    return [{ key: `${p.id}:${title}`, title, text: p.title ? text : '', opens: p.opens }];
  });
}
