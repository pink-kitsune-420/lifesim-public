import { SLOTS, type Game, type ModApi, type World, type PanelBlock } from '@lifesim/engine';
import { atHome, deckItem, needsEquipment } from './game-equipment';
import { cardProgress, rewardPlay } from './play-rewards';
import { pokerDeck } from './poker';

const suits = 'cdhs',
  ranks = 'A23456789TJQK';
const rank = (c: string) => ranks.indexOf(c[0]!);
const red = (c: string) => 'dh'.includes(c[1]!);
const descending = (high: string, low: string) => rank(high) === rank(low) + 1 && red(high) !== red(low);
export type Layout = { stock: string[]; waste: string[]; foundations: string[][]; columns: string[][]; hidden: number[] };
// Keep one checkpoint and compact commands, including the redo branch, in each save.
type History = { base: Layout; steps: string[]; cursor: number; fromDeal: boolean };
type Patience = {
  id: string;
  revision: number;
  open: boolean;
  board: Layout;
  previous?: Layout;
  history?: History;
  bestProgress?: number;
  leastStock?: number;
  plays: number;
};
const flag = 'activities.solitaire';
const gameOf = (world: World) => world.flags[flag] as Patience | undefined;
export const solitaireResume = (world: World) => (gameOf(world)?.open ? 'Resume Solitaire' : null);
export function dealSolitaire(shuffled: string[]): Layout {
  const stock = [...shuffled],
    columns = Array.from({ length: 7 }, () => [] as string[]);
  for (let row = 0; row < 7; row++) for (let col = row; col < 7; col++) columns[col]!.push(stock.pop()!);
  return { stock, waste: [], foundations: [[], [], [], []], columns, hidden: [0, 1, 2, 3, 4, 5, 6] };
}
type Source = { id: string; pile: string[]; index: number; column?: number };
function sources(b: Layout): Source[] {
  const out: Source[] = [];
  if (b.waste.length) out.push({ id: 'w', pile: b.waste, index: b.waste.length - 1 });
  b.foundations.forEach((pile, i) => {
    if (pile.length) out.push({ id: 'f' + i, pile, index: pile.length - 1 });
  });
  b.columns.forEach((pile, col) => {
    for (let i = pile.length - 1; i >= b.hidden[col]!; i--) {
      if (i < pile.length - 1 && !descending(pile[i]!, pile[i + 1]!)) break;
      out.push({ id: 't' + col + '.' + i, pile, index: i, column: col });
    }
  });
  return out;
}
export function solitaireMoves(b: Layout) {
  const moves: { from: string; to: string }[] = [];
  for (const s of sources(b)) {
    const card = s.pile[s.index]!,
      suit = suits.indexOf(card[1]!);
    if (!s.id.startsWith('f') && s.index === s.pile.length - 1 && rank(card) === b.foundations[suit]!.length)
      moves.push({ from: s.id, to: 'f' + suit });
    b.columns.forEach((pile, col) => {
      if (col === s.column) return;
      if (pile.length ? descending(pile.at(-1)!, card) : rank(card) === 12) moves.push({ from: s.id, to: 't' + col });
    });
  }
  return moves;
}
export function moveSolitaire(b: Layout, from: string, to: string) {
  if (!solitaireMoves(b).some((m) => m.from === from && m.to === to)) throw Error('Unavailable card move.');
  const s = sources(b).find((s) => s.id === from)!;
  const dest = (to.startsWith('t') ? b.columns : b.foundations)[Number(to.slice(1))]!;
  dest.push(...s.pile.splice(s.index));
  if (s.column !== undefined && s.pile.length && s.pile.length === b.hidden[s.column]) b.hidden[s.column] = s.pile.length - 1;
}
const won = (b: Layout) => b.foundations.every((p) => p.length === 13);
type Move = ReturnType<typeof solitaireMoves>[number];
function foundationMove(b: Layout) {
  return sources(b).find(
    (s) =>
      !s.id.startsWith('f') && s.index === s.pile.length - 1 && rank(s.pile[s.index]!) === b.foundations[suits.indexOf(s.pile[s.index]![1]!)]!.length,
  );
}
// A finish is offered only if every remaining card can actually go home in sequence.
function finishCount(b: Layout) {
  if (won(b) || b.stock.length || b.hidden.some(Boolean)) return 0;
  const copy = structuredClone(b);
  const count = finish(copy);
  return won(copy) ? count : 0;
}
function finish(b: Layout) {
  let count = 0;
  for (let src = foundationMove(b); src; src = foundationMove(b)) {
    const card = src.pile.pop()!;
    b.foundations[suits.indexOf(card[1]!)]!.push(card);
    count++;
  }
  return count;
}
function applyPlay(b: Layout, cmd: string) {
  if (cmd === 'finish') return finish(b);
  if (cmd === 'stock') {
    if (b.stock.length) b.waste.push(b.stock.pop()!);
    else b.stock = b.waste.splice(0).reverse();
  } else {
    const [from, to] = cmd.split('>');
    moveSolitaire(b, from!, to!);
  }
  return 1;
}
function hintMoves(b: Layout, moves: Move[]) {
  const scored: { move: Move; priority: number }[] = [];
  const visible = sources(b);
  for (const move of moves) {
    const src = visible.find((s) => s.id === move.from)!;
    if (src.id.startsWith('f')) continue;
    const card = src.pile[src.index]!;
    const exposes = src.column !== undefined && src.index === b.hidden[src.column] && src.index > 0;
    let priority: number;
    if (move.to.startsWith('f')) {
      const safe = [...suits].every((s, i) => red('A' + s) === red(card) || b.foundations[i]!.length >= rank(card));
      priority = safe ? 0 : 3;
    } else if (exposes) priority = 1;
    else if (src.id === 'w') priority = 2;
    else if (src.index > 0 && rank(src.pile[src.index - 1]!) === b.foundations[suits.indexOf(src.pile[src.index - 1]![1]!)]!.length) priority = 3;
    else continue;
    // Equivalent empty columns need just one suggestion.
    if (
      move.to.startsWith('t') &&
      !b.columns[Number(move.to.slice(1))]!.length &&
      scored.some((x) => x.move.from === move.from && x.move.to.startsWith('t') && !b.columns[Number(x.move.to.slice(1))]!.length)
    )
      continue;
    scored.push({ move, priority });
  }
  return scored.sort((a, b) => a.priority - b.priority).map((x) => x.move.from + '>' + x.move.to);
}
// Banking cards and uncovering columns both advance a deal. Keep the best position
// outside undo history so replaying a move or restarting cannot pay for it again.
const dealProgress = (b: Layout) => b.foundations.reduce((n, p) => n + p.length, 0) - b.hidden.reduce((n, h) => n + h, 0);

