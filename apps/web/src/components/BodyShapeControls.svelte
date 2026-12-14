<script lang="ts">
  import StudioHistory from './StudioHistory.svelte';
  import StudioInspector from './StudioInspector.svelte';
  import { useStudio } from '../lib/studio/session.svelte';
  const studio = useStudio();
  import { profileContour, type RigPalette, type AnatomyModExtension } from '@lifesim/bundled';
  import StudioTimeline from './StudioTimeline.svelte';
  import { captureShape, shapeAt, editFields, type Look, type Fields, type Milestone } from '../lib/body-shape';
  let { look, palette, extensions, values }: { look: Look; palette: RigPalette; extensions: AnatomyModExtension[]; values: Fields } = $props();
  let previous = $state<Milestone>();
  let inspectorOpen = $state(false);
  $effect(() => {
    if (studio.view.search || studio.view.category || studio.view.mode !== 'Basic') {
      inspectorOpen = true;
    }
  });
  function selectStep(ext: AnatomyModExtension, id: string) {
    studio.track.finish();
    previous ??= captureShape('Original', palette, extensions, values, look);
    const key = ext.id + ':' + ext.shapeSteps!.key;
    const next = editFields(extensions, { ...values, [key]: 'custom' }, { ...values, [key]: id }, palette, look);
    studio.apply(next.look, next.values, 'Apply stage');
  }
  function restore() {
    studio.track.finish();
    if (!previous) return;
    const result = shapeAt([previous], 0, extensions, values, palette);
    // A stage only touched local controls. Keep subsequent frame and sizing edits.
    studio.apply({ ...look, chestContourPct: result.look.chestContourPct }, result.values, 'Restore stage');
    previous = undefined;
  }
</script>

<div class="shape" data-observer-private>
  <div class="pinned-history"><StudioHistory /></div>
  <section data-observer-private class="shape-body" aria-label="Body shape and transition timeline">
    {#each extensions as ext (ext.id)}
      {#if ext.shapeSteps}
        {@const group = ext.shapeSteps}
        {@const selected = values[ext.id + ':' + group.key] ?? values[group.key]}
        {@const step = group.choices.find((x) => x.id === selected)}
        <div class="line">
          <strong>{ext.fields.find((f) => f.key === group.key)?.label ?? ext.label}</strong>
          {#if step}<small>
              {step.label}{(palette.chestContourPct ?? profileContour(palette.chestStyle)) !== step.contour ||
              Object.entries(step.values).some(([k, v]) => (values[ext.id + ':' + k] ?? values[k] ?? v) !== v)
                ? ' · edited'
                : ''}
            </small>{/if}
        </div>
        <div class="choices" role="group" aria-label="Shape stages">
          {#each group.choices as item (item.id)}
            <button type="button" aria-pressed={item.id === selected} title={item.description} onclick={() => selectStep(ext, item.id)}>
              {item.label}
            </button>
          {/each}
        </div>
        <p aria-live="polite">
          {step?.description ?? 'Explore these adult shapes in either direction.'} Each is an illustration. Development varies and has no fixed timeline
          here.
        </p>
      {/if}
    {/each}
    {#if previous && extensions.some((ext) => ext.shapeSteps)}
      <button type="button" onclick={restore}>Restore pre-stage shape</button>
    {/if}
    <details class="adv-inspector" bind:open={inspectorOpen}>
      <summary>Advanced Property Inspector &amp; Saved Looks</summary>
      <div class="adv-inspector-body">
        <StudioInspector />
        <StudioTimeline {extensions} onselect={() => (previous = undefined)} />
      </div>
    </details>
  </section>
</div>

<style>
  .shape {
    display: contents;
  }
  .pinned-history {
    position: sticky;
    top: 0;
    z-index: 3;
    padding: 0.42rem 0.35rem;
    background: var(--raised);
    border-bottom: 1px solid var(--line);
  }
  @media (max-height: 650px) and (max-width: 960px) {
    .pinned-history {
      position: static;
    }
  }
  .shape-body {
    display: grid;
    gap: 0.55rem;
    min-width: 0;
    color: inherit;
    font-size: 0.83rem;
    padding: 0.8rem;
    border: 1px solid #8394af55;
    border-radius: 12px;
    background: #11172440;
    container-type: inline-size;
  }
  .line {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }
  small,
  p {
    font-size: 0.74rem;
    line-height: 1.45;
    opacity: 0.88;
    margin: 0;
  }
  .choices {
    display: flex;
    gap: 0.3rem;
    flex-wrap: wrap;
  }
  .adv-inspector {
    margin-top: 0.25rem;
    padding: 0.45rem 0.6rem;
    border-radius: 9px;
    border: 1px dashed #8394af66;
    background: #0d121d45;
  }
  .adv-inspector > summary {
    cursor: pointer;
    font-weight: 600;
    font-size: 0.78rem;
    opacity: 0.92;
  }
  .adv-inspector-body {
    display: grid;
    gap: 0.6rem;
    margin-top: 0.6rem;
  }
  button {
    cursor: pointer;
    background: #141a266b;
    color: inherit;
    border: 1px solid #899ab454;
    border-radius: 7px;
    padding: 0.44rem 0.5rem;
    font: inherit;
    min-height: 32px;
    min-width: 0;
  }
  button:hover,
  button:focus-visible {
    border-color: var(--accent, #ffb54c);
  }
  .choices button {
    flex: 1;
  }
  .choices button[aria-pressed='true'] {
    border-color: var(--accent);
    color: var(--accent);
  }
</style>
