<script lang="ts">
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
  <section>
    <h2>Your game</h2>
    <p class="muted">
      Saved automatically after every action, {where} (slot “{session.slotName}”). {v.events} events so far; world seed
      {v.seed}.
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
  {#if v.pictures}
    <section>
      <h2>Pictures</h2>
      <p class="muted">Every picture this world needs: how many are made, a look at each, and art packs.</p>
      <div class="buttons"><button data-pause-entry="pictures" onclick={(e) => ui.openPause('pictures', e.currentTarget)}>Pictures ›</button></div>
    </section>
  {/if}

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

  {#each v.panels as p (p.id)}
    <SlotPanel panel={p} heading="h2" />
  {/each}

  {#if session.saveLocation === 'desktop'}
    <section>
      <h2>Play on your phone</h2>
      <PhoneAccess />
    </section>
  {/if}

  <section>
    <h2>Display and AI</h2>
    {#if session.saveLocation === 'remote'}
      <p class="muted">On this phone the AI runs through your PC, with the PC's AI settings: the server address here isn't used.</p>
    {/if}
    <DisplaySettings />
    <label class="check">
      <input type="checkbox" checked={session.showNumbers} onchange={(e) => session.setShowNumbers(e.currentTarget.checked)} />
      <span>Show numbers (needs, mood, feelings)</span>
    </label>
    <p class="muted">Stored in this browser for every game. Changing one reloads the game from its save.</p>
    <ModelCheck />
    <ModSettings />
  </section>

  <section>
    <h2>Loaded mods</h2>
    <ul class="mods">
      {#each v.mods as m (m.id)}
        <li>
          <strong>{m.name}</strong> <span class="muted">{m.version}</span>
          {#if m.description}<p class="muted">{m.description}</p>{/if}
        </li>
      {/each}
    </ul>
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

<style>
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
    max-width: 44rem;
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
