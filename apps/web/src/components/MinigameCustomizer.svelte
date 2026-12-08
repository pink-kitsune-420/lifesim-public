<script lang="ts">
  import {
    MINIGAME_CATEGORIES,
    MINIGAME_MECHANICS,
    MINIGAME_SCENE_PRESETS,
    listMinigames,
    registerCustomMinigame,
    removeCustomMinigame,
    type MinigameCategory,
    type MinigameMechanic,
    type MinigameSceneProp,
    type MinigameSpec,
  } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';

  let { allowAuthoring = true }: { allowAuthoring?: boolean } = $props();

  let newTitle = $state('');
  let newCategory = $state<MinigameCategory>('work');
  let newKeyword = $state('');
  let newMechanic = $state<MinigameMechanic>('rhythm');
  let newSceneId = $state<MinigameSceneProp>('cafe-table');
  let newRounds = $state(4);
  let newWithCompanion = $state(false);
  let authorMsg = $state('');
  let authorOpen = $state(false);

  const specs = $derived.by(() => {
    session.version;
    return listMinigames(session.game);
  });

  function updateScene(spec: MinigameSpec, sceneId: MinigameSceneProp) {
    const preset = MINIGAME_SCENE_PRESETS.find((p) => p.id === sceneId);
    session.setMinigameActivityOverride(spec.id, {
      sceneProp: sceneId,
      posePair: preset?.posePair ?? spec.posePair,
    });
  }

  function createCustom(e: SubmitEvent) {
    e.preventDefault();
    const title = newTitle.trim();
    const kw = newKeyword.trim();
    if (!title || !kw || !session.game) return;
    const preset = MINIGAME_SCENE_PRESETS.find((p) => p.id === newSceneId) ?? MINIGAME_SCENE_PRESETS[0]!;
    const id =
      'custom.' +
      title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') +
      '-' +
      Date.now().toString(36);
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    session.mutate((g) => {
      registerCustomMinigame(g, {
        id,
        category: newCategory,
        title,
        subtitle: `Custom ${newMechanic} activity matching “${kw}”.`,
        mechanic: newMechanic,
        sceneProp: preset.id,
        posePair: preset.posePair,
        companionPose: 'sit-cafe-idle',
        outfitContext: preset.outfitContext,
        accent: '#f0a43a',
        rounds: Math.max(2, Math.min(6, Number(newRounds) || 4)),
        showCompanion: newWithCompanion,
        companionRoleLabel: 'Guest',
        cues: [`Stay in your groove during ${title}.`],
        matchActionIds: [kw.toLowerCase()],
        matchLabelRegex: escaped,
        bonus: { funMax: 10, xpMax: 18, sensoryRelief: 8, flowThreshold: 82 },
        custom: true,
      });
    });
    authorMsg = `Saved custom minigame “${title}”.`;
    newTitle = '';
    newKeyword = '';
  }

  function deleteCustom(id: string) {
    if (!session.game) return;
    session.mutate((g) => {
      removeCustomMinigame(g, id);
    });
    session.resetMinigameActivityOverride(id);
  }
</script>

