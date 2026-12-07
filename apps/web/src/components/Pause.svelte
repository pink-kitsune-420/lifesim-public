<script lang="ts">
  import { cycleDialogTab } from '../lib/dialog-tab';
  import { onMount, tick } from 'svelte';
  import { fmtClock, money, SLOTS, WEEKDAYS, weekdayOf, type PauseSection } from '@lifesim/engine';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import { ICONS, LOOK_ICONS, pauseNotes } from '../lib/pause';
  import GameMenu from './GameMenu.svelte';
  import PageJumps from './PageJumps.svelte';
  import Pictures from './Pictures.svelte';
  import Journal from './Journal.svelte';
  import People from './People.svelte';
  import SlotPanel from './SlotPanel.svelte';
  import You from './You.svelte';

  // Adaptive Life Hub: responsive split-pane hub on desktop (keeping setting colors, font, and names)
  // and full-screen Phone/Satchel/Menu with quick section switching on mobile.
  const v = $derived.by(() => {
    session.version;
    const g = session.game!;
    const me = g.player.id;
    const { look } = g.look();
    const sections = g.hubSections();
    const slot = (s: string) => g.panels(s, { viewer: me });
    return {
      look,
      sections,
      notes: pauseNotes(g),
      clock: `${fmtClock(g.world.time)} · ${WEEKDAYS[weekdayOf(g.world.time)]}`,
      money: money(g.stat(me, 'money')),
      goals: slot(SLOTS.goals),
      moneyPanels: slot(SLOTS.money),
      jobs: slot(SLOTS.jobs),
      messages: slot(SLOTS.phone),
      slot,
    };
  });

  const at = $derived(ui.pause ?? 'home');
  const activeSection = $derived(v.sections.find((s) => s.id === at));
  const here = $derived(at === 'pictures' ? { id: 'pictures', label: 'Pictures', summary: 'Generated art and backdrops' } : activeSection);
  const up = $derived(at === 'pictures' ? 'settings' : 'home');
  const style = $derived(
    v.look.colors
      ? `--k-bg:${v.look.colors.bg};--k-ink:${v.look.colors.ink};--k-muted:${v.look.colors.muted};--k-tile:${v.look.colors.tile};--k-line:${v.look.colors.line};--k-accent:${v.look.colors.accent}`
      : '',
  );

  const iconFor = (icon: string) => ICONS[icon as PauseSection] ?? LOOK_ICONS[icon] ?? LOOK_ICONS.menu;

  let modal: HTMLDialogElement;
  let screen: HTMLElement;
  let heading: HTMLElement;
  let previous = '';
  const returns = new Map<string, { entry: string; scroll: number }>();

  onMount(() => {
    const dialog = modal;
    dialog.showModal();
    return () => dialog.close();
  });

  $effect.pre(() => {
    const page = at;
    const active = document.activeElement;
    if (previous && active instanceof HTMLElement && active.dataset.pauseEntry) {
      returns.set(previous, { entry: active.dataset.pauseEntry, scroll: screen?.scrollTop ?? 0 });
    }
    previous = page;
    const back = returns.get(page);
    returns.delete(page);
    tick().then(() => {
      if (ui.pause !== page || !screen) return;
      const target = back && screen.querySelector<HTMLElement>(`[data-pause-entry="${CSS.escape(back.entry)}"]`);
      screen.scrollTop = back?.scroll ?? 0;
      (target || heading)?.focus({ preventScroll: true });
    });
  });

  $effect(() => {
    if (at === 'home') session.seeNotes(v.notes.map((n) => n.key));
  });

  function goSection(id: string, from?: HTMLElement) {
    if (id === at) return;
    ui.openPause(id, from);
  }
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key !== 'Escape' || !ui.pause || ui.pop) return;
    e.preventDefault();
    ui.back();
  }}
/>

<dialog
  use:cycleDialogTab
  bind:this={modal}
  class="pause {v.look.frame ?? 'plain'}"
  class:serif={v.look.font === 'serif'}
  {style}
  oncancel={(e) => {
    e.preventDefault();
    ui.back();
  }}
  aria-modal="true"
  aria-label="{v.look.title}, paused"
