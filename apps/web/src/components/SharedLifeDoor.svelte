<script lang="ts">
  // Coming into a world that is run on a server: making who you will be there, and waiting when the line drops.
  import type { Component } from 'svelte';
  import { BUNDLED_MODS, settingScenarios } from '@lifesim/bundled';
  import { loadMods, type PlayerSpec } from '@lifesim/engine';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import { worldMultiplayer } from '../lib/world/multiplayer-client';

  let tick = $state(0);
  $effect(() => worldMultiplayer.onChange(() => tick++));
  const door = $derived.by(() => {
    tick;
    return {
      life: worldMultiplayer.lifeNeeded ? worldMultiplayer.life : null,
      name: worldMultiplayer.worldName,
      refused: worldMultiplayer.errorMessage,
      lost: worldMultiplayer.reconnecting,
    };
  });
  /** The world's own mods, for the choices it has. */
  const content = $derived(
    door.life
      ? loadMods(
          BUNDLED_MODS,
          door.life.mods.map((m) => m.id),
          { settings: session.modSettings },
        ).content
      : null,
  );
  let Wizard = $state<Component<Record<string, unknown>> | null>(null);
  let failed = $state(false);
  $effect(() => {
    if (!door.life) return;
    ui.closeMultiplayer();
    if (Wizard) return;
    import('./CharacterWizard.svelte')
      .then((m) => (Wizard = m.default as unknown as Component<Record<string, unknown>>))
      .catch(() => (failed = true));
  });
</script>

{#if door.life && content}
  {#if Wizard}
    <Wizard
      {content}
      setting={door.life.setting}
      scenarios={settingScenarios(content, door.life.setting).filter((s) => s.id === door.life!.scenario)}
      initial={{ name: '', pronouns: 'they', age: 24, traits: [], appearance: {} }}
      initialScenario={door.life.scenario}
      onClose={() => worldMultiplayer.disconnect()}
      onStart={(_: string, player: PlayerSpec) => worldMultiplayer.ask({ type: 'life_begin', player })}
    />
  {:else}
    <div class="note" role="status">
      {failed ? 'Could not load the character creator. Reload the page to try again.' : `Coming into ${door.name}…`}
    </div>
  {/if}
  {#if door.refused}<div class="note bad" role="alert">{door.refused}</div>{/if}
{:else if door.lost}
  <div class="note" role="status" data-testid="world-lost">
    The connection dropped. Getting back in…
    <button type="button" onclick={() => worldMultiplayer.disconnect()}>Leave</button>
  </div>
{/if}

<style>
  .note {
    position: fixed;
    left: 50%;
    top: 4.5rem;
    transform: translateX(-50%);
    z-index: var(--z-modal);
    display: flex;
    align-items: center;
    gap: 0.75rem;
    max-width: min(30rem, calc(100vw - 2rem));
    padding: 0.6rem 1rem;
    background: var(--raised);
    color: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    box-shadow: var(--modal-shadow);
  }
  .bad {
    border-color: var(--bad, #c65b4a);
  }
  button {
    min-height: 2.25rem;
    padding: 0.25rem 0.75rem;
    background: var(--asphalt);
    color: inherit;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    cursor: pointer;
  }
</style>
