<script lang="ts">
  import ActionButton from './ActionButton.svelte';
  import { fmtDuration, type ActionOption } from '@lifesim/engine';
  import {
    buildActivityRoutineCutscene,
    enterSpot,
    resolveMinigameForOption,
    roomIdForOption,
    roomsOfPlace,
    spotIdForOption,
    startInteractiveActivityWorkout,
  } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import { goToBuildingRoomForGame, locationGateForGame } from '../lib/world/world-controller';
  import { MAX_PINS, pinIdOf } from '../lib/pins';

  // One thing you can do, as a row: its label, a note (where it is, or why not yet), and how long it takes.
  let {
    option,
    label = option.label,
    note = '',
    shortcut,
    timeLabel,
    pinning = true,
  }: { option: ActionOption; label?: string; note?: string; timeLabel?: string; shortcut?: number; pinning?: boolean } = $props();

  const pinId = $derived(pinIdOf(option));
  const pinned = $derived(session.pins.includes(pinId));
  const full = $derived(!pinned && session.pins.length >= MAX_PINS);

  const time = $derived(
    option.totalMinutes
      ? `${fmtDuration(option.totalMinutes)} total`
      : option.minutes > 0
        ? `${option.upTo ? 'up to ' : ''}${fmtDuration(option.minutes)}${option.timeNote ? ' ' + option.timeNote : ''}`
        : (option.timeNote ?? ''),
  );
  const locGate = $derived.by(() => {
    void ui.worldViewMode;
    void session.version;
    return option.enabled && session.game ? locationGateForGame(session.game, option.actionId, ui.worldViewMode) : { allowed: true };
  });
  const allowed = $derived(option.enabled && locGate.allowed);
  const why = $derived(
    !option.enabled && option.reason
      ? option.reason
      : !locGate.allowed && locGate.reason
        ? locGate.targetHint
          ? `${locGate.reason} ${locGate.targetHint}.`
          : locGate.reason
        : note || option.note || '',
  );

  function walkIfNeeded() {
    const g = session.game;
    if (!g) return;
    const place = g.world.places[g.player.location];
    if (!place || roomsOfPlace(place).length < 2) return;
    const targetRoom = roomIdForOption(place, option);
    if (!targetRoom) return;
    const targetSpot = spotIdForOption(place, targetRoom, option);
    session.mutate((game) => {
      goToBuildingRoomForGame(game, targetRoom);
      if (targetSpot) enterSpot(game, place.id, targetRoom, targetSpot);
    });
  }

  const queueFull = $derived(session.taskQueue.items.length >= session.taskQueue.maxItems);

  async function queueAction() {
    if (!allowed || queueFull) return;
    session.enqueueAction({
      key: option.key,
      label,
      actionId: option.actionId,
      ...(option.minutes > 0 ? { meta: fmtDuration(option.minutes) } : {}),
    });
  }

  async function goToTarget() {
    const target = locGate.travelTarget;
    if (!target || !session.game) return;
    if (target.kind === 'room') {
      session.mutate((g) => {
        goToBuildingRoomForGame(g, target.roomId);
      });
      return;
    }
    const res = await session.perform(`core-life.arrive||${target.placeId}`);
    if (!res.ok) ui.open('act', null, { path: ['Go'] });
  }

  async function run() {
    if (!allowed) return;
    walkIfNeeded();
    if (option.actionId === 'core-life.cook') {
      ui.open('kitchen');
      return;
    }
    // Respect global Activity Mode ('interactive' launches WorkoutStage; 'auto' runs base-skill sim; 'ask' opens Training hub)
    const workoutMap: Record<string, 'workout' | 'routine' | 'class' | 'discipline'> = {
      'core-life.workout': 'workout',
      'core-life.run-today-routine': 'routine',
      'core-life.join-live-class': 'class',
      'core-life.self-train': 'discipline',
    };
    const wKind = workoutMap[option.actionId];
    const fitnessMode = session.resolveCategoryActivityMode('fitness');
    if (wKind && fitnessMode !== 'auto') {
      if (fitnessMode === 'ask') {
        ui.open('train');
        return;
      }
      let started = false;
      session.mutate((g) => {
        const res = startInteractiveActivityWorkout(g, g.player.id, { kind: wKind, title: option.label });
        started = res.ok;
      });
      if (started) {
        ui.close();
        ui.openStage({ kind: 'workout' });
        return;
      }
    }
    const mg = resolveMinigameForOption(session.game, option);
    if (mg) {
      const resolved = session.resolveEffectiveMinigame(mg);
      if (resolved.mode === 'cutscene') {
        ui.close();
        await session.perform(option.key);
        if (session.game) {
          const plan = buildActivityRoutineCutscene(session.game, resolved.spec, { optionLabel: label });
          ui.openStage({ kind: 'cutscene', plan, activityId: resolved.spec.id });
        }
        return;
      }
      if (resolved.mode === 'interactive') {
        ui.close();
        ui.openStage({
          kind: 'minigame',
          spec: resolved.spec,
          optionKey: option.key,
          optionLabel: label,
          companionId: option.target,
        });
        return;
      }
    }
    ui.close();
    void session.perform(option.key);
  }
