<script lang="ts">
  import type { Component } from 'svelte';
  import { money } from '@lifesim/engine';
  import {
    BUILTIN_CAST_STYLES,
    bringNpcHere,
    characterDesignsOf,
    chibiPresetsOf,
    mpPolicyOf,
    resolveDistrictTradition,
    sandboxRulesOf,
    scaleTraditionsOf,
    setDistrictTradition,
    setMpPolicy,
    setSandboxRules,
    setWorldCastStyle,
    snapshotCharacterCard,
    summonPassportVisitor,
    worldCastStyleOf,
    type MpPolicyMode,
  } from '@lifesim/bundled';
  import { passports } from '../lib/passports.svelte';
  import { session } from '../lib/session.svelte';
  import { downloadJson } from '../lib/studio/download';

  let settleLocally = $state(false);
  let notice = $state('');
  let noticeTone = $state<'ok' | 'err'>('ok');
  let selectedNpc = $state('');
  let importInput = $state<HTMLInputElement>();
  let studioWho = $state<string | null>(null);
  let LookStudioComp = $state<Component<{ onClose: () => void; who?: string }> | null>(null);

  $effect(() => {
    if (studioWho && !LookStudioComp) {
      import('./LookStudioModal.svelte').then((m) => (LookStudioComp = m.default));
    }
  });

  const v = $derived.by(() => {
    session.version;
    const g = session.game!;
    const place = g.world.places[g.player.location];
    const districtId = place?.district;
    const district = districtId ? g.world.districts[districtId] : undefined;
    const npcs = Object.values(g.world.characters)
      .filter((c) => !c.isPlayer && c.id !== g.player.id)
      .sort((a, b) => a.name.localeCompare(b.name));
    return {
      sandbox: !!g.player.flags.sandbox,
      showCheats: !!g.player.flags.sandbox || session.debugMode,
      rules: sandboxRulesOf(g),
      policy: mpPolicyOf(g.world),
      placeName: place?.name ?? g.player.location,
      districtId,
      districtName: district?.name ?? districtId ?? 'Here',
      districtTradition: districtId ? resolveDistrictTradition(g, districtId).id : 'standard',
      traditions: scaleTraditionsOf(g.content),
      castStyle: worldCastStyleOf(g),
      chibiPresets: chibiPresetsOf(g.content).filter((p) => p.id !== 'rounded' && p.id !== 'compact'),
      designPresets: characterDesignsOf(g.content),
      npcs,
    };
  });

  const castLabel = (id: string) => {
    switch (id) {
      case 'match-art':
        return 'Follow art style';
      case 'regular':
        return 'Regular proportions';
      case 'chibi-rounded':
        return 'Chibi · Rounded';
      case 'chibi-compact':
        return 'Chibi · Compact';
      default:
        return id;
    }
  };

  function say(msg: string, tone: 'ok' | 'err' = 'ok') {
    notice = msg;
    noticeTone = tone;
  }

  function saveCurrentPlayer() {
    const g = session.game!;
    const res = passports.save(snapshotCharacterCard(g, g.player.id, { includeWriting: true }));
    say(res.note ?? `Saved “${res.entry.card.player.name}” to your OC Passports.`);
  }

  async function importFile(file: File) {
    const res = passports.importJson(await file.text());
    if (!res.ok) {
      say(res.error, 'err');
      return;
    }
    say(res.note ?? `Imported OC Passport “${res.entry.card.player.name}”.`);
  }

  function summon(entryId: string) {
    const found = passports.entries.find((e) => e.id === entryId);
    if (!found) return;
    session.mutate((g) => {
      const res = summonPassportVisitor(g, found.card, { settleLocally, introduce: true });
      if (res.ok) {
        say(settleLocally ? `${res.name} settled in at ${v.placeName}!` : `${res.name} arrived at ${v.placeName} as an interdimensional visitor!`);
      } else {
        say(res.error, 'err');
      }
    });
  }

  function exportPassport(entryId: string, name: string) {
    const raw = passports.exportJson(entryId);
    if (!raw) return;
    downloadJson(`${name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'passport'}.json`, raw);
  }

  function summonExistingNpc() {
    const id = selectedNpc || v.npcs[0]?.id;
    if (!id) return;
    session.mutate((g) => {
      if (bringNpcHere(g, id)) {
        say(`Brought ${g.world.characters[id]?.name ?? id} to ${v.placeName}.`);
      }
    });
  }

  function openNpcStudio() {
    const id = selectedNpc || v.npcs[0]?.id;
    if (!id) return;
    studioWho = id;
  }

  function toggleFreezeNeeds(checked: boolean) {
    session.mutate((g) => setSandboxRules(g, { freezeNeeds: checked }));
    say(checked ? 'Needs paused across this save.' : 'Needs resume draining normally.');
  }

  function toggleFreeShopping(checked: boolean) {
    session.mutate((g) => setSandboxRules(g, { freeShopping: checked }));
    say(checked ? 'Shops and deliveries are now free.' : 'Normal shop prices restored.');
  }

  function toggleFreeEdit(checked: boolean) {
    session.mutate((g) => setSandboxRules(g, { freeEdit: checked }));
    say(checked ? 'Free-edit enabled (no guards or fines).' : 'Standard edit guards and fines restored.');
  }

  function changeEditPolicy(mode: MpPolicyMode) {
    session.mutate((g) => setMpPolicy(g, { mode, actorId: g.player.id }));
    const label = mode === 'free-edit' ? 'Free Edit' : mode === 'coop-shared' ? 'Co-op Shared Plots' : 'Law & Plot Default';
    say(`World edit policy set to ${label}.`);
  }

  function toggleSandbox() {
    const next = !v.sandbox;
    session.mutate((g) => g.setFlag(g.player.id, 'sandbox', next));
    say(next ? 'Sandbox mode enabled on this save.' : 'Sandbox mode disabled on this save.');
  }

  function addCash(amount: number) {
    session.mutate((g) => g.addStats(g.player.id, { money: amount }));
    say(`Added ${money(amount)}.`);
  }

  function restoreNeeds() {
    session.mutate((g) => {
      const updates: Record<string, number> = {};
      for (const s of g.content.stats.all()) {
        if (s.kind === 'need') updates[s.id] = s.max ?? 100;
      }
      g.setStats(g.player.id, updates);
    });
    say('All needs restored to 100%.');
  }

  function skip(minutes: number, label: string) {
    session.mutate((g) => g.advance(minutes));
    say(`Advanced time by ${label}.`);
  }
