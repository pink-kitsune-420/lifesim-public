<script lang="ts">
  import { careForNpc, npcWellbeingView, snapshotCharacterCard, type NpcCareActionId } from '@lifesim/bundled';
  import type { Component } from 'svelte';
  import { passports } from '../lib/passports.svelte';
  import { previewAvatar } from '../lib/hosted-art';
  import { SLOTS } from '@lifesim/engine';
  import type { ActionView } from '../lib/shortcuts';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import { doing, initials, personLines } from '../lib/view';
  import PersonActions from './PersonActions.svelte';
  import Pop from './Pop.svelte';
  import SlotPanel from './SlotPanel.svelte';

  let { id, view }: { id: string; view: ActionView } = $props();
  let careNote = $state('');
  let passportNote = $state('');
  let studioOpen = $state(false);
  let LookStudioComp = $state<Component<{ onClose: () => void; who?: string }> | null>(null);
  $effect(() => {
    if (studioOpen && !LookStudioComp) {
      import('./LookStudioModal.svelte').then((m) => (LookStudioComp = m.default));
    }
  });
  function saveNpcPassport() {
    const g = session.game;
    if (!g) return;
    const res = passports.save(snapshotCharacterCard(g, id, { includeWriting: true }));
    passportNote = res.note ?? `Saved “${res.entry.card.player.name}” to OC Passports.`;
  }

  const v = $derived.by(() => {
    session.version;
    const g = session.game!;
    const me = g.player.id;
    const c = g.world.characters[id];
    if (!c || c.location !== g.player.location) return null;
    const known = !!g.rel(me, id).flags.knowsName;
    const name = g.displayName(me, id);
    const person = view.people.find((p) => p.who === id);
    const wellbeing = npcWellbeingView(g, id);
    return {
      known,
      title: known ? name : name.charAt(0).toUpperCase() + name.slice(1),
      pic: previewAvatar(g, id),
      initials: known ? initials(name) : '',
      sub: [doing(g, id) ?? `Here at ${g.place(c.location).name}`, ...personLines(g, id), known ? '' : "You haven't met."]
        .filter(Boolean)
        .join(' · '),
      person,
      wellbeing,
      panels: known ? g.panels(SLOTS.person, { viewer: me, subject: id }) : [],
    };
  });

  function runCare(action: NpcCareActionId) {
    session.mutate((g) => {
      careNote = careForNpc(g, id, action).message;
    });
  }

  $effect(() => {
    if (!v) ui.close();
  });
</script>

