<script lang="ts">
  import { cycleDialogTab } from '../lib/dialog-tab';
  import { onMount, tick } from 'svelte';
  import { fmtClock, money, SLOTS, WEEKDAYS, weekdayOf, type PauseSection } from '@lifesim/engine';
  import { pocketDeviceReport } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';
  import { ui, type HubKind } from '../lib/ui.svelte';
  import { ICONS, LOOK_ICONS } from '../lib/pause';
  import BankingHub from './BankingHub.svelte';
  import GameMenu from './GameMenu.svelte';
  import HealthDashboard from './HealthDashboard.svelte';
  import MarketHub from './MarketHub.svelte';
  import PageJumps from './PageJumps.svelte';
  import Pictures from './Pictures.svelte';
  import StoragePop from './StoragePop.svelte';
  import StoryDirectorPanel from './StoryDirectorPanel.svelte';
  import TrainingDashboard from './TrainingDashboard.svelte';
  import WorldContentStudio from './WorldContentStudio.svelte';
  import Journal from './Journal.svelte';
  import People from './People.svelte';
  import SlotPanel from './SlotPanel.svelte';
  import You from './You.svelte';

  // Two clean modal hubs:
  //   1. 'character' (Me — always available across every setting):
  //        Character (Profile & Stats, Health & Identity, Fitness & Skills, Bag & Gear)
  //        + Life (People, Memories, Finances, Work, Goals + any custom world sections)
  //   2. 'settings' (Settings Control Center — direct-open):
  //        General & Display, AI & Mods, Story Director, Pictures & Art, Debug & Info
  interface HubSectionItem {
    id: string;
    label: string;
    summary?: string;
    icon: string;
    slot?: string;
  }

  interface HubGroup {
    id: string;
    label: string;
    items: HubSectionItem[];
  }

  const HEART_PATH = 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21.3l7.8-7.8 1-1.1a5.5 5.5 0 0 0 0-7.8z';
  const FITNESS_PATH = 'M6 7v10M18 7v10M3 9v6M21 9v6M6 12h12';
  const DIRECTOR_PATH = 'M4 11v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8H4zM4 11V7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4';
  const SPARK_PATH = 'M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9z';

  const v = $derived.by(() => {
    session.version;
    const g = session.game!;
    const me = g.player;
    const { look } = g.look();
    const sections = g.hubSections();
    const slot = (s: string) => g.panels(s, { viewer: me.id });
    const hasAccounts = (g.content.customRegistry('accounts')?.all().length ?? 0) > 0;
    const hasMarkets = (g.content.customRegistry('securities')?.all().length ?? 0) > 0;
    const device = pocketDeviceReport(g, me.id);
    return {
      look,
      sections,
      clock: `${fmtClock(g.world.time)} · ${WEEKDAYS[weekdayOf(g.world.time)]}`,
      money: money(g.stat(me.id, 'money')),
      goals: slot(SLOTS.goals),
      moneyPanels: slot(SLOTS.money),
      jobs: slot(SLOTS.jobs),
      hasAccounts,
      hasMarkets,
      device,
      slot,
    };
  });

  const hub = $derived(ui.pauseHub);
  const at = $derived(ui.pause ?? (hub === 'settings' ? 'settings' : 'me'));

  const LIFE_IDS = new Set(['life', 'people', 'journal', 'money', 'jobs', 'goals']);

  const lifeSubItems = $derived.by((): HubSectionItem[] => {
    const byId = new Map(v.sections.map((s) => [s.id, s]));
    const items: HubSectionItem[] = [];
    if (byId.get('people')) items.push({ id: 'people', label: 'People', icon: 'people' });
    if (byId.get('journal')) items.push({ id: 'journal', label: 'Journal & Memories', icon: 'journal' });
    if (byId.get('money')) items.push({ id: 'money', label: 'Finances', icon: 'money' });
    if (byId.get('jobs')) items.push({ id: 'jobs', label: 'Work', icon: 'jobs' });
    const goalsDef = byId.get('goals');
    if (goalsDef) items.push({ id: 'goals', label: goalsDef.label, icon: goalsDef.icon });
    return items;
  });

  const characterGroups = $derived.by((): HubGroup[] => {
    const byId = new Map(v.sections.map((s) => [s.id, s]));
    const builtInIds = new Set(['me', 'goals', 'people', 'journal', 'money', 'jobs', 'web', 'settings']);
    const meDef = byId.get('me');

    const character: HubSectionItem[] = [
      { id: 'me', label: 'Profile', summary: meDef?.summary || 'Needs, attributes, voice & look', icon: 'me' },
      { id: 'health', label: 'Health', summary: 'Vitals, mind, body & conditions', icon: 'health' },
      { id: 'train', label: 'Skills & Fitness', summary: 'Workouts, physique & mastery', icon: 'train' },
      { id: 'bag', label: 'Bag & Wardrobe', summary: 'Pockets, wardrobe & stash', icon: 'bag' },
    ];
    if (lifeSubItems.length) {
      character.push({ id: 'life', label: 'Life', summary: 'People, journal, money, work & goals', icon: 'people' });
    }

    const custom = v.sections
      .filter((s) => !builtInIds.has(s.id))
      .map((s): HubSectionItem => ({ id: s.id, label: s.label, summary: s.summary, icon: s.icon, slot: s.slot }));

    const groups: HubGroup[] = [{ id: 'character', label: 'Me', items: character }];
    if (custom.length) groups.push({ id: 'mods', label: 'World & Mods', items: custom });
    return groups.filter((g) => g.items.length > 0);
  });

  const settingsGroups = $derived.by((): HubGroup[] => [
    {
      id: 'controls',
      label: 'Essentials',
      items: [
        { id: 'settings', label: 'General & Display', summary: 'Saves, display, layout & keys', icon: 'settings' },
        { id: 'ai', label: 'AI & Mods', summary: 'Local LLM setup & mod options', icon: 'ai' },
      ],
    },
    {
      id: 'studio',
      label: 'Studio & Advanced',
      items: [
        { id: 'director', label: 'Story Director', summary: 'Tone, scenes, calendar & world', icon: 'director' },
        { id: 'studio', label: 'World & Content Studio', summary: 'Live Save expander, portable packs & creator tools', icon: 'studio' },
        { id: 'pictures', label: 'Pictures & Art', summary: 'AI art generator, backdrops & packs', icon: 'pictures' },
        { id: 'debug', label: 'Debug & Info', summary: 'World seed, playtest rec & cheats', icon: 'debug' },
      ],
    },
  ]);

  const activeGroups = $derived(hub === 'settings' ? settingsGroups : characterGroups);
  const flatSections = $derived(activeGroups.flatMap((g) => g.items));
  const isLifeSection = $derived(hub === 'character' && LIFE_IDS.has(at));
  const activeLifeSub = $derived(isLifeSection ? (at === 'life' ? (lifeSubItems[0]?.id ?? 'people') : at) : '');
  const navActiveId = $derived(isLifeSection ? 'life' : at);
  const activeSection = $derived(flatSections.find((s) => s.id === navActiveId));
  const activeLifeItem = $derived(lifeSubItems.find((s) => s.id === activeLifeSub));
  const customEngineSection = $derived(v.sections.find((s) => s.id === at));

  const hubTitle = $derived(hub === 'settings' ? 'Settings' : 'Me');
  const isHubRoot = $derived((hub === 'character' && at === 'me') || (hub === 'settings' && at === 'settings'));
  const upLabel = $derived(hub === 'settings' ? 'Settings' : 'Me');
  const headingText = $derived(
    hub === 'settings'
      ? (activeSection?.label ?? 'General & Display')
      : isLifeSection
        ? `Life · ${activeLifeItem?.label ?? 'People'}`
        : isHubRoot
          ? 'Me · Profile'
          : (activeSection?.label ?? 'Me'),
  );

  function iconFor(icon: string): string {
    if (icon === 'health') return HEART_PATH;
    if (icon === 'train') return FITNESS_PATH;
    if (icon === 'director') return DIRECTOR_PATH;
    if (icon === 'ai') return SPARK_PATH;
    if (icon === 'studio') return 'M4 7l8-4 8 4-8 4-8-4zM4 12l8 4 8-4M4 17l8 4 8-4';
    if (icon === 'pictures') return LOOK_ICONS.web;
    if (icon === 'debug') return ICONS.goals;
    return ICONS[icon as PauseSection] ?? LOOK_ICONS[icon] ?? LOOK_ICONS.menu;
  }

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
    const page = `${hub}:${at}`;
    const active = document.activeElement;
    if (previous && active instanceof HTMLElement && active.dataset.pauseEntry) {
      returns.set(previous, { entry: active.dataset.pauseEntry, scroll: screen?.scrollTop ?? 0 });
    }
    previous = page;
    const back = returns.get(page);
    returns.delete(page);
    tick().then(() => {
      if (!ui.pause || ui.pauseHub !== hub || !screen) return;
      const target = back && screen.querySelector<HTMLElement>(`[data-pause-entry="${CSS.escape(back.entry)}"]`);
      screen.scrollTop = back?.scroll ?? 0;
      (target || heading)?.focus({ preventScroll: true });
    });
  });

  function goSection(id: string, from?: HTMLElement) {
    const resolved = id === 'life' ? (lifeSubItems[0]?.id ?? 'people') : id;
    if (resolved === at) return;
    ui.openHub(hub, resolved, from);
  }

  function switchHub(nextHub: HubKind, from?: HTMLElement) {
    if (nextHub === hub && isHubRoot) return;
    ui.openHub(nextHub, undefined, from);
  }
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key !== 'Escape' || !ui.pause || ui.pop || ui.deviceOpen || document.querySelector('.look-modal')) return;
    e.preventDefault();
    ui.back();
  }}
