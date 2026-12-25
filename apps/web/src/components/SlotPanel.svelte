<script lang="ts">
  import { untrack } from 'svelte';
  import { deliverTableSpeech } from '../lib/table-speech';
  import { draftPresetReply, providerFor, resolveDialoguePresetsFor, rewriteInPlayerVoice, type ResolvedDialoguePreset } from '@lifesim/bundled';
  import { fmtDuration, type RenderedPanel } from '@lifesim/engine';
  import MatchRoom from './MatchRoom.svelte';
  import SceneFrame from './SceneFrame.svelte';
  import BoardChat from './BoardChat.svelte';
  import Solitaire from './Solitaire.svelte';
  import PokerTable from './PokerTable.svelte';
  import SkillProgress from './SkillProgress.svelte';
  import GameBoard from './GameBoard.svelte';
  import ActivityChoices from './ActivityChoices.svelte';
  import { previewAvatar } from '../lib/hosted-art';
  import { session } from '../lib/session.svelte';

  // Renders one mod panel (plain data blocks). Mods never ship markup (mods own their UI).
  // `keys`: number the panel's choices from this digit (a scene card: T-1801), as the keys that pick them.
  let {
    panel,
    heading = 'h3',
    keys,
    showTitle = true,
  }: { panel: RenderedPanel; showTitle?: boolean; heading?: 'h2' | 'h3'; keys?: number } = $props();
  /** Where each block's actions start in the panel's numbering. */
  const firstAction = $derived(
    panel.blocks.reduce<number[]>((out, b, i) => [...out, (out[i - 1] ?? 0) + (i ? actionsIn(panel.blocks[i - 1]!) : 0)], []),
  );
  function actionsIn(b: RenderedPanel['blocks'][number]): number {
    return b.type === 'actions' ? b.actions.length : 0;
  }
  const keyOf = (block: number, k: number) =>
    keys !== undefined && firstAction[block]! + k + keys <= 9 ? String(firstAction[block]! + k + keys) : undefined;

  const speech = $derived(panel.blocks.find((b) => b.type === 'boardChat')?.speech ?? panel.blocks.find((b) => b.type === 'lines' && b.beat));
  const pendingCue = $derived(speech?.type === 'lines' && !speech.beat?.ready ? speech.beat?.key : undefined);
  $effect(() => {
    const key = pendingCue,
      g = session.game;
    if (!key || !g) return;
    return untrack(() => (speech?.type === 'lines' ? deliverTableSpeech(g, speech) : undefined));
  });

  function follow(lines: HTMLElement) {
    let following = true;
    const onScroll = () => {
      following = lines.scrollHeight - lines.scrollTop - lines.clientHeight < 4;
    };
    const scroll = () => {
      if (following) lines.scrollTop = lines.scrollHeight;
    };
    const observer = new MutationObserver(scroll);
    observer.observe(lines, { childList: true, subtree: true, characterData: true });
    lines.addEventListener('scroll', onScroll);
    scroll();
    return {
      destroy() {
        observer.disconnect();
        lines.removeEventListener('scroll', onScroll);
      },
    };
  }

  // Typed lines, per input block.
  let drafts = $state<Record<string, string>>({});
  let activePresetId = $state<Record<string, string | null>>({});
  let voicingKey = $state<string | null>(null);
  /** The subject whose ways to bring it up are showing. */
  let openTopic = $state<string | null>(null);
  let voiceSeeds = $state<Record<string, string>>({});
  let voiceVariants = $state<Record<string, number>>({});
  let lastVoicedText = $state<Record<string, string>>({});
  let voiceNotice = $state<{ key: string; text: string } | null>(null);
  const busy = $derived.by(() => {
    session.version;
    return !!session.game?.pending;
  });
  const aiStatusState = $derived.by(() => {
    session.version;
    const p = session.game ? providerFor(session.game.content) : null;
    if (!p || !p.settings.enabled) return 'off';
    return p.status.state;
  });

  function presetsFor(npcId: string): ResolvedDialoguePreset[] {
    session.version;
    return session.game ? resolveDialoguePresetsFor(session.game, npcId) : [];
  }

  function selectPreset(key: string, presetId: string) {
    const next = activePresetId[key] === presetId ? null : presetId;
    activePresetId[key] = next;
    delete voiceSeeds[key];
    delete voiceVariants[key];
    delete lastVoicedText[key];
    if (voiceNotice?.key === key) voiceNotice = null;
  }

  async function draftWithCue(
    key: string,
    npcId: string,
    speakerName: string,
    presetId: string | null | undefined,
    cueOverride?: string,
    inputEl?: HTMLInputElement | null,
  ) {
    const g = session.game;
    if (!g || busy || voicingKey) return;
    const raw = cueOverride !== undefined ? cueOverride.trim() : (drafts[key] ?? '').trim();
    if (!presetId && !raw) return;
    // Preserve original seed if re-clicking ✨ Voice / ✨ Draft on an already-voiced result
    const seed = cueOverride === undefined && lastVoicedText[key] === raw && key in voiceSeeds ? voiceSeeds[key]! : raw;
    if (cueOverride !== undefined || lastVoicedText[key] !== raw || !(key in voiceSeeds)) {
      voiceSeeds[key] = raw;
      voiceVariants[key] = 0;
    }
    const variant = voiceVariants[key] ?? 0;
    voicingKey = key;
    voiceNotice = null;
    try {
      const res = presetId ? await draftPresetReply(g, npcId, presetId, seed, { variant }) : await rewriteInPlayerVoice(g, npcId, seed, { variant });
      if (res.text) {
        drafts[key] = res.text;
        lastVoicedText[key] = res.text;
        voiceVariants[key] = variant + 1;
        voiceNotice = {
          key,
          text:
            res.mode === 'ai'
              ? `Drafted via AI as ${speakerName} · click ✨ again for another take`
              : `Drafted in ${speakerName}'s voice · click ✨ again for another take`,
        };
      }
    } finally {
      voicingKey = null;
      inputEl?.focus();
    }
  }

  async function submit(e: SubmitEvent, key: string, voice?: { speakerName: string; styleLabel: string; npcId: string }) {
    e.preventDefault();
    let text = (drafts[key] ?? '').trim();
    const presetId = activePresetId[key] ?? null;
    if ((!text && !presetId) || busy || voicingKey) return;
    if (voice && session.autoVoicePlayerLines && session.game && lastVoicedText[key] !== text) {
      voicingKey = key;
      try {
        const res = presetId
          ? await draftPresetReply(session.game, voice.npcId, presetId, text)
          : await rewriteInPlayerVoice(session.game, voice.npcId, text);
        if (res.text) {
          text = res.text;
          drafts[key] = res.text;
        }
      } finally {
        voicingKey = null;
      }
    }
    if (!text) return;
    const r = await session.perform(key, text);
    if (r.ok && drafts[key]?.trim() === text) {
      drafts[key] = '';
      activePresetId[key] = null;
      delete lastVoicedText[key];
      delete voiceSeeds[key];
      delete voiceVariants[key];
      voiceNotice = null;
    }
  }
