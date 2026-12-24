<script lang="ts">
  import type { RigPalette } from '@lifesim/bundled';
  import type { AnimationCatalogEntry, Rig3DInspectionSettings, Rig3DPairTestPreset } from '../../lib/rig3d';
  import { canPairFigure, type Partner } from '../../lib/rig3d/pair-preview';
  import type { PairSession } from '../../lib/studio/pair-session.svelte';
  import PairPanel from '../PairPanel.svelte';

  let {
    drawers = $bindable(),
    pair,
    inspectionSettings = $bindable<Rig3DInspectionSettings>(),
    stopPair,
    pairPreferredActionId,
    addonBodyEntries,
    addonOralEntries,
    pairTestPresets,
    launchPairPreset,
    partner = $bindable<Partner>('Rowan'),
    age,
    startPair,
    adultAddon,
    palette,
    savedFigure = $bindable<RigPalette | null>(null),
    pairError,
  }: {
    drawers: Record<'pair', boolean>;
    pair: PairSession | null;
    inspectionSettings: Rig3DInspectionSettings;
    stopPair: () => void;
    pairPreferredActionId: string;
    addonBodyEntries: AnimationCatalogEntry[];
    addonOralEntries: AnimationCatalogEntry[];
    pairTestPresets: readonly Rig3DPairTestPreset[];
    launchPairPreset: (preset: Rig3DPairTestPreset) => void;
    partner: Partner;
    age: number;
    startPair: (figures?: boolean) => void;
    adultAddon: unknown;
    palette: RigPalette;
    savedFigure: RigPalette | null;
    pairError: string;
  } = $props();
</script>

{#if pair}
  <div class="panel-stack">
    <details class="panel-box lab-adv" bind:open={drawers.pair} data-testid="pair-inspection-controls">
      <summary>Pair cutaway &amp; X-Ray</summary>
      <div class="panel-stack lab-adv-body">
        <div class="btn-strip" role="group" aria-label="Pair inspection modes">
          <button
            type="button"
            class="pill-btn"
            aria-pressed={!!inspectionSettings.cutaway}
            onclick={() => (inspectionSettings = { ...inspectionSettings, cutaway: !inspectionSettings.cutaway })}
          >
            Sagittal cutaway
          </button>
          <button
            type="button"
            class="pill-btn"
            aria-pressed={!!inspectionSettings.xray}
            onclick={() => (inspectionSettings = { ...inspectionSettings, xray: !inspectionSettings.xray })}
          >
            X-Ray
          </button>
          {#if inspectionSettings.cutaway}
            <button
              type="button"
              class="pill-btn"
              onclick={() => {
                const next = (((inspectionSettings.cutawayAngleDeg ?? 0) + 180 + 180) % 360) - 180;
                inspectionSettings = { ...inspectionSettings, cutawayAngleDeg: next };
              }}
            >
              Flip cutaway side
            </button>
          {/if}
        </div>
        {#if inspectionSettings.xray}
          <label>
            <span>Skin opacity · {Math.round((inspectionSettings.xrayOpacity ?? 0.25) * 100)}%</span>
            <input
              type="range"
              aria-label="Pair skin opacity"
              min="5"
              max="70"
              step="1"
              value={Math.round((inspectionSettings.xrayOpacity ?? 0.25) * 100)}
              oninput={(e) =>
                (inspectionSettings = {
                  ...inspectionSettings,
                  xrayOpacity: e.currentTarget.valueAsNumber / 100,
                })}
            />
          </label>
        {/if}
      </div>
    </details>
    <PairPanel
      session={pair}
      stop={stopPair}
      preferredActionId={pairPreferredActionId}
      actorAge={age}
      includeAdult={!!adultAddon && age >= 18}
      modClips={[...addonBodyEntries, ...addonOralEntries].filter((e) => e.modAnimationId).map((e) => ({ id: e.modAnimationId!, label: e.label }))}
    />
  </div>
{:else}
  <div class="panel-stack">
    {#if pairTestPresets.length > 0}
      <div class="panel-box" data-testid="quick-pair-presets">
        <h3>Quick-launch pair scenarios · 18+</h3>
        <p>
          Stage two configured adult figures in 1 click. Each scenario starts with contact off — click <strong> Enable both &amp; Align </strong>
          inside the preview to test live contact, bending, and X-Ray.
        </p>
        <div class="btn-strip" role="group" aria-label="Quick-launch pair scenarios">
          {#each pairTestPresets as preset (preset.id)}
            <button type="button" class="pill-btn" title={preset.description ?? preset.label} onclick={() => launchPairPreset(preset)}>
              {preset.label}
            </button>
          {/each}
        </div>
      </div>
    {/if}
    <h3>Stage two characters</h3>
    <p>Preview your Lab character alongside a second adult. Both wear a T-shirt and jeans. The solo character and camera return when you leave.</p>
    <label>
      Partner
      <select aria-label="Partner" bind:value={partner}>
        <option>Rowan</option><option>Alex</option><option value="Match">Match A</option>
      </select>
    </label>
    <button type="button" class="pill-btn" onclick={() => startPair()} disabled={!Number.isFinite(age) || age < 18}>Start preview</button>
    {#if !Number.isFinite(age) || age < 18}<p>Choose an adult Lab character to start.</p>{/if}
    <p>Inspect clearance freely. Enable both actors for physical response. Stop or switch tabs to discard the placement, or copy its JSON first.</p>
    {#if adultAddon && canPairFigure(palette)}
      <h3>Figure pair · 18+</h3>
      <p>
        Capture the current figure as A, edit B in Character, then return here. Both use cel shading. The capture stays in this Lab until forgotten or
        access changes. Each session starts with contact off.
      </p>
      <div class="btn-strip">
        <button type="button" class="pill-btn" onclick={() => (savedFigure = $state.snapshot(palette))}>
          {savedFigure ? 'Replace A' : 'Capture A'}
        </button>
        {#if savedFigure}
          <button type="button" class="pill-btn" onclick={() => startPair(true)}>Start figure pair</button>
          <button type="button" class="pill-btn" onclick={() => (savedFigure = null)}>Forget A</button>
        {/if}
      </div>
    {/if}
    {#if pairError}<p role="alert">{pairError}</p>{/if}
  </div>
{/if}
