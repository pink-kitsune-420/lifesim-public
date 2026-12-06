<script lang="ts">
  import ActivityChoices from './ActivityChoices.svelte';
  import type { Shortcut } from '../lib/shortcuts';
  import OptionRow from './OptionRow.svelte';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';

  // The action bar (M14): up to three things that matter now, and Act for everything else.
  let { shortcuts }: { shortcuts: Shortcut[] } = $props();
</script>

<nav class="dock" aria-label="What you do">
  <button class="act" aria-expanded={ui.pop?.kind === 'act'} aria-keyshortcuts="A" onclick={(e) => ui.open('act', e.currentTarget)}>
    All actions…
  </button>
  <ul class="now" aria-label="Now">
    {#each shortcuts as s, i ('activity' in s ? s.activity.id : s.option.key)}
      {#if 'activity' in s}<li>
          <ActivityChoices choices={[s.activity]} place={session.game!.place(session.game!.player.location).name} shortcut={i + 1} />
        </li>
      {:else}<li><OptionRow option={s.option} shortcut={i + 1} /></li>{/if}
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

  @media (max-width: 860px) {
    .dock {
      align-items: stretch;
      padding: 0.5rem 0.5rem calc(0.5rem + env(safe-area-inset-bottom));
    }
    .now {
      flex-direction: row;
    }
    .act {
      flex: 0 0 auto;
      padding-inline: 0.5rem;
      max-width: 6rem;
      min-height: 2.75rem;
    }
  }
</style>
