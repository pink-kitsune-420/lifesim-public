<script lang="ts">
  import { tick } from 'svelte';
  import { branchAt, buildTree, searchTree, SLOTS, type ActBranch, type ActNode, type ActionOption } from '@lifesim/engine';
  import { MENU_ORDER } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import OptionRow from './OptionRow.svelte';
  import Pop from './Pop.svelte';
  import SlotPanel from './SlotPanel.svelte';

  // Act (T-1404): one tree of everything you can do right now. Go / Do / People, a path back, and a box that
  // searches the whole tree by your own words.
  let { now }: { now: ActionOption[] } = $props();
  const path = $derived(ui.pop?.path ?? []);
  let scroller = $state<HTMLElement>();
  let previousPath: string[] | undefined;
  const positions = new Map<string, number>();
  $effect.pre(() => {
    const next = path;
    const body = scroller;
    if (!body) return;
    // Measure before Svelte replaces the old rows. Restore only when going up a level.
    const previous = previousPath;
    previousPath = next;
    if (!previous) return;
    positions.set(JSON.stringify(previous), body.scrollTop);
    const top = next.length < previous.length ? (positions.get(JSON.stringify(next)) ?? 0) : 0;
    void tick().then(() => {
      body.scrollTop = top;
    });
  });
  let q = $state('');

  const tree = $derived.by(() => {
    session.version;
    const g = session.game!;
    return buildTree(g, g.options(), MENU_ORDER);
  });
  const at = $derived(branchAt(tree, path));
  const found = $derived(q.trim() ? searchTree(session.game!, tree, q) : []);
  /** A mod that reads typed lines (the narrator): it can be asked to pick instead. */
  const asker = $derived.by(() => {
    session.version;
    return session.game!.options().find((o) => o.input?.act && o.enabled);
  });
  const panels = $derived.by(() => {
    session.version;
    const g = session.game!;
    return g.panels(SLOTS.act, { viewer: g.player.id });
  });

  const title = $derived(q.trim() ? 'What do you do?' : at.node === tree ? 'What do you do?' : at.node.label);
  const sub = $derived(
    q.trim() ? 'Everything you can do right now that matches' : at.node === tree ? 'Pick a branch, or type' : (at.node.note ?? ''),
  );
  const count = (b: ActBranch) => {
    const n = b.children.length;
    return `${n} ${n === 1 ? 'option' : 'options'}`;
  };

  function open(n: ActNode) {
    if (n.kind === 'branch') ui.enterBranch(n.label);
  }
  /** ↓ from the box into the list, ↑ / ↓ along it, ↑ from the top back to the box (T-1801). */
  let list = $state<HTMLElement | null>(null);
  function arrows(e: KeyboardEvent) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const rows = [...(list?.querySelectorAll<HTMLButtonElement>('.rows button.branch, .rows button.opt') ?? [])];
    if (!rows.length) return;
    const at = rows.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === 'ArrowDown' ? (at < 0 ? 0 : Math.min(rows.length - 1, at + 1)) : at - 1;
    e.preventDefault();
    if (next < 0) document.getElementById('act-q')?.focus();
    else rows[next]!.focus();
  }
  function ask() {
    // Enter in the box: the best match, when nothing is there to ask (T-1801).
    if (!asker && found[0]?.leaf.option.enabled) {
      ui.close();
      void session.perform(found[0].leaf.option.key);
      return;
    }
    if (!asker || !q.trim()) return;
    void session.perform(asker.key, q.trim());
  }
</script>