function history(s: Patience): History {
  return (s.history ??= { base: structuredClone(s.board), steps: [], cursor: 0, fromDeal: s.plays === 0 });
}
function restore(s: Patience, h: History) {
  s.board = structuredClone(h.cursor < 0 ? s.previous! : h.base);
  for (let i = 0; i < h.cursor; i++) applyPlay(s.board, h.steps[i]!);
}
function choices(s: Patience) {
  const choices: { key: string; data: string; label: string }[] = [];
  const add = (cmd: string, label: string) => choices.push({ data: cmd, key: s.id + '-' + s.revision + '-' + cmd, label });
  if (!won(s.board)) {
    if (s.board.stock.length || s.board.waste.length) add('stock', s.board.stock.length ? 'Draw a card' : 'Turn waste over');
    if (finishCount(s.board)) add('finish', 'Finish automatically');
    for (const m of solitaireMoves(s.board)) add(m.from + '>' + m.to, 'Move cards');
  }
  const cursor = s.history?.cursor ?? 0;
  if (cursor > 0 || (cursor === 0 && s.previous)) add('undo', 'Undo move');
  if (s.history && cursor < s.history.steps.length) add('redo', 'Redo move');
  if (s.history?.fromDeal && cursor > 0) add('restart', 'Restart deal');
  add('new', 'New deal');
  add('close', 'Put deck away');
  return choices;
}
function deal(g: Game): Patience {
  return { id: 's' + g.log.length, revision: 0, open: true, plays: 0, board: dealSolitaire(g.rng.shuffle(pokerDeck)) };
}
export function startSolitaire(g: Game): void {
  const old = gameOf(g.world);
  g.setFlag(undefined, flag, old ? { ...old, open: true } : deal(g));
}
export function closeSolitaire(g: Game): void {
  const old = gameOf(g.world);
  if (old?.open) g.setFlag(undefined, flag, { ...old, open: false });
}
export function registerSolitaire(api: ModApi) {
  api.action({
    id: flag,
    label: (c) => (gameOf(c.world) ? 'Resume solitaire' : 'Play solitaire'),
    menuGroup: 'Cards',
    category: 'Games',
    visible: (c) => !!c.actor.isPlayer && (atHome(c.game) || c.place.tags.includes('cafe')),
    available: (c) => (atHome(c.game) ? needsEquipment(c.game, deckItem) : c.game.isOpen(c.place) || 'The café is closed.'),
    minutes: (c) => (gameOf(c.world) ? 0 : 1),
    perform: (c) => {
      const old = gameOf(c.world);
      c.game.setFlag(undefined, flag, old ? { ...old, open: true } : deal(c.game));
    },
  });
  api.action({
    id: 'activities.solitaire-play',
    category: 'Games',
    listed: false,
    label: (c) => c.variant!.label!,
    visible: (c) => !!c.actor.isPlayer && !!gameOf(c.world)?.open,
    variants: (c) => choices(gameOf(c.world)!),
    minutes: (c) => {
      const cmd = String(c.variant?.data);
      if (cmd === 'new') return 1;
      const s = gameOf(c.world)!;
      const count = cmd === 'finish' ? finishCount(s.board) : Number(cmd === 'stock' || cmd.includes('>'));
      return Math.floor((s.plays + count) / 5) - Math.floor(s.plays / 5);
    },
    perform: (c) => {
      const cmd = String(c.variant!.data),
        s = structuredClone(gameOf(c.world)!);
      if (cmd === 'new') {
        c.game.setFlag(undefined, flag, deal(c.game));
        return;
      }
      if (cmd === 'close') s.open = false;
      else {
        s.bestProgress ??= dealProgress(s.board);
        s.leastStock ??= s.board.stock.length;
        const h = history(s);
        if (cmd === 'undo' || cmd === 'redo') {
          h.cursor += cmd === 'undo' ? -1 : 1;
          restore(s, h);
          // A legacy save can have a redo branch from before practice was tracked.
          s.bestProgress = Math.max(s.bestProgress, dealProgress(s.board));
          s.leastStock = Math.min(s.leastStock, s.board.stock.length);
        } else if (cmd === 'restart') {
          h.steps = [];
          h.cursor = 0;
          s.board = structuredClone(h.base);
        } else {
          if (h.cursor < 0) {
            h.base = structuredClone(s.board);
            h.cursor = 0;
            delete s.previous;
          }
          h.steps.splice(h.cursor);
          s.plays += applyPlay(s.board, cmd);
          const progress = Math.max(0, dealProgress(s.board) - s.bestProgress);
          const drawn = Math.max(0, s.leastStock - s.board.stock.length);
          if (progress || drawn) {
            rewardPlay(c.game, {
              fun: 0.25 * progress + 0.1 * drawn,
              intelligence: 0.01 * progress,
              practice: { skill: 'skill.solitaire', points: 0.06 * progress },
            });
            s.bestProgress += progress;
            s.leastStock -= drawn;
          }
          h.steps.push(cmd);
          h.cursor++;
        }
      }
      s.revision++;
      c.game.setFlag(undefined, flag, s);
    },
  });
  api.gate({
    id: 'activities.at-solitaire',
    check: (c, o) =>
      !c.actor.isPlayer || !gameOf(c.world)?.open || o.actionId === 'activities.solitaire-play' || 'Put the deck away to return to your day.',
  });
  api.panel({
    id: 'activities.solitaire-table',
    slot: SLOTS.dialog,
    open: (g) => !!gameOf(g.world)?.open,
    render(g, { viewer }) {
      const s = gameOf(g.world);
      if (viewer !== g.player.id || !s?.open) return null;
      const b = s.board,
        opts = g.options(viewer, { action: 'activities.solitaire-play' }).filter((o) => o.enabled);
      const board: PanelBlock = {
        type: 'solitaire',
        turn: s.id + '-' + s.revision,
        stock: b.stock.length,
        waste: b.waste.at(-1),
        banked: b.foundations.reduce((n, p) => n + p.length, 0),
        hints: hintMoves(b, solitaireMoves(b)),
        foundations: b.foundations.map((p) => p.at(-1) ?? null),
        columns: b.columns.map((p, i) => p.slice(b.hidden[i])),
        hidden: b.hidden,
        won: won(b),
        moves: opts
          .filter((o) => String(o.data).includes('>'))
          .map((o) => {
            const [from, to] = String(o.data).split('>');
            return { from: from!, to: to!, key: o.key };
          }),
        actions: opts.filter((o) => !String(o.data).includes('>')).map((o) => ({ cmd: String(o.data), label: o.label, key: o.key })),
      };
      return {
        title: 'Solitaire',
        blocks: [
          board,
          {
            type: 'boardGuide',
            progress: cardProgress(g),
            text: 'Draw one card at a time. Build each suit from ace to king on the foundations. In the seven columns, stack alternating colors in descending order. Only a king or a run starting with a king can fill an empty column. Tap a card or run to select it, then tap a highlighted pile to move it. Tap the selected card again to cancel. Dragging moves it directly. Moving the last face-up cards in a column turns over the card underneath. Use Hint to cycle suggestions. D draws, H shows a hint and Ctrl or ⌘ Z undoes. Put the deck away to save your place. Working through the stock earns Fun. A new best for cards uncovered and banked earns Fun, Cards skill and a little Intelligence. A deal takes one game minute, then five plays take another.',
          },
        ],
      };
    },
  });
}
