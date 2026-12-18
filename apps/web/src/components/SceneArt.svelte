<script lang="ts">
  import { onDestroy, onMount, untrack } from 'svelte';
  import { imageSourceFromContent, type ArtStyleSetting, type ArtStyleId } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';
  import { roles, requestFor, importImage, frameStrip, endpointURL, type Artwork, type Role } from '../lib/scene2d/art';
  import { decode, removeMatte } from '../lib/scene2d/renderer';
  import { raster, modes, modeLabels, type ActorMode } from '../lib/scene2d/project';
  let {
    style,
    actorMode,
    initial,
    accept,
    close,
  }: {
    style: ArtStyleSetting | ArtStyleId;
    actorMode?: ActorMode;
    initial: 'Draw' | 'Import' | 'Generate';
    accept: (item: Artwork) => Promise<void>;
    close: () => void;
  } = $props();
  let medium = $state<ActorMode | ''>(untrack(() => (actorMode && actorMode !== 'model' && actorMode !== 'ink' ? actorMode : '')));
  const content = session.game?.content ?? session.preview.content;
  const settings = content.settings('scenes');
  const configured = ['sdapi', 'comfyui', 'openai'].includes(String(settings.source));
  const defaults = { comfyui: 'http://127.0.0.1:8188', sdapi: 'http://127.0.0.1:7860', openai: 'https://api.openai.com/v1' };
  type Backend = keyof typeof defaults;
  let provider = $state<Backend>(configured ? (settings.source as Backend) : 'comfyui');
  let endpoint = $state(configured ? String(settings.endpoint ?? '') : defaults.comfyui);
  let model = $state(configured ? String(settings.checkpoint ?? '') : '');
  let token = $state(''),
    seed = $state(4137),
    useSketch = $state(false);
  let dest = $derived(endpointURL(endpoint));
  let saved = $derived(
    provider === 'openai' && settings.source === 'openai' && dest !== '' && dest === endpointURL(String(settings.endpoint)) && !!settings.apiKey,
  );
  let tab = $state(untrack(() => initial)),
    role = $state<Role>(untrack(() => (initial === 'Generate' ? 'backdrop' : 'prop')));
  let prompt = $state(''),
    busy = $state(false),
    note = $state(''),
    src = $state(''),
    title = $state(''),
    chroma = $state(0);
  let cols = $state(1),
    rows = $state(1),
    count = $state(1),
    preview = $state(''),
    previewTicket = 0;
  let dlg: HTMLDialogElement, pad: HTMLCanvasElement;
  let pen = $state('#263151'),
    radius = $state(12),
    erase = $state(false),
    pointer = -1;
  let history = $state.raw<ImageData[]>([]),
    frames = $state.raw<string[]>([]);
  let controller = $state.raw<AbortController | undefined>();
  let ready = $derived(
    !!dest && !!prompt.trim() && (provider !== 'comfyui' || !!model.trim()) && Number.isInteger(seed) && seed >= 0 && seed <= 2147483647,
  );
  function setProvider(next: Backend) {
    token = '';
    provider = next;
    endpoint = next === settings.source ? String(settings.endpoint ?? '') : defaults[next];
    model = next === settings.source ? String(settings.checkpoint ?? '') : next === 'openai' ? 'gpt-image-1' : '';
  }
  function roleChange(next: Role) {
    role = next;
    cols = rows = next === 'sheet' ? 2 : 1;
    count = cols * rows;
    if (next === 'backdrop') chroma = 0;
  }
  function cancel() {
    controller?.abort();
    controller = undefined;
    busy = false;
  }
  onMount(() => {
    dlg.showModal();
  });
  onDestroy(() => cancel());
  function mark() {
    history = [...history.slice(-12), pad.getContext('2d')!.getImageData(0, 0, pad.width, pad.height)];
  }
  function clear() {
    mark();
    pad.getContext('2d')!.clearRect(0, 0, pad.width, pad.height);
  }
  function undo() {
    const last = history.at(-1);
    if (last) pad.getContext('2d')!.putImageData(last, 0, 0);
    history = history.slice(0, -1);
  }
  function stroke(e: PointerEvent, first = false) {
    const ctx = pad.getContext('2d')!;
    if (first) {
      mark();
      pointer = e.pointerId;
      pad.setPointerCapture(pointer);
    }
    if (pointer !== e.pointerId) return;
    const rect = pad.getBoundingClientRect(),
      x = ((e.clientX - rect.left) * pad.width) / rect.width,
      y = ((e.clientY - rect.top) * pad.height) / rect.height;
    ctx.strokeStyle = pen;
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.lineWidth = radius;
    ctx.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
    if (first) {
      ctx.beginPath();
      ctx.moveTo(x - 0.02, y);
    }
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, y);
  }
  async function load(files: FileList | null) {
    if (!files?.length) return;
    busy = true;
    note = '';
    try {
      if (files.length > 16) throw Error('Select up to 16 frames in order.');
      const result: string[] = [];
      for (const f of Array.from(files)) result.push(await importImage(f));
      if (result.length > 1) {
        const pack = await frameStrip(result);
        role = 'sheet';
        src = pack.src;
        cols = pack.cols;
        rows = pack.rows;
        count = result.length;
      } else src = result[0]!;
      title = files[0]!.name.replace(/\.[^.]+$/, '').slice(0, 64);
      chroma = 0;
    } catch (e) {
      note = (e as Error).message;
    } finally {
      busy = false;
    }
  }
  async function generate() {
    if (!ready || busy) return;
    note = '';
    const job = (controller = new AbortController());
    busy = true;
    try {
      const backend = imageSourceFromContent(content, {
        kind: provider,
        endpoint: dest,
        checkpoint: model.trim(),
        apiKey: provider === 'openai' ? token.trim() || (saved ? String(settings.apiKey) : '') : '',
        controlNetMapModel: '',
      });
      if (!backend) throw Error('Choose an image model and enter its server address.');
      const request = requestFor(
        role,
        prompt,
        style,
        seed,
        provider === 'openai',
        useSketch && provider !== 'openai' ? pad.toDataURL() : undefined,
        medium || undefined,
      );
      const result = raster(await backend.draw(request, job.signal));
      await decode(result);
      if (controller !== job) return;
      src = result;
      title = prompt.trim().slice(0, 50);
      chroma = role === 'backdrop' ? 0 : 72;
    } catch (e) {
      if (!job.signal.aborted) note = (e as Error).message + ' Check the model, browser access and endpoint.';
    } finally {
      if (controller === job) {
        busy = false;
        controller = undefined;
      }
    }
  }
  $effect(() => {
    const image = src,
      amount = chroma,
      ticket = ++previewTicket;
    preview = image;
    if (image && amount > 0)
      void decode(image)
        .then((img) => {
          if (ticket === previewTicket) preview = removeMatte(img, amount).toDataURL();
        })
        .catch(() => (note = 'Image preview unavailable.'));
  });
  async function add() {
    if (busy) return;
    busy = true;
    note = '';
    try {
      let item: Artwork = { role, name: title.trim() || roles[role], src, cols, rows, count, chroma };
      if (tab === 'Draw') {
        const picture = pad.toDataURL();
        const data = pad.getContext('2d')!.getImageData(0, 0, pad.width, pad.height).data;
        const marked = data.some((v, i) => i % 4 === 3 && v > 0);
        if (frames.length) {
          const all = marked ? [...frames, picture] : frames;
          item = { ...item, ...(await frameStrip(all)), role: 'sheet', count: all.length, chroma: 0 };
        } else if (marked) item = { ...item, src: picture, chroma: 0 };
        else throw Error('Draw a stroke first.');
      }
      if (!item.src) throw Error('Create or import artwork first.');
      if (item.role !== 'sheet') item.cols = item.rows = item.count = 1;
      if (
        ![item.cols, item.rows, item.count].every((n) => Number.isInteger(n) && n > 0) ||
        item.cols > 32 ||
        item.rows > 32 ||
        item.count > item.cols * item.rows
      )
        throw Error('Check the grid size and frame count.');
      await accept(item);
      close();
    } catch (e) {
      note = (e as Error).message;
    } finally {
      busy = false;
    }
  }
