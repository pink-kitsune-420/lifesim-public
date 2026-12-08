<script lang="ts">
  import { fmtDuration, type PanelBlock } from '@lifesim/engine';
  import { previewAvatar } from '../lib/hosted-art';
  import { session } from '../lib/session.svelte';

  let { chat }: { chat: Extract<PanelBlock, { type: 'boardChat' }> } = $props();
  const opponentPic = $derived(chat.residentId && session.game ? previewAvatar(session.game, chat.residentId) : undefined);
  let draft = $state('');
  let input = $state<HTMLInputElement>();
  let sending = $state(false);
  let error = $state('');
  const latest = $derived(chat.exchanges.at(-1));
  const previous = $derived(chat.exchanges.at(-2));
  const earlier = $derived(chat.exchanges.slice(0, -2));
  const pending = $derived(!!latest && !latest.reply);
  async function send(key: string | undefined, message?: string, fromDraft = false, focusComposer = false) {
    if (!key || sending || pending || (fromDraft && !message?.trim())) return;
    sending = true;
    error = '';
    try {
      const result = await session.perform(key, message);
      if (result.ok) {
        if (fromDraft && draft === message) draft = '';
        if (focusComposer) input?.focus({ preventScroll: true });
      } else error = result.reason ?? 'Could not send this message.';
    } finally {
      sending = false;
    }
  }
</script>

<section class="chat" aria-label="Table conversation">
  {#snippet exchange(x: (typeof chat.exchanges)[number])}
    {#if x.said}<p class="player-line"><strong>You</strong> <span>{x.said}</span></p>{/if}
    {#if x.reply}
      <div class="resident-row">
        {#if opponentPic}<img class="chat-avatar" src={opponentPic} alt="" />{/if}
        <p class="resident-line"><strong>{chat.resident}</strong> <span>{x.reply}</span></p>
      </div>
    {/if}
  {/snippet}
  {#if earlier.length}
    <details class="archive">
      <summary>Earlier conversation <span>{earlier.length} {earlier.length === 1 ? 'exchange' : 'exchanges'}</span></summary>
      <!-- svelte-ignore a11y_no_noninteractive_tabindex (the bounded transcript scrolls with the arrow keys when focused) -->
      <ol class="past" aria-label="Earlier exchanges" tabindex="0">
        {#each earlier as x (x.id)}<li>{@render exchange(x)}</li>{/each}
      </ol>
    </details>
  {/if}
  {#if previous}
    <div class="previous">{@render exchange(previous)}</div>
  {/if}
  <div class="latest" aria-live="polite" aria-relevant="additions text">
    {#if latest}{@render exchange(latest)}{/if}
    {#if pending || (chat.speech?.beat && !chat.speech.beat.ready)}<span class="thinking" role="status">Thinking…</span>{/if}
  </div>
  {#if chat.key}
    <form
      onsubmit={(e) => {
        e.preventDefault();
        void send(chat.key, draft, true);
      }}
    >
      <input
        bind:this={input}
        type="text"
        aria-label="Talk to your opponent"
        placeholder="Talk to your opponent…"
        bind:value={draft}
        maxlength="200"
        autocomplete="off"
        enterkeyhint="send"
      />
      <button type="submit" disabled={!draft.trim() || sending || pending}>
        Send{#if chat.minutes}
          · {fmtDuration(chat.minutes)}{/if}
      </button>
    </form>
    <div class="prompt-label">You could say</div>
    <div class="suggestions" role="group" aria-label="Suggested replies">
      {#if chat.introduceKey}<button disabled={sending || pending} onclick={(e) => send(chat.introduceKey, undefined, false, e.detail === 0)}>
          Introduce yourself
        </button>{/if}
      {#each chat.suggestions ?? [] as option (option.label)}
        <button disabled={sending || pending} onclick={(e) => send(option.key ?? chat.key, option.message, false, e.detail === 0)}>
          {option.label}
        </button>
      {/each}
    </div>
  {/if}
  {#if error}<p role="alert">{error}</p>{/if}
</section>

<style>
  .chat {
    min-width: 0;
    font-size: var(--t-sm);
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    padding: 0.65rem 0.75rem;
  }
  .resident-row {
    display: flex;
    align-items: flex-start;
    gap: 0.45rem;
  }
  .chat-avatar {
    width: 1.7rem;
    height: 1.7rem;
    border-radius: 50%;
    object-fit: cover;
    flex: none;
    margin-top: 0.25rem;
    border: 1px solid var(--line);
  }
  .player-line,
  .resident-line {
    padding: 0.4rem 0.6rem;
    border-radius: var(--r-sm);
    flex: 1;
    min-width: 0;
  }
  .player-line {
    background: var(--sodium-dim);
    border: 1px solid #f4bf6544;
  }
  .resident-line {
    background: var(--raised);
    border: 1px solid var(--line);
  }
  form {
    display: flex;
    gap: 0.4rem;
    margin-block: 0.3rem;
  }
  input {
    flex: 1;
    min-width: 0;
    min-height: var(--btn-min-h, 2.2rem);
    padding: 0.34rem 0.58rem;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    color: var(--paper);
    background: var(--sunken);
    font-size: max(15px, 0.95em);
  }
  button {
    min-height: var(--btn-min-h, 2.2rem);
    padding: 0.28rem 0.72rem;
    border: 0;
    border-radius: var(--r-sm);
    font-weight: 650;
    background: var(--sodium);
    color: var(--asphalt);
  }
  .prompt-label {
    margin-top: 0.45rem;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .suggestions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    margin-top: 0.2rem;
  }
  .suggestions button {
    min-height: 2rem;
    border-radius: 1rem;
    padding: 0.25rem 0.65rem;
    font-size: var(--t-xs);
    background: var(--raised);
    color: var(--paper);
    border: 1px solid var(--line);
  }
  button:disabled {
    background: var(--raised);
    color: var(--muted);
    border: 1px solid var(--line);
  }
  .thinking {
    color: var(--muted);
    font-size: var(--t-xs);
  }
  p {
    margin: 0.25rem 0;
    overflow-wrap: anywhere;
    line-height: 1.4;
  }
  strong {
    color: var(--muted);
    font-size: var(--t-xs);
    margin-right: 0.35em;
  }
  summary {
    cursor: pointer;
    padding-block: 0.4rem;
    color: var(--sodium);
  }
  .archive summary span {
    margin-inline-start: 0.4rem;
    color: var(--muted);
    font-size: var(--t-xs);
  }
  .previous {
    border-block-end: 1px solid var(--line);
    padding-block-end: 0.25rem;
    margin-block-end: 0.3rem;
    color: var(--muted);
  }
  .past {
    list-style: none;
    margin: 0;
    padding: 0 0.65rem;
    background: var(--sunken);
    border-radius: var(--r-sm);
    max-height: min(12rem, 30dvh);
    overflow: auto;
  }
  .past li + li {
    border-top: 1px solid var(--line);
    padding-block: 0.2rem;
  }
</style>
