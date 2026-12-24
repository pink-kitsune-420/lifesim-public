<script lang="ts">
  import { onDestroy } from 'svelte';
  import { onEditionChange } from '@lifesim/bundled';
  import {
    choreographyDirector,
    listActivityGraphs,
    subscribeChoreographyRegistry,
    type ActivityGraph,
    type AnchorConstraint,
    type AnchorSocketId,
    type FurnitureKind,
    type HandGripSpec,
  } from '../lib/rig3d/choreography';
  import { extraPairMotions, indexForSlot, slotForIndex, type ActorSlot } from '../lib/studio/pair';
  import type { PairSession } from '../lib/studio/pair-session.svelte';

  let {
    session: s,
    actorAge = 18,
    includeAdult = false,
  }: {
    session: PairSession;
    actorAge?: number;
    includeAdult?: boolean;
  } = $props();

  const FURNITURE_OPTIONS: readonly FurnitureKind[] = ['none', 'bed', 'couch', 'chair', 'bench', 'table', 'wall'];
  const SOCKET_OPTIONS: readonly AnchorSocketId[] = [
    'pelvis_front',
    'pelvis_rear',
    'hips_l',
    'hips_r',
    'waist_l',
    'waist_r',
    'chest_front',
    'back_mid',
    'back_upper_l',
    'back_upper_r',
    'back_lower_l',
    'back_lower_r',
    'shoulder_l',
    'shoulder_r',
    'neck_base',
    'mouth',
    'cheek_l',
    'cheek_r',
    'hand_l',
    'hand_r',
    'knee_l',
    'knee_r',
    'furniture:couch_seat',
    'furniture:couch_seat_l',
    'furniture:couch_seat_c',
    'furniture:couch_seat_r',
    'furniture:bed_center',
    'furniture:bed_edge',
    'furniture:bed_left',
    'furniture:bed_right',
    'furniture:chair_seat',
    'furniture:bench_top',
    'furniture:bench_seat_l',
    'furniture:bench_seat_r',
    'furniture:table_edge',
    'furniture:wall_back',
  ];
  const CONSTRAINT_KINDS: readonly AnchorConstraint['kind'][] = ['contact', 'proximity', 'align-axis', 'support'];
  const GRIP_POSES: readonly HandGripSpec['pose'][] = ['open', 'palm-rest', 'cylinder-grip', 'pinch', 'interlace'];

  let registryVersion = $state(0);
  const unsubRegistry = subscribeChoreographyRegistry(() => {
    registryVersion += 1;
  });
  const unsubEdition = onEditionChange(() => {
    registryVersion += 1;
  });
  onDestroy(() => {
    unsubRegistry();
    unsubEdition();
  });

  const templates = $derived.by(() => {
    void registryVersion;
    return listActivityGraphs({ actorAge, includeAdult });
  });

  let selectedTemplateId = $state('base.handshake');
  let jsonText = $state('');
  let statusNote = $state('');

  // Constraint / grip draft inputs
  let draftFrom = $state<ActorSlot>('A');
  let draftFromSock = $state<AnchorSocketId>('chest_front');
  let draftTo = $state<string>('B');
  let draftToSock = $state<AnchorSocketId>('chest_front');
  let draftKind = $state<AnchorConstraint['kind']>('proximity');

  let gripRole = $state<ActorSlot>('A');
  let gripSide = $state<'left' | 'right'>('right');
  let gripTarget = $state<string>('B');
  let gripSocket = $state<AnchorSocketId>('shoulder_l');
  let gripPose = $state<HandGripSpec['pose']>('palm-rest');

  const slotOptions = $derived(Array.from({ length: Math.max(2, s.actorCount) }, (_, i) => slotForIndex(i)));
  const selectedTemplate = $derived(templates.find((t) => t.id === selectedTemplateId) ?? templates[0] ?? null);

  $effect(() => {
    if (templates.length && !templates.some((t) => t.id === selectedTemplateId)) {
      selectedTemplateId = templates[0]!.id;
    }
  });

  function lodFor(slot: ActorSlot): string {
    return s.lodAssignments.find((a) => a.slotId === slot)?.tier ?? 'high';
  }

  function motionFor(slot: ActorSlot): string {
    if (slot === 'A') return String(s.values['pair.motionA'] ?? 'idle');
    if (slot === 'B') return String(s.values['pair.motionB'] ?? 'idle');
    return s.extraActors.find((a) => a.id === slot)?.motion ?? 'idle';
  }

  function setMotionFor(slot: ActorSlot, motion: string) {
    if (slot === 'A') s.doc.setMany({ 'pair.motionA': motion }, 'Motion A');
    else if (slot === 'B') s.doc.setMany({ 'pair.motionB': motion }, 'Motion B');
    else s.setExtraActor(slot, { motion });
  }

  function allowFor(slot: ActorSlot): boolean {
    if (slot === 'A') return s.allowA;
    if (slot === 'B') return s.allowB;
    return s.extraActors.find((a) => a.id === slot)?.allow === true;
  }

  function setAllowFor(slot: ActorSlot, allow: boolean) {
    if (!allow) s.withdraw();
    if (slot === 'A') s.allowA = allow;
    else if (slot === 'B') s.allowB = allow;
    else s.setExtraActor(slot, { allow });
  }

  function applySelectedTemplate() {
    if (!selectedTemplate) return;
    const requested = Math.max(selectedTemplate.minActors, s.actorCount);
    const count = selectedTemplate.maxActors === null ? requested : Math.min(selectedTemplate.maxActors, requested);
    const ok = choreographyDirector.applyToSession(s, selectedTemplate.id, {
      actorCount: count,
      actorAge,
      includeAdult,
    });
    if (ok) {
      statusNote = `Applied "${selectedTemplate.label}" (${s.actorCount} actors, contact off).`;
      jsonText = choreographyDirector.exportGraphJson(selectedTemplate);
    } else {
      statusNote = 'Template unavailable under current age or edition settings.';
    }
  }

  function clearActiveGraph() {
    choreographyDirector.stopOnSession(s);
    statusNote = 'Cleared active choreography graph.';
  }

  function ensureEditableGraph(): ActivityGraph {
    if (s.choreographyGraph) return s.choreographyGraph;
    const roles = slotOptions.map((slotId) => ({
      roleId: slotId,
      label: `Actor ${slotId}`,
      preferredStances: ['stand' as const],
      canEscalatePosture: true,
      allowContact: false,
    }));
    return {
      id: 'custom.composer',
      version: 1,
      label: 'Custom Scene',
      category: 'group',
      adultOnly: false,
      minActors: 2,
      maxActors: null,
      furniture: s.furniture !== 'none' ? { kind: s.furniture, optional: true } : undefined,
      roles,
      constraints: [],
      handGrips: [],
      gaze: [],
    };
  }

  function addConstraint() {
    if (!draftFrom || !draftTo || draftFrom === draftTo) return;
    const base = ensureEditableGraph();
    const id = `c-${draftFrom}-${draftFromSock}-${draftTo}-${draftToSock}-${base.constraints.length + 1}`;
    const next: ActivityGraph = {
      ...base,
      constraints: [
        ...base.constraints,
        {
          id,
          kind: draftKind,
          fromRole: draftFrom,
          fromSocket: draftFromSock,
          toRole: draftTo,
          toSocket: draftToSock,
          priority: 90,
          targetGapMm: draftKind === 'contact' ? 180 : 420,
          stiffness01: 0.8,
        },
      ],
    };
    s.choreographyGraph = next;
    statusNote = `Added ${draftKind} link ${draftFrom}.${draftFromSock} → ${draftTo}.${draftToSock}.`;
  }

  function removeConstraint(id: string) {
    if (!s.choreographyGraph) return;
    s.choreographyGraph = {
      ...s.choreographyGraph,
      constraints: s.choreographyGraph.constraints.filter((c) => c.id !== id),
    };
  }

  function addGrip() {
    if (!gripRole || !gripTarget || gripRole === gripTarget) return;
    const base = ensureEditableGraph();
    const next: ActivityGraph = {
      ...base,
      handGrips: [
        ...base.handGrips,
        {
          roleId: gripRole,
          side: gripSide,
          targetRole: gripTarget,
          targetSocket: gripSocket,
          pose: gripPose,
        },
      ],
    };
    s.choreographyGraph = next;
    statusNote = `Added ${gripSide} hand grip ${gripRole} → ${gripTarget}.${gripSocket}.`;
  }

  function removeGrip(index: number) {
    if (!s.choreographyGraph) return;
    s.choreographyGraph = {
      ...s.choreographyGraph,
      handGrips: s.choreographyGraph.handGrips.filter((_, i) => i !== index),
    };
  }

  function exportJson() {
    const graph = s.choreographyGraph ?? selectedTemplate;
    if (!graph) {
      statusNote = 'No graph active to export.';
      return;
    }
    jsonText = choreographyDirector.exportGraphJson(graph);
    statusNote = `Exported "${graph.label}" JSON.`;
  }

  function importJson() {
    const { graph, error } = choreographyDirector.parseGraphJson(jsonText);
    if (!graph || error) {
      statusNote = `Import failed: ${error ?? 'Invalid ActivityGraph.'}`;
      return;
    }
    s.release(true);
    s.choreographyGraph = graph;
    if (graph.furniture?.kind) s.furniture = graph.furniture.kind;
    statusNote = `Imported "${graph.label}" (${graph.roles.length} roles, contact off).`;
  }
