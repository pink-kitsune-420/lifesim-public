import type { Game, Id, ItemDef } from '@lifesim/engine';

/** Something to draw with. Which ones there are follows from how far a world has got, not from its name. */
export interface DrawingTool {
  id: Id;
  /** What has to be in your bag. */
  item: Id;
  label: string;
  /** "Spray", "Chalk": what the button says. */
  verb: string;
  /** How it lies on a wall. */
  look: 'charcoal' | 'chalk' | 'brush' | 'spray' | 'light';
  /** Which of `COLORS` and `WIDTHS` it comes in. */
  colors: readonly number[];
  widths: readonly number[];
  /** Metres of line before one of them is used up. Without it, it lasts. */
  metres?: number;
  /** Rain takes it off, and so does a wet hand. */
  washes?: true;
}

export const TOOLS: readonly DrawingTool[] = [
  { id: 'charcoal', item: 'charcoal-ochre', label: 'Charcoal and ochre', verb: 'Draw', look: 'charcoal', colors: [0, 24, 25, 26, 27, 28, 29, 3], widths: [0, 1, 2, 3], metres: 120 },
  { id: 'chalk', item: 'drawing-chalk', label: 'Chalk', verb: 'Chalk', look: 'chalk', colors: [3, 9, 23, 18, 12, 21, 6, 15], widths: [1, 2], metres: 80, washes: true },
  { id: 'paint', item: 'paint-box', label: 'Paints and brushes', verb: 'Paint', look: 'brush', colors: [0, 2, 3, 4, 5, 7, 8, 10, 11, 13, 14, 16, 17, 19, 20, 22, 23, 24, 25, 29], widths: [0, 1, 2, 3], metres: 260 },
  { id: 'spray', item: 'spray-paint', label: 'Spray cans', verb: 'Spray', look: 'spray', colors: [0, 1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 13, 14, 15, 16, 17, 19, 20, 21, 22, 23, 30, 31], widths: [1, 2, 3, 4], metres: 180 },
  { id: 'light', item: 'light-pen', label: 'Light pen', verb: 'Draw', look: 'light', colors: [3, 5, 7, 8, 30, 14, 15, 17, 18, 20, 31, 23], widths: [0, 1, 2] },
]; // prettier-ignore

/** To get a drawing off again. */
export const SCRUBBER = 'scrubbing-brush';
export const ITEMS: readonly ItemDef[] = [
  { id: 'charcoal-ochre', label: 'Charcoal and ochre', price: 3, size: 'small', weightKg: 0.3, tags: ['drawing', 'until:medieval', 'sold:groceries', 'sold:gear', 'sold:smith'], description: 'Burnt sticks, red and yellow earth, and a little fat to bind it. Walls have been drawn on with less.' },
  { id: 'drawing-chalk', label: 'Box of chalk', price: 3, size: 'small', weightKg: 0.2, tags: ['drawing', 'from:ancient', 'sold:groceries', 'sold:gear', 'sold:smith'], description: 'Eight colours. The next rain takes it off again.' },
  { id: 'paint-box', label: 'Paints and brushes', price: 16, size: 'small', weightKg: 0.9, tags: ['drawing', 'from:medieval', 'sold:groceries', 'sold:gear', 'sold:smith'], description: 'For signs, walls, and anything else that will hold still.' },
  { id: 'spray-paint', label: 'Spray cans', price: 14, size: 'small', weightKg: 1.4, tags: ['drawing', 'from:digital', 'sold:gear', 'sold:groceries', 'scavenge:tools'], description: 'A bag of them. They rattle, which is not ideal at night.' },
  { id: 'light-pen', label: 'Light pen', price: 40, size: 'small', weightKg: 0.1, tags: ['drawing', 'from:automated', 'sold:gear', 'sold:workshop', 'sold:groceries'], description: 'Leaves a line that goes on shining. It never runs dry.' },
  { id: SCRUBBER, label: 'Bucket and scrubbing brush', price: 6, size: 'medium', weightKg: 1.1, tags: ['cleaning', 'sold:groceries', 'sold:gear', 'sold:smith'], description: 'Gets nearly anything off a wall, given an hour and an arm to spare.' },
]; // prettier-ignore

export const toolsOf = (game: Game): readonly DrawingTool[] => game.content.customRegistry<DrawingTool>('drawing-tools')?.all() ?? [];
export const toolOf = (game: Game, id: Id): DrawingTool | undefined => toolsOf(game).find((t) => t.id === id);
/** What somebody has on them to draw with. */
export const toolsHeld = (game: Game, who: Id): DrawingTool[] => toolsOf(game).filter((t) => game.has(who, t.item) > 0);
