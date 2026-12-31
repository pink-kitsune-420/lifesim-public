<script lang="ts">
  import {
    cancelLiveInteraction,
    cancelWorkLive,
    jobRolesOf,
    liveInteractionOf,
    selectWorkstationDef,
    selectWorkstationProcess,
    setCafeMode,
    setDeskMode,
    setWorkPlayMode,
    setWorkRole,
    setWorkoutMode,
    stageWorkstationStock,
    stationProcessesFor,
    stepCafeBarLive,
    stepDeskLive,
    stepWorkoutLive,
    stepWorkstationLive,
    workEraLabelsOf,
    workLiveOf,
    workstationsOf,
    type CafeMode,
    type DeskMode,
    type WorldVerbPlayMode,
    type WorkoutMode,
  } from '@lifesim/bundled';
  import { session } from '../../lib/session.svelte';
  import { ui } from '../../lib/ui.svelte';
  import { atmosphereAudio } from '../../lib/world/atmosphere-audio';

  const PLAY_MODES: readonly { id: WorldVerbPlayMode; label: string }[] = [
    { id: 'hands-on', label: 'Hands-On' },
    { id: 'queued', label: 'Queued' },
    { id: 'managed', label: 'Managed' },
  ];

  let notice = $state('');
  let dockCollapsed = $state(false);
  let lastAutoCollapse3d = false;

  $effect(() => {
    session.version;
    const g = session.game;
    const in3dFpv = Boolean(g && liveInteractionOf(g.world, g.player.id)?.firstPerson && ui.worldViewMode === '3d');
    if (in3dFpv !== lastAutoCollapse3d) {
      lastAutoCollapse3d = in3dFpv;
      dockCollapsed = in3dFpv;
    }
  });

  const view = $derived.by(() => {
    session.version;
    const g = session.game;
    if (!g) return null;
    const work = workLiveOf(g.world, g.player.id);
    if (!work) return null;
    const labels = workEraLabelsOf(g.world);
    const workstations = work.domain === 'workstation' ? workstationsOf(g, { era: 'all' }) : [];
    const processes = work.domain === 'workstation' && work.workstationDefId ? stationProcessesFor(g, work.workstationDefId) : [];
    const roles = jobRolesOf(g).slice(0, 12);
    const activeRole = work.roleId ? roles.find((r) => r.id === work.roleId) : roles[0];
    const totalSteps = work.domain === 'workstation' || work.domain === 'cafe-bar' ? 3 : 2;
    const stepNum = Math.min(totalSteps, work.step + 1);
    const pct = Math.min(100, Math.round((Math.min(work.step, totalSteps) / totalSteps) * 100));
    const payBadge = activeRole
      ? `€${activeRole.wagePerHour}/h${work.earnedTotal > 0 ? ` · +€${work.earnedTotal}` : ''}`
      : work.earnedTotal > 0
        ? `+€${work.earnedTotal}`
        : '';
    const domainTitle =
      work.domain === 'workstation'
        ? labels.workstation
        : work.domain === 'cafe-bar'
          ? work.cafeMode === 'shop-clerk'
            ? 'Shop Clerk Counter'
            : labels.cafe
          : work.domain === 'desk'
            ? work.deskMode === 'study'
              ? labels.study
              : work.deskMode === 'ledger'
                ? labels.ledger
                : labels.desk
            : labels.gym;
    return { work, labels, workstations, processes, roles, activeRole, totalSteps, stepNum, pct, payBadge, domainTitle };
  });

  function exitWork() {
    session.mutate((g) => {
      cancelWorkLive(g, g.player.id);
      cancelLiveInteraction(g, g.player.id);
    });
    notice = '';
  }

  function onWorkKeyDown(e: KeyboardEvent) {
    if (e.key !== 'Escape' || !view) return;
    const target = e.target as HTMLElement | null;
    if (target && /^(INPUT|SELECT|TEXTAREA)$/i.test(target.tagName)) return;
    e.preventDefault();
    exitWork();
  }

  function pickPlayMode(mode: WorldVerbPlayMode) {
    session.mutate((g) => {
      setWorkPlayMode(g, g.player.id, mode);
    });
    notice = '';
  }

  function pickRole(e: Event) {
    const id = (e.currentTarget as HTMLSelectElement).value;
    if (!id) return;
    session.mutate((g) => {
      setWorkRole(g, g.player.id, id);
    });
  }

  function pickWs(e: Event) {
    const id = (e.currentTarget as HTMLSelectElement).value;
    session.mutate((g) => {
      selectWorkstationDef(g, g.player.id, id);
    });
    atmosphereAudio.playFoley('craft-tap');
    notice = '';
  }

  function pickProc(e: Event) {
    const id = (e.currentTarget as HTMLSelectElement).value;
    session.mutate((g) => {
      selectWorkstationProcess(g, g.player.id, id);
    });
    notice = '';
  }

  function doStageStock() {
    session.mutate((g) => {
      const res = stageWorkstationStock(g, g.player.id);
      notice = res.message;
    });
    atmosphereAudio.playFoley('craft-tap');
  }

  function advanceWs(finish = false) {
    session.mutate((g) => {
      const res = stepWorkstationLive(g, g.player.id, { finish });
      notice = res.message;
    });
    atmosphereAudio.playFoley('anvil-strike');
  }

  function pickCafeMode(mode: CafeMode) {
    session.mutate((g) => {
      setCafeMode(g, g.player.id, mode);
    });
    atmosphereAudio.playFoley(mode === 'barista' ? 'espresso-steam' : 'craft-tap');
    notice = '';
  }

  function advanceCafe(finish = false) {
    session.mutate((g) => {
      const res = stepCafeBarLive(g, g.player.id, { finish });
      notice = res.message;
    });
    atmosphereAudio.playFoley('register-chime');
  }

  function pickDeskMode(mode: DeskMode) {
    session.mutate((g) => {
      setDeskMode(g, g.player.id, mode);
    });
    atmosphereAudio.playFoley('key-clack');
    notice = '';
  }

  function advanceDesk(finish = false) {
    session.mutate((g) => {
      const res = stepDeskLive(g, g.player.id, { finish });
      notice = res.message;
    });
    atmosphereAudio.playFoley('key-clack');
  }

  function pickWorkoutMode(mode: WorkoutMode) {
    session.mutate((g) => {
      setWorkoutMode(g, g.player.id, mode);
    });
    atmosphereAudio.playFoley('gym-rep');
    notice = '';
  }

  function advanceWorkout(finish = false) {
    session.mutate((g) => {
      const res = stepWorkoutLive(g, g.player.id, { finish });
      notice = res.message;
    });
    atmosphereAudio.playFoley('gym-rep');
  }
