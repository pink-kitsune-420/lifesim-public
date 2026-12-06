<script lang="ts">
  // Play on your phone (T-804): the desktop app serves this game to phones on the home Wi-Fi or the tailnet.
  // Shown in the desktop app only.
  import { onMount } from 'svelte';
  import { renderSVG } from 'uqr';
  import { phoneAccess, type PhoneInfo } from '../lib/desktop';
  import { session } from '../lib/session.svelte';

  let info = $state<PhoneInfo | null>(null);
  let pick = $state(0);
  let busy = $state(false);
  let error = $state<string | null>(null);
  let note = $state<string | null>(null);
  const link = $derived(info?.links[Math.min(pick, info.links.length - 1)]);
  // Generated here from our own link: safe to insert.
  const qr = $derived(link ? renderSVG(link.url, { border: 2 }) : '');

  onMount(async () => {
    try {
      info = await phoneAccess.status();
    } catch (e) {
      error = (e as Error).message ?? String(e);
    }
  });

  /** The model server this game talks to, so the phone's AI requests go to the same one. */
  function ai(): [string, string] {
    const c = session.preview.content;
    if (!c.isLoaded('ai')) return ['', ''];
    const s = c.settings('ai');
    return s.enabled === false ? ['', ''] : [String(s.endpoint ?? ''), String(s.apiKey ?? '')];
  }

  async function act(f: () => Promise<void>) {
    busy = true;
    error = null;
    note = null;
    try {
      await f();
    } catch (e) {
      error = typeof e === 'string' ? e : ((e as Error).message ?? String(e));
    } finally {
      busy = false;
    }
  }

  /** The ComfyUI the pictures come from (scene pictures first, else portraits), so a phone gets them too. */
  function pictures(): string {
    const c = session.preview.content;
    for (const [mod, server] of [
      ['scenes', 'comfyui'],
      ['portraits', 'comfyui'],
    ] as const) {
      if (!c.isLoaded(mod)) continue;
      const s = c.settings(mod);
      if ((s.source === server && String(s.checkpoint ?? '').trim()) || s.source === 'sdapi') return String(s.endpoint ?? '');
    }
    return '';
  }

  const turnOn = () =>
    act(async () => {
      info = await phoneAccess.start(...ai(), pictures());
      pick = 0;
    });
  const turnOff = () =>
    act(async () => {
      await phoneAccess.stop();
      info = null;
    });
  const forget = () =>
    act(async () => {
      if (!confirm('Make a new pairing code? Phones you paired before will need to scan the new one.')) return;
      info = await phoneAccess.forget();
      note = 'New pairing code made. Phones paired before need to scan again.';
    });
  const copy = () =>
    act(async () => {
      await navigator.clipboard.writeText(link!.url);
      note = 'Link copied.';
    });
</script>

<div class="phone" data-observer-private>
  {#if !info}
    <p class="muted">
      Open this game on your phone and carry on the same lives. The phone needs to be on the same Wi-Fi as this PC, or on your tailnet. Nothing is
      opened to the internet.
    </p>
    <button class="go" disabled={busy} onclick={turnOn}>Turn on phone access</button>
  {:else}
    {#if !link}
      <p class="problem">This PC isn't on Wi-Fi, a wired network or Tailscale, so a phone can't reach it.</p>
    {:else}
      {#if info.links.length > 1}
        <div class="nets" role="radiogroup" aria-label="Network">
          {#each info.links as l, i (l.url)}
            <button role="radio" aria-checked={i === pick} class:on={i === pick} onclick={() => (pick = i)}>{l.label}</button>
          {/each}
        </div>
      {/if}
      <div class="pair">
        <div class="qr" role="img" aria-label="QR code for the {link.label} link">{@html qr}</div>
        <div class="how">
          <p>Scan this with your phone's camera, or open:</p>
          <p class="url"><code>{link.url}</code></p>
          <button class="small" disabled={busy} onclick={copy}>Copy link</button>
          <p class="muted">
            The link carries this PC's pairing code, so share it only with your own devices.
            {#if link.label === 'Tailscale'}
              Tailscale encrypts the connection.
            {:else}
              On {link.label} the connection isn't encrypted; use Tailscale on networks you don't trust.
            {/if}
            On the phone, “Add to Home Screen” makes it open like an app.
          </p>
        </div>
      </div>
    {/if}
    <div class="buttons">
      <button disabled={busy} onclick={turnOff}>Turn off phone access</button>
      <button disabled={busy} onclick={forget}>Forget paired phones</button>
    </div>
  {/if}
  {#if note}<p class="muted" role="status">{note}</p>{/if}
  {#if error}<p class="problem" role="alert">{error}</p>{/if}
</div>

<style>
  .phone {
    display: grid;
    gap: 0.75rem;
  }
  p {
    margin: 0;
  }
  .muted {
    color: var(--muted);
    font-size: var(--t-sm);
  }
  .problem {
    color: var(--bad);
    font-size: var(--t-sm);
  }
  button {
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    padding: 0.5rem 0.9rem;
  }
  button:hover:not(:disabled) {
    border-color: var(--sodium);
  }
  .go {
    justify-self: start;
    background: var(--sodium);
    color: #24190a;
    border: 0;
    font-weight: 700;
  }
  .small {
    justify-self: start;
    padding: 0.3rem 0.7rem;
    font-size: var(--t-sm);
  }
  .nets {
    display: flex;
    gap: 0.5rem;
  }
  .nets .on {
    border-color: var(--sodium);
    background: var(--sodium-dim);
  }
  .pair {
    display: flex;
    gap: 1.25rem;
    align-items: flex-start;
    flex-wrap: wrap;
  }
  .qr {
    width: 11rem;
    flex: none;
    background: #fff;
    border-radius: var(--r-md);
    padding: 0.25rem;
    line-height: 0;
  }
  .qr :global(svg) {
    width: 100%;
    height: auto;
  }
  .how {
    flex: 1;
    min-width: 14rem;
    display: grid;
    gap: 0.5rem;
  }
  .url code {
    font-size: var(--t-sm);
    word-break: break-all;
    color: var(--paper);
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
  }
</style>
