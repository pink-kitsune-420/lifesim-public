<script lang="ts">
  import { observer } from '../lib/observer.svelte';
  import { onMount } from 'svelte';
  import { SLOTS } from '@lifesim/engine';
  import { actionView } from '../lib/shortcuts';
  import { workspace } from '../lib/workspace.svelte';
  import { commandFor } from '../lib/keys';
  import { ui } from '../lib/ui.svelte';
  import KeysPop from './KeysPop.svelte';
  import { artTick } from '../lib/art-queue';
  import { cutscenePregenTick } from '../lib/cutscene-pregen';
  import { session } from '../lib/session.svelte';
  import ActivityPop from './ActivityPop.svelte';
  import ActivityStageModal from './ActivityStageModal.svelte';
  import ActPop from './ActPop.svelte';
  import Dialog from './Dialog.svelte';
  import Dock from './Dock.svelte';
  import GameLauncherPop from './GameLauncherPop.svelte';
  import NeedPop from './NeedPop.svelte';
  import Pause from './Pause.svelte';
  import PersonPop from './PersonPop.svelte';
  import PlacePop from './PlacePop.svelte';
  import Scene from './Scene.svelte';
  import StatePop from './StatePop.svelte';
  import StorefrontPop from './StorefrontPop.svelte';
  import CookingPop from './CookingPop.svelte';
  import StoragePop from './StoragePop.svelte';
  import HealthPop from './HealthPop.svelte';
  import PocketDeviceOverlay from './PocketDeviceOverlay.svelte';
  import TrainPop from './TrainPop.svelte';
  import TopBar from './TopBar.svelte';

  // The play screen (M14, mockup version 2): one column at every width. A top bar, the scene, and an action bar;
  // small panels open where you click, and everything else is on the pause screen.

  const view = $derived.by(() => {
    session.version;
    return actionView(session.game!, session.pins, workspace.activities, {
      includePins: session.pinPlacement === 'dock',
      needSamples: session.needSamples,
    });
  });
  const dock = $derived(view.shortcuts.slice(0, workspace.shortcutCount));
  const dockOptionKeys = $derived(dock.flatMap((s) => ('option' in s ? [s.option.key] : [])));
  const sceneActivities = $derived(
    workspace.activities === 'scene' ? view.activities.filter((a) => !dock.some((s) => 'activity' in s && s.activity.id === a.id)) : [],
  );
  const dialogPanels = $derived.by(() => {
    session.version;
    const g = session.game!;
    return g.panels(SLOTS.dialog, { viewer: g.world.playerId });
  });
  const dialogOpen = $derived(dialogPanels.length > 0 || !!session.dialogWrites || !!session.dialogSaveFailed);
  const dialogCardOnly = $derived(dialogPanels.length > 0 && dialogPanels.every((p) => p.card) && !session.dialogWrites && !session.dialogSaveFailed);
  const modalOpen = $derived(!!ui.pop || !!ui.pause || ui.deviceOpen || !!ui.stage || (dialogOpen && !dialogCardOnly));
  onMount(() => ui.bindHistory());

  // Pictures in the background (T-1506): queued when the game starts and whenever you move.
  $effect(() => {
    session.version;
    if (!session.hidePictures) {
      artTick(session.game);
      cutscenePregenTick(session.game);
    }
  });

  // Keyboard play (T-1801): the same things the buttons do, never while typing.
  function onKey(e: KeyboardEvent) {
    // Something else already took it (Esc closing a panel or a menu).
    // Native modal dialogs own keyboard input even when a just-used
    // action button has disappeared and focus briefly lands on the body.
    if (e.defaultPrevented || e.repeat || !session.game || document.querySelector('dialog:modal')) return;
    const g = session.game;
    const dialog = g.panels(SLOTS.dialog, { viewer: g.world.playerId });
    const card = dialog.length > 0 && dialog.every((p) => p.card);
    const cmd = commandFor(
      e,
      { pop: !!ui.pop || !!ui.stage, pause: !!ui.pause || ui.deviceOpen, card, talk: dialog.length > 0 && !card },
      Math.max(3, dock.length),
    );
    if (!cmd || ((session.dialogWrites || session.dialogSaveFailed) && cmd.kind !== 'help')) return;
    observer.record('shortcut', cmd);
    e.preventDefault();
    if (cmd.kind === 'act') ui.open('act', document.querySelector<HTMLElement>('.dock .act'));
    else if (cmd.kind === 'bag') ui.open('bag', null);
    else if (cmd.kind === 'pause') ui.openPause();
    else if (cmd.kind === 'help') ui.open('keys', null);
    else if (g.pending) return;
    else if (cmd.kind === 'now') {
      document.querySelector<HTMLButtonElement>(`.dock [aria-keyshortcuts="${cmd.n}"]:enabled`)?.click();
    } else {
      const a = dialog.flatMap((p) => p.blocks.flatMap((b) => (b.type === 'actions' ? b.actions : [])))[cmd.n - 1];
      if (a?.enabled) void session.perform(a.key, undefined, a.invited);
    }
  }
