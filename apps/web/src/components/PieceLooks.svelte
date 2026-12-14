<script lang="ts">
  import { CHARACTER_VISUAL_OPTIONS, garmentPieces, planPieceLook, supportsPieceLook, type PieceLookPlan, type PieceLook } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';
  import { useStudio } from '../lib/studio/session.svelte';
  let { pending = $bindable(), disabled }: { pending?: PieceLookPlan; disabled: boolean } = $props();
  const studio = useStudio();
  const copies = $derived.by(() => {
    void session.version;
    return garmentPieces(session.game!).filter(
      (p) => p.kind === 'person' && p.slot === 'outerwear' && (p.look || studio.paths.some((path) => path.item === p.item)),
    );
  });
  let dialog = $state<HTMLDialogElement>();
  let serial = $state(0);
  let style = $state('');
  let color = $state('');
  const colors = CHARACTER_VISUAL_OPTIONS.outfitColor;
  const piece = $derived(copies.find((p) => p.serial === serial));
  const paths = $derived(studio.paths.filter((path) => path.item === piece?.item));
  const selected = $derived(paths.find((p) => p.style === style));
  const saved = $derived(piece?.look);
  const available = $derived(!!piece && !!saved && paths.some((p) => p.style === saved.topStyle) && supportsPieceLook(piece.item, saved));
  const read = (key: string) => studio.value('lifesim.look.' + key);
  function choose(n: number) {
    serial = n;
    style = paths.find((p) => p.style === read('topStyle'))?.style ?? paths[0]?.style ?? '';
    color = String(read('outfitColor'));
  }
  function open() {
    choose(pending?.serial ?? copies.find((p) => p.serial === serial)?.serial ?? copies[0]!.serial);
    dialog?.showModal();
  }
  function current(): PieceLook {
    return {
      topStyle: style,
      outfitColor: color,
      leftCuffPct: Number(read('leftCuffPct')),
      rightCuffPct: Number(read('rightCuffPct')),
      jacketOpenPct: selected?.closure === 'zip' ? Number(read('jacketOpenPct')) : 0,
    };
  }
  function preview(look: PieceLook, remember = false) {
    if (!piece || !supportsPieceLook(piece.item, look)) return;
    const plan = remember ? planPieceLook(session.game!, serial, look) : undefined;
    if (remember && !plan) return;
    const patch = Object.fromEntries(Object.entries({ ...look, topLayer: 'worn' }).map(([key, v]) => ['lifesim.look.' + key, v]));
    studio.run((d) => d.setMany(patch, 'Preview ' + piece!.label + ' #' + serial));
    if (studio.error) return;
    pending = plan;
    dialog?.close();
  }
  // A new outfit edit or undo withdraws an earlier confirmation.
  $effect(() => {
    const look = pending?.look;
    if (look && (read('topLayer') === 'removed' || Object.entries(look).some(([k, v]) => read(k) !== v))) pending = undefined;
  });
</script>

{#if copies.length}
  <button class="open" type="button" disabled={disabled || !!studio.track.preview} onclick={open}>
    {pending ? (pending.look ? 'Remember #' : 'Clear #') + pending.serial : 'Garment looks'}
  </button>
  <dialog
    bind:this={dialog}
    aria-label="Garment looks"
    onkeydown={(e) => {
      if (e.key === 'Escape') e.stopPropagation();
    }}
  >
    <header>
      <h3>Garment looks</h3>
      <button type="button" onclick={() => dialog?.close()}>Close</button>
    </header>
    <p>Choose a carried copy. Preview its cut and color with your current sleeve and opening settings. Adjust these in Clothing.</p>
    <label>
      Garment copy<select value={serial} onchange={(e) => choose(Number(e.currentTarget.value))}>
        {#each copies as p (p.serial)}
          <option value={p.serial}>{p.label} #{p.serial}{p.look ? ' · Saved' : ''}</option>
        {/each}
      </select>
    </label>
    {#if saved}
      <section>
        <strong>Saved on #{serial}</strong>
        {#if available}
          <p>
            {paths.find((p) => p.style === saved.topStyle)?.name} · {colors.find((c) => c.id === saved.outfitColor)?.label} · cuffs {saved.leftCuffPct}%
            / {saved.rightCuffPct}%
          </p>
          <button type="button" onclick={() => preview(saved)}>Recall look</button>
        {:else}<p>This cut is unavailable. Reinstall its provider to recall it.</p>{/if}
        <button
          type="button"
          onclick={() => {
            pending = planPieceLook(session.game!, serial, null);
            dialog?.close();
          }}
        >
          Clear on save
        </button>
      </section>
    {/if}
    {#if paths.length}
      <label>
        Outerwear cut<select bind:value={style}>
          {#each paths as path}<option value={path.style}>{path.name}</option>{/each}
        </select>
      </label>
      <label>
        Garment color<select bind:value={color}>
          {#each colors as o}<option value={o.id}>{o.label}</option>{/each}
        </select>
      </label>
      <div class="actions">
        <button type="button" onclick={() => preview(current())}>Preview only</button>
        <button type="button" class="primary" onclick={() => preview(current(), true)}>Remember on #{serial}</button>
      </div>
    {/if}
    {#if pending}<button
        type="button"
        onclick={() => {
          pending = undefined;
          dialog?.close();
        }}
      >
        Discard pending change
      </button>{/if}
    {#if studio.error}<p role="alert">{studio.error}</p>{/if}
    <p>Save Look confirms one pending change. Changing these settings withdraws it. Your belongings stay where they are.</p>
  </dialog>
{/if}

<style>
  dialog {
    max-height: 85dvh;
    overflow: auto;
    width: min(26rem, 94vw);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    padding: 1rem;
    background: var(--panel);
    color: var(--paper);
  }
  dialog::backdrop {
    background: #050917ac;
  }
  header,
  .actions {
    display: flex;
    gap: 0.5rem;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
  }
  h3 {
    margin: 0;
  }
  p {
    font-size: var(--t-sm);
    color: var(--muted);
    line-height: 1.4;
  }
  label {
    display: grid;
    gap: 0.3rem;
    margin: 0.65rem 0;
  }
  section {
    padding: 0.65rem;
    background: var(--sunken);
    border-radius: var(--r-sm);
  }
  select,
  button {
    font: inherit;
    max-width: 100%;
    min-width: 0;
    min-height: 2.35rem;
    color: var(--paper);
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    padding: 0.35rem 0.6rem;
  }
  button {
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.6;
    cursor: default;
  }
  .primary {
    background: #ffb451;
    color: #141923;
    font-weight: 700;
  }
  .open {
    font-size: var(--t-sm);
  }
</style>
