<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { PairSession } from '../lib/studio/pair-session.svelte';
  import ChoreographyComposer from './ChoreographyComposer.svelte';
  import {
    cueLimit,
    readCues,
    writeCues,
    pairLayouts,
    pairMotions,
    extraPairMotions,
    groupLayouts,
    indexForSlot,
    placementControls,
    slotForIndex,
    loadPair,
    writePair,
    type ActorSlot,
  } from '../lib/studio/pair';
  let {
    session: s,
    stop,
    preferredActionId = '',
    modClips = [],
    actorAge = 18,
    includeAdult = false,
  }: {
    session: PairSession;
    stop: () => void;
    preferredActionId?: string;
    modClips?: readonly { id: string; label: string }[];
    actorAge?: number;
    includeAdult?: boolean;
  } = $props();
  let newLinkFrom = $state<ActorSlot>('A');
  let newLinkTo = $state<ActorSlot>('B');
  let newLinkAction = $state('');
  const slotOptions = $derived(Array.from({ length: Math.max(2, s.actorCount) }, (_, i) => slotForIndex(i)));
  const linkOptions = $derived.by(() => {
    // Discovery depends on the live roots, including those created on the next stage frame.
    void s.rosterVersion;
    return s.actionsForPair(newLinkFrom, newLinkTo);
  });
  $effect(() => {
    const active = (slot: ActorSlot) => {
      const idx = indexForSlot(slot);
      return idx >= 0 && idx < s.actorCount;
    };
    if (!active(newLinkFrom)) newLinkFrom = 'A';
    if (!active(newLinkTo)) newLinkTo = 'B';
    const opts = linkOptions;
    if (!opts.length) {
      newLinkAction = '';
    } else if (!opts.some((a) => a.id === newLinkAction)) {
      newLinkAction = opts[0]!.id;
    }
  });
  const doc = $derived(s.doc);
  let message = $state(''),
    text = $state('');
  let duration = $state(1800),
    sequence = $state(''),
    cueNote = $state(''),
    alignNote = $state('');
  function stopCycle() {
    s.stopCycle();
  }
  onDestroy(stopCycle);

  function enableBothAndAlign() {
    stopCycle();
    if (s.separated) s.returnToMarks();
    s.allowA = true;
    s.allowB = true;
    s.gesture = 'custom';
    s.keepApart = false;
    if (!s.action && s.actions.length) {
      const matched = preferredActionId ? s.actions.find((a) => a.id === preferredActionId || a.id.endsWith(':' + preferredActionId)) : undefined;
      s.action = matched ? matched.id : s.actions[0]!.id;
    }
    const staged = s.action ? s.stageAction() : false;
    alignNote = staged ? 'Both enabled & pose staged — aligning…' : 'Both enabled — aligning…';
    const runAlign = () => {
      if (!s.allowA || !s.allowB || !s.action) return;
      const ok = s.align();
      alignNote = ok
        ? 'Both enabled, staged & aligned. Use depth/cycle controls or X-Ray to inspect.'
        : 'Both enabled & staged. Click Align anchors once the pose settles.';
    };
    if (staged) setTimeout(runAlign, 380);
    else requestAnimationFrame(() => requestAnimationFrame(runAlign));
  }

  function loadSequence() {
    stopCycle();
    try {
      const cues = readCues(sequence);
      s.setCues(cues);
      s.release();
      cueNote = 'Sequence loaded. Contact is off.';
    } catch {
      cueNote = 'Check the sequence format, durations and placement fields.';
    }
  }
  function permission(actor: 'A' | 'B', allowed: boolean) {
    if (!allowed) {
      stopCycle();
      s.withdraw();
    }
    if (actor === 'A') s.allowA = allowed;
    else s.allowB = allowed;
    params = {};
    alignNote = '';
  }
  let params = $state<Record<string, number | string>>({});
  let actionCategoryFilter = $state<'all' | 'foreplay' | 'activity' | 'aftercare'>('all');
  const actionCategories = [
    { id: 'all', label: 'All' },
    { id: 'foreplay', label: 'Foreplay' },
    { id: 'activity', label: 'Activity' },
    { id: 'aftercare', label: 'Aftercare' },
  ] as const;
  const filteredActions = $derived.by(() => {
    if (actionCategoryFilter === 'all') return s.actions;
    return s.actions.filter((a) => ((a as { category?: string }).category ?? 'activity') === actionCategoryFilter);
  });
  function adjust(id: string, value?: number | string) {
    const note = s.adjust(id, value);
    if (note !== null && value !== undefined) params[id] = value;
    alignNote = note ?? 'Control unavailable. Check the action and both permissions.';
  }
  const parts: Record<string, string> = {
    'lWrist-lElbow': 'left forearm',
    'rWrist-rElbow': 'right forearm',
    'lElbow-lShoulder': 'left upper arm',
    'rElbow-rShoulder': 'right upper arm',
    'lHip-lKnee': 'left thigh',
    'rHip-rKnee': 'right thigh',
    'lKnee-lAnkle': 'left shin',
    'rKnee-rAnkle': 'right shin',
    'lHip-rHip': 'hips',
    'lShoulder-rShoulder': 'shoulders',
    'neck-head': 'head',
    trunk: 'torso',
  };
  let pairContact: HTMLSelectElement;
  function bodyResponse() {
    s.gesture = 'custom';
    pairContact.focus({ preventScroll: true });
  }
  function partName(id: string) {
    return parts[id] ?? id.replace(/^fin · /, 'tail fin ').replace(' · ', ' ');
  }
  function apply() {
    try {
      loadPair(doc, text);
      s.release();
      message = 'Placement loaded. Contact is off.';
    } catch {
      message = 'Check the file version, fields, ranges and motions. Nothing was applied.';
    }
  }
  function preview(id: string, label: string, n: number) {
    if (!doc.pending) doc.begin(label);
    doc.preview({ [id]: n });
  }
