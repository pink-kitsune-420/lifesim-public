<script lang="ts">
  import type { PersonActionIndex } from '@lifesim/engine';
  import { ui } from '../lib/ui.svelte';
  import OptionRow from './OptionRow.svelte';

  let { person }: { person: PersonActionIndex } = $props();

  let sharedOpen = $state(false);
  let openGroups = $state<Record<string, boolean>>({});
  let notYetOpen = $state(false);

  const shownKeys = $derived(new Set([...person.quick.map((l) => l.option.key), ...person.boards.map((b) => b.option.key)]));
  const sharedKeys = $derived(new Set(person.shared.map((item) => item.option.key)));

  // Additional categorized actions not already surfaced in quick actions, boards, or shared activities.
  const moreGroups = $derived(
    person.groups
      .filter((g) => g.label !== 'Shared activities')
      .map((g) => ({
        label: g.label,
        items: g.items.filter((item) => !shownKeys.has(item.option.key) && !sharedKeys.has(item.option.key)),
      }))
      .filter((g) => g.items.length > 0),
  );
</script>

<div class="person-actions">
  {#if person.quick.length}
    <ul class="list">
      {#each person.quick as leaf (leaf.option.key)}
        <li data-option-key={leaf.option.key}><OptionRow option={leaf.option} label={leaf.label} note={leaf.note ?? ''} /></li>
      {/each}
    </ul>
  {/if}

  {#if person.boards.length}
    <section class="section" aria-label="Play a table game">
      <h3>Play a table game</h3>
      <div class="boards">
        {#each person.boards as b (b.option.key)}
          <div class="board-item" data-option-key={b.option.key}><OptionRow option={b.option} label={b.label} pinning={false} /></div>
        {/each}
      </div>
    </section>
  {/if}

  {#if person.shared.length}
    <details class="group" bind:open={sharedOpen}>
      <summary>Shared activities</summary>
      {#if sharedOpen}
        <ul class="list">
          {#each person.shared as item (item.option.key)}
            <li data-option-key={item.option.key}>
              <OptionRow option={item.option} label={item.label} note={item.note ?? ''} timeLabel={item.timeLabel} />
            </li>
          {/each}
        </ul>
      {/if}
    </details>
  {/if}

  {#each moreGroups as group (group.label)}
    {@const isOpen = !!openGroups[group.label]}
    <details class="group" open={isOpen}>
      <summary
        onclick={(e) => {
          e.preventDefault();
          openGroups[group.label] = !isOpen;
        }}
      >
        <span>{group.label}</span><small>{group.items.length}</small>
      </summary>
      {#if isOpen}
        <ul class="list">
          {#each group.items as item (item.option.key)}
            <li data-option-key={item.option.key}>
              <OptionRow option={item.option} label={item.label} note={item.note ?? ''} timeLabel={item.timeLabel} pinning={item.option.listed} />
            </li>
          {/each}
        </ul>
      {/if}
    </details>
  {/each}

  {#if person.blocked.length}
    <details class="group" open={notYetOpen}>
      <summary
        onclick={(e) => {
          e.preventDefault();
          notYetOpen = !notYetOpen;
        }}
      >
        <span>Not yet</span><small>{person.blocked.length}</small>
      </summary>
      {#if notYetOpen}
        <ul class="list">
          {#each person.blocked as item (item.option.key)}
            <li data-option-key={item.option.key}>
              <OptionRow option={item.option} label={item.label} note={item.note ?? ''} timeLabel={item.timeLabel} pinning={false} />
            </li>
          {/each}
        </ul>
      {/if}
    </details>
  {/if}

  {#if !person.quick.length && !person.boards.length && !person.shared.length && !moreGroups.length && !person.blocked.length}
    <p class="empty">No actions available here.</p>
  {/if}

  {#if ui.pop?.kind === 'person'}
    <button class="world" onclick={(e) => ui.open('act', e.currentTarget)}>Browse all world actions ›</button>
  {/if}
</div>

<style>
  .person-actions {
    display: grid;
    gap: 0.65rem;
  }
  .section {
    display: grid;
    gap: 0.35rem;
  }
  h3 {
    margin: 0.15rem 0 0;
    font-size: var(--t-xs);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted);
  }
  .boards {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.4rem;
    align-items: stretch;
  }
  .boards :global(.row),
  .boards :global(.opt) {
    height: 100%;
  }
  .list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.4rem;
  }
  .group {
    border-top: 1px solid var(--line);
    padding-top: 0.25rem;
  }
  .group summary {
    display: flex;
    justify-content: space-between;
    align-items: center;
    cursor: pointer;
    padding: 0.45rem 0.2rem;
    min-height: 2.5rem;
    color: var(--paper);
    font-size: var(--t-sm);
    font-weight: 600;
  }
  .group ul {
    padding: 0.25rem 0 0.45rem;
  }
  .world {
    width: 100%;
    min-height: 2.6rem;
    margin-top: 0.2rem;
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    color: var(--sodium);
    font-weight: 600;
    font-size: var(--t-sm);
  }
  .world:hover {
    border-color: var(--sodium);
  }
  small {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .empty {
    margin: 0.25rem 0;
    color: var(--muted);
  }
</style>