{#if v}
  <Pop title={v.title} sub={v.sub}>
    {#snippet head()}
      {#if v.pic}<img class="face" src={v.pic} alt="" />{:else}<span class="face" class:known={v.known} aria-hidden="true">{v.initials}</span>{/if}
    {/snippet}
    {#if v.person}<PersonActions person={v.person} />{/if}

    {#if v.wellbeing.enabled}
      <section class="wb-card" aria-label="Wellbeing and caregiving">
        <div class="wb-top">
          <span class="wb-kicker">Wellbeing &amp; Care · {v.wellbeing.pronounDisplay}</span>
          {#if v.wellbeing.identityLabel}
            <span class="wb-badge">{v.wellbeing.identityLabel}</span>
          {:else if v.wellbeing.inspectorMode}
            <span class="wb-badge">Inspector</span>
          {:else if v.wellbeing.trustTier === 'trusted'}
            <span class="wb-badge">Trusted</span>
          {/if}
        </div>
        <p class="wb-clues">Notice: {v.wellbeing.clues.join(' · ')}.</p>

        {#if v.wellbeing.sharedDetails.length > 0}
          <ul class="wb-details">
            {#each v.wellbeing.sharedDetails as d (d)}
              <li>{d}</li>
            {/each}
          </ul>
        {/if}

        {#if v.wellbeing.inspectorMode && v.wellbeing.overview}
          <div class="wb-vitals">
            <span>Temp {v.wellbeing.overview.state.coreTempC.toFixed(1)}°C</span>
            <span>Electrolytes {Math.round(v.wellbeing.overview.state.electrolytes)}%</span>
            <span>Sleep {v.wellbeing.overview.state.lastSleepQuality}%</span>
            <span>Build: {v.wellbeing.archetype}</span>
          </div>
          {#if v.wellbeing.topMuscles.length}
            <div class="wb-muscles">
              {#each v.wellbeing.topMuscles as m (m.id)}
                <span>{m.label} {m.level}</span>
              {/each}
            </div>
          {/if}
        {/if}

        {#if careNote}
          <p class="wb-note" role="status">{careNote}</p>
        {/if}

        {#if v.wellbeing.careOptions.length > 0}
          <div class="wb-actions">
            {#each v.wellbeing.careOptions as opt (opt.id)}
              <button type="button" class="wb-btn" disabled={!opt.available} title={opt.note} onclick={() => runCare(opt.id)}>
                {opt.label}
              </button>
            {/each}
          </div>
        {/if}
      </section>
    {/if}

    {#if !session.shared}
      <div class="npc-passport-row">
        <button type="button" class="wb-btn" onclick={() => (studioOpen = true)}>Customize Look</button>
        <button type="button" class="wb-btn" onclick={saveNpcPassport}>Save as Passport</button>
      </div>
      {#if passportNote}<p class="wb-note" role="status">{passportNote}</p>{/if}
    {/if}

    {#if v.panels.length}
      <details class="more">
        <summary>More about {v.title.split(' ')[0]}</summary>
        {#each v.panels as p (p.id)}<SlotPanel panel={p} />{/each}
      </details>
    {/if}
  </Pop>
  {#if studioOpen && LookStudioComp}
    <LookStudioComp who={id} onClose={() => (studioOpen = false)} />
  {/if}
{/if}

<style>
  .face {
    flex: none;
    width: 3rem;
    height: 3rem;
    border-radius: 50%;
    object-fit: cover;
    display: grid;
    place-items: center;
    font-weight: 700;
    color: var(--asphalt);
    background-color: #4a5263;
    background-image:
      radial-gradient(circle at 50% 38%, #9aa3b2 0 22%, transparent 23%), radial-gradient(ellipse at 50% 100%, #9aa3b2 0 42%, transparent 43%);
  }
  .face.known {
    background: var(--paper);
  }
  .wb-card {
    margin-top: 0.75rem;
    padding: 0.55rem 0.7rem;
    border-radius: 10px;
    border: 1px solid var(--line);
    background: var(--sunken);
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }
  .wb-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
  }
  .wb-kicker {
    font-size: 0.68rem;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
  }
  .wb-badge {
    font-size: 0.66rem;
    font-weight: 700;
    padding: 0.08rem 0.42rem;
    border-radius: 999px;
    background: color-mix(in srgb, var(--sodium) 18%, transparent);
    color: var(--sodium);
  }
  .wb-clues {
    margin: 0;
    font-size: var(--t-xs);
    color: var(--paper);
  }
  .wb-details {
    margin: 0;
    padding-left: 1rem;
    font-size: 0.74rem;
    color: var(--muted);
    display: grid;
    gap: 0.14rem;
  }
  .wb-vitals,
  .wb-muscles {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
    font-size: 0.7rem;
    color: var(--muted);
  }
  .wb-vitals span,
  .wb-muscles span {
    padding: 0.12rem 0.45rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--raised);
  }
  .wb-note {
    margin: 0;
    font-size: 0.74rem;
    color: var(--good, #86efac);
  }
  .wb-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    margin-top: 0.1rem;
  }
  .wb-btn {
    min-height: 30px;
    padding: 0.24rem 0.58rem;
    border-radius: 8px;
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    font-size: 0.74rem;
    font-weight: 650;
    cursor: pointer;
  }
  .wb-btn:hover:enabled {
    border-color: var(--sodium);
  }
  .wb-btn:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .npc-passport-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    margin-top: 0.65rem;
  }
  .more {
    margin-top: 0.9rem;
    font-size: var(--t-sm);
  }
  .more summary {
    cursor: pointer;
    color: var(--muted);
    margin-bottom: 0.5rem;
  }
</style>