>
  <div class="hub">
    <!-- Persistent left sidebar on desktop -->
    <aside class="hub-rail" aria-label="{v.look.title} navigation">
      <div class="rail-brand">
        <div class="brand-row">
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d={LOOK_ICONS[v.look.icon] ?? LOOK_ICONS.menu} />
          </svg>
          <strong>{v.look.title}</strong>
        </div>
        <div class="brand-meta">
          <span>{v.clock}</span>
          <span class="money">{v.money}</span>
        </div>
      </div>

      <nav class="rail-nav" aria-label="{v.look.title} sections">
        <button
          type="button"
          class="rail-item"
          aria-current={at === 'home' ? 'page' : undefined}
          data-rail-section="home"
          data-pause-entry="rail-home"
          onclick={(e) => goSection('home', e.currentTarget)}
        >
          <span class="rail-text">
            <strong>Overview</strong>
            {#if v.notes.length}<small>{v.notes.length} {v.notes.length === 1 ? 'update' : 'updates'}</small>{/if}
          </span>
        </button>
        {#each v.sections as s (s.id)}
          <button
            type="button"
            class="rail-item"
            aria-current={at === s.id || (at === 'pictures' && s.id === 'settings') ? 'page' : undefined}
            data-rail-section={s.id}
            data-pause-entry={'rail-' + s.id}
            onclick={(e) => goSection(s.id, e.currentTarget)}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d={iconFor(s.icon)} />
            </svg>
            <span class="rail-text">
              <strong>{s.label}</strong>
              {#if s.summary}<small>{s.summary}</small>{/if}
            </span>
          </button>
        {/each}
      </nav>
    </aside>

    <!-- Main content pane -->
    <div class="screen" bind:this={screen}>
      <div class="head">
        {#if at !== 'home'}
          <button
            class="back"
            aria-label="Back to {ui.planningFromAct
              ? 'All actions'
              : up === 'home'
                ? v.look.title
                : (v.sections.find((s) => s.id === up)?.label ?? up)}"
            onclick={() => ui.back()}
          >
            ‹
          </button>
        {/if}
        <div class="page-title">
          <h2 bind:this={heading} tabindex="-1">{at === 'home' ? v.look.title : (here?.label ?? '')}</h2>
          {#if at === 'home'}<span class="time">{v.clock} · {v.money}</span>{/if}
        </div>
        <button class="world" aria-label="Back to the world" onclick={() => ui.closePause()}>
          <span class="full-label">Back to the world</span><span class="short-label">World</span>
        </button>
      </div>

      <!-- Mobile quick section switcher inside sub-pages -->
      {#if at !== 'home'}
        <nav class="mobile-tabs" aria-label="Switch section">
          {#each v.sections as s (s.id)}
            <button
              type="button"
              aria-current={at === s.id || (at === 'pictures' && s.id === 'settings') ? 'page' : undefined}
              onclick={(e) => goSection(s.id, e.currentTarget)}
            >
              {s.label}
            </button>
          {/each}
        </nav>
      {/if}

      {#if at === 'home'}
        {#if v.notes.length}
          <section class="notes-box">
            <h3 class="notes-title">What’s new</h3>
            <ul class="notes" aria-label="What's new">
              {#each v.notes as n (n.key)}
                <li>
                  {#if n.opens}
                    <button class="note" data-pause-entry={'note-' + n.key} onclick={(e) => ui.openPause(n.opens!, e.currentTarget)}>
                      <strong>{n.title}</strong>{#if n.text}<span>{n.text}</span>{/if}
                    </button>
                  {:else}
                    <div class="note">
                      <strong>{n.title}</strong>{#if n.text}<span>{n.text}</span>{/if}
                    </div>
                  {/if}
                </li>
              {/each}
            </ul>
          </section>
        {/if}

        <nav class="apps" aria-label="{v.look.title} sections">
          {#each v.sections as s, idx (s.id)}
            <button
              class="app"
              class:span-full={idx === v.sections.length - 1 && v.sections.length % 2 === 1}
              aria-label={s.label}
              aria-describedby={s.summary ? 'pause-detail-' + s.id : undefined}
              data-section={s.id}
              data-pause-entry={s.id}
              onclick={(e) => ui.openPause(s.id, e.currentTarget)}
            >
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d={iconFor(s.icon)} />
              </svg>
              <span class="tile-label">
                {s.label}{#if s.summary}<small id={'pause-detail-' + s.id}>{s.summary}</small>{/if}
              </span>
            </button>
          {/each}
        </nav>
      {:else if at === 'me'}
        <section class="you" aria-label="You"><You /></section>
      {:else if at === 'goals'}
        {#each v.goals as p (p.id)}<div class="block"><SlotPanel panel={p} heading="h3" /></div>{/each}
        {#if !v.goals.length}<p class="empty">No goals to set in this world.</p>{/if}
      {:else if at === 'people'}
        <PageJumps
          label="Contacts sections"
          items={[
            ...(v.messages.length ? [{ id: 'phone-messages', label: 'Messages and feed' }] : []),
            { id: 'phone-people', label: 'People you know' },
          ]}
        />
        {#if v.messages.length}
          <div id="phone-messages" tabindex="-1" aria-label="Messages and feed">
            {#each v.messages as p (p.id)}<div class="block"><SlotPanel panel={p} heading="h3" /></div>{/each}
          </div>
        {/if}
        <People />
      {:else if at === 'journal'}
        <Journal />
      {:else if at === 'money'}
        <PageJumps label="Money sections" items={v.moneyPanels.filter((p) => p.title).map((p) => ({ id: 'money-' + p.id, label: p.title! }))} />
        <div class="block total"><span>Balance</span><strong>{v.money}</strong></div>
        {#each v.moneyPanels as p (p.id)}<div class="block" id={'money-' + p.id} tabindex="-1"><SlotPanel panel={p} heading="h3" /></div>{/each}
      {:else if at === 'jobs'}
        {#each v.jobs as p (p.id)}<div class="block"><SlotPanel panel={p} heading="h3" /></div>{/each}
        {#if !v.jobs.length}<p class="empty">No work in this world.</p>{/if}
      {:else if at === 'pictures'}
        <Pictures />
      {:else if at === 'settings'}
        <GameMenu />
      {:else if activeSection?.slot}
        {@const customPanels = v.slot(activeSection.slot)}
        {#each customPanels as p (p.id)}<div class="block"><SlotPanel panel={p} heading="h3" /></div>{/each}
        {#if !customPanels.length}<p class="empty">Nothing to show here yet.</p>{/if}
      {:else}
        <GameMenu />
      {/if}
    </div>
  </div>
</dialog>

<style>
  .screen :global([tabindex='-1']) {
    scroll-margin-block-start: 4.5rem;
  }
  .pause {
    --k-bg: var(--asphalt);
    --k-ink: var(--paper);
    --k-muted: var(--muted);
    --k-tile: var(--raised);
    --k-line: var(--line);
    --k-accent: var(--sodium);
    border: 0;
    padding: 0;
    margin: 0;
    width: 100%;
    max-width: none;
    height: 100dvh;
    max-height: none;
    position: fixed;
    inset: 0;
    z-index: 40;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgb(12 14 18 / 0.72);
  }
  .hub {
    display: grid;
    grid-template-columns: 15.5rem minmax(0, 1fr);
    width: min(64rem, 94vw);
    height: min(48rem, 90dvh);
    background: var(--k-bg);
    color: var(--k-ink);
    border: 1px solid var(--k-line);
    border-radius: 16px;
    overflow: hidden;
    box-shadow: 0 24px 64px rgb(0 0 0 / 0.55);
  }
  .satchel .hub {
    border: 3px solid #7a5236;
  }
  .hub-rail {
    display: flex;
    flex-direction: column;
    background: color-mix(in srgb, var(--k-bg) 82%, #000);
    border-right: 1px solid var(--k-line);
    min-height: 0;
    overflow-y: auto;
  }
  .rail-brand {
    padding: 1rem 1rem 0.75rem;
    border-bottom: 1px solid var(--k-line);
    display: grid;
    gap: 0.3rem;
  }
  .brand-row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: var(--t-md);
  }
  .brand-meta {
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
    font-size: var(--t-xs);
    color: var(--k-muted);
    font-variant-numeric: tabular-nums;
  }
  .brand-meta .money {
    color: var(--k-ink);
    font-weight: 700;
  }
  .rail-nav {
    display: grid;
    gap: 0.2rem;
    padding: 0.6rem;
  }
  .rail-item {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    text-align: left;
    padding: 0.5rem 0.65rem;
    min-height: 2.6rem;
    border: 1px solid transparent;
    border-radius: 10px;
    background: transparent;
    color: var(--k-ink);
  }
  .rail-item:hover {
    background: var(--k-tile);
    border-color: var(--k-line);
  }
  .rail-item[aria-current='page'] {
    background: var(--k-tile);
    border-color: var(--k-accent);
  }
  .rail-item svg {
    flex: none;
    color: var(--k-muted);
  }
  .rail-item[aria-current='page'] svg {
    color: var(--k-accent);
  }
  .rail-text {
    display: grid;
    min-width: 0;
  }
  .rail-text strong {
    font-size: var(--t-sm);
    line-height: 1.2;
  }
  .rail-text small {
    font-size: 0.75rem;
    color: var(--k-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .screen {
    height: 100%;
    overflow-y: auto;
    padding: 1rem 1.4rem 1.6rem;
    background: var(--k-bg);
    color: var(--k-ink);
  }
  .serif .head h2,
  .serif .app span,
  .serif .brand-row strong {
    font-family: var(--story);
  }
  .head {
    position: sticky;
    top: 0;
    z-index: 2;
    background: var(--k-bg);
    padding-block: 0.35rem 0.65rem;
    border-bottom: 1px solid var(--k-line);
    display: flex;
    align-items: center;
    gap: 0.6rem;
    margin-bottom: 1rem;
  }
  .mobile-tabs {
    display: none;
  }
  .short-label {
    display: none;
  }
  .page-title {
    flex: 1;
    min-width: 0;
  }
  h2 {
    font-size: 1.25rem;
  }
  .time {
    color: var(--k-muted);
    font-size: var(--t-xs);
  }
  .back,
  .world {
    flex: none;
    font-weight: 700;
    color: var(--k-ink);
    background: var(--k-tile);
    border: 1px solid var(--k-line);
    border-radius: 10px;
    min-height: 2.4rem;
    min-width: 2.4rem;
    padding: 0 0.8rem;
  }
  .back {
    font-size: 1.4rem;
    padding: 0;
  }
  .world:hover,
  .back:hover {
    border-color: var(--k-accent);
  }
  .notes-box {
    margin-bottom: 1rem;
  }
  .notes-title {
    font-size: var(--t-xs);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--k-muted);
    margin: 0 0 0.45rem;
  }
  .notes {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.45rem;
  }
  .note {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    text-align: left;
    padding: 0.65rem 0.85rem;
    border-radius: 10px;
    background: var(--k-tile);
    border: 1px solid var(--k-line);
    border-left: 3px solid var(--k-accent);
    color: var(--k-ink);
  }
  button.note:hover {
    border-color: var(--k-accent);
  }
  .note span {
    font-size: var(--t-sm);
    color: var(--k-muted);
  }
  .apps {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.6rem;
  }
  .app {
    min-height: 3.6rem;
    padding: 0.7rem 0.85rem;
    text-align: left;
    display: flex;
    align-items: center;
    gap: 0.7rem;
    color: var(--k-ink);
    background: var(--k-tile);
    border: 1px solid var(--k-line);
    border-radius: 12px;
    font-weight: 700;
    font-size: var(--t-sm);
  }
  .app.span-full {
    grid-column: 1 / -1;
  }
  .tile-label {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .tile-label small {
    display: block;
    margin-top: 0.15rem;
    color: var(--k-muted);
    font: 400 var(--t-xs)/1.3 var(--ui, sans-serif);
  }
  .app svg {
    flex: none;
    color: var(--k-accent);
  }
  .app:hover {
    border-color: var(--k-accent);
  }
  .block {
    margin-bottom: 1rem;
    padding-bottom: 0.75rem;
    border-bottom: 1px solid var(--k-line);
  }
  .total {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    font-size: var(--t-lg);
  }
  .empty {
    color: var(--k-muted);
  }
  .screen :global(.people),
  .screen :global(.journal),
  .screen :global(.menu) {
    padding: 0;
    overflow: visible;
  }

  @media (max-width: 860px) {
    .pause {
      background: var(--k-bg);
    }
    .hub {
      grid-template-columns: 1fr;
      width: 100%;
      height: 100%;
      border: 0;
      border-radius: 0;
      box-shadow: none;
    }
    .hub-rail {
      display: none;
    }
    .screen {
      padding: calc(0.6rem + env(safe-area-inset-top)) 0.95rem calc(1.5rem + env(safe-area-inset-bottom));
    }
    .mobile-tabs {
      display: flex;
      gap: 0.35rem;
      overflow-x: auto;
      padding-bottom: 0.65rem;
      margin-bottom: 0.75rem;
      border-bottom: 1px solid var(--k-line);
    }
    .mobile-tabs button {
      flex: none;
      min-height: 2.2rem;
      padding: 0.25rem 0.7rem;
      border: 1px solid var(--k-line);
      border-radius: 99px;
      background: var(--k-tile);
      color: var(--k-ink);
      font-size: var(--t-xs);
      font-weight: 700;
    }
    .mobile-tabs button[aria-current='page'] {
      border-color: var(--k-accent);
      color: var(--k-accent);
    }
  }
  @media (min-width: 600px) and (max-width: 860px) {
    .apps {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
    .app.span-full {
      grid-column: auto;
    }
  }
  @media (max-height: 480px) {
    .tile-label small {
      display: none;
    }
    .head {
      margin-bottom: 0.5rem;
      padding-block: 0.2rem 0.4rem;
    }
    .notes-box {
      margin-bottom: 0.5rem;
    }
    .app {
      min-height: 2.75rem;
      padding: 0.45rem 0.65rem;
    }
  }
  @media (max-width: 420px) {
    .full-label {
      display: none;
    }
    .short-label {
      display: inline;
    }
  }
</style>
