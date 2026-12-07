<script lang="ts">
  import ActionButton from './ActionButton.svelte';
  import ActivityChoices from './ActivityChoices.svelte';
  import type { ActionView, Shortcut } from '../lib/shortcuts';
  import OptionRow from './OptionRow.svelte';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';

  let { shortcuts, view }: { shortcuts: Shortcut[]; view: ActionView } = $props();

  const hasTravel = $derived(view.districts.length > 0);
</script>

<nav class="dock" aria-label="What you do">
  <button class="act" aria-expanded={ui.pop?.kind === 'act'} aria-keyshortcuts="A" onclick={(e) => ui.open('act', e.currentTarget)}>
    All actions…
  </button>
  {#if hasTravel}
    <button class="go-btn" aria-haspopup="dialog" onclick={(e) => ui.open('act', e.currentTarget, { path: ['Go'] })}> Go </button>
  {/if}
  <ul class="now" aria-label="Now">
    {#each shortcuts as s, i ('activity' in s ? s.activity.id : 'category' in s ? 'branch:' + s.category : s.option.key)}
      {#if 'category' in s}
        <li>
          <ActionButton label={s.label} shortcut={i + 1} picker select={(from) => ui.openCategory(s.category, from)} />
        </li>
      {:else if 'activity' in s}
        <li>
          <ActivityChoices choices={[s.activity]} place={session.game!.place(session.game!.player.location).name} shortcut={i + 1} />
        </li>
      {:else}
        <li><OptionRow option={s.option} shortcut={i + 1} /></li>
      {/if}
    {/each}
  </ul>
</nav>

<style>
  .dock {
    flex: none;
    display: flex;
    align-items: stretch;
    gap: 0.5rem;
    padding: 0.45rem 1.25rem;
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
  .act {
    flex: 0 0 auto;
    min-height: 2.75rem;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    white-space: nowrap;
    font-weight: 700;
    font-size: var(--t-sm);
    color: #1c2029;
    background: var(--sodium);
    border: 0;
    border-radius: 10px;
    padding: 0.3rem 1.05rem;
  }
  .go-btn {
    flex: 0 0 auto;
    min-height: 2.75rem;
    padding: 0.3rem 0.9rem;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--raised);
    color: var(--paper);
    font-weight: 700;
    font-size: var(--t-sm);
    white-space: nowrap;
  }
  .go-btn:hover {
    border-color: var(--sodium);
  }

  @media (max-width: 860px) {
    .dock {
      gap: 0.4rem;
      padding: 0.45rem 0.55rem calc(0.45rem + env(safe-area-inset-bottom));
    }
    .act {
      padding-inline: 0.75rem;
      font-size: var(--t-sm);
    }
    .go-btn {
      padding-inline: 0.7rem;
    }
  }
</style>
