<script lang="ts">
  import { CHARACTER_FACE_OPTIONS, headOutlinePath, type CharacterVisualSpec, type FaceShapeId } from '@lifesim/bundled';

  let { look, onChange }: { look: CharacterVisualSpec; onChange: (next: CharacterVisualSpec) => void } = $props();

  const sliders = [
    { key: 'headPct', label: 'Head size', min: 86, max: 114 },
    { key: 'jawWidthPct', label: 'Jaw width', min: 80, max: 120 },
    { key: 'chinLengthPct', label: 'Chin length', min: 80, max: 120 },
    { key: 'eyeSizePct', label: 'Eye size', min: 85, max: 118 },
  ] as const;
  const features = [
    { key: 'eyeShape', label: 'Eye shape' },
    { key: 'browShape', label: 'Brow shape' },
    { key: 'noseStyle', label: 'Nose profile' },
    { key: 'lipFullness', label: 'Lip shape' },
  ] as const;
</script>

<section class="head-editor" aria-label="Head and face">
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
      <label>
        <span>{item.label} <output>{look[item.key] ?? 100}%</output></span>
        <input
          type="range"
          aria-label={item.label}
          aria-valuetext={(look[item.key] ?? 100) + '%'}
          min={item.min}
          max={item.max}
          value={Number(look[item.key] ?? 100)}
          oninput={(e) => onChange({ ...look, [item.key]: e.currentTarget.value })}
        />
      </label>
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
    grid-template-columns: repeat(auto-fit, minmax(min(11rem, 100%), 1fr));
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
  output {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    font-weight: normal;
  }
  input,
  select {
    width: 100%;
    min-width: 0;
    box-sizing: border-box;
  }
  input {
    margin: 0;
    accent-color: var(--accent);
  }
</style>