/>

<dialog
  use:cycleDialogTab
  bind:this={modal}
  class="pause plain"
  oncancel={(e) => {
    e.preventDefault();
    if (document.querySelector('.look-modal')) return;
    ui.back();
  }}
  aria-modal="true"
  aria-label="{hubTitle}, paused"
>
  <div class="hub">
    <!-- Persistent left sidebar on desktop -->
    <aside class="hub-rail" aria-label="{hubTitle} navigation">
      <div class="rail-brand">
        <div class="hub-switcher" role="tablist" aria-label="Switch hub">
          <button
            type="button"
            role="tab"
            data-hub-tab="character"
            aria-selected={hub === 'character'}
            onclick={(e) => switchHub('character', e.currentTarget)}
          >
            Me
          </button>
          <button
            type="button"
            role="tab"
            data-hub-tab="settings"
            aria-selected={hub === 'settings'}
            onclick={(e) => switchHub('settings', e.currentTarget)}
          >
            Settings
          </button>
        </div>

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
            <path d={iconFor(hub === 'settings' ? 'settings' : 'me')} />
          </svg>
          <strong>{hubTitle}</strong>
        </div>
        <div class="brand-meta">
          <span>{v.clock}</span>
          <span class="money">{v.money}</span>
        </div>
        {#if hub === 'character' && v.device.activeDevice}
          {@const dev = v.device.activeDevice}
          <button type="button" class="rail-device-btn" onclick={(e) => ui.openDevice('home', e.currentTarget)}>
            Pull out {dev.shortLabel ?? dev.label} →
          </button>
        {/if}
      </div>

      <nav class="rail-nav" aria-label="{hubTitle} sections">
        {#each activeGroups as group (group.id)}
          <div class="rail-group-label">{group.label}</div>
          {#each group.items as s (s.id)}
            <button
              type="button"
              class="rail-item"
              aria-current={navActiveId === s.id ? 'page' : undefined}
              data-rail-section={s.id}
              data-pause-entry={'rail-' + s.id}
              onclick={(e) => goSection(s.id, e.currentTarget)}
            >
              <svg
                width="17"
                height="17"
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
        {/each}
      </nav>
    </aside>

    <!-- Main content pane -->
    <div class="screen" bind:this={screen}>
      <div class="sticky-chrome">
        <div class="head">
          {#if !isHubRoot}
            <button class="back" aria-label="Back to {ui.planningFromAct ? 'All actions' : upLabel}" onclick={() => ui.back()}> ‹ </button>
          {/if}
          <div class="page-title">
            <h2 bind:this={heading} tabindex="-1">{headingText}</h2>
            {#if isHubRoot}<span class="time">{v.clock} · {v.money}</span>{/if}
          </div>
          <div class="mobile-hub-bar" role="tablist" aria-label="Switch hub">
            <button
              type="button"
              role="tab"
              data-hub-tab="character"
              aria-selected={hub === 'character'}
              onclick={(e) => switchHub('character', e.currentTarget)}
            >
              Me
            </button>
            <button
              type="button"
              role="tab"
              data-hub-tab="settings"
              aria-selected={hub === 'settings'}
              onclick={(e) => switchHub('settings', e.currentTarget)}
            >
              Settings
            </button>
            {#if v.device.activeDevice}
              {@const dev = v.device.activeDevice}
              <button type="button" onclick={(e) => ui.openDevice('home', e.currentTarget)}>
                {dev.shortLabel ?? 'Device'} ↗
              </button>
            {/if}
          </div>
          <button class="world" aria-label="Back to the world" onclick={() => ui.closePause()}>
            <span class="full-label">Back to the world</span><span class="short-label">World</span>
          </button>
        </div>

        <nav class="mobile-tabs" aria-label="Switch section">
          {#each flatSections as s (s.id)}
            <button
              type="button"
              data-section={s.id}
              aria-current={navActiveId === s.id ? 'page' : undefined}
              onclick={(e) => goSection(s.id, e.currentTarget)}
            >
              {s.label}
            </button>
          {/each}
        </nav>
      </div>

      <div class="screen-body">
        {#if isLifeSection && lifeSubItems.length > 0}
          <nav class="life-sub-tabs" aria-label="Life sub-sections">
            {#each lifeSubItems as sub (sub.id)}
              <button
                type="button"
                data-life-tab={sub.id}
                aria-current={activeLifeSub === sub.id ? 'page' : undefined}
                onclick={(e) => goSection(sub.id, e.currentTarget)}
              >
                {sub.label}
              </button>
            {/each}
          </nav>
        {/if}

        {#if at === 'me'}
          <section class="you" aria-label="You">
            <You />
          </section>
        {:else if at === 'health'}
          <section aria-label="Health, Nutrition and Hormones"><HealthDashboard /></section>
        {:else if at === 'train'}
          <section aria-label="Fitness, Martial Arts and Classes"><TrainingDashboard /></section>
        {:else if at === 'bag'}
          <section aria-label="Bag and Pockets"><StoragePop initialTab="bag" embedded /></section>
        {:else if activeLifeSub === 'goals' || at === 'goals'}
          {#each v.goals as p (p.id)}<div class="block"><SlotPanel panel={p} heading="h3" /></div>{/each}
          {#if !v.goals.length}<p class="empty">No goals to set in this world.</p>{/if}
        {:else if activeLifeSub === 'people' || at === 'people'}
          <People />
        {:else if activeLifeSub === 'journal' || at === 'journal'}
          <Journal mode="unified" />
        {:else if activeLifeSub === 'money' || at === 'money'}
          <PageJumps
            label="Money sections"
            items={[
              ...(v.hasMarkets ? [{ id: 'money-markets', label: 'Stock Exchange' }] : []),
              ...v.moneyPanels.filter((p) => p.title).map((p) => ({ id: 'money-' + p.id, label: p.title! })),
            ]}
          />
          {#if v.hasAccounts}
            <div class="block"><BankingHub /></div>
          {/if}
          {#if v.hasMarkets}
            <div class="block" id="money-markets" tabindex="-1">
              {#if v.device.hasCapability('markets')}
                <MarketHub />
              {:else}
                <div class="device-lock-card">
                  <h3>Stock Exchange Locked</h3>
                  <p>{v.device.unlockHint('markets')}</p>
                  <small>Currently using: <strong>{v.device.activeDevice?.label ?? 'None'}</strong> (Tier {v.device.activeDevice?.tier ?? 0})</small>
                </div>
              {/if}
            </div>
          {/if}
          <div class="block total"><span>Balance</span><strong>{v.money}</strong></div>
          {#each v.moneyPanels as p (p.id)}<div class="block" id={'money-' + p.id} tabindex="-1"><SlotPanel panel={p} heading="h3" /></div>{/each}
        {:else if activeLifeSub === 'jobs' || at === 'jobs'}
          {#each v.jobs as p (p.id)}<div class="block"><SlotPanel panel={p} heading="h3" /></div>{/each}
          {#if !v.jobs.length}<p class="empty">No work in this world.</p>{/if}
        {:else if at === 'settings'}
          <GameMenu tab="settings" />
        {:else if at === 'ai'}
          <GameMenu tab="ai" />
        {:else if at === 'debug'}
          <GameMenu tab="debug" />
        {:else if at === 'pictures'}
          <Pictures />
        {:else if at === 'director'}
          <StoryDirectorPanel />
        {:else if at === 'studio'}
          <div class="creator-launch" role="group" aria-label="Creator tools" data-testid="pause-creator-tools">
            <span class="creator-launch-lbl">Creator Tools</span>
            <button type="button" class="creator-launch-btn" onclick={() => (window.location.hash = 'animation-lab')}>Animation Lab ↗</button>
            <button type="button" class="creator-launch-btn" onclick={() => (window.location.hash = 'scene-studio')}>Scene Studio ↗</button>
          </div>
          <WorldContentStudio embedded initialTab="live" />
        {:else if customEngineSection?.slot}
          {@const customPanels = v.slot(customEngineSection.slot)}
          {#each customPanels as p (p.id)}<div class="block"><SlotPanel panel={p} heading="h3" /></div>{/each}
          {#if !customPanels.length}<p class="empty">Nothing to show here yet.</p>{/if}
        {:else}
          <GameMenu tab="settings" />
        {/if}
      </div>
    </div>
  </div>
</dialog>

<style>
  .creator-launch {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.45rem;
    margin-bottom: 0.75rem;
    padding: 0.55rem 0.75rem;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--sunken);
  }
  .creator-launch-lbl {
    font-size: var(--t-xs);
    font-weight: 750;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--sodium);
    margin-right: 0.25rem;
  }
  .creator-launch-btn {
    min-height: 2.15rem;
    padding: 0.25rem 0.7rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    font-size: var(--t-xs);
    font-weight: 650;
    cursor: pointer;
  }
  .creator-launch-btn:hover {
    border-color: var(--sodium);
  }
  .screen :global([tabindex='-1']) {
    scroll-margin-block-start: 4.5rem;
  }
  .life-sub-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    padding-bottom: 0.65rem;
    margin-bottom: 0.85rem;
    border-bottom: 1px solid var(--k-line);
  }
  .life-sub-tabs button {
    min-height: 2.15rem;
    padding: 0.25rem 0.72rem;
    border-radius: 99px;
    border: 1px solid var(--k-line);
    background: var(--k-tile);
    color: var(--k-muted);
    font: inherit;
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
  }
  .life-sub-tabs button[aria-current='page'] {
    border-color: var(--k-accent);
    background: color-mix(in srgb, var(--k-accent) 16%, var(--k-tile));
    color: var(--k-ink);
  }
  .hub-switcher {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.25rem;
    padding: 0.22rem;
    border-radius: 10px;
    background: var(--sunken);
    border: 1px solid var(--k-line);
    margin-bottom: 0.4rem;
  }
  .hub-switcher button,
  .mobile-hub-bar button {
    border: 1px solid transparent;
    background: transparent;
    color: var(--k-muted);
    border-radius: 8px;
    font: inherit;
    font-size: 0.78rem;
    font-weight: 700;
    min-height: 2.15rem;
    padding: 0.2rem 0.45rem;
    cursor: pointer;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .hub-switcher button[aria-selected='true'],
  .mobile-hub-bar button[aria-selected='true'] {
    background: var(--k-tile);
    border-color: var(--k-accent);
    color: var(--k-ink);
  }
  .mobile-hub-bar {
    display: none;
  }
  .rail-device-btn {
    margin-top: 0.3rem;
    min-height: 2.1rem;
    padding: 0.25rem 0.6rem;
    border-radius: 8px;
    border: 1px solid color-mix(in srgb, var(--k-accent) 45%, var(--k-line));
    background: color-mix(in srgb, var(--k-accent) 12%, var(--k-tile));
    color: var(--k-ink);
    font: inherit;
    font-size: 0.74rem;
    font-weight: 700;
    text-align: left;
    cursor: pointer;
  }
  .rail-device-btn:hover {
    border-color: var(--k-accent);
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
    z-index: var(--z-modal);
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--scrim);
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
    box-shadow: var(--shadow-modal);
  }
  .hub-rail {
    display: flex;
    flex-direction: column;
    background: var(--sunken);
    border-right: 1px solid var(--k-line);
    min-height: 0;
    overflow-y: auto;
  }
  .rail-brand {
    padding: 0.9rem 0.9rem 0.75rem;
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
    gap: 0.55rem;
    text-align: left;
    padding: 0.42rem 0.6rem;
    min-height: 2.35rem;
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
    padding: 0;
    background: var(--k-bg);
    color: var(--k-ink);
  }
  .sticky-chrome {
    position: sticky;
    top: 0;
    z-index: var(--z-sticky);
    background: var(--k-bg);
    padding: 0.75rem 1.4rem 0;
  }
  .screen-body {
    padding: 0.85rem 1.4rem 1.6rem;
  }
  .head {
    background: var(--k-bg);
    padding-block: 0.2rem 0.65rem;
    border-bottom: 1px solid var(--k-line);
    display: flex;
    align-items: center;
    gap: 0.6rem;
    margin-bottom: 0;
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
  .rail-group-label {
    margin: 0.55rem 0 0.15rem;
    padding: 0 0.45rem;
    font-size: 0.65rem;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--k-muted);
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
  .device-lock-card {
    padding: 0.85rem 1rem;
    border-radius: 12px;
    background: var(--k-tile);
    border: 1px solid var(--k-line);
    display: grid;
    gap: 0.35rem;
  }
  .device-lock-card h3 {
    margin: 0;
    font-size: var(--t-md);
  }
  .device-lock-card p,
  .device-lock-card small {
    margin: 0;
    color: var(--k-muted);
    font-size: var(--t-xs);
  }
  .screen :global(.people),
  .screen :global(.journal) {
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
      padding: 0;
    }
    .sticky-chrome {
      padding: calc(0.4rem + env(safe-area-inset-top)) 0.85rem 0;
      border-bottom: 1px solid var(--k-line);
    }
    .screen-body {
      padding: 0.75rem 0.95rem calc(1.5rem + env(safe-area-inset-bottom));
    }
    .head {
      padding-block: 0.15rem 0.4rem;
      gap: 0.4rem;
      border-bottom: 0;
    }
    .head .time {
      display: none;
    }
    .mobile-hub-bar {
      display: inline-grid;
      grid-auto-flow: column;
      grid-auto-columns: minmax(0, auto);
      gap: 0.2rem;
      padding: 0.15rem;
      margin-bottom: 0;
      border-radius: 9px;
      background: var(--sunken);
      border: 1px solid var(--k-line);
    }
    .mobile-hub-bar button {
      min-height: 2rem;
      padding: 0.12rem 0.48rem;
      font-size: 0.74rem;
    }
    .mobile-tabs {
      display: flex;
      gap: 0.3rem;
      overflow-x: auto;
      scrollbar-width: none;
      padding: 0.3rem 0.75rem 0.45rem 0;
      margin-bottom: 0;
      border-bottom: 0;
      -webkit-mask-image: linear-gradient(90deg, #000 0, #000 calc(100% - 1rem), transparent 100%);
      mask-image: linear-gradient(90deg, #000 0, #000 calc(100% - 1rem), transparent 100%);
    }
    .mobile-tabs::-webkit-scrollbar {
      display: none;
    }
    .mobile-tabs button {
      flex: none;
      min-height: 2.15rem;
      padding: 0.2rem 0.65rem;
      border: 1px solid var(--k-line);
      border-radius: var(--r-pill);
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
  @media (max-width: 520px) {
    .head {
      justify-content: space-between;
    }
    .page-title {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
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
