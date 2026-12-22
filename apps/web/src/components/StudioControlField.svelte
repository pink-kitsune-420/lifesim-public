<script lang="ts">
  import type { Snippet } from 'svelte';
  import { useStudio } from '../lib/studio/session.svelte';
  import type { ControlContext, Value } from '../lib/studio/registry';

  export interface FieldOption {
    id: string;
    label: string;
    swatch?: string | null;
  }

  export interface FieldSlotArgs {
    id: string;
    label: string;
    value: Value | undefined;
    disabledReason: string | undefined;
    rendererHint: string | undefined;
    set: (v: Value) => void;
  }

  let {
    id,
    variant = 'inspector',
    label = undefined,
    options = undefined,
    extraOption = undefined,
    valueOverride = undefined,
    onChangeOverride = undefined,
    disabledReasonOverride = undefined,
    hint = undefined,
    statusNote = undefined,
    measurement = undefined,
    focus = undefined,
    colorFallback = undefined,
    context = undefined,
    showRendererHint = false,
    slot = undefined,
    footerSlot = undefined,
  }: {
    id: string;
    variant?: 'inspector' | 'compact';
    label?: string;
    options?: readonly FieldOption[];
    extraOption?: FieldOption;
    valueOverride?: Value;
    onChangeOverride?: (value: Value) => void;
    disabledReasonOverride?: string;
    hint?: string;
    statusNote?: string;
    measurement?: string;
    focus?: () => void;
    colorFallback?: string;
    context?: ControlContext;
    showRendererHint?: boolean;
    slot?: Snippet<[FieldSlotArgs]>;
    footerSlot?: Snippet;
  } = $props();

  const uid = $props.id();
  const reasonId = $derived(`${uid}-reason`);
  const studio = useStudio();
  const custom = $derived(studio.renderer(id));
  let failed = $state(false);
  function mount(node: HTMLElement) {
    if (!custom || currentValue === undefined) return;
    let active = true;
    try {
      const cleanup = custom(node, {
        id,
        label: title,
        value: currentValue,
        set: (v) => {
          if (active) applyValue(v);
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
  const currentValue = $derived(valueOverride !== undefined ? valueOverride : studio.value(id));
  const original = $derived(studio.original(id));
  const changed = $derived(studio.modified(id));
  const readFn = (k: string) => studio.value(k);
  const registryReason = $derived(studio.registry.disabled(id, readFn, new Set(), context));
  const reason = $derived(disabledReasonOverride ?? registryReason);
  const activeRenderer = $derived(context?.renderer ?? studio.view.renderer);
  const rHint = $derived(showRendererHint ? studio.registry.rendererHint(id, activeRenderer) : undefined);
  const resolvedOptions = $derived.by(() => {
    const base = options ?? def?.options ?? [];
    if (!extraOption) return base;
    if (base.some((o) => o.id === extraOption.id)) return base;
    return [extraOption, ...base];
  });
  let warning = $state('');

  function applyValue(v: Value) {
    if (onChangeOverride) onChangeOverride(v);
    else studio.edit(id, v);
  }

  function number(el: HTMLInputElement) {
    const n = el.valueAsNumber;
    if (!Number.isFinite(n) || !el.validity.valid) {
      warning = el.validationMessage || 'Enter a valid number.';
      el.value = String(currentValue);
      return;
    }
    warning = '';
    focus?.();
    applyValue(n);
  }

  function editText(input: HTMLInputElement) {
    let next = input.value;
    if (def?.control === 'color' && def.default === 'auto') {
      next = next.trim().toLowerCase() || 'auto';
      if (/^#[0-9a-f]{3}$/.test(next))
        next =
          '#' +
          next
            .slice(1)
            .split('')
            .map((c) => c + c)
            .join('');
      if (next !== 'auto' && !/^#[0-9a-f]{6}$/.test(next)) {
        warning = 'Enter a color such as #4281a6 or choose automatic color.';
        input.value = String(currentValue);
        return;
      }
      input.value = next;
      warning = '';
    }
    applyValue(next);
  }

  const colorValue = $derived(
    /^#[0-9a-f]{6}$/i.test(String(currentValue))
      ? String(currentValue)
      : (colorFallback ?? (def?.default === 'auto' ? '#808080' : /^#[0-9a-f]{6}$/i.test(String(def?.default)) ? String(def?.default) : '#808080')),
  );
</script>

{#if def}
  {#if variant === 'compact'}
    <div
      class="compact-field"
      class:disabled={!!reason}
      data-property={id}
      data-renderer-support={def.rendererSupport ?? 'both'}
      data-observer-private={def.private ? true : undefined}
    >
      {#if slot}
        {@render slot({ id, label: title, value: currentValue, disabledReason: reason, rendererHint: rHint, set: applyValue })}
      {:else if custom && !failed && !reason}
        <span class="field-caption">{title}</span>
        {#key currentValue}<div use:mount></div>{/key}
      {:else if def.control === 'swatch' && resolvedOptions.length}
        <div class="swatch-field" role="group" aria-label={title} aria-describedby={reason ? reasonId : undefined}>
          <span class="field-caption">{title}</span>
          <div class="swatches">
            {#each resolvedOptions as o (o.id)}
              <button
                type="button"
                class="swatch-dot"
                class:on={o.id === currentValue}
                style:--swatch={o.swatch ?? '#888'}
                aria-label={`${title}: ${o.label}`}
                aria-pressed={o.id === currentValue}
                disabled={!!reason}
                title={reason ?? o.label}
                onclick={() => applyValue(o.id)}
              ></button>
            {/each}
          </div>
        </div>
      {:else if (def.control === 'radio' || def.control === 'preset') && resolvedOptions.length}
        <span class="field-caption">{title}</span>
        <div class="chips" role="group" aria-label={title} aria-describedby={reason ? reasonId : undefined}>
          {#each resolvedOptions as o (o.id)}
            <button
              type="button"
              disabled={!!reason}
              title={reason ?? undefined}
              aria-pressed={o.id === currentValue}
              onclick={() => applyValue(o.id)}
            >
              {o.label}
            </button>
          {/each}
        </div>
      {:else if def.control === 'color'}
        <label title={reason ?? hint ?? undefined}>
          <span>{title}</span>
          <input
            type="color"
            aria-label={title}
            aria-describedby={reason ? reasonId : undefined}
            disabled={!!reason}
            value={colorValue}
            onchange={(e) => {
              warning = '';
              applyValue(e.currentTarget.value);
            }}
          />
        </label>
      {:else if def.type === 'boolean'}
        <label class="toggle-field" title={reason ?? hint ?? undefined}>
          <input
            type="checkbox"
            aria-label={title}
            aria-describedby={reason ? reasonId : undefined}
            disabled={!!reason}
            checked={Boolean(currentValue)}
            onchange={(e) => applyValue(e.currentTarget.checked)}
          />
          <span>{title}</span>
        </label>
      {:else if def.type === 'number'}
        <label title={reason ?? hint ?? undefined}>
          <span>
            {title}{#if measurement}
              <output>{measurement}</output>{/if}
          </span>
          <input
            type="range"
            aria-label={title}
            aria-valuetext={measurement ?? String(currentValue) + (def.unit ?? '')}
            aria-describedby={reason ? reasonId : undefined}
            disabled={!!reason}
            min={def.min}
            max={def.max}
            step={def.step}
            value={Number(currentValue)}
            onpointerdown={(e) => studio.begin(id, e)}
            oninput={(e) => number(e.currentTarget)}
          />
        </label>
      {:else if resolvedOptions.length}
        <label title={reason ?? hint ?? undefined}>
          <span>{title}</span>
          <select
            aria-label={title}
            aria-describedby={reason ? reasonId : undefined}
            disabled={!!reason}
            value={String(currentValue ?? '')}
            onchange={(e) => {
              applyValue(e.currentTarget.value);
              if (!onChangeOverride && studio.error) e.currentTarget.value = String(studio.value(id));
            }}
          >
            {#each resolvedOptions as o (o.id)}<option value={o.id}>{o.label}</option>{/each}
          </select>
        </label>
      {:else}
        <label title={reason ?? hint ?? undefined}>
          <span>{title}</span>
          <input
            type="text"
            aria-label={title}
            aria-describedby={reason ? reasonId : undefined}
            disabled={!!reason}
            value={String(currentValue ?? '')}
            maxlength="180"
            onchange={(e) => editText(e.currentTarget)}
          />
        </label>
      {/if}
      {#if statusNote}<small class="status-note">{statusNote}</small>{/if}
      {#if hint && !reason}<small class="hint-note">{hint}</small>{/if}
      {#if rHint && !reason}<small class="renderer-hint" data-renderer-hint>{rHint}</small>{/if}
      {#if reason || warning}<small id={reasonId} class="disabled-reason" data-disabled-reason role="alert">{reason || warning}</small>{/if}
      {#if footerSlot}{@render footerSlot()}{/if}
    </div>
  {:else}
    <div
      class="property"
      class:changed
      class:target={studio.view.target === id}
      data-property={id}
      data-renderer-support={def.rendererSupport ?? 'both'}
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
      {#if slot}
        {@render slot({ id, label: title, value: currentValue, disabledReason: reason, rendererHint: rHint, set: applyValue })}
      {:else if custom && !failed && !reason}
        {#key currentValue}<div use:mount></div>{/key}
      {:else if def.type === 'number'}
        <div class="adjust">
          <button
            type="button"
            class="step-btn"
            aria-label={'Decrease ' + title}
            disabled={!!reason || Number(currentValue) <= (def.min ?? -Infinity)}
            onclick={() => {
              const step = def.step ?? 1;
              const next = Math.max(def.min ?? -Infinity, Math.round((Number(currentValue) - step) * 1000) / 1000);
              focus?.();
              applyValue(next);
            }}
          >
            −
          </button>
          <input
            type="range"
            aria-label={title}
            aria-valuetext={measurement ?? String(currentValue) + (def.unit ?? '')}
            aria-describedby={reason ? reasonId : undefined}
            disabled={!!reason}
            title={reason ?? undefined}
            min={def.min}
            max={def.max}
            step={def.step}
            value={Number(currentValue)}
            onpointerdown={(e) => studio.begin(id, e)}
            oninput={(e) => number(e.currentTarget)}
          />
          <button
            type="button"
            class="step-btn"
            aria-label={'Increase ' + title}
            disabled={!!reason || Number(currentValue) >= (def.max ?? Infinity)}
            onclick={() => {
              const step = def.step ?? 1;
              const next = Math.min(def.max ?? Infinity, Math.round((Number(currentValue) + step) * 1000) / 1000);
              focus?.();
              applyValue(next);
            }}
          >
            +
          </button>
          <input
            type="number"
            aria-label={title + ' value'}
            aria-describedby={reason ? reasonId : undefined}
            disabled={!!reason}
            title={reason ?? undefined}
            min={def.min}
            max={def.max}
            step={def.step}
            value={Number(currentValue)}
            required
            onchange={(e) => number(e.currentTarget)}
            onkeydown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                e.currentTarget.blur();
              }
              if (e.key === 'Escape') {
                e.stopPropagation();
                e.currentTarget.value = String(currentValue);
                warning = '';
              }
            }}
          />{def.unit ?? ''}
        </div>
      {:else if def.control === 'swatch' && resolvedOptions.length}
        <div class="swatches" role="group" aria-label={title} aria-describedby={reason ? reasonId : undefined}>
          {#each resolvedOptions as o (o.id)}
            <button
              type="button"
              class="swatch-dot"
              class:on={o.id === currentValue}
              style:--swatch={o.swatch ?? '#888'}
              aria-label={`${title}: ${o.label}`}
              aria-pressed={o.id === currentValue}
              disabled={!!reason}
              title={reason ?? o.label}
              onclick={() => applyValue(o.id)}
            ></button>
          {/each}
        </div>
      {:else if def.control === 'radio' || def.control === 'preset'}
        <div class="chips" role="group" aria-label={title} aria-describedby={reason ? reasonId : undefined}>
          {#each resolvedOptions as o (o.id)}
            <button
              type="button"
              disabled={!!reason}
              title={reason ?? undefined}
              aria-pressed={o.id === currentValue}
              onclick={() => applyValue(o.id)}
            >
              {o.label}
            </button>
          {/each}
        </div>
      {:else if resolvedOptions.length}
        <select
          disabled={!!reason}
          aria-label={title}
          aria-describedby={reason ? reasonId : undefined}
          title={reason ?? undefined}
          value={String(currentValue)}
          onchange={(e) => {
            applyValue(e.currentTarget.value);
            if (!onChangeOverride && studio.error) e.currentTarget.value = String(studio.value(id));
          }}
        >
          {#each resolvedOptions as o (o.id)}<option value={o.id}>{o.label}</option>{/each}
        </select>
      {:else if def.type === 'boolean'}
        <input
          type="checkbox"
          disabled={!!reason}
          aria-label={title}
          aria-describedby={reason ? reasonId : undefined}
          title={reason ?? undefined}
          checked={Boolean(currentValue)}
          onchange={(e) => applyValue(e.currentTarget.checked)}
        />
      {:else}
        {#if def.control === 'color'}
          <input
            type="color"
            aria-label={title + ' picker'}
            aria-describedby={reason ? reasonId : undefined}
            disabled={!!reason}
            title={reason ?? undefined}
            value={colorValue}
            onchange={(e) => {
              warning = '';
              applyValue(e.currentTarget.value);
            }}
          />
        {/if}
        <input
          type="text"
          disabled={!!reason}
          aria-label={title}
          aria-describedby={reason ? reasonId : undefined}
          title={reason ?? undefined}
          value={String(currentValue ?? '')}
          maxlength="180"
          onchange={(e) => editText(e.currentTarget)}
        />
      {/if}
      {#if def.control === 'color' && def.default === 'auto'}
        <button
          type="button"
          disabled={!!reason || currentValue === 'auto'}
          title={reason ?? undefined}
          onclick={() => {
            warning = '';
            applyValue('auto');
          }}
        >
          Use automatic color
        </button>
      {/if}
      {#if measurement}<small>{measurement}</small>{/if}
      {#if changed}<small class="change">
          Modified{#if def.type === 'number'}
            · Original {original}{def.unit ?? ''}{/if}
        </small>{/if}
      {#if def.description}<small>{def.description}</small>{/if}
      {#if rHint && !reason}<small class="renderer-hint" data-renderer-hint>{rHint}</small>{/if}
      {#if reason || warning}<small id={reasonId} data-disabled-reason role="alert">{reason || warning}</small>{/if}
      {#if footerSlot}{@render footerSlot()}{/if}
    </div>
  {/if}
{/if}

<style>
  .compact-field {
    display: grid;
    min-width: 0;
    gap: 0.25rem;
    align-content: start;
  }
  .compact-field label {
    display: grid;
    min-width: 0;
    gap: 0.25rem;
    font-size: 0.8rem;
  }
  .compact-field label.toggle-field {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }
  .compact-field .field-caption {
    font-size: 0.8rem;
    font-weight: 600;
  }
  .compact-field select,
  .compact-field input[type='text'] {
    width: 100%;
    max-width: 100%;
    min-width: 0;
    box-sizing: border-box;
  }
  .compact-field input[type='color'] {
    width: 100%;
    min-height: 2.2rem;
    padding: 0.1rem;
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: 0.4rem;
    cursor: pointer;
  }
  .compact-field input[type='color']:disabled,
  .compact-field select:disabled,
  .compact-field input:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
  .compact-field .status-note,
  .compact-field .hint-note,
  .compact-field .renderer-hint,
  .compact-field .disabled-reason {
    font-size: 0.74rem;
    line-height: 1.4;
    overflow-wrap: anywhere;
  }
  .compact-field .status-note,
  .compact-field .hint-note {
    color: var(--muted, #b8c3da);
  }
  .compact-field .renderer-hint {
    color: #9ec5fe;
    opacity: 0.88;
  }
  .compact-field .disabled-reason {
    color: #ffd695;
  }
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
  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 0.32rem;
  }
  .swatch-dot {
    width: 1.45rem;
    height: 1.45rem;
    border-radius: 999px;
    border: 2px solid var(--line);
    background: var(--swatch, #888);
    cursor: pointer;
    padding: 0;
  }
  .swatch-dot.on {
    border-color: var(--accent, var(--sodium));
    box-shadow: 0 0 0 2px var(--raised);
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
  .property button,
  .property input:not([type='range']),
  .property select {
    color: inherit;
    font: inherit;
    min-height: 30px;
    padding: 0.25rem 0.4rem;
    border: 1px solid #8693ab66;
    border-radius: 0.42rem;
    background: var(--sunken, #151b26);
  }
  .property input[type='color'] {
    width: 100%;
    height: 2.25rem;
    padding: 0.15rem;
    cursor: pointer;
  }
  .property select,
  .property input[type='text'] {
    width: 100%;
    min-width: 0;
  }
  .property button {
    cursor: pointer;
  }
  .property button[aria-pressed='true'],
  .property button:hover {
    border-color: var(--accent, #ffba60);
    color: var(--accent, #ffba60);
  }
  .property button.star {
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
  .property small {
    font-size: 0.75rem;
    opacity: 0.87;
    overflow-wrap: anywhere;
  }
  .property .renderer-hint {
    color: #9ec5fe;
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
    .property button,
    .property input:not([type='range']),
    .property select {
      min-height: 2.55rem;
    }
    .property button.star {
      min-width: 2.4rem;
    }
  }
  :focus-visible {
    outline: 2px solid var(--accent, #ffba60);
    outline-offset: 2px;
  }
</style>