</script>

<section class="rp-panel" data-testid="passport-panel" aria-label="OC Passports and Roleplay Sandbox">
  <div class="rp-block">
    <div class="rp-head">
      <div>
        <h4>OC Passports &amp; Interdimensional Visitors</h4>
        <small>Bring saved characters into any game pack — with their own species, stature, figure, and art style.</small>
      </div>
      <div class="rp-btns">
        <button type="button" onclick={saveCurrentPlayer}>Save current character</button>
        <button type="button" onclick={() => importInput?.click()}>Import JSON</button>
        <input
          bind:this={importInput}
          class="visually-hidden"
          type="file"
          tabindex="-1"
          aria-label="Import OC Passport JSON"
          accept="application/json"
          onchange={(e) => {
            const f = e.currentTarget.files?.[0];
            if (f) void importFile(f);
            e.currentTarget.value = '';
          }}
        />
      </div>
    </div>

    {#if !session.shared}
      <label class="rp-check">
        <input type="checkbox" bind:checked={settleLocally} />
        <span>Settle summoned OCs as local residents (otherwise arrive as visiting travelers)</span>
      </label>
    {/if}

    {#if passports.entries.length === 0}
      <p class="muted rp-empty">
        No saved OC Passports yet. Click <strong>Save current character</strong> or save from the Character Wizard / Look Studio.
      </p>
    {:else}
      <ul class="rp-list">
        {#each passports.entries as oc (oc.id)}
          {@const p = oc.card.player}
          {@const species = p.visualLook?.speciesModel && p.visualLook.speciesModel !== 'human' ? p.visualLook.speciesModel : 'human'}
          <li class="rp-item">
            <div class="rp-meta">
              <strong>{p.name}</strong>
              <span class="rp-tag">{species}</span>
              {#if p.scaleTradition}<span class="rp-tag">{p.scaleTradition}</span>{/if}
              {#if p.heightScale && Math.abs(p.heightScale - 1) >= 0.02}<span class="rp-tag">{p.heightScale.toFixed(2)}×</span>{/if}
              {#if p.characterStyle?.figure}<span class="rp-tag">{p.characterStyle.figure}</span>{/if}
              {#if p.characterStyle?.artStyle}<span class="rp-tag accent">{p.characterStyle.artStyle}</span>{/if}
            </div>
            <div class="rp-btns">
              {#if !session.shared}
                <button type="button" class="primary" data-testid="summon-passport-{p.name}" onclick={() => summon(oc.id)}> Summon Here </button>
              {/if}
              <button type="button" onclick={() => exportPassport(oc.id, p.name)}>JSON</button>
              <button type="button" onclick={() => passports.remove(oc.id)}>Remove</button>
            </div>
          </li>
        {/each}
      </ul>
    {/if}
  </div>

  {#if !session.shared}
    <div class="rp-block">
      <h4>Quick Cast &amp; Scene Setup</h4>
      <div class="rp-grid">
        <label>
          <span>Universe cast style</span>
          <select value={v.castStyle} onchange={(e) => session.mutate((g) => setWorldCastStyle(g, e.currentTarget.value))}>
            {#each BUILTIN_CAST_STYLES as id (id)}
              <option value={id}>{castLabel(id)}</option>
            {/each}
            {#each v.chibiPresets as cp (cp.id)}<option value={cp.id}>{cp.label}</option>{/each}
            {#each v.designPresets as dp (dp.id)}<option value={dp.id}>{dp.label} (design)</option>{/each}
          </select>
        </label>
        {#if v.districtId}
          <label>
            <span>Architecture scale in {v.districtName}</span>
            <select
              value={v.districtTradition}
              onchange={(e) => {
                const tid = e.currentTarget.value;
                session.mutate((g) => setDistrictTradition(g, v.districtId!, tid));
                say(`Updated ${v.districtName} architecture tradition to ${tid}.`);
              }}
            >
              {#each v.traditions as tr (tr.id)}
                <option value={tr.id}>{tr.label}</option>
              {/each}
            </select>
          </label>
        {/if}
      </div>
      {#if v.npcs.length}
        <div class="rp-npc-row">
          <select aria-label="Choose NPC" value={selectedNpc || v.npcs[0]?.id} onchange={(e) => (selectedNpc = e.currentTarget.value)}>
            {#each v.npcs as npc (npc.id)}
              <option value={npc.id}>{npc.name}</option>
            {/each}
          </select>
          <button type="button" onclick={summonExistingNpc}>Bring Here</button>
          <button type="button" onclick={openNpcStudio}>Customize Look</button>
        </div>
      {/if}
    </div>
  {/if}

  <div class="rp-block">
    <div class="rp-head">
      <div>
        <h4>Sandbox Roleplay Rules</h4>
        <small>Toggle anytime for cozy or freeform roleplay.</small>
      </div>
      <button type="button" class:on={v.sandbox} onclick={toggleSandbox}>
        {v.sandbox ? 'Sandbox: On' : 'Enable Sandbox'}
      </button>
    </div>

    {#if v.showCheats}
      <div class="rp-checks">
        <label class="rp-check">
          <input
            type="checkbox"
            checked={v.rules.freezeNeeds}
            data-testid="sandbox-freeze-needs"
            onchange={(e) => toggleFreezeNeeds(e.currentTarget.checked)}
          />
          <span>Freeze needs (no hunger, energy, hygiene, fun, or social drain)</span>
        </label>
        <label class="rp-check">
          <input
            type="checkbox"
            checked={v.rules.freeShopping}
            data-testid="sandbox-free-shopping"
            onchange={(e) => toggleFreeShopping(e.currentTarget.checked)}
          />
          <span>Free shopping &amp; deliveries</span>
        </label>
        <label class="rp-check">
          <input
            type="checkbox"
            checked={v.rules.freeEdit}
            data-testid="sandbox-free-edit"
            onchange={(e) => toggleFreeEdit(e.currentTarget.checked)}
          />
          <span>Free-edit terrain &amp; structures (no guards or fines)</span>
        </label>
      </div>
      <div class="rp-field" style="margin-top:0.5rem;">
        <label class="rp-label" for="mp-policy-select">World Edit Policy</label>
        <select
          id="mp-policy-select"
          data-testid="mp-policy-select"
          value={v.policy.mode}
          onchange={(e) => changeEditPolicy(e.currentTarget.value as MpPolicyMode)}
        >
          <option value="law-plot">Law &amp; Plot Default</option>
          <option value="coop-shared">Co-op Shared Plots</option>
          <option value="free-edit">Free Edit</option>
        </select>
      </div>
      <div class="rp-btns">
        <button type="button" onclick={restoreNeeds}>Restore needs</button>
        <button type="button" onclick={() => addCash(500)}>+{money(500)}</button>
        <button type="button" onclick={() => addCash(5000)}>+{money(5000)}</button>
        <button type="button" onclick={() => skip(60, '1 hour')}>+1h</button>
        <button type="button" onclick={() => skip(1440, '1 day')}>+1 day</button>
      </div>
    {/if}
  </div>

  {#if notice}<p class="rp-notice {noticeTone}" role="status">{notice}</p>{/if}
</section>

{#if studioWho && LookStudioComp}
  <LookStudioComp who={studioWho} onClose={() => (studioWho = null)} />
{/if}

<style>
  .rp-panel {
    display: grid;
    gap: 0.9rem;
    min-width: 0;
  }
  .rp-block {
    display: grid;
    gap: 0.55rem;
    padding-top: 0.6rem;
    border-top: 1px solid var(--k-line, var(--line));
  }
  .rp-block:first-child {
    border-top: 0;
    padding-top: 0;
  }
  .rp-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0.5rem;
  }
  .rp-block h4 {
    margin: 0;
    font-size: var(--t-sm);
  }
  .rp-head small {
    color: var(--muted);
    font-size: var(--t-xs);
  }
  .rp-btns {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    align-items: center;
  }
  .rp-btns button,
  .rp-npc-row button,
  .rp-head button {
    padding: 0.28rem 0.65rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-xs);
    font-weight: 650;
    cursor: pointer;
  }
  .rp-btns button.primary,
  .rp-head button.on {
    background: var(--sodium);
    color: #1c2029;
    border-color: var(--sodium);
  }
  .rp-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.4rem;
  }
  .rp-item {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.45rem;
    padding: 0.45rem 0.6rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--sunken);
  }
  .rp-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.3rem;
    font-size: var(--t-xs);
  }
  .rp-tag {
    padding: 0.1rem 0.4rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    color: var(--muted);
    font-size: 0.7rem;
  }
  .rp-tag.accent {
    color: var(--sodium);
    border-color: var(--sodium);
  }
  .rp-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
    gap: 0.5rem;
  }
  .rp-grid label {
    display: grid;
    gap: 0.25rem;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .rp-grid select,
  .rp-npc-row select {
    background: var(--sunken);
    color: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    padding: 0.35rem 0.5rem;
    font-size: var(--t-xs);
  }
  .rp-npc-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    align-items: center;
  }
  .rp-checks {
    display: grid;
    gap: 0.35rem;
  }
  .rp-check {
    display: flex;
    gap: 0.5rem;
    align-items: center;
    font-size: var(--t-xs);
    color: var(--paper);
  }
  .rp-check input[type='checkbox'] {
    min-width: 24px;
    min-height: 24px;
    flex: 0 0 24px;
    margin: 0;
  }
  .rp-empty {
    margin: 0;
    font-size: var(--t-xs);
  }
  .rp-notice {
    margin: 0;
    font-size: var(--t-xs);
    color: var(--sodium);
  }
  .rp-notice.err {
    color: var(--bad, #f07b7b);
  }
</style>
