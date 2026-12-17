<script lang="ts">
  import { useStudio } from '../lib/studio/session.svelte';

  let { id, label, measurement, focus }: { id: string; label?: string; measurement?: string; focus?: () => void } = $props();
  const uid = $props.id();
  const studio = useStudio();
  const custom = $derived(studio.renderer(id));
  let failed = $state(false);
  function mount(node: HTMLElement) {
    if (!custom || value === undefined) return;
    let active = true;
    try {
      const cleanup = custom(node, {
        id,
        label: title,
        value,
        set: (v) => {
          if (active) studio.edit(id, v);
        },
      });
      return {
        destroy() {
          active = false;
          try {
            cleanup?.();
          } catch {
            /* Isolate provider teardown. */
          }
        },
      };
    } catch {
      active = false;
      failed = true;
    }
  }
  const def = $derived(studio.registry.get(id));
  const title = $derived(label ?? def?.label ?? id);
  const value = $derived(studio.value(id));
  const original = $derived(studio.original(id));
  const changed = $derived(studio.modified(id));
  const reason = $derived(studio.registry.disabled(id, (k) => studio.value(k)));
  let warning = $state('');
  function number(el: HTMLInputElement) {
    const n = el.valueAsNumber;
    if (!Number.isFinite(n) || !el.validity.valid) {
      warning = el.validationMessage || 'Enter a valid number.';
      el.value = String(value);
      return;
    }
    warning = '';
    focus?.();
    studio.edit(id, n);
  }
  function editText(input: HTMLInputElement) {
    let next = input.value;
    if (def?.control === 'color' && def.default === 'auto') {
      next = next.trim().toLowerCase() || 'auto';
      if (/^#[0-9a-f]{3}$/.test(next)) next = '#' + next.slice(1).split('').map(c => c + c).join('');
      if (next !== 'auto' && !/^#[0-9a-f]{6}$/.test(next)) {
        warning = 'Enter a color such as #4281a6 or choose automatic color.';
        input.value = String(value);
        return;
      }
      input.value = next;
      warning = '';
    }
    studio.edit(id, next);
  }
</script>

{#if def}
  <div
    class="property"
    class:changed
    class:target={studio.view.target === id}
    data-property={id}
    data-observer-private={def.private ? true : undefined}
  >
    <div class="caption">
      <span id={uid}>{title}</span>
      <button
        type="button"
        class="star"
        aria-pressed={studio.doc.favorites.has(id)}
        aria-label="Favorite"
        aria-describedby={uid}
        title="Favorite"
        onclick={() =>
          studio.run((d) => {
            if (!d.favorites.delete(id)) d.favorites.add(id);
          })}
      >
        {studio.doc.favorites.has(id) ? '★' : '☆'}
      </button>
      {#if changed}<button
          class="reset"
          type="button"
          aria-label="Reset property"
          aria-describedby={uid}
          title="Restore original"
          onclick={() => {
            warning = '';
            studio.run((d) => d.reset(id));
          }}
        >
          Reset
        </button>{/if}
    </div>
    {#if custom && !failed && !reason}
      {#key value}<div use:mount></div>{/key}
    {:else if def.type === 'number'}
      <div class="adjust">
        <button
          type="button"
          class="step-btn"
          aria-label={'Decrease ' + title}
          disabled={!!reason || Number(value) <= (def.min ?? -Infinity)}
          onclick={() => {
            const step = def.step ?? 1;
            const next = Math.max(def.min ?? -Infinity, Math.round((Number(value) - step) * 1000) / 1000);
            focus?.();
            studio.edit(id, next);
          }}
        >
          −
        </button>
        <input
          type="range"
          aria-label={title}
          aria-valuetext={measurement ?? String(value) + (def.unit ?? '')}
          disabled={!!reason}
          min={def.min}
          max={def.max}
          step={def.step}
          value={Number(value)}
          onpointerdown={(e) => studio.begin(id, e)}
          oninput={(e) => number(e.currentTarget)}
        />
        <button
          type="button"
          class="step-btn"
          aria-label={'Increase ' + title}
          disabled={!!reason || Number(value) >= (def.max ?? Infinity)}
          onclick={() => {
            const step = def.step ?? 1;
            const next = Math.min(def.max ?? Infinity, Math.round((Number(value) + step) * 1000) / 1000);
            focus?.();
            studio.edit(id, next);
          }}
        >
          +
        </button>
        <input
          type="number"
          aria-label={title + ' value'}
          disabled={!!reason}
          min={def.min}
          max={def.max}
          step={def.step}
          value={Number(value)}
          required
          onchange={(e) => number(e.currentTarget)}
          onkeydown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.currentTarget.blur();
            }
            if (e.key === 'Escape') {
              e.stopPropagation();
              e.currentTarget.value = String(value);
              warning = '';
            }
          }}
        />{def.unit ?? ''}
      </div>
    {:else if def.control === 'radio'}
      <div class="chips" role="group" aria-label={title}>
        {#each def.options ?? [] as o (o.id)}
          <button type="button" disabled={!!reason} aria-pressed={o.id === value} onclick={() => studio.edit(id, o.id)}>{o.label}</button>
        {/each}
      </div>
    {:else if def.options}
      <select
        disabled={!!reason}
        aria-label={title}
        value={String(value)}
        onchange={(e) => {
          studio.edit(id, e.currentTarget.value);
          if (studio.error) e.currentTarget.value = String(studio.value(id));
        }}
      >
        {#each def.options as o (o.id)}<option value={o.id}>{o.label}</option>{/each}
      </select>
    {:else if def.type === 'boolean'}
      <input
        type="checkbox"
        disabled={!!reason}
        aria-label={title}
        checked={Boolean(value)}
        onchange={(e) => studio.edit(id, e.currentTarget.checked)}
      />
    {:else}
      {#if def.control === 'color'}
        <input
          type="color"
          aria-label={title + ' picker'}
          disabled={!!reason}
          value={/^#[0-9a-f]{6}$/i.test(String(value)) ? String(value) : def.default === 'auto' ? '#808080' : String(def.default)}
          onchange={(e) => { warning = ''; studio.edit(id, e.currentTarget.value); }}
        />
      {/if}
      <input
        type="text"
        disabled={!!reason}
        aria-label={title}
        value={String(value ?? '')}
        maxlength="180"
        onchange={(e) => editText(e.currentTarget)}
      />
    {/if}
    {#if def.control === 'color' && def.default === 'auto'}
      <button type="button" disabled={!!reason || value === 'auto'} onclick={() => { warning = ''; studio.edit(id, 'auto'); }}>Use automatic color</button>
    {/if}
    {#if measurement}<small>{measurement}</small>{/if}
    {#if changed}<small class="change">
        Modified{#if def.type === 'number'}
          · Original {original}{def.unit ?? ''}{/if}
      </small>{/if}
    {#if def.description}<small>{def.description}</small>{/if}
    {#if reason || warning}<small role="alert">{reason || warning}</small>{/if}
  </div>
{/if}

<style>
  .property.target {
    outline: 2px solid var(--sodium);
    outline-offset: 3px;
    border-radius: var(--r-sm);
  }
  .property {
    min-width: 0;
    display: grid;
    align-content: start;
    gap: 0.22rem;
    font-size: 0.82rem;
  }
  .caption,
  .adjust,
  .chips {
    display: flex;
    gap: 0.32rem;
    align-items: center;
    min-width: 0;
  }
  .caption > span {
    flex: 1;
    overflow-wrap: anywhere;
    font-weight: 600;
  }
  .chips {
    flex-wrap: wrap;
  }
  .adjust input[type='range'] {
    width: 0;
    min-width: 48px;
    flex: 1;
    margin: 0;
    accent-color: var(--accent, #ffba60);
    min-height: 32px;
    touch-action: pan-y;
    cursor: pointer;
  }
  .adjust input[type='range']::-webkit-slider-thumb {
    width: 18px;
    height: 18px;
    border-radius: 50%;
  }
  .step-btn {
    display: none;
    flex: none;
    width: 2.25rem;
    min-width: 2.25rem;
    padding: 0;
    font-weight: 700;
    font-size: 1rem;
    line-height: 1;
    justify-content: center;
    align-items: center;
  }
  .property input[type='number'] {
    width: 4.2rem;
    min-width: 0;
    padding: 0.24rem;
    border: 1px solid #8795ac80;
    font: inherit;
    font-variant-numeric: tabular-nums;
  }
  button,
  input:not([type='range']),
  select {
    color: inherit;
    font: inherit;
    min-height: 30px;
    padding: 0.25rem 0.4rem;
    border: 1px solid #8693ab66;
    border-radius: 0.42rem;
    background: var(--sunken, #151b26);
  }
  input[type='color'] {
    width: 100%;
    height: 2.25rem;
    padding: 0.15rem;
    cursor: pointer;
  }
  select,
  input[type='text'] {
    width: 100%;
    min-width: 0;
  }
  button {
    cursor: pointer;
  }
  button[aria-pressed='true'],
  button:hover {
    border-color: var(--accent, #ffba60);
    color: var(--accent, #ffba60);
  }
  button.star {
    font-size: 1.04rem;
    border: 0;
    background: none;
  }
  .reset {
    font-size: 0.74rem;
  }
  .change,
  .changed .caption > span {
    color: var(--accent, #ffba60);
  }
  small {
    font-size: 0.75rem;
    opacity: 0.87;
    overflow-wrap: anywhere;
  }
  @media (pointer: coarse), (max-width: 640px) {
    .adjust {
      gap: 0.24rem;
    }
    .step-btn {
      display: inline-flex;
      width: 2.1rem;
      min-width: 2.1rem;
      min-height: 2.55rem;
    }
    .adjust input[type='range'] {
      min-width: 40px;
      min-height: 2.65rem;
    }
    .adjust input[type='range']::-webkit-slider-thumb {
      width: 26px;
      height: 26px;
    }
    .adjust input[type='range']::-moz-range-thumb {
      width: 26px;
      height: 26px;
    }
    .property input[type='number'] {
      width: 3.25rem;
      text-align: center;
    }
    button,
    input:not([type='range']),
    select {
      min-height: 2.55rem;
    }
    button.star {
      min-width: 2.4rem;
    }
  }
  :focus-visible {
    outline: 2px solid var(--accent, #ffba60);
    outline-offset: 2px;
  }
</style>
