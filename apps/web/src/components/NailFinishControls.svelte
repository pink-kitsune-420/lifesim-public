<script lang="ts">
  import { NAIL_FINISHES, type CharacterVisualSpec, type NailFinishId } from '@lifesim/bundled';
  import StudioControlField from './StudioControlField.svelte';
  type Key = 'fingernails' | 'toenails';
  const entries = [
    ['fingernails', 'Fingernails'],
    ['toenails', 'Toenails'],
  ] as const;
  let {
    look,
    change,
  }: {
    look: Partial<CharacterVisualSpec>;
    change: (field: Key, value: NailFinishId) => void;
  } = $props();
</script>

<div class="finishes" role="group" aria-label="3D nail finishes">
  {#each entries as [key, caption] (key)}
    {@const picked = NAIL_FINISHES.find((x) => x.id === look[key]) ?? NAIL_FINISHES[0]}
    <StudioControlField
      id={`lifesim.look.${key}`}
      variant="compact"
      label={caption}
      options={NAIL_FINISHES}
      valueOverride={picked.id}
      onChangeOverride={(next) => change(key, NAIL_FINISHES.find((x) => x.id === String(next))?.id ?? 'natural')}
      showRendererHint={true}
    >
      {#snippet slot({ label, value, disabledReason, set })}
        <label>
          <span>
            {label}
            {#if picked.swatch}<i aria-hidden="true" style:background-color={picked.swatch}></i>{/if}
          </span>
          <select
            value={String(value ?? picked.id)}
            aria-label={label}
            disabled={!!disabledReason}
            title={disabledReason ?? undefined}
            onchange={(e) => set(e.currentTarget.value)}
          >
            {#each NAIL_FINISHES as finish (finish.id)}
              <option value={finish.id}>{finish.label}</option>
            {/each}
          </select>
        </label>
      {/snippet}
    </StudioControlField>
  {/each}
</div>

<style>
  .finishes {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(8rem, 100%), 1fr));
    gap: 0.65rem;
    margin-block: 0.65rem;
    min-width: 0;
  }
  label {
    display: grid;
    gap: 0.25rem;
    min-width: 0;
  }
  span {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    color: var(--muted);
    font-size: 0.84rem;
  }
  select {
    width: 100%;
    min-width: 0;
    min-height: 2.4rem;
  }
  i {
    display: block;
    width: 0.78rem;
    height: 0.78rem;
    border: 1px solid currentColor;
    border-radius: 50%;
  }
</style>
