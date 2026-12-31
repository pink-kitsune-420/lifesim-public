<script lang="ts">
  import { tick } from 'svelte';
  import { activeTalk, openingTopics } from '@lifesim/bundled';
  import type { RenderedPanel } from '@lifesim/engine';
  import { typingIn } from '../../lib/keys';
  import { session } from '../../lib/session.svelte';
  import { ui } from '../../lib/ui.svelte';
  import { worldMultiplayer, type WorldChatMessage } from '../../lib/world/multiplayer-client';
  import { speechParts } from '../../lib/world/speech';
  import SlotPanel from '../SlotPanel.svelte';
  import { shortActorLabel } from './world-stage-state';

  // One place to talk in the world, whoever you're talking to: residents (the Talk conversation) and other players.
  let {
    people,
    talk = null,
    modalOpen = false,
    onApproach,
  }: {
    people: readonly { id: string; short: string; talk?: { key: string; enabled: boolean; reason?: string } }[];
    /** The open conversation with a resident. */
    talk?: RenderedPanel | null;
    modalOpen?: boolean;
    onApproach?: (id: string) => void;
  } = $props();

  type Channel = 'talk' | 'room' | 'world';
  const ROLEPLAY = 'lifesim.chat.roleplay.v1';
  let picked = $state<Channel>('talk');
  let draft = $state('');
  let topic = $state<string | null>(null);
  let roleplay = $state(localStorage.getItem(ROLEPLAY) === '1');
  let root = $state<HTMLElement | null>(null);
  let field = $state<HTMLInputElement | null>(null);

  let mpTick = $state(0);
  $effect(() => worldMultiplayer.onChange(() => mpTick++));
  const mp = $derived.by(() => {
    mpTick;
    return { on: worldMultiplayer.connected, me: worldMultiplayer.selfId, chat: worldMultiplayer.chat };
  });
  const startingTarget = $derived.by(() => {
    session.version;
    const g = session.game;
    const p = g?.pending;
    if (!g || talk || p?.actionId !== 'talk.start' || !p.target) return null;
    const id = p.target;
    const listed = people.find((person) => person.id === id)?.short;
    if (listed) return listed;
    const name = g.displayName(g.player.id, id);
    const known = !!g.rel(g.player.id, id).flags.knowsName;
    return shortActorLabel(name, known);
  });
  const open = $derived(!!talk || !!startingTarget || ui.chatOpen);
  const channel = $derived<Channel>(mp.on && (picked !== 'talk' || (!talk && !startingTarget)) ? (picked === 'talk' ? 'room' : picked) : 'talk');
  const lines = $derived(mp.chat.filter((m: WorldChatMessage) => m.scope === channel));
  const partner = $derived.by(() => {
    session.version;
    const id = session.game ? activeTalk(session.game)?.with : undefined;
    return people.find((p) => p.id === id)?.short ?? 'Talk';
  });
  const busy = $derived.by(() => {
    session.version;
    return !!session.game?.pending;
  });
  const topics = $derived.by(() => {
    session.version;
    return roleplay && channel !== 'talk' && open && session.game ? openingTopics(session.game, session.game.world.playerId) : [];
  });

  // A conversation takes over the box when it starts.
  let had = false;
  $effect(() => {
    const active = !!talk || !!startingTarget;
    if (active === had) return;
    had = active;
    if (active) picked = 'talk';
  });

  function setRoleplay(on: boolean) {
    roleplay = on;
    localStorage.setItem(ROLEPLAY, on ? '1' : '0');
  }

  async function focusField() {
    await tick();
    (field ?? root?.querySelector<HTMLInputElement>('input[type="text"], .say input') ?? root)?.focus();
  }

  function send(e: SubmitEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || channel === 'talk') return;
    worldMultiplayer.sendChat(text, channel);
    draft = '';
    topic = null;
  }

  function start(p: (typeof people)[number]) {
    if (!p.talk?.enabled || busy) return;
    // The conversation has its own box; the empty one shouldn't be waiting behind it.
    if (!mp.on) ui.chatOpen = false;
    onApproach?.(p.id);
    void session.perform(p.talk.key);
  }

  function use(text: string) {
    draft = text;
    void focusField();
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape' && root?.contains(e.target as Node)) {
      e.preventDefault();
      e.stopPropagation();
      (document.activeElement as HTMLElement | null)?.blur();
      if (!talk) ui.chatOpen = false;
      return;
    }
    if (
      modalOpen ||
      e.defaultPrevented ||
      e.repeat ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      typingIn(e.target) ||
      document.querySelector('dialog:modal')
    )
      return;
    if (e.key.toLowerCase() !== 't') return;
    e.preventDefault();
    ui.chatOpen = true;
    void focusField();
  }

  function follow(node: HTMLElement) {
    const scroll = () => (node.scrollTop = node.scrollHeight);
    const seen = new MutationObserver(scroll);
    seen.observe(node, { childList: true });
    scroll();
    return { destroy: () => seen.disconnect() };
  }
