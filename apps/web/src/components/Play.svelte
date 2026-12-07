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
  import { session } from '../lib/session.svelte';
  import ActivityPop from './ActivityPop.svelte';
  import ActPop from './ActPop.svelte';
  import Dialog from './Dialog.svelte';
  import Dock from './Dock.svelte';
  import GameLauncherPop from './GameLauncherPop.svelte';
  import NeedPop from './NeedPop.svelte';
  import Pause from './Pause.svelte';
  import PersonPop from './PersonPop.svelte';
  import PlacePop from './PlacePop.svelte';
  import Scene from './Scene.svelte';
  import TopBar from './TopBar.svelte';

  // The play screen (M14, mockup version 2): one column at every width. A top bar, the scene, and an action bar;
  // small panels open where you click, and everything else is on the pause screen.

  const view = $derived.by(() => {
    session.version;
    return actionView(session.game!, session.pins, workspace.activities);
  });
  const dock = $derived(view.shortcuts.slice(0, workspace.shortcutCount));
  const sceneActivities = $derived(
    workspace.activities === 'scene' ? view.activities.filter((a) => !dock.some((s) => 'activity' in s && s.activity.id === a.id)) : [],
  );
  const dialogOpen = $derived.by(() => {
    session.version;
    const g = session.game!;
    return g.panels(SLOTS.dialog, { viewer: g.world.playerId }).length > 0 || !!session.dialogWrites || !!session.dialogSaveFailed;
  });
  const modalOpen = $derived(!!ui.pop || !!ui.pause || dialogOpen);
  onMount(() => ui.bindHistory());

  // Pictures in the background (T-1506): queued when the game starts and whenever you move.
  $effect(() => {
    session.version;
    if (!session.hidePictures) artTick(session.game);
  });

  // Keyboard play (T-1801): the same things the buttons do, never while typing.
  function onKey(e: KeyboardEvent) {
    // Something else already took it (Esc closing a panel or a menu).
    if (e.defaultPrevented || e.repeat || !session.game) return;
    const g = session.game;
    const dialog = g.panels(SLOTS.dialog, { viewer: g.world.playerId });
    const card = dialog.length > 0 && dialog.every((p) => p.card);
    const cmd = commandFor(e, { pop: !!ui.pop, pause: !!ui.pause, card, talk: dialog.length > 0 && !card });
    if (!cmd || ((session.dialogWrites || session.dialogSaveFailed) && cmd.kind !== 'help')) return;
    observer.record('shortcut', cmd);
    e.preventDefault();
    if (cmd.kind === 'act') ui.open('act', document.querySelector<HTMLElement>('.dock .act'));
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
    <Scene {view} activities={sceneActivities} {modalOpen} />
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
  {:else if ui.pop?.kind === 'person' && ui.pop.id}
    {#key ui.pop.id}<PersonPop id={ui.pop.id} {view} />{/key}
  {:else if ui.pop?.kind === 'place'}
    <PlacePop {view} />
  {:else if ui.pop?.kind === 'need' && ui.pop.id}
    {#key ui.pop.id}<NeedPop id={ui.pop.id} />{/key}
  {:else if ui.pop?.kind === 'keys'}
    <KeysPop />
  {/if}
  {#if ui.pause}<Pause />{/if}
  <Dialog />
</div>

<style>
  .play {
    height: 100vh;
    height: 100dvh;
    display: flex;
    flex-direction: column;
  }
  .chrome-wrap {
    flex: none;
    display: flex;
    flex-direction: column;
  }
  .stage {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
</style>
