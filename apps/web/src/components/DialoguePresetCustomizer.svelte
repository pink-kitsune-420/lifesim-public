<script lang="ts">
  import {
    BUILTIN_DIALOGUE_PRESETS,
    customDialoguePresetsOf,
    listDialoguePresets,
    registerCustomDialoguePreset,
    removeCustomDialoguePreset,
    type DialogueIntentKey,
  } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';

  const presets = $derived.by(() => {
    session.version;
    return session.game ? listDialoguePresets(session.game) : [...BUILTIN_DIALOGUE_PRESETS];
  });
  const customCount = $derived.by(() => {
    session.version;
    return session.game ? customDialoguePresetsOf(session.game).length : 0;
  });

  let label = $state('');
  let icon = $state('🎭');
  let intent = $state<DialogueIntentKey>('chat');
  let promptHint = $state('');
  let topicsRaw = $state('');
  let romantic = $state(false);
  let notice = $state('');

  function createPreset() {
    if (!session.game || !label.trim()) return;
    const id = label
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const topicChips = topicsRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 6);
    session.mutate((g) => {
      registerCustomDialoguePreset(g, {
        id: `custom.${id || Date.now()}`,
        label: label.trim(),
        icon: icon.trim() || '🎭',
        intent,
        placeholder: `Topic for ${label.trim().toLowerCase()}…`,
        promptHint: promptHint.trim() || `Write a natural spoken line for "${label.trim()}" in character.`,
        topicChips,
        romantic,
      });
    });
    notice = `Added preset "${label.trim()}" — now available in every conversation!`;
    label = '';
    promptHint = '';
    topicsRaw = '';
    romantic = false;
  }
</script>

<div class="dpc">
  <p class="dpc-desc">
    Conversation prompt presets work in every world &amp; venue (with AI on or offline) and bundle into <code>.lifesim-world.json</code>. Currently {presets.length}
    total ({customCount} custom).
  </p>

  <div class="dpc-list">
    {#each presets as p (p.id)}
      <div class="dpc-row">
        <div class="dpc-info">
          <strong>{p.icon} {p.label}</strong>
          <small>intent: {p.intent}{p.romantic ? ' · romance-gated' : ''}{p.dynamicTopics ? ` · auto ${p.dynamicTopics}` : ''}</small>
        </div>
        {#if p.custom}
          <button
            type="button"
            class="dpc-del"
            onclick={() =>
              session.mutate((g) => {
                removeCustomDialoguePreset(g, p.id);
              })}
          >
            Remove
          </button>
        {/if}
      </div>
    {/each}
  </div>

  <div class="dpc-form">
    <h4>Create custom conversation preset</h4>
    <div class="dpc-grid">
      <label>
        <span>Icon</span>
        <input type="text" maxlength="4" bind:value={icon} placeholder="🎭" />
      </label>
      <label>
        <span>Preset label</span>
        <input type="text" maxlength="40" bind:value={label} placeholder="e.g. Gossip about town, Vent" />
      </label>
      <label>
        <span>Outcome intent</span>
        <select bind:value={intent}>
          <option value="ask">Ask / Question</option>
          <option value="chat">Chat / Share</option>
          <option value="joke">Joke / Humor</option>
          <option value="flirt">Flirt / Romantic</option>
          <option value="comfort">Comfort / Support</option>
          <option value="apologize">Apologize</option>
          <option value="promise">Promise</option>
        </select>
      </label>
    </div>
    <label class="dpc-full">
      <span>Guidance instruction</span>
      <input type="text" maxlength="200" bind:value={promptHint} placeholder="How the character should frame this reply…" />
    </label>
    <label class="dpc-full">
      <span>Quick topic chips (comma-separated, optional)</span>
      <input type="text" maxlength="160" bind:value={topicsRaw} placeholder="e.g. Weekend plans, Local rumors, Secret hobby" />
    </label>
    <div class="dpc-foot">
      <label class="dpc-check">
        <input type="checkbox" bind:checked={romantic} />
        <span>Respect romance &amp; age guardrails</span>
      </label>
      <button type="button" class="dpc-add" disabled={!label.trim()} onclick={createPreset}>Add Preset</button>
    </div>
    {#if notice}<p class="dpc-notice">{notice}</p>{/if}
  </div>
</div>

<style>
  .dpc {
    display: grid;
    gap: 0.7rem;
    padding-top: 0.5rem;
  }
  .dpc-desc {
    margin: 0;
    font-size: 0.78rem;
    color: var(--muted, #94a3b8);
  }
  .dpc-list {
    display: grid;
    gap: 0.35rem;
    max-height: 14rem;
    overflow: auto;
  }
  .dpc-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.4rem 0.6rem;
    border-radius: 8px;
    border: 1px solid rgba(255, 255, 255, 0.08);
    background: rgba(255, 255, 255, 0.03);
  }
  .dpc-info {
    display: grid;
    gap: 0.1rem;
    font-size: 0.82rem;
  }
  .dpc-info small {
    color: var(--muted, #94a3b8);
    font-size: 0.72rem;
  }
  .dpc-del {
    min-height: 24px;
    padding: 0.2rem 0.55rem;
    border-radius: 6px;
    border: 1px solid rgba(248, 113, 113, 0.45);
    background: rgba(239, 68, 68, 0.12);
    color: #fca5a5;
    font-size: 0.74rem;
    cursor: pointer;
  }
  .dpc-form {
    display: grid;
    gap: 0.45rem;
    padding: 0.65rem;
    border-radius: 10px;
    border: 1px solid rgba(255, 255, 255, 0.1);
    background: rgba(255, 255, 255, 0.02);
  }
  .dpc-form h4 {
    margin: 0;
    font-size: 0.84rem;
  }
  .dpc-grid {
    display: grid;
    grid-template-columns: 4.5rem 1fr 1fr;
    gap: 0.45rem;
  }
  .dpc-grid label,
  .dpc-full {
    display: grid;
    gap: 0.2rem;
    font-size: 0.74rem;
    color: var(--muted, #94a3b8);
  }
  .dpc-grid input,
  .dpc-grid select,
  .dpc-full input {
    min-height: 2.1rem;
    padding: 0.25rem 0.5rem;
    border-radius: 6px;
    border: 1px solid var(--line, rgba(255, 255, 255, 0.14));
    background: var(--sunken, #0f172a);
    color: var(--paper, #f8fafc);
    font-size: 0.82rem;
  }
  .dpc-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .dpc-check {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.78rem;
  }
  .dpc-check input[type='checkbox'] {
    flex: none;
    min-width: 1.5rem;
    min-height: 1.5rem;
  }
  .dpc-add {
    min-height: 2rem;
    padding: 0.3rem 0.85rem;
    border-radius: 8px;
    border: 0;
    background: var(--sodium, #f59e0b);
    color: #0f172a;
    font-weight: 700;
    cursor: pointer;
  }
  .dpc-add:disabled {
    opacity: 0.5;
  }
  .dpc-notice {
    margin: 0;
    font-size: 0.76rem;
    color: #86efac;
  }
  @media (max-width: 560px) {
    .dpc-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