</script>

<section class="panel" data-panel={panel.id}>
  <!-- A panel that opens with a person block puts its title in it (T-1204). -->
  {#if panel.blocks[0]?.type === 'board' && panel.blocks[0].exit}
    {@const exit = panel.blocks[0].exit}
    {@const oppPic = panel.blocks[0].residentId && session.game ? previewAvatar(session.game, panel.blocks[0].residentId) : undefined}
    <header class="board-heading panel-controls">
      <div class="board-title-who">
        {#if oppPic}<img class="board-avatar" src={oppPic} alt="" />{/if}
        {#if showTitle && panel.title}<svelte:element this={heading} class="section-heading">{panel.title}</svelte:element>{/if}
      </div>
      <button disabled={!exit.enabled || busy} onclick={() => session.perform(exit.key)}>{exit.label}</button>
    </header>
  {:else if showTitle && panel.title && panel.blocks[0]?.type !== 'person'}
    <svelte:element this={heading} class={heading === 'h2' ? 'section-heading' : 'col-heading'}>{panel.title}</svelte:element>
  {/if}
  {#snippet block(b: RenderedPanel['blocks'][number], i: number)}
    {#if b.type === 'matchRoom'}<MatchRoom switchKey={b.switchKey} />
    {:else if b.type === 'solitaire'}<Solitaire board={b} />
    {:else if b.type === 'pokerTable'}<PokerTable table={b} />
    {:else if b.type === 'boardChat'}<BoardChat chat={b} />
    {:else if b.type === 'boardGuide'}
      {#if b.progress && b.progressHint}<SkillProgress progress={b.progress} hint={b.progressHint} />
      {:else if b.progress}<p class="text">{b.progress}</p>{/if}
      <details class="guide">
        <summary>How to play</summary>
        {#if b.seat}<p>{b.seat}</p>{/if}
        <p>{b.text}</p>
      </details>
    {:else if b.type === 'frame'}
      <SceneFrame frame={b} />
    {:else if b.type === 'board'}
      {#key b.control}<GameBoard board={b} />{/key}
    {:else if b.type === 'text'}
      <p class="text {b.tone ?? ''}">
        {#if b.strong}<strong>{b.text}</strong>{:else}{b.text}{/if}
      </p>
    {:else if b.type === 'rows'}
      <dl class="rows">
        {#each b.rows as r, j (j)}
          <div>
            <dt>{r.label}</dt>
            <dd class={r.tone ?? ''}>{r.value}</dd>
          </div>
        {/each}
      </dl>
    {:else if b.type === 'searchable'}
      {@const query = (drafts[i] ?? '').trim().toLowerCase()}
      {@const groups = b.groups
        .map((group) => ({ ...group, entries: group.entries.filter((entry) => (group.label + ' ' + entry).toLowerCase().includes(query)) }))
        .filter((group) => group.entries.length)}
      <label>{b.label} <input type="search" data-observe-text={b.label} bind:value={drafts[i]} /></label>
      {#each groups as group (group.label)}
        <h4>{group.label}</h4>
        <ul class="list">
          {#each group.entries as entry, j (j)}<li>{entry}</li>{/each}
        </ul>
      {:else}
        <p>{b.empty}</p>
      {/each}
    {:else if b.type === 'list'}
      <ul class="list">
        {#each b.items as it, j (j)}
          <li class={it.tone ?? ''}>
            {it.text}{#if it.note}&nbsp;<span class="muted">{it.note}</span>{/if}
          </li>
        {/each}
      </ul>
    {:else if b.type === 'meter'}
      {@const min = b.min ?? 0}
      <div class="meter {b.tone ?? ''}">
        <span class="mlabel">{b.label}</span>
        <span class="bar" role="meter" aria-valuemin={min} aria-valuemax={b.max} aria-valuenow={b.value} aria-label={b.label}>
          <span style:width="{(100 * (b.value - min)) / (b.max - min || 1)}%"></span>
        </span>
        <span class="num">{Math.round(b.value)}</span>
      </div>
    {:else if b.type === 'activities'}
      {#if b.disclosure}
        <details class="tool">
          <summary>{b.disclosure} <span>{b.choices.length}</span></summary>
          <ActivityChoices choices={b.choices} place={b.place} companion={b.companion} compact />
        </details>
      {:else}<ActivityChoices choices={b.choices} place={b.place} companion={b.companion} />{/if}
    {:else if b.type === 'actions'}
      {#snippet choices()}
        <div class="actions panel-controls">
          {#if b.label}<span class="alabel">{b.label}</span>{/if}
          {#snippet action(a: (typeof b.actions)[number], k: number)}
            <button
              class:offer={a.invited}
              disabled={!a.enabled || busy}
              title={a.reason}
              aria-keyshortcuts={keyOf(i, k)}
              onclick={() => session.perform(a.key, undefined, a.invited)}
            >
              {#if keyOf(i, k)}<span class="key" aria-hidden="true">{keyOf(i, k)}</span>{/if}
              {a.label}
              {#if a.minutes}<span class="time">{fmtDuration(a.minutes)}{a.timeNote ? ' ' + a.timeNote : ''}</span>{/if}
              <!-- Disabled options say why, on a phone too (no hover there). -->
              {#if !a.enabled && a.reason}<span class="why">{a.reason}</span>{/if}
            </button>
          {/snippet}
          {#each b.actions as a, k (a.key)}
            {#if !b.secondary?.includes(a.key)}{@render action(a, k)}{/if}
          {/each}
          {#if b.secondary?.length}
            <details>
              <summary>More replies</summary>
              <div class="actions panel-controls">
                {#each b.actions as a, k (a.key)}
                  {#if b.secondary.includes(a.key)}{@render action(a, k)}{/if}
                {/each}
              </div>
            </details>
          {/if}
        </div>
      {/snippet}
      {#if b.disclosure}<details class="tool"><summary>{b.disclosure}</summary>{@render choices()}</details>{:else}{@render choices()}{/if}
    {:else if b.type === 'topics'}
      <div class="topics" role="group" aria-label={b.label}>
        <span class="alabel">{b.label}</span>
        {#each b.topics as t (t.label)}
          <button
            type="button"
            class="topic-chip"
            aria-expanded={openTopic === t.label}
            onclick={() => (openTopic = openTopic === t.label ? null : t.label)}
          >
            {t.label}
          </button>
        {/each}
      </div>
      {@const ways = b.topics.find((t) => t.label === openTopic)}
      {#if ways}
        <div class="actions panel-controls" role="group" aria-label="Ways to bring up {ways.label}">
          {#each ways.actions as a (a.key)}
            <button disabled={!a.enabled || busy} title={a.reason} onclick={() => session.perform(a.key)}>{a.label}</button>
          {/each}
        </div>
      {/if}
    {:else if b.type === 'person'}
      {@const face =
        session.hidePictures || (session.game?.world.characters[b.who]?.age ?? 18) < 18
          ? undefined
          : (b.pic ?? (session.game && previewAvatar(session.game, b.who)))}
      <div class="person" data-speaker={b.who}>
        {#if face}<img class="face" src={face} alt="" />{:else}<span class="face" class:stranger={!b.initials} aria-hidden="true">
            {b.initials ?? ''}
          </span>{/if}
        <div class="about">
          <svelte:element this={heading} class="who-title">{(i === 0 && panel.title) || b.name}</svelte:element>
          {#if b.mood}<span class="mood">{b.mood}</span>{/if}
          {#if b.note}<span class="since">{b.note}</span>{/if}
        </div>
        {#if b.clock}<time class="clock" aria-label="Time {b.clock}">{b.clock}</time>{/if}
        {#if b.exit}
          {@const exit = b.exit}
          <button class="leave" disabled={!exit.enabled || busy} title={exit.reason} onclick={() => session.perform(exit.key)}>
            {exit.label}{#if exit.minutes}{' '}<small>{fmtDuration(exit.minutes)}</small>{/if}
          </button>
        {/if}
      </div>
    {:else if b.type === 'lines'}
      <ol class="lines" aria-live="polite" use:follow>
        {#each b.lines as l, j (j)}
          {#if !b.beat || b.beat.ready || l.me}
            <li class:me={l.me} class={l.tone ?? ''} title={l.source}>
              <span class="who">{l.speaker}</span>
              <span class="said">{l.text}</span>
              {#if l.note}<span class="note">{l.note}</span>{/if}
            </li>{/if}
        {/each}
        {#if panel.waiting}
          <li class="waiting" role="status"><span class="said">{panel.waiting}</span></li>
        {/if}
      </ol>
    {:else if b.type === 'input'}
      {@const presets = b.voice ? presetsFor(b.voice.npcId) : []}
      {@const activePreset = b.voice ? (presets.find((p) => p.id === activePresetId[b.key]) ?? null) : null}
      <div class="say-wrap">
        {#if b.voice && presets.length}
          <div class="intent-strip" role="toolbar" aria-label="Reply style presets">
            {#each presets as p (p.id)}
              <button
                type="button"
                class="intent-chip"
                class:active={activePreset?.id === p.id}
                aria-pressed={activePreset?.id === p.id}
                title={p.promptHint}
                onclick={() => selectPreset(b.key, p.id)}
              >
                <span aria-hidden="true">{p.icon}</span>
                <span>{p.label}</span>
              </button>
            {/each}
          </div>
        {/if}
        <form class="say" onsubmit={(e) => submit(e, b.key, b.voice)}>
          <label for="in-{panel.id}-{i}" class="visually-hidden">{b.label}</label>
          <input
            data-observe-text={b.label}
            id="in-{panel.id}-{i}"
            type="text"
            autocomplete="off"
            maxlength={b.maxLength}
            placeholder={activePreset
              ? activePreset.placeholder
              : b.voice
                ? `${b.placeholder ?? 'Type what you say…'} (or cue → ✨ Voice)`
                : b.placeholder}
            disabled={!b.enabled || voicingKey === b.key}
            title={b.reason}
            bind:value={drafts[b.key]}
            oninput={() => {
              delete voiceSeeds[b.key];
              delete voiceVariants[b.key];
              delete lastVoicedText[b.key];
              if (voiceNotice?.key === b.key) voiceNotice = null;
            }}
          />
          {#if b.voice}
            <button
              type="button"
              class="voice-btn"
              title={activePreset
                ? `Generate a "${activePreset.label}" line in ${b.voice.speakerName}'s voice`
                : `Convert draft into ${b.voice.speakerName}'s voice (${b.voice.styleLabel})`}
              aria-label={activePreset
                ? `Draft ${activePreset.label} in ${b.voice.speakerName}'s voice`
                : `Convert to ${b.voice.speakerName}'s AI voice`}
              disabled={!b.enabled || busy || voicingKey === b.key || (!activePreset && !(drafts[b.key] ?? '').trim())}
              onclick={(e) => {
                const inputEl = (e.currentTarget.form?.querySelector('input[type="text"]') as HTMLInputElement | null) ?? null;
                void draftWithCue(b.key, b.voice!.npcId, b.voice!.speakerName, activePreset?.id, undefined, inputEl);
              }}
            >
              {voicingKey === b.key ? (activePreset ? 'Drafting…' : 'Voicing…') : activePreset ? '✨ Draft' : '✨ Voice'}
            </button>
          {/if}
          <button
            type="submit"
            class="say-submit"
            aria-label={b.submit}
            title={b.voice ? 'Speaks in ~20s (advances 1 min every 3 lines)' : undefined}
            aria-describedby={b.minutes ? `time-${panel.id}-${i}` : undefined}
            disabled={!b.enabled || busy || voicingKey === b.key || !(drafts[b.key] ?? '').trim()}
          >
            {b.submit}{#if b.minutes}<span class="time" id="time-{panel.id}-{i}">{fmtDuration(b.minutes)}</span>{/if}
          </button>
        </form>
        {#if b.voice && activePreset}
          <div class="topic-strip">
            <span class="topic-mode-badge">
              {activePreset.icon}
              {activePreset.label}
              <button type="button" class="topic-clear" aria-label="Clear selected reply preset" onclick={() => (activePresetId[b.key] = null)}>
                ×
              </button>
            </span>
            {#each activePreset.topics as topic (topic)}
              <button
                type="button"
                class="topic-chip"
                disabled={busy || voicingKey === b.key}
                onclick={(e) => {
                  const inputEl = (e.currentTarget.closest('.say-wrap')?.querySelector('input[type="text"]') as HTMLInputElement | null) ?? null;
                  void draftWithCue(b.key, b.voice!.npcId, b.voice!.speakerName, activePreset.id, topic, inputEl);
                }}
              >
                {topic}
              </button>
            {/each}
            {#each activePreset.linkedActions as act (act.key)}
              <button
                type="button"
                class="topic-action-btn"
                disabled={busy}
                title="Do this activity together now"
                onclick={() => void session.perform(act.key)}
              >
                ⚡ {act.label}{#if act.minutes}
                  · {fmtDuration(act.minutes)}{/if}
              </button>
            {/each}
          </div>
        {/if}
        {#if b.voice}
          <div class="say-voice-bar">
            <div class="voice-controls-left">
              <button
                type="button"
                role="switch"
                aria-checked={session.autoVoicePlayerLines}
                class="auto-voice-toggle"
                class:on={session.autoVoicePlayerLines}
                onclick={() => session.setAutoVoicePlayerLines(!session.autoVoicePlayerLines)}
              >
                Auto-voice: {session.autoVoicePlayerLines ? 'On' : 'Off'}
              </button>
              <span class="ai-status-pill" class:live={aiStatusState === 'ok'}>
                {aiStatusState === 'ok' ? '● Live AI' : '○ Local voice'}
              </span>
            </div>
            <span class="voice-meta">
              {#if voiceNotice?.key === b.key}
                <strong>{voiceNotice.text}</strong>
              {:else if activePreset}
                Pick a topic above or click <strong>✨ Draft</strong> (cue optional)
              {:else}
                {b.voice.speakerName}'s voice: {b.voice.styleLabel} · ~20s / line
              {/if}
            </span>
          </div>
        {/if}
      </div>
    {/if}
  {/snippet}
  {#if panel.blocks[0]?.type === 'board' && panel.blocks[0].history}
    <div class="match-layout">
      <div class="playing-area">{@render block(panel.blocks[0], 0)}</div>
      <div class="table-controls">
        {#each panel.blocks.slice(1) as b, i (b.type)}
          {@render block(b, i + 1)}
        {/each}
      </div>
    </div>
  {:else if panel.blocks[0]?.type === 'person' && panel.blocks[1]?.type === 'lines'}
    {@render block(panel.blocks[0], 0)}
    {@render block(panel.blocks[1], 1)}
    {#each panel.blocks.slice(2) as b, i (i)}
      {#if b.type === 'input'}{@render block(b, i + 2)}{/if}
    {/each}
    <div class="replies">
      {#each panel.blocks.slice(2) as b, i (i)}
        {#if b.type !== 'input'}{@render block(b, i + 2)}{/if}
      {/each}
    </div>
  {:else}
    {#each panel.blocks as b, i (i)}{@render block(b, i)}{/each}
  {/if}
</section>

<style>
  /* A new heading after a list of rows starts something else. */
  .rows + .text:has(> strong) {
    margin-top: 0.9rem;
  }
  .leave {
    flex: none;
    display: flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.5rem 0.65rem;
    min-height: 2.75rem;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--raised);
    color: var(--paper);
  }
  .leave small,
  .tool summary span {
    color: var(--muted);
    font-size: var(--t-xs);
  }
  .tool {
    min-width: 0;
  }
  /* Closed controls must also disappear from layout-based focus and visibility checks. */
  .tool:not([open]) > :global(:not(summary)) {
    display: none;
  }
  .tool summary {
    color: var(--sodium);
  }
  .tool summary span {
    margin-inline-start: 0.2rem;
  }
  .replies {
    display: flex;
    flex-wrap: wrap;
    align-content: flex-start;
    gap: 0.2rem 0.9rem;
  }
  .replies > :not(.tool),
  .replies > .tool[open] {
    flex-basis: 100%;
  }
  .board-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.55rem;
    margin-bottom: 0.4rem;
  }
  .board-heading button {
    flex: none;
    min-height: 2.75rem;
  }
  .board-heading .section-heading {
    margin: 0;
  }
  .board-title-who {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    min-width: 0;
  }
  .board-avatar {
    width: 2.2rem;
    height: 2.2rem;
    border-radius: 50%;
    object-fit: cover;
    border: 1.5px solid var(--sodium);
    flex: none;
  }
  .table-controls {
    display: grid;
    align-content: start;
    gap: 0.45rem;
    min-width: 0;
  }
  .playing-area {
    min-width: 0;
  }
  .match-layout {
    display: grid;
    gap: 0.5rem;
  }
  .table-controls .lines {
    margin: 0;
  }
  .table-controls .lines:empty {
    display: none;
  }
  .table-controls .text {
    margin: 0;
    color: var(--muted);
  }
  .guide {
    font-size: var(--t-sm);
  }
  .guide summary {
    cursor: pointer;
    color: var(--sodium);
    padding: 0.5rem 0;
  }
  .guide p {
    margin: 0.15rem 0 0.5rem;
  }
  @media (max-height: 620px) and (orientation: portrait) {
    .playing-area :global(.board) {
      width: min(100%, max(12rem, 44dvh));
      margin-inline: auto;
    }
    .match-layout,
    .table-controls {
      gap: 0.25rem;
    }
  }
  @media (min-width: 780px), (orientation: landscape) and (min-width: 540px) and (max-height: 540px) {
    .match-layout {
      grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
      grid-template-rows: auto 1fr;
      align-items: start;
      gap: 0.35rem 1.25rem;
    }
    .playing-area {
      display: contents;
    }
    .playing-area :global(.board-position) {
      grid-column: 1;
      grid-row: 1 / 3;
      min-width: 0;
    }
    .playing-area :global(.board-tools),
    .table-controls {
      grid-column: 2;
      min-width: 0;
      border-inline-start: 1px solid var(--line);
      padding-inline-start: 0.9rem;
    }
    .playing-area :global(.board-tools) {
      grid-row: 1;
    }
    .table-controls {
      grid-row: 2;
    }
    .playing-area :global(.board) {
      width: min(100%, 28rem, max(12rem, calc(var(--visible-height, 100dvh) - 8.75rem)));
    }
  }
  @media (orientation: landscape) and (min-width: 540px) and (max-height: 540px) {
    .playing-area :global(.board) {
      width: min(100%, max(12rem, calc(var(--visible-height, 100dvh) - 6.6rem)));
    }
  }
  .person {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    margin: 0.2rem 0 0.9rem;
  }
  .person .face {
    width: 3rem;
    height: 3rem;
    border-radius: 50%;
    object-fit: cover;
    flex: none;
    display: grid;
    place-items: center;
    background: var(--paper);
    color: var(--asphalt);
    font-weight: 700;
  }
  .person .face.stranger {
    background: radial-gradient(circle at 50% 38%, #9aa3b2 0 22%, transparent 23%), radial-gradient(ellipse at 50% 100%, #9aa3b2 0 42%, #4a5263 43%);
  }
  .person .about {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    min-width: 0;
  }
  .person .who-title {
    margin: 0;
    font-size: var(--t-md);
    font-weight: 700;
  }
  .person .mood {
    font-family: var(--story);
  }
  .person .since {
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .person .clock {
    margin-left: auto;
    font-family: var(--story);
    font-variant-numeric: tabular-nums;
    font-size: 1.4rem;
    color: var(--sodium);
  }
  .panel {
    margin-bottom: 1.4rem;
  }
  .section-heading {
    font-size: var(--t-lg);
    margin-bottom: 0.5rem;
  }
  .text {
    margin: 0 0 0.35rem;
    font-size: var(--t-sm);
  }
  .muted {
    color: var(--muted);
  }
  .good {
    color: var(--good);
  }
  .warn {
    color: var(--warn);
  }
  .bad {
    color: var(--bad);
  }
  .rows {
    margin: 0;
    font-size: var(--t-sm);
    display: grid;
    gap: 0.2rem;
  }
  .rows div {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
  }
  .rows dt {
    color: var(--muted);
  }
  .rows dd {
    margin: 0;
  }
  .list {
    list-style: none;
    margin: 0;
    padding: 0;
    font-size: var(--t-sm);
    display: grid;
    gap: 0.2rem;
  }
  .meter {
    display: grid;
    grid-template-columns: 4.6rem 1fr 2rem;
    align-items: center;
    gap: 0.5rem;
    font-size: var(--t-sm);
    margin-bottom: 0.35rem;
  }
  .bar {
    height: 0.5rem;
    background: var(--line);
    border-radius: 99px;
    overflow: hidden;
  }
  .bar span {
    display: block;
    height: 100%;
    background: var(--good);
  }
  .meter.warn .bar span {
    background: var(--warn);
  }
  .meter.bad .bar span {
    background: var(--bad);
  }
  .num {
    color: var(--muted);
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .alabel {
    flex-basis: 100%;
    font-size: var(--t-xs);
    color: var(--faint);
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }
  .lines {
    list-style: none;
    margin: 0 0 1rem;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }
  .lines li {
    max-width: 85%;
    align-self: flex-start;
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    padding: 0.45rem 0.75rem;
  }
  .lines li.me {
    align-self: flex-end;
    background: var(--sodium-dim);
    border-color: transparent;
  }
  .lines .who {
    display: block;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .lines .said {
    font-family: var(--story);
    font-size: var(--t-md);
    line-height: 1.45;
  }
  .lines .note {
    display: block;
    font-size: var(--t-xs);
    color: var(--faint);
  }
  .lines .waiting {
    background: none;
    border-style: dashed;
    color: var(--muted);
  }
  .topics {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    margin: 0.4rem 0;
  }
  .topic-chip[aria-expanded='true'] {
    border-color: var(--sodium);
    color: var(--sodium);
  }
  .say-wrap {
    flex: none;
    margin: 0.45rem 0 0.55rem;
  }
  .intent-strip {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    padding-bottom: 0.4rem;
  }
  .intent-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    flex: none;
    min-height: 24px;
    padding: 0.16rem 0.55rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--muted);
    font-size: var(--t-xs);
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
  }
  .intent-chip:hover {
    border-color: var(--sodium);
    color: var(--paper);
  }
  .intent-chip.active {
    border-color: rgba(56, 189, 248, 0.75);
    background: rgba(56, 189, 248, 0.18);
    color: #e0f2fe;
  }
  .topic-strip {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.3rem;
    margin-top: 0.35rem;
  }
  .topic-mode-badge {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    padding: 0.12rem 0.45rem;
    border-radius: 999px;
    background: color-mix(in srgb, var(--info) 14%, transparent);
    border: 1px solid color-mix(in srgb, var(--info) 40%, transparent);
    color: var(--info);
    font-size: var(--t-xs);
    font-weight: 700;
  }
  .topic-clear {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 24px;
    min-height: 24px;
    border: 0;
    background: transparent;
    color: inherit;
    cursor: pointer;
    font-size: 0.9rem;
    padding: 0;
  }
  .topic-chip {
    min-height: 24px;
    padding: 0.15rem 0.55rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: rgba(255, 255, 255, 0.04);
    color: var(--paper);
    font-size: var(--t-xs);
    cursor: pointer;
  }
  .topic-chip:hover:not(:disabled) {
    border-color: var(--info);
    background: color-mix(in srgb, var(--info) 16%, transparent);
  }
  .topic-action-btn {
    min-height: 24px;
    padding: 0.15rem 0.55rem;
    border-radius: 999px;
    border: 1px solid color-mix(in srgb, var(--sodium) 55%, transparent);
    background: var(--sodium-dim);
    color: var(--sodium);
    font-size: var(--t-xs);
    font-weight: 600;
    cursor: pointer;
  }
  .say {
    display: flex;
    gap: 0.35rem;
    margin: 0;
  }
  .say input {
    flex: 1;
    min-width: 0;
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    padding: 0.45rem 0.6rem;
    color: var(--paper);
    font-size: var(--t-md);
  }
  .say button.say-submit {
    display: inline-flex;
    gap: 0.35rem;
    align-items: center;
    background: var(--sodium);
    color: var(--asphalt);
    border: 0;
    border-radius: var(--r-sm);
    padding: 0.4rem 0.85rem;
    font-weight: 600;
    white-space: nowrap;
  }
  .say button.voice-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    background: color-mix(in srgb, var(--info) 14%, transparent);
    color: var(--info);
    border: 1px solid color-mix(in srgb, var(--info) 40%, transparent);
    border-radius: var(--r-sm);
    padding: 0.4rem 0.65rem;
    font-size: var(--t-xs);
    font-weight: 700;
    white-space: nowrap;
  }
  .say button.voice-btn:hover:not(:disabled) {
    border-color: var(--info);
    background: color-mix(in srgb, var(--info) 22%, transparent);
  }
  .say button .time {
    font-size: var(--t-xs);
    font-weight: 400;
  }
  .say button:disabled {
    opacity: 0.5;
  }
  .say-voice-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
    margin-top: 0.3rem;
  }
  .voice-controls-left {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }
  .ai-status-pill {
    display: inline-flex;
    align-items: center;
    min-height: 24px;
    padding: 0.1rem 0.5rem;
    border-radius: 999px;
    font-size: var(--t-xs);
    font-weight: 600;
    color: var(--muted);
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid var(--line);
  }
  .ai-status-pill.live {
    color: var(--good);
    border-color: color-mix(in srgb, var(--good) 48%, transparent);
    background: color-mix(in srgb, var(--good) 14%, transparent);
  }
  .auto-voice-toggle {
    display: inline-flex;
    align-items: center;
    min-height: 24px;
    padding: 0.12rem 0.55rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--muted);
    font-size: var(--t-xs);
    font-weight: 600;
    cursor: pointer;
  }
  .auto-voice-toggle.on {
    border-color: var(--info);
    background: color-mix(in srgb, var(--info) 16%, transparent);
    color: var(--paper);
  }
  .voice-meta {
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .voice-meta strong {
    color: var(--info);
  }
  @media (max-height: 360px) {
    .intent-strip,
    .topic-strip,
    .say-voice-bar {
      display: none;
    }
  }
  .actions button.offer {
    border-color: var(--sodium);
    color: var(--sodium);
  }
  .actions button:disabled:has(.why) {
    opacity: 0.75;
  }
  .actions .key {
    display: inline-block;
    min-width: 1.2rem;
    margin-right: 0.35rem;
    padding: 0 0.3rem;
    border: 1px solid var(--line);
    border-bottom-width: 2px;
    border-radius: 5px;
    font-size: var(--t-xs);
    font-weight: 700;
    color: var(--muted);
    text-align: center;
  }
  .actions .time {
    margin-left: 0.4rem;
    font-size: var(--t-xs);
    color: var(--muted);
    white-space: nowrap;
  }
  .why {
    display: block;
    font-size: var(--t-xs);
    color: var(--muted);
  }
</style>
