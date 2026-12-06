<script lang="ts">
  import { fmtDuration, type PanelBlock } from '@lifesim/engine';
  import { session } from '../lib/session.svelte';

  let { chat }: { chat: Extract<PanelBlock, { type: 'boardChat' }> } = $props();
  const timeId = $props.id();
  let draft = $state('');
  let sending = $state(false);
  let error = $state('');
  const latest = $derived(chat.exchanges.at(-1));
  const pending = $derived(!!latest && !latest.reply);
  async function send(e: SubmitEvent) {
    e.preventDefault();
    if (!chat.key || pending || sending || !draft.trim()) return;
    sending = true;
    error = '';
    const sent = draft;
    try {
      const result = await session.perform(chat.key, sent);
      if (result.ok) {
        if (draft === sent) draft = '';
      } else error = result.reason ?? 'Could not send this message.';
    } finally {
      sending = false;
    }
  }
</script>

<section class="chat" aria-label="Table conversation">
  {#snippet exchange(x: (typeof chat.exchanges)[number])}
    <p><strong>You</strong> <span>{x.said}</span></p>
    {#if x.reply}<p><strong>{chat.resident}</strong> <span>{x.reply}</span></p>{/if}
  {/snippet}
  {#if chat.exchanges.length > 1}
    <details>
      <summary>Earlier conversation</summary>
      <div class="past">
        {#each chat.exchanges.slice(0, -1) as x (x.id)}<div>{@render exchange(x)}</div>{/each}
      </div>
    </details>
  {/if}
  <div aria-live="polite" aria-relevant="additions text">
    {#if latest}{@render exchange(latest)}{/if}
    {#if pending}<span role="status">Thinking…</span>{/if}
  </div>
  {#if chat.key}
    <form onsubmit={send}>
      <input
        type="text"
        aria-label="Talk to your opponent"
        placeholder="Talk to your opponent…"
        bind:value={draft}
        maxlength="200"
        autocomplete="off"
        enterkeyhint="send"
      />
      <button type="submit" aria-label="Send" aria-describedby={timeId} disabled={!draft.trim() || sending || pending}>
        Send · <span id={timeId}>{fmtDuration(chat.minutes)}</span>
      </button>
    </form>
  {/if}
  {#if error}<p role="alert">{error}</p>{/if}
</section>

<style>
  .chat {
    min-width: 0;
    font-size: var(--t-sm);
  }
  form {
    display: flex;
    gap: 0.4rem;
    margin-block: 0.3rem;
  }
  input {
    flex: 1;
    min-width: 0;
    min-height: 2.75rem;
    padding: 0.45rem 0.65rem;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    color: var(--paper);
    background: var(--sunken);
    font-size: max(16px, 1em);
  }
  button {
    min-height: 2.75rem;
    padding: 0.35rem 0.9rem;
    border: 0;
    border-radius: var(--r-sm);
    font-weight: 650;
    background: var(--sodium);
    color: var(--asphalt);
  }
  button:disabled {
    background: var(--raised);
    color: var(--muted);
    border: 1px solid var(--line);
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
  .past {
    max-height: 11rem;
    overflow: auto;
  }
  .past > div {
    border-bottom: 1px solid var(--line);
    padding-block: 0.2rem;
  }
</style>
