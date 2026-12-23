<script lang="ts">
  import { money, WEEKDAYS_SHORT, weekdayOf } from '@lifesim/engine';
  import {
    ALL_FITNESS_GEAR_LABELS,
    HOME_FITNESS_EQUIPMENT_IDS,
    MUSCLE_GROUP_LABELS,
    PORTABLE_FITNESS_GEAR,
    activeBodySchemaOf,
    autoFinishGuidedSession,
    availableEquipmentOf,
    bodyZoneDef,
    checkExerciseAvailability,
    completeGuidedExercise,
    completeGuidedSet,
    deleteRoutine,
    drinkWater,
    duplicateRoutine,
    estimateRoutine,
    exerciseDef,
    exerciseRegistry,
    exerciseTargetZones,
    finishGuidedSession,
    fitnessRoutineStateOf,
    mapTagsToSchemaZones,
    performExerciseSets,
    progressiveOverloadHint,
    runFullRoutine,
    saveRoutine,
    skipGuidedStep,
    startGuidedSession,
    stepMinutes,
    todaysScheduledRoutines,
    type BodyZoneId,
    type ExerciseDef,
    type FitnessRoutine,
    type RoutineStep,
  } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import BodyMap from './BodyMap.svelte';
  import ExerciseTreeExplorer from './ExerciseTreeExplorer.svelte';
  import WorkoutStage from './WorkoutStage.svelte';

  let { mode = 'routines', onStatus }: { mode?: 'routines' | 'quick' | 'gear'; onStatus?: (msg: string) => void } = $props();

  let editing = $state<FitnessRoutine | null>(null);
  let workoutView = $state<'trees' | 'browse'>('trees');
  let exSearch = $state('');
  let exFilter = $state<'all' | 'ready' | 'cardio' | 'strength' | 'calisthenics' | 'mobility' | 'martial'>('all');
  let bodyZone = $state<BodyZoneId | null>(null);
  let queueIds = $state<string[]>([]);
  let adjustOpenFor = $state<string | null>(null);
  let lastSessionSummary = $state<{
    title: string;
    sets: number;
    xp: number;
    minutes: number;
    earnedFlow?: boolean;
    message: string;
  } | null>(null);

  function handleSelectBodyZone(z: BodyZoneId | null) {
    bodyZone = z;
    if (z) workoutView = 'browse';
  }

  // Local step overrides for Guided Session live tweaking & Quick Exercises
  let guidedReps = $state<number>(12);
  let guidedSecs = $state<number>(60);
  let guidedWeight = $state<number>(10);
  let lastGuidedKey = $state<string>('');
  let quickCfg = $state<Record<string, { sets: number; reps: number; seconds: number; weightKg: number }>>({});

  function emitNote(msg: string) {
    onStatus?.(msg);
  }

  const view = $derived.by(() => {
    session.version;
    const g = session.game!;
    const me = g.player;
    const rst = fitnessRoutineStateOf(g, me.id);
    const allEx = exerciseRegistry(g);
    const eq = availableEquipmentOf(g, me.id);
    const todayWd = weekdayOf(g.world.time);
    const todayIds = new Set(todaysScheduledRoutines(g, me.id).map((r) => r.id));
    const atHome = !!me.homeId && me.location === me.homeId;
    const gearShop = Object.values(g.world.places).find((p) => p.tags.includes('shop:gear'))?.name ?? 'the gear shop';
    const furnShop = Object.values(g.world.places).find((p) => p.tags.includes('shop:furniture'))?.name ?? 'the furniture shop';

    const routineCards = rst.routines
      .map((r) => ({
        routine: r,
        est: estimateRoutine(g, me.id, r),
        isToday: todayIds.has(r.id),
      }))
      .sort((a, b) => Number(b.isToday) - Number(a.isToday));

    const activeSchema = activeBodySchemaOf(g, me.id);
    const exCards = allEx.map((def) => {
      const baseTargets = exerciseTargetZones(def);
      const targets =
        activeSchema.id === 'human' ? baseTargets : mapTagsToSchemaZones(activeSchema, [...baseTargets.primary, ...baseTargets.secondary]);
      return {
        def,
        avail: checkExerciseAvailability(g, me.id, def),
        pr: rst.records[def.id] ?? null,
        targets,
        overload: progressiveOverloadHint(g, me.id, def),
      };
    });

    const active = rst.activeSession ?? null;
    const curStep = active ? (active.steps[active.stepIndex] ?? null) : null;
    const curDef = curStep ? (exerciseDef(g, curStep.exerciseId) ?? null) : null;
    const nextStep = active ? (active.steps[active.stepIndex + 1] ?? null) : null;
    const nextDef = nextStep ? (exerciseDef(g, nextStep.exerciseId) ?? null) : null;
    const sessionStepPills = active
      ? active.steps.map((s, idx) => ({
          label: exerciseDef(g, s.exerciseId)?.label ?? s.exerciseId,
          sets: s.sets,
          done: idx < active.stepIndex,
          active: idx === active.stepIndex,
        }))
      : [];

    return {
      rst,
      routineCards,
      exCards,
      eq,
      todayWd,
      atHome,
      gearShop,
      furnShop,
      active,
      curStep,
      curDef,
      nextDef,
      sessionStepPills,
      log: [...rst.log].reverse(),
      prList: Object.values(rst.records)
        .map((pr) => ({ pr, def: exerciseDef(g, pr.exerciseId) }))
        .filter((x) => !!x.def)
        .sort((a, b) => b.pr.totalSets - a.pr.totalSets),
    };
  });

  // Sync guided step live controls whenever the current guided step changes
  $effect(() => {
    const a = view.active;
    const s = view.curStep;
    const d = view.curDef;
    const key = a && s ? `${a.id}:${a.stepIndex}:${a.setsDoneInStep}` : '';
    if (key && key !== lastGuidedKey && s && d) {
      lastGuidedKey = key;
      guidedReps = s.reps ?? d.defaultReps ?? 10;
      guidedSecs = s.seconds ?? d.defaultSeconds ?? 60;
      guidedWeight = s.weightKg ?? d.defaultWeightKg ?? 10;
    }
  });

  const filteredQuickEx = $derived.by(() => {
    const q = exSearch.trim().toLowerCase();
    return view.exCards
      .filter(({ def, avail, targets }) => {
        if (exFilter === 'ready' && !avail.canDo) return false;
        if (exFilter === 'martial' && !['boxing', 'muay-thai', 'bjj', 'karate', 'judo', 'taekwondo'].includes(def.disciplineId)) return false;
        if (['cardio', 'strength', 'calisthenics', 'mobility'].includes(exFilter) && def.disciplineId !== exFilter) return false;
        if (bodyZone && !targets.primary.includes(bodyZone) && !targets.secondary.includes(bodyZone)) return false;
        if (q) {
          const hay =
            `${def.label} ${def.summary} ${def.muscleGroups.join(' ')} ${targets.primary.join(' ')} ${targets.secondary.join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (bodyZone) {
          const aPri = Number(a.targets.primary.includes(bodyZone));
          const bPri = Number(b.targets.primary.includes(bodyZone));
          if (bPri !== aPri) return bPri - aPri;
        }
        return Number(b.avail.canDo) - Number(a.avail.canDo) || a.def.label.localeCompare(b.def.label);
      });
  });

  function toggleQueue(id: string) {
    if (queueIds.includes(id)) queueIds = queueIds.filter((x) => x !== id);
    else if (queueIds.length < 6) queueIds = [...queueIds, id];
  }

  function startQueuedWorkout() {
    if (!session.game || !queueIds.length) return;
    const steps: RoutineStep[] = [];
    for (const id of queueIds) {
      const def = exerciseDef(session.game, id);
      if (!def) continue;
      const c = cfgFor(def);
      steps.push({
        exerciseId: def.id,
        sets: c.sets,
        ...(def.mode === 'reps' ? { reps: c.reps } : { seconds: c.seconds }),
        restSec: def.defaultRestSec,
        ...(def.supportsWeightKg ? { weightKg: c.weightKg } : {}),
      });
    }
    if (!steps.length) return;
    session.mutate((g) => {
      lastSessionSummary = null;
      const r = startGuidedSession(g, g.player.id, {
        title: steps.length === 1 ? (exerciseDef(g, steps[0]!.exerciseId)?.label ?? 'Custom Workout') : `Custom Mix (${steps.length} moves)`,
        steps,
      });
      if (r.ok) {
        queueIds = [];
        ui.openStage({ kind: 'workout', returnToPop: 'train' });
      }
      emitNote(r.message);
    });
  }

  function runQueuedQuick() {
    if (!session.game || !queueIds.length) return;
    const ids = [...queueIds];
    let totalXp = 0;
    let totalMin = 0;
    let totalSets = 0;
    session.mutate((g) => {
      for (const id of ids) {
        const def = exerciseDef(g, id);
        if (!def) continue;
        const c = cfgFor(def);
        const r = performExerciseSets(g, g.player.id, {
          exerciseId: def.id,
          sets: c.sets,
          ...(def.mode === 'reps' ? { reps: c.reps } : { seconds: c.seconds }),
          restSec: def.defaultRestSec,
          ...(def.supportsWeightKg ? { weightKg: c.weightKg } : {}),
        });
        if (r.ok) {
          totalXp += r.xpGained;
          totalMin += r.minutes;
          totalSets += c.sets;
        }
      }
      if (totalSets > 0) {
        queueIds = [];
        const msg = `Quick-completed ${ids.length} queued moves — ${totalSets} sets in ${totalMin}m (+${totalXp} XP).`;
        lastSessionSummary = { title: `Custom Mix (${ids.length} moves)`, sets: totalSets, xp: totalXp, minutes: totalMin, message: msg };
        emitNote(msg);
      }
    });
  }

  function cfgFor(def: ExerciseDef) {
    return (
      quickCfg[def.id] ?? {
        sets: def.defaultSets,
        reps: def.defaultReps ?? 10,
        seconds: def.defaultSeconds ?? 60,
        weightKg: def.defaultWeightKg ?? 10,
      }
    );
  }

  function patchQuick(def: ExerciseDef, patch: Partial<{ sets: number; reps: number; seconds: number; weightKg: number }>) {
    const base = cfgFor(def);
    quickCfg = {
      ...quickCfg,
      [def.id]: {
        sets: Math.max(1, Math.min(10, patch.sets ?? base.sets)),
        reps: Math.max(1, Math.min(100, patch.reps ?? base.reps)),
        seconds: Math.max(15, Math.min(900, patch.seconds ?? base.seconds)),
        weightKg: Math.max(1, Math.min(200, patch.weightKg ?? base.weightKg)),
      },
    };
  }

  function runQuickNow(def: ExerciseDef) {
    const c = cfgFor(def);
    session.mutate((g) => {
      const r = performExerciseSets(g, g.player.id, {
        exerciseId: def.id,
        sets: c.sets,
        ...(def.mode === 'reps' ? { reps: c.reps } : { seconds: c.seconds }),
        restSec: def.defaultRestSec,
        ...(def.supportsWeightKg ? { weightKg: c.weightKg } : {}),
      });
      emitNote(r.message);
    });
  }

  function startQuickGuided(def: ExerciseDef) {
    const c = cfgFor(def);
    session.mutate((g) => {
      const r = startGuidedSession(g, g.player.id, {
        title: def.label,
        steps: [
          {
            exerciseId: def.id,
            sets: c.sets,
            ...(def.mode === 'reps' ? { reps: c.reps } : { seconds: c.seconds }),
            restSec: def.defaultRestSec,
            ...(def.supportsWeightKg ? { weightKg: c.weightKg } : {}),
          },
        ],
      });
      if (r.ok) ui.openStage({ kind: 'workout', returnToPop: 'train' });
      emitNote(r.message);
    });
  }

  function doRunRoutine(id: string) {
    session.mutate((g) => {
      const r = runFullRoutine(g, g.player.id, id);
      emitNote(r.message);
    });
  }

  function doStartRoutine(id: string) {
    session.mutate((g) => {
      lastSessionSummary = null;
      const r = startGuidedSession(g, g.player.id, { routineId: id });
      if (r.ok) ui.openStage({ kind: 'workout', returnToPop: 'train' });
      emitNote(r.message);
    });
  }

  function doCompleteSet(formQuality?: number) {
    const d = view.curDef;
    const title = view.active?.title ?? 'Workout';
    session.mutate((g) => {
      const r = completeGuidedSet(
        g,
        g.player.id,
        d
          ? {
              ...(d.mode === 'reps' ? { reps: guidedReps } : { seconds: guidedSecs }),
              ...(d.supportsWeightKg ? { weightKg: guidedWeight } : {}),
              ...(typeof formQuality === 'number' ? { formQuality } : {}),
            }
          : typeof formQuality === 'number'
            ? { formQuality }
            : undefined,
      );
      if (r.finished) {
        const lastLog = fitnessRoutineStateOf(g, g.player.id).log.at(-1);
        lastSessionSummary = {
          title,
          sets: lastLog?.setsCompleted ?? 1,
          xp: lastLog?.xpTotal ?? 0,
          minutes: lastLog?.minutes ?? 0,
          message: r.message,
        };
      }
      emitNote(r.message);
    });
  }

  function doCompleteStation(formQuality: number, wholeExercise: boolean) {
    if (!wholeExercise) {
      doCompleteSet(formQuality);
      return;
    }
    const d = view.curDef;
    const title = view.active?.title ?? 'Workout';
    session.mutate((g) => {
      const r = completeGuidedExercise(
        g,
        g.player.id,
        d
          ? {
              ...(d.mode === 'reps' ? { reps: guidedReps } : { seconds: guidedSecs }),
              ...(d.supportsWeightKg ? { weightKg: guidedWeight } : {}),
              formQuality,
            }
          : { formQuality },
      );
      if (r.finished) {
        lastSessionSummary = {
          title,
          sets: r.totalSetsCompleted,
          xp: r.totalXp,
          minutes: r.totalMinutes,
          earnedFlow: r.earnedFlow,
          message: r.message,
        };
      }
      emitNote(r.message);
    });
  }

  function doAutoFinishGuided() {
    const title = view.active?.title ?? 'Workout';
    session.mutate((g) => {
      const r = autoFinishGuidedSession(g, g.player.id);
      if (r.ok && r.setsCompleted > 0) {
        lastSessionSummary = {
          title,
          sets: r.setsCompleted,
          xp: r.xpGained,
          minutes: r.minutes,
          message: r.message,
        };
      }
      emitNote(r.message);
    });
  }

  function doSkipStep() {
    session.mutate((g) => {
      const r = skipGuidedStep(g, g.player.id);
      emitNote(r.message);
    });
  }

  function doFinishGuided() {
    session.mutate((g) => {
      const r = finishGuidedSession(g, g.player.id);
      emitNote(r.message);
    });
  }

  function doSipWater() {
    session.mutate((g) => {
      const r = drinkWater(g, g.player.id);
      emitNote(r.message);
    });
  }

  // ---- Routine Editor Helpers ----
  function beginNewRoutine() {
    editing = {
      id: '',
      name: 'My Home Routine',
      notes: '',
      days: [view.todayWd],
      steps: [
        { exerciseId: 'ex.pushups', sets: 3, reps: 12, restSec: 45 },
        { exerciseId: 'ex.bw-squats', sets: 3, reps: 15, restSec: 45 },
      ],
    };
  }

  function beginEditRoutine(r: FitnessRoutine) {
    editing = structuredClone(r);
  }

  function toggleEditDay(d: number) {
    if (!editing) return;
    const has = editing.days.includes(d);
    editing = {
      ...editing,
      days: has ? editing.days.filter((x) => x !== d) : [...editing.days, d].sort((a, b) => a - b),
    };
  }

  function addStepToEditor(def: ExerciseDef) {
    if (!editing) return;
    const step: RoutineStep = {
      exerciseId: def.id,
      sets: def.defaultSets,
      ...(def.mode === 'reps' ? { reps: def.defaultReps ?? 10 } : { seconds: def.defaultSeconds ?? 60 }),
      restSec: def.defaultRestSec,
      ...(def.supportsWeightKg ? { weightKg: def.defaultWeightKg ?? 10 } : {}),
    };
    editing = { ...editing, steps: [...editing.steps, step] };
  }

  function moveEditStep(idx: number, dir: -1 | 1) {
    if (!editing) return;
    const target = idx + dir;
    if (target < 0 || target >= editing.steps.length) return;
    const arr = [...editing.steps];
    [arr[idx], arr[target]] = [arr[target]!, arr[idx]!];
    editing = { ...editing, steps: arr };
  }

  function removeEditStep(idx: number) {
    if (!editing) return;
    editing = { ...editing, steps: editing.steps.filter((_, i) => i !== idx) };
  }

  function patchEditStep(idx: number, patch: Partial<RoutineStep>) {
    if (!editing) return;
    editing = {
      ...editing,
      steps: editing.steps.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    };
  }

  function commitEditor() {
    if (!editing) return;
    const draft = editing;
    session.mutate((g) => {
      const r = saveRoutine(g, g.player.id, draft);
      emitNote(r.message);
      if (r.ok) editing = null;
    });
  }

  function doDuplicate(id: string) {
    session.mutate((g) => {
      const r = duplicateRoutine(g, g.player.id, id);
      emitNote(r.message);
    });
  }

  function doDelete(id: string) {
    session.mutate((g) => {
      const r = deleteRoutine(g, g.player.id, id);
      emitNote(r.message);
    });
  }

  const fmtSec = (s: number) => (s >= 60 ? `${Math.floor(s / 60)}m${s % 60 ? ` ${s % 60}s` : ''}` : `${s}s`);
</script>

<div class="rb-wrap">
  {#if lastSessionSummary && !view.active}
    <section class="summary-banner" aria-label="Workout completed summary">
      <div class="sb-copy">
        <strong>
          ✦ {lastSessionSummary.title} Complete{lastSessionSummary.earnedFlow ? ' · Flow State!' : ''}
        </strong>
        <small>
          {lastSessionSummary.sets} sets · {lastSessionSummary.minutes}m · +{lastSessionSummary.xp} XP
        </small>
      </div>
      <button type="button" class="rb-btn" onclick={() => (lastSessionSummary = null)}>Dismiss</button>
    </section>
  {/if}

  <!-- Active Guided Set-by-Set / Interactive Whole-Session Workout Panel -->
  {#if view.active && view.curStep && view.curDef}
    <section class="guided-card" aria-label="Active guided workout">
      <div class="gc-head">
        <div>
          <span class="gc-eyebrow">
            Active Set-by-Set Workout · Station {view.active.stepIndex + 1} of {view.active.steps.length}
          </span>
          <h3>{view.active.title}: {view.curDef.label}</h3>
        </div>
        <span class="set-badge">
          Set {view.active.setsDoneInStep + 1} / {view.curStep.sets}
        </span>
      </div>
      <div class="rb-actions">
        <button type="button" class="rb-btn primary" onclick={() => ui.openStage({ kind: 'workout', returnToPop: 'train' })}>
          ▶ Open Full Workout Stage
        </button>
      </div>
      <p class="gc-sub">
        {view.curDef.summary} · Rest {view.curStep.restSec}s between sets · {view.active.totalSetsCompleted} sets logged (+{view.active.totalXp} XP)
      </p>

      <WorkoutStage
        exercise={view.curDef}
        setIndex={view.active.setsDoneInStep}
        totalSets={view.curStep.sets}
        sessionSteps={view.sessionStepPills}
        nextExerciseLabel={view.nextDef?.label ?? null}
        onCompleteWithForm={doCompleteStation}
        onQuickFinishRemaining={doAutoFinishGuided}
      />

      <div class="gc-controls">
        {#if view.curDef.mode === 'reps'}
          <div class="stepper">
            <span>Reps</span>
            <button type="button" onclick={() => (guidedReps = Math.max(1, guidedReps - 2))} aria-label="Decrease reps">−</button>
            <strong>{guidedReps}</strong>
            <button type="button" onclick={() => (guidedReps = Math.min(100, guidedReps + 2))} aria-label="Increase reps">+</button>
          </div>
        {:else}
          <div class="stepper">
            <span>Duration</span>
            <button type="button" onclick={() => (guidedSecs = Math.max(15, guidedSecs - 15))} aria-label="Decrease duration">−</button>
            <strong>{fmtSec(guidedSecs)}</strong>
            <button type="button" onclick={() => (guidedSecs = Math.min(900, guidedSecs + 15))} aria-label="Increase duration">+</button>
          </div>
        {/if}

        {#if view.curDef.supportsWeightKg}
          <div class="stepper">
            <span>Weight</span>
            <button type="button" onclick={() => (guidedWeight = Math.max(2, guidedWeight - 2))} aria-label="Decrease weight">−</button>
            <strong>{guidedWeight} kg</strong>
            <button type="button" onclick={() => (guidedWeight = Math.min(200, guidedWeight + 2))} aria-label="Increase weight">+</button>
          </div>
        {/if}
      </div>

      <div class="rb-actions">
        <button type="button" class="rb-btn" onclick={() => doCompleteSet()}>
          Complete Set {view.active.setsDoneInStep + 1} of {view.curStep.sets} (Quick)
        </button>
        {#if view.atHome}
          <button type="button" class="rb-btn" onclick={doSipWater}>Sip Water (+24 Hydration)</button>
        {/if}
        <button type="button" class="rb-btn" onclick={doSkipStep}>Skip Exercise</button>
        <button type="button" class="rb-btn" onclick={doFinishGuided}>Finish &amp; Save</button>
      </div>
    </section>
  {/if}

  {#if mode === 'routines' && !view.active}
    {#if !editing}
      <div class="sub-bar">
        <span class="ed-lbl">Your Routines ({view.routineCards.length})</span>
        <button type="button" class="rb-btn primary" onclick={beginNewRoutine}>+ New Routine</button>
      </div>
    {/if}
    {#if editing}
      {@const editEst = estimateRoutine(session.game!, session.game!.player.id, editing)}
      <section class="editor-card" aria-label="Configure custom routine">
        <div class="ed-top">
          <input
            type="text"
            class="ed-input"
            bind:value={editing.name}
            placeholder="Routine name (e.g. Morning Jump & Push)"
            aria-label="Routine name"
          />
          <span class="ed-est">~{editEst.totalMinutes}m · {editEst.totalSets} sets · +{editEst.xpEstimate} XP</span>
        </div>

        <div class="day-row" role="group" aria-label="Scheduled weekdays">
          <span class="ed-lbl">Schedule:</span>
          {#each WEEKDAYS_SHORT as wd, idx (wd)}
            <button
              type="button"
              class="day-pill"
              class:active={editing.days.includes(idx)}
              aria-pressed={editing.days.includes(idx)}
              onclick={() => toggleEditDay(idx)}
            >
              {wd}
            </button>
          {/each}
        </div>

        <ul class="ed-steps" aria-label="Configured routine steps">
          {#each editing.steps as st, idx (`${st.exerciseId}-${idx}`)}
            {@const d = exerciseDef(session.game!, st.exerciseId)}
            {#if d}
              <li class="ed-step">
                <div class="es-top">
                  <strong>{idx + 1}. {d.label}</strong>
                  <div class="es-order">
                    <button type="button" onclick={() => moveEditStep(idx, -1)} disabled={idx === 0} aria-label="Move up">↑</button>
                    <button type="button" onclick={() => moveEditStep(idx, 1)} disabled={idx === editing.steps.length - 1} aria-label="Move down">
                      ↓
                    </button>
                    <button type="button" onclick={() => removeEditStep(idx)} aria-label="Remove exercise">✕</button>
                  </div>
                </div>
                <div class="es-fields">
                  <label>
                    Sets
                    <input
                      type="number"
                      min="1"
                      max="10"
                      value={st.sets}
                      onchange={(e) => patchEditStep(idx, { sets: Number((e.currentTarget as HTMLInputElement).value) })}
                    />
                  </label>
                  {#if d.mode === 'reps'}
                    <label>
                      Reps
                      <input
                        type="number"
                        min="1"
                        max="100"
                        value={st.reps ?? d.defaultReps ?? 10}
                        onchange={(e) => patchEditStep(idx, { reps: Number((e.currentTarget as HTMLInputElement).value) })}
                      />
                    </label>
                  {:else}
                    <label>
                      Sec
                      <input
                        type="number"
                        min="15"
                        max="900"
                        step="15"
                        value={st.seconds ?? d.defaultSeconds ?? 60}
                        onchange={(e) => patchEditStep(idx, { seconds: Number((e.currentTarget as HTMLInputElement).value) })}
                      />
                    </label>
                  {/if}
                  <label>
                    Rest (s)
                    <input
                      type="number"
                      min="0"
                      max="300"
                      step="15"
                      value={st.restSec}
                      onchange={(e) => patchEditStep(idx, { restSec: Number((e.currentTarget as HTMLInputElement).value) })}
                    />
                  </label>
                  {#if d.supportsWeightKg}
                    <label>
                      Weight (kg)
                      <input
                        type="number"
                        min="1"
                        max="200"
                        value={st.weightKg ?? d.defaultWeightKg ?? 10}
                        onchange={(e) => patchEditStep(idx, { weightKg: Number((e.currentTarget as HTMLInputElement).value) })}
                      />
                    </label>
                  {/if}
                </div>
              </li>
            {/if}
          {/each}
        </ul>

        <div class="add-ex-box">
          <span class="ed-lbl">Add exercise to routine:</span>
          <div class="add-ex-chips">
            {#each view.exCards as { def, avail } (def.id)}
              <button type="button" class="add-chip" class:ready={avail.canDo} onclick={() => addStepToEditor(def)}>
                + {def.label}{#if !avail.canDo}
                  · {avail.reason}{/if}
              </button>
            {/each}
          </div>
        </div>

        <div class="rb-actions">
          <button type="button" class="rb-btn primary" onclick={commitEditor}>Save Routine</button>
          <button type="button" class="rb-btn" onclick={() => (editing = null)}>Cancel</button>
        </div>
      </section>
    {:else}
      <ul class="routine-list" aria-label="Saved fitness routines">
        {#each view.routineCards as { routine, est, isToday } (routine.id)}
          <li class="routine-card" class:today={isToday}>
            <div class="rc-head">
              <div>
                <strong>{routine.name}</strong>
                {#if isToday}
                  <span class="today-tag">Today's Plan</span>
                {/if}
                {#if routine.days.length}
                  <span class="days-txt">{routine.days.map((d) => WEEKDAYS_SHORT[d]).join(' · ')}</span>
                {/if}
              </div>
              <small class="rc-meta">~{est.totalMinutes}m · {est.totalSets} sets · +{est.xpEstimate} XP</small>
            </div>

            {#if routine.notes}
              <p class="rc-notes">{routine.notes}</p>
            {/if}

            <ul class="rc-steps">
              {#each routine.steps as st, idx (`${st.exerciseId}-${idx}`)}
                {@const d = exerciseDef(session.game!, st.exerciseId)}
                {#if d}
                  <li>
                    <strong>{d.label}</strong>
                    <span>
                      {st.sets}×{d.mode === 'reps'
                        ? `${st.reps ?? d.defaultReps} reps`
                        : fmtSec(st.seconds ?? d.defaultSeconds ?? 60)}{#if st.weightKg}
                        @ {st.weightKg}kg{/if}
                    </span>
                  </li>
                {/if}
              {/each}
            </ul>

            <div class="rc-tags">
              {#each est.muscleGroups.slice(0, 5) as m (m)}
                <span class="mini-chip">{MUSCLE_GROUP_LABELS[m]}</span>
              {/each}
              {#if est.blockedSteps.length === 0}
                <span class="mini-chip good">All gear ready</span>
              {:else}
                <span class="mini-chip warn">
                  {est.readySteps}/{routine.steps.length} ready · {est.blockedSteps[0]!.reason}
                </span>
              {/if}
            </div>

            <div class="rc-footer">
              <div class="rb-actions">
                <button type="button" class="rb-btn primary" disabled={est.readySteps === 0} onclick={() => doStartRoutine(routine.id)}>
                  Start Set-by-Set
                </button>
                <button type="button" class="rb-btn" disabled={est.readySteps === 0} onclick={() => doRunRoutine(routine.id)}>
                  Quick Run (~{est.totalMinutes}m)
                </button>
              </div>
              <div class="rc-links">
                <button type="button" class="link-btn" onclick={() => beginEditRoutine(routine)}>Edit</button>
                <button type="button" class="link-btn" onclick={() => doDuplicate(routine.id)}>Copy</button>
                <button type="button" class="link-btn" onclick={() => doDelete(routine.id)}>Delete</button>
              </div>
            </div>
          </li>
        {/each}
      </ul>
    {/if}
  {:else if mode === 'quick'}
    <BodyMap collapsible defaultOpen={false} selectedZone={bodyZone} onSelectZone={handleSelectBodyZone} />

    {#if queueIds.length > 0}
      <div class="queue-bar" role="region" aria-label="Queued custom workout">
        <div class="qb-info">
          <strong>Workout Queue ({queueIds.length}):</strong>
          <small>
            {queueIds.map((id) => exerciseDef(session.game!, id)?.label ?? id).join(' → ')}
          </small>
        </div>
        <div class="rb-actions">
          <button type="button" class="rb-btn primary" onclick={startQueuedWorkout}>
            ▶ Interactive Session ({queueIds.length})
          </button>
          <button type="button" class="rb-btn" onclick={runQueuedQuick}>⚡ Quick Complete</button>
          <button type="button" class="rb-btn" onclick={() => (queueIds = [])}>Clear</button>
        </div>
      </div>
    {/if}

    <div class="view-switch" role="group" aria-label="Workout explorer view">
      <button type="button" class:active={workoutView === 'trees'} onclick={() => (workoutView = 'trees')}> Explore Trees &amp; Methods </button>
      <button type="button" class:active={workoutView === 'browse'} onclick={() => (workoutView = 'browse')}>
        Browse All ({view.exCards.length})
      </button>
    </div>

    {#if workoutView === 'trees'}
      <ExerciseTreeExplorer
        {queueIds}
        onStartGuided={(def) => startQuickGuided(def)}
        onQuickRun={(def) => runQuickNow(def)}
        onToggleQueue={toggleQueue}
      />
    {:else}
      <div class="quick-bar">
        <input
          type="search"
          class="ed-input"
          bind:value={exSearch}
          placeholder="Search jump rope, push-ups, squats, yoga, heavy bag…"
          aria-label="Search exercises"
        />
        <div class="cat-row" role="group" aria-label="Filter exercises">
          <button type="button" class:active={exFilter === 'all'} onclick={() => (exFilter = 'all')}>All</button>
          <button type="button" class:active={exFilter === 'ready'} onclick={() => (exFilter = 'ready')}>Ready Here</button>
          <button type="button" class:active={exFilter === 'cardio'} onclick={() => (exFilter = 'cardio')}>Cardio</button>
          <button type="button" class:active={exFilter === 'strength'} onclick={() => (exFilter = 'strength')}>Strength</button>
          <button type="button" class:active={exFilter === 'calisthenics'} onclick={() => (exFilter = 'calisthenics')}>Bodyweight</button>
          <button type="button" class:active={exFilter === 'mobility'} onclick={() => (exFilter = 'mobility')}>Mobility</button>
          <button type="button" class:active={exFilter === 'martial'} onclick={() => (exFilter = 'martial')}>Combat</button>
        </div>
      </div>

      <ul class="ex-grid" aria-label="Individual exercises">
        {#each filteredQuickEx as { def, avail, pr, targets, overload } (def.id)}
          {@const c = cfgFor(def)}
          {@const mins = stepMinutes(def, { exerciseId: def.id, sets: c.sets, reps: c.reps, seconds: c.seconds, restSec: def.defaultRestSec })}
          {@const inQueue = queueIds.includes(def.id)}
          {@const showAdjust = adjustOpenFor === def.id}
          <li class="ex-card" class:locked={!avail.canDo} class:queued={inQueue}>
            <div class="rc-head">
              <strong>{def.label}</strong>
              <small class="rc-meta">
                {c.sets}×{def.mode === 'reps' ? `${c.reps}` : fmtSec(c.seconds)}{def.supportsWeightKg ? ` @ ${c.weightKg}kg` : ''} · ~{mins}m
              </small>
            </div>
            <p class="rc-notes">{def.summary}</p>
            <div class="rc-tags">
              {#each targets.primary as zid (zid)}
                <span class="mini-chip pri-chip">{bodyZoneDef(session.game!, zid)?.shortLabel ?? zid}</span>
              {/each}
              {#each targets.secondary.slice(0, 3) as zid (zid)}
                <span class="mini-chip">+{bodyZoneDef(session.game!, zid)?.shortLabel ?? zid}</span>
              {/each}
              {#if avail.hasBonusGear}
                <span class="mini-chip good">Gear +25% XP</span>
              {/if}
              {#if pr}
                <span class="mini-chip good">
                  PR: {pr.bestWeightKg ? `${pr.bestWeightKg}kg · ` : ''}{def.mode === 'reps'
                    ? `${pr.bestReps ?? 0} reps`
                    : fmtSec(pr.bestSeconds ?? 0)}
                </span>
              {/if}
              {#if !avail.canDo}
                <span class="mini-chip warn">{avail.reason}</span>
              {/if}
            </div>
            {#if avail.canDo && (pr || overload.soreWarning)}
              <p class="overload-hint" class:warn={!!overload.soreWarning}>
                {overload.soreWarning ? `⚠ ${overload.soreWarning}` : `↗ ${overload.suggestion}`}
              </p>
            {/if}

            {#if showAdjust}
              <div class="quick-cfg">
                <div class="stepper sm">
                  <span>Sets</span>
                  <button type="button" onclick={() => patchQuick(def, { sets: c.sets - 1 })}>−</button>
                  <strong>{c.sets}</strong>
                  <button type="button" onclick={() => patchQuick(def, { sets: c.sets + 1 })}>+</button>
                </div>
                {#if def.mode === 'reps'}
                  <div class="stepper sm">
                    <span>Reps</span>
                    <button type="button" onclick={() => patchQuick(def, { reps: c.reps - 2 })}>−</button>
                    <strong>{c.reps}</strong>
                    <button type="button" onclick={() => patchQuick(def, { reps: c.reps + 2 })}>+</button>
                  </div>
                {:else}
                  <div class="stepper sm">
                    <span>Time</span>
                    <button type="button" onclick={() => patchQuick(def, { seconds: c.seconds - 15 })}>−</button>
                    <strong>{fmtSec(c.seconds)}</strong>
                    <button type="button" onclick={() => patchQuick(def, { seconds: c.seconds + 15 })}>+</button>
                  </div>
                {/if}
                {#if def.supportsWeightKg}
                  <div class="stepper sm">
                    <span>kg</span>
                    <button type="button" onclick={() => patchQuick(def, { weightKg: c.weightKg - 2 })}>−</button>
                    <strong>{c.weightKg}</strong>
                    <button type="button" onclick={() => patchQuick(def, { weightKg: c.weightKg + 2 })}>+</button>
                  </div>
                {/if}
              </div>
            {/if}

            <div class="rb-actions">
              <button type="button" class="rb-btn primary" disabled={!avail.canDo} onclick={() => startQuickGuided(def)}>Start Sets ★</button>
              <button type="button" class="rb-btn" disabled={!avail.canDo} onclick={() => runQuickNow(def)}>Quick (~{mins}m)</button>
              {#if avail.canDo}
                <button type="button" class="rb-btn" class:queued-btn={inQueue} onclick={() => toggleQueue(def.id)}>
                  {inQueue ? '✓ Queued' : '+ Queue'}
                </button>
                <button type="button" class="link-btn" onclick={() => (adjustOpenFor = showAdjust ? null : def.id)}>
                  {showAdjust ? 'Done' : 'Adjust'}
                </button>
              {/if}
            </div>
          </li>
        {/each}
      </ul>
    {/if}
  {:else}
    <section class="gear-sec">
      <h4 class="sub-h">Portable Gear (Available in Bag or Home Stash · Buy at {view.gearShop})</h4>
      <div class="gear-grid">
        {#each PORTABLE_FITNESS_GEAR as g (g.id)}
          {@const owned = view.eq.ownedIds.has(g.id)}
          <div class="gear-pill" class:owned>
            <strong>{g.label}</strong>
            <span>{owned ? 'Owned & ready' : `${money(g.price, { compact: true })} at ${view.gearShop}`}</span>
          </div>
        {/each}
      </div>

      <h4 class="sub-h">Home Gym Equipment (Placed in Your Flat · Buy at {view.furnShop})</h4>
      <div class="gear-grid">
        {#each HOME_FITNESS_EQUIPMENT_IDS as hid (hid)}
          {@const placed = view.eq.homeFurnitureIds.includes(hid)}
          <div class="gear-pill" class:owned={placed}>
            <strong>{ALL_FITNESS_GEAR_LABELS[hid] ?? hid}</strong>
            <span>{placed ? 'Placed at home' : `Buy at ${view.furnShop}`}</span>
          </div>
        {/each}
      </div>

      {#if view.prList.length}
        <h4 class="sub-h">Personal Records (PRs)</h4>
        <ul class="log-list">
          {#each view.prList.slice(0, 6) as { pr, def } (pr.exerciseId)}
            <li>
              <strong>{def?.label}</strong>
              <span>
                {pr.bestWeightKg ? `${pr.bestWeightKg}kg · ` : ''}{def?.mode === 'reps' ? `${pr.bestReps ?? 0} reps` : fmtSec(pr.bestSeconds ?? 0)} · {pr.totalSets}
                total sets
              </span>
            </li>
          {/each}
        </ul>
      {/if}

      {#if view.log.length}
        <h4 class="sub-h">Recent Workouts</h4>
        <ul class="log-list">
          {#each view.log.slice(0, 6) as entry, i (`${entry.at}-${i}`)}
            <li>
              <strong>{entry.title}</strong>
              <span>{entry.setsCompleted} sets · {entry.minutes}m · +{entry.xpTotal} XP</span>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/if}
</div>

<style>
  .rb-wrap {
    display: grid;
    gap: 0.65rem;
  }
  .guided-card {
    padding: 0.65rem 0.78rem;
    border-radius: var(--r-md);
    background: var(--sunken);
    border: 1px solid var(--sodium);
    border-left: 4px solid var(--sodium);
    display: grid;
    gap: 0.45rem;
  }
  .gc-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0.5rem;
  }
  .gc-eyebrow {
    font-size: 0.68rem;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--sodium);
    font-weight: 700;
  }
  .gc-head h3 {
    margin: 0.1rem 0 0;
    font-size: var(--t-md);
    color: var(--paper);
  }
  .set-badge {
    padding: 0.16rem 0.55rem;
    border-radius: 999px;
    background: var(--sodium);
    color: #171b24;
    font-size: var(--t-xs);
    font-weight: 800;
    white-space: nowrap;
  }
  .gc-sub {
    margin: 0;
    font-size: 0.74rem;
    color: var(--muted);
  }
  .gc-controls,
  .quick-cfg {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
  }
  .stepper {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.22rem 0.45rem;
    border-radius: var(--r-sm);
    background: var(--raised);
    border: 1px solid var(--line);
    font-size: var(--t-xs);
  }
  .stepper.sm {
    padding: 0.16rem 0.36rem;
    font-size: 0.72rem;
  }
  .stepper span {
    color: var(--muted);
    font-weight: 600;
  }
  .stepper button {
    width: 1.35rem;
    height: 1.35rem;
    border-radius: 4px;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    font-weight: 800;
    cursor: pointer;
    line-height: 1;
  }
  .stepper button:hover {
    border-color: var(--sodium);
  }
  .sub-bar {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.45rem;
  }
  .cat-row {
    display: flex;
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
    gap: 0.3rem;
  }
  .cat-row::-webkit-scrollbar {
    display: none;
  }
  .cat-row button {
    flex: none;
    white-space: nowrap;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--muted);
    border-radius: 999px;
    padding: 0.24rem 0.6rem;
    font-size: 0.74rem;
    font-weight: 700;
    cursor: pointer;
  }
  .cat-row button.active {
    background: var(--sodium);
    color: #171b24;
    border-color: transparent;
  }
  .rc-footer {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.4rem;
  }
  .rc-links {
    display: inline-flex;
    gap: 0.55rem;
  }
  .link-btn {
    border: 0;
    background: none;
    padding: 0.15rem 0.1rem;
    font-size: 0.72rem;
    font-weight: 700;
    color: var(--muted);
    text-decoration: underline;
    text-underline-offset: 2px;
    cursor: pointer;
  }
  .link-btn:hover {
    color: var(--paper);
  }
  .rb-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .rb-btn {
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    border-radius: var(--r-sm);
    padding: 0.28rem 0.6rem;
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
    white-space: nowrap;
  }
  .rb-btn:hover:not(:disabled) {
    border-color: var(--sodium);
  }
  .rb-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .rb-btn.primary {
    background: var(--sodium);
    color: #171b24;
    border-color: transparent;
  }
  .routine-list,
  .ex-grid {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.5rem;
  }
  .ex-grid {
    grid-template-columns: repeat(auto-fill, minmax(16.5rem, 1fr));
  }
  .routine-card,
  .ex-card,
  .editor-card {
    padding: 0.58rem 0.7rem;
    border-radius: var(--r-md);
    background: var(--sunken);
    border: 1px solid var(--line);
    display: grid;
    gap: 0.4rem;
    align-content: start;
  }
  .routine-card.today {
    border-left: 3px solid var(--good);
  }
  .ex-card.locked {
    border-style: dashed;
    opacity: 0.9;
  }
  .rc-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 0.5rem;
  }
  .rc-head strong {
    font-size: var(--t-sm);
    color: var(--paper);
  }
  .rc-meta {
    font-size: 0.72rem;
    color: var(--muted);
    white-space: nowrap;
  }
  .today-tag {
    margin-left: 0.35rem;
    padding: 0.06rem 0.42rem;
    border-radius: 999px;
    background: var(--good);
    color: #171b24;
    font-size: 0.66rem;
    font-weight: 800;
  }
  .days-txt {
    margin-left: 0.4rem;
    font-size: 0.7rem;
    color: var(--muted);
  }
  .rc-notes {
    margin: 0;
    font-size: 0.74rem;
    color: var(--muted);
    line-height: 1.35;
  }
  .rc-steps {
    list-style: none;
    margin: 0;
    padding: 0.32rem 0.5rem;
    border-radius: var(--r-sm);
    background: var(--raised);
    display: grid;
    gap: 0.18rem;
    font-size: 0.74rem;
  }
  .rc-steps li {
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .rc-steps span {
    color: var(--muted);
  }
  .rc-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }
  .mini-chip {
    padding: 0.07rem 0.42rem;
    border-radius: 999px;
    background: var(--raised);
    border: 1px solid var(--line);
    font-size: 0.68rem;
    color: var(--muted);
    font-weight: 600;
  }
  .mini-chip.good {
    color: var(--good);
    border-color: var(--good);
  }
  .mini-chip.warn {
    color: var(--warn);
    border-color: var(--warn);
  }
  .ed-top {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: center;
  }
  .ed-input {
    flex: 1 1 12rem;
    padding: 0.36rem 0.6rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    font-size: var(--t-xs);
  }
  .ed-est,
  .ed-lbl {
    font-size: 0.74rem;
    color: var(--muted);
    font-weight: 700;
  }
  .day-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.3rem;
  }
  .day-pill {
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--muted);
    border-radius: 999px;
    padding: 0.16rem 0.52rem;
    font-size: 0.72rem;
    font-weight: 700;
    cursor: pointer;
  }
  .day-pill.active {
    background: var(--sodium);
    color: #171b24;
    border-color: transparent;
  }
  .ed-steps {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.4rem;
  }
  .ed-step {
    padding: 0.42rem 0.55rem;
    border-radius: var(--r-sm);
    background: var(--raised);
    border: 1px solid var(--line);
    display: grid;
    gap: 0.3rem;
  }
  .es-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: var(--t-xs);
  }
  .es-order {
    display: flex;
    gap: 0.25rem;
  }
  .es-order button {
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    border-radius: 4px;
    padding: 0.1rem 0.38rem;
    font-size: 0.7rem;
    cursor: pointer;
  }
  .es-fields {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .es-fields label {
    display: grid;
    gap: 0.12rem;
    font-size: 0.68rem;
    color: var(--muted);
  }
  .es-fields input {
    width: 4.3rem;
    padding: 0.2rem 0.35rem;
    border-radius: 4px;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    font-size: var(--t-xs);
  }
  .add-ex-box {
    display: grid;
    gap: 0.3rem;
  }
  .add-ex-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.28rem;
    max-height: 7.5rem;
    overflow-y: auto;
    padding: 0.3rem;
    border-radius: var(--r-sm);
    background: var(--raised);
  }
  .add-chip {
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--muted);
    border-radius: 999px;
    padding: 0.16rem 0.5rem;
    font-size: 0.7rem;
    cursor: pointer;
  }
  .add-chip.ready {
    color: var(--paper);
    border-color: var(--good);
  }
  .quick-bar {
    display: grid;
    gap: 0.45rem;
  }
  .gear-sec {
    display: grid;
    gap: 0.55rem;
  }
  .sub-h {
    margin: 0;
    font-size: var(--t-xs);
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
  }
  .gear-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(12.5rem, 1fr));
    gap: 0.35rem;
  }
  .gear-pill {
    padding: 0.4rem 0.55rem;
    border-radius: var(--r-sm);
    background: var(--sunken);
    border: 1px solid var(--line);
    display: grid;
    gap: 0.1rem;
    font-size: 0.74rem;
  }
  .gear-pill.owned {
    border-left: 3px solid var(--good);
  }
  .gear-pill span {
    font-size: 0.68rem;
    color: var(--muted);
  }
  .gear-pill.owned span {
    color: var(--good);
    font-weight: 700;
  }
  .log-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.3rem;
    font-size: var(--t-xs);
  }
  .log-list li {
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.38rem 0.55rem;
    border-radius: var(--r-sm);
    background: var(--sunken);
    border: 1px solid var(--line);
  }
  .log-list span {
    color: var(--muted);
  }
  .queue-bar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.55rem;
    flex-wrap: wrap;
    padding: 0.55rem 0.7rem;
    border-radius: var(--r-md);
    border: 1px solid color-mix(in srgb, var(--sodium) 55%, var(--line));
    background: color-mix(in srgb, var(--sodium) 12%, var(--raised));
  }
  .qb-info {
    display: grid;
    gap: 0.14rem;
  }
  .qb-info strong {
    font-size: var(--t-sm);
  }
  .qb-info small {
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .ex-card.queued {
    border-color: var(--sodium);
  }
  .queued-btn {
    border-color: var(--sodium);
    background: color-mix(in srgb, var(--sodium) 18%, var(--raised));
  }
  .pri-chip {
    border-color: color-mix(in srgb, var(--sodium) 55%, var(--line));
    color: var(--paper);
    font-weight: 700;
  }
  .overload-hint {
    margin: 0;
    font-size: 0.72rem;
    color: var(--good, #86efac);
    font-weight: 600;
  }
  .overload-hint.warn {
    color: var(--warn, #fbbf24);
  }
  .view-switch {
    display: inline-flex;
    gap: 0.3rem;
    padding: 0.22rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--sunken);
    justify-self: start;
  }
  .view-switch button {
    border: 0;
    background: transparent;
    color: var(--muted);
    border-radius: 999px;
    min-height: 28px;
    padding: 0.22rem 0.68rem;
    font-size: 0.74rem;
    font-weight: 700;
    cursor: pointer;
  }
  .view-switch button.active {
    background: var(--raised);
    color: var(--paper);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
  }
  .summary-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.65rem;
    flex-wrap: wrap;
    padding: 0.65rem 0.85rem;
    border-radius: 10px;
    border: 1px solid rgba(74, 222, 128, 0.45);
    background: rgba(74, 222, 128, 0.1);
  }
  .sb-copy {
    display: flex;
    flex-direction: column;
    gap: 0.12rem;
  }
  .sb-copy strong {
    font-size: 0.86rem;
    color: #bbf7d0;
  }
  .sb-copy small {
    font-size: 0.76rem;
    color: var(--muted);
  }
  @media (max-width: 640px) {
    .ex-grid,
    .gear-grid {
      grid-template-columns: 1fr;
    }
  }
  @media (max-height: 460px) {
    .ex-grid,
    .gear-grid {
      gap: 0.45rem;
    }
  }
  @media (pointer: coarse) {
    button,
    input {
      min-height: var(--touch-min, 44px);
    }
  }
</style>
