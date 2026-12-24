<script lang="ts">
  import { fmtClock, type RecipeDef } from '@lifesim/engine';
  import {
    applyMinigameOutcome,
    autoFinishGuidedSession,
    completeGuidedExercise,
    completeGuidedSet,
    drinkWater,
    exerciseDef,
    finishGuidedSession,
    fitnessRoutineStateOf,
    mindStateOf,
    placeVenueKind,
    skipGuidedStep,
    type CutscenePlan,
    type MinigameOutcome,
    type MinigameSpec,
  } from '@lifesim/bundled';
  import { foley } from '../lib/foley';
  import { previewBackdrop } from '../lib/hosted-art';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import CutscenePlayerModal from './CutscenePlayerModal.svelte';
  import DishwashSinkGame from './DishwashSinkGame.svelte';
  import KitchenCounterGame, { type CounterIngredient } from './KitchenCounterGame.svelte';
  import UniversalMinigameStage from './UniversalMinigameStage.svelte';
  import WorkoutStage from './WorkoutStage.svelte';

  let stageNotice = $state('');
  let workoutSummary = $state<{ title: string; sets: number; xp: number; minutes: number; earnedFlow?: boolean } | null>(null);
  let minigameSummary = $state<{ title: string; outcome: MinigameOutcome } | null>(null);
  let minigameProgress = $state<{ avgScore: number; roundsDone: number; totalRounds: number }>({ avgScore: 70, roundsDone: 0, totalRounds: 1 });
  let guidedReps = $state(12);
  let guidedSecs = $state(60);
  let guidedWeight = $state(10);
  let lastGuidedKey = $state('');
  let muted = $state(foley.muted);
  const offFoley = foley.subscribe(() => (muted = foley.muted));
  $effect(() => () => offFoley());

  const stage = $derived(ui.stage);

  const hud = $derived.by(() => {
    session.version;
    const g = session.game;
    if (!g) return null;
    const me = g.player;
    const place = g.place(me.location);
    const energy = Math.round(g.stat(me.id, 'need.energy') ?? 70);
    const fun = Math.round(g.stat(me.id, 'need.fun') ?? 65);
    const neuro = mindStateOf(g, me.id);
    const backdrop = session.hidePictures ? null : previewBackdrop(g, place.id);
    return {
      clock: fmtClock(g.world.time),
      placeName: place.name,
      energy,
      fun,
      sensory: Math.round(neuro.sensoryLoad),
      backdropUrl: backdrop?.url ?? null,
    };
  });

  const workoutView = $derived.by(() => {
    session.version;
    const g = session.game;
    if (!g || stage?.kind !== 'workout') return null;
    const me = g.player;
    const rst = fitnessRoutineStateOf(g, me.id);
    const active = rst.activeSession ?? null;
    const curStep = active ? (active.steps[active.stepIndex] ?? null) : null;
    const curDef = curStep ? (exerciseDef(g, curStep.exerciseId) ?? null) : null;
    const nextStep = active ? (active.steps[active.stepIndex + 1] ?? null) : null;
    const nextDef = nextStep ? (exerciseDef(g, nextStep.exerciseId) ?? null) : null;
    const atHome = !!me.homeId && me.location === me.homeId;
    const venue = placeVenueKind(g.world.places[me.location], me.id);
    const pills = active
      ? active.steps.map((s, idx) => ({
          label: exerciseDef(g, s.exerciseId)?.label ?? s.exerciseId,
          sets: s.sets,
          done: idx < active.stepIndex,
          active: idx === active.stepIndex,
        }))
      : [];
    return { active, curStep, curDef, nextDef, atHome, venue, pills };
  });

  const minigameSpec = $derived<MinigameSpec | null>(stage?.kind === 'minigame' ? (stage.spec as MinigameSpec) : null);

  $effect(() => {
    // Reset completion summaries when opening a fresh stage
    stage;
    minigameSummary = null;
    minigameProgress = { avgScore: 70, roundsDone: 0, totalRounds: 1 };
    stageNotice = '';
  });

  $effect(() => {
    const wv = workoutView;
    const key = wv?.active && wv.curStep ? `${wv.active.id}:${wv.active.stepIndex}:${wv.active.setsDoneInStep}` : '';
    if (key && key !== lastGuidedKey && wv?.curStep && wv.curDef) {
      lastGuidedKey = key;
      workoutSummary = null;
      guidedReps = wv.curStep.reps ?? wv.curDef.defaultReps ?? 10;
      guidedSecs = wv.curStep.seconds ?? wv.curDef.defaultSeconds ?? 60;
      guidedWeight = wv.curStep.weightKg ?? wv.curDef.defaultWeightKg ?? 10;
    }
  });

  function colorForIngredient(id: string): { color: string; accent: string } {
    if (/tomato|beef|chili|spices|berries/.test(id)) return { color: '#dc5b4a', accent: '#fca5a5' };
    if (/spinach|basil/.test(id)) return { color: '#45a163', accent: '#86efac' };
    if (/salmon/.test(id)) return { color: '#f0825a', accent: '#fed7aa' };
    if (/egg|cheddar|butter|lemon|honey|corn|tortilla|noodle/.test(id)) return { color: '#eab308', accent: '#fef08a' };
    if (/mushroom|soy|coffee|chocolate/.test(id)) return { color: '#8c6244', accent: '#d6b497' };
    return { color: '#d4a359', accent: '#fde68a' };
  }

  const cookingData = $derived.by(() => {
    if (stage?.kind !== 'cooking' || !session.game) return null;
    const g = session.game;
    const recipe = stage.recipe as RecipeDef;
    const ingredients: CounterIngredient[] = Object.keys(recipe.ingredients).map((id) => ({
      id,
      label: g.content.items.get(id)?.label ?? id,
      ...colorForIngredient(id),
    }));
    return {
      recipe,
      mode: stage.mode,
      sweetHalf: stage.sweetHalf ?? (session.minigameRelaxed ? 22 : 16),
      ingredients,
    };
  });

  function doCompleteStation(formQuality: number, wholeExercise: boolean) {
    const wv = workoutView;
    if (!wv?.curDef || !wv.active) return;
    const title = wv.active.title;
    const d = wv.curDef;
    session.mutate((g) => {
      if (wholeExercise) {
        const r = completeGuidedExercise(g, g.player.id, {
          ...(d.mode === 'reps' ? { reps: guidedReps } : { seconds: guidedSecs }),
          ...(d.supportsWeightKg ? { weightKg: guidedWeight } : {}),
          formQuality,
        });
        stageNotice = r.message;
        if (r.finished) {
          workoutSummary = { title, sets: r.totalSetsCompleted, xp: r.totalXp, minutes: r.totalMinutes, earnedFlow: r.earnedFlow };
        }
      } else {
        const r = completeGuidedSet(g, g.player.id, {
          ...(d.mode === 'reps' ? { reps: guidedReps } : { seconds: guidedSecs }),
          ...(d.supportsWeightKg ? { weightKg: guidedWeight } : {}),
          formQuality,
        });
        stageNotice = r.message;
        if (r.finished) {
          const last = fitnessRoutineStateOf(g, g.player.id).log.at(-1);
          workoutSummary = { title, sets: last?.setsCompleted ?? 1, xp: last?.xpTotal ?? 0, minutes: last?.minutes ?? 0 };
        }
      }
    });
  }

  function doQuickFinishWorkout() {
    const title = workoutView?.active?.title ?? 'Workout';
    session.mutate((g) => {
      const r = autoFinishGuidedSession(g, g.player.id);
      stageNotice = r.message;
      if (r.ok && r.setsCompleted > 0) {
        workoutSummary = { title, sets: r.setsCompleted, xp: r.xpGained, minutes: r.minutes };
      } else {
        ui.closeStage();
      }
    });
  }

  async function finishUniversalMinigame(score: number, autoCompleted: boolean, partialRatio = 0) {
    const s = stage;
    const spec = minigameSpec;
    if (!s || s.kind !== 'minigame' || !spec) return;
    if (s.optionKey) {
      await session.perform(s.optionKey);
    }
    let outcome: MinigameOutcome | null = null;
    session.mutate((g) => {
      outcome = applyMinigameOutcome(g, g.player.id, spec, score, autoCompleted, partialRatio);
    });
    s.onComplete?.(score, autoCompleted);
    if (autoCompleted && partialRatio <= 0) {
      ui.closeStage();
    } else if (outcome) {
      minigameSummary = { title: s.optionLabel || spec.title, outcome };
    } else {
      ui.closeStage();
    }
  }

  function handleTopAutoComplete() {
    if (!stage) return;
    if (stage.kind === 'workout') {
      doQuickFinishWorkout();
    } else if (stage.kind === 'cooking') {
      const cb = stage.onSkipAuto;
      ui.closeStage();
      cb?.();
    } else if (stage.kind === 'dishwash') {
      const cb = stage.onQuickWash;
      ui.closeStage();
      cb?.();
    } else if (stage.kind === 'minigame') {
      const partial = minigameProgress.totalRounds > 0 ? minigameProgress.roundsDone / minigameProgress.totalRounds : 0;
      void finishUniversalMinigame(minigameProgress.avgScore, true, partial);
    }
  }

  function handleAlwaysAuto() {
    if (!minigameSpec) return;
    session.setMinigameActivityOverride(minigameSpec.id, { mode: 'auto' });
    const partial = minigameProgress.totalRounds > 0 ? minigameProgress.roundsDone / minigameProgress.totalRounds : 0;
    void finishUniversalMinigame(minigameProgress.avgScore, true, partial);
  }

  function doSkipStep() {
    session.mutate((g) => {
      const r = skipGuidedStep(g, g.player.id);
      stageNotice = r.message;
      if (r.finished) ui.closeStage();
    });
  }

  function doFinishEarly() {
    session.mutate((g) => {
      const r = finishGuidedSession(g, g.player.id);
      stageNotice = r.message;
      ui.closeStage();
    });
  }

  function doSipWater() {
    session.mutate((g) => {
      const r = drinkWater(g, g.player.id);
      stageNotice = r.message;
    });
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && ui.stage) {
      e.preventDefault();
      ui.closeStage();
    }
  }

  const fmtSec = (s: number) => (s >= 60 ? `${Math.floor(s / 60)}m${s % 60 ? ` ${s % 60}s` : ''}` : `${s}s`);
  const showAutoBtn = $derived(
    !!stage && !(stage.kind === 'workout' && workoutSummary && !workoutView?.active) && !(stage.kind === 'minigame' && minigameSummary),
  );
