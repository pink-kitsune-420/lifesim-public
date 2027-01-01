<script lang="ts">
  import { onMount, type Component } from 'svelte';
  import { session } from './lib/session.svelte';
  import { observer } from './lib/observer.svelte';
  import { ui } from './lib/ui.svelte';
  import Play from './components/Play.svelte';
  import Title from './components/Title.svelte';
  import SharedLifeDoor from './components/SharedLifeDoor.svelte';
  import { creatorLibrary, registerCreatorPassportBridge } from './lib/creator/creator-library';
  import { passports } from './lib/passports.svelte';
  let sceneStudio = $state(window.location.hash === '#scene-studio');
  let animationLab = $state(window.location.hash === '#animation-lab');
  let creatorHub = $state(window.location.hash === '#creator-studio' || window.location.hash.startsWith('#creator-studio/'));
  let SceneStudioComp = $state<Component | null>(null);
  let AnimationLabComp = $state<Component | null>(null);
  let CreatorHubComp = $state<Component | null>(null);
  let studioLoadError = $state<string | null>(null);
  onMount(() => {
    registerCreatorPassportBridge({ entries: () => passports.entries, save: (card, id) => passports.save(card, id) });
    void creatorLibrary.hydrate();
    const syncPage = () => {
      sceneStudio = window.location.hash === '#scene-studio';
      animationLab = window.location.hash === '#animation-lab';
      creatorHub = window.location.hash === '#creator-studio' || window.location.hash.startsWith('#creator-studio/');
    };
    window.addEventListener('hashchange', syncPage);
    return () => window.removeEventListener('hashchange', syncPage);
  });
  $effect(() => {
    if (creatorHub && !CreatorHubComp) {
      studioLoadError = null;
      import('./components/CreatorHub.svelte')
        .then((m) => (CreatorHubComp = m.default))
        .catch(() => (studioLoadError = 'Could not load Creator Hub.'));
    }
    if (sceneStudio && !SceneStudioComp) {
      studioLoadError = null;
      import('./components/SceneStudio.svelte')
        .then((m) => (SceneStudioComp = m.default))
        .catch(() => (studioLoadError = 'Could not load Scene Studio.'));
    }
    if (animationLab && !AnimationLabComp) {
      studioLoadError = null;
      import('./components/AnimationLab.svelte')
        .then((m) => (AnimationLabComp = m.default))
        .catch(() => (studioLoadError = 'Could not load Animation Lab.'));
    }
  });
  $effect(() => {
    if (!observer.enabled || animationLab || sceneStudio || creatorHub) return;
    observer.record('view', {
      screen: session.game ? 'play' : 'title',
      panel: ui.pop?.kind,
      target: ui.pop?.id,
      path: ui.pop?.path,
      pause: ui.pause,
      narrow: ui.narrow,
    });
  });
</script>

{#if creatorHub}
  {#if CreatorHubComp}
    <CreatorHubComp />
  {:else if studioLoadError}
    <main><p role="alert">{studioLoadError}</p></main>
  {:else}
    <main><p role="status" aria-label="Loading Creator Hub">Loading Creator Hub…</p></main>
  {/if}
{:else if sceneStudio}
  {#if SceneStudioComp}
    <SceneStudioComp />
  {:else if studioLoadError}
    <main><p role="alert">{studioLoadError}</p></main>
  {:else}
    <main><p role="status" aria-label="Loading Scene Studio">Loading Scene Studio…</p></main>
  {/if}
{:else if animationLab}
  {#if AnimationLabComp}
    <AnimationLabComp />
  {:else if studioLoadError}
    <main><p role="alert">{studioLoadError}</p></main>
  {:else}
    <main><p role="status" aria-label="Loading Animation Lab">Loading Animation Lab…</p></main>
  {/if}
{:else if session.importingSave}
  <main><p role="status" aria-label="Save import">Opening saved life…</p></main>
{:else if session.game}
  <Play />
{:else}
  <Title />
{/if}

{#if !animationLab && !sceneStudio && !creatorHub}<SharedLifeDoor />{/if}

{#if !animationLab && !sceneStudio && !creatorHub && session.takenOver}
  <div class="taken" role="alertdialog" aria-modal="true" aria-labelledby="taken-title" aria-describedby="taken-text">
    <div class="box">
      <h2 id="taken-title">Playing on another device</h2>
      <p id="taken-text">
        This life is open on your other device now, so it stopped saving here. Take it back to carry on from where that device left off.
      </p>
      <div class="buttons">
        <button class="primary" onclick={() => session.takeBack()}>Take it back</button>
        <button onclick={() => session.leave()}>Back to the title screen</button>
      </div>
    </div>
  </div>
{/if}

<style>
  .taken {
    position: fixed;
    inset: 0;
    z-index: var(--z-modal);
    display: grid;
    place-items: center;
    padding: 1rem;
    background: rgb(15 17 22 / 0.8);
  }
  .box {
    max-width: 26rem;
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    padding: 1.25rem 1.5rem;
    display: grid;
    gap: 0.75rem;
  }
  h2 {
    font-size: var(--t-lg);
  }
  p {
    margin: 0;
    color: var(--muted);
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
  }
  button {
    background: var(--asphalt);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    padding: 0.55rem 1rem;
  }
  .primary {
    background: var(--sodium);
    color: #24190a;
    border: 0;
    font-weight: 700;
  }
</style>
