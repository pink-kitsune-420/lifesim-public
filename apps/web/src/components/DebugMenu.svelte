<script lang="ts">
  import { dayOf, fmtClock, money, type WebSiteDef } from '@lifesim/engine';
  import {
    allWebsitesOf,
    draftSiteArticle,
    draftWebsite,
    providerFor,
    publishGeneratedSite,
    publishSiteArticle,
    worldRulesOf,
  } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import { perfProfiler } from '../lib/perf-profiler';

  let customCash = $state(1000);
  let cheatNotice = $state('');
  let perfSnap = $state(perfProfiler.snapshot());
  $effect(() => perfProfiler.subscribe(() => (perfSnap = perfProfiler.snapshot())));

  // Manual Website Builder (bypasses WorldRulesDef for debugging/modding).
  let sitePrompt = $state('');
  let siteBusy = $state(false);
  let siteDraft = $state<WebSiteDef | null>(null);
  let siteNotice = $state('');
  let articleSiteDomain = $state('');
  let articleTopic = $state('');
  let articleBusy = $state(false);

  const v = $derived.by(() => {
    session.version;
    const g = session.game!;
    const me = g.player;
    const rules = worldRulesOf(g);
    const customSites = allWebsitesOf(g).filter((s) => s.generated);
    return {
      cash: g.stat(me.id, 'money'),
      sandbox: !!me.flags.sandbox,
      day: dayOf(g.world.time) + 1,
      clock: fmtClock(g.world.time),
      hasAI: !!providerFor(g.content),
      rules,
      customSites,
    };
  });

  function addCash(amount: number) {
    const clean = Math.round(amount * 100) / 100;
    if (!Number.isFinite(clean) || clean === 0) return;
    session.mutate((g) => g.addStats(g.player.id, { money: clean }));
    cheatNotice = `Added ${money(clean)} to Checking.`;
  }

  function restoreNeeds() {
    session.mutate((g) => {
      const updates: Record<string, number> = {};
      for (const s of g.content.stats.all()) {
        if (s.kind === 'need') updates[s.id] = s.max ?? 100;
      }
      g.setStats(g.player.id, updates);
    });
    cheatNotice = 'Restored all needs to 100%.';
  }

  function clearNegativeStates() {
    let removed = 0;
    session.mutate((g) => {
      const me = g.player;
      for (const [cid, until] of Object.entries(me.conditions)) {
        if (until <= g.world.time) continue;
        const def = g.content.conditions.get(cid);
        if (!def || def.tone === 'bad') {
          g.removeCondition(me.id, cid);
          removed++;
        }
      }
    });
    cheatNotice = removed ? `Cleared ${removed} negative state${removed === 1 ? '' : 's'}.` : 'No active negative states to clear.';
  }

  function skipTime(minutes: number, label: string) {
    session.mutate((g) => g.advance(minutes));
    cheatNotice = `Advanced time by ${label}.`;
  }

  function toggleSandbox() {
    const next = !v.sandbox;
    session.mutate((g) => g.setFlag(g.player.id, 'sandbox', next));
    cheatNotice = next ? 'Sandbox mode enabled on this save.' : 'Sandbox mode disabled on this save.';
  }

  async function draftManualSite(e: SubmitEvent) {
    e.preventDefault();
    if (!sitePrompt.trim() || siteBusy) return;
    siteBusy = true;
    siteNotice = '';
    try {
      const res = await draftWebsite(session.game!, sitePrompt);
      siteDraft = res.site;
      siteNotice = res.note;
    } finally {
      siteBusy = false;
    }
  }

  function publishManualSite() {
    if (!siteDraft) return;
    const site = $state.snapshot(siteDraft);
    session.mutate((g) => publishGeneratedSite(g, site));
    siteNotice = `Published ${site.domain} directly to your Browser bookmarks.`;
    siteDraft = null;
    sitePrompt = '';
  }

  async function appendManualArticle(e: SubmitEvent) {
    e.preventDefault();
    const targetDomain = articleSiteDomain || v.customSites[0]?.domain;
    const target = v.customSites.find((s) => s.domain === targetDomain);
    if (!target || articleBusy) return;
    articleBusy = true;
    try {
      const res = await draftSiteArticle(session.game!, target, articleTopic);
      const article = $state.snapshot(res.article);
      session.mutate((g) => publishSiteArticle(g, target.domain, article));
      siteNotice = `Published “${article.title}” on ${target.domain}.`;
      articleTopic = '';
    } finally {
      articleBusy = false;
    }
  }
