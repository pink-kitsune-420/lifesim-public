<script lang="ts">
  import { fmtDuration, type ActionOption } from '@lifesim/engine';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';

  // The action bar (M14): up to three things that matter now, and Act for everything else.
  let { now }: { now: ActionOption[] } = $props();

  const time = (o: ActionOption) => (o.minutes >= 5 ? `${o.upTo ? 'up to ' : ''}${fmtDuration(o.minutes)}` : '');
  function run(o: ActionOption) {
    ui.close();
    void session.perform(o.key);
  }
</script>

<nav class="dock" aria-label="What you do">
  <button class="act" aria-expanded={ui.pop?.kind === 'act'} aria-keyshortcuts="A" onclick={(e) => ui.open('act', e.currentTarget)}>
    Act <span class="hint" aria-hidden="true">Go · Do · People</span>
  </button>
  <ul class="now" aria-label="Now">
    {#each ui.narrow ? now.slice(0, 1) : now as o, i (o.key)}
      <li>
        <button class="opt" disabled={!o.enabled} aria-keyshortcuts={String(i + 1)} onclick={() => run(o)} title={o.description}>
          {#if !ui.narrow}<span class="key" aria-hidden="true">{i + 1}</span>{/if}
          <span class="label">{o.label}</span>
          {#if time(o)}<span class="time">{time(o)}</span>{/if}
        </button>
      </li>
    {/each}
  </ul>
</nav>

<style>
  .dock {
    flex: none;
    display: flex;
    gap: 0.5rem;
    padding: 0.85rem 1.5rem 1.1rem;
    background: var(--sunken);
    border-top: 1px solid var(--line);
  }
  .now {
    flex: 1;
    min-width: 0;
    display: flex;
    gap: 0.5rem;
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .now li {
    flex: 1;
    min-width: 0;
    display: flex;
  }
  .opt {
    flex: 1;
    min-width: 0;
    min-height: 2.75rem;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    text-align: left;
    font-weight: 700;
    background: var(--raised);
    border: 1px solid #f0a43a80;
    border-radius: 10px;
    padding: 0.4rem 0.85rem;
  }
  .opt .key {
    flex: none;
    min-width: 1.2rem;
    padding: 0 0.3rem;
    border: 1px solid var(--line);
    border-bottom-width: 2px;
    border-radius: 5px;
    font-size: var(--t-xs);
    color: var(--muted);
    text-align: center;
  }
  .opt .label {
    flex: 1;
    min-width: 0;
  }
  .opt:hover:not(:disabled) {
    border-color: var(--sodium);
  }
  .label {
    min-width: 0;
  }
  .time {
    flex: none;
    font-weight: 400;
    color: var(--muted);
    font-size: var(--t-xs);
    white-space: nowrap;
  }
  .act {
    flex: 0 0 13rem;
    min-height: 2.75rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    font-weight: 700;
    font-size: var(--t-md);
    line-height: 1.15;
    color: #1c2029;
    background: var(--sodium);
    border: 0;
    border-radius: 10px;
    padding: 0.3rem 1.25rem;
  }
  .hint {
    font-size: var(--t-xs);
    font-weight: 400;
  }
  @media (max-width: 860px) {
    .dock {
      align-items: stretch;
      padding: 0.5rem 1rem calc(0.5rem + env(safe-area-inset-bottom));
    }
    .now {
      flex-direction: column;
    }
    .act {
      flex: 0 0 auto;
      padding-inline: 0.8rem;
      min-height: 2.75rem;
    }
  }
</style>
