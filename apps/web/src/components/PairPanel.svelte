<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { PairSession } from '../lib/studio/pair-session.svelte';
  import { cueLimit, readCues, writeCues, pairLayouts, pairMotions, placementControls, loadPair, writePair } from '../lib/studio/pair';
  let { session: s, stop, preferredActionId = '' }: { session: PairSession; stop: () => void; preferredActionId?: string } = $props();
  const doc = $derived(s.doc);
  let message = $state(''),
    text = $state('');
  let duration = $state(1800),
    sequence = $state(''),
    cueNote = $state(''),
    alignNote = $state('');
  let cycleActive = $state(false);
  let cycleSpeed = $state(1.0);
  let cycleStrokeMm = $state(34);
  let cycleRaf = 0;

  function stopCycle() {
    cycleActive = false;
    if (cycleRaf) {
      cancelAnimationFrame(cycleRaf);
      cycleRaf = 0;
    }
    if (doc.pending) doc.cancel();
  }

  $effect(() => {
    const active = cycleActive && s.allowA && s.allowB && !!s.action && !s.playingCues && !s.keepApart;
    if (!active) {
      if (cycleRaf) {
        cancelAnimationFrame(cycleRaf);
        cycleRaf = 0;
      }
      if (doc.pending) doc.cancel();
      if (cycleActive) cycleActive = false;
      return;
    }
    const baseZ = Number(s.values['pair.z'] ?? 0);
    const dirZ = s.action.startsWith('ba.') ? 1 : -1;
    let startMs = 0;
    if (!doc.pending) doc.begin('Rhythmic motion test');
    const step = (now: number) => {
      if (!cycleActive || !s.allowA || !s.allowB || !s.action || s.playingCues || s.keepApart) {
        stopCycle();
        return;
      }
      if (!startMs) startMs = now;
      const elapsed = (now - startMs) / 1000;
      const phase = 0.5 - 0.5 * Math.cos(elapsed * Math.PI * 2 * (0.45 * cycleSpeed));
      const nextZ = Math.max(-1500, Math.min(1500, Math.round(baseZ + dirZ * cycleStrokeMm * phase)));
      doc.preview({ 'pair.z': nextZ });
      cycleRaf = requestAnimationFrame(step);
    };
    cycleRaf = requestAnimationFrame(step);
    return () => {
      if (cycleRaf) {
        cancelAnimationFrame(cycleRaf);
        cycleRaf = 0;
      }
      if (doc.pending) doc.cancel();
    };
  });

  onDestroy(() => {
    stopCycle();
  });

  function enableBothAndAlign() {
    stopCycle();
    if (s.separated) s.returnToMarks();
    s.allowA = true;
    s.allowB = true;
    s.gesture = 'custom';
    s.keepApart = false;
    if (!s.action && s.actions.length) {
      const preferred = preferredActionId && s.actions.some((a) => a.id === preferredActionId) ? preferredActionId : s.actions[0]!.id;
      s.action = preferred;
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
  let params = $state<Record<string, number>>({});
  function adjust(id: string, value?: number) {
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
  <section class:overlap={!!s.reading?.overlaps}>
    <div class="row"><strong data-pair-gap>{s.gap}</strong><span data-pair-clock>{s.seconds.toFixed(2)} s</span></div>
    {#if s.reading}
      <div>
        A {parts[s.reading.first]} · B {parts[s.reading.second]} · {s.reading.overlaps} overlapping {s.reading.overlaps === 1 ? 'pair' : 'pairs'}
      </div>
    {/if}
    <div class="row">
      <label><input type="checkbox" bind:checked={s.overlay} /> Highlight closest parts</label>
      <label><input type="checkbox" bind:checked={s.nativePlayback} /> Native resolution in motion</label>
    </div>
  </section>
  <div class="row">
    <label>
      <input type="checkbox" checked={s.allowA} disabled={s.separated && !s.allowA} onchange={(e) => permission('A', e.currentTarget.checked)} /> Allow
      A
    </label>
    <label>
      <input type="checkbox" checked={s.allowB} disabled={s.separated && !s.allowB} onchange={(e) => permission('B', e.currentTarget.checked)} /> Allow
      B
    </label>
    <button
      type="button"
      disabled={!s.allowA && !s.allowB}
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
      <button type="button" disabled={s.playingCues} onclick={enableBothAndAlign}>
        Enable both &amp; Align
      </button>
    {/if}
  </div>
  <div class="row">
    {#if s.separated}
      <span role="status">Separated · placement unchanged</span>
      <button type="button" onclick={() => s.returnToMarks()}>Return to placement</button>
    {/if}
    <span role="status">{s.unresolved ? 'Contact suspended' : s.allowA && s.allowB ? 'Contact active' : 'Contact off'}</span>
    <select aria-label="Pair contact" disabled={!s.allowA || !s.allowB || !!s.action} bind:value={s.gesture}>
      <option value="custom">Body response</option><option value="handshake">Handshake</option><option value="high-five">High five</option>
    </select>
  </div>
  <div class="row">
    <label title="Requires both actors. Moves each actor equally while preserving the authored offsets.">
      <input type="checkbox" disabled={!s.allowA || !s.allowB} bind:checked={s.keepApart} /> Keep bodies apart
    </label>
    <span data-pair-spacing>
      {#if !s.allowA || !s.allowB}Requires both actors{:else if s.unresolved}No clear fit · colliders off{:else if s.keepApart}Temporary +{s.extraMm.toFixed(
          1,
        )} mm{:else}Inspect only{/if}
    </span>
  </div>
  {#if s.actions.length}
    <section>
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
          {#each s.actions as action}<option value={action.id}>{action.label}</option>{/each}
        </select>
      </label>
      {#if s.action}
        <span data-pair-action>{s.status}</span>
        {#each s.actions.find((x) => x.id === s.action)?.controls ?? [] as control (control.id)}
          {#if control.kind === 'range'}
            {@const value = params[control.id] ?? control.initial}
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
            disabled={!s.allowA || !s.allowB || s.keepApart || s.playingCues}
            aria-pressed={cycleActive}
            onclick={() => (cycleActive = !cycleActive)}
          >
            {cycleActive ? 'Stop motion cycle' : 'Play motion cycle'}
          </button>
          <label>
            Speed {cycleSpeed.toFixed(1)}×
            <input type="range" aria-label="Motion cycle speed" min="0.4" max="2.0" step="0.1" bind:value={cycleSpeed} />
          </label>
          <label>
            Stroke {cycleStrokeMm} mm
            <input type="range" aria-label="Motion cycle stroke" min="10" max="70" step="2" bind:value={cycleStrokeMm} />
          </label>
        </div>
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
  {#if s.reachMm !== null}<span>Worst wrist error {s.reachMm.toFixed(1)} mm</span>{/if}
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
    </div>
    {#each placementControls as d}
      {@const n = Number((s.separated ? doc.current : s.values)[d.id])}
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
  <p>
    Mint marks separated body shapes and amber marks overlap. Keep bodies apart temporarily moves both actors to clear the current pose. This can
    separate their hands. Release restores the entered offsets. Native resolution uses fewer pixels during playback on standard displays. Pause for
    full detail. Switching tabs or pressing Escape ends the preview.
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