</script>

<div class="row">
  <ActionButton {label} detail={timeLabel ?? time} note={why} {shortcut} disabled={!allowed} title={option.description} select={run} />
  {#if !allowed && option.enabled && locGate.travelTarget}
    <button
      type="button"
      class="go-to"
      data-testid="option-go-to-target"
      onclick={() => void goToTarget()}
      title={`Go to ${locGate.travelTarget.kind === 'room' ? locGate.travelTarget.roomName : locGate.travelTarget.placeName}`}
    >
      Go to {locGate.travelTarget.kind === 'room' ? locGate.travelTarget.roomName : locGate.travelTarget.placeName}
    </button>
  {/if}
  {#if allowed && !shortcut && pinning}
    <button
      type="button"
      class="queue-add"
      data-testid="option-queue-add"
      disabled={queueFull}
      title={queueFull ? 'Task queue is full (6 max)' : `Add ${label} to queue`}
      onclick={() => void queueAction()}
    >
      + Queue
    </button>
    <button
      class="star"
      class:on={pinned}
      aria-pressed={pinned}
      aria-label={pinned ? `Unpin ${label}` : full ? 'Three shortcuts are pinned already' : `Pin ${label} to the top bar`}
      title={pinned ? 'Pinned to the top bar' : full ? 'Three shortcuts are pinned already' : 'Pin to the top bar'}
      onclick={() => session.togglePin(pinId)}
      disabled={full}
    >
      {pinned ? '★' : '☆'}
    </button>
  {/if}
</div>

<style>
  .row {
    flex: 1;
    min-width: 0;
    display: flex;
    gap: 0.4rem;
  }
  .star {
    flex: none;
    width: var(--btn-min-h, 2.2rem);
    min-height: var(--btn-min-h, 2.2rem);
    font-size: 1.05rem;
    border-radius: 9px;
    border: 1px solid var(--line);
    background: transparent;
    color: var(--muted);
  }
  .star.on {
    color: var(--sodium);
  }
  .star:disabled {
    opacity: 0.4;
  }
  .go-to {
    flex: none;
    min-height: var(--btn-min-h, 2.2rem);
    padding: 0 0.65rem;
    font-size: var(--t-xs);
    font-weight: 700;
    border-radius: 9px;
    border: 1px solid color-mix(in srgb, var(--sodium) 55%, var(--line));
    background: color-mix(in srgb, var(--sodium) 14%, var(--raised));
    color: var(--paper);
    cursor: pointer;
    white-space: nowrap;
  }
  .go-to:hover {
    border-color: var(--sodium);
  }
  .queue-add {
    flex: none;
    min-height: var(--btn-min-h, 2.2rem);
    padding: 0 0.5rem;
    font-size: var(--t-xs);
    font-weight: 700;
    border-radius: 9px;
    border: 1px solid var(--line);
    background: transparent;
    color: var(--paper);
    cursor: pointer;
    white-space: nowrap;
  }
  .queue-add:hover:enabled {
    border-color: var(--sodium);
  }
  .queue-add:disabled {
    opacity: 0.4;
    cursor: default;
  }
</style>
