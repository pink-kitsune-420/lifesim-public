<script lang="ts">
  import BodyMaterialControls from './BodyMaterialControls.svelte';
  import GumControls from './GumControls.svelte';
  import { resolveLowerBodyPlan } from '../lib/rig3d/body-plan';
  import StudioControl from './StudioControl.svelte';
  import {
    CHARACTER_DENTAL_OPTIONS,
    CHARACTER_FACE_OPTIONS,
    CHARACTER_SPECIES_OPTIONS,
    CHARACTER_VISUAL_OPTIONS,
    headOutlinePath,
    parseDentalTeethMap,
    serializeDentalTeethMap,
    toothLabel,
    VISIBLE_LOWER_TEETH,
    VISIBLE_UPPER_TEETH,
    type CharacterVisualSpec,
    type CoatColorId,
    type DentalAlignment,
    type EnamelCareId,
    type FaceShapeId,
    type LegStanceId,
    type MakeupConfig,
    type MakeupPresetId,
    type MakeupStyleId,
    type OrthodonticStyle,
    type SpeciesModelId,
    type TailStyleId,
    type ToothCondition,
  } from '@lifesim/bundled';
  import type { OralAnimationInput } from '../lib/rig3d';
  import MakeupControls from './MakeupControls.svelte';
  import OralAnimationControls from './OralAnimationControls.svelte';

  let {
    look,
    onChange,
    oralState = undefined,
    onOralStateChange = undefined,
    makeupConfig = undefined,
    onMakeupChange = undefined,
  }: {
    look: CharacterVisualSpec;
    onChange: (next: CharacterVisualSpec) => void;
    oralState?: OralAnimationInput;
    onOralStateChange?: (next: OralAnimationInput) => void;
    makeupConfig?: MakeupConfig;
    onMakeupChange?: (next: MakeupConfig) => void;
  } = $props();

  const sliders = [
    { key: 'headPct', label: 'Head size' },
    { key: 'jawWidthPct', label: 'Jaw width' },
    { key: 'chinLengthPct', label: 'Chin length' },
    { key: 'eyeSizePct', label: 'Eye size' },
  ] as const;
  const features = [
    { key: 'faceArchetype', label: 'Face / Anime Style' },
    { key: 'eyeShape', label: 'Eye shape' },
    { key: 'browShape', label: 'Brow shape' },
    { key: 'noseStyle', label: 'Nose profile' },
    { key: 'lipFullness', label: 'Lip shape' },
  ] as const;

  const toothCycle: ToothCondition[] = ['healthy', 'chipped', 'gold-crown', 'missing'];
  const teethMap = $derived(parseDentalTeethMap(look.dentalTeeth));
  const activeMakeup = $derived<MakeupConfig>(makeupConfig ?? { style: (look.makeupStyle as MakeupPresetId) ?? 'natural' });

  function handleMakeupUpdate(next: MakeupConfig) {
    onMakeupChange?.(next);
    const mappedStyle: MakeupStyleId =
      next.style === 'none' || next.style === 'natural' || next.style === 'liner' || next.style === 'soft-glam' ? next.style : 'soft-glam';
    if (look.makeupStyle !== mappedStyle) {
      onChange({ ...look, makeupStyle: mappedStyle });
    }
  }

  function cycleTooth(num: number) {
    const cur = teethMap[num] ?? 'healthy';
    const nextCond = toothCycle[(toothCycle.indexOf(cur) + 1) % toothCycle.length]!;
    const nextMap = { ...teethMap };
    if (nextCond === 'healthy') delete nextMap[num];
    else nextMap[num] = nextCond;
    onChange({ ...look, dentalTeeth: serializeDentalTeethMap(nextMap) });
  }

  function toothBadge(cond: ToothCondition | undefined): string {
    if (cond === 'chipped' || cond === 'cracked') return 'chp';
    if (cond === 'gold-crown') return 'au';
    if (cond === 'missing') return '×';
    if (cond === 'crowned' || cond === 'implant') return 'crn';
    if (cond === 'filled') return 'fil';
    return '';
  }