</script>

<svelte:window onkeydowncapture={onKeyDown} />

{#if open}
  <div
    class="world-chat"
    role="dialog"
    aria-label={channel === 'talk' ? (talk?.title ?? (startingTarget ? `Starting conversation with ${startingTarget}` : 'Chat')) : 'Chat'}
    tabindex="-1"
    inert={modalOpen}
    bind:this={root}
    data-testid="world-chat"
  >
    <header>
      {#if mp.on}
        <div class="tabs" role="group" aria-label="Who hears you">
          {#if talk || startingTarget}
            <button type="button" aria-pressed={channel === 'talk'} onclick={() => (picked = 'talk')}>
              {startingTarget ? `${startingTarget}…` : partner}
            </button>
          {/if}
          <button type="button" aria-pressed={channel === 'room'} onclick={() => (picked = 'room')}>Nearby</button>
          <button type="button" aria-pressed={channel === 'world'} onclick={() => (picked = 'world')}>Everyone</button>
        </div>
      {:else if startingTarget}<strong>Starting conversation…</strong>
      {:else if !talk}<strong>Chat</strong>{/if}
      {#if !talk && !startingTarget}<button type="button" class="close" aria-label="Close chat" onclick={() => (ui.chatOpen = false)}>✕</button>{/if}
    </header>

    {#if channel === 'talk' && talk}
      <div class="talk"><SlotPanel panel={talk} heading="h2" /></div>
    {:else if channel === 'talk' && startingTarget}
      <div class="starting" role="status" aria-live="polite" data-testid="world-chat-starting">
        <span class="starting-dot" aria-hidden="true"></span>
        <span class="starting-copy">
          <strong>Approaching {startingTarget}…</strong>
          <small>Waiting for their opening line</small>
        </span>
      </div>
    {:else}
      {#if !talk}
        {#if people.length}
          <div class="people" role="group" aria-label="Talk with someone here">
            <span>Talk with</span>
            {#each people as p (p.id)}
              <button type="button" class="chip" disabled={!p.talk?.enabled || busy} title={p.talk?.reason} onclick={() => start(p)}>
                {p.short}
              </button>
            {/each}
          </div>
        {:else}<p class="none">{mp.on ? 'Players nearby hear what you say.' : 'Nobody is close enough to talk with.'}</p>{/if}
      {/if}
      {#if mp.on}
        <ol class="log" aria-live="polite" use:follow>
          {#each lines as m (m.fromId + m.at)}
            <li class:me={m.fromId === mp.me}>
              <b>{m.fromId === mp.me ? 'You' : m.fromName}</b>
              {#each speechParts(m.text) as p, i (i)}{#if p.act}<em>{p.text}</em>{:else}<span>{p.text}</span>{/if}{' '}{/each}
            </li>
          {:else}<li class="none">{channel === 'room' ? 'People near you will hear this.' : 'Everyone in this world will read this.'}</li>{/each}
        </ol>
        {#if topics.length}
          <div class="topics" role="group" aria-label="Bring up">
            {#each topics as t (t.id)}
              <button type="button" class="chip" aria-expanded={topic === t.id} onclick={() => (topic = topic === t.id ? null : t.id)}>
                {t.label}
              </button>
            {/each}
          </div>
          {#each topics.find((t) => t.id === topic)?.lines ?? [] as l (l.key)}
            <button type="button" class="line" onclick={() => use(l.text)}>{l.text}</button>
          {/each}
        {/if}
        <form onsubmit={send}>
          <input
            type="text"
            bind:this={field}
            bind:value={draft}
            maxlength="400"
            aria-label="Say something"
            placeholder={roleplay ? 'Speak, or *do something*' : 'Say something…'}
          />
          <button type="submit" disabled={!draft.trim()}>Say</button>
        </form>
        <label class="rp">
          <input type="checkbox" checked={roleplay} onchange={(e) => setRoleplay(e.currentTarget.checked)} /> Roleplay: suggest things to say in character
        </label>
      {:else if !talk}
        <button type="button" class="line" onclick={() => (ui.multiplayerOpen = true)}>Play with others to chat with them here</button>
      {/if}
    {/if}
  </div>
{/if}

<style>
  .world-chat {
    position: absolute;
    right: 0.65rem;
    bottom: 3.4rem;
    z-index: var(--z-pop);
    width: min(22rem, 44%);
    max-height: calc(100% - 4.2rem);
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    padding: 0.65rem 0.75rem;
    overflow-y: auto;
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    background: color-mix(in srgb, var(--stage-bg) 93%, transparent);
    color: var(--paper);
    box-shadow: var(--shadow-modal);
    font-size: var(--t-sm);
  }
  .world-chat:focus {
    outline: none;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }
  header:empty {
    display: none;
  }
  .tabs,
  .people,
  .topics {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.3rem;
  }
  .people span {
    color: var(--muted);
    font-size: var(--t-xs);
  }
  button {
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--raised);
    color: var(--paper);
    padding: 0.28rem 0.65rem;
    font-size: var(--t-xs);
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.55;
    cursor: default;
  }
  button[aria-pressed='true'],
  button[aria-expanded='true'] {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: transparent;
  }
  .close {
    margin-left: auto;
  }
  .line {
    border-radius: var(--r-md);
    text-align: left;
    padding: 0.4rem 0.6rem;
  }
  .none {
    margin: 0;
    color: var(--muted);
  }
  .log {
    list-style: none;
    margin: 0;
    padding: 0;
    flex: 1 1 auto;
    min-height: 4rem;
    max-height: 11rem;
    overflow-y: auto;
    display: grid;
    align-content: start;
    gap: 0.25rem;
  }
  .log b {
    color: var(--muted);
    margin-right: 0.3rem;
  }
  .log .me b {
    color: var(--sodium);
  }
  em {
    color: var(--muted);
  }
  form {
    display: flex;
    gap: 0.35rem;
  }
  form input {
    flex: 1;
    min-width: 0;
    min-height: 2.3rem;
    font-size: max(1rem, 16px);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--sunken);
    color: var(--paper);
    padding: 0 0.6rem;
  }
  form button {
    border-radius: var(--r-md);
  }
  .rp {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .starting {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    padding: 0.45rem 0.55rem;
    border-radius: var(--r-md);
    background: color-mix(in srgb, var(--sunken) 85%, transparent);
    border: 1px solid var(--line);
  }
  .starting-dot {
    width: 0.55rem;
    height: 0.55rem;
    border-radius: 999px;
    background: var(--sodium, #f59e0b);
    flex: none;
    animation: chat-pulse 1.1s ease-in-out infinite;
  }
  .starting-copy {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    line-height: 1.25;
  }
  .starting-copy strong {
    font-size: var(--t-sm);
  }
  .starting-copy small {
    font-size: var(--t-xs);
    color: var(--muted);
  }
  @keyframes chat-pulse {
    0%,
    100% {
      opacity: 0.35;
      transform: scale(0.9);
    }
    50% {
      opacity: 1;
      transform: scale(1.1);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .starting-dot {
      animation: none;
      opacity: 0.9;
    }
  }
  /* The conversation, small enough to leave the two of you in view. */
  .talk :global(.panel) {
    margin: 0;
  }
  .talk :global(.person .face) {
    width: 2.2rem;
    height: 2.2rem;
  }
  .talk :global(.who-title) {
    font-size: 0.95rem;
    margin: 0;
  }
  .talk :global(.lines) {
    max-height: 9rem;
    overflow-y: auto;
    margin: 0.5rem 0;
    font-size: var(--t-sm);
  }
  .talk :global(.person) {
    gap: 0.5rem;
    margin: 0;
    padding: 0 0 0.35rem;
  }
  .talk :global(.since),
  .talk :global(.clock) {
    display: none;
  }
  /* One line each, scrolling sideways. */
  .talk :global(.intent-strip),
  .talk :global(.topics) {
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .talk :global(.intent-strip > *),
  .talk :global(.topics > *) {
    flex: none;
    white-space: nowrap;
  }
  .talk :global(.alabel) {
    flex-basis: auto;
    align-self: center;
  }
  .talk :global(.actions .alabel) {
    flex-basis: 100%;
  }
  .talk :global(.said),
  .talk :global(.mood) {
    font-size: 0.88rem;
    line-height: 1.35;
  }
  .talk :global(.actions button) {
    text-align: left;
    padding: 0.35rem 0.6rem;
    min-height: 0;
    font-size: var(--t-xs);
  }
  @media (max-width: 640px) {
    .talk :global(.intent-strip),
    .talk :global(.voice-meta) {
      display: none;
    }
    .world-chat {
      left: 0.4rem;
      right: 0.4rem;
      width: auto;
      max-height: 46%;
    }
    .talk :global(.lines) {
      max-height: 5.5rem;
    }
  }
  @media (pointer: coarse) {
    button {
      min-height: var(--touch-min, 44px);
    }
  }
</style>
