<script lang="ts">
  import { onMount, tick as afterRender } from 'svelte';
  import { matchOf, matchView, setMatchSeats, acceptSeatMove } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';
  let { switchKey }: { switchKey?: string } = $props();
  const g = session.game!;
  const key = 'lifesim.room.' + session.slotId + '.' + matchOf(g)!.id;
  let relay = $state(document.querySelector<HTMLMetaElement>('meta[name="lifesim-match-relay"]')?.content ?? '');
  type Host = { url: string; id: string; host: string; invite: string; watch: string; guestPath?: string };
  let host = $state<Host | null>(null),
    status = $state(''),
    busy = $state(false),
    opened = $state(false);
  let seatToggle = $state<HTMLButtonElement>();
  let backButton = $state<HTMLButtonElement>();
  let copied = $state('');
  async function toggleSeats(open: boolean) {
    opened = open;
    copied = '';
    await afterRender();
    (open ? backButton : seatToggle)?.focus();
  }
  async function copyLink(field: HTMLInputElement, label: string) {
    try {
      await navigator.clipboard.writeText(field.value);
      copied = label + ' copied.';
    } catch {
      field.focus();
      field.select();
      copied = 'Link selected. Use your device’s Copy command.';
    }
  }
  let polling = false,
    alive = true;
  const match = $derived.by(() => {
    session.version;
    return matchOf(g);
  });
  const invitation = $derived(
    !host || !match
      ? ''
      : host.guestPath
        ? host.url + host.guestPath
        : host.url + '/#room=' + host.id + '&invite=' + host.invite + '&rules=' + match.definition + '&v=' + match.version,
  );
  async function api(h: Host, route: string, body?: unknown) {
    const response = await fetch(h.url + '/rooms/' + h.id + '/' + route, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + h.host, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(5000),
    });
    const out = await response.json();
    if (!response.ok) throw Error(out.error);
    return out;
  }
  async function tick() {
    const h = host;
    if (!h || polling || !alive) return;
    polling = true;
    try {
      const live = await api(h, 'host');
      if (!alive || host?.id !== h.id || matchOf(g)?.room !== h.id) return;
      let receipt;
      if (live.pending) {
        const ok = acceptSeatMove(g, h.id, live.pending);
        if (ok) {
          session.version++;
          if (!(await session.save())) throw Error('Save failed. Retrying the guest move.');
        }
        receipt = { id: live.pending.id, ok };
      }
      const board = matchView(g);
      if (!board) return;
      const out = await api(h, 'publish', { view: board, receipt });
      status =
        out.guest === 'connected'
          ? 'Guest connected.'
          : out.guest === 'waiting'
            ? 'Waiting for your guest.'
            : 'Guest disconnected. Keep the table open to reconnect, or take back the seat.';
    } catch (e) {
      status = 'Room connection interrupted. ' + (e as Error).message;
    } finally {
      polling = false;
    }
  }
  onMount(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(key) ?? 'null');
      if (stored?.id === matchOf(g)?.room && stored) {
        host = stored;
        opened = true;
        void tick();
      }
    } catch {}
    const timer = setInterval(tick, 650);
    return () => {
      alive = false;
      clearInterval(timer);
      const h = host;
      if (h && !matchOf(g)) {
        void api(h, 'close', {}).catch(() => {});
        localStorage.removeItem(key);
      }
    };
  });
  async function openRoom() {
    if (busy || !match || session.takenOver) return;
    const matchId = match.id;
    busy = true;
    try {
      const url = new URL(relay);
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw Error('Enter the private relay address.');
      const view = matchView(g);
      if (!view) throw Error('This activity does not offer guest seats.');
      const response = await fetch(url.origin + '/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(view),
        signal: AbortSignal.timeout(5000),
      });
      const out = await response.json();
      if (!response.ok) throw Error(out.error);
      const h = { ...out, url: url.origin };
      if (!alive || session.takenOver || matchOf(g)?.id !== matchId || !setMatchSeats(g, h.id)) {
        await api(h, 'close', {}).catch(() => {});
        return;
      }
      host = h;
      localStorage.setItem(key, JSON.stringify(h));
      session.version++;
      await session.save();
      await tick();
    } catch (e) {
      status = (e as Error).message;
    } finally {
      busy = false;
    }
  }
  async function reclaim() {
    if (busy || session.takenOver || !setMatchSeats(g, null)) return;
    busy = true;
    const h = host;
    host = null;
    localStorage.removeItem(key);
    session.version++;
    try {
      await Promise.all([session.retryDialogSave(), h && api(h, 'close', {}).catch(() => {})]);
      status = '';
      await toggleSeats(false);
    } finally {
      busy = false;
    }
  }
