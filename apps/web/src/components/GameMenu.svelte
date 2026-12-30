<script lang="ts">
  import { onDestroy } from 'svelte';
  import { version } from '../../../../package.json';
  import { activeEditionAddon, onEditionChange } from '@lifesim/bundled';
  import PlayObserver from './PlayObserver.svelte';
  import { fmtDateTime, SLOTS } from '@lifesim/engine';
  import SlotPanel from './SlotPanel.svelte';
  import { session } from '../lib/session.svelte';
  import ModSettings from './ModSettings.svelte';
  import ModelCheck from './ModelCheck.svelte';
  import DisplaySettings from './DisplaySettings.svelte';
  import WorldRules from './WorldRules.svelte';
  import PhoneAccess from './PhoneAccess.svelte';
  import DebugMenu from './DebugMenu.svelte';
  import SandboxRoleplayPanel from './SandboxRoleplayPanel.svelte';
  import ModelSetupWizard from './ModelSetupWizard.svelte';
  import { ui } from '../lib/ui.svelte';

  let { tab = 'settings' }: { tab?: 'settings' | 'ai' | 'debug' } = $props();

  const where = {
    desktop: 'on this PC',
    remote: 'on your PC (through phone access)',
    browser: 'in this browser',
  }[session.saveLocation];

  let copied = $state<string | null>(null);
  let showModelSetup = $state(false);
  let modsOpen = $state(false);
  let editionTick = $state(0);
  const offEdition = onEditionChange(() => editionTick++);
  onDestroy(() => offEdition());
  const isFileProtocol = typeof window !== 'undefined' && window.location?.protocol === 'file:';
  const activeAddon = $derived.by(() => {
    editionTick;
    return activeEditionAddon(session.game?.player.age);
  });

  const v = $derived.by(() => {
    session.version;
    const g = session.game!;
    return {
      mods: g.content.mods,
      runtime: g.runtimeProblems.slice(-10).reverse(),
      events: g.log.length,
      seed: g.world.seed,
      panels: g.panels(SLOTS.game, { viewer: g.world.playerId }),
      sandbox: !!g.player.flags.sandbox,
    };
  });

  const showDebug = $derived(session.debugMode || v.sandbox);
</script>