</script>

<svelte:window onkeydown={onKey} />

<div class="play">
  <div class="chrome-wrap" inert={modalOpen} aria-hidden={modalOpen ? 'true' : undefined}><TopBar {view} /></div>
  <main class="stage">
    <Scene {view} activities={sceneActivities} {dockOptionKeys} {modalOpen} />
  </main>
  <div class="chrome-wrap" inert={modalOpen} aria-hidden={modalOpen ? 'true' : undefined}><Dock shortcuts={dock} {view} /></div>

  {#if ui.pop?.kind === 'act' || ui.pop?.fromAct || ui.planningFromAct}
    <div hidden={ui.pop?.kind !== 'act'}>
      <ActPop {view} />
    </div>
  {/if}
  {#if ui.pop?.kind === 'activity'}
    {#key ui.pop.id}<ActivityPop activity={view.activities.find((a) => a.id === ui.pop?.id)} />{/key}
  {:else if ui.pop?.kind === 'games'}
    <GameLauncherPop {view} />
  {:else if ui.pop?.kind === 'shop'}
    <StorefrontPop {view} />
  {:else if ui.pop?.kind === 'kitchen'}
    <CookingPop />
  {:else if ui.pop?.kind === 'bag'}
    <StoragePop initialTab="bag" />
  {:else if ui.pop?.kind === 'furnish'}
    <StoragePop initialTab="furnish" />
  {:else if ui.pop?.kind === 'health'}
    <HealthPop />
  {:else if ui.pop?.kind === 'train'}
    <TrainPop />
  {:else if ui.pop?.kind === 'storage'}
    <StoragePop
      initialTab={ui.pop.id === 'closet' ||
      ui.pop.id === 'fridge' ||
      ui.pop.id === 'freezer' ||
      ui.pop.id === 'pantry' ||
      ui.pop.id === 'general' ||
      ui.pop.id === 'vehicle'
        ? ui.pop.id
        : 'bag'}
    />
  {:else if ui.pop?.kind === 'person' && ui.pop.id}
    {#key ui.pop.id}<PersonPop id={ui.pop.id} {view} />{/key}
  {:else if ui.pop?.kind === 'place'}
    <PlacePop {view} />
  {:else if ui.pop?.kind === 'need' && ui.pop.id}
    {#key ui.pop.id}<NeedPop id={ui.pop.id} />{/key}
  {:else if ui.pop?.kind === 'state' && ui.pop.id}
    {#key ui.pop.id}<StatePop id={ui.pop.id} />{/key}
  {:else if ui.pop?.kind === 'keys'}
    <KeysPop />
  {/if}
  {#if ui.pause}<Pause />{/if}
  {#if ui.deviceOpen}<PocketDeviceOverlay />{/if}
  {#if ui.stage}<ActivityStageModal />{/if}
  <Dialog />
</div>

<style>
  .play {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }
  .chrome-wrap {
    flex: none;
    min-width: 0;
    max-width: 100%;
    display: flex;
    flex-direction: column;
  }
  .stage {
    flex: 1;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }
</style>