</script>

{#if match}<div class="panel-controls">
    {#if !match.outcome}
      <div class="seat-bar">
        {#if !match.room}
          <div class="control" role="group" aria-label="Black seat control">
            <span title="Pass the board between players for same-device turns.">Black seat</span>
            {#each [{ label: 'Computer', active: !match.local }, { label: 'Same device', active: !!match.local }] as choice}
              <button
                type="button"
                aria-pressed={choice.active}
                disabled={busy || session.takenOver || !switchKey}
                onclick={() => {
                  if (!choice.active && switchKey) void session.perform(switchKey);
                }}
              >
                {choice.label}
              </button>
            {/each}
          </div>
        {:else}<strong>Guest plays black</strong>{/if}
        {#if !opened}<button class="invite" bind:this={seatToggle} aria-expanded="false" onclick={() => toggleSeats(true)}>
            {match.room ? 'Manage invitation' : 'Invite guest…'}
          </button>{/if}
      </div>
    {/if}
    {#if opened}<section class="seats" aria-label="Play with someone">
        <header><strong>Play with someone</strong><button bind:this={backButton} onclick={() => toggleSeats(false)}>Back to board</button></header>
        {#if match.room && !match.outcome}<button disabled={busy || session.takenOver} onclick={reclaim}>Close room and take back seat</button>{/if}
        {#if host}
          {#each [['Guest invitation', invitation], ['Watch only', host.url + '/#room=' + host.id + '&watch=' + host.watch]] as [label, url] (label)}
            <div class="share">
              <label>{label}<input readonly value={url} onfocus={(e) => e.currentTarget.select()} /></label>
              <button onclick={(e) => copyLink(e.currentTarget.parentElement!.querySelector('input')!, label)}>
                {label === 'Guest invitation' ? 'Copy player link' : 'Copy spectator link'}
              </button>
            </div>
          {/each}
          {#if copied}<p role="status">{copied}</p>{/if}
          <p>Keep this life open. Reopen the same life to reconnect as host.</p>
        {:else if !match.outcome && !match.room}
          <label>Private relay address<input type="url" bind:value={relay} placeholder="https://…" /></label>
          <p class="muted">
            Same device passes the board between players. For another device, enter a running relay’s address and keep this life open as host.
          </p>
          <button disabled={busy || !relay} onclick={openRoom}>Create private invitation</button>
        {/if}
        {#if status}<p role="status">{status}</p>{/if}
      </section>{:else if host && status}<p role="status">{status}</p>
    {/if}
  </div>{/if}

<style>
  .seat-bar,
  .control {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.25rem;
  }
  .seat-bar {
    justify-content: space-between;
  }
  .control span {
    font-size: var(--t-sm);
    margin-inline-end: 0.25rem;
  }
  .control button,
  .invite {
    min-height: 2.75rem;
  }
  .control button[aria-pressed='true'] {
    border-color: var(--sodium);
    box-shadow: inset 0 -2px var(--sodium);
    color: var(--sodium);
  }
  .muted {
    color: var(--muted);
    font-size: var(--t-sm);
  }
  .seats {
    padding: 0.75rem;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--sunken);
  }
  header,
  .share {
    display: flex;
    gap: 0.6rem;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
  }
  .share label {
    flex: 1;
    min-width: 9rem;
  }
  input {
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    color: var(--paper);
    padding-inline: 0.5rem;
    min-height: 2.75rem;
    min-width: 0;
  }
  label,
  input {
    display: block;
    width: 100%;
    font: inherit;
  }
  button,
  label {
    margin: 0.35rem 0;
  }
  p {
    margin: 0.4rem 0;
  }
</style>
