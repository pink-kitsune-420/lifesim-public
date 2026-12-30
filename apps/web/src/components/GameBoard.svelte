<script lang="ts">
  import type { PanelBlock } from '@lifesim/engine';
  import { ui } from '../lib/ui.svelte';
  import { observer } from '../lib/observer.svelte';
  import { session } from '../lib/session.svelte';
  let {
    board,
    previewMove,
    disableAutoplay = false,
    disableHints = false,
  }: {
    board: Extract<PanelBlock, { type: 'board' }>;
    previewMove?: (key: string) => void;
    disableAutoplay?: boolean;
    disableHints?: boolean;
  } = $props();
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
  let automatic = $state<{ match: string; until?: number } | null>(null);
  const control = $derived(disableAutoplay ? undefined : board.autoplay);
  function beginAuto(bounded: boolean) {
    if (!control || previewMove) return;
    selected = null;
    promoteTo = null;
    automatic = { match: control.match, until: bounded ? control.turns + 5 : undefined };
  }
  const opponentKey = $derived(board.opponentKey);
  $effect(() => {
    const game = session.game;
    if (
      automatic &&
      (automatic.match !== control?.match ||
        session.takenOver ||
        session.dialogSaveFailed ||
        ui.pause ||
        ui.pop?.kind === 'layout' ||
        (automatic.until !== undefined && control.turns >= automatic.until && !opponentKey))
    ) {
      automatic = null;
      return;
    }
    const key = opponentKey ?? (automatic ? control?.key : undefined);
    if (!key || !game || session.takenOver || previewMove || session.dialogWrites || session.dialogSaveFailed) return;
    const delay = automatic?.until !== undefined ? 220 : 1150;
    const timer = setTimeout(async () => {
      if (session.game !== game || session.takenOver || (automatic && document.hidden)) return;
      const result = await session.perform(key);
      if (!result.ok) automatic = null;
    }, delay);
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
  // Sample the first animation frame with the new position, independently of its pending save.
  let lastTap: { button: EventTarget | null; at: number } | undefined;
  function rememberTap(event: PointerEvent) {
    if (observer.enabled && event.isPrimary && event.button === 0) lastTap = { button: event.currentTarget, at: event.timeStamp };
  }
  let sample: { ply: number; start: number; moveFrameAt?: number; record: NonNullable<ReturnType<typeof observer.timing>> } | undefined;
  $effect(() => {
    const ply = board.history?.length;
    const waitingForReply = !!board.opponentKey;
    const current = sample;
    if (!current || ply === undefined || ply <= current.ply) return;
    const frame = requestAnimationFrame(() => {
      if (sample !== current) return;
      const now = performance.now();
      if (current.moveFrameAt === undefined) {
        current.record('timing.board.move', current.start, now);
        if (waitingForReply) {
          current.ply = ply;
          current.moveFrameAt = now;
          return;
        }
      } else current.record('timing.board.reply', current.moveFrameAt, now);
      sample = undefined;
    });
    return () => cancelAnimationFrame(frame);
  });
  async function select(event: MouseEvent, i: number, choice?: string) {
    const inputAt = event.detail > 0 && lastTap?.button === event.currentTarget ? lastTap.at : event.timeStamp;
    lastTap = undefined;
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
    const record = observer.timing(session.game);
    if (record && board.history) {
      const now = performance.now();
      sample = { ply: board.history.length, start: inputAt > 0 && inputAt <= now ? inputAt : now, record };
    }
    sending = true;
    saved = false;
    try {
      const result = await session.perform(m.key);
      if (!result.ok) sample = undefined;
      selected = null;
      saved = result.ok && !session.dialogSaveFailed;
    } finally {
      sending = false;
    }
  }
</script>

<svelte:document
  onvisibilitychange={() => {
    if (document.hidden) automatic = null;
  }}
/>
<div class="board-position">
  <p class="board-status" role="status">
    {#if board.timing}<small>{board.timing}</small> ·
    {/if}{automatic && !opponentKey ? 'Your character is choosing a move…' : board.status}
    {#if destinations.length}Legal destinations · {destinations.map((m) => board.cells[m.to]!.label.split(' · ')[0]).join(', ')}{/if}
  </p>
  <div class="board" bind:this={grid} role="group" aria-label="Game board" style:--columns={board.columns}>
    {#each board.cells as cell, i (i)}
      <button
        class:dark={(Math.floor(i / board.columns) + (i % board.columns)) % 2 === 1}
        class:active={origin === i}
        class:legal={destinations.some((m) => m.to === i)}
        disabled={!canUse(i) || sending || !!automatic}
        data-square={i}
        class:suggested={board.hint?.from === i || board.hint?.to === i}
        aria-describedby={board.hint?.from === i || board.hint?.to === i ? hintId : undefined}
        aria-label={cell.label}
        aria-pressed={origin === i}
        onpointerup={rememberTap}
        onclick={(event) => select(event, i)}
      >
        <small>{cell.label.split(' · ')[0]}</small>
        <span class:red={cell.side === 1}>{cell.mark}</span>
      </button>
    {/each}
  </div>
  {#if promoteTo !== null}<div role="group" aria-label="Promote pawn">
      {#each destinations.filter((m) => m.to === promoteTo) as m}<button onpointerup={rememberTap} onclick={(event) => select(event, m.to, m.choice)}>
          Promote to {m.choice}
        </button>{/each}
    </div>{/if}
</div>
<div class="board-tools">
  {#if board.hint && !disableHints}<p class="hint" id={hintId} role="status">{board.hint.text}</p>
    {#if board.hint.lesson}{#key board.hint.text}<details class="hint-lesson">
          <summary>Why this move?</summary>
          <p class="lesson">{board.hint.lesson}</p>
        </details>{/key}{/if}
  {/if}
  {#if control && !previewMove}
    <div class="autoplay" role="group" aria-label="Autoplay controls">
      {#if automatic}
        <button onclick={() => (automatic = null)}>Take over</button>
        <small role="status">
          {automatic.until === undefined ? 'Autoplay' : 'Fast-forward'} · level {control.level}{automatic.until !== undefined
            ? ' · ' + Math.max(0, automatic.until - control.turns) + ' rounds left'
            : ''}
        </small>
      {:else}
        <button onclick={() => beginAuto(false)}>Autoplay</button>
        <button onclick={() => beginAuto(true)}>Skip 5 rounds</button>
        <small>Half skill credit · {control.minutes} min/round</small>
      {/if}
    </div>
  {/if}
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
</div>

<style>
  .autoplay {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.3rem 0.5rem;
    margin: 0.35rem 0;
  }
  .autoplay button {
    min-height: 2.75rem;
    padding: 0.3rem 0.65rem;
    border-radius: var(--r-md);
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    font: inherit;
  }
  .autoplay small {
    color: var(--muted);
  }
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
    margin: 0 0 0.15rem;
    font-weight: 700;
    color: var(--sodium);
  }
  .board .suggested {
    border: 3px dashed #543961;
  }
  .board .active,
  .board button:focus-visible,
  .autoplay button:focus-visible {
    outline: 3px solid #093f4c;
    outline-offset: -3px;
  }
  @media (max-width: 640px) {
    .board {
      width: min(100%, 22rem);
    }
    .autoplay button {
      min-height: 2.5rem;
      font-size: var(--t-xs);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .board button {
      transition: none;
    }
  }
</style>