<Pop bind:scroller back={at.path.length ? () => ui.back() : undefined} {title} label="What do you do?" {sub} wide>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="keys" bind:this={list} onkeydown={arrows}>
    <form
      class="search"
      onsubmit={(e) => {
        e.preventDefault();
        ask();
      }}
    >
      <label for="act-q">What do you do?</label>
      <input id="act-q" type="search" bind:value={q} placeholder="Type what you do, e.g. get a coffee" autocomplete="off" maxlength="120" />
    </form>

    {#each panels as p (p.id)}
      <div class="panel"><SlotPanel panel={p} /></div>
    {/each}

    {#if q.trim()}
      <ul class="rows">
        {#each found.slice(0, 12) as f (f.leaf.option.key)}
          <li><OptionRow option={f.leaf.option} label={f.leaf.label} note={[...f.trail, f.leaf.note].filter(Boolean).join(' › ')} /></li>
        {/each}
      </ul>
      {#if !found.length}<p class="none">Nothing you can do here fits. Try other words.</p>{/if}
      {#if asker}
        <button class="ask" onclick={ask} disabled={!!session.game?.pending}>{asker.label}: “{q.trim()}”</button>
      {/if}
    {:else}
      {#if ui.narrow && !at.path.length && now.length > 1}
        <div class="suggested" role="group" aria-label="Suggested actions">
          {#each now.slice(1) as option (option.key)}<OptionRow {option} />{/each}
        </div>
      {/if}
      {#if at.path.length}
        <nav class="crumbs" aria-label="Where you are in the menu">
          <button onclick={() => ui.back(at.path.length)}>Act</button>
          {#each at.path as label, i (i)}
            <span aria-hidden="true">›</span>
            <button aria-current={i === at.path.length - 1 ? 'page' : undefined} onclick={() => ui.back(at.path.length - i - 1)}>{label}</button>
          {/each}
        </nav>
      {/if}
      <ul class="rows">
        {#each at.node.children as n, i (n.kind === 'leaf' ? n.option.key : `${n.label}/${i}`)}
          <li>
            {#if n.kind === 'branch'}
              <button class="branch" onclick={() => open(n)}>
                <span class="text">
                  <span class="label">{n.label}</span>
                  <span class="note">{n.note ?? count(n)}</span>
                </span>
                <span class="chev" aria-hidden="true">›</span>
              </button>
            {:else}
              <OptionRow option={n.option} label={n.label} note={n.note ?? ''} />
            {/if}
          </li>
        {/each}
      </ul>
      {#if !at.node.children.length}<p class="none">{at.node.label === 'People' ? 'Nobody else is here.' : 'Nothing here.'}</p>{/if}
    {/if}
  </div>
</Pop>

<style>
  .suggested {
    display: grid;
    gap: 0.4rem;
    margin-bottom: 0.75rem;
  }
  .search {
    margin-bottom: 0.75rem;
  }
  .search label {
    display: block;
    font-size: var(--t-xs);
    font-weight: 700;
    color: var(--muted);
    margin-bottom: 0.3rem;
  }
  .search input {
    width: 100%;
    min-height: 2.75rem;
    padding: 0 0.85rem;
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: 10px;
  }
  .search input:focus {
    border-color: var(--sodium);
    outline: none;
  }
  .panel {
    margin-bottom: 0.75rem;
  }
  .crumbs {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.15rem 0.35rem;
    margin-bottom: 0.6rem;
    font-size: var(--t-sm);
    color: var(--muted);
  }
  .crumbs button {
    background: none;
    border: 0;
    padding: 0.3rem 0.15rem;
    min-height: 2rem;
    color: var(--sodium);
  }
  .crumbs button[aria-current='page'] {
    color: var(--paper);
    font-weight: 700;
  }
  .rows {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.4rem;
  }
  .rows li {
    display: flex;
  }
  .branch {
    flex: 1;
    min-width: 0;
    min-height: 2.75rem;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    text-align: left;
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 0.45rem 0.85rem;
  }
  .branch:hover {
    border-color: var(--sodium);
  }
  .branch .label {
    font-weight: 700;
  }
  .text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .note {
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .chev {
    color: var(--muted);
    font-size: var(--t-lg);
  }
  .none {
    color: var(--muted);
    margin: 0.5rem 0;
  }
  .ask {
    width: 100%;
    margin-top: 0.6rem;
    min-height: 2.75rem;
    text-align: left;
    background: transparent;
    border: 1px dashed var(--line);
    border-radius: 10px;
    padding: 0.45rem 0.85rem;
    color: var(--muted);
  }
</style>