</script>

<section class="head-editor" aria-label="Head and face">
  <h3>Species &amp; Model Form</h3>
  <div class="features">
    <label>
      <span>Species / Model Type</span>
      <select
        aria-label="Species / Model Type"
        value={look.speciesModel ?? 'human'}
        onchange={(e) => onChange({ ...look, speciesModel: e.currentTarget.value as SpeciesModelId })}
      >
        {#each CHARACTER_SPECIES_OPTIONS.speciesModel as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
      </select>
    </label>
    <label>
      <span>Coat / Fur / Scale Color</span>
      <select
        aria-label="Coat / Fur / Scale Color"
        value={look.coatColor ?? 'match-skin'}
        onchange={(e) => onChange({ ...look, coatColor: e.currentTarget.value as CoatColorId })}
      >
        {#each CHARACTER_SPECIES_OPTIONS.coatColor as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
      </select>
    </label>
    {#if look.speciesModel === 'skeleton'}
      <label><span>Skeletal body</span>
        <select aria-label="Skeletal body" value={look.boneWardrobe ?? 'outfit'} onchange={(e) => onChange({ ...look, boneWardrobe: e.currentTarget.value as CharacterVisualSpec['boneWardrobe']})}>
          {#each CHARACTER_SPECIES_OPTIONS.boneWardrobe as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
        </select>
      </label>
      <label><span>Spectral forearm</span>
        <select aria-label="Spectral forearm" value={look.spectralArm ?? 'attached'} onchange={(e) => onChange({ ...look, spectralArm: e.currentTarget.value as CharacterVisualSpec['spectralArm']})}>
          {#each CHARACTER_SPECIES_OPTIONS.spectralArm as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
        </select>
      </label>
    {/if}
    {#if look.speciesModel === 'ghost'}
      <label>
        <span>Ghost touch in Pair</span>
        <select
          aria-label="Ghost touch in Pair"
          value={look.ghostTouch ?? 'phase'}
          onchange={(e) => onChange({ ...look, ghostTouch: e.currentTarget.value as CharacterVisualSpec['ghostTouch'] })}
        >
          {#each CHARACTER_SPECIES_OPTIONS.ghostTouch as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
        </select>
      </label>
    {/if}
    <BodyMaterialControls {look} change={patch => onChange({ ...look, ...patch })} />
    <label>
      <span>Cheek tattoo</span>
      <select
        aria-label="Cheek tattoo"
        value={look.tattooStyle ?? 'none'}
        onchange={(e) => onChange({ ...look, tattooStyle: e.currentTarget.value as CharacterVisualSpec['tattooStyle'] })}
      >
        {#each CHARACTER_SPECIES_OPTIONS.tattooStyle as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
      </select>
    </label>
    <label>
      <span>Motion style</span>
      <select
        aria-label="Motion style"
        value={look.motionStyle ?? 'authored'}
        onchange={(e) => onChange({ ...look, motionStyle: e.currentTarget.value as CharacterVisualSpec['motionStyle'] })}
      >
        {#each CHARACTER_SPECIES_OPTIONS.motionStyle as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
      </select>
    </label>
    <GumControls look={look} change={(patch) => onChange({ ...look, ...patch })} />
    <label>
      <span>Tail Style</span>
      <select
        aria-label="Tail Style"
        value={look.tailStyle ?? 'auto'}
        onchange={(e) => onChange({ ...look, tailStyle: e.currentTarget.value as TailStyleId })}
      >
        {#each CHARACTER_SPECIES_OPTIONS.tailStyle as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
      </select>
    </label>
    <label>
      <span>Leg Stance</span>
      <select
        aria-label="Leg Stance"
        value={look.legStance ?? (resolveLowerBodyPlan(look) === 'digitigrade' ? 'digitigrade' : 'plantigrade')}
        onchange={(e) => onChange({ ...look, legStance: e.currentTarget.value as LegStanceId })}
      >
        {#each CHARACTER_SPECIES_OPTIONS.legStance as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
      </select>
    </label>
  </div>

  <h3>Head &amp; face</h3>
  <fieldset>
    <legend>Face shape</legend>
    <div class="shape-choices">
      {#each CHARACTER_FACE_OPTIONS.faceShape as shape (shape.id)}
        <button
          type="button"
          aria-pressed={(look.faceShape ?? 'oval') === shape.id}
          onclick={() => onChange({ ...look, faceShape: shape.id as FaceShapeId })}
        >
          <svg viewBox="10 7 80 106" aria-hidden="true"><path d={headOutlinePath(shape.id, 'front', 0)} /></svg>
          {shape.label}
        </button>
      {/each}
    </div>
  </fieldset>
  <div class="features">
    {#each sliders as item (item.key)}
      <StudioControl id={'lifesim.look.' + item.key} label={item.label} focus={() => onChange(look)} />
    {/each}
  </div>
  <div class="features">
    {#each features as feature (feature.key)}
      <label>
        <span>{feature.label}</span>
        <select value={look[feature.key]} onchange={(e) => onChange({ ...look, [feature.key]: e.currentTarget.value })}>
          {#each CHARACTER_FACE_OPTIONS[feature.key] as choice (choice.id)}<option value={choice.id}>{choice.label}</option>{/each}
        </select>
      </label>
    {/each}
  </div>

  <details class="oral-dental-details">
    <summary>Makeup &amp; Skin Finish</summary>
    <div class="oral-dental-body">
      <MakeupControls makeup={activeMakeup} onChange={handleMakeupUpdate} />
    </div>
  </details>

  <details class="oral-dental-details">
    <summary>Expression, Mouth, Throat &amp; Teeth</summary>
    <div class="oral-dental-body">
      <div class="features">
        <label>
          <span>Expression</span>
          <select value={look.expression ?? 'calm'} onchange={(e) => onChange({ ...look, expression: e.currentTarget.value })}>
            {#each CHARACTER_VISUAL_OPTIONS.expression as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
          </select>
        </label>
        <label>
          <span>Dental alignment</span>
          <select
            value={look.dentalAlignment ?? 'natural'}
            onchange={(e) => onChange({ ...look, dentalAlignment: e.currentTarget.value as DentalAlignment })}
          >
            {#each CHARACTER_DENTAL_OPTIONS.alignment as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
          </select>
        </label>
        <label>
          <span>Enamel shade</span>
          <select value={look.enamelCare ?? 'natural'} onchange={(e) => onChange({ ...look, enamelCare: e.currentTarget.value as EnamelCareId })}>
            {#each CHARACTER_DENTAL_OPTIONS.enamelCare as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
          </select>
        </label>
        <label>
          <span>Braces / Aligner</span>
          <select
            value={look.orthodontics ?? 'none'}
            onchange={(e) => onChange({ ...look, orthodontics: e.currentTarget.value as OrthodonticStyle })}
          >
            {#each CHARACTER_DENTAL_OPTIONS.orthodontics as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
          </select>
        </label>
      </div>

      {#if onOralStateChange}
        <OralAnimationControls {oralState} {onOralStateChange} />
      {/if}

      <div class="dental-chart">
        <div class="dental-chart-head">
          <span>Tooth chart (tap a tooth to cycle Healthy → Chipped → Gold → Missing)</span>
          {#if look.dentalTeeth}
            <button type="button" class="reset-teeth" onclick={() => onChange({ ...look, dentalTeeth: undefined })}>Reset teeth</button>
          {/if}
        </div>
        <div class="tooth-row" aria-label="Upper teeth #2 to #15">
          {#each VISIBLE_UPPER_TEETH as num (num)}
            {@const cond = teethMap[num]}
            <button type="button" class="tooth-chip" data-cond={cond ?? 'healthy'} title={toothLabel(num)} onclick={() => cycleTooth(num)}>
              <span>{num}</span>
              {#if cond}<small>{toothBadge(cond)}</small>{/if}
            </button>
          {/each}
        </div>
        <div class="tooth-row" aria-label="Lower teeth #31 to #18">
          {#each VISIBLE_LOWER_TEETH as num (num)}
            {@const cond = teethMap[num]}
            <button type="button" class="tooth-chip" data-cond={cond ?? 'healthy'} title={toothLabel(num)} onclick={() => cycleTooth(num)}>
              <span>{num}</span>
              {#if cond}<small>{toothBadge(cond)}</small>{/if}
            </button>
          {/each}
        </div>
      </div>
    </div>
  </details>
</section>

<style>
  .head-editor {
    display: grid;
    gap: 0.85rem;
    min-width: 0;
  }
  h3 {
    margin: 0;
  }
  fieldset {
    padding: 0;
    margin: 0;
    border: 0;
    min-width: 0;
  }
  legend,
  label > span {
    font-weight: 600;
    font-size: 0.84rem;
  }
  legend {
    margin-bottom: 0.35rem;
  }
  .shape-choices {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(5.3rem, 100%), 1fr));
    gap: 0.35rem;
  }
  button {
    display: grid;
    justify-items: center;
    align-content: center;
    gap: 0.18rem;
    padding: 0.4rem 0.15rem;
    font-size: 0.77rem;
    border: 1px solid var(--line);
    border-radius: 0.55rem;
    color: inherit;
    background: var(--sunken);
  }
  button[aria-pressed='true'] {
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  svg {
    width: 1.55rem;
    height: 2rem;
    fill: currentColor;
    fill-opacity: 0.16;
    stroke: currentColor;
    stroke-width: 3;
  }
  button[aria-pressed='true'] svg {
    color: var(--accent);
    fill-opacity: 0.4;
  }
  .features {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(14.5rem, 100%), 1fr));
    gap: 0.65rem 0.9rem;
  }
  label {
    display: grid;
    min-width: 0;
    gap: 0.18rem;
  }
  label > span {
    display: flex;
    justify-content: space-between;
    gap: 0.35rem;
  }
  select {
    width: 100%;
    min-width: 0;
    box-sizing: border-box;
  }
  .oral-dental-details {
    border: 1px solid var(--line);
    border-radius: 0.55rem;
    background: var(--sunken);
    padding: 0.45rem 0.65rem;
  }
  .oral-dental-details summary {
    cursor: pointer;
    font-weight: 650;
    font-size: 0.84rem;
    user-select: none;
  }
  .oral-dental-body {
    display: grid;
    gap: 0.75rem;
    margin-top: 0.65rem;
  }
  .dental-chart {
    display: grid;
    gap: 0.35rem;
  }
  .dental-chart-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.74rem;
    color: var(--muted);
  }
  .reset-teeth {
    flex: none;
    padding: 0.15rem 0.45rem;
    font-size: 0.72rem;
    cursor: pointer;
  }
  .tooth-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.22rem;
  }
  .tooth-chip {
    flex: none;
    min-width: 1.9rem;
    padding: 0.22rem 0.25rem;
    font-size: 0.7rem;
    line-height: 1.1;
    cursor: pointer;
    border-radius: 0.38rem;
  }
  .tooth-chip small {
    font-size: 0.6rem;
    color: var(--accent);
  }
  .tooth-chip[data-cond='missing'] {
    opacity: 0.48;
    border-style: dashed;
  }
  .tooth-chip[data-cond='gold-crown'] {
    border-color: #eab308;
  }
  .tooth-chip[data-cond='chipped'] {
    border-color: #fb923c;
  }
</style>
