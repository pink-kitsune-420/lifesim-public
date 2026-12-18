<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { session } from '../lib/session.svelte';
  import { endpointURL } from '../lib/scene2d/art';
  import { planMotion } from '../lib/scene2d/motion';
  import type { Layer, Key, Project } from '../lib/scene2d/project';
  let { layer, p, accept, close }: { layer: Layer | undefined; p: Project; accept: (keys: Key[]) => void; close: () => void } = $props();
  const settings = (session.game?.content ?? session.preview.content).settings('ai');
  const desktop = location.protocol === 'https:' && new URLSearchParams(location.search).get('motion') === 'desktop';
  const bridge = location.origin + '/studio-motion/v1';
  let url = $state(desktop ? bridge : String(settings.endpoint || 'http://127.0.0.1:8080/v1')),
    model = $state(desktop ? 'desktop' : String(settings.model || '')),
    token = $state('');
  let dest = $derived(endpointURL(url));
  let saved = $derived(!!dest && dest === endpointURL(String(settings.endpoint)) && !!settings.apiKey);
  let strict = $state(desktop || settings.structured === 'json_schema'),
    prompt = $state(''),
    note = $state(''),
    draft = $state.raw<Key[]>([]);
  let job = $state.raw<AbortController | null>(null);
  let dialog: HTMLDialogElement;
  onMount(() => dialog.showModal());
  onDestroy(() => job?.abort());
  async function generate() {
    if (job || !dest || !prompt.trim()) return;
    const attempt = (job = new AbortController());
    draft = [];
    note = '';
    try {
      const keys = await planMotion(
        {
          endpoint: dest,
          model: model.trim(),
          apiKey: dest === bridge ? '' : token.trim() || (saved ? String(settings.apiKey) : ''),
          strict: dest === bridge || strict,
        },
        prompt,
        layer,
        (layer?.keys ?? p.camera)[0]!,
        p.frames,
        p.fps,
        attempt.signal,
      );
      if (!attempt.signal.aborted) draft = keys;
    } catch (e) {
      if (!attempt.signal.aborted) note = (e as Error).message;
    } finally {
      job = null;
    }
  }
</script>

<dialog bind:this={dialog} oncancel={close} aria-label="AI motion">
  <header><strong>AI motion · {layer?.name ?? 'Camera'}</strong><button aria-label="Close motion" onclick={close}>✕</button></header>
  <fieldset disabled={!!job}>
    <label>
      Direction<textarea rows="3" maxlength="1200" bind:value={prompt} placeholder="Walk a little to the right, stop and sit down."></textarea>
    </label>
    <label>
      Chat server · local or cloud<input
        value={url}
        oninput={(e) => {
          url = e.currentTarget.value;
          token = '';
          if (desktop) model = endpointURL(url) === bridge ? 'desktop' : '';
        }}
      />
    </label>
    {#if desktop && dest === bridge}
      <p>Uses the desktop’s local model through this private preview.</p>
    {:else}
      <div class="row">
        <label>Chat model<input bind:value={model} placeholder="Server default" /></label>
        <label>
          API key<input type="password" autocomplete="off" bind:value={token} placeholder={saved ? 'Saved for this address' : 'Optional'} />
        </label>
      </div>
      <label class="check"><input type="checkbox" bind:checked={strict} />Enforce JSON schema on the server</label>
    {/if}
    <p>
      Sends the direction, starting pose, layer type and timing to {dest || 'a valid OpenAI-compatible server'}. Artwork stays here. Provider fees may
      apply.
    </p>
  </fieldset>
  {#if note}<p role="alert">{note}</p>{/if}
  {#if draft.length}
    <ol>
      {#each draft as k}<li>
          {(k.frame / p.fps).toFixed(2)}s · {layer?.type === 'rig' ? k.action + ' / ' + k.face + ' · ' : ''}({k.x}, {k.y}) · {k.scale}% {layer
            ? ' · ' + k.angle + '°'
            : ''}
        </li>{/each}
    </ol>
    <p>Apply replaces this track’s keys. You can undo the replacement in the inspector.</p>
  {/if}
  <footer>
    {#if job}<button onclick={() => job?.abort()}>Cancel request</button>{:else}
      <button class="create" disabled={!dest || !prompt.trim()} onclick={generate}>{draft.length ? 'Try again' : 'Draft motion'}</button>
      {#if draft.length}<button class="create" onclick={() => accept(draft)}>Apply motion</button>{/if}{/if}
  </footer>
</dialog>

<style>
  dialog {
    background: #19242c;
    color: #f4f4f4;
    width: min(450px, 94vw);
    max-height: 94dvh;
    border-radius: 14px;
    border: 1px solid #495963;
    padding: 18px;
    margin: auto;
    overflow: auto;
  }
  dialog::backdrop {
    background: #07101bba;
    backdrop-filter: blur(5px);
  }
  header,
  footer,
  .row {
    display: flex;
    align-items: center;
    gap: 10px;
    justify-content: space-between;
  }
  header {
    font-size: 16px;
    margin-bottom: 14px;
    overflow-wrap: anywhere;
  }
  fieldset {
    border: 0;
    min-width: 0;
    padding: 0;
  }
  label {
    flex: 1;
  }
  textarea {
    background: #0f161f;
    color: white;
    padding: 10px;
    border: 1px solid #364451;
    border-radius: 8px;
    font: inherit;
  }
  p,
  li {
    font-size: 13px;
    overflow-wrap: anywhere;
    color: #bfcdd9;
  }
  p[role='alert'] {
    color: #ffca9a;
  }
  dialog button.create {
    background: #92e5ce;
    color: #102e2c;
    font-weight: 600;
  }
</style>
