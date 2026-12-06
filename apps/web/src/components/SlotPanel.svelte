<script lang="ts">
  import { fmtDuration, type RenderedPanel } from '@lifesim/engine';
  import { previewAvatar } from '../lib/hosted-art';
  import { session } from '../lib/session.svelte';

  // Renders one mod panel (plain data blocks). Mods never ship markup (mods own their UI).
  // `keys`: number the panel's choices from this digit (a scene card: T-1801), as the keys that pick them.
  let { panel, heading = 'h3', keys }: { panel: RenderedPanel; heading?: 'h2' | 'h3'; keys?: number } = $props();
  /** Where each block's actions start in the panel's numbering. */
  const firstAction = $derived(
    panel.blocks.reduce<number[]>((out, b, i) => [...out, (out[i - 1] ?? 0) + (i ? actionsIn(panel.blocks[i - 1]!) : 0)], []),
  );
  function actionsIn(b: RenderedPanel['blocks'][number]): number {
    return b.type === 'actions' ? b.actions.length : 0;
  }
  const keyOf = (block: number, k: number) =>
    keys !== undefined && firstAction[block]! + k + keys <= 9 ? String(firstAction[block]! + k + keys) : undefined;

  // Typed lines, per input block.
  let drafts = $state<Record<string, string>>({});
  const busy = $derived.by(() => {
    session.version;
    return !!session.game?.pending;
  });

  async function submit(e: SubmitEvent, key: string) {
    e.preventDefault();
    const text = (drafts[key] ?? '').trim();
    if (!text || busy) return;
    const r = await session.perform(key, text);
    if (r.ok) drafts[key] = '';
  }
</script>