</script>

<div class="composer" data-composer-root>
  <div class="row">
    <strong>Templates ({templates.length})</strong>
    {#if s.choreographyGraph}
      <span class="badge active" data-composer-active-id>{s.choreographyGraph.label}</span>
    {/if}
  </div>

  <div class="row">
    <select aria-label="Activity template" data-composer-template bind:value={selectedTemplateId}>
      {#each templates as tpl (tpl.id)}
        <option value={tpl.id}>
          {tpl.label} · {tpl.category} ({tpl.minActors}–{tpl.maxActors === null ? '∞' : tpl.maxActors})
        </option>
      {/each}
    </select>
    <button type="button" data-composer-apply onclick={applySelectedTemplate} disabled={!selectedTemplate}>Apply</button>
    <button type="button" onclick={clearActiveGraph} disabled={!s.choreographyGraph}>Clear</button>
  </div>

  <div class="row">
    <label class="inline">
      <span>Furniture</span>
      <select aria-label="Stage furniture prop" data-composer-furniture bind:value={s.furniture}>
        {#each FURNITURE_OPTIONS as kind (kind)}
          <option value={kind}>{kind}</option>
        {/each}
      </select>
    </label>
    <div class="btn-group">
      <button type="button" data-composer-add-actor onclick={() => s.addActor()}>+ Add Actor</button>
      <button type="button" data-composer-remove-actor disabled={s.actorCount <= 2} onclick={() => s.removeActor()}>− Remove</button>
    </div>
  </div>

  <div class="roster" data-composer-roster>
    {#each slotOptions as slot (slot)}
      {@const idx = indexForSlot(slot)}
      <div class="roster-row" data-composer-slot={slot}>
        <span class="slot-pill" class:teal={idx === 0} class:coral={idx === 1}>{slot}</span>
        <select aria-label={`Stance for ${slot}`} value={motionFor(slot)} onchange={(e) => setMotionFor(slot, e.currentTarget.value)}>
          {#each extraPairMotions as [mId, mLabel] (mId)}
            <option value={mId}>{mLabel}</option>
          {/each}
        </select>
        <label class="inline consent">
          <input type="checkbox" checked={allowFor(slot)} onchange={(e) => setAllowFor(slot, e.currentTarget.checked)} />
          <span>Allow</span>
        </label>
        <span class="badge lod" data-composer-lod={slot}>{lodFor(slot)}</span>
      </div>
    {/each}
  </div>

  <details class="sub-block">
    <summary>Constraints ({s.choreographyGraph?.constraints.length ?? 0}) &amp; Hand Grips ({s.choreographyGraph?.handGrips.length ?? 0})</summary>
    <div class="stack">
      <div class="grid-tight">
        <select aria-label="Constraint source" bind:value={draftFrom}>
          {#each slotOptions as sl (sl)}<option value={sl}>{sl}</option>{/each}
        </select>
        <select aria-label="Constraint source socket" bind:value={draftFromSock}>
          {#each SOCKET_OPTIONS.filter((x) => !x.startsWith('furniture:')) as sock (sock)}<option value={sock}>{sock}</option>{/each}
        </select>
        <select aria-label="Constraint target" bind:value={draftTo}>
          <option value="scene">scene</option>
          {#each slotOptions as sl (sl)}<option value={sl}>{sl}</option>{/each}
        </select>
        <select aria-label="Constraint target socket" bind:value={draftToSock}>
          {#each SOCKET_OPTIONS as sock (sock)}<option value={sock}>{sock}</option>{/each}
        </select>
        <select aria-label="Constraint kind" bind:value={draftKind}>
          {#each CONSTRAINT_KINDS as k (k)}<option value={k}>{k}</option>{/each}
        </select>
        <button type="button" onclick={addConstraint}>+ Constraint</button>
      </div>
      {#if s.choreographyGraph?.constraints.length}
        <div class="chip-list">
          {#each s.choreographyGraph.constraints as c (c.id)}
            <div class="chip-row">
              <span>{c.kind}: {c.fromRole}.{c.fromSocket} → {c.toRole}.{c.toSocket}</span>
              <button type="button" onclick={() => removeConstraint(c.id)}>×</button>
            </div>
          {/each}
        </div>
      {/if}

      <div class="grid-tight">
        <select aria-label="Grip actor" bind:value={gripRole}>
          {#each slotOptions as sl (sl)}<option value={sl}>{sl}</option>{/each}
        </select>
        <select aria-label="Grip side" bind:value={gripSide}>
          <option value="left">left</option>
          <option value="right">right</option>
        </select>
        <select aria-label="Grip target" bind:value={gripTarget}>
          <option value="scene">scene</option>
          {#each slotOptions as sl (sl)}<option value={sl}>{sl}</option>{/each}
        </select>
        <select aria-label="Grip socket" bind:value={gripSocket}>
          {#each SOCKET_OPTIONS as sock (sock)}<option value={sock}>{sock}</option>{/each}
        </select>
        <select aria-label="Grip pose" bind:value={gripPose}>
          {#each GRIP_POSES as p (p)}<option value={p}>{p}</option>{/each}
        </select>
        <button type="button" onclick={addGrip}>+ Grip</button>
      </div>
      {#if s.choreographyGraph?.handGrips.length}
        <div class="chip-list">
          {#each s.choreographyGraph.handGrips as g, i (`${g.roleId}-${g.side}-${i}`)}
            <div class="chip-row">
              <span>{g.roleId} ({g.side}) → {g.targetRole}.{g.targetSocket} [{g.pose}]</span>
              <button type="button" onclick={() => removeGrip(i)}>×</button>
            </div>
          {/each}
        </div>
      {/if}
    </div>
  </details>

  <details class="sub-block">
    <summary>Graph JSON Import / Export</summary>
    <div class="stack">
      <textarea
        rows="5"
        aria-label="ActivityGraph JSON"
        data-composer-json
        placeholder="Click Export JSON or paste an ActivityGraph JSON definition..."
        bind:value={jsonText}></textarea>
      <div class="row">
        <button type="button" data-composer-export onclick={exportJson}>Export JSON</button>
        <button type="button" data-composer-import onclick={importJson}>Import JSON</button>
      </div>
    </div>
  </details>

  {#if statusNote}
    <p class="status" role="status" data-composer-status>{statusNote}</p>
  {/if}
</div>

<style>
  .composer,
  .stack,
  .roster,
  .chip-list {
    display: grid;
    gap: 0.42rem;
    min-width: 0;
  }
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .btn-group {
    display: flex;
    gap: 0.3rem;
  }
  .inline {
    display: inline-flex !important;
    flex-direction: row;
    align-items: center;
    gap: 0.35rem;
    white-space: nowrap;
  }
  .roster-row {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto auto;
    align-items: center;
    gap: 0.35rem;
  }
  .consent {
    display: inline-flex !important;
    flex-direction: row;
    align-items: center;
    gap: 0.25rem;
    font-size: 0.8rem;
  }
  .grid-tight {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.3rem;
  }
  .chip-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.35rem;
    font-size: 0.78rem;
    padding: 0.2rem 0.4rem;
    border-radius: 0.35rem;
    background: var(--bg);
    border: 1px solid var(--line);
  }
  .slot-pill {
    min-width: 1.5rem;
    text-align: center;
    font-weight: 700;
    font-size: 0.8rem;
    color: white;
    background: #4b5563;
    padding: 0.14rem 0.32rem;
    border-radius: 0.32rem;
  }
  .slot-pill.teal {
    background: #12626c;
  }
  .slot-pill.coral {
    background: #a44224;
  }
  .badge {
    font-size: 0.72rem;
    padding: 0.12rem 0.42rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--bg);
    white-space: nowrap;
  }
  .badge.active {
    border-color: #1db998;
    color: #1db998;
  }
  .badge.lod {
    text-transform: uppercase;
    letter-spacing: 0.03em;
  }
  .sub-block {
    border-top: 1px solid var(--line);
    padding-top: 0.35rem;
  }
  .sub-block summary {
    cursor: pointer;
    font-weight: 600;
    font-size: 0.84rem;
    padding: 0.2rem 0;
  }
  .status {
    margin: 0;
    font-size: 0.8rem;
    opacity: 0.9;
  }
  button,
  select,
  textarea {
    min-height: 1.95rem;
    font: inherit;
    font-size: 0.82rem;
    color: inherit;
    background: var(--bg);
    border: 1px solid var(--line);
    border-radius: 0.45rem;
    padding: 0.25rem 0.45rem;
    min-width: 0;
    max-width: 100%;
    box-sizing: border-box;
  }
  textarea {
    width: 100%;
    font-family: monospace;
    font-size: 0.75rem;
  }
  button {
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  button:hover:enabled {
    border-color: var(--accent);
  }
  .consent input {
    margin: 0;
  }
</style>