<div class="settings-stack">
  {#if tab === 'settings'}
    <section class="settings-card" aria-label="Your game and saves">
      <div class="card-head-row">
        <h3 id="settings-save" tabindex="-1">Save &amp; Session</h3>
        <div class="version-pills">
          <span class="version-pill">LifeSim v{version}</span>
          {#if activeAddon}
            <span class="version-pill accent">{activeAddon.label}</span>
          {/if}
        </div>
      </div>
      <p class="muted">
        Saved automatically after every action {where} in “{session.slotName}”.
        {#if session.saveLocation === 'browser'}Download a save file to move this life to another device.{/if}
      </p>
      {#if isFileProtocol}
        <p class="file-tip" role="note">
          Running from a standalone HTML file: moving or renaming the file can isolate browser storage. Use <strong>Download save file</strong> for a portable
          JSON backup.
        </p>
      {/if}
      <div class="buttons">
        <button
          type="button"
          class="primary-btn"
          onclick={async () => {
            copied = (await session.saveCopy()) ? 'Saved a copy. Find it on the title screen.' : null;
          }}
        >
          Save a copy
        </button>
        <button type="button" onclick={() => session.exportSave()}>Download save file</button>
        <button type="button" onclick={() => session.quit()}>Back to title</button>
      </div>
      {#if copied}<p class="status-note" role="status">{copied}</p>{/if}

      {#if session.notes.length}
        <div class="sub-box">
          <h4>Save updated</h4>
          <p class="muted">This save was made with older mods and was brought up to date:</p>
          <ul class="notes">
            {#each session.notes as n (n)}<li>{n}</li>{/each}
          </ul>
        </div>
      {/if}

      {#if session.warnings.length}
        <div class="sub-box">
          <h4>Load warnings</h4>
          <ul class="warn">
            {#each session.warnings as w (w)}<li>{w}</li>{/each}
          </ul>
        </div>
      {/if}
    </section>

    {#if session.saveLocation === 'desktop'}
      <section class="settings-card" aria-label="Phone companion access">
        <h3 id="settings-phone" tabindex="-1">Play on your phone</h3>
        <PhoneAccess />
      </section>
    {/if}

    <section class="settings-card" aria-label="OC Passports and Roleplay Sandbox">
      <h3 id="settings-passports" tabindex="-1">OC Passports &amp; Roleplay Sandbox</h3>
      <SandboxRoleplayPanel />
    </section>

    <section class="settings-card" aria-label="Display and gameplay options">
      <WorldRules />
      <h3 id="settings-display" tabindex="-1">Display &amp; Gameplay</h3>
      <DisplaySettings />
      <label class="check">
        <input type="checkbox" checked={session.showNumbers} onchange={(e) => session.setShowNumbers(e.currentTarget.checked)} />
        <span>Show numbers (needs, mood, feelings)</span>
      </label>
      <div class="buttons">
        <button type="button" data-layout-opener onclick={() => ui.open('layout', null)}>Customize workspace layout</button>
        <button type="button" onclick={() => ui.open('keys', null)}>Keyboard shortcuts &amp; help</button>
      </div>
    </section>
  {:else if tab === 'ai'}
    <section class="settings-card" aria-label="AI and local model configuration">
      <h3 id="settings-mods" tabindex="-1">Local AI &amp; Art Setup</h3>
      {#if session.saveLocation === 'remote'}
        <p class="muted">On this phone the AI runs through your PC, with the PC's AI settings.</p>
      {/if}
      <div class="buttons">
        <button type="button" class="primary-btn" onclick={() => (showModelSetup = true)}>Open AI &amp; Art Setup Wizard</button>
        <button type="button" onclick={(e) => ui.openHub('settings', 'director', e.currentTarget)}>Open Story Director</button>
        <button type="button" onclick={(e) => ui.openHub('settings', 'pictures', e.currentTarget)}>Open Pictures &amp; Art</button>
      </div>
      <div class="sub-box"><ModelCheck /></div>
    </section>

    <section class="settings-card" aria-label="Mod settings and installed mods">
      <details class="mods-fold">
        <summary>
          <span>Mod Settings &amp; Installed Mods ({v.mods.length})</span>
          <span class="muted">Configure active modules</span>
        </summary>
        <div class="mods-fold-body">
          <p class="muted">Changing a mod setting reloads this life cleanly from its save.</p>
          <ModSettings />
          {#each v.panels as p (p.id)}<SlotPanel panel={p} heading="h3" />{/each}
          <div class="sub-box">
            <div class="card-head-row">
              <div>
                <h4>Loaded Mods ({v.mods.length})</h4>
                <p class="muted">Active gameplay, content, and setting modules.</p>
              </div>
              <button type="button" class="toggle-btn" aria-expanded={modsOpen} onclick={() => (modsOpen = !modsOpen)}>
                {modsOpen ? 'Hide list' : 'Show mods'}
              </button>
            </div>
            {#if modsOpen}
              <ul class="mods">
                {#each v.mods as m (m.id)}
                  <li>
                    <strong>{m.name}</strong> <span class="muted">{m.version}</span>
                    {#if m.description}<p class="muted">{m.description}</p>{/if}
                  </li>
                {/each}
              </ul>
            {/if}
          </div>
        </div>
      </details>
    </section>
  {:else}
    <section class="settings-card" aria-label="Save details and playtest tools">
      <h3>Save &amp; Session Details</h3>
      <p class="muted">World seed <strong>{v.seed}</strong> · <strong>{v.events}</strong> recorded events</p>
      <PlayObserver />
      <label class="check debug-toggle">
        <input type="checkbox" checked={session.debugMode} onchange={(e) => session.setDebugMode(e.currentTarget.checked)} />
        <span>Enable Debug &amp; Cheats tools</span>
      </label>
      {#if v.sandbox && !session.debugMode}
        <p class="muted">Debug &amp; Cheats tools are automatically enabled in Sandbox mode.</p>
      {/if}
    </section>

    {#if showDebug}
      <section class="settings-card" aria-label="Debug and cheats">
        <h3 id="settings-debug" tabindex="-1">Debug &amp; Cheats</h3>
        <DebugMenu />
      </section>
    {/if}

    {#if v.runtime.length}
      <section class="settings-card" aria-label="Mod runtime notices">
        <h3>Mod errors ({v.runtime.length})</h3>
        <p class="muted">The game kept going; these came from mod code.</p>
        <ul class="warn">
          {#each v.runtime as p (p.t + p.where + p.message)}
            <li><span class="muted">{fmtDateTime(p.t)}</span> {p.where}: {p.message}</li>
          {/each}
        </ul>
      </section>
    {/if}
  {/if}
</div>

{#if showModelSetup}
  <ModelSetupWizard onClose={() => (showModelSetup = false)} />
{/if}

<style>
  .settings-stack {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 1rem;
    max-width: 54rem;
    min-width: 0;
  }
  .settings-card {
    padding: 1rem 1.15rem;
    border-radius: var(--r-md);
    background: var(--k-tile, var(--raised));
    border: 1px solid var(--k-line, var(--line));
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.6rem;
    min-width: 0;
  }
  .settings-card h3 {
    margin: 0;
    font-size: var(--t-md);
  }
  .settings-card h4 {
    margin: 0.25rem 0;
    font-size: var(--t-sm);
  }
  .card-head-row {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
  }
  .version-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    align-items: center;
  }
  .version-pill {
    padding: 0.14rem 0.55rem;
    border-radius: var(--r-pill, 999px);
    border: 1px solid var(--k-line, var(--line));
    background: var(--sunken);
    color: var(--muted);
    font-size: 0.72rem;
    font-weight: 700;
  }
  .version-pill.accent {
    border-color: var(--k-accent, var(--sodium));
    background: var(--sodium-dim);
    color: var(--k-accent, var(--sodium));
  }
  .file-tip {
    margin: 0;
    padding: 0.45rem 0.65rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--muted);
    font-size: var(--t-xs);
    line-height: 1.4;
  }
  .sub-box {
    padding-top: 0.5rem;
    border-top: 1px solid var(--k-line, var(--line));
  }
  .muted {
    margin: 0;
    color: var(--k-muted, var(--muted));
    font-size: var(--t-sm);
    line-height: 1.45;
  }
  .status-note {
    margin: 0;
    font-size: var(--t-xs);
    color: var(--good);
    font-weight: 700;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-top: 0.2rem;
  }
  .buttons button,
  .toggle-btn {
    min-height: 2.35rem;
    background: var(--sunken);
    color: var(--paper);
    border: 1px solid var(--k-line, var(--line));
    border-radius: var(--r-sm);
    padding: 0.4rem 0.85rem;
    font: inherit;
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
  }
  .buttons button:hover,
  .toggle-btn:hover {
    border-color: var(--k-accent, var(--sodium));
  }
  .buttons button.primary-btn {
    background: var(--k-accent, var(--sodium));
    color: var(--ink-on-accent);
    border-color: transparent;
  }
  .check {
    display: flex;
    gap: 0.55rem;
    align-items: center;
    margin: 0.25rem 0;
    font-size: var(--t-sm);
  }
  .debug-toggle {
    margin-top: 0.35rem;
    padding-top: 0.65rem;
    border-top: 1px solid var(--k-line, var(--line));
  }
  .mods-fold summary {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    cursor: pointer;
    font-weight: 700;
    font-size: var(--t-md);
    list-style: none;
  }
  .mods-fold summary::-webkit-details-marker {
    display: none;
  }
  .mods-fold-body {
    display: grid;
    gap: 0.65rem;
    margin-top: 0.75rem;
    padding-top: 0.65rem;
    border-top: 1px solid var(--k-line, var(--line));
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .mods li {
    padding: 0.5rem 0;
    border-top: 1px solid var(--k-line, var(--line));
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