</script>

<div class="debug-wrap">
  <p class="lead">
    Developer, sandbox, and creator tools. World rules active: <strong>{v.rules.worldName}</strong> ({v.rules.era}, suffix
    <code>{v.rules.domainSuffix}</code>).
  </p>

  <section class="panel" aria-label="Quick Cheats">
    <div class="panel-head">
      <h3>Quick Cheats</h3>
      <small>
        Day {v.day} · {v.clock} · Checking <strong>{money(v.cash)}</strong>
        {#if v.sandbox}· <span class="badge">Sandbox</span>{/if}
      </small>
    </div>

    <div class="btn-row">
      <button type="button" onclick={() => addCash(500)}>+{money(500)}</button>
      <button type="button" onclick={() => addCash(5000)}>+{money(5000)}</button>
      <button type="button" onclick={restoreNeeds}>Restore all needs</button>
      <button type="button" onclick={clearNegativeStates}>Clear negative states</button>
      <button type="button" onclick={() => skipTime(60, '1 hour')}>Advance +1h</button>
      <button type="button" onclick={() => skipTime(24 * 60, '1 day')}>Advance +1 day</button>
      <button type="button" class:on={v.sandbox} onclick={toggleSandbox}>
        {v.sandbox ? 'Disable Sandbox on save' : 'Enable Sandbox on save'}
      </button>
      <button type="button" onclick={(e) => ui.openPause('pictures', e.currentTarget)}>Game Asset Generator ›</button>
      <button type="button" onclick={(e) => ui.openHub('settings', 'settings', e.currentTarget)}>OC Passports &amp; Sandbox Rules ›</button>
    </div>

    <form
      class="inline-form"
      onsubmit={(e) => {
        e.preventDefault();
        addCash(customCash);
      }}
    >
      <label class="inline-lbl">
        <span>Custom cash amount</span>
        <input type="number" step="50" bind:value={customCash} />
      </label>
      <button type="submit">Add cash</button>
    </form>

    {#if cheatNotice}<p class="status" role="status">{cheatNotice}</p>{/if}
  </section>

  <section class="panel" aria-label="Performance and Cycle Profiler">
    <div class="panel-head">
      <h3>Performance &amp; Cycle Profiler</h3>
      <small>Toggle the live FPS sparkline, subsystem cycle breakdown, and culling/cache stats (hotkey: F3).</small>
    </div>
    <div class="btn-row">
      <button type="button" class="primary" onclick={() => perfProfiler.toggle()}>
        {perfSnap.enabled ? 'Hide Live Profiler (F3)' : 'Show Live Profiler (F3)'}
      </button>
      <button type="button" onclick={() => perfProfiler.startTrace(5000)}>Record 5s Trace</button>
      <button
        type="button"
        onclick={async () => {
          try {
            await navigator.clipboard.writeText(perfProfiler.exportReportJson());
            cheatNotice = 'Copied profiler JSON report to clipboard.';
          } catch {
            cheatNotice = 'Trace available via window.lifesim.perf.exportReportJson().';
          }
        }}
      >
        Copy Trace JSON
      </button>
    </div>
    {#if perfSnap.enabled}
      <p class="status" role="status">
        {perfSnap.mode.toUpperCase()} · {Math.round(perfSnap.fps)} FPS · avg {perfSnap.avgMs.toFixed(1)} ms · p95 {perfSnap.p95Ms.toFixed(1)} ms · peak
        {perfSnap.peakMs.toFixed(1)} ms
        {#if perfSnap.phases.length}
          · top: {perfSnap.phases
            .slice(0, 3)
            .map((p) => `${p.phase} ${p.avgMs.toFixed(2)}ms`)
            .join(', ')}
        {/if}
      </p>
    {/if}
  </section>

  <section class="panel" aria-label="Live World Forge">
    <div class="panel-head">
      <h3>World &amp; Content Studio</h3>
      <small>Expand your live save or author portable JSON packs in one unified studio.</small>
    </div>
    <div class="btn-row">
      <button type="button" class="primary" onclick={(e) => ui.openPause('studio', e.currentTarget)}>
        Open World &amp; Content Studio (Live Save) ›
      </button>
    </div>
  </section>

  <section class="panel" aria-label="Manual Website Builder">
    <div class="panel-head">
      <h3>Manual Website Builder</h3>
      <small>Bypasses normal {v.rules.worldName} world-rule filters for testing &amp; modding.</small>
    </div>
    <form class="inline-form" onsubmit={draftManualSite}>
      <input
        type="text"
        aria-label="Manual website domain or topic"
        bind:value={sitePrompt}
        placeholder="e.g. secret-club.local, custom test blog…"
        maxlength="140"
      />
      <button type="submit" class="primary" disabled={siteBusy || !sitePrompt.trim()}>
        {siteBusy ? 'Drafting…' : v.hasAI ? 'Draft site (AI)' : 'Draft site'}
      </button>
    </form>
    {#if siteNotice}<p class="status" role="status">{siteNotice}</p>{/if}
    {#if siteDraft}
      <div class="preview">
        <div class="grid2">
          <label><span>Title</span><input type="text" bind:value={siteDraft.title} /></label>
          <label><span>Domain</span><input type="text" bind:value={siteDraft.domain} /></label>
          <label class="wide"><span>Tagline</span><input type="text" bind:value={siteDraft.tagline} /></label>
        </div>
        <div class="btn-row">
          <button type="button" class="primary" onclick={publishManualSite}>Publish &amp; Bookmark</button>
          <button type="button" onclick={() => (siteDraft = null)}>Discard</button>
        </div>
      </div>
    {/if}

    {#if v.customSites.length}
      <form class="inline-form" onsubmit={appendManualArticle}>
        <select aria-label="Target custom website" bind:value={articleSiteDomain}>
          {#each v.customSites as s (s.id)}
            <option value={s.domain}>{s.domain}</option>
          {/each}
        </select>
        <input type="text" aria-label="Article topic" bind:value={articleTopic} placeholder="Optional article topic…" maxlength="100" />
        <button type="submit" disabled={articleBusy}>{articleBusy ? 'Writing…' : 'Append article'}</button>
      </form>
    {/if}
  </section>
</div>

<style>
  .debug-wrap {
    display: grid;
    gap: 1rem;
    min-width: 0;
  }
  .lead {
    margin: 0;
    color: var(--muted);
    font-size: var(--t-sm);
  }
  .panel {
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    padding: 0.85rem 1rem;
    display: grid;
    gap: 0.65rem;
    min-width: 0;
  }
  .panel-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .panel h3 {
    margin: 0;
    font-size: var(--t-base);
  }
  .panel small {
    color: var(--muted);
    font-size: var(--t-xs);
  }
  .badge {
    display: inline-block;
    padding: 0.08rem 0.45rem;
    border-radius: 999px;
    background: var(--sodium);
    color: #1c2029;
    font-weight: 700;
  }
  .btn-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .btn-row button,
  .inline-form button {
    min-height: 2.2rem;
    padding: 0.3rem 0.7rem;
    border-radius: var(--r-sm);
    background: var(--sunken);
    border: 1px solid var(--line);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-xs);
    font-weight: 650;
    cursor: pointer;
  }
  .btn-row button:hover,
  .inline-form button:hover {
    border-color: var(--sodium);
  }
  .btn-row button.on,
  button.primary {
    background: var(--sodium);
    color: #1c2029;
    border-color: var(--sodium);
    font-weight: 700;
  }
  .inline-form {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
    align-items: flex-end;
  }
  .inline-lbl {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .inline-form input,
  .inline-form select,
  .grid2 input {
    min-height: 2.2rem;
    padding: 0.25rem 0.55rem;
    border-radius: var(--r-sm);
    background: var(--sunken);
    border: 1px solid var(--line);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-sm);
    min-width: 0;
  }
  .inline-form > input {
    flex: 1 1 12rem;
  }
  .preview {
    display: grid;
    gap: 0.55rem;
    padding-top: 0.5rem;
    border-top: 1px solid var(--line);
  }
  .grid2 {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 11rem), 1fr));
    gap: 0.45rem;
  }
  .grid2 label {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .grid2 .wide {
    grid-column: 1 / -1;
  }
  .status {
    margin: 0;
    padding: 0.4rem 0.65rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--good);
    color: var(--good);
    font-size: var(--t-xs);
  }
  @media (max-width: 640px) {
    .grid2 {
      grid-template-columns: 1fr;
    }
    .status {
      overflow-wrap: anywhere;
    }
  }
  @media (max-height: 460px) {
    .grid2 {
      gap: 0.45rem;
    }
  }
  @media (pointer: coarse) {
    button,
    select,
    input {
      min-height: var(--touch-min, 44px);
    }
  }
</style>
