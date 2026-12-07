<script lang="ts">
  import { leavesOf, type ActBranch, type ActLeaf, type ActionOption, type SharedActivity } from '@lifesim/engine';
  import { ui } from '../lib/ui.svelte';
  import OptionRow from './OptionRow.svelte';
  let { branch, activities, options }: { branch: ActBranch; activities: SharedActivity[]; options: ActionOption[] } = $props();
  type ResidentLeaf = ActLeaf & { timeLabel?: string };
  let expanded = $state(false);
  let sharedOpen = $state(false);
  const priority = (leaf: ActLeaf) =>
    ({ 'talk.start': 0, 'social.introduce': 1, 'social.chat': 2, 'social.cafe-break': 3 })[leaf.option.actionId] ?? 4;
  const listed = $derived(leavesOf(branch).map(({ leaf }) => leaf));
  const boards = $derived(
    activities.flatMap((a) => {
      const shortcut = a.boardShortcut;
      if (!shortcut || !a.companions.some((c) => c.who === branch.who)) return [];
      const option = options.find((o) => o.actionId === shortcut.action && o.target === branch.who);
      return option ? [{ label: shortcut.label, option }] : [];
    }),
  );
  const quick = $derived(
    listed
      .filter((l) => l.option.enabled && !boards.some((b) => b.option.key === l.option.key))
      .sort((a, b) => priority(a) - priority(b))
      .slice(0, 3),
  );
  const groups = $derived.by(() => {
    const byKey = new Map(options.map((o) => [o.key, o]));
    const groups = new Map<string, ResidentLeaf[]>();
    const seen = new Set<string>();
    function add(group: string, leaf: ResidentLeaf) {
      if (seen.has(leaf.option.key)) return;
      seen.add(leaf.option.key);
      const label = leaf.option.enabled ? group : 'Not yet';
      const rows = groups.get(label) ?? [];
      rows.push(leaf);
      groups.set(label, rows);
    }
    for (const activity of activities) {
      const choice = activity.companions.find((c) => c.who === branch.who);
      const o = choice && byKey.get(choice.key);
      if (o) add('Shared activities', { kind: 'leaf', label: activity.label, note: activity.price, timeLabel: activity.timeLabel, option: o });
    }
    for (const leaf of listed) add(leaf.option.category, leaf);
    return [...groups].sort(([a], [b]) => Number(a === 'Not yet') - Number(b === 'Not yet'));
  });
  const shared = $derived(groups.find(([label]) => label === 'Shared activities')?.[1] ?? []);
</script>

<div class="person-actions">
  {#if !expanded}
    <ul>
      {#each quick as leaf (leaf.option.key)}<li><OptionRow option={leaf.option} label={leaf.label} note={leaf.note} /></li>{/each}
    </ul>
    {#if boards.length}
      <section aria-label="Play a table game">
        <h3>Play a table game</h3>
        <div class="boards">
          {#each boards as b (b.option.key)}<OptionRow option={b.option} label={b.label} pinning={false} />{/each}
        </div>
      </section>
    {/if}

    {#if shared.length}
      <details class="shortcuts" bind:open={sharedOpen}>
        <summary>Shared activities</summary>
        {#if sharedOpen}<ul>
            {#each shared as leaf (leaf.option.key)}<li>
                <OptionRow timeLabel={leaf.timeLabel} option={leaf.option} label={leaf.label} note={leaf.note} />
              </li>{/each}
          </ul>{/if}
      </details>
    {/if}
  {/if}
  {#if groups.length}
    <details class="all" bind:open={expanded}>
      <summary>All actions with this person</summary>
      {#if expanded}
        {#each groups as [label, rows] (label)}
          <details class="group">
            <summary><span>{label}</span><small>{rows.length}</small></summary>
            <ul>
              {#each rows as leaf (leaf.option.key)}<li data-option-key={leaf.option.key}>
                  <OptionRow timeLabel={leaf.timeLabel} option={leaf.option} label={leaf.label} note={leaf.note} pinning={leaf.option.listed} />
                </li>{/each}
            </ul>
          </details>
        {/each}
        {#if ui.pop?.kind === 'person'}<button class="world" onclick={(e) => ui.open('act', e.currentTarget)}>Browse all world actions</button>{/if}
      {/if}
    </details>
  {:else}<p>No actions available here.</p>{/if}
</div>

<style>
  .boards {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(8rem, 100%), 1fr));
    gap: 0.4rem;
    margin-bottom: 0.55rem;
  }
  h3 {
    margin: 0 0 0.35rem;
    font-size: var(--t-sm);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.4rem;
  }
  summary {
    cursor: pointer;
    padding: 0.65rem 0.3rem;
    min-height: 2.75rem;
    color: var(--paper);
    font-size: var(--t-sm);
  }
  .shortcuts {
    border-bottom: 1px solid var(--line);
  }
  .shortcuts ul {
    margin: 0 0 0.45rem 0.6rem;
  }
  .all {
    margin-top: 0.4rem;
  }
  .group {
    margin-left: 0.6rem;
    border-top: 1px solid var(--line);
  }
  .group ul {
    padding: 0.25rem 0 0.55rem;
  }
  .world {
    margin-block: 0.5rem;
    min-height: 2.75rem;
  }
  small {
    float: right;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
</style>
