<script lang="ts">
  import type { PanelBlock } from '@lifesim/engine';
  import { session } from '../lib/session.svelte';
  let { board, previewMove }: { board: Extract<PanelBlock, { type: 'board' }>; previewMove?: (key: string) => void } = $props();
  const hintId = $props.id();
  let grid = $state<HTMLElement>();
  let lastHint = '';
  $effect(() => {
    const hint = board.hint;
    const key = hint ? hint.from + ':' + hint.to : '';
    if (hint && grid && key !== lastHint) {
      selected = null;
      const square = board.forced === hint.from ? hint.to : hint.from;
      grid.querySelector<HTMLButtonElement>('[data-square="' + square + '"]')?.focus();
    }
    lastHint = key;
  });
  const opponentKey = $derived(board.opponentKey);
  $effect(() => {
    const key = opponentKey,
      game = session.game,
      taken = session.takenOver;
    if (!key || !game || taken || previewMove) return;
    const timer = setTimeout(() => {
      if (session.game === game && !session.takenOver) void session.perform(key);
    }, 1150);
    return () => clearTimeout(timer);
  });
  let selected = $state<number | null>(null);
  let sending = $state(false);
  let saved = $state(false);
  let promoteTo = $state<number | null>(null);
  const origin = $derived(board.forced ?? selected);
  const destinations = $derived(board.moves.filter((m) => m.from === origin));
  function canUse(i: number) {
    return board.moves.some((m) => m.from === i) || destinations.some((m) => m.to === i);
  }
  async function select(i: number, choice?: string) {
    if (sending) return;
    if (!choice && destinations.filter((m) => m.to === i && m.choice).length > 1) {
      promoteTo = i;
      return;
    }
    promoteTo = null;
    const m = destinations.find((m) => m.to === i && (!choice || m.choice === choice)) ?? board.moves.find((m) => m.from === i && m.to === i);
    if (!m) {
      selected = i;
      return;
    }
    if (previewMove) {
      previewMove(m.key);
      selected = null;
      return;
    }
    sending = true;
    saved = false;
    try {
      const result = await session.perform(m.key);
      selected = null;
      saved = result.ok && !session.dialogSaveFailed;
    } finally {
      sending = false;
    }
  }
</script>

<p class="board-status" role="status">
  {#if board.timing}<small>{board.timing}</small> ·
  {/if}{board.status}
  {#if destinations.length}Legal destinations · {destinations.map((m) => board.cells[m.to]!.label.split(' · ')[0]).join(', ')}{/if}
</p>
{#if board.hint}<p class="hint" id={hintId} role="status">{board.hint.text}</p>
  {#if board.hint.lesson}{#key board.hint.text}<details class="hint-lesson">
        <summary>Why this move?</summary>
        <p class="lesson">{board.hint.lesson}</p>
      </details>{/key}{/if}
{/if}
<div class="board" bind:this={grid} role="group" aria-label="Game board" style:--columns={board.columns}>
  {#each board.cells as cell, i (i)}
    <button
      class:dark={(Math.floor(i / board.columns) + (i % board.columns)) % 2 === 1}
      class:active={origin === i}
      class:legal={destinations.some((m) => m.to === i)}
      disabled={!canUse(i) || sending}
      data-square={i}
      class:suggested={board.hint?.from === i || board.hint?.to === i}
      aria-describedby={board.hint?.from === i || board.hint?.to === i ? hintId : undefined}
      aria-label={cell.label}
      aria-pressed={origin === i}
      onclick={() => select(i)}
    >
      <small>{cell.label.split(' · ')[0]}</small>
      <span class:red={cell.side === 1}>{cell.mark}</span>
    </button>
  {/each}
</div>
{#if promoteTo !== null}<div role="group" aria-label="Promote pawn">
    {#each destinations.filter((m) => m.to === promoteTo) as m}<button onclick={() => select(m.to, m.choice)}>Promote to {m.choice}</button>{/each}
  </div>{/if}
<div class="board-footer">
  {#if board.history?.length}
    <details class="move-history">
      <summary>Moves · {board.history.slice(-2).join(', ')}</summary>
      <ol aria-label="Move history">
        {#each board.history as move, i (i)}<li>{move}</li>{/each}
      </ol>
    </details>
  {/if}
  {#if sending}<p class="save-status" role="status">Saving move…</p>{:else if !previewMove && session.dialogSaveFailed}<button
      onclick={() => session.retryDialogSave()}
    >
      Retry save
    </button>{:else if saved}<p class="save-status" role="status">Match saved</p>{/if}
</div>

<style>
  .board-footer {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.15rem 0.4rem;
  }
  .board-footer:has(details[open]) {
    display: block;
  }
  .board-status {
    margin: 0.15rem 0 0.4rem;
    font-size: var(--t-sm);
    line-height: 1.35;
  }
  .save-status {
    margin: 0.15rem 0;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .move-history {
    font-variant-numeric: tabular-nums;
    font-size: var(--t-sm);
  }
  .move-history summary {
    cursor: pointer;
    color: var(--sodium);
    padding: 0.55rem 0;
  }
  .move-history ol {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(6rem, 1fr));
    gap: 0.3rem 1.6rem;
    max-height: 9rem;
    overflow: auto;
    margin: 0;
    padding: 0 0 0.45rem 1.8rem;
  }
  .board {
    display: grid;
    grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
    container-type: inline-size;
    width: min(100%, 28rem);
    margin: 0 auto 0.25rem;
    border: 2px solid #725d45;
  }
  .board button {
    aspect-ratio: 1;
    min-width: 0;
    min-height: 0;
    border: 0;
    border-radius: 0;
    padding: 0;
    position: relative;
    background: #ebd9b8;
    color: #292118;
    font-size: clamp(0.95rem, 5vw, 2rem);
    font-weight: bold;
    line-height: 1;
  }
  .board .dark {
    background: #af9473;
  }
  .board button:disabled {
    opacity: 1;
  }
  .board small {
    position: absolute;
    left: 2px;
    top: 1px;
    font: 0.6rem/1 sans-serif;
  }
  .board span {
    font-size: clamp(1.25rem, calc(75cqi / var(--columns)), 2.25rem);
    color: #182524;
    text-shadow: 0 1px #f8ecda;
  }
  .board .red {
    color: #91291e;
  }
  .board .legal {
    box-shadow: inset 0 0 0 4px #176056;
  }
  .board .legal::after {
    content: '+';
    color: #164d40;
  }
  .hint-lesson {
    font-size: var(--t-sm);
    margin-block: 0 0.5rem;
  }
  .hint-lesson summary {
    cursor: pointer;
    padding: 0.45rem 0;
    color: var(--sodium);
  }
  .lesson {
    margin: 0.15rem 0 0.5rem;
  }
  .hint {
    font-weight: 700;
    color: var(--sodium);
  }
  .board .suggested {
    border: 3px dashed #543961;
  }
  .board .active,
  .board button:focus-visible {
    outline: 3px solid #093f4c;
    outline-offset: -3px;
  }
</style>