<div class="mc-wrap">
  <div class="mc-head">
    <strong>Per-Activity Customization &amp; Mechanics</strong>
    <small>Tune Play/Auto, mechanic type, pose/scene, and round count for any activity.</small>
  </div>

  <div class="mc-list">
    {#each specs as spec (spec.id)}
      {@const ov = session.minigameActivityOverrides[spec.id]}
      {@const curMode = ov?.mode ?? 'default'}
      {@const curMech = ov?.mechanic ?? spec.mechanic}
      {@const curScene = ov?.sceneProp ?? spec.sceneProp}
      {@const curRounds = ov?.rounds ?? spec.rounds}
      <div class="mc-item" class:customized={!!ov}>
        <div class="mc-item-head">
          <div>
            <strong>{spec.title}</strong>
            <span class="mc-cat">{spec.category}{spec.custom ? ' · Custom' : ''}</span>
          </div>
          <div class="mc-head-actions">
            {#if ov}
              <button type="button" class="mc-mini-btn" onclick={() => session.resetMinigameActivityOverride(spec.id)}>Reset</button>
            {/if}
            {#if spec.custom && session.game}
              <button type="button" class="mc-mini-btn danger" onclick={() => deleteCustom(spec.id)}>Remove</button>
            {/if}
          </div>
        </div>

        <div class="mc-controls">
          <label>
            <span>Mode</span>
            <select
              value={curMode}
              onchange={(e) =>
                session.setMinigameActivityOverride(spec.id, {
                  mode: e.currentTarget.value as 'default' | 'cutscene' | 'interactive' | 'auto',
                })}
            >
              <option value="default">Category Default</option>
              <option value="cutscene">Cutscene</option>
              <option value="interactive">Play Interactive</option>
              <option value="auto">Always Auto</option>
            </select>
          </label>
          <label>
            <span>Mechanic</span>
            <select
              value={curMech}
              onchange={(e) =>
                session.setMinigameActivityOverride(spec.id, {
                  mechanic: e.currentTarget.value as MinigameMechanic,
                })}
            >
              {#each MINIGAME_MECHANICS as m (m.id)}
                <option value={m.id}>{m.label}</option>
              {/each}
            </select>
          </label>
          <label>
            <span>Scene &amp; Pose</span>
            <select value={curScene} onchange={(e) => updateScene(spec, e.currentTarget.value as MinigameSceneProp)}>
              {#each MINIGAME_SCENE_PRESETS as sc (sc.id)}
                <option value={sc.id}>{sc.label}</option>
              {/each}
            </select>
          </label>
          <label>
            <span>Rounds</span>
            <select
              value={String(curRounds)}
              onchange={(e) => session.setMinigameActivityOverride(spec.id, { rounds: Number(e.currentTarget.value) })}
            >
              {#each [2, 3, 4, 5, 6] as r (r)}
                <option value={String(r)}>{r} rounds</option>
              {/each}
            </select>
          </label>
        </div>
      </div>
    {/each}
  </div>

  {#if allowAuthoring && session.game}
    <details class="mc-author" bind:open={authorOpen}>
      <summary>+ Create Custom Activity Minigame</summary>
      {#if authorOpen}
        {#if authorMsg}<p class="mc-msg" role="status">{authorMsg}</p>{/if}
        <form class="mc-form" onsubmit={createCustom}>
          <label>
            <span>Title</span>
            <input type="text" bind:value={newTitle} placeholder="e.g. Tea Ceremony Practice" maxlength="60" required />
          </label>
          <label>
            <span>Matches action text / ID</span>
            <input type="text" bind:value={newKeyword} placeholder="e.g. brew tea, meditate, practice" maxlength="60" required />
          </label>
          <label>
            <span>Category</span>
            <select bind:value={newCategory}>
              {#each MINIGAME_CATEGORIES as cat (cat.id)}
                <option value={cat.id}>{cat.label}</option>
              {/each}
            </select>
          </label>
          <label>
            <span>Mechanic</span>
            <select bind:value={newMechanic}>
              {#each MINIGAME_MECHANICS as m (m.id)}
                <option value={m.id}>{m.label}</option>
              {/each}
            </select>
          </label>
          <label>
            <span>Scene &amp; Pose</span>
            <select bind:value={newSceneId}>
              {#each MINIGAME_SCENE_PRESETS as sc (sc.id)}
                <option value={sc.id}>{sc.label}</option>
              {/each}
            </select>
          </label>
          <label>
            <span>Rounds</span>
            <select bind:value={newRounds}>
              {#each [2, 3, 4, 5, 6] as r (r)}
                <option value={r}>{r} rounds</option>
              {/each}
            </select>
          </label>
          <label class="mc-check">
            <input type="checkbox" bind:checked={newWithCompanion} />
            <span>Show companion NPC actor on stage</span>
          </label>
          <button type="submit" class="mc-submit" disabled={!newTitle.trim() || !newKeyword.trim()}>Save Custom Minigame</button>
        </form>
      {/if}
    </details>
  {/if}
</div>

<style>
  .mc-wrap {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    margin-top: 0.55rem;
    padding-top: 0.55rem;
    border-top: 1px solid var(--line);
  }
  .mc-head {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
  }
  .mc-head strong {
    font-size: var(--t-xs);
    color: var(--paper);
  }
  .mc-head small {
    font-size: 0.72rem;
    color: var(--muted);
  }
  .mc-list {
    display: grid;
    gap: 0.45rem;
    max-height: 22rem;
    overflow-y: auto;
    padding-right: 0.2rem;
  }
  .mc-item {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    padding: 0.48rem 0.6rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--raised);
  }
  .mc-item.customized {
    border-color: color-mix(in srgb, var(--sodium) 65%, var(--line));
  }
  .mc-item-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .mc-item-head strong {
    font-size: var(--t-xs);
    color: var(--paper);
    margin-right: 0.35rem;
  }
  .mc-cat {
    font-size: 0.68rem;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted);
  }
  .mc-head-actions {
    display: flex;
    gap: 0.3rem;
  }
  .mc-mini-btn {
    min-height: 1.6rem;
    padding: 0.1rem 0.45rem;
    border-radius: 6px;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--muted);
    font-size: 0.7rem;
    cursor: pointer;
  }
  .mc-mini-btn:hover {
    border-color: var(--sodium);
    color: var(--paper);
  }
  .mc-mini-btn.danger:hover {
    border-color: var(--bad);
    color: var(--bad);
  }
  .mc-controls {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(115px, 1fr));
    gap: 0.4rem;
  }
  .mc-controls label,
  .mc-form label:not(.mc-check) {
    display: flex;
    flex-direction: column;
    gap: 0.18rem;
    font-size: 0.7rem;
    color: var(--muted);
  }
  .mc-controls select,
  .mc-form input[type='text'],
  .mc-form select {
    min-height: 1.95rem;
    padding: 0.15rem 0.4rem;
    border-radius: 6px;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    font-size: var(--t-xs);
  }
  .mc-author {
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    padding: 0.45rem 0.6rem;
    background: var(--raised);
  }
  .mc-author summary {
    cursor: pointer;
    font-size: var(--t-xs);
    font-weight: 700;
    color: var(--sodium);
  }
  .mc-form {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
    gap: 0.5rem;
    margin-top: 0.55rem;
    align-items: end;
  }
  .mc-check {
    display: flex;
    flex-direction: row;
    align-items: center;
    gap: 0.45rem;
    font-size: 0.74rem;
    color: var(--paper);
  }
  .mc-check input {
    flex: none;
    min-width: 1.5rem;
    min-height: 1.5rem;
  }
  .mc-submit {
    min-height: 2.1rem;
    padding: 0.25rem 0.75rem;
    border-radius: 8px;
    border: 0;
    background: var(--sodium);
    color: #1c2029;
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
  }
  .mc-submit:disabled {
    opacity: 0.5;
  }
  .mc-msg {
    margin: 0.35rem 0 0;
    font-size: var(--t-xs);
    color: var(--good);
  }
</style>