<section class="panel" data-panel={panel.id}>
  <!-- A panel that opens with a person block puts its title in it (T-1204). -->
  {#if panel.title && panel.blocks[0]?.type !== 'person'}
    <svelte:element this={heading} class={heading === 'h2' ? 'section-heading' : 'col-heading'}>{panel.title}</svelte:element>
  {/if}
  {#snippet block(b: RenderedPanel['blocks'][number], i: number)}
    {#if b.type === 'text'}
      <p class="text {b.tone ?? ''}">
        {#if b.strong}<strong>{b.text}</strong>{:else}{b.text}{/if}
      </p>
    {:else if b.type === 'rows'}
      <dl class="rows">
        {#each b.rows as r, j (j)}
          <div>
            <dt>{r.label}</dt>
            <dd class={r.tone ?? ''}>{r.value}</dd>
          </div>
        {/each}
      </dl>
    {:else if b.type === 'searchable'}
      {@const query = (drafts[i] ?? '').trim().toLowerCase()}
      {@const groups = b.groups
        .map((group) => ({ ...group, entries: group.entries.filter((entry) => (group.label + ' ' + entry).toLowerCase().includes(query)) }))
        .filter((group) => group.entries.length)}
      <label>{b.label} <input type="search" bind:value={drafts[i]} /></label>
      {#each groups as group (group.label)}
        <h4>{group.label}</h4>
        <ul class="list">
          {#each group.entries as entry, j (j)}<li>{entry}</li>{/each}
        </ul>
      {:else}
        <p>{b.empty}</p>
      {/each}
    {:else if b.type === 'list'}
      <ul class="list">
        {#each b.items as it, j (j)}
          <li class={it.tone ?? ''}>
            {it.text}{#if it.note}&nbsp;<span class="muted">{it.note}</span>{/if}
          </li>
        {/each}
      </ul>
    {:else if b.type === 'meter'}
      {@const min = b.min ?? 0}
      <div class="meter {b.tone ?? ''}">
        <span class="mlabel">{b.label}</span>
        <span class="bar" role="meter" aria-valuemin={min} aria-valuemax={b.max} aria-valuenow={b.value} aria-label={b.label}>
          <span style:width="{(100 * (b.value - min)) / (b.max - min || 1)}%"></span>
        </span>
        <span class="num">{Math.round(b.value)}</span>
      </div>
    {:else if b.type === 'actions'}
      <div class="actions">
        {#if b.label}<span class="alabel">{b.label}</span>{/if}
        {#snippet action(a: (typeof b.actions)[number], k: number)}
          <button
            class:offer={a.invited}
            disabled={!a.enabled || busy}
            title={a.reason}
            aria-keyshortcuts={keyOf(i, k)}
            onclick={() => session.perform(a.key, undefined, a.invited)}
          >
            {#if keyOf(i, k)}<span class="key" aria-hidden="true">{keyOf(i, k)}</span>{/if}
            {a.label}
            {#if a.minutes}<span class="time">{fmtDuration(a.minutes)}</span>{/if}
            <!-- Disabled options say why, on a phone too (no hover there). -->
            {#if !a.enabled && a.reason}<span class="why">{a.reason}</span>{/if}
          </button>
        {/snippet}
        {#each b.actions as a, k (a.key)}
          {#if !b.secondary?.includes(a.key)}{@render action(a, k)}{/if}
        {/each}
        {#if b.secondary?.length}
          <details>
            <summary>More replies</summary>
            <div class="actions">
              {#each b.actions as a, k (a.key)}
                {#if b.secondary.includes(a.key)}{@render action(a, k)}{/if}
              {/each}
            </div>
          </details>
        {/if}
      </div>
    {:else if b.type === 'person'}
      {@const face =
        session.hidePictures || (session.game?.world.characters[b.who]?.age ?? 18) < 18
          ? undefined
          : (b.pic ?? (session.game && previewAvatar(session.game, b.who)))}
      <div class="person" data-speaker={b.who}>
        {#if face}<img class="face" src={face} alt="" />{:else}<span class="face" class:stranger={!b.initials} aria-hidden="true">
            {b.initials ?? ''}
          </span>{/if}
        <div class="about">
          <svelte:element this={heading} class="who-title">{(i === 0 && panel.title) || b.name}</svelte:element>
          {#if b.mood}<span class="mood">{b.mood}</span>{/if}
          {#if b.note}<span class="since">{b.note}</span>{/if}
        </div>
        {#if b.clock}<time class="clock" aria-label="Time {b.clock}">{b.clock}</time>{/if}
      </div>
    {:else if b.type === 'lines'}
      <ol class="lines" aria-live="polite">
        {#each b.lines as l, j (j)}
          <li class:me={l.me} class={l.tone ?? ''}>
            <span class="who">{l.speaker}</span>
            <span class="said">{l.text}</span>
            {#if l.note}<span class="note">{l.note}</span>{/if}
          </li>
        {/each}
        {#if panel.waiting}
          <li class="waiting" role="status"><span class="said">{panel.waiting}</span></li>
        {/if}
      </ol>
    {:else if b.type === 'input'}
      <form class="say" onsubmit={(e) => submit(e, b.key)}>
        <label for="in-{panel.id}-{i}" class="visually-hidden">{b.label}</label>
        <input
          id="in-{panel.id}-{i}"
          type="text"
          autocomplete="off"
          maxlength={b.maxLength}
          placeholder={b.placeholder}
          disabled={!b.enabled}
          title={b.reason}
          bind:value={drafts[b.key]}
        />
        <button type="submit" disabled={!b.enabled || busy || !(drafts[b.key] ?? '').trim()}>{b.submit}</button>
      </form>
    {/if}
  {/snippet}
  {#if panel.blocks[0]?.type === 'person' && panel.blocks[1]?.type === 'lines'}
    {@render block(panel.blocks[0], 0)}
    {@render block(panel.blocks[1], 1)}
    <div class="replies">
      {#each panel.blocks.slice(2) as b, i (i)}{@render block(b, i + 2)}{/each}
    </div>
  {:else}
    {#each panel.blocks as b, i (i)}{@render block(b, i)}{/each}
  {/if}
</section>

<style>
  .person {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    margin: 0.2rem 0 0.9rem;
  }
  .person .face {
    width: 3rem;
    height: 3rem;
    border-radius: 50%;
    object-fit: cover;
    flex: none;
    display: grid;
    place-items: center;
    background: var(--paper);
    color: var(--asphalt);
    font-weight: 700;
  }
  .person .face.stranger {
    background: radial-gradient(circle at 50% 38%, #9aa3b2 0 22%, transparent 23%), radial-gradient(ellipse at 50% 100%, #9aa3b2 0 42%, #4a5263 43%);
  }
  .person .about {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    min-width: 0;
  }
  .person .who-title {
    margin: 0;
    font-size: var(--t-md);
    font-weight: 700;
  }
  .person .mood {
    font-family: var(--story);
  }
  .person .since {
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .person .clock {
    margin-left: auto;
    font-family: var(--story);
    font-variant-numeric: tabular-nums;
    font-size: 1.4rem;
    color: var(--sodium);
  }
  .panel {
    margin-bottom: 1.4rem;
  }
  .section-heading {
    font-size: var(--t-lg);
    margin-bottom: 0.5rem;
  }
  .text {
    margin: 0 0 0.35rem;
    font-size: var(--t-sm);
  }
  .muted {
    color: var(--muted);
  }
  .good {
    color: var(--good);
  }
  .warn {
    color: var(--warn);
  }
  .bad {
    color: var(--bad);
  }
  .rows {
    margin: 0;
    font-size: var(--t-sm);
    display: grid;
    gap: 0.2rem;
  }
  .rows div {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
  }
  .rows dt {
    color: var(--muted);
  }
  .rows dd {
    margin: 0;
  }
  .list {
    list-style: none;
    margin: 0;
    padding: 0;
    font-size: var(--t-sm);
    display: grid;
    gap: 0.2rem;
  }
  .meter {
    display: grid;
    grid-template-columns: 4.6rem 1fr 2rem;
    align-items: center;
    gap: 0.5rem;
    font-size: var(--t-sm);
    margin-bottom: 0.35rem;
  }
  .bar {
    height: 0.5rem;
    background: var(--line);
    border-radius: 99px;
    overflow: hidden;
  }
  .bar span {
    display: block;
    height: 100%;
    background: var(--good);
  }
  .meter.warn .bar span {
    background: var(--warn);
  }
  .meter.bad .bar span {
    background: var(--bad);
  }
  .num {
    color: var(--muted);
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .alabel {
    flex-basis: 100%;
    font-size: var(--t-xs);
    color: var(--faint);
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }
  .lines {
    list-style: none;
    margin: 0 0 1rem;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }
  .lines li {
    max-width: 85%;
    align-self: flex-start;
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    padding: 0.45rem 0.75rem;
  }
  .lines li.me {
    align-self: flex-end;
    background: var(--sodium-dim);
    border-color: transparent;
  }
  .lines .who {
    display: block;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .lines .said {
    font-family: var(--story);
    font-size: var(--t-md);
    line-height: 1.45;
  }
  .lines .note {
    display: block;
    font-size: var(--t-xs);
    color: var(--faint);
  }
  .lines .waiting {
    background: none;
    border-style: dashed;
    color: var(--muted);
  }
  .say {
    display: flex;
    gap: 0.4rem;
    margin: 0.6rem 0;
  }
  .say input {
    flex: 1;
    min-width: 0;
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    padding: 0.45rem 0.6rem;
    color: var(--paper);
    font-size: var(--t-md);
  }
  .say button {
    background: var(--sodium);
    color: var(--asphalt);
    border: 0;
    border-radius: var(--r-sm);
    padding: 0.4rem 0.9rem;
    font-weight: 600;
  }
  .say button:disabled {
    opacity: 0.5;
  }
  .actions button.offer {
    border-color: var(--sodium);
    color: var(--sodium);
  }
  .actions button:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .actions button:disabled:has(.why) {
    opacity: 0.75;
  }
  .actions .key {
    display: inline-block;
    min-width: 1.2rem;
    margin-right: 0.35rem;
    padding: 0 0.3rem;
    border: 1px solid var(--line);
    border-bottom-width: 2px;
    border-radius: 5px;
    font-size: var(--t-xs);
    font-weight: 700;
    color: var(--muted);
    text-align: center;
  }
  .actions .time {
    margin-left: 0.4rem;
    font-size: var(--t-xs);
    color: var(--muted);
    white-space: nowrap;
  }
  .why {
    display: block;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .actions button {
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    padding: 0.35rem 0.7rem;
    font-size: var(--t-sm);
  }
</style>
