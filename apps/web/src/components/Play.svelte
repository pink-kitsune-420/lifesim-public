<script lang="ts">
  import { worldTalk } from '../lib/world/world-talk';
  import { observer } from '../lib/observer.svelte';
  import { onMount } from 'svelte';
  import { SLOTS } from '@lifesim/engine';
  import { actionView } from '../lib/shortcuts';
  import { workspace } from '../lib/workspace.svelte';
  import { boutOf, tenseHere, isDead } from '@lifesim/bundled';
  import { commandFor } from '../lib/keys';
  import { isWalkableWorldMode, ui } from '../lib/ui.svelte';
  import KeysPop from './KeysPop.svelte';
  import { artTick } from '../lib/art-queue';
  import { cutscenePregenTick } from '../lib/cutscene-pregen';
  import { session } from '../lib/session.svelte';
  import { worldMultiplayer } from '../lib/world/multiplayer-client';
  import { fmtDuration } from '@lifesim/engine';
  import ActivityPop from './ActivityPop.svelte';
  import ActivityStageModal from './ActivityStageModal.svelte';
  import ActPop from './ActPop.svelte';
  import Dialog from './Dialog.svelte';
  import Dock from './Dock.svelte';
  import GameLauncherPop from './GameLauncherPop.svelte';
  import HouseBoard from './HouseBoard.svelte';
  import LayoutPop from './LayoutPop.svelte';
  import LifeEnded from './LifeEnded.svelte';
  import NeedPop from './NeedPop.svelte';
  import Pause from './Pause.svelte';
  import PersonPop from './PersonPop.svelte';
  import PlacePop from './PlacePop.svelte';
  import PlayGuideBar from './PlayGuideBar.svelte';
  import Pop from './Pop.svelte';
  import Scene from './Scene.svelte';
  import StatePop from './StatePop.svelte';
  import Stats from './Stats.svelte';
  import StorefrontPop from './StorefrontPop.svelte';
  import CookingPop from './CookingPop.svelte';
  import StoragePop from './StoragePop.svelte';
  import HealthPop from './HealthPop.svelte';
  import PocketDeviceOverlay from './PocketDeviceOverlay.svelte';
  import TrainPop from './TrainPop.svelte';
  import TopBar from './TopBar.svelte';
  import MultiplayerModal from './MultiplayerModal.svelte';

  // The play screen (M14, mockup version 2): one column at every width. A top bar, the scene, and an action bar;
  // small panels open where you click, and everything else is on the pause screen.

  const view = $derived.by(() => {
    session.version;
    return actionView(session.game!, session.pins, workspace.activities, {
      includePins: session.pinPlacement === 'dock' || ui.slimBar,
      needSamples: session.needSamples,
    });
  });
  const dock = $derived(view.shortcuts.slice(0, workspace.shortcutCount));
  let visibleDockCount = $state(6);
  const ended = $derived.by(() => {
    session.version;
    return !!session.game && isDead(session.game.player);
  });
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
  /** Talking where you stand, with the world around you: nothing is covered, but time waits as in any conversation. */
  const talkingHere = $derived(!!worldTalk(dialogPanels, ui.worldViewMode));
  const savingHere = $derived(isWalkableWorldMode(ui.worldViewMode) && !dialogPanels.length && !session.dialogSaveFailed);
  const modalOpen = $derived(
    !!ui.pop || !!ui.pause || ui.deviceOpen || !!ui.stage || ui.multiplayerOpen || (dialogOpen && !dialogCardOnly && !talkingHere && !savingHere),
  );
  let mpTick = $state(0);
  $effect(() => worldMultiplayer.onChange(() => mpTick++));
  const mpSkip = $derived.by(() => {
    mpTick;
    return {
      connected: worldMultiplayer.connected,
      fastForwardActive: worldMultiplayer.fastForwardActive,
      skipStatus: worldMultiplayer.skipStatus,
    };
  });
  onMount(() => {
    const offHistory = ui.bindHistory();
    let lastTick = performance.now();
    const clockTimer = setInterval(() => {
      const now = performance.now();
      const dt = Math.min(1, Math.max(0.05, (now - lastTick) / 1000));
      lastTick = now;
      if (modalOpen || talkingHere) return;
      session.stepWorldClock(dt);
    }, 200);
    // Walking about isn't an action, so save where you got to when the page goes away.
    const onHide = () => {
      if (document.hidden) void session.save();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      clearInterval(clockTimer);
      offHistory();
    };
  });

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
    if (
      isWalkableWorldMode(ui.worldViewMode) &&
      !modalOpen &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE'].includes(e.code) ||
        (e.code === 'KeyF' && boutOf(session.game.world)) ||
        // In a fight, or on the way to one, the numbers are spells and choices.
        (/^[1-9]$/.test(e.key) && (boutOf(session.game.world) || tenseHere(session.game))))
    ) {
      return;
    }
    const g = session.game;
    const dialog = g.panels(SLOTS.dialog, { viewer: g.world.playerId });
    const card = dialog.length > 0 && dialog.every((p) => p.card);
    const cmd = commandFor(
      e,
      { pop: !!ui.pop || !!ui.stage, pause: !!ui.pause || ui.deviceOpen, card, talk: dialog.length > 0 && !card },
      Math.max(1, visibleDockCount),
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
  {#if session.timedActivity || (mpSkip.connected && (mpSkip.fastForwardActive || mpSkip.skipStatus.skippableCount > 0))}
    <div class="clock-banner" data-testid="world-clock-banner">
      {#if session.timedActivity}
        {@const ta = session.timedActivity}
        {@const pct = ta.totalMinutes > 0 ? Math.min(100, Math.round((ta.elapsedMinutes / ta.totalMinutes) * 100)) : 0}
        <div class="ta-row">
          <span class="ta-badge">{ta.kind === 'sleeping' ? 'Sleeping' : ta.kind === 'auto-working' ? 'Working' : 'In Progress'}</span>
          <strong>{ta.label}</strong>
          <span class="ta-rem">{fmtDuration(ta.remainingMinutes)} left</span>
          <div class="ta-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <div class="ta-fill" style:width="{pct}%"></div>
          </div>
          <button type="button" class="ta-cancel" onclick={() => session.cancelTimedActivity()} data-testid="timed-activity-cancel"> Cancel </button>
        </div>
      {/if}
      {#if mpSkip.connected && (mpSkip.fastForwardActive || mpSkip.skipStatus.skippableCount > 0)}
        <div class="skip-row" data-testid="mp-consensus-banner">
          <span class="skip-badge" class:ff={mpSkip.fastForwardActive}>
            {mpSkip.fastForwardActive
              ? session.shared
                ? 'Everyone is busy: time speeds up'
                : 'Consensus Auto-Skip Active (~1 hr/sec)'
              : session.shared
                ? `Time speeds up when everyone is busy: ${mpSkip.skipStatus.skippableCount} of ${mpSkip.skipStatus.required}`
                : `Skip Consensus ${mpSkip.skipStatus.skippableCount}/${mpSkip.skipStatus.required}`}
          </span>
          {#each mpSkip.skipStatus.peers as peer (peer.id)}
            <span class="skip-peer" class:ready={peer.state === 'sleeping' || peer.state === 'auto-working' || peer.readyToSkip}>
              {peer.name}: {peer.state !== 'idle'
                ? (session.shared && peer.label) || peer.state
                : peer.readyToSkip
                  ? 'ready'
                  : peer.afk
                    ? 'afk'
                    : 'active'}
            </span>
          {/each}
        </div>
      {/if}
    </div>
  {/if}
  <div class="chrome-wrap" inert={modalOpen} aria-hidden={modalOpen ? 'true' : undefined}>
    <PlayGuideBar />
  </div>
  <main class="stage">
    <Scene {view} activities={sceneActivities} {dockOptionKeys} {modalOpen} />
  </main>
  {#if ui.worldViewMode === 'text'}
    <div class="chrome-wrap" inert={modalOpen} aria-hidden={modalOpen ? 'true' : undefined}>
      <Dock shortcuts={dock} {view} bind:visibleCount={visibleDockCount} />
    </div>
  {/if}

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
  {:else if ui.pop?.kind === 'stats'}
    <Pop title="Needs & Vitals"><Stats showStates showVitals /></Pop>
  {:else if ui.pop?.kind === 'house'}
    <HouseBoard />
  {:else if ui.pop?.kind === 'layout'}
    <LayoutPop />
  {/if}
  {#if ui.pause}<Pause />{/if}
  {#if ui.deviceOpen}<PocketDeviceOverlay />{/if}
  {#if ui.stage}<ActivityStageModal />{/if}
  {#if ui.multiplayerOpen}<MultiplayerModal onclose={() => ui.closeMultiplayer()} />{/if}
  <Dialog />
  {#if ended}<LifeEnded />{/if}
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
  .clock-banner {
    flex: none;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.45rem 0.9rem;
    padding: 0.32rem 1rem;
    background: rgba(15, 23, 42, 0.9);
    color: #f8fafc;
    border-bottom: 1px solid rgba(148, 163, 184, 0.25);
    font-size: 0.78rem;
  }
  .ta-row,
  .skip-row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .ta-badge,
  .skip-badge {
    padding: 0.12rem 0.45rem;
    border-radius: 999px;
    background: rgba(56, 189, 248, 0.22);
    border: 1px solid rgba(56, 189, 248, 0.5);
    font-weight: 700;
    font-size: 0.7rem;
  }
  .skip-badge.ff {
    background: #fbbf24;
    color: #0f172a;
    border-color: #fbbf24;
  }
  .ta-rem {
    opacity: 0.84;
    font-variant-numeric: tabular-nums;
  }
  .ta-bar {
    width: 110px;
    height: 7px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.16);
    overflow: hidden;
  }
  .ta-fill {
    height: 100%;
    background: var(--sodium);
    transition: width 0.2s linear;
  }
  .ta-cancel {
    border: 1px solid rgba(255, 255, 255, 0.25);
    border-radius: 6px;
    background: rgba(239, 68, 68, 0.2);
    color: #fecaca;
    padding: 0.15rem 0.5rem;
    font-size: 0.72rem;
    cursor: pointer;
  }
  .skip-peer {
    padding: 0.1rem 0.42rem;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.08);
    font-size: 0.7rem;
  }
  .skip-peer.ready {
    background: rgba(34, 197, 94, 0.22);
    border: 1px solid rgba(34, 197, 94, 0.45);
  }
</style>
