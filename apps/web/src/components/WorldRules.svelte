<script lang="ts">
  import { session } from '../lib/session.svelte';

  // What this world allows, for the options that can still be changed after it was made: how far fights go, how much magic.
  const options = $derived.by(() => {
    session.version;
    const g = session.game;
    return g ? g.content.worldOptions.all().flatMap((o) => (o.anytime ? [{ ...o, now: g.option(o.id) }] : [])) : [];
  });
  const set = (id: string, value: string | boolean | number) => session.mutate((g) => void g.setOption(id, value));
</script>

{#if options.length && !session.multiplayerMirror}
  <section aria-labelledby="world-rules" data-testid="world-rules">
    <h3 id="world-rules">This world</h3>
    {#each options as o (o.id)}
      <label class:check={o.type === 'boolean'}>
        {#if o.type === 'boolean'}
          <input type="checkbox" checked={o.now === true} onchange={(e) => set(o.id, e.currentTarget.checked)} />
          <span>
            {o.label}{#if o.description}<small>{o.description}</small>{/if}
          </span>
        {:else}
          <span>
            {o.label}{#if o.description}<small>{o.description}</small>{/if}
          </span>
          {#if o.type === 'select'}
            <select value={o.now} onchange={(e) => set(o.id, e.currentTarget.value)}>
              {#each o.options ?? [] as c (c.value)}<option value={c.value}>{c.label}</option>{/each}
            </select>
          {:else}
            <input type="number" min={o.min} max={o.max} value={o.now} onchange={(e) => set(o.id, Number(e.currentTarget.value))} />
          {/if}
        {/if}
      </label>
    {/each}
  </section>
{/if}

<style>
  section {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.8rem;
    margin-bottom: 1.4rem;
  }
  h3 {
    margin: 0;
  }
  label {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.35rem;
  }
  select {
    width: 100%;
    min-width: 0;
  }
  .check {
    grid-template-columns: auto minmax(0, 1fr);
    align-items: start;
    gap: 0.6rem;
  }
  small {
    display: block;
    color: var(--muted);
  }
</style>
