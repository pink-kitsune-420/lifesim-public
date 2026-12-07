<script lang="ts">
  import PlayObserver from './PlayObserver.svelte';
  import { fmtDateTime, SLOTS } from '@lifesim/engine';
  import SlotPanel from './SlotPanel.svelte';
  import { session } from '../lib/session.svelte';
  import ModSettings from './ModSettings.svelte';
  import ModelCheck from './ModelCheck.svelte';
  import DisplaySettings from './DisplaySettings.svelte';
  import PhoneAccess from './PhoneAccess.svelte';
  import { ui } from '../lib/ui.svelte';
  const where = {
    desktop: 'on this PC',
    remote: 'on your PC (through phone access)',
    browser: 'in this browser',
  }[session.saveLocation];

  function jump(id: string) {
    const heading = document.getElementById('settings-' + id);
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ block: 'start' });
  }

  let copied = $state<string | null>(null);

  const v = $derived.by(() => {
    session.version;
    const g = session.game!;
    return {
      mods: g.content.mods,
      runtime: g.runtimeProblems.slice(-10).reverse(),
      events: g.log.length,
      seed: g.world.seed,
      panels: g.panels(SLOTS.game, { viewer: g.world.playerId }),
      pictures: g.content.art.all().length > 0,
    };
  });
</script>

<div class="menu scroll">
  <nav class="index" aria-label="Settings sections">
    <button onclick={() => jump('save')}>Saved game</button>
    <button onclick={() => jump('display')}>Display</button>
    {#if v.pictures}<button onclick={(e) => ui.openPause('pictures', e.currentTarget)} data-pause-entry="pictures">Pictures ›</button>{/if}
    {#if session.saveLocation === 'desktop'}<button onclick={() => jump('phone')}>Phone access</button>{/if}
    <button onclick={() => jump('mods')}>Mods and AI</button>
  </nav>
  <div class="sections">
    <section>
      <h2 id="settings-save" tabindex="-1">Your game</h2>
      <p class="muted">
        Saved after every action {where} in “{session.slotName}”.
        {#if session.saveLocation === 'browser'}This save belongs to this site and browser profile. Download it and choose “Load a save file” on the
          other device’s title screen.{/if}
      </p>
      <div class="buttons">
        <button
          onclick={async () => {
            copied = (await session.saveCopy()) ? 'Saved a copy. Find it on the title screen.' : null;
          }}
        >
          Save a copy
        </button>
        <button onclick={() => session.exportSave()}>Download save file</button>
        <button onclick={() => session.quit()}>Back to title</button>
      </div>
      {#if copied}<p class="muted" role="status">{copied}</p>{/if}
    </section>

    {#if session.notes.length}
      <section>
        <h2>Save updated</h2>
        <p class="muted">This save was made with older mods and was brought up to date:</p>
        <ul class="notes">
          {#each session.notes as n (n)}<li>{n}</li>{/each}
        </ul>
      </section>
    {/if}

    {#if session.warnings.length}
      <section>
        <h2>Load warnings</h2>
        <ul class="warn">
          {#each session.warnings as w (w)}<li>{w}</li>{/each}
        </ul>
      </section>
    {/if}

    {#if session.saveLocation === 'desktop'}
      <section>
        <h2 id="settings-phone" tabindex="-1">Play on your phone</h2>
        <PhoneAccess />
      </section>
    {/if}

    <section>
      <h2 id="settings-display" tabindex="-1">Display</h2>
      <DisplaySettings />
      <label class="check">
        <input type="checkbox" checked={session.showNumbers} onchange={(e) => session.setShowNumbers(e.currentTarget.checked)} />
        <span>Show numbers (needs, mood, feelings)</span>
      </label>
      <div class="buttons">
        <button type="button" onclick={(e) => ui.open('layout', e.currentTarget)}>Customize workspace layout</button>
      </div>
    </section>
    <section>
      <h2 id="settings-mods" tabindex="-1">Mods and AI</h2>
      {#if session.saveLocation === 'remote'}
        <p class="muted">On this phone the AI runs through your PC, with the PC's AI settings: the server address here isn't used.</p>
      {/if}
      <p class="muted">Changing a mod setting reloads this life from its save.</p>
      <ModelCheck />
      <ModSettings />
      {#each v.panels as p (p.id)}<SlotPanel panel={p} heading="h3" />{/each}
    </section>

    <section>
      <details>
        <summary>Loaded mods ({v.mods.length})</summary>
        <ul class="mods">
          {#each v.mods as m (m.id)}
            <li>
              <strong>{m.name}</strong> <span class="muted">{m.version}</span>
              {#if m.description}<p class="muted">{m.description}</p>{/if}
            </li>
          {/each}
        </ul>
      </details>
      <details>
        <summary>Save details</summary>
        <p class="muted">World seed {v.seed} · {v.events} events</p>
      </details>
      <PlayObserver />
    </section>

    {#if v.runtime.length}
      <section>
        <h2>Mod errors</h2>
        <p class="muted">The game kept going; these came from mod code.</p>
        <ul class="warn">
          {#each v.runtime as p (p.t + p.where + p.message)}
            <li><span class="muted">{fmtDateTime(p.t)}</span> {p.where}: {p.message}</li>
          {/each}
        </ul>
      </section>
    {/if}
  </div>
</div>

<style>
  .sections details + details {
    margin-top: 0.5rem;
  }
  .sections {
    min-width: 0;
  }
  .index {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    margin-bottom: 1.1rem;
  }
  .index button,
  summary {
    min-height: 2.75rem;
    padding: 0.55rem 0.8rem;
    background: var(--raised);
    color: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    text-align: left;
    cursor: pointer;
  }
  h2[id] {
    scroll-margin-block-start: 4.5rem;
  }
  @media (min-width: 861px) {
    .menu {
      display: grid;
      grid-template-columns: minmax(9rem, 12rem) minmax(0, 1fr);
      gap: 1.5rem;
    }
    .index {
      position: sticky;
      top: 4rem;
      align-self: start;
      display: grid;
    }
  }
  .check {
    display: flex;
    gap: 0.5rem;
    align-items: center;
    margin: 0.5rem 0 0.75rem;
  }
  .menu {
    flex: 1;
    min-height: 0;
    padding: 1.25rem 1.5rem 2rem;
    max-width: 64rem;
  }
  section {
    margin-bottom: 2rem;
  }
  h2 {
    font-size: var(--t-lg);
    margin-bottom: 0.5rem;
  }
  .muted {
    color: var(--muted);
    font-size: var(--t-sm);
  }
  p {
    margin: 0.2rem 0;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
    margin-top: 0.75rem;
  }
  .buttons button {
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    padding: 0.5rem 0.9rem;
  }
  .buttons button:hover {
    border-color: var(--sodium);
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .mods li {
    padding: 0.5rem 0;
    border-top: 1px solid var(--line);
  }
  .notes li {
    font-size: var(--t-sm);
    margin-bottom: 0.3rem;
  }
  .warn li {
    color: var(--warn);
    font-size: var(--t-sm);
    margin-bottom: 0.3rem;
  }
</style>
