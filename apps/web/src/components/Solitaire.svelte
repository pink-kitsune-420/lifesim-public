<script lang="ts">
  import { untrack } from 'svelte';
  import type { PanelBlock } from '@lifesim/engine';
  import { session } from '../lib/session.svelte';
  let { board }: { board: Extract<PanelBlock, { type: 'solitaire' }> } = $props();

  const suits = 'cdhs';
  const symbols: Record<string, string> = { s: '♠', c: '♣', d: '♦', h: '♥' };
  const names: Record<string, string> = { s: 'spades', c: 'clubs', d: 'diamonds', h: 'hearts' };
  const ranks: Record<string, string> = { A: 'Ace', K: 'King', Q: 'Queen', J: 'Jack', T: '10' };
  const name = (c: string) => (ranks[c[0]!] ?? c[0]) + ' of ' + names[c[1]!];
  const action = (cmd: string) => board.actions.find((a) => a.cmd === cmd);
  function cardAt(from: string) {
    if (from === 'w') return board.waste;
    if (from.startsWith('f')) return board.foundations[Number(from.slice(1))];
    const [col, index] = from.slice(1).split('.').map(Number);
    return board.columns[col!]?.[index! - (board.hidden[col!] ?? 0)];
  }
  function runSize(from: string) {
    if (!from.startsWith('t')) return 1;
    const [col, index] = from.slice(1).split('.').map(Number);
    return board.columns[col!]!.length + board.hidden[col!]! - index!;
  }
  function destination(to: string) {
    const i = Number(to.slice(1));
    if (to.startsWith('f')) return 'the ' + names[suits[i]!] + ' foundation';
    const top = board.columns[i]!.at(-1);
    return top ? 'the ' + name(top) + ' in column ' + (i + 1) : 'empty column ' + (i + 1);
  }
  let table: HTMLElement;
  let choice = $state(''),
    hintIndex = $state(-1),
    more = $state(false),
    confirm = $state('');
  let lastPlay = $state(''),
    turnedUp = $state('');
  // Capture the visible cards before the engine changes either pile.
  type Placement = { turn: string; cards: string[]; origin?: DOMRect; column: number; hidden: number; message: string };
  let placement: Placement | undefined;
  function showPlacement(move: Placement) {
    const buttons = Array.from(table.querySelectorAll<HTMLButtonElement>('button[data-card]'));
    const landed = buttons.find((b) => b.dataset.card === move.cards[0]);
    const box = landed?.getBoundingClientRect();
    if (move.origin && box && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const dx = move.origin.left - box.left,
        dy = move.origin.top - box.top;
      buttons
        .filter((b) => move.cards.includes(b.dataset.card!))
        .forEach((b, i) => {
          b.animate(
            [
              { transform: 'translate(' + dx + 'px,' + dy + 'px)', zIndex: 10 + i },
              { transform: 'translate(0,0)', zIndex: 10 + i },
            ],
            { duration: 190, easing: 'ease-out' },
          );
        });
    }
    let message = move.message;
    if (move.column >= 0 && board.hidden[move.column]! < move.hidden) {
      turnedUp = board.columns[move.column]![0]!;
      message += ' Turned up the ' + name(turnedUp) + ' in column ' + (move.column + 1) + '.';
    }
    lastPlay = message;
  }
  let busy = false,
    suppressClick = false;
  let press: { from: string; id: number; x: number; y: number; turn: string } | undefined;
  let drag = $state<{ from: string; x: number; y: number; over: string }>();
  const turn = $derived(board.turn);
  $effect(() => {
    const current = turn;
    if (placement && placement.turn !== current) {
      const move = placement;
      placement = undefined;
      untrack(() => showPlacement(move));
    }
    choice = '';
    hintIndex = -1;
    confirm = '';
    more = false;
    drag = undefined;
    press = undefined;
  });
  const hint = $derived(hintIndex >= 0 ? board.hints[hintIndex]?.split('>') : undefined);
  const destinations = $derived(board.moves.filter((m) => m.from === choice));
  const target = (to: string) => destinations.find((m) => m.to === to);
  const canPick = (from: string) => board.moves.some((m) => m.from === from);
  async function play(key: string, glide = false) {
    if (busy) return;
    busy = true;
    const move = board.moves.find((m) => m.key === key);
    const cmd = board.actions.find((a) => a.key === key)?.cmd;
    const moved = move && cardAt(move.from);
    const feedback: Record<string, string> = {
      stock: board.stock ? 'Drew a card.' : 'Turned the waste over.',
      undo: 'Move undone.',
      redo: 'Move restored.',
      restart: 'Deal restarted.',
    };
    turnedUp = '';
    const message = feedback[cmd ?? ''] ?? '';
    if (move && moved) {
      const subject = name(moved) + (runSize(move.from) > 1 ? ' and its run' : '');
      const column = move.from.startsWith('t') ? Number(move.from.slice(1).split('.')[0]) : -1;
      const cards = column >= 0 ? board.columns[column]!.slice(-runSize(move.from)) : [moved];
      const origin = glide ? table.querySelector('[data-card="' + moved + '"]')?.getBoundingClientRect() : undefined;
      placement = {
        turn: board.turn,
        cards,
        origin,
        column,
        hidden: board.hidden[column] ?? 0,
        message: 'Moved the ' + subject + ' to ' + destination(move.to) + '.',
      };
    }
    choice = '';
    hintIndex = -1;
    try {
      const result = await session.perform(key);
      if (!result.ok) placement = undefined;
      else if (!move) lastPlay = message;
    } finally {
      busy = false;
    }
  }
  function command(cmd: string) {
    const a = action(cmd);
    if (a) void play(a.key);
  }
  function pick(from: string, to?: string) {
    if (suppressClick || confirm || busy) return;
    turnedUp = '';
    hintIndex = -1;
    const move = to && target(to);
    if (move) {
      void play(move.key, true);
      return;
    }
    if (choice === from) {
      choice = '';
      return;
    }
    choice = canPick(from) ? from : '';
  }
  function sendToFoundation(from: string) {
    if (confirm || busy) return;
    const move = board.moves.find((m) => m.from === from && m.to.startsWith('f'));
    if (move) void play(move.key, true);
  }
  function showHint() {
    choice = '';
    hintIndex = board.hints.length ? (hintIndex + 1) % board.hints.length : 0;
  }
  function begin(e: PointerEvent, from: string) {
    if (!e.isPrimary || e.button !== 0 || !canPick(from) || confirm) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    press = { from, id: e.pointerId, x: e.clientX, y: e.clientY, turn: board.turn };
  }
  function where(e: PointerEvent) {
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-drop]');
    return el && table.contains(el) ? (el.dataset.drop ?? '') : '';
  }
  function movePointer(e: PointerEvent) {
    if (!press || e.pointerId !== press.id || press.turn !== board.turn) return;
    if (!drag && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 7) return;
    choice = press.from;
    hintIndex = -1;
    drag = { from: press.from, x: e.clientX, y: e.clientY, over: where(e) };
  }
  function endPointer(e: PointerEvent) {
    if (!press || press.id !== e.pointerId) return;
    if (drag) {
      const move = e.type === 'pointerup' && press.turn === board.turn && target(where(e));
      suppressClick = true;
      setTimeout(() => {
        suppressClick = false;
      }, 0);
      drag = undefined;
      choice = '';
      if (move) void play(move.key);
    }
    press = undefined;
  }
  function shortcut(e: KeyboardEvent) {
    const el = e.target as HTMLElement | null;
    if (
      e.defaultPrevented ||
      e.repeat ||
      e.altKey ||
      el?.closest('input,textarea,select,[contenteditable=true]') ||
      !(el === document.body || table?.closest('.dialog')?.contains(el)) ||
      drag
    )
      return;
    const k = e.key.toLowerCase();
    if (k === 'escape' && (choice || more || confirm || hintIndex >= 0)) {
      choice = '';
      more = false;
      confirm = '';
      hintIndex = -1;
    } else if (confirm) return;
    else if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y')) {
      const cmd = k === 'y' || e.shiftKey ? 'redo' : 'undo';
      if (!action(cmd)) return;
      command(cmd);
    } else if (!e.ctrlKey && !e.metaKey && !e.shiftKey && k === 'h' && !board.won) showHint();
    else if (!e.ctrlKey && !e.metaKey && !e.shiftKey && k === 'd' && action('stock')) command('stock');
    else return;
    e.preventDefault();
  }
  const status = $derived.by(() => {
    if (board.won) return 'You won Solitaire. All 52 cards are home.';
    const selected = choice && cardAt(choice);
    if (selected) {
      const size = runSize(choice);
      const subject = size === 1 ? name(selected) : size + ' cards starting with the ' + name(selected);
      return (
        'Selected ' +
        subject +
        '. ' +
        (destinations.length === 1 ? 'Tap ' + destination(destinations[0]!.to) + ' to move.' : 'Tap a highlighted pile to move.')
      );
    }
    if (hint && hint[0] && hint[1])
      return 'Move the ' + name(cardAt(hint[0])!) + (runSize(hint[0]) > 1 ? ' and its run' : '') + ' to ' + destination(hint[1]) + '.';
    if (hintIndex >= 0)
      return board.stock
        ? 'Draw a card from the stock.'
        : board.waste
          ? 'Turn the waste over to draw again.'
          : 'No forward move to suggest. Try undoing a move.';
    if (action('finish')) return 'Every remaining card can go straight to its foundation.';
    if (!board.moves.length && !action('stock')) return 'No legal moves left. Undo a move or open Deal options.';
    if (lastPlay === 'Drew a card.' && board.waste) return 'Drew the ' + name(board.waste) + '.';
    return lastPlay || 'Tap a card or run, then tap its destination. You can also drag it there.';
  });
