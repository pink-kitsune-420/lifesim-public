<script lang="ts">
  import ExtensionInstall from './ExtensionInstall.svelte';
  import PackEditor from './PackEditor.svelte';
  import WorldContentStudio from './WorldContentStudio.svelte';
  import { session } from '../lib/session.svelte';

  const loaded = $derived(new Set(session.preview.content.mods.map((m) => m.id)));
  const problems = $derived(session.preview.content.problems);
  const byId = $derived(new Map(session.available.map((m) => [m.id, m])));
  let packInput: HTMLInputElement | undefined = $state();
  let imported = $state<string | null>(null);
  let showStudio = $state(false);
  async function onPack(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    imported = null;
    if (f && (await session.importPack(f))) imported = f.name;
    input.value = '';
  }
</script>

<div class="modlist">
  <h2>Mods</h2>
  <p class="hint">
    Changes apply to the next new game. Disable an imported board pack to suspend its games in saved lives. Other mods follow the save’s mod list.
  </p>
  <div class="import">
    <button type="button" class="link" onclick={() => packInput?.click()}>Import a mod pack (.json or .zip)</button>
    <button type="button" class="link studio-btn" onclick={() => (showStudio = true)}>Open World &amp; Content Studio</button>
    <input
      bind:this={packInput}
      class="visually-hidden"
      type="file"
      accept=".json,.zip,application/json,application/zip"
      aria-label="Mod pack file"
      onchange={onPack}
    />
    {#if imported}<p class="ok" role="status">Imported {imported}. It's on for your next new game.</p>{/if}
    {#if session.packErrors.length}
      <div class="issue" role="alert">
        <p>That pack can't be used:</p>
        <ul class="errors">
          {#each session.packErrors.slice(0, 12) as e (e)}<li>{e}</li>{/each}
        </ul>
      </div>
    {/if}
  </div>
  <ExtensionInstall />
  <ul>
    {#each session.available as mod (mod.id)}
      {@const on = session.enabled.includes(mod.id)}
      {@const auto = !on && loaded.has(mod.id)}
      {@const issue = problems.find((p) => p.mod === mod.id)}
      <li class:off={!loaded.has(mod.id)}>
        <label class="row">
          <input type="checkbox" checked={on || auto} disabled={auto} onchange={() => session.toggleMod(mod.id)} />
          <span class="name">{mod.name}</span>
          <span class="ver">{mod.version}</span>
        </label>
        {#if mod.description}<p class="desc">{mod.description}</p>{/if}
        {#if mod.requires && Object.keys(mod.requires).length}
          <p class="deps">
            Needs
            {#each Object.entries(mod.requires) as [dep, range], i (dep)}
              {i ? ', ' : ''}<span class:missing={!loaded.has(dep)}>{byId.get(dep)?.name ?? dep} {range}</span>
            {/each}
          </p>
        {/if}
        {#if mod.optional && Object.keys(mod.optional).length}
          <p class="deps">
            Works with {Object.keys(mod.optional)
              .map((d) => byId.get(d)?.name ?? d)
              .join(', ')} if present
          </p>
        {/if}
        {#if auto}<p class="deps">Turned on because another mod needs it.</p>{/if}
        {#if session.extensions[mod.id]}<button type="button" onclick={() => session.removeExtension(mod.id)}>Remove extension</button>{/if}
        {#if session.packs[mod.id]}
          <PackEditor source={session.packs[mod.id]} />
          <p class="deps">Imported pack. <button type="button" class="link danger" onclick={() => session.removePack(mod.id)}>Remove</button></p>
        {/if}
        {#if issue}<p class="issue" class:warning={issue.severity === 'warning'}>{issue.message}</p>{/if}
      </li>
    {/each}
  </ul>
</div>
{#if showStudio}
  <WorldContentStudio initialTab="packs" onClose={() => (showStudio = false)} />
{/if}

<style>
  .studio-btn {
    margin-left: 0.9rem;
  }
  h2 {
    font-size: var(--t-lg);
  }
  .import {
    margin: 0 0 1rem;
  }
  .ok {
    color: var(--good, inherit);
    font-size: var(--t-sm);
  }
  .errors {
    display: block;
    font-size: var(--t-sm);
    padding-left: 1.2rem;
    list-style: disc;
  }
  .hint {
    color: var(--muted);
    font-size: var(--t-sm);
    margin: 0.25rem 0 1rem;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.25rem;
  }
  li {
    padding: 0.7rem 0;
    border-top: 1px solid var(--line);
  }
  li.off .name {
    color: var(--muted);
  }
  .row {
    display: flex;
    align-items: baseline;
    gap: 0.6rem;
    cursor: pointer;
  }
  .row input {
    accent-color: var(--sodium);
  }
  .name {
    font-weight: 700;
  }
  .ver {
    color: var(--faint);
    font-size: var(--t-xs);
  }
  p {
    margin: 0.2rem 0 0 1.6rem;
    font-size: var(--t-sm);
  }
  .desc {
    color: var(--muted);
  }
  .deps {
    color: var(--faint);
  }
  .missing {
    color: var(--bad);
  }
  .issue {
    color: var(--bad);
  }
  .issue.warning {
    color: var(--warn);
  }
  @media (max-width: 640px) {
    .missing,
    .issue {
      overflow-wrap: anywhere;
    }
  }
  @media (max-height: 460px) {
    li {
      padding-block: 0.3rem;
    }
  }
  @media (pointer: coarse) {
    button {
      min-height: var(--touch-min, 44px);
    }
  }
</style>
