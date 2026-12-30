<script lang="ts">
  import {
    BUILTIN_POSES,
    CHIBI_CONTROLS,
    characterChibi,
    characterRigPaletteOf,
    chibiLook,
    chibiPack,
    chibiPresetsOf,
    readChibiLook,
    setCharacterChibi,
    type ChibiLook,
    type ChibiPreset,
  } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';
  import { currentArtStyle } from '../lib/art-style.svelte';
  import { evaluateRig2DFrame } from '../lib/rig2d/rig2d-skeleton';
  import { paintRigActor } from '../lib/rig2d/rig2d-puppet';
  import { chibiPose, chibiRig, fitChibi, supportsChibi } from '../lib/rig2d/chibi-rig';
  import { gaitBody, freshGait } from '../lib/world/gait-body';

  let upload = $state<HTMLInputElement>();
  let dialog = $state<HTMLDialogElement>();
  let canvas = $state<HTMLCanvasElement>();
  let active = $state(false);
  let who = $state('');
  let label = $state('');
  let shape = $state(chibiLook('Rounded', {}).shape);
  let facing = $state(0);
  let note = $state('');
  let failed = $state(false);
  let saved = $state('');
  const game = $derived(session.game);
  const presets = $derived(game ? chibiPresetsOf(game.content) : []);
  const people = $derived.by(() => {
    if (!active || !game) return [];
    const player = game.player;
    return [
      player,
      ...(session.shared ? [] : Object.values(game.world.characters).filter((c) => c.id !== player.id && game.rel(player.id, c.id).flags.knowsName)),
    ];
  });
  const palette = $derived(active && game && who ? characterRigPaletteOf(game, who, 'casual', { dressState: 'clothed' }) : null);
  const choice = $derived(
    presets.find((t) => t.label === label && CHIBI_CONTROLS.every(([id, , , , value]) => (t.shape[id] ?? value) === shape[id]))?.id,
  );
  const supported = $derived(!!palette && supportsChibi(palette));

  function message(text: string, isError = false) {
    note = text;
    failed = isError;
  }
  function load(look: ChibiLook) {
    label = look.label;
    shape = { ...look.shape };
    message('');
  }
  function preset(entry: ChibiPreset) {
    try {
      load(chibiLook(entry.label, entry.shape));
    } catch {
      message('This preset has invalid proportions.', true);
    }
  }
  function select(id: string) {
    if (!game) return;
    who = id;
    const look = characterChibi(game, id);
    saved = look?.label ?? '';
    load(look ?? chibiLook('A · Rounded', {}));
  }
  function open() {
    if (!game) return;
    active = true;
    facing = 0;
    select(game.player.id);
    dialog?.showModal();
  }
  function apply(clear = false) {
    if (!game || !people.some((c) => c.id === who) || session.takenOver) return;
    try {
      const next = clear ? null : chibiLook(label, shape);
      session.mutate((g) => setCharacterChibi(g, who, next));
      saved = next?.label ?? '';
      message(clear ? 'Restored the usual appearance.' : 'Applied to ' + game.char(who).name + '.');
    } catch {
      message('Check your design name and proportions.', true);
    }
  }
  async function readFile(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const id = who;
    try {
      if (file.size > 8192) throw Error();
      const value = readChibiLook(JSON.parse(await file.text()));
      if (active && who === id) {
        load(value);
        message('Imported for preview. Apply to keep this design.');
      }
    } catch {
      message('Choose a valid LifeSim chibi JSON file up to 8 KB.', true);
    }
  }
  function download(asPack = false) {
    const look = chibiLook(label, shape);
    const design = asPack ? chibiPack(look) : look;
    const url = URL.createObjectURL(new Blob([JSON.stringify(design, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'id' in design ? design.id + '.json' : 'lifesim.chibi.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  $effect(() => {
    if (!active || !palette || !supported || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rig = chibiRig(chibiLook('Preview', shape));
    const pose = BUILTIN_POSES['studio-stand']!;
    const actor = { actorId: who, palette, pose, yawDeg: facing };
    const { width, height } = canvas;
    const scale = Math.min(385, (height - 90) / (rig.height * (palette.heightScale ?? 1)));
    const frame = fitChibi(
      evaluateRig2DFrame({
        ...actor,
        stageWidth: width,
        stageHeight: height,
        centerX: width / 2,
        groundY: height - 46,
        figureHeightPx: scale * 1.68,
        liveJoints3D: chibiPose(gaitBody(freshGait(0)), rig, true),
        stageMetres: true,
        showVitalsFx: false,
        elapsedSeconds: 0,
        representationMode: 'anime',
      }),
      rig,
    );
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    paintRigActor(ctx, frame, { ...actor, hideShadow: true }, currentArtStyle());
    ctx.restore();
  });
</script>

{#if game}
  <button type="button" class="opener" onclick={open}>2D chibi designer</button>
  <dialog bind:this={dialog} aria-labelledby="chibi-title" onclose={() => (active = false)}>
    <header>
      <h2 id="chibi-title">2D chibi designer</h2>
      <button type="button" onclick={() => dialog?.close()}>Done</button>
    </header>
    {#if active}
      <p>Choose one character for Side, Angled and Top views. Only their clothed 2D appearance changes.</p>
      <label class="choose">
        Character<select aria-label="Chibi character" value={who} onchange={(e) => select(e.currentTarget.value)}>
          {#each people as person (person.id)}<option value={person.id}>{person.name}{person.id === game.player.id ? ' (you)' : ''}</option>{/each}
        </select>
      </label>
      <div class="layout">
        <div class="sample">
          {#if supported}
            <canvas bind:this={canvas} width="520" height="664" aria-label="Chibi preview"></canvas>
            <label>Turn <input type="range" min="-180" max="180" bind:value={facing} aria-label="Turn chibi" /> {facing}°</label>
          {:else}<p>This drawing is available for human characters. Other body plans keep their own rig.</p>{/if}
          <small>In use · {saved || 'Usual appearance'}</small>
        </div>
        <div class="controls">
          <div class="actions">
            {#each presets as entry (entry.id)}<button type="button" aria-pressed={choice === entry.id} onclick={() => preset(entry)}>
                {entry.label}
              </button>{/each}
          </div>
          <label class="choose">Design name<input maxlength="40" bind:value={label} oninput={() => message('')} /></label>
          {#each CHIBI_CONTROLS as [key, title, min, max] (key)}
            <label class="slider">
              {title}<input type="range" {min} {max} aria-label={title} bind:value={shape[key]} oninput={() => message('')} /><output>
                {shape[key]}%
              </output>
            </label>
          {/each}
          <div class="actions">
            <button type="button" class="primary" disabled={!supported || !label.trim() || session.takenOver} onclick={() => apply()}>
              Apply to character
            </button>
            <button
              type="button"
              disabled={!saved || session.takenOver}
              title={saved ? 'Return to the world’s usual style' : 'No custom design is in use'}
              onclick={() => apply(true)}
            >
              Restore usual look
            </button>
          </div>
          <div class="actions">
            <button type="button" disabled={!label.trim()} onclick={() => download()}>Export JSON</button>
            <button
              type="button"
              disabled={!label.trim()}
              onclick={() => download(true)}
              title="Add this design as a preset through the mod pack loader"
            >
              Export mod pack
            </button>
            <button type="button" onclick={() => upload?.click()}>Import JSON</button><input
              type="file"
              hidden
              bind:this={upload}
              accept=".json"
              aria-label="Import chibi design"
              onchange={(e) => void readFile(e.currentTarget)}
            />
          </div>
          {#if session.takenOver}<p>This life is open on another device.</p>{:else if !label.trim()}<p>
              Enter a design name to apply or export.
            </p>{/if}
          <small role="status" class:failed>{note}</small>
        </div>
      </div>
    {/if}
  </dialog>
{/if}

<style>
  .opener {
    margin-top: 0.5rem;
  }
  dialog {
    width: min(48rem, 94vw);
    max-height: 92dvh;
    overflow: auto;
    color: var(--ink);
    background: var(--panel, #fffaf0);
    border: 1px solid var(--line);
    border-radius: 1rem;
    padding: 1rem;
    margin: auto;
  }
  dialog::backdrop {
    background: #081a28aa;
  }
  header,
  .actions,
  .choose,
  .sample label {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    flex-wrap: wrap;
  }
  header {
    justify-content: space-between;
  }
  h2,
  p {
    margin: 0;
  }
  p {
    font-size: 0.9rem;
    margin: 0.5rem 0 0.75rem;
  }
  .layout {
    margin-top: 1rem;
    display: grid;
    gap: 1rem;
    grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.2fr);
  }
  .sample,
  .controls {
    display: flex;
    flex-direction: column;
    min-width: 0;
    gap: 0.6rem;
  }
  canvas {
    display: block;
    width: 100%;
    height: auto;
    background: linear-gradient(#e0eee9 0 91%, #cadfd6 91%);
    border-radius: 0.7rem;
  }
  .slider {
    display: grid;
    grid-template-columns: 7.3rem minmax(3rem, 1fr) 3.15rem;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.9rem;
  }
  input[type='range'] {
    width: 100%;
    min-width: 0;
    flex: 1;
    accent-color: #22887b;
    cursor: pointer;
    padding: 0;
  }
  output {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .choose input,
  .choose select {
    flex: 1;
    min-width: 0;
  }
  button {
    font: inherit;
    font-size: 0.9rem;
    padding: 0.36rem 0.62rem;
    border-radius: 0.5rem;
  }
  button:disabled {
    opacity: 0.56;
  }
  h2 {
    font-size: 1.25rem;
  }
  button.primary,
  button[aria-pressed='true'] {
    background: #166c60;
    color: white;
  }
  small {
    overflow-wrap: anywhere;
  }
  .failed {
    color: var(--danger, #b74332);
  }
  @media (max-width: 680px) {
    .layout {
      grid-template-columns: 1fr;
    }
    .sample {
      align-items: center;
    }
    .sample label {
      width: 100%;
    }
    canvas {
      width: min(38vw, 170px);
    }
    .slider {
      grid-template-columns: 6.4rem minmax(2rem, 1fr) 3rem;
    }
    .choose {
      font-size: 0.9rem;
    }
    header h2 {
      font-size: 1.1rem;
    }
  }
</style>
