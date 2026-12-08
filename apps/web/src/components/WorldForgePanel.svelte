<script lang="ts">
  import { commitLiveExpansion, draftLiveExpansion, providerFor, type LiveExpansionDraft } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';

  let kind = $state<'place' | 'npc' | 'lore'>('place');
  let prompt = $state('');
  let districtId = $state('');
  let drafting = $state(false);
  let draft = $state<LiveExpansionDraft | null>(null);
  let notice = $state('');
  let noticeTone = $state<'ok' | 'err'>('ok');

  const v = $derived.by(() => {
    session.version;
    const g = session.game!;
    const districts = Object.values(g.world.districts);
    const places = Object.values(g.world.places).filter((p) => p.public);
    const hasAI = !!providerFor(g.content);
    return { districts, places, hasAI };
  });

  async function runDraft(e: SubmitEvent) {
    e.preventDefault();
    if (!prompt.trim() || drafting) return;
    drafting = true;
    notice = '';
    try {
      const res = await draftLiveExpansion(session.game!, kind, prompt, districtId || v.districts[0]?.id);
      draft = res.draft;
      notice = res.note;
      noticeTone = 'ok';
    } finally {
      drafting = false;
    }
  }

  function spawnDraft() {
    if (!draft) return;
    const toCommit = $state.snapshot(draft);
    session.mutate((g) => {
      const res = commitLiveExpansion(g, toCommit);
      notice = res.message;
      noticeTone = res.ok ? 'ok' : 'err';
      if (res.ok) {
        draft = null;
        prompt = '';
      }
    });
  }
</script>

