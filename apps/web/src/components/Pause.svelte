<script lang="ts">
  import { cycleDialogTab } from '../lib/dialog-tab';
  import { onMount, tick } from 'svelte';
  import { fmtClock, money, SLOTS, WEEKDAYS, weekdayOf } from '@lifesim/engine';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import { ICONS, pauseNotes } from '../lib/pause';
  import GameMenu from './GameMenu.svelte';
  import PageJumps from './PageJumps.svelte';
  import Pictures from './Pictures.svelte';
  import Journal from './Journal.svelte';
  import People from './People.svelte';
  import SlotPanel from './SlotPanel.svelte';
  import You from './You.svelte';

  // The pause screen (T-1406): everything that isn't the scene, in seven sections filled by mods through slots. Its
  // look and the sections' names come from the setting (a phone in Linden City, a satchel in a period setting).
  const v = $derived.by(() => {
    session.version;
    const g = session.game!;
    const me = g.player.id;
    const { look, sections } = g.look();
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
    };
  });

  const sectionDetails: Record<string, string> = {
    me: 'Needs, skills and belongings',
    goals: 'Choose and track goals',
    people: 'People and messages',
    journal: 'Memories and diary',
    money: 'Balance and bills',
    jobs: 'Work and openings',
    settings: 'Saves, display and mods',
  };
  const at = $derived(ui.pause ?? 'home');
  /** Pictures is a page of Settings (T-1504): back goes to Settings. */
  const here = $derived(at === 'pictures' ? { id: 'pictures', label: 'Pictures' } : v.sections.find((s) => s.id === at));
  const up = $derived(at === 'pictures' ? 'settings' : 'home');
  const style = $derived(
    v.look.colors
      ? `--k-bg:${v.look.colors.bg};--k-ink:${v.look.colors.ink};--k-muted:${v.look.colors.muted};--k-tile:${v.look.colors.tile};--k-line:${v.look.colors.line};--k-accent:${v.look.colors.accent}`
      : '',
  );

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

  // Remember the exact tile or notification that opened the next page, including its scroll position.
  $effect.pre(() => {
    const page = at;
    const active = document.activeElement;
    if (previous && active instanceof HTMLElement && active.dataset.pauseEntry) {
      returns.set(previous, { entry: active.dataset.pauseEntry, scroll: screen.scrollTop });
    }
    previous = page;
    const back = returns.get(page);
    returns.delete(page);
    tick().then(() => {
      if (ui.pause !== page) return;
      const target = back && screen.querySelector<HTMLElement>(`[data-pause-entry="${CSS.escape(back.entry)}"]`);
      screen.scrollTop = back?.scroll ?? 0;
      (target || heading).focus({ preventScroll: true });
    });
  });

  // Opening the first page counts its notes as seen (the badge on the button).
  $effect(() => {
    if (at === 'home') session.seeNotes(v.notes.map((n) => n.key));
  });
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
  class:settings={at === 'settings' || at === 'pictures'}
  {style}
  oncancel={(e) => {
    e.preventDefault();
    ui.back();
  }}
  aria-modal="true"
  aria-label="{v.look.title}, paused"