</script>

<div class="pair">
  <div class="row">
    <strong><span class="teal">A</span> {s.figures ? 'Capture' : 'Lab'} · <span class="coral">B</span> {s.figures ? 'Lab' : s.partner}</strong>
    <button type="button" onclick={stop}>Stop preview</button>
  </div>
  <section class="measurement" aria-label="Body spacing" class:overlap={s.incomplete || !!s.reading?.overlaps}>
    <div class="row"><strong data-pair-gap>{s.gap}</strong><span data-pair-clock>{s.seconds.toFixed(2)} s</span></div>
    {#if s.incomplete}
      <div role="status">Some body parts could not be measured. Only known overlaps are shown.</div>
    {/if}
    {#if s.reading}
      <div class="row">
        <div class="closest">
          {#each [s.reading.first, s.reading.second] as part, i}
            {@const slot = s.reading.slots?.[i] ?? (i ? 'B' : 'A')}
            <span><b class:teal={slot === 'A'} class:coral={slot === 'B'}>{slot}</b> {partName(part)}</span>
          {/each}
        </div>
        <span class="count" title="Overlapping collision shapes between these two actors">
          {s.reading.overlaps}
          {s.reading.overlaps === 1 ? 'overlap' : 'overlaps'}
        </span>
      </div>
    {/if}
    <div class="row">
      <label><input type="checkbox" bind:checked={s.overlay} /> Highlight closest parts</label>
      <label><input type="checkbox" bind:checked={s.nativePlayback} /> Native resolution in motion</label>
    </div>
  </section>
  <div class="row">
    <label>
      <input
        type="checkbox"
        checked={s.allowA}
        disabled={s.phaseA || (s.separated && !s.allowA)}
        onchange={(e) => permission('A', e.currentTarget.checked)}
      /> Allow A
    </label>
    <label>
      <input
        type="checkbox"
        checked={s.allowB}
        disabled={s.phaseB || (s.separated && !s.allowB)}
        onchange={(e) => permission('B', e.currentTarget.checked)}
      /> Allow B
    </label>
    <button
      type="button"
      disabled={!s.canRelease}
      onclick={() => {
        stopCycle();
        s.release(true);
        alignNote = '';
        params = {};
      }}
    >
      Release contact
    </button>
    {#if s.actions.length}
      <button type="button" disabled={s.playingCues} onclick={enableBothAndAlign}> Enable both &amp; Align </button>
    {/if}
  </div>
  <div class="row">
    {#if s.separated}
      <span role="status">Separated · placement unchanged</span>
      <button type="button" onclick={() => s.returnToMarks()}>Return to placement</button>
    {/if}
    <span role="status">
      {s.phaseA || s.phaseB
        ? 'Ghost passes through · touch off'
        : s.unresolved
          ? 'Contact suspended'
          : s.allowA && s.allowB
            ? s.gestureIssue
              ? 'Body response only'
              : 'Contact active'
            : 'Contact off'}
    </span>
    <select
      bind:this={pairContact}
      aria-label="Pair contact"
      aria-describedby={s.gestureIssue ? 'pair-issue' : undefined}
      disabled={s.phaseA || s.phaseB || !s.allowA || !s.allowB || !!s.action}
      bind:value={s.gesture}
    >
      <option value="custom">Body response</option><option value="handshake">Handshake</option><option value="high-five">High five</option>
      <option value="spell-exchange">Spell exchange · palm to palm</option>
      {#if s.canGreet}<option value="tentacle-greeting">Tentacle greeting · A to B’s palm</option>{/if}
    </select>
  </div>
  {#if s.gestureIssue}
    <div class="row issue">
      <span role="status" id="pair-issue" data-gesture-issue>{s.gestureIssue}</span>
      <button type="button" onclick={bodyResponse}>Use body response</button>
    </div>
  {/if}
  <div class="row">
    <label title="Requires both actors. Moves each actor equally while preserving the authored offsets.">
      <input type="checkbox" disabled={!s.allowA || !s.allowB} bind:checked={s.keepApart} /> Keep bodies apart
    </label>
    <span data-pair-spacing>
      {#if s.phaseA || s.phaseB}Change ghost touch in Character to allow contact{:else if !s.allowA || !s.allowB}Requires both actors{:else if s.unresolved}No
        clear fit · colliders off{:else if s.keepApart}Temporary +{s.extraMm.toFixed(1)} mm{:else}Inspect only{/if}
    </span>
  </div>
  {#if s.actions.length}
    <section>
      <div class="row" role="group" aria-label="Pair action category">
        {#each actionCategories as cat (cat.id)}
          <button
            type="button"
            class:active-cat={actionCategoryFilter === cat.id}
            aria-pressed={actionCategoryFilter === cat.id}
            onclick={() => (actionCategoryFilter = cat.id)}
          >
            {cat.label}
          </button>
        {/each}
      </div>
      <label>
        Pair action
        <select
          aria-label="Pair action"
          disabled={!s.allowA || !s.allowB}
          bind:value={s.action}
          onchange={() => {
            stopCycle();
            s.gesture = 'custom';
            params = {};
            alignNote = '';
          }}
        >
          <option value="">None</option>
          {#if actionCategoryFilter !== 'all'}
            {#each filteredActions as action (action.id)}<option value={action.id}>{action.label}</option>{/each}
          {:else}
            {#each ['foreplay', 'activity', 'aftercare'] as cat}
              {@const groupList = s.actions.filter((a) => ((a as { category?: string }).category ?? 'activity') === cat)}
              {#if groupList.length}
                <optgroup label={cat[0]!.toUpperCase() + cat.slice(1)}>
                  {#each groupList as action (action.id)}<option value={action.id}>{action.label}</option>{/each}
                </optgroup>
              {/if}
            {/each}
            {@const uncategorized = s.actions.filter(
              (a) => !['foreplay', 'activity', 'aftercare'].includes((a as { category?: string }).category ?? 'activity'),
            )}
            {#each uncategorized as action (action.id)}<option value={action.id}>{action.label}</option>{/each}
          {/if}
        </select>
      </label>
      {#if s.action}
        <span data-pair-action>{s.status}</span>
        {#each s.actions.find((x) => x.id === s.action)?.controls ?? [] as control (control.id)}
          {#if control.kind === 'choice'}
            {@const curChoice = String(params[control.id] ?? control.initial ?? control.options?.[0] ?? '')}
            <label>
              {control.label}
              <select aria-label={control.label} value={curChoice} onchange={(event) => adjust(control.id, event.currentTarget.value)}>
                {#each control.options ?? [] as opt}
                  <option value={opt}>{opt[0]!.toUpperCase() + opt.slice(1)}</option>
                {/each}
              </select>
            </label>
          {:else if control.kind === 'range'}
            {@const value = Number(params[control.id] ?? control.initial)}
            <div>
              <div class="row">
                <label>
                  {control.label}
                  <input
                    type="number"
                    aria-label={control.label + ' value'}
                    min={control.min}
                    max={control.max}
                    step="1"
                    {value}
                    onchange={(event) => {
                      adjust(control.id, event.currentTarget.valueAsNumber);
                      event.currentTarget.value = String(params[control.id] ?? control.initial);
                    }}
                  />
                  {control.unit ?? ''}
                </label>
                <button type="button" aria-label={'Reset ' + control.label} onclick={() => adjust(control.id, control.initial)}>Reset</button>
              </div>
              <input
                type="range"
                aria-label={control.label}
                min={control.min}
                max={control.max}
                step="1"
                {value}
                oninput={(event) => adjust(control.id, event.currentTarget.valueAsNumber)}
              />
            </div>
          {:else}
            <button type="button" onclick={() => adjust(control.id)}>{control.label}</button>
          {/if}
          {#if control.help}<small>{control.help}</small>{/if}
        {/each}
        {#if s.actions.find((x) => x.id === s.action)?.placement}
          <button
            type="button"
            disabled={s.playingCues || s.keepApart}
            onclick={() =>
              (alignNote = s.stageAction() ? 'Let the pose settle, then align. Check supports and clearance.' : 'Starting pose unavailable.')}
          >
            Stage suggested pose
          </button>
        {/if}
        <button
          type="button"
          disabled={s.keepApart || s.playingCues}
          onclick={() => {
            stopCycle();
            alignNote = s.align() ? 'Applied nearest placement. Check clearance.' : 'Check direction, distance and anchor support.';
          }}
        >
          Align anchors
        </button>
        <div class="row" data-testid="pair-motion-cycle">
          <button
            type="button"
            disabled={!s.permittedAction || s.keepApart || s.playingCues || s.separated}
            aria-pressed={s.continuousMotion}
            onclick={() => (s.continuousMotion ? stopCycle() : s.startCycle())}
          >
            {s.continuousMotion ? 'Stop motion cycle' : 'Play motion cycle'}
          </button>
          <label>
            Speed {s.cycleSpeed.toFixed(1)}×
            <input type="range" aria-label="Motion cycle speed" min="0.4" max="2.0" step="0.1" bind:value={s.cycleSpeed} />
          </label>
          <label>
            Travel {s.cycleTravel} mm
            <input type="range" aria-label="Motion cycle stroke" min="10" max="70" step="2" bind:value={s.cycleTravel} />
          </label>
        </div>
        {#if s.continuousMotion}
          <small data-cycle-offset>
            {s.paused ? 'Paused · press Play to resume' : 'Preview'} · Depth {s.cycleOffset > 0 ? '+' : ''}{s.cycleOffset} mm from placement
          </small>
        {:else}
          <small>Follows playback. Your saved placement stays fixed.</small>
        {/if}
        <span role="status">{alignNote}</span>
      {/if}
    </section>
  {/if}
  <label><input type="checkbox" bind:checked={s.brace} /> Support raised poses</label>
  <small>Fits the feet and adds a hand rest when All fours is 150–550 mm above Stand.</small>
  <label><input type="checkbox" bind:checked={s.plantFeet} /> Plant feet during idle and talk</label>
  <label><input type="checkbox" bind:checked={s.fitReach} /> Fit gestures to arm reach</label>
  {#if s.reachGapMm !== null && s.reachGapMm > 0}
    <span data-reach-gap>Beyond reach by {Math.ceil(s.reachGapMm)} mm. Bring the actors closer.</span>
  {/if}
  {#if s.reachMm !== null}<span>{s.gesture === 'tentacle-greeting' ? 'Tip to palm' : 'Worst wrist error'} {s.reachMm.toFixed(1)} mm</span>{/if}
  <label><input type="checkbox" bind:checked={s.supportGuides} /> Show support guides</label>
  {#if s.supportGuides && s.support}
    <section>
      <div><span class="teal">A</span> {s.support.first} · <span class="coral">B</span> {s.support.second}</div>
      <div class="row">
        <span data-support>Height difference {Math.round(s.support.differenceMm)} mm</span>
        <button
          type="button"
          disabled={s.playingCues || Math.abs(s.support.liftMm) > 1500 || s.support.liftMm === s.values['pair.y']}
          onclick={() => s.levelSupports()}
        >
          Match support height
        </button>
      </div>
      {#if s.support.brace}
        <div data-brace-fit>
          Hand rest {s.support.brace.restMm} mm · Step {s.support.brace.stepMm} mm · Wrist error {s.support.brace.wristMm.toFixed(1)} mm
        </div>
        <small>Heights are measured from the shared floor. Wrist error is the larger distance to the two targets.</small>
      {/if}
      <small>
        Rings estimate the lowest supporting joints. Pause on a settled pose to adjust B. Clothing and furniture can change the actual contact point.
      </small>
    </section>
  {/if}
  <label><input type="checkbox" bind:checked={s.showPerformance} /> Show frame timing</label>
  {#if s.showPerformance}
    <span data-pair-rate>
      {s.paused ? 'Paused' : s.fps ? s.fps.toFixed(1) + ' FPS · 95th percentile ' + s.p95.toFixed(1) + ' ms' : 'Measuring frames…'}
    </span>
  {/if}
  {#if s.swept}<section class="overlap">
      Possible crossing between frames. Check the transition.
      <button type="button" onclick={() => (s.swept = false)}>Dismiss warning</button>
    </section>{/if}
  <details>
    <summary>Pair sequence · {s.cues.length}/{cueLimit}</summary>
    <p>
      Each cue eases into the next placement. Motion changes at the cue boundary. The last cue holds. Ending playback restores the editor and releases
      contact.
    </p>
    <div class="row">
      <label>Cue length (ms) <input type="number" min="250" max="30000" step="1" bind:value={duration} /></label>
      <button
        type="button"
        disabled={s.playingCues || s.cues.length >= cueLimit || !Number.isSafeInteger(duration) || duration < 250 || duration > 30000}
        onclick={() => {
          s.setCues([...s.cues, { durationMs: duration, placement: doc.current }]);
          cueNote = 'Cue added.';
        }}
      >
        Capture cue
      </button>
    </div>
    <div class="row">
      {#if s.playingCues}
        <span data-pair-cue>Cue {s.cueIndex + 1} of {s.cues.length}</span>
        <button type="button" onclick={() => s.stopCues()}>End sequence</button>
      {:else}
        <button type="button" disabled={!s.cues.length} onclick={() => s.playCues()}>Play cues</button>
        <button type="button" disabled={!s.cues.length} onclick={() => s.setCues(s.cues.slice(0, -1))}>Remove last cue</button>
      {/if}
    </div>
    {#if !s.playingCues}
      <div class="row">
        {#each s.cues as cue, i}
          <button
            type="button"
            onclick={() => {
              s.release();
              doc.setMany(cue.placement, 'Recall cue');
              duration = cue.durationMs;
            }}
          >
            Cue {i + 1} · {cue.durationMs} ms
          </button>
        {/each}
      </div>
      <textarea aria-label="Pair sequence JSON" rows="3" bind:value={sequence}></textarea>
      <div class="row">
        <button
          type="button"
          disabled={!s.cues.length}
          onclick={() => {
            sequence = writeCues(s.cues);
            cueNote = 'Ready to copy.';
          }}
        >
          Export sequence
        </button>
        <button type="button" onclick={loadSequence}>Load sequence</button>
      </div>
      <span role="status">{cueNote}</span>
    {/if}
  </details>
  {#if !s.playingCues}
    <div class="row">
      <button type="button" disabled={!s.history.undo} title={s.history.previous} onclick={() => doc.undo()}>Undo</button>
      <button type="button" disabled={!s.history.redo} title={s.history.next} onclick={() => doc.redo()}>Redo</button>
      <button type="button" onclick={() => doc.resetAll()}>Reset placement</button>
    </div>
    <div class="grid">
      {#each pairLayouts as layout}
        <button type="button" onclick={() => doc.setMany(layout.values, layout.label)}>{layout.label}</button>
      {/each}
      {#each ['A', 'B'] as actor}
        {@const id = 'pair.motion' + actor}
        <label>
          Motion {actor}
          <select aria-label={'Motion ' + actor} value={String(s.values[id])} onchange={(e) => doc.set(id, e.currentTarget.value)}>
            {#each pairMotions as [value, label]}<option {value}>{label}</option>{/each}
          </select>
        </label>
      {/each}
      {#if modClips.length > 0}
        <label>
          Clip A
          <select aria-label="Clip A" bind:value={s.modAnimA}>
            <option value="">Base Motion</option>
            {#each modClips as c (c.id)}<option value={c.id}>{c.label}</option>{/each}
          </select>
        </label>
        <label>
          Clip B
          <select aria-label="Clip B" bind:value={s.modAnimB}>
            <option value="">Base Motion</option>
            {#each modClips as c (c.id)}<option value={c.id}>{c.label}</option>{/each}
          </select>
        </label>
      {/if}
    </div>
    {#each placementControls as d}
      {@const n = Number((s.separated || s.continuousMotion ? doc.current : s.values)[d.id])}
      <div>
        <div class="row">
          <label for={d.id}>{d.label} ({d.unit})</label>
          <input
            type="number"
            aria-label={d.label + ' value'}
            min={d.min}
            max={d.max}
            step={d.step}
            value={n}
            onchange={(e) => {
              const field = e.currentTarget;
              if (field.validity.valid && field.value !== '') doc.set(d.id, field.valueAsNumber);
              else {
                field.reportValidity();
                field.value = String(n);
              }
            }}
            required
          />
          <button type="button" aria-label={'Reset ' + d.label} disabled={n === d.default} onclick={() => doc.reset(d.id)}>Reset</button>
        </div>
        <input
          id={d.id}
          type="range"
          min={d.min}
          max={d.max}
          step={d.step}
          value={n}
          oninput={(e) => preview(d.id, d.label, e.currentTarget.valueAsNumber)}
          onchange={() => doc.commit()}
          onblur={() => doc.commit()}
          onpointercancel={() => doc.cancel()}
        />
      </div>
    {/each}
    <details>
      <summary>Placement JSON</summary>
      <p>Only offsets, angles and motions are shared. Loading a placement releases contact.</p>
      <textarea aria-label="Pair placement JSON" rows="6" bind:value={text}></textarea>
      <div class="row">
        <button
          type="button"
          onclick={() => {
            text = writePair(doc);
            message = 'Ready to copy.';
          }}
        >
          Export placement
        </button>
        <button type="button" onclick={apply}>Apply placement</button>
      </div>
      <span role="status">{message}</span>
    </details>
  {/if}
  <section class="group-staging" data-testid="pair-group-staging">
    <div class="row">
      <strong>Group Staging (Dynamic {s.actorCount}-Actor)</strong>
      <div class="row" role="group" aria-label="Actor count">
        {#each [2, 3, 4, 6] as count (count)}
          <button
            type="button"
            class:active-cat={s.actorCount === count}
            aria-pressed={s.actorCount === count}
            onclick={() => s.setActorCount(count)}
          >
            {count}
          </button>
        {/each}
        <button type="button" onclick={() => s.addActor()}>+ Actor</button>
        <button type="button" disabled={s.actorCount <= 2} onclick={() => s.removeActor()}>− Actor</button>
      </div>
    </div>
    <div class="row">
      <label>
        Furniture anchor
        <select aria-label="Furniture anchor" bind:value={s.furniture}>
          <option value="none">None (floor)</option>
          <option value="bed">Bed</option>
          <option value="couch">Couch</option>
          <option value="chair">Chair</option>
          <option value="bench">Bench</option>
          <option value="table">Table</option>
          <option value="wall">Wall</option>
        </select>
      </label>
      <label>
        <input type="checkbox" bind:checked={s.autoSolveChoreography} /> Auto-solve IK &amp; LOD
      </label>
    </div>
    {#if s.lodAssignments.length > 0}
      <div class="row" aria-label="Actor LOD tiers">
        {#each s.lodAssignments as lod (lod.slotId)}
          <small><b>{lod.slotId}</b>: {lod.tier}</small>
        {/each}
      </div>
    {/if}
    <div class="row">
      {#each groupLayouts as preset (preset.id)}
        <button type="button" disabled={s.playingCues} onclick={() => s.applyGroupLayout(preset)}>{preset.label}</button>
      {/each}
    </div>
    <div class="grid">
      <label>
        <span>Scale A ({s.scaleA.toFixed(2)}x)</span>
        <input type="range" min={0.08} max={6.0} step={0.02} bind:value={s.scaleA} />
      </label>
      <label>
        <span>Scale B ({s.scaleB.toFixed(2)}x)</span>
        <input type="range" min={0.08} max={6.0} step={0.02} bind:value={s.scaleB} />
      </label>
    </div>
    {#if s.actorCount >= 3}
      {#each s.extraActors.slice(0, s.actorCount - 2) as ext (ext.id)}
        <div style="border-top:1px solid var(--line);padding-top:0.4rem;">
          <div class="row">
            <strong>Actor {ext.id} ({s.suppliedActors > indexForSlot(ext.id) ? 'Preset' : ext.partner})</strong>
            <label>
              <input type="checkbox" checked={ext.allow} onchange={(e) => s.setExtraActor(ext.id, { allow: e.currentTarget.checked })} /> Allow {ext.id}
            </label>
          </div>
          <div class="grid">
            <label>
              <span>Motion {ext.id}</span>
              <select value={ext.motion} onchange={(e) => s.setExtraActor(ext.id, { motion: e.currentTarget.value })}>
                {#each extraPairMotions as [mId, mLabel] (mId)}<option value={mId}>{mLabel}</option>{/each}
              </select>
            </label>
            {#if modClips.length > 0}
              <label>
                <span>Clip {ext.id}</span>
                <select
                  aria-label={'Clip ' + ext.id}
                  value={ext.modAnimationId ?? ''}
                  onchange={(e) => s.setExtraActor(ext.id, { modAnimationId: e.currentTarget.value || undefined })}
                >
                  <option value="">Base Motion</option>
                  {#each modClips as c (c.id)}<option value={c.id}>{c.label}</option>{/each}
                </select>
              </label>
            {/if}
            <label>
              <span>Scale {ext.id} ({ext.scale.toFixed(2)}x)</span>
              <input
                type="range"
                min={0.08}
                max={6.0}
                step={0.02}
                value={ext.scale}
                oninput={(e) => s.setExtraActor(ext.id, { scale: e.currentTarget.valueAsNumber })}
              />
            </label>
          </div>
          <div class="grid">
            <label>
              <span>X {ext.x} mm</span>
              <input
                type="range"
                min={-1800}
                max={1800}
                step={10}
                value={ext.x}
                oninput={(e) => s.setExtraActor(ext.id, { x: e.currentTarget.valueAsNumber })}
              />
            </label>
            <label>
              <span>Z {ext.z} mm</span>
              <input
                type="range"
                min={-1500}
                max={1500}
                step={10}
                value={ext.z}
                oninput={(e) => s.setExtraActor(ext.id, { z: e.currentTarget.valueAsNumber })}
              />
            </label>
            <label>
              <span>Y {ext.y} mm</span>
              <input
                type="range"
                min={-500}
                max={1500}
                step={10}
                value={ext.y}
                oninput={(e) => s.setExtraActor(ext.id, { y: e.currentTarget.valueAsNumber })}
              />
            </label>
            <label>
              <span>Turn {ext.turn}°</span>
              <input
                type="range"
                min={-180}
                max={180}
                step={1}
                value={ext.turn}
                oninput={(e) => s.setExtraActor(ext.id, { turn: e.currentTarget.valueAsNumber })}
              />
            </label>
          </div>
        </div>
      {/each}
    {/if}
    {#if s.actions.length}
      <div style="border-top:1px solid var(--line);padding-top:0.4rem;">
        <div class="row">
          <strong>Shared / Multi-Actor Slot Links</strong>
          <select aria-label="Link source slot" bind:value={newLinkFrom}>
            {#each slotOptions as sl (sl)}<option value={sl}>From {sl}</option>{/each}
          </select>
          <select aria-label="Link target slot" bind:value={newLinkTo}>
            {#each slotOptions as sl (sl)}<option value={sl}>To {sl}</option>{/each}
          </select>
          <select aria-label="Link action" bind:value={newLinkAction}>
            {#each linkOptions as a (a.id)}<option value={a.id}>{a.label}</option>{/each}
          </select>
          {#if !linkOptions.length}<span>Choose two different actors with a compatible action.</span>{/if}
          <button
            type="button"
            disabled={!linkOptions.some((a) => a.id === newLinkAction)}
            onclick={() => s.addTargetLink(newLinkFrom, newLinkTo, newLinkAction)}
          >
            Add Link
          </button>
        </div>
        {#each s.targetLinks as tl (tl.id)}
          <div class="row">
            <span>{tl.from} → {tl.to} ({tl.actionId})</span>
            <button type="button" onclick={() => s.removeTargetLink(tl.id)}>Remove</button>
          </div>
        {/each}
      </div>
    {/if}
  </section>
  <section aria-label="Choreography composer">
    <details open data-choreography-composer>
      <summary>Choreography Composer</summary>
      <ChoreographyComposer session={s} {actorAge} {includeAdult} />
    </details>
  </section>
  <p>
    Mint marks separated body shapes and amber marks overlap. The highlight follows the closest pair. Keep bodies apart temporarily moves A and B to
    clear their pose. This can separate their hands. Release restores the entered offsets. Native resolution uses fewer pixels during playback on
    standard displays. Pause for full detail. Switching tabs or pressing Escape ends the preview.
  </p>
</div>

<style>
  .pair,
  section {
    display: grid;
    gap: 0.58rem;
    min-width: 0;
    font-size: 0.89rem;
  }
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.3rem;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.4rem;
  }
  section {
    border-left: 3px solid #1db998;
    padding: 0.56rem 0.7rem;
    background: var(--sunken);
    border-radius: 0.4rem;
  }
  .measurement {
    font-variant-numeric: tabular-nums;
  }
  .measurement strong {
    font-size: 1.08rem;
  }
  .closest,
  .measurement label {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }
  .closest {
    gap: 0.85rem;
    flex-wrap: wrap;
  }
  .closest b {
    display: inline-block;
    min-width: 1.25rem;
    text-align: center;
  }
  .measurement input {
    margin: 0;
  }
  .measurement label {
    min-height: 2rem;
  }
  .count {
    font-size: 0.82rem;
  }
  .issue {
    padding: 0.55rem 0.7rem;
    border-radius: 0.4rem;
    border-left: 3px solid var(--accent);
    background: var(--sunken);
    line-height: 1.4;
    gap: 0.5rem;
  }
  .issue span {
    flex: 1 1 15rem;
  }
  .issue button {
    border-color: var(--accent);
  }
  .overlap {
    border-color: #f5a33d;
  }
  .teal,
  .coral {
    color: white;
    padding: 0.12rem 0.34rem;
    border-radius: 0.35rem;
    background: #12626c;
  }
  .coral {
    background: #a44224;
  }
  button,
  select,
  input[type='number'],
  textarea {
    min-height: 2.1rem;
    font: inherit;
    color: inherit;
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: 0.55rem;
    padding: 0.35rem 0.55rem;
    min-width: 0;
    max-width: 100%;
    box-sizing: border-box;
  }
  button,
  summary,
  select,
  input[type='range'] {
    cursor: pointer;
  }
  button.active-cat {
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  button:disabled {
    opacity: 0.55;
    cursor: default;
  }
  button:hover:enabled {
    border-color: var(--accent);
  }
  input[type='range'],
  textarea,
  .grid select {
    width: 100%;
    margin: 0;
  }
  input[type='number'] {
    width: 5.5rem;
    margin-left: auto;
  }
  input {
    accent-color: var(--accent);
  }
  p {
    margin: 0.3rem 0;
    line-height: 1.45;
  }
  summary {
    padding: 0.6rem 0;
    font-weight: bold;
  }
</style>