</script>

<svelte:window onpointermove={movePointer} onpointerup={endPointer} onpointercancel={endPointer} onkeydown={shortcut} />
{#snippet face(card: string)}
  <span class="ink" class:red={'hd'.includes(card[1]!)}><b>{card[0] === 'T' ? '10' : card[0]}</b><span>{symbols[card[1]!]}</span></span>
{/snippet}
<section bind:this={table} aria-label="Solitaire table" class="table">
  <div class="top">
    <div class="pile">
      <span class="caption">Stock</span>
      <button
        class="stock"
        class:hinted={hintIndex >= 0 && !hint && !!action('stock')}
        class:back={board.stock > 0}
        disabled={!action('stock') || !!confirm}
        aria-label={action('stock')?.label ?? 'Empty stock'}
        onclick={() => command('stock')}
      >
        {#if board.stock}<span class="count">{board.stock}</span>{:else}<span>{board.waste ? '↻' : '—'}</span>{/if}
      </button>
    </div>
    <div class="pile">
      <span class="caption">Waste</span>
      <button
        data-card={board.waste}
        class:slot={!board.waste}
        class:chosen={choice === 'w'}
        class:hinted={hint?.[0] === 'w'}
        class:movable={canPick('w')}
        disabled={!canPick('w') || !!confirm}
        aria-pressed={choice === 'w'}
        aria-label={board.waste ? 'Waste: ' + name(board.waste) : 'Empty waste'}
        onpointerdown={(e) => begin(e, 'w')}
        onclick={() => pick('w')}
        ondblclick={() => sendToFoundation('w')}
      >
        {#if board.waste}{@render face(board.waste)}{:else}—{/if}
      </button>
    </div>
    <div class="found">
      <div class="caption"><span>Foundations</span><span aria-label={board.banked + ' of 52 cards home'}>{board.banked} / 52</span></div>
      <div class="foundations">
        {#each board.foundations as card, i}{@const id = 'f' + i}{@const suit = suits[i]!}
          <button
            data-card={card}
            data-drop={id}
            class:slot={!card}
            class:chosen={choice === id}
            class:movable={canPick(id)}
            class:target={!!target(id)}
            class:hinted={hint?.[1] === id}
            class:over={!!target(id) && drag?.over === id}
            disabled={(!target(id) && !canPick(id)) || !!confirm}
            aria-label={'Foundation ' + names[suit] + (card ? ', ' + name(card) : ', empty')}
            aria-pressed={choice === id}
            onpointerdown={(e) => begin(e, id)}
            onclick={() => pick(id, id)}
          >
            {#if card}{@render face(card)}{:else}{symbols[suit]}{/if}
          </button>
        {/each}
      </div>
    </div>
  </div>
  <div class="columns">
    {#each board.columns as pile, col}{@const dest = 't' + col}
      {@const hidden = board.hidden[col] ?? 0}
      <section data-drop={dest} aria-label={'Column ' + (col + 1)} class:over={!!target(dest) && drag?.over === dest}>
        {#if hidden}
          <div class="face-down-stack" role="img" aria-label={hidden + (hidden === 1 ? ' face-down card' : ' face-down cards')}>
            {#each Array(hidden) as _}<span class="card-back" aria-hidden="true"></span>{/each}
          </div>
        {/if}
        {#each pile as card, i (card)}{@const index = board.hidden[col]! + i}{@const from = dest + '.' + index}{@const last = i === pile.length - 1}
          <button
            class="face"
            data-card={card}
            class:revealed={card === turnedUp}
            class:chosen={from === choice}
            class:run={choice.startsWith(dest + '.') && index > Number(choice.split('.')[1])}
            class:target={last && !!target(dest)}
            class:movable={canPick(from)}
            class:hinted={hint?.[0] === from || (last && hint?.[1] === dest)}
            disabled={(!target(dest) && !canPick(from)) || !!confirm}
            aria-label={'Column ' + (col + 1) + ', ' + name(card)}
            aria-pressed={from === choice}
            onpointerdown={(e) => begin(e, from)}
            onclick={() => pick(from, dest)}
            ondblclick={() => last && sendToFoundation(from)}
          >
            {@render face(card)}
          </button>
        {:else}
          <button
            class="slot"
            class:target={!!target(dest)}
            class:hinted={hint?.[1] === dest}
            disabled={!target(dest) || !!confirm}
            aria-label={'Empty column ' + (col + 1)}
            onclick={() => pick('', dest)}
          >
            K
          </button>
        {/each}
      </section>
    {/each}
  </div>
</section>
{#if drag}{@const card = cardAt(drag.from)}{#if card}<div class="floating" aria-hidden="true" style:left={drag.x + 'px'} style:top={drag.y + 'px'}>
      {@render face(card)}{#if runSize(drag.from) > 1}<small>×{runSize(drag.from)}</small>{/if}
    </div>{/if}{/if}
<p role="status">{status}</p>
{#if confirm}
  <div class="confirmation">
    <strong>{confirm === 'new' ? 'Replace this deal with a new one?' : 'Return to the start of this deal?'}</strong>
    <div class="tools">
      <button
        onclick={() => {
          confirm = '';
        }}
      >
        Keep playing
      </button><button onclick={() => command(confirm)}>{confirm === 'new' ? 'Deal new cards' : 'Restart deal'}</button>
    </div>
  </div>
{:else}
  <div class="tools">
    {#if action('finish')}<button class="finish" onclick={() => command('finish')}>Finish automatically</button>{/if}
    {#if !board.won}<button onclick={showHint}>Hint</button>{/if}
    <button aria-label="Undo move" disabled={!action('undo')} onclick={() => command('undo')}>Undo</button>
    <button aria-label="Redo move" disabled={!action('redo')} onclick={() => command('redo')}>Redo</button>
    <button
      aria-expanded={more}
      onclick={() => {
        more = !more;
      }}
    >
      Deal options
    </button>
    <button class="leave" onclick={() => command('close')}>Put deck away</button>
  </div>
  {#if more}<div class="tools options">
      {#if action('restart')}<button
          onclick={() => {
            confirm = 'restart';
          }}
        >
          Restart deal
        </button>{/if}
      <button
        onclick={() => {
          confirm = 'new';
        }}
      >
        New deal
      </button>
    </div>{/if}
{/if}

<style>
  .table {
    --gap: clamp(3px, 0.75vw, 9px);
    --height: clamp(3.3rem, 11vw, 5.75rem);
    --card-radius: clamp(5px, 1vw, 9px);
    --back-pattern: repeating-linear-gradient(45deg, #27537a 0 3px, #1e4263 3px 6px);
    color: #f3eee0;
    background: radial-gradient(ellipse at 50% 30%, #1e5245 0%, #14362e 100%);
    border: 1px solid #4e7d6c;
    box-shadow: inset 0 0 0 3px #0e282266;
    border-radius: var(--r-lg);
    padding: clamp(8px, 1.8vw, 18px);
    user-select: none;
    -webkit-user-select: none;
  }
  .top,
  .columns {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: var(--gap);
  }
  .found {
    grid-column: 4 / span 4;
    min-width: 0;
  }
  .foundations {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--gap);
  }
  .caption {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    font-size: clamp(0.7rem, 2.5vw, 0.88rem);
    margin-bottom: 0.34rem;
    line-height: 1.25;
  }
  .caption span + span {
    font-variant-numeric: tabular-nums;
    color: #d3e3d4;
  }
  .columns {
    margin-top: clamp(0.6rem, 2.2vw, 1.25rem);
    padding-top: 0.65rem;
    border-top: 1px solid #487260;
    min-height: calc(var(--height) + 2.6rem);
    align-items: stretch;
  }
  .columns section,
  .pile {
    min-width: 0;
  }
  .face-down-stack {
    display: grid;
    grid-auto-rows: clamp(8px, 1.8vw, 12px);
    pointer-events: none;
  }
  .card-back {
    position: relative;
    box-sizing: border-box;
    height: var(--height);
    border-radius: var(--card-radius);
  }
  .table button,
  .floating {
    box-sizing: border-box;
    background: linear-gradient(180deg, #fffdf6 0%, #f5edd9 100%);
    border: 1.5px solid #d4c9b2;
    border-radius: var(--card-radius);
    box-shadow: 0 3px 7px #00000044;
    color: #172726;
    height: var(--height);
    width: 100%;
    display: grid;
    place-items: center;
    padding: 0;
    font:
      750 clamp(1rem, 4.2vw, 1.62rem)/1.1 system-ui,
      sans-serif;
  }
  .table button:disabled {
    opacity: 1;
    cursor: default;
  }
  .table .face {
    position: relative;
    align-content: start;
    justify-content: start;
    padding: clamp(3px, 0.75vw, 7px);
  }
  .face + .face {
    margin-top: calc(clamp(1.52rem, 5vw, 2.14rem) - var(--height));
  }
  .ink {
    display: inline-flex;
    align-items: baseline;
    gap: 0.03em;
    white-space: nowrap;
    letter-spacing: -0.045em;
  }
  .ink.red {
    color: #b42832;
  }
  .table .slot,
  .table .stock {
    background: #0d272066;
    color: #d0e2d2;
    box-shadow: none;
    border: 1.5px dashed #7aa39488;
  }
  .table .back,
  .card-back,
  .revealed::after {
    background: var(--back-pattern);
    border: 2px solid #e9dfc8;
  }
  .count {
    display: grid;
    place-items: center;
    background: #21493d;
    border-radius: 0.3rem;
    color: white;
    min-width: 1.5em;
    padding: 0.1em;
  }
  .table button[data-card] {
    position: relative;
  }
  .table .revealed {
    box-shadow: inset 0 -4px #40836d;
  }
  @media (prefers-reduced-motion: no-preference) {
    .face.revealed {
      animation: turn-card 360ms ease-in-out;
    }
    .face.revealed::after {
      content: '';
      position: absolute;
      inset: -1px;
      border-radius: inherit;
      pointer-events: none;
      animation: show-back 360ms steps(1, end) forwards;
    }
    @keyframes turn-card {
      0%,
      20%,
      100% {
        transform: perspective(32rem) rotateY(0);
      }
      58% {
        transform: perspective(32rem) rotateY(89deg);
      }
    }
    @keyframes show-back {
      0% {
        opacity: 1;
      }
      58%,
      100% {
        opacity: 0;
      }
    }
  }
  .table .movable {
    touch-action: none;
    cursor: grab;
  }
  .table .chosen,
  .table .run {
    background: #ffe4a5;
  }
  .table .chosen,
  .table .target {
    box-shadow: inset 0 0 0 3px #b96b00;
    border-color: #ffda82;
  }
  .table .target {
    cursor: pointer;
  }
  .table .hinted {
    outline: 2px dashed #ffcc65;
    outline-offset: -3px;
  }
  .table .over {
    outline: 3px solid #ffdf9b;
    outline-offset: 1px;
  }
  .table button:focus-visible,
  .tools button:focus-visible {
    outline: 3px solid var(--sodium);
    outline-offset: -3px;
    z-index: 1;
  }
  .floating {
    position: fixed;
    pointer-events: none;
    z-index: var(--z-toast);
    transform: translate(-50%, -82%);
    width: auto;
    height: auto;
    min-width: 3.1rem;
    padding: 0.45rem;
    box-shadow: 0 4px 12px #0006;
    border: 2px solid #e6ad53;
  }
  .floating small {
    font-size: 0.75rem;
  }
  p {
    margin: 0.6rem 0;
    line-height: 1.4;
  }
  .tools {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    flex-wrap: wrap;
  }
  .tools button {
    font: inherit;
    min-height: 2.75rem;
    border-radius: 0.4rem;
    background: var(--raised);
    color: var(--paper);
    border: 1px solid var(--line);
    padding: 0.35rem clamp(0.45rem, 1.5vw, 0.85rem);
    cursor: pointer;
  }
  .tools button:disabled {
    opacity: 0.5;
  }
  .tools .leave {
    margin-inline-start: auto;
  }
  .tools .finish {
    border-color: var(--good);
  }
  .options,
  .confirmation .tools {
    margin-top: 0.4rem;
  }
  @media (max-width: 400px) {
    .tools .leave {
      margin-inline-start: 0;
    }
    .face .ink {
      font-size: clamp(0.87rem, 4.2vw, 1.15rem);
    }
  }
</style>