</script>

<svelte:window onkeydown={onKey} />

{#if stage?.kind === 'cutscene'}
  <CutscenePlayerModal
    initialPlan={stage.plan as CutscenePlan}
    onClose={() => ui.closeStage()}
    onSwitchInstant={stage.activityId
      ? () => {
          session.setMinigameActivityOverride(stage.activityId!, { mode: 'auto' });
          ui.closeStage();
        }
      : undefined}
  />
{:else if stage}
  <div
    class="theater-stage"
    class:in-world={ui.stageInWorld}
    class:docked={ui.stageInWorld && !ui.narrow}
    role="dialog"
    aria-modal={ui.stageInWorld ? undefined : 'true'}
    aria-label="Interactive activity stage"
  >
    {#if hud?.backdropUrl}
      <div class="theater-bg" style:background-image={`url("${hud.backdropUrl}")`} aria-hidden="true"></div>
    {/if}
    <div class="theater-vignette" aria-hidden="true"></div>

    <!-- Slim Full-Screen Top Theater HUD Bar -->
    <header class="theater-hud">
      <div class="hud-left">
        <span class="stage-eyebrow">
          {#if stage.kind === 'workout'}
            Live Workout Stage · Active Set-by-Set Workout
          {:else if stage.kind === 'cooking'}
            Live Kitchen Counter
          {:else if stage.kind === 'dishwash'}
            Live Dishwashing Sink
          {:else}
            {minigameSpec?.category ? `${minigameSpec.category.toUpperCase()} STAGE` : 'Interactive Stage'}
          {/if}
        </span>
        <h2>
          {#if stage.kind === 'workout'}
            {workoutView?.active ? `${workoutView.active.title}: ${workoutView.curDef?.label ?? ''}` : (workoutSummary?.title ?? 'Workout')}
          {:else if stage.kind === 'cooking'}
            {cookingData?.recipe.label ?? 'Cooking'}
          {:else if stage.kind === 'dishwash'}
            Washing {stage.dirtyCount} Dish{stage.dirtyCount === 1 ? '' : 'es'}
          {:else}
            {stage.optionLabel || minigameSpec?.title || 'Activity'}
          {/if}
        </h2>
      </div>

      {#if hud}
        <div class="hud-vitals" aria-label="Character status">
          <span class="hud-pill clock">{hud.clock}</span>
          <span class="hud-pill">⚡ {hud.energy}%</span>
          <span class="hud-pill">✦ Mood {hud.fun}%</span>
          {#if hud.sensory >= 45}
            <span class="hud-pill warn">🎧 Sensory {hud.sensory}%</span>
          {/if}
        </div>
      {/if}

      <div class="hud-actions">
        <button
          type="button"
          class="hud-btn icon-only"
          title={muted ? 'Unmute minigame audio' : 'Mute minigame audio'}
          aria-label={muted ? 'Unmute minigame audio' : 'Mute minigame audio'}
          onclick={() => foley.toggleMute()}
        >
          {muted ? '🔇' : '🔊'}
        </button>
        {#if showAutoBtn}
          <button type="button" class="hud-btn auto-btn" onclick={handleTopAutoComplete}>
            {stage.kind === 'minigame' && minigameProgress.roundsDone > 0 ? 'Auto-Finish Rest (Keep Bonus)' : 'Auto-Complete'}
          </button>
        {/if}
        <button type="button" class="hud-btn exit-btn" onclick={() => ui.closeStage()}>
          {stage.kind === 'workout' && workoutView?.active ? 'Minimize' : 'Exit'}
        </button>
      </div>
    </header>

    {#if stageNotice}
      <p class="stage-notice" role="status">{stageNotice}</p>
    {/if}

    <main class="theater-body">
      <div class="theater-inner">
        {#if stage.kind === 'workout'}
          {#if workoutSummary && !workoutView?.active}
            <section class="stage-done" aria-label="Workout session summary">
              <div class="done-badge">✦ Session Complete{workoutSummary.earnedFlow ? ' · Flow State!' : ''}</div>
              <h3>{workoutSummary.title}</h3>
              <p class="done-stats">
                <strong>{workoutSummary.sets}</strong> sets logged · <strong>{workoutSummary.minutes}m</strong> ·
                <strong>+{workoutSummary.xp} XP</strong>
              </p>
              <div class="done-actions">
                <button
                  type="button"
                  class="stage-btn primary"
                  onclick={() => {
                    workoutSummary = null;
                    ui.closeStage();
                  }}
                >
                  Done · Back to Scene
                </button>
              </div>
            </section>
          {:else if workoutView?.active && workoutView.curStep && workoutView.curDef}
            <WorkoutStage
              exercise={workoutView.curDef}
              setIndex={workoutView.active.setsDoneInStep}
              totalSets={workoutView.curStep.sets}
              sessionSteps={workoutView.pills}
              nextExerciseLabel={workoutView.nextDef?.label ?? null}
              autoEngage
              onCompleteWithForm={doCompleteStation}
              onQuickFinishRemaining={doQuickFinishWorkout}
            />

            <div class="stage-sub-controls">
              <div class="stage-steppers">
                {#if workoutView.curDef.mode === 'reps'}
                  <span class="st-pill">
                    Reps:
                    <button type="button" onclick={() => (guidedReps = Math.max(1, guidedReps - 2))} aria-label="Decrease reps">−</button>
                    <strong>{guidedReps}</strong>
                    <button type="button" onclick={() => (guidedReps = Math.min(100, guidedReps + 2))} aria-label="Increase reps">+</button>
                  </span>
                {:else}
                  <span class="st-pill">
                    Duration:
                    <button type="button" onclick={() => (guidedSecs = Math.max(15, guidedSecs - 15))} aria-label="Decrease duration">−</button>
                    <strong>{fmtSec(guidedSecs)}</strong>
                    <button type="button" onclick={() => (guidedSecs = Math.min(900, guidedSecs + 15))} aria-label="Increase duration">+</button>
                  </span>
                {/if}
                {#if workoutView.curDef.supportsWeightKg}
                  <span class="st-pill">
                    Weight:
                    <button type="button" onclick={() => (guidedWeight = Math.max(2, guidedWeight - 2))} aria-label="Decrease weight">−</button>
                    <strong>{guidedWeight} kg</strong>
                    <button type="button" onclick={() => (guidedWeight = Math.min(200, guidedWeight + 2))} aria-label="Increase weight">+</button>
                  </span>
                {/if}
              </div>

              <div class="stage-quick-row">
                <button type="button" class="stage-btn" onclick={() => doCompleteStation(82, false)}>
                  Complete Set {workoutView.active.setsDoneInStep + 1} (Quick)
                </button>
                {#if workoutView.atHome}
                  <button type="button" class="stage-btn" onclick={doSipWater}>Sip Water</button>
                {/if}
                <button type="button" class="stage-btn" onclick={doSkipStep}>Skip Move</button>
                <button type="button" class="stage-btn" onclick={doFinishEarly}>Finish &amp; Save</button>
              </div>
            </div>
          {:else}
            <div class="stage-done">
              <p>No active workout session.</p>
              <button type="button" class="stage-btn primary" onclick={() => ui.closeStage()}>Back to Scene</button>
            </div>
          {/if}
        {:else if stage.kind === 'cooking' && cookingData}
          <KitchenCounterGame
            recipe={cookingData.recipe}
            ingredients={cookingData.ingredients}
            sweetHalf={cookingData.sweetHalf}
            inStage
            onFinish={(score, garnishLabel) => {
              const cb = stage.onFinish;
              ui.closeStage();
              cb?.(score, garnishLabel);
            }}
            onSkipAuto={() => {
              const cb = stage.onSkipAuto;
              ui.closeStage();
              cb?.();
            }}
            onCancel={() => ui.closeStage()}
          />
        {:else if stage.kind === 'dishwash'}
          <DishwashSinkGame
            dirtyCount={stage.dirtyCount}
            hasDishwasher={stage.hasDishwasher}
            inStage
            onScrubComplete={() => {
              const cb = stage.onScrubComplete;
              ui.closeStage();
              cb?.();
            }}
            onQuickWash={() => {
              const cb = stage.onQuickWash;
              ui.closeStage();
              cb?.();
            }}
          />
        {:else if stage.kind === 'minigame' && minigameSpec}
          {#if minigameSummary}
            <section class="stage-done" aria-label="Activity complete summary">
              <div class="done-badge">
                ✦ {minigameSummary.outcome.grade} ({minigameSummary.outcome.score}/100){minigameSummary.outcome.earnedFlow ? ' · Flow State!' : ''}
              </div>
              <h3>{minigameSummary.title}</h3>
              <p class="done-stats">{minigameSummary.outcome.summary}</p>
              <div class="done-actions">
                <button
                  type="button"
                  class="stage-btn primary"
                  onclick={() => {
                    minigameSummary = null;
                    ui.closeStage();
                  }}
                >
                  Done · Back to Scene
                </button>
              </div>
            </section>
          {:else}
            <UniversalMinigameStage
              spec={minigameSpec}
              optionLabel={stage.optionLabel}
              companionId={stage.companionId}
              onFinish={(score) => void finishUniversalMinigame(score, false, 1)}
              onProgress={(avgScore, roundsDone, totalRounds) => {
                minigameProgress = { avgScore, roundsDone, totalRounds };
              }}
              onSkipRest={(avgScore, partialRatio) => void finishUniversalMinigame(avgScore, true, partialRatio)}
              onAlwaysAuto={handleAlwaysAuto}
            />
          {/if}
        {/if}
      </div>
    </main>
  </div>
{/if}

<style>
  .theater-stage {
    position: fixed;
    inset: 0;
    z-index: var(--z-stage);
    display: flex;
    flex-direction: column;
    background: var(--stage-bg);
    color: var(--paper);
    overflow: hidden;
  }
  /* Playing in the world: a panel along the bottom, with the world and the player's own body above it. */
  .theater-stage.in-world {
    inset: auto auto calc(0.75rem + env(safe-area-inset-bottom, 0px)) 50%;
    transform: translateX(-50%);
    width: min(36rem, calc(100vw - 1rem));
    max-height: 48dvh;
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    background: color-mix(in srgb, var(--stage-bg) 93%, transparent);
    box-shadow: var(--shadow-modal);
  }
  .theater-stage.in-world.docked {
    inset: auto 0.75rem 0.75rem auto;
    transform: none;
    width: min(22rem, 44vw);
    max-height: min(34rem, calc(100dvh - 8rem));
  }
  .in-world .theater-bg,
  .in-world .theater-vignette,
  .in-world .stage-eyebrow,
  .in-world .hud-vitals {
    display: none;
  }
  .in-world .theater-hud {
    padding: 0.4rem 0.7rem;
    background: none;
    backdrop-filter: none;
  }
  .in-world .theater-hud h2 {
    font-size: 0.9rem;
    white-space: normal;
    line-height: 1.2;
  }
  .in-world .theater-body {
    padding: 0.55rem 0.7rem 0.7rem;
  }
  .in-world .theater-inner {
    padding: 0;
    border: 0;
    background: none;
    box-shadow: none;
    backdrop-filter: none;
  }
  .in-world .hud-btn,
  .in-world .stage-btn {
    padding: 0.3rem 0.6rem;
    font-size: 0.75rem;
  }
  .in-world .stage-sub-controls {
    font-size: var(--t-xs);
    gap: 0.35rem;
  }
  .in-world .stage-notice {
    margin: 0;
    padding: 0.25rem 0.7rem;
    font-size: var(--t-xs);
  }
  .theater-bg {
    position: absolute;
    inset: -24px;
    background-size: cover;
    background-position: center;
    filter: blur(22px) brightness(0.32) saturate(1.1);
    pointer-events: none;
  }
  .theater-vignette {
    position: absolute;
    inset: 0;
    background: radial-gradient(circle at 50% 25%, rgba(15, 23, 42, 0.35), rgba(6, 9, 17, 0.92));
    pointer-events: none;
  }
  .theater-hud {
    position: relative;
    z-index: 2;
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.65rem 1.25rem;
    background: rgba(10, 15, 28, 0.82);
    border-bottom: 1px solid rgba(255, 255, 255, 0.12);
    backdrop-filter: blur(12px);
  }
  .hud-left {
    display: flex;
    flex-direction: column;
    gap: 0.08rem;
    min-width: 0;
  }
  .stage-eyebrow {
    font-size: 0.68rem;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--sodium);
  }
  .theater-hud h2 {
    margin: 0;
    font-size: 1.06rem;
    color: var(--paper);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .hud-vitals {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex-wrap: wrap;
  }
  .hud-pill {
    font-size: 0.76rem;
    font-weight: 700;
    padding: 0.2rem 0.6rem;
    border-radius: 999px;
    background: var(--raised);
    border: 1px solid var(--line);
    color: var(--paper);
    font-variant-numeric: tabular-nums;
  }
  .hud-pill.clock {
    color: var(--sodium);
  }
  .hud-pill.warn {
    border-color: color-mix(in srgb, var(--warn) 60%, transparent);
    color: var(--warn);
  }
  .hud-actions {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex: none;
  }
  .hud-btn {
    min-height: 2.2rem;
    padding: 0.25rem 0.78rem;
    border-radius: 9px;
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    font-size: 0.8rem;
    font-weight: 700;
    cursor: pointer;
    white-space: nowrap;
  }
  .hud-btn.icon-only {
    padding: 0.25rem 0.55rem;
  }
  .hud-btn.auto-btn {
    border-color: color-mix(in srgb, var(--sodium) 55%, transparent);
    background: var(--sodium-dim);
    color: var(--sodium);
  }
  .hud-btn.auto-btn:hover {
    background: color-mix(in srgb, var(--sodium) 26%, transparent);
  }
  .hud-btn:hover {
    background: var(--panel-elevated);
  }
  .stage-notice {
    position: relative;
    z-index: 2;
    margin: 0.55rem auto 0;
    width: min(920px, calc(100% - 2rem));
    font-size: 0.82rem;
    color: var(--good);
    padding: 0.35rem 0.7rem;
    border-radius: 8px;
    background: color-mix(in srgb, var(--good) 12%, transparent);
    border: 1px solid color-mix(in srgb, var(--good) 36%, transparent);
  }
  .theater-body {
    position: relative;
    z-index: 2;
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1rem 1.25rem 1.5rem;
  }
  .theater-inner {
    width: min(1080px, 100%);
    margin: auto;
    padding: 1.05rem 1.2rem;
    border-radius: 18px;
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: rgba(14, 20, 34, 0.84);
    box-shadow: 0 24px 68px rgba(0, 0, 0, 0.55);
    backdrop-filter: blur(10px);
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }
  .stage-sub-controls {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    padding-top: 0.35rem;
    border-top: 1px solid rgba(255, 255, 255, 0.08);
  }
  .stage-steppers,
  .stage-quick-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
  }
  .st-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    font-size: 0.76rem;
    color: var(--muted);
    padding: 0.2rem 0.45rem;
    border-radius: 8px;
    border: 1px solid var(--line);
    background: var(--sunken);
  }
  .st-pill button {
    min-width: 26px;
    min-height: 26px;
    border-radius: 6px;
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    font-weight: 800;
    cursor: pointer;
  }
  .stage-btn {
    min-height: 36px;
    padding: 0.35rem 0.85rem;
    border-radius: 9px;
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    font-size: 0.82rem;
    font-weight: 700;
    cursor: pointer;
  }
  .stage-btn.primary {
    border-color: var(--good);
    background: color-mix(in srgb, var(--good) 22%, var(--raised));
    color: var(--paper);
  }
  .stage-done {
    text-align: center;
    padding: 2rem 1rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.65rem;
  }
  .done-badge {
    font-size: 0.84rem;
    font-weight: 800;
    color: var(--good);
    padding: 0.26rem 0.8rem;
    border-radius: 999px;
    border: 1px solid color-mix(in srgb, var(--good) 50%, transparent);
    background: color-mix(in srgb, var(--good) 14%, transparent);
  }
  .stage-done h3 {
    margin: 0;
    font-size: 1.35rem;
    color: var(--paper);
  }
  .done-stats {
    margin: 0;
    font-size: 0.95rem;
    color: var(--muted);
  }
  .done-actions {
    margin-top: 0.45rem;
  }
  @media (max-width: 760px) {
    .theater-hud {
      flex-wrap: wrap;
      padding: 0.5rem 0.7rem;
      gap: 0.45rem;
    }
    .hud-vitals {
      display: none;
    }
    .theater-body {
      padding: 0.5rem;
      align-items: flex-start;
    }
    .theater-inner {
      padding: 0.75rem 0.7rem;
      border-radius: 14px;
    }
  }
</style>
