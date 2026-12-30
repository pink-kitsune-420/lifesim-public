<script lang="ts">
  import {
    BUILTIN_POSES,
    characterDesign,
    characterDesignsOf,
    readCharacterDesign,
    setCharacterDesign,
    characterDesignPack,
    bodyTypesOf,
    faceTypesOf,
    BODY_TYPE_LIMITS,
    DESIGN_HAIR,
    DESIGN_GLASSES,
    type CharacterDesign,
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

  import { regularFigure, regularPalette, regularPose } from '../lib/rig2d/regular-figure';

  import { illustrationForFlatStyle } from '../lib/rig2d/illustration';
  import { faceControlValue } from '../lib/rig3d/universal-human-data';
  const groups = ['Body', 'Limbs', 'Face', 'Details'] as const;
  const sizeControls = {
    Body: [
      ['head', 'Head size'],
      ['neckLength', 'Neck length'],
      ['shoulders', 'Shoulders'],
      ['torso', 'Torso length'],
      ['waist', 'Waist'],
      ['hips', 'Hips'],
    ],
    Limbs: [
      ['upperArms', 'Upper arms'],
      ['forearms', 'Forearms'],
      ['arms', 'Arm width'],
      ['legs', 'Leg length'],
      ['thighs', 'Thighs'],
      ['calves', 'Calves'],
    ],
  } as const;
  const facial = [
    ['eyesSize', 'Eye size'],
    ['eyesHeight', 'Eye height'],
    ['eyesTilt', 'Eye tilt'],
    ['jawWidth', 'Jaw width'],
    ['chinWidth', 'Chin width'],
    ['chinHeight', 'Chin height'],
  ] as const;
  const colours = [
    ['hair', 'Hair colour'],
    ['eyeColor', 'Eye colour'],
    ['skin', 'Skin tone'],
  ] as const;
  let regular = $state(false);
  let tab = $state<(typeof groups)[number]>('Body');
  let closeUp = $state(false);
  let draft = $state<CharacterDesign>({ format: 'lifesim.character.v1', label: 'My design', body: {}, face: {}, details: {} });
  const game = $derived(session.game);
  const title = $derived(regular ? 'Regular character designer' : '2D chibi designer');
  const bodies = $derived(bodyTypesOf(game?.content));
  const faces = $derived(faceTypesOf(game?.content));
  const designs = $derived(game ? characterDesignsOf(game.content) : []);
  const chosenBody = $derived(bodies.find((t) => JSON.stringify(t.shape) === JSON.stringify(draft.body))?.id ?? '');
  const chosenFace = $derived(faces.find((t) => t.like === draft.like && JSON.stringify(t.shape ?? {}) === JSON.stringify(draft.face))?.id ?? '');
  let underlying = $state('');
  function initial() {
    const r = currentArtStyle().render;
    return readCharacterDesign({
      format: 'lifesim.character.v1',
      label: 'My design',
      body: r.body?.shape ?? {},
      face: r.face?.shape ?? {},
      like: r.face?.like ?? 'modern-anime',
      details: {},
    });
  }
  function loadRegular(value: CharacterDesign) {
    draft = readCharacterDesign(value);
    label = draft.label;
    message('');
  }
  function chooseBody(id: string) {
    const t = bodies.find((t) => t.id === id);
    if (t) draft.body = { ...t.shape };
    message('');
  }
  function chooseFace(id: string) {
    const t = faces.find((t) => t.id === id);
    if (t) {
      draft.face = { ...t.shape };
      draft.like = t.like;
    }
    message('');
  }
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
    const base = characterDesign(game, id);
    underlying = regular ? (look?.label ?? '') : (base?.label ?? '');
    if (regular) {
      saved = base?.label ?? '';
      loadRegular(base ?? initial());
      return;
    }
    saved = look?.label ?? '';
    load(look ?? chibiLook('A · Rounded', {}));
  }
  function open(isRegular: boolean) {
    regular = isRegular;
    tab = 'Body';
    closeUp = false;
    if (!game) return;
    active = true;
    facing = 0;
    select(game.player.id);
    dialog?.showModal();
  }
  function apply(clear = false) {
    if (!game || !people.some((c) => c.id === who) || session.takenOver) return;
    try {
      if (regular) {
        const next = clear ? null : readCharacterDesign({ ...draft, label });
        session.mutate((g) => setCharacterDesign(g, who, next));
        if (next) underlying = '';
        saved = next?.label ?? '';
        message(clear ? 'Removed regular design.' : 'Applied to ' + game.char(who).name + '.');
        return;
      }
      const next = clear ? null : chibiLook(label, shape);
      session.mutate((g) => setCharacterChibi(g, who, next));
      saved = next?.label ?? '';
      message(clear ? (underlying ? 'Restored ' + underlying + '.' : 'Restored the usual appearance.') : 'Applied to ' + game.char(who).name + '.');
    } catch {
      message('Check your design name and proportions.', true);
    }
  }
  async function readFile(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const id = who;
    const mode = regular;
    try {
      if (file.size > 8192) throw Error();
      const value = JSON.parse(await file.text());
      if (active && who === id && mode === regular) {
        if (regular) loadRegular(readCharacterDesign(value));
        else load(readChibiLook(value));
        message('Imported for preview. Apply to keep this design.');
      }
    } catch {
      message(regular ? 'Choose a regular character JSON file up to 8 KB.' : 'Choose a valid LifeSim chibi JSON file up to 8 KB.', true);
    }
  }
  function download(asPack = false) {
    const look = regular ? readCharacterDesign({ ...draft, label }) : chibiLook(label, shape);
    const design = asPack ? (look.format === 'lifesim.character.v1' ? characterDesignPack(look) : chibiPack(look)) : look;
    const url = URL.createObjectURL(new Blob([JSON.stringify(design, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'id' in design ? design.id + '.json' : regular ? 'lifesim.character.json' : 'lifesim.chibi.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  $effect(() => {
    if (!active || !palette || !supported || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const art = currentArtStyle();
    const rig = regular ? regularFigure(readCharacterDesign({ ...draft, label: 'Preview' }), art) : chibiRig(chibiLook('Preview', shape));
    const normal = 'style' in rig ? rig : null;
    const pose = BUILTIN_POSES['studio-stand']!;
    const actor = {
      actorId: who,
      palette: normal ? regularPalette(palette, normal.details) : palette,
      pose,
      yawDeg: facing,
      illustration: illustrationForFlatStyle('auto', art.render),
    };
    const { width, height } = canvas;
    const scale = Math.min(385, (height - 90) / (rig.height * (palette.heightScale ?? 1)));
    const joints = gaitBody(freshGait(0));
    const base = evaluateRig2DFrame({
      ...actor,
      stageWidth: width,
      stageHeight: height,
      centerX: width / 2,
      groundY: height - 46,
      figureHeightPx: scale * 1.68,
      body: normal?.shape,
      liveJoints3D: 'look' in rig ? chibiPose(joints, rig, true) : regularPose(joints, rig.body, true),
      stageMetres: true,
      showVitalsFx: false,
      elapsedSeconds: 0,
      representationMode: 'anime',
    });
    const frame = 'look' in rig ? fitChibi(base, rig) : { ...base, tailoredWaist: rig.body.waist };
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    if (regular && closeUp) {
      ctx.translate(width / 2, height * 0.39);
      const zoom = width / (frame.headRadiusPx * 4.3);
      ctx.scale(zoom, zoom);
      ctx.translate(-frame.joints.head.x, -frame.joints.head.y);
    }
    paintRigActor(ctx, frame, { ...actor, hideShadow: true }, normal?.style ?? art);
    ctx.restore();
  });
</script>

{#if game}
  <div class="actions opener">
    <button type="button" onclick={() => open(true)}>Regular character designer</button>
    <button type="button" onclick={() => open(false)}>2D chibi designer</button>
  </div>
  <dialog bind:this={dialog} aria-labelledby="chibi-title" onclose={() => (active = false)}>
    <header>
      <h2 id="chibi-title">{title}</h2>
      <button type="button" onclick={() => dialog?.close()}>Done</button>
    </header>
    {#if active}
      <p>
        {regular
          ? 'Choose one character for Side, Angled and Top views. Their 2D appearance stays active across outfits; 3D appearance and physical scale stay the same.'
          : 'Choose one character for Side, Angled and Top views. Only their clothed 2D appearance changes.'}
      </p>
      <label class="choose">
        Character<select aria-label={regular ? 'Regular character' : 'Chibi character'} value={who} onchange={(e) => select(e.currentTarget.value)}>
          {#each people as person (person.id)}<option value={person.id}>{person.name}{person.id === game.player.id ? ' (you)' : ''}</option>{/each}
        </select>
      </label>
      <div class="layout">
        <div class="sample">
          {#if supported}
            <canvas bind:this={canvas} width="520" height="664" aria-label={regular ? 'Regular preview' : 'Chibi preview'}></canvas>
            <label>
              Turn <input type="range" min="-180" max="180" bind:value={facing} aria-label={regular ? 'Turn character' : 'Turn chibi'} />
              {facing}°
            </label>
          {:else}<p>This drawing is available for human characters. Other body plans keep their own rig.</p>{/if}
          {#if regular}<button type="button" aria-pressed={closeUp} onclick={() => (closeUp = !closeUp)}>
              {closeUp ? 'Full body' : 'Face close-up'}
            </button>{/if}
          <small>In use · {regular && underlying ? underlying : saved || underlying || 'Usual appearance'}</small>
          {#if regular && underlying}<small>Applying a regular design replaces the chibi look.</small>{/if}
        </div>
        <div class="controls">
          {#if regular}
            {#if designs.length}
              <div class="actions">
                {#each designs as d (d.id)}<button type="button" onclick={() => loadRegular(d)}>{d.label}</button>{/each}
              </div>
            {/if}
            <div class="actions">
              {#each groups as group}<button
                  type="button"
                  aria-pressed={tab === group}
                  onclick={() => {
                    tab = group;
                    closeUp = tab === 'Face';
                    message('');
                  }}
                >
                  {group}
                </button>{/each}
            </div>
          {:else}<div class="actions">
              {#each presets as entry (entry.id)}<button type="button" aria-pressed={choice === entry.id} onclick={() => preset(entry)}>
                  {entry.label}
                </button>{/each}
            </div>{/if}
          <label class="choose">Design name<input maxlength="40" bind:value={label} oninput={() => message('')} /></label>
          {#if regular}
            {#if tab === 'Body' || tab === 'Limbs'}
              <label class="choose">
                Body preset<select value={chosenBody} onchange={(e) => chooseBody(e.currentTarget.value)}>
                  <option value="" disabled>Custom</option>{#each bodies as t}<option value={t.id}>{t.label}</option>{/each}
                </select>
              </label>
              {#each sizeControls[tab] as [id, name] (id)}
                {@const pct = Math.round(100 * (draft.body[id] ?? 1))}
                <label class="slider">
                  {name}<input
                    type="range"
                    min={Math.round(BODY_TYPE_LIMITS[id][0] * 100)}
                    max={Math.round(BODY_TYPE_LIMITS[id][1] * 100)}
                    value={pct}
                    aria-label={name}
                    oninput={(e) => {
                      draft.body[id] = e.currentTarget.valueAsNumber / 100;
                      message('');
                    }}
                  /><output>{pct}%</output>
                </label>
              {/each}
            {:else if tab === 'Face'}
              <label class="choose">
                Face preset<select value={chosenFace} onchange={(e) => chooseFace(e.currentTarget.value)}>
                  <option value="" disabled>Custom</option>{#each faces as t}<option value={t.id}>{t.label}</option>{/each}
                </select>
              </label>
              {#each facial as [id, name] (id)}
                {@const value = Math.round(100 * (draft.face[id] ?? faceControlValue(draft.like, id)))}
                <label class="slider">
                  {name}<input
                    type="range"
                    min="-100"
                    max="100"
                    {value}
                    aria-label={name}
                    oninput={(e) => {
                      draft.face[id] = e.currentTarget.valueAsNumber / 100;
                      message('');
                    }}
                  /><output>{value}</output>
                </label>
              {/each}
            {:else}
              <label class="choose">
                Hairstyle<select bind:value={draft.details.hairStyle}>
                  <option value={undefined}>Keep own</option>{#each DESIGN_HAIR as t}<option value={t}>{t}</option>{/each}
                </select>
              </label>
              <label class="choose">
                Glasses<select bind:value={draft.details.glassesStyle}>
                  <option value={undefined}>Keep own</option>{#each DESIGN_GLASSES as t}<option value={t}>{t}</option>{/each}
                </select>
              </label>
              {#each colours as [id, name]}
                <div class="actions">
                  <label class="choose">
                    {name}<input
                      type="color"
                      value={draft.details[id] ?? palette?.[id] ?? '#654638'}
                      oninput={(e) => {
                        draft.details[id] = e.currentTarget.value;
                        message('');
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    aria-label={'Reset ' + name}
                    onclick={() => {
                      delete draft.details[id];
                      message('');
                    }}
                  >
                    Keep own
                  </button>
                </div>
              {/each}
            {/if}
          {:else}
            {#each CHIBI_CONTROLS as [key, title, min, max] (key)}
              <label class="slider">
                {title}<input type="range" {min} {max} aria-label={title} bind:value={shape[key]} oninput={() => message('')} /><output>
                  {shape[key]}%
                </output>
              </label>
            {/each}{/if}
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
              aria-label={regular ? 'Import character design' : 'Import chibi design'}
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
  input[type='color'] {
    height: 2rem;
    width: 4rem;
    cursor: pointer;
    padding: 2px;
  }
  .opener {
    margin-top: 0.5rem;
  }
  .opener button {
    background: var(--raised);
    border: 1px solid var(--line);
    color: var(--paper);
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
