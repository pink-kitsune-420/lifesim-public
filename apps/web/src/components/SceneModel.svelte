<script lang="ts">
  import { modelShapes, modelControls, modelDefaults, type ModelShape } from '@lifesim/images';
  let { value = $bindable(), fine = false }: { value?: ModelShape; fine?: boolean } = $props();
  const shape = $derived(value ?? modelDefaults);
  const selected = $derived(Object.entries(modelShapes).find(([, preset]) => modelControls.every(([k]) => preset[k] === shape[k]))?.[0] ?? '');
</script>

<label>
  Character design
  <select
    aria-label="Character design"
    value={selected}
    onchange={(e) => {
      const chosen = modelShapes[e.currentTarget.value as keyof typeof modelShapes];
      if (chosen) value = { ...chosen };
    }}
  >
    <option disabled value="">Custom</option>
    {#each Object.keys(modelShapes) as name}<option>{name}</option>{/each}
  </select>
</label>
{#if fine}
  {#each modelControls as [k, label, min, max]}
    <label>
      {label} · {shape[k].toFixed(2)}
      <input
        type="range"
        aria-label={label}
        {min}
        {max}
        step=".01"
        value={shape[k]}
        oninput={(e) => (value = { ...shape, [k]: e.currentTarget.valueAsNumber })}
      />
    </label>
  {/each}
{/if}
