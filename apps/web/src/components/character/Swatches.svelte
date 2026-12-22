<script lang="ts">
  let {
    label,
    options,
    value,
    pick,
  }: {
    label: string;
    options: readonly { id: string; label: string; swatch?: string }[];
    value: string | undefined;
    pick: (id: string) => void;
  } = $props();
</script>

<div class="swatch-group">
  <span>{label}</span>
  <div class="swatches">
    {#each options as opt (opt.id)}
      <button
        type="button"
        class="swatch-dot"
        class:on={value === opt.id}
        style:--swatch={opt.swatch}
        title={opt.label}
        aria-label={`${label}: ${opt.label}`}
        aria-pressed={value === opt.id}
        onclick={() => pick(opt.id)}
      ></button>
    {/each}
  </div>
</div>