<section class="forge" aria-label="World Forge">
  <header class="head">
    <div>
      <h3>World Forge · Live World Expander</h3>
      <small>Draft new locations, residents, or lore with AI (or offline templates), review &amp; edit, then spawn directly into this save.</small>
    </div>
  </header>

  <div class="tabs" role="tablist" aria-label="World Forge content type">
    <button type="button" role="tab" aria-selected={kind === 'place'} class:on={kind === 'place'} onclick={() => ((kind = 'place'), (draft = null))}>
      Add Location
    </button>
    <button type="button" role="tab" aria-selected={kind === 'npc'} class:on={kind === 'npc'} onclick={() => ((kind = 'npc'), (draft = null))}>
      Add Resident
    </button>
    <button type="button" role="tab" aria-selected={kind === 'lore'} class:on={kind === 'lore'} onclick={() => ((kind = 'lore'), (draft = null))}>
      Add Lore
    </button>
  </div>

  <form class="prompt-row" onsubmit={runDraft}>
    {#if v.districts.length && kind !== 'lore'}
      <select aria-label="District" value={districtId || v.districts[0]?.id} onchange={(e) => (districtId = e.currentTarget.value)}>
        {#each v.districts as d (d.id)}
          <option value={d.id}>{d.name}</option>
        {/each}
      </select>
    {/if}
    <input
      type="text"
      aria-label="Describe what to add"
      bind:value={prompt}
      placeholder={kind === 'place'
        ? 'e.g. A cozy late-night ramen bar or basement jazz club…'
        : kind === 'npc'
          ? 'e.g. A retired watchmaker who sketches birds in the park…'
          : 'e.g. The story behind the old clocktower bell…'}
      maxlength="200"
    />
    <button type="submit" class="primary" disabled={drafting || !prompt.trim()}>
      {drafting ? 'Drafting…' : v.hasAI ? 'Draft with AI' : 'Draft'}
    </button>
  </form>

  {#if notice}<p class="notice {noticeTone}" role="status">{notice}</p>{/if}

  {#if draft}
    <div class="preview">
      <div class="preview-head">
        <strong>Preview &amp; edit before spawning</strong>
        <button type="button" class="ghost" onclick={() => (draft = null)}>Discard</button>
      </div>
      {#if draft.kind === 'place'}
        <div class="fields">
          <label><span>Name</span><input type="text" bind:value={draft.name} /></label>
          <label>
            <span>District</span>
            <select bind:value={draft.district}>
              {#each v.districts as d (d.id)}<option value={d.id}>{d.name}</option>{/each}
            </select>
          </label>
          <label class="wide"><span>Description</span><textarea rows="2" bind:value={draft.description}></textarea></label>
        </div>
      {:else if draft.kind === 'npc'}
        <div class="fields">
          <label><span>Name</span><input type="text" bind:value={draft.name} /></label>
          <label><span>Age</span><input type="number" min="18" max="90" bind:value={draft.age} /></label>
          <label>
            <span>Usual hangout</span>
            <select bind:value={draft.hangout}>
              {#each v.places as pl (pl.id)}<option value={pl.id}>{pl.name}</option>{/each}
            </select>
          </label>
          <label><span>Appearance / vibe</span><input type="text" bind:value={draft.descriptor} /></label>
          <label class="wide"><span>Bio</span><textarea rows="2" bind:value={draft.bio}></textarea></label>
        </div>
      {:else}
        <div class="fields">
          <label><span>Title</span><input type="text" bind:value={draft.title} /></label>
          <label><span>Category</span><input type="text" bind:value={draft.category} /></label>
          <label class="wide"><span>Lore entry</span><textarea rows="3" bind:value={draft.body}></textarea></label>
        </div>
      {/if}
      <button type="button" class="primary spawn-btn" onclick={spawnDraft}>Spawn into World</button>
    </div>
  {/if}
</section>

<style>
  .forge {
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    padding: 0.8rem 0.95rem;
    display: grid;
    gap: 0.65rem;
    min-width: 0;
  }
  .head h3 {
    margin: 0;
    font-size: var(--t-md);
  }
  .head small {
    color: var(--muted);
    font-size: var(--t-xs);
    line-height: 1.35;
  }
  .tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .tabs button {
    padding: 0.25rem 0.65rem;
    border-radius: 999px;
    background: var(--sunken);
    border: 1px solid var(--line);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-xs);
    font-weight: 650;
    cursor: pointer;
  }
  .tabs button.on {
    background: var(--sodium);
    color: #1c2029;
    border-color: var(--sodium);
  }
  .prompt-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
  }
  .prompt-row input {
    flex: 1 1 13rem;
    min-width: 0;
  }
  .prompt-row select,
  .prompt-row input,
  .fields input,
  .fields select,
  .fields textarea {
    min-height: 2.2rem;
    padding: 0.3rem 0.55rem;
    border-radius: var(--r-sm);
    background: var(--sunken);
    border: 1px solid var(--line);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-sm);
    box-sizing: border-box;
    max-width: 100%;
  }
  .primary,
  .ghost {
    min-height: 2.2rem;
    padding: 0.28rem 0.75rem;
    border-radius: var(--r-sm);
    font: inherit;
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
  }
  .primary {
    background: var(--sodium);
    color: #1c2029;
    border: 1px solid var(--sodium);
  }
  .primary:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .ghost {
    background: var(--sunken);
    color: var(--paper);
    border: 1px solid var(--line);
  }
  .notice {
    margin: 0;
    padding: 0.4rem 0.65rem;
    border-radius: var(--r-sm);
    background: var(--sunken);
    border: 1px solid var(--line);
    font-size: var(--t-xs);
  }
  .notice.ok {
    border-color: var(--good);
    color: var(--good);
  }
  .notice.err {
    border-color: var(--bad);
    color: var(--bad);
  }
  .preview {
    background: var(--sunken);
    border: 1px solid var(--sodium);
    border-radius: var(--r-sm);
    padding: 0.7rem 0.8rem;
    display: grid;
    gap: 0.55rem;
  }
  .preview-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    font-size: var(--t-sm);
  }
  .fields {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 11rem), 1fr));
    gap: 0.5rem;
  }
  .fields label {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .fields .wide {
    grid-column: 1 / -1;
  }
  .spawn-btn {
    justify-self: start;
  }
</style>