</script>

<svelte:window onkeydown={onWorkKeyDown} />

{#if view}
  <aside class="work-dock" class:collapsed={dockCollapsed} aria-label={view.domainTitle} data-testid="live-work-overlay">
    <div class="wd-head">
      <button type="button" class="wd-toggle" onclick={() => (dockCollapsed = !dockCollapsed)} aria-expanded={!dockCollapsed}>
        <strong>{view.domainTitle}</strong>
        <span>{dockCollapsed ? 'Expand' : 'Hide'}</span>
      </button>
    </div>

    {#if !dockCollapsed}
      <div class="wd-body">
        <div class="wd-progress-head" data-testid="work-progress-bar">
          <span>{view.work.domain === 'workout' ? 'Set' : 'Step'} {view.stepNum}/{view.totalSteps}</span>
          {#if view.payBadge && view.work.domain !== 'workout'}
            <strong class="wd-pay">{view.payBadge}</strong>
          {/if}
        </div>
        <div class="wd-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={view.pct}>
          <i style="width:{view.pct}%"></i>
        </div>
        <div class="wd-pills" role="group" aria-label="WorldVerb play mode">
          {#each PLAY_MODES as pm}
            <button type="button" class:active={view.work.playMode === pm.id} onclick={() => pickPlayMode(pm.id)}>{pm.label}</button>
          {/each}
        </div>

        {#if view.roles.length > 0 && view.work.domain !== 'workout'}
          <label class="wd-row">
            <span>Role</span>
            <select value={view.work.roleId ?? view.activeRole?.id ?? ''} onchange={pickRole} aria-label="Job role">
              {#each view.roles as r}
                <option value={r.id}>{r.title} (€{r.wagePerHour}/h)</option>
              {/each}
            </select>
          </label>
        {/if}

        {#if view.work.domain === 'workstation'}
          <label class="wd-row">
            <span>Station</span>
            <select value={view.work.workstationDefId ?? ''} onchange={pickWs} aria-label="Workstation">
              {#each view.workstations as ws}
                <option value={ws.id}>{ws.label}</option>
              {/each}
            </select>
          </label>
          {#if view.processes.length > 0}
            <label class="wd-row">
              <span>Batch</span>
              <select value={view.work.processId ?? ''} onchange={pickProc} aria-label="Process batch">
                {#each view.processes as p}
                  <option value={p.id}>{p.label}</option>
                {/each}
              </select>
            </label>
          {/if}
          <div class="wd-meta">
            Stock: {view.work.stockStaged ? 'Staged on bench' : 'Ready to stage'} · Batches: {view.work.batchesDone}
          </div>
          <div class="wd-actions">
            {#if !view.work.stockStaged && view.work.playMode === 'hands-on'}
              <button type="button" onclick={doStageStock}>Stage Stock</button>
            {/if}
            <button type="button" class="primary" onclick={() => advanceWs(false)}>
              {view.work.playMode === 'managed'
                ? 'Run Shift'
                : view.work.playMode === 'queued'
                  ? 'Queue Batch'
                  : view.work.step >= 2
                    ? 'Collect Batch'
                    : 'Work Step'}
            </button>
            <button type="button" onclick={() => advanceWs(true)}>Finish</button>
            <button type="button" data-testid="work-live-done-btn" onclick={exitWork}>Done (Esc)</button>
          </div>
        {:else if view.work.domain === 'cafe-bar'}
          <div class="wd-pills" role="group" aria-label="Counter mode">
            <button type="button" class:active={view.work.cafeMode === 'barista'} onclick={() => pickCafeMode('barista')}>Barista Pour</button>
            <button type="button" class:active={view.work.cafeMode === 'shop-clerk'} onclick={() => pickCafeMode('shop-clerk')}>Shop Clerk</button>
          </div>
          <div class="wd-meta">{view.work.drinkKind ?? view.labels.drink}</div>
          <div class="wd-actions">
            <button type="button" class="primary" onclick={() => advanceCafe(false)}>
              {view.work.playMode === 'managed'
                ? 'Run Shift'
                : view.work.step === 0
                  ? view.work.cafeMode === 'shop-clerk'
                    ? 'Restock'
                    : 'Pour Drink'
                  : view.work.step === 1
                    ? 'Serve Patron'
                    : 'Ring Up Till'}
            </button>
            <button type="button" data-testid="work-quick-finish-btn" onclick={() => advanceCafe(true)}>Quick Finish</button>
            <button type="button" onclick={() => ui.open('shop', null)}>Shop Menu</button>
            <button type="button" data-testid="work-live-done-btn" onclick={exitWork}>Done (Esc)</button>
          </div>
        {:else if view.work.domain === 'desk'}
          <div class="wd-pills" role="group" aria-label="Desk activity">
            <button type="button" class:active={view.work.deskMode === 'computer'} onclick={() => pickDeskMode('computer')}>Computer</button>
            <button type="button" class:active={view.work.deskMode === 'study'} onclick={() => pickDeskMode('study')}>Study</button>
            <button type="button" class:active={view.work.deskMode === 'ledger'} onclick={() => pickDeskMode('ledger')}>Ledger</button>
          </div>
          <div class="wd-meta">
            {#if view.work.deskMode === 'study'}
              Skill focus: {(view.work.studySkillId ?? 'skill.making').replace(/^skill\./, '')}
            {:else if view.work.deskMode === 'ledger'}
              Balance books &amp; accounts
            {:else}
              Remote freelance work block
            {/if}
          </div>
          <div class="wd-actions">
            <button type="button" class="primary" onclick={() => advanceDesk(false)}>
              {view.work.step >= 1 ? 'Complete Block' : 'Work Step'}
            </button>
            <button type="button" onclick={() => advanceDesk(true)}>Finish</button>
            <button type="button" data-testid="work-live-done-btn" onclick={exitWork}>Done (Esc)</button>
          </div>
        {:else if view.work.domain === 'workout'}
          <div class="wd-pills" role="group" aria-label="Training mode">
            <button type="button" class:active={view.work.workoutMode === 'weights'} onclick={() => pickWorkoutMode('weights')}>
              {view.labels.weights}
            </button>
            <button type="button" class:active={view.work.workoutMode === 'yoga'} onclick={() => pickWorkoutMode('yoga')}>{view.labels.yoga}</button>
            <button type="button" class:active={view.work.workoutMode === 'sparring'} onclick={() => pickWorkoutMode('sparring')}>
              {view.labels.sparring}
            </button>
          </div>
          <div class="wd-meta">Reps completed: {view.work.repsDone ?? 0}</div>
          <div class="wd-actions">
            <button type="button" class="primary" onclick={() => advanceWorkout(false)}>
              {view.work.step >= 1 ? 'Finish Set' : 'Next Set'}
            </button>
            <button type="button" onclick={() => ui.open('train', null)}>Workout Planner</button>
            <button type="button" data-testid="work-live-done-btn" onclick={exitWork}>Done (Esc)</button>
          </div>
        {/if}

        {#if notice}
          <p class="wd-notice" aria-live="polite">{notice}</p>
        {/if}
      </div>
    {/if}
  </aside>
{/if}

<style>
  .work-dock {
    position: fixed;
    top: 9rem;
    right: 0.9rem;
    z-index: 36;
    width: min(296px, calc(100vw - 1.5rem));
    max-height: calc(100vh - 14.5rem);
    overflow-y: auto;
    border-radius: 12px;
    border: 1px solid rgba(240, 196, 106, 0.55);
    background: rgba(15, 23, 42, 0.9);
    backdrop-filter: blur(8px);
    color: #f1f5f9;
    box-shadow: 0 12px 30px rgba(0, 0, 0, 0.42);
    pointer-events: auto;
  }
  .work-dock.collapsed {
    width: auto;
    max-width: 15rem;
    overflow: hidden;
  }
  .wd-head {
    padding: 0.42rem 0.65rem;
    border-bottom: 1px solid rgba(255, 255, 255, 0.1);
  }
  .work-dock.collapsed .wd-head {
    border-bottom: none;
  }
  .wd-toggle {
    width: 100%;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.65rem;
    background: none;
    border: none;
    color: inherit;
    font-size: 0.8rem;
    padding: 0;
    cursor: pointer;
  }
  .wd-toggle span {
    font-size: 0.68rem;
    color: #f0c46a;
  }
  .wd-body {
    padding: 0.55rem 0.65rem 0.68rem;
    display: grid;
    gap: 0.45rem;
  }
  .wd-meta {
    font-size: 0.72rem;
    color: #cbd5e1;
  }
  .wd-progress-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.45rem;
    font-size: 0.71rem;
    color: #cbd5e1;
  }
  .wd-pay {
    color: #86efac;
    font-weight: 700;
  }
  .wd-progress {
    height: 6px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.14);
    overflow: hidden;
  }
  .wd-progress i {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: linear-gradient(90deg, #f0c46a, #38bdf8);
    transition: width 180ms ease;
  }
  @media (prefers-reduced-motion: reduce) {
    .wd-progress i {
      transition: none;
    }
  }
  .wd-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }
  .wd-pills button,
  .wd-actions button,
  .wd-row select {
    border-radius: 7px;
    border: 1px solid rgba(255, 255, 255, 0.18);
    background: rgba(255, 255, 255, 0.07);
    color: #f1f5f9;
    font-size: 0.72rem;
    padding: 0.24rem 0.5rem;
    cursor: pointer;
  }
  .wd-pills button.active {
    border-color: #38bdf8;
    background: rgba(56, 189, 248, 0.22);
    color: #e0f2fe;
    font-weight: 700;
  }
  .wd-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .wd-actions button.primary {
    border-color: transparent;
    background: var(--sodium, #f0c46a);
    color: #111827;
    font-weight: 700;
  }
  .wd-row {
    display: grid;
    grid-template-columns: 3.4rem minmax(0, 1fr);
    align-items: center;
    gap: 0.4rem;
    font-size: 0.72rem;
  }
  .wd-row select {
    width: 100%;
    min-width: 0;
  }
  .wd-notice {
    margin: 0;
    font-size: 0.7rem;
    color: #fde68a;
  }
  @media (max-width: 640px) {
    .work-dock {
      top: auto;
      bottom: 8.6rem;
      right: 0.6rem;
      width: min(264px, calc(100vw - 1.2rem));
      max-height: 46vh;
    }
  }
</style>