>
  <div class="device">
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
          {#if at === 'home' && v.look.frame === 'phone'}<span class="time">{v.clock}</span>{/if}
        </div>
        <button class="world" aria-label="Back to the world" onclick={() => ui.closePause()}>
          <span class="full-label">Back to the world</span><span class="short-label">World</span>
        </button>
      </div>

      {#if at === 'home'}
        <nav class="apps" aria-label="{v.look.title} sections">
          {#each v.sections as s (s.id)}
            <button
              class="app"
              aria-label={s.label}
              aria-describedby={sectionDetails[s.id] ? 'pause-detail-' + s.id : undefined}
              data-section={s.id}
              data-pause-entry={s.id}
              onclick={(e) => ui.openPause(s.id, e.currentTarget)}
            >
              <svg
                width="26"
                height="26"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d={ICONS[s.id]} />
              </svg>
              <span class="tile-label">
                {s.label}{#if sectionDetails[s.id]}<small id={'pause-detail-' + s.id}>{sectionDetails[s.id]}</small>{/if}
              </span>
            </button>
          {/each}
        </nav>
        {#if v.notes.length}
          <h3 class="notes-title">What's new</h3>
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
        {/if}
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
        {#if v.messages.length}<div id="phone-messages" tabindex="-1" aria-label="Messages and feed">
            {#each v.messages as p (p.id)}<div class="block"><SlotPanel panel={p} heading="h3" /></div>{/each}
          </div>{/if}
        <People />
      {:else if at === 'journal'}
        <Journal />
      {:else if at === 'money'}
        <PageJumps label="Money sections" items={v.moneyPanels.filter((p) => p.title).map((p) => ({ id: 'money-' + p.id, label: p.title! }))} />
        <div class="block total"><span>Money</span><strong>{v.money}</strong></div>
        {#each v.moneyPanels as p (p.id)}<div class="block" id={'money-' + p.id} tabindex="-1"><SlotPanel panel={p} heading="h3" /></div>{/each}
      {:else if at === 'jobs'}
        {#each v.jobs as p (p.id)}<div class="block"><SlotPanel panel={p} heading="h3" /></div>{/each}
        {#if !v.jobs.length}<p class="empty">No work in this world.</p>{/if}
      {:else if at === 'pictures'}
        <Pictures />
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
  .device {
    width: 26rem;
    height: min(46rem, calc(100vh - 2rem));
  }
  @media (min-width: 861px) {
    .settings .device {
      width: min(66rem, 92vw);
    }
  }
  .plain .device {
    width: min(44rem, calc(100vw - 2rem));
  }
  .phone .device {
    background: #0d0f13;
    border-radius: 40px;
    padding: 14px;
    box-shadow:
      0 20px 60px rgb(0 0 0 / 0.55),
      inset 0 0 0 2px #2a2e37;
  }
  .satchel .device {
    background: #5a3b26;
    border-radius: 18px;
    padding: 14px;
    box-shadow:
      0 20px 60px rgb(0 0 0 / 0.5),
      inset 0 0 0 3px #7a5236;
  }
  .screen {
    height: 100%;
    overflow-y: auto;
    padding: 1.1rem 1rem 1.5rem;
    background: var(--k-bg);
    color: var(--k-ink);
    border-radius: 14px;
  }
  .phone .screen {
    border-radius: 28px;
  }
  .serif .head h2,
  .serif .app span {
    font-family: var(--story);
  }
  .head {
    position: sticky;
    top: 0;
    z-index: 1;
    background: var(--k-bg);
    padding-block: 0.4rem;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: 1rem;
  }
  .short-label {
    display: none;
  }
  @media (max-width: 420px) {
    .full-label {
      display: none;
    }
    .short-label {
      display: inline;
    }
    .screen {
      padding-block-start: 0;
    }
    .head {
      padding-block: 0.65rem;
    }
  }
  .page-title {
    flex: 1;
    min-width: 0;
  }
  h2 {
    font-size: 1.2rem;
  }
  .time {
    color: var(--k-muted);
    font-size: var(--t-sm);
  }
  .back,
  .world {
    flex: none;
    font-weight: 700;
    color: var(--k-ink);
    background: var(--k-tile);
    border: 1px solid var(--k-line);
    border-radius: 10px;
    min-height: 2.5rem;
    min-width: 2.5rem;
    padding: 0 0.75rem;
  }
  .back {
    font-size: 1.4rem;
    padding: 0;
  }
  .notes-title {
    font-size: var(--t-sm);
    margin: 1.25rem 0 0.5rem;
  }
  .notes {
    list-style: none;
    margin: 0 0 1rem;
    padding: 0;
    display: grid;
    gap: 0.5rem;
  }
  .note {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    text-align: left;
    padding: 0.6rem 0.75rem;
    border-radius: 12px;
    background: var(--k-tile);
    border: 1px solid var(--k-line);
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
    gap: 0.5rem;
  }
  .app {
    min-height: 3.25rem;
    padding: 0.6rem 0.75rem;
    text-align: left;
    display: flex;
    align-items: center;
    gap: 0.65rem;
    color: var(--k-ink);
    background: var(--k-tile);
    border: 1px solid var(--k-line);
    border-radius: 10px;
    font-weight: 700;
    font-size: var(--t-sm);
  }
  .tile-label {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .tile-label small {
    display: block;
    margin-top: 0.18rem;
    color: var(--k-muted);
    font: 400 var(--t-xs)/1.3 var(--ui, sans-serif);
  }
  @media (max-height: 480px) {
    .tile-label small {
      display: none;
    }
  }
  .app svg {
    flex: none;
    width: 1.25rem;
    height: 1.25rem;
  }
  @media (min-width: 600px) and (max-width: 860px) {
    .apps {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
  }
  .satchel .app {
    border-radius: 6px;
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
  /* The old views keep their own padding; inside the device they sit flush. */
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
    .device,
    .plain .device,
    .phone .device,
    .satchel .device {
      width: 100%;
      height: 100%;
      padding: 0;
      border-radius: 0;
      box-shadow: none;
      background: none;
    }
    .screen,
    .phone .screen {
      border-radius: 0;
      padding-top: calc(1rem + env(safe-area-inset-top));
      padding-bottom: calc(1.5rem + env(safe-area-inset-bottom));
    }
  }
</style>