</script>

<dialog bind:this={dlg} oncancel={close} aria-label="Artwork">
  <header>
    <h2>Artwork</h2>
    <button onclick={close} aria-label="Close artwork">✕</button>
  </header>
  <nav>
    {#each ['Draw', 'Import', 'Generate'] as const as t}<button
        class:active={tab === t}
        disabled={busy}
        onclick={() => {
          tab = t;
          note = '';
        }}
      >
        {t}
      </button>{/each}
  </nav>
  <fieldset disabled={busy}>
    <div class="row">
      <label>
        Use as<select aria-label="Use as" value={role} onchange={(e) => roleChange(e.currentTarget.value as Role)}>
          {#each Object.entries(roles) as [id, label]}<option value={id}>{label}</option>{/each}
        </select>
      </label>
      <label>Layer name<input maxlength="64" bind:value={title} placeholder={roles[role]} /></label>
    </div>
    <section hidden={tab !== 'Draw'}>
      <div class="row">
        <input aria-label="Ink" type="color" bind:value={pen} /><input
          aria-label="Brush size"
          type="range"
          min="1"
          max="65"
          bind:value={radius}
        /><button onclick={() => (erase = !erase)} class:active={erase}>Erase</button><button disabled={!history.length} onclick={undo}>
          Undo
        </button><button onclick={clear}>Clear</button>
      </div>
      <canvas
        width="640"
        height="640"
        bind:this={pad}
        aria-label="Drawing pad"
        onpointerdown={(e) => stroke(e, true)}
        onpointermove={(e) => stroke(e)}
        onlostpointercapture={() => (pointer = -1)}
      ></canvas>
      <div class="row">
        <button
          disabled={frames.length >= 15}
          onclick={() => {
            frames = [...frames, pad.toDataURL()];
            clear();
          }}
        >
          Save frame &amp; clear
        </button>
        {#if frames.length}<button onclick={() => (frames = frames.slice(0, -1))}>Remove last</button><span>{frames.length} saved</span>{/if}
      </div>
    </section>
    {#if tab === 'Import'}
      <label>
        Drawing, grid or sequence<input
          type="file"
          multiple
          accept="image/png,image/jpeg,image/webp"
          onchange={(e) => void load(e.currentTarget.files)}
        />
      </label>
      <p>Choose a single sheet or multiple equal-sized frames in playback order. PNG and WebP can keep transparency.</p>
    {:else if tab === 'Generate'}
      <label>
        Image provider<select aria-label="Image provider" value={provider} onchange={(e) => setProvider(e.currentTarget.value as Backend)}>
          <option value="comfyui">ComfyUI · local or hosted</option><option value="sdapi">
            Stable Diffusion WebUI / Forge · local or hosted
          </option><option value="openai">OpenAI-compatible · local or cloud</option>
        </select>
      </label>
      <label>
        Server address<input
          value={endpoint}
          oninput={(e) => {
            endpoint = e.currentTarget.value;
            token = '';
          }}
          placeholder="https://…/v1"
        />
      </label>
      <div class="row">
        {#if provider !== 'sdapi'}<label>{provider === 'comfyui' ? 'Checkpoint filename' : 'Model'}<input bind:value={model} /></label>{/if}
        {#if provider === 'openai'}<label>
            API key<input
              type="password"
              autocomplete="off"
              placeholder={saved ? 'Saved for this address' : 'For this dialog only'}
              bind:value={token}
            />
          </label>
        {:else}<label>Seed<input type="number" min="0" max="2147483647" bind:value={seed} /></label>{/if}
      </div>
      <label>
        Drawing instructions<select aria-label="Drawing instructions" bind:value={medium}>
          <option value="">Scene style prompts</option>
          {#each modes as m}<option value={m}>{modeLabels[m]}</option>{/each}
        </select>
      </label>
      {#if medium}<small>Uses {modeLabels[medium]} instructions and scene lighting in place of the scene prompts.</small>{/if}
      <label>
        Describe the artwork<textarea rows="3" maxlength="1800" bind:value={prompt} placeholder="A glass lantern with golden fireflies inside"
        ></textarea>
      </label>
      {#if provider !== 'openai'}<label class="check">
          <input type="checkbox" bind:checked={useSketch} />Send the drawing pad as an image guide
        </label>{/if}
      <p>
        {role === 'sheet' ? 'Requests four poses in a 2 × 2 sheet. Check alignment before adding. ' : ''}Sends the prompt and style{useSketch &&
        provider !== 'openai'
          ? ' plus the drawing'
          : ''} to <strong>{dest || 'a valid server address'}</strong>. Provider fees may apply. Localhost means the device running this browser.
      </p>
      <details>
        <summary>Review style instructions</summary>
        <p>{requestFor(role, '', style, seed, provider === 'openai', undefined, medium || undefined).prompt}</p>
        {#if provider !== 'openai'}<p>
            Avoid {requestFor(role, '', style, seed, false, undefined, medium || undefined).negative}
          </p>{/if}
      </details>
      <button disabled={!ready} class="primary" onclick={generate}>{busy ? 'Generating…' : src ? 'Generate again' : 'Generate image'}</button>
    {/if}
    {#if src && tab !== 'Draw'}
      <img src={preview} alt="Artwork preview" />
      {#if role !== 'backdrop'}<label>Remove corner color · {chroma}<input type="range" min="0" max="180" bind:value={chroma} /></label>{/if}
      {#if role === 'sheet'}<div class="row">
          <label>Columns<input type="number" min="1" max="32" bind:value={cols} oninput={() => queueMicrotask(() => (count = cols * rows))} /></label>
          <label>Rows<input type="number" min="1" max="32" bind:value={rows} oninput={() => queueMicrotask(() => (count = cols * rows))} /></label>
          <label>Frames<input type="number" min="1" max={cols * rows} bind:value={count} /></label>
        </div>{/if}
    {/if}
  </fieldset>
  {#if note}<p role="alert">{note}</p>{/if}
  <footer>
    {#if busy && controller}<button onclick={cancel}>Cancel request</button>{/if}<button
      disabled={busy || (!src && tab !== 'Draw')}
      class="primary"
      onclick={add}
    >
      {role === 'backdrop' ? 'Use backdrop' : 'Add to scene'}
    </button>
  </footer>
</dialog>

<style>
  dialog {
    overflow: auto;
    color: #f4f2eb;
    background: #19242c;
    border: 1px solid #44525c;
    border-radius: 18px;
    padding: 20px;
    width: min(470px, 94vw);
    max-height: 94dvh;
    margin: auto;
    font: 14px/1.35 system-ui;
    box-sizing: border-box;
  }
  dialog::backdrop {
    background: #07101bba;
    backdrop-filter: blur(5px);
  }
  header,
  footer,
  .row,
  nav,
  .check {
    display: flex;
    align-items: center;
    gap: 9px;
  }
  dialog header {
    justify-content: space-between;
  }
  dialog h2 {
    font: 600 22px system-ui;
    margin: 0 auto 0 0;
  }
  fieldset {
    padding: 0;
    border: 0;
    min-width: 0;
  }
  nav {
    margin: 12px 0;
  }
  nav button,
  .row label {
    flex: 1;
  }
  label {
    display: grid;
    gap: 5px;
    color: #c1cccf;
    font-size: 13px;
    margin-bottom: 10px;
    min-width: 0;
  }
  button,
  select,
  input,
  textarea {
    font: inherit;
    background: #101b21;
    color: inherit;
    border: 1px solid #40505a;
    border-radius: 7px;
    padding: 8px;
    min-width: 0;
    max-width: 100%;
  }
  input:not([type='color'], [type='checkbox']),
  select,
  textarea {
    width: 100%;
    box-sizing: border-box;
  }
  input[type='color'] {
    padding: 2px;
    min-width: 32px;
  }
  button {
    cursor: pointer;
    font-weight: 550;
  }
  button:hover,
  .active {
    border-color: #78dfc9;
    color: #78dfc9;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  canvas,
  img {
    width: 100%;
    max-height: 32dvh;
    object-fit: contain;
    display: block;
    margin: 10px auto;
    background: repeating-conic-gradient(#a5abb3 0 25%, #d1d6da 0 50%) 0/20px 20px;
  }
  canvas {
    aspect-ratio: 1;
    width: min(100%, 36dvh);
    height: auto;
    max-height: none;
    touch-action: none;
    cursor: crosshair;
  }
  p {
    color: #adbdc4;
    font-size: 13px;
    overflow-wrap: anywhere;
  }
  p[role='alert'] {
    color: #ffc199;
  }
  footer {
    justify-content: end;
    margin-top: 12px;
  }
  :global(main.scene) dialog .primary {
    background: #91e7d2;
    color: #092620;
    font-weight: bold;
  }
  :global(main.scene) dialog .primary:hover {
    color: #092620;
  }
</style>
