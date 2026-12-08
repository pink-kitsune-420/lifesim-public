<script lang="ts">
  import type { Snippet } from 'svelte';
  import { fmtDuration, type ActionOption } from '@lifesim/engine';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';

  let {
    name,
    label = name,
    talk,
    sceneId,
    roomHint,
    beforeTalk,
    portrait,
    inspect,
    expanded,
  }: {
    name: string;
    label?: string;
    talk?: ActionOption;
    sceneId?: string;
    roomHint?: string;
    beforeTalk?: () => void;
    portrait?: Snippet;
    inspect: (from: HTMLButtonElement) => void;
    expanded?: boolean;
  } = $props();

  const timeId = $props.id();
  const who = $derived(name.replace(/^(A|An|The) /, (article) => article.toLowerCase()));
  let starting = $state(false);
  $effect(() => {
    session.version;
    if (!session.game?.pending) starting = false;
  });
  function start() {
    if (!talk?.enabled || session.game?.pending) return;
    starting = true;
    beforeTalk?.();
    ui.close();
    void session.perform(talk.key).finally(() => {
      if (!session.game?.pending) starting = false;
    });
  }
</script>

<div class="resident" class:compact={!!sceneId} role="group" aria-label={name}>
  <button
    class="face"
    data-character={sceneId}
    data-branch-label={talk ? undefined : name}
    aria-label={talk ? `Talk to ${who}` : `Inspect ${who}`}
    aria-describedby={talk?.minutes ? timeId : undefined}
    aria-expanded={talk ? undefined : expanded}
    disabled={!!talk && (!talk.enabled || !!session.game?.pending)}
    onclick={(e) => (talk ? start() : inspect(e.currentTarget))}
  >
    {@render portrait?.()}
    <span class="text">
      <strong>{label}</strong><span class="verb">
        {#if starting && talk}
          Walking over…
        {:else}
          {talk ? 'Talk' : 'Inspect'}{#if talk?.minutes}
            {' '}· <span id={timeId}>{fmtDuration(talk.minutes)}</span>{/if}{#if roomHint}
            {' '}· <span class="room-hint">{roomHint}</span>{/if}
        {/if}
      </span>
      {#if talk && !talk.enabled && talk.reason}<small>{talk.reason}</small>{/if}
    </span>
  </button>
  {#if talk}
    <button class="inspect" data-branch-label={name} aria-label={`Inspect ${who}`} aria-expanded={expanded} onclick={(e) => inspect(e.currentTarget)}>
      Inspect
    </button>
  {/if}
</div>

<style>
  .resident {
    display: flex;
    flex: 1;
    min-width: 0;
  }
  .face,
  .inspect {
    min-height: 2.75rem;
    border: 1px solid var(--line);
    background: var(--raised);
    border-radius: var(--r-md);
    line-height: 1.2;
  }
  .face {
    flex: 1;
    display: flex;
    gap: 0.45rem;
    align-items: center;
    text-align: left;
    padding: 0.35rem 0.75rem;
    min-width: 0;
  }
  .face:has(+ .inspect) {
    border-radius: var(--r-md) 0 0 var(--r-md);
  }
  .inspect {
    padding: 0.3rem 0.55rem;
    margin-left: -1px;
    border-radius: 0 var(--r-md) var(--r-md) 0;
    background: transparent;
    color: var(--muted);
    font-size: var(--t-xs);
  }
  button:hover:enabled,
  button[aria-expanded='true'] {
    border-color: var(--sodium);
    z-index: 1;
  }
  button:focus-visible {
    position: relative;
    z-index: 1;
    outline-offset: -3px;
  }
  .text {
    display: grid;
    gap: 0.08rem;
  }
  .verb {
    color: var(--sodium);
    font-size: var(--t-xs);
  }
  .face:disabled .verb,
  small {
    color: var(--muted);
  }
  .room-hint {
    color: var(--muted);
    font-weight: 500;
  }
  .compact .face {
    padding: 0.2rem 0.45rem 0.2rem 0.25rem;
  }
  .compact strong {
    font-size: var(--t-sm);
  }
  .compact {
    width: max-content;
    max-width: 100%;
  }
  @media (max-width: 420px) {
    .compact .inspect {
      padding-inline: 0.2rem;
      min-width: 2.75rem;
    }
    .compact .face {
      gap: 0.25rem;
    }
  }
</style>
