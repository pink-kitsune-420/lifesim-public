<script lang="ts">
  import { onDestroy } from 'svelte';
  import { observer } from '../lib/observer.svelte';
  import { visibleNeeds } from '../lib/needs';
  import { workspace } from '../lib/workspace.svelte';
  import { fmtClock, money, WEEKDAYS, dayOf, weekdayOf, minuteOfDay } from '@lifesim/engine';
  import {
    activeEditionAddon,
    carrySummary,
    editionControlSectionsOf,
    onEditionChange,
    onEditionControlsChange,
    outdoorTemp,
    pocketDeviceReport,
    SEASON_LABEL,
    seasonOf,
    weatherOver,
  } from '@lifesim/bundled';
  import { resolvePins } from '../lib/pins';
  import { LOOK_ICONS, pauseNotes } from '../lib/pause';
  import { session } from '../lib/session.svelte';
  import { skyOver } from '../lib/sky';
  import { WORLD_VIEW_MODES, isMultiplayerSupportedMode, isTurnFriendlyWorldMode, ui } from '../lib/ui.svelte';
  import { worldMultiplayer } from '../lib/world/multiplayer-client';
  import { DAY_LENGTH_PRESETS, TIME_RATE_PRESETS, formatDayLengthLabel } from '../lib/world/world-clock';
  import EditionControlDrawer from './EditionControlDrawer.svelte';
  import type { ActionView } from '../lib/shortcuts';

  let { view }: { view: ActionView } = $props();

  let mpTick = $state(0);
  let edTick = $state(0);
  let editionDrawerOpen = $state(false);
  let clockOpen = $state(false);
  let viewMenuOpen = $state(false);
  let headerEl: HTMLElement | undefined = $state();
  const offEd = onEditionChange(() => edTick++);
  const offEdCtrl = onEditionControlsChange(() => edTick++);
  onDestroy(() => {
    offEd();
    offEdCtrl();
  });
  const editionControlSections = $derived.by(() => {
    edTick;
    session.version;
    return editionControlSectionsOf(session.game?.player.age);
  });
  const activeAddon = $derived.by(() => {
    edTick;
    session.version;
    return activeEditionAddon(session.game?.player.age);
  });

  $effect(() => {
    return worldMultiplayer.onChange(() => {
      mpTick++;
    });
  });

  function closeMenus() {
    clockOpen = false;
    viewMenuOpen = false;
  }

  function onDocPointerDown(e: PointerEvent) {
    if (!clockOpen && !viewMenuOpen) return;
    if (headerEl && !headerEl.contains(e.target as Node)) closeMenus();
  }

  function onWindowKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && (clockOpen || viewMenuOpen)) {
      e.preventDefault();
      e.stopPropagation();
      closeMenus();
    }
  }

  const mpClock = $derived.by(() => {
    mpTick;
    return {
      connected: worldMultiplayer.connected,
      isHost: worldMultiplayer.isHost,
      paused: worldMultiplayer.paused,
      rateMultiplier: worldMultiplayer.rateMultiplier,
      dayLengthMinutes: worldMultiplayer.dayLengthMinutes,
      fastForwardActive: worldMultiplayer.fastForwardActive,
      skipStatus: worldMultiplayer.skipStatus,
    };
  });

  /** A need shows as a chip in the TopBar only when pressing (below 35%). */
  const CHIP_BELOW = 35;

  const v = $derived.by(() => {
    session.version;
    const g = session.game!;
    const me = g.player;
    const t = g.world.time;
    const weather = weatherOver(g.world) as { id: string; label: string; line: string } | undefined;
    const season = seasonOf(g.world);
    const mood = g.content.derived
      .all()
      .filter((d) => d.describe)
      .map((d) => ({ id: d.id, label: d.label, value: g.derived(me.id, d.id), word: d.describe!(g.derived(me.id, d.id)) }))[0];
    const needs = visibleNeeds(g, session.needSamples).sort((a, b) => a.priority - b.priority);
    const chips = needs.filter((n) => n.priority < CHIP_BELOW / 100).map((n) => ({ ...n, worse: n.trend === 'getting worse' }));
    const carry = carrySummary(g, me.id);
    const bagCount = carry.items.reduce((s, it) => s + it.qty, 0);
    const device = pocketDeviceReport(g, me.id);
    const clampPct = (val: number) => Math.max(0, Math.min(100, Math.round(Number.isFinite(val) ? val : 0)));
    const vitals = (
      [
        ['food', 'Food', clampPct(g.stat(me.id, 'need.food'))],
        ['energy', 'Energy', clampPct(g.stat(me.id, 'need.energy'))],
        ['hygiene', 'Hygiene', clampPct(g.stat(me.id, 'need.hygiene'))],
      ] as const
    ).map(([id, label, pct]) => ({
      id,
      label,
      pct,
      level: pct < 25 ? 'low' : pct < 45 ? 'warn' : 'good',
    }));
    return {
      clock: fmtClock(t),
      day: `${WEEKDAYS[weekdayOf(t)]}, day ${dayOf(t) + 1}`,
      shortDay: `${WEEKDAYS[weekdayOf(t)]?.slice(0, 3) ?? ''} D${dayOf(t) + 1}`,
      weather: weather && { ...weather, label: `${weather.label}, ${outdoorTemp(g.world)}°` },
      season: season && SEASON_LABEL[season],
      money: money(g.stat(me.id, 'money')),
      bagCount,
      overloaded: carry.loadLevel === 'overloaded' || carry.loadLevel === 'heavy',
      sky: skyOver(g.world),
      mood,
      vitals,
      chips,
      look: g.look().look,
      device,
      unseen: pauseNotes(g).filter((n) => n.opens !== 'goals' && !session.seen.includes(n.key)).length,
      pins: session.pinPlacement === 'topbar' && !ui.slimBar && session.pins.length ? resolvePins(view.catalog, session.pins) : [],
    };
  });

  const activeViewMeta = $derived(WORLD_VIEW_MODES.find((m) => m.id === ui.worldViewMode) ?? WORLD_VIEW_MODES[0]);
  const clockRateLabel = $derived.by(() => {
    if (session.multiplayerMirror) return mpClock.fastForwardActive ? 'MP 1h/s' : mpClock.paused ? 'MP II' : `MP ${mpClock.rateMultiplier}x`;
    if (!session.isLiveClockActive()) return 'Turn';
    if (session.clockConfig.paused || session.clockConfig.rateMultiplier <= 0) return 'Paused';
    return `${session.clockConfig.rateMultiplier}x`;
  });

  const mpModeAllowed = $derived(isMultiplayerSupportedMode(ui.worldViewMode) || session.multiplayerMirror);
  const statsOpenOnDesktop = $derived(!ui.narrow && ui.worldViewMode === 'text' && !!workspace.data.panels.find((p) => p.id === 'life.stats')?.open);
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
</script>

<svelte:document onpointerdown={onDocPointerDown} />
<svelte:window onkeydowncapture={onWindowKey} />

<header
  class="top"
  class:visual-mode={ui.worldViewMode !== 'text'}
  class:recording={observer.enabled}
  bind:this={headerEl}
  style:--sky-top={v.sky.top}
  style:--sky-horizon={v.sky.horizon}
  style:--sky-ink={v.sky.ink}
>
  <div class="when">
    <div class="popover-anchor">
      <button
        type="button"
        class="clock-trigger"
        aria-haspopup="true"
        aria-expanded={clockOpen}
        aria-label="Time and clock speed controls"
        data-testid="clock-popover-trigger"
        onclick={() => {
          clockOpen = !clockOpen;
          viewMenuOpen = false;
        }}
      >
        <span class="clock-main">
          <span class="clock" data-testid="topbar-clock">{v.clock}</span>
          <span class="clock-badge" class:ff={session.multiplayerMirror && mpClock.fastForwardActive}>{clockRateLabel}</span>
          <span class="caret" aria-hidden="true">▾</span>
        </span>
        <span class="day-mini" data-testid="topbar-day-mobile">{v.day}</span>
      </button>
      {#if clockOpen}
        <div class="top-popover clock-popover" role="group" aria-label="Time controls" data-testid="clock-popover">
          <div class="pop-meta">
            <span data-testid="topbar-day">{v.day}</span>
            {#if v.weather}<strong>{v.weather.label}</strong>{/if}
            {#if v.season}<span data-testid="topbar-season">{v.season}</span>{/if}
          </div>
          {#if session.multiplayerMirror}
            <div class="pop-row">
              <span
                class="clock-pill active"
                title="Isolated Multiplayer session — local singleplayer save is preserved"
                data-testid="mp-mirror-badge"
              >
                MP Sync
              </span>
              {#if mpClock.fastForwardActive}
                <span class="clock-pill ff" data-testid="mp-fast-forward-badge">Fast-Forward ~1h/s</span>
              {/if}
            </div>
            <button
              type="button"
              class="pop-action"
              class:active={session.readyToSkip}
              aria-pressed={session.readyToSkip}
              onclick={() => session.toggleReadyToSkip()}
              data-testid="mp-ready-skip-btn"
            >
              {session.readyToSkip ? 'Ready to Skip ✓' : 'Ready to Skip'}
            </button>
            {#if mpClock.isHost}
              <div class="pop-grid">
                <button
                  type="button"
                  class="pop-chip"
                  class:active={mpClock.paused}
                  onclick={() => worldMultiplayer.sendHostClockControl({ paused: !mpClock.paused })}
                  data-testid="mp-host-pause-btn"
                >
                  {mpClock.paused ? 'Resume' : 'Pause'}
                </button>
                {#each [1, 3, 10, 60] as rate (rate)}
                  <button
                    type="button"
                    class="pop-chip"
                    class:active={!mpClock.paused && mpClock.rateMultiplier === rate}
                    onclick={() => worldMultiplayer.sendHostClockControl({ paused: false, rateMultiplier: rate })}
                  >
                    {rate}x
                  </button>
                {/each}
              </div>
            {/if}
          {:else}
            {#if isTurnFriendlyWorldMode(ui.worldViewMode)}
              <button
                type="button"
                class="pop-action"
                class:active={session.clockConfig.realTimeInText}
                aria-pressed={session.clockConfig.realTimeInText}
                onclick={() => session.setClockConfig({ realTimeInText: !session.clockConfig.realTimeInText })}
                data-testid="sp-realtime-text-toggle"
              >
                Real-Time Clock: {session.clockConfig.realTimeInText ? 'On' : 'Off'}
              </button>
            {/if}
            {#if session.isLiveClockActive()}
              <div class="pop-grid" role="group" aria-label="World time speed" data-testid="sp-clock-controls">
                {#each TIME_RATE_PRESETS as rate (rate)}
                  {@const isPausedBtn = rate === 0}
                  {@const activeBtn = isPausedBtn
                    ? session.clockConfig.paused || session.clockConfig.rateMultiplier === 0
                    : !session.clockConfig.paused && session.clockConfig.rateMultiplier === rate}
                  <button
                    type="button"
                    class="pop-chip"
                    class:active={activeBtn}
                    aria-pressed={activeBtn}
                    onclick={() => session.setClockConfig(isPausedBtn ? { paused: true } : { paused: false, rateMultiplier: rate })}
                  >
                    {isPausedBtn ? 'Pause' : `${rate}x`}
                  </button>
                {/each}
              </div>
              <label class="pop-field">
                <span>Day length</span>
                <select
                  class="pop-select"
                  aria-label="In-game day length"
                  value={session.clockConfig.dayLengthMinutes}
                  onchange={(e) => session.setClockConfig({ dayLengthMinutes: Number(e.currentTarget.value) || 120 })}
                  data-testid="sp-day-length-select"
                >
                  {#each DAY_LENGTH_PRESETS as mins (mins)}
                    <option value={mins}>{formatDayLengthLabel(mins)}</option>
                  {/each}
                </select>
              </label>
              <button
                type="button"
                class="pop-action"
                class:active={session.clockConfig.autoSkipWhenSleepingOrWorking}
                aria-pressed={session.clockConfig.autoSkipWhenSleepingOrWorking}
                title="Automatically fast-forward when sleeping or working"
                onclick={() =>
                  session.setClockConfig({
                    autoSkipWhenSleepingOrWorking: !session.clockConfig.autoSkipWhenSleepingOrWorking,
                  })}
                data-testid="sp-autoskip-toggle"
              >
                Auto-Skip Sleep / Work: {session.clockConfig.autoSkipWhenSleepingOrWorking ? 'On' : 'Off'}
              </button>
            {/if}
          {/if}
        </div>
      {/if}
    </div>
    {#if session.isLiveClockActive() && (!session.multiplayerMirror || mpClock.isHost)}
      <div class="speed-pill" role="group" aria-label="Time speed" data-testid="topbar-speed-pill">
        {#each [0, 1, 2, 5] as rate (rate)}
          {@const isPaused = session.multiplayerMirror ? mpClock.paused : session.clockConfig.paused || session.clockConfig.rateMultiplier === 0}
          {@const curRate = session.multiplayerMirror ? mpClock.rateMultiplier : session.clockConfig.rateMultiplier}
          {@const active = rate === 0 ? isPaused : !isPaused && curRate === rate}
          <button
            type="button"
            class="spd-btn"
            class:active
            aria-pressed={active}
            aria-label={rate === 0 ? 'Pause time' : `Set speed ${rate}x`}
            onclick={() =>
              session.multiplayerMirror
                ? worldMultiplayer.sendHostClockControl(rate === 0 ? { paused: true } : { paused: false, rateMultiplier: rate })
                : session.setClockConfig(rate === 0 ? { paused: true } : { paused: false, rateMultiplier: rate })}
          >
            {rate === 0 ? '⏸' : `${rate}x`}
          </button>
        {/each}
      </div>
    {/if}
    <span class="day" data-testid={clockOpen ? undefined : 'topbar-day'}>{v.day}</span>
    {#if v.weather}
      <span class="weather" title={v.weather.line}><strong>{v.season ? `${v.season} · ` : ''}{v.weather.label}</strong></span>
    {/if}
  </div>

  <div class="state">
    {#if v.mood}
      <span class="mood">
        {v.mood.label === 'Mood' ? 'Feeling' : v.mood.label}
        <strong>{v.mood.word}</strong>{#if session.showNumbers}<span class="num"> ({Math.round(v.mood.value)})</span>{/if}
      </span>
    {/if}
    <button
      type="button"
      class="topbar-vitals"
      data-testid="topbar-vitals"
      aria-label="Daily vitals: {v.vitals.map((x) => `${x.label} ${x.pct}%`).join(', ')}. Open stats"
      onclick={(e) => (ui.narrow ? ui.open('stats', e.currentTarget) : workspace.update('life.stats', { open: true }))}
    >
      {#each v.vitals as vt (vt.id)}
        <span class="vital-item" class:warn={vt.level === 'warn'} class:low={vt.level === 'low'} title="{vt.label}: {vt.pct}%">
          <span class="vital-label">{vt.label.slice(0, 1)}</span>
          <i class="vital-bar" style:--pct="{vt.pct}%"></i>
          <span class="vital-pct">{vt.pct}%</span>
        </span>
      {/each}
    </button>
    {#if !statsOpenOnDesktop}
      <button
        type="button"
        class="status-control stats-btn-compact"
        aria-expanded={ui.narrow ? ui.pop?.kind === 'stats' : false}
        onclick={(e) => (ui.narrow ? ui.open('stats', e.currentTarget) : workspace.update('life.stats', { open: true }))}
      >
        Stats
      </button>
    {/if}
    {#each v.chips.slice(0, 2) as c (c.id)}
      <button
        type="button"
        class="chip"
        class:crit={c.priority < 0.15}
        aria-expanded={ui.pop?.kind === 'need' && ui.pop.id === c.id}
        aria-label="{c.label}: {c.word}{c.worse ? ', getting worse' : ''}. Ways to fix it"
        onclick={(e) => ui.open('need', e.currentTarget, { id: c.id })}
      >
        {cap(c.word)}{#if session.showNumbers}&nbsp;{Math.round(c.value)}{/if}
      </button>
    {/each}
    {#each v.pins as p (p.id)}
      <button type="button" class="pin" title="Pinned shortcut" onclick={() => (ui.close(), void session.perform(p.option.key))}>
        <span aria-hidden="true">★</span>
        {p.label}
      </button>
    {/each}

    <div class="popover-anchor">
      <button
        type="button"
        class="status-control view-trigger"
        aria-haspopup="true"
        aria-expanded={viewMenuOpen}
        aria-label="World view mode: {activeViewMeta.label}"
        data-testid="view-mode-trigger"
        onclick={() => {
          viewMenuOpen = !viewMenuOpen;
          clockOpen = false;
        }}
      >
        <span class="view-label-full">{activeViewMeta.label}</span>
        <span class="view-label-short">{activeViewMeta.shortLabel}</span>
        <span class="caret" aria-hidden="true">▾</span>
      </button>
      {#if viewMenuOpen}
        <div class="top-popover view-mode-menu" role="group" aria-label="World view mode" data-testid="view-mode-switcher">
          {#each WORLD_VIEW_MODES.filter((v) => ui.views.includes(v.id)) as m (m.id)}
            {@const mpBlocked = session.multiplayerMirror && !session.shared && !isMultiplayerSupportedMode(m.id)}
            <button
              type="button"
              class="view-mode-item"
              class:active={ui.worldViewMode === m.id}
              data-view-mode={m.id}
              aria-pressed={ui.worldViewMode === m.id}
              disabled={mpBlocked}
              title={mpBlocked ? 'Leave Multiplayer to switch to turn-based mode' : undefined}
              onclick={() => {
                if (mpBlocked) return;
                ui.setWorldViewMode(m.id);
                viewMenuOpen = false;
              }}
            >
              <span>{m.label}{mpBlocked ? ' (MP off)' : ''}</span>
              {#if ui.worldViewMode === m.id}<span aria-hidden="true">✓</span>{/if}
            </button>
          {/each}
          {#if mpModeAllowed}
            <div class="menu-sep"></div>
            <button
              type="button"
              class="view-mode-item mp-item"
              onclick={() => {
                viewMenuOpen = false;
                ui.openMultiplayer();
              }}
            >
              <span>Multiplayer…</span>
            </button>
          {/if}
        </div>
      {/if}
    </div>

    {#if mpModeAllowed}
      <button type="button" class="status-control mp-top-btn" onclick={() => ui.openMultiplayer()} data-testid="topbar-multiplayer-btn">
        Multiplayer
      </button>
    {/if}
  </div>

  <div class="end">
    {#if observer.enabled}
      <button data-observer-private class="status-control" aria-label="Stop playtest recording" onclick={() => observer.setEnabled(false)}>
        Rec
      </button>
    {/if}
    <span class="wallet"><span class="visually-hidden">Money: </span>{v.money}</span>
    <button
      type="button"
      class="top-pill hub-btn"
      class:overloaded={v.overloaded}
      data-hub-btn="character"
      aria-label="Me (character sheet, stats, health, bag and life)"
      title="Me — Stats, Health, Bag, People & Life"
      onclick={(e) => ui.openHub('character', 'me', e.currentTarget)}
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
        <circle cx="12" cy="7" r="4" />
      </svg>
      <span class="pause-label">Me</span>
    </button>
    {#if v.device.activeDevice}
      {@const dev = v.device.activeDevice}
      {@const devLabel = dev.shortLabel ?? v.look.title}
      <button
        type="button"
        class="top-pill hub-btn device-btn"
        data-hub-btn="device"
        aria-label="{devLabel} (interactive in-world device){v.unseen ? `, ${v.unseen} new` : ''}"
        title="{dev.label} — Messages, Feed, Bank & Apps"
        onclick={(e) => ui.openDevice('home', e.currentTarget)}
      >
        <svg
          width="17"
          height="17"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d={dev.frame === 'ledger' || dev.frame === 'grimoire' ? LOOK_ICONS.bag : (LOOK_ICONS[v.look.icon] ?? LOOK_ICONS.phone)} />
        </svg>
        <span class="pause-label">{devLabel}</span>
        {#if v.unseen}<span class="badge" aria-hidden="true">{v.unseen}</span>{/if}
      </button>
    {/if}
    {#if editionControlSections.length > 0}
      <button
        type="button"
        class="pause"
        data-edition-controls-btn
        aria-label="Add-on World & Extension Controls"
        title="Add-on World & Extension Controls"
        onclick={() => (editionDrawerOpen = true)}
      >
        <svg
          width="17"
          height="17"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M12 3l2.6 5.3L20 9.1l-4 3.9.9 5.5L12 15.9 7.1 18.5 8 13 4 9.1l5.4-.8L12 3z" />
        </svg>
        <span class="pause-label">Add-on</span>
      </button>
    {/if}
    <button
      type="button"
      class="pause"
      data-hub-btn="settings"
      aria-label="Settings (pause screen)"
      title="Settings — Save/Load, Display, AI & Mods, Story Director & Pictures"
      onclick={(e) => ui.openHub('settings', 'settings', e.currentTarget)}
    >
      <svg
        width="17"
        height="17"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M4 6h16M4 12h16M4 18h16M8 4v4M15 10v4M10 16v4" />
      </svg>
      <span class="pause-label">Settings</span>
    </button>
  </div>
</header>

{#if editionDrawerOpen && editionControlSections.length > 0}
  <div
    class="ed-modal-backdrop"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) editionDrawerOpen = false;
    }}
  >
    <div class="ed-modal" role="dialog" aria-modal="true" aria-label={activeAddon?.label ?? 'Add-on Controls'}>
      <div class="ed-modal-head">
        <strong>{activeAddon?.label ?? 'Add-on'} Controls</strong>
        <button type="button" class="ed-modal-close" aria-label="Close add-on controls" onclick={() => (editionDrawerOpen = false)}>Close</button>
      </div>
      <div class="ed-modal-body">
        <EditionControlDrawer />
      </div>
    </div>
  </div>
{/if}

<style>
  .top {
    flex: none;
    position: relative;
    z-index: var(--z-float);
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: nowrap;
    gap: 0.35rem 0.55rem;
    min-height: 2.75rem;
    padding: 0.28rem 0.75rem;
    color: var(--sky-ink);
    background: linear-gradient(180deg, var(--sky-top), var(--sky-horizon));
    border-bottom: 1px solid color-mix(in srgb, var(--ink-on-accent) 16%, transparent);
    transition: background 1.2s ease;
  }
  .when {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    min-width: 0;
    flex: 0 0 auto;
  }
  .popover-anchor {
    position: relative;
    display: inline-flex;
    align-items: center;
  }
  .clock-trigger {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.08rem;
    min-height: 2.15rem;
    padding: 0.16rem 0.55rem;
    border-radius: var(--r-pill);
    border: 1px solid color-mix(in srgb, var(--ink-on-accent) 26%, transparent);
    background: rgb(255 255 255 / 0.28);
    color: inherit;
    white-space: nowrap;
  }
  .clock-main {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
  }
  .day-mini {
    display: none;
    font-size: 0.58rem;
    font-weight: 700;
    line-height: 1;
    opacity: 0.9;
  }
  .clock-trigger:hover {
    background: rgb(255 255 255 / 0.42);
  }
  .clock {
    font-family: var(--story);
    font-weight: 600;
    font-size: 1.35rem;
    line-height: 1;
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;
  }
  .clock-badge {
    font-size: 0.7rem;
    font-weight: 700;
    padding: 0.08rem 0.36rem;
    border-radius: 999px;
    background: var(--sunken);
    color: var(--paper);
    line-height: 1.2;
  }
  .clock-badge.ff {
    background: var(--sodium);
    color: var(--ink-on-accent);
  }
  .caret {
    font-size: 0.7rem;
    opacity: 0.8;
  }
  .speed-pill {
    display: inline-flex;
    align-items: center;
    gap: 1px;
    padding: 2px;
    border-radius: var(--r-pill);
    background: rgb(255 255 255 / 0.22);
    border: 1px solid color-mix(in srgb, var(--ink-on-accent) 20%, transparent);
    flex: none;
  }
  .spd-btn {
    min-width: 1.75rem;
    height: 1.6rem;
    padding: 0 0.36rem;
    border: 0;
    border-radius: var(--r-pill);
    background: transparent;
    color: inherit;
    font-size: 0.7rem;
    font-weight: 700;
    line-height: 1;
    cursor: pointer;
  }
  .spd-btn:hover {
    background: rgb(255 255 255 / 0.26);
  }
  .spd-btn.active {
    background: var(--sunken);
    color: var(--paper);
  }
  @media (max-width: 600px) {
    .spd-btn {
      min-width: 1.45rem;
      padding: 0 0.24rem;
      font-size: 0.65rem;
    }
  }
  .day {
    font-weight: 700;
    font-size: var(--t-xs);
    white-space: nowrap;
  }
  .weather {
    font-size: var(--t-xs);
    white-space: nowrap;
  }
  .state {
    display: flex;
    align-items: center;
    flex-wrap: nowrap;
    gap: 0.38rem;
    min-width: 0;
  }
  .mood {
    font-size: var(--t-xs);
    white-space: nowrap;
  }
  .status-control {
    display: inline-flex;
    align-items: center;
    gap: 0.28rem;
    color: inherit;
    border: 1px solid color-mix(in srgb, var(--ink-on-accent) 32%, transparent);
    border-radius: var(--r-pill);
    background: rgb(255 255 255 / 0.28);
    font-size: var(--t-xs);
    font-weight: 700;
    min-height: 2.15rem;
    padding: 0 0.62rem;
    white-space: nowrap;
  }
  .status-control:hover {
    background: rgb(255 255 255 / 0.42);
  }
  .view-label-short {
    display: none;
  }
  .chip {
    font-size: var(--t-xs);
    font-weight: 700;
    padding: 0 0.65rem;
    min-height: 2.15rem;
    border-radius: var(--r-pill);
    border: 0;
    background: var(--sunken);
    color: var(--sodium);
    white-space: nowrap;
  }
  .chip.crit {
    color: var(--bad);
  }
  .pin {
    font-size: var(--t-xs);
    font-weight: 700;
    padding: 0 0.6rem;
    min-height: 2.15rem;
    border-radius: var(--r-pill);
    border: 1px solid color-mix(in srgb, var(--ink-on-accent) 32%, transparent);
    background: rgb(255 255 255 / 0.42);
    color: var(--ink-on-accent);
    white-space: nowrap;
  }
  .end {
    display: flex;
    align-items: center;
    gap: 0.36rem;
    margin-left: auto;
    flex: 0 0 auto;
  }
  .wallet {
    font-weight: 700;
    font-size: 0.9rem;
    padding: 0.14rem 0.48rem;
    border-radius: var(--r-pill);
    background: rgb(0 0 0 / 0.14);
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .pause,
  .top-pill {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 0.36rem;
    font-weight: 700;
    font-size: var(--t-xs);
    color: var(--paper);
    background: var(--sunken);
    border: 1px solid color-mix(in srgb, var(--line) 65%, transparent);
    border-radius: var(--r-md);
    padding-inline: 0.62rem;
    min-height: 2.2rem;
    white-space: nowrap;
  }
  .hub-btn.overloaded {
    outline: 2px solid var(--warn);
    outline-offset: -2px;
  }
  .badge {
    position: absolute;
    top: -3px;
    right: -3px;
    min-width: 18px;
    height: 18px;
    border-radius: 9px;
    background: var(--sodium);
    color: var(--ink-on-accent);
    font-size: 11px;
    font-weight: 800;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0 4px;
    box-shadow: 0 1px 3px rgb(0 0 0 / 0.35);
  }
  .top-popover {
    position: absolute;
    top: calc(100% + 0.35rem);
    left: 0;
    z-index: var(--z-pop);
    min-width: 13.5rem;
    padding: 0.55rem;
    border-radius: var(--r-md);
    border: 1px solid var(--glass-border);
    background: var(--glass-bg-strong);
    backdrop-filter: var(--glass-blur);
    color: var(--paper);
    box-shadow: var(--glass-shadow);
    display: flex;
    flex-direction: column;
    gap: 0.42rem;
  }
  .view-mode-menu {
    left: auto;
    right: 0;
    min-width: 11rem;
  }
  .pop-meta {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    font-size: var(--t-xs);
    color: var(--muted);
    padding-bottom: 0.28rem;
    border-bottom: 1px solid var(--line);
  }
  .pop-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }
  .pop-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 0.28rem;
  }
  .pop-chip {
    flex: 1 1 auto;
    min-height: 2.1rem;
    padding: 0.22rem 0.48rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    font-size: var(--t-xs);
    font-weight: 600;
  }
  .pop-chip.active,
  .pop-action.active,
  .view-mode-item.active {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: var(--sodium);
    font-weight: 700;
  }
  .pop-action {
    width: 100%;
    min-height: 2.2rem;
    padding: 0.28rem 0.6rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    font-size: var(--t-xs);
    font-weight: 600;
    text-align: left;
  }
  .pop-field {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .pop-select {
    min-height: 2rem;
    padding: 0.15rem 0.45rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    font-size: var(--t-xs);
  }
  .clock-pill {
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--sunken);
    color: var(--paper);
    font-size: 0.7rem;
    font-weight: 700;
    padding: 0.14rem 0.48rem;
  }
  .clock-pill.active {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: var(--sodium);
  }
  .clock-pill.ff {
    background: var(--warn);
    color: var(--ink-on-accent);
    border-color: var(--warn);
  }
  .view-mode-item {
    width: 100%;
    min-height: 2.2rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.28rem 0.6rem;
    border-radius: var(--r-sm);
    border: 0;
    background: transparent;
    color: var(--paper);
    font-size: var(--t-xs);
    font-weight: 600;
    text-align: left;
  }
  .view-mode-item:hover:not(.active) {
    background: var(--sunken);
  }
  .menu-sep {
    height: 1px;
    background: var(--line);
    margin: 0.1rem 0;
  }
  @media (min-width: 1121px) {
    .menu-sep,
    .mp-item {
      display: none;
    }
  }

  /* On wide desktop, the clickable vitals pill already opens Stats. */
  @media (min-width: 1081px) {
    .stats-btn-compact {
      display: none;
    }
  }

  /* Keep the visual-mode top bar crisp and uncrowded around 1280px. */
  @media (max-width: 1480px) {
    .top.visual-mode .weather {
      display: none;
    }
    .state:has(.chip + .chip) .mood {
      display: none;
    }
  }

  @media (max-width: 1360px) {
    .top.visual-mode .mood {
      display: none;
    }
  }

  /* Two warnings already say how you feel, and leave no room for the words as well. */
  @media (max-width: 1400px) {
    .state:has(.chip + .chip) .mood {
      display: none;
    }
  }

  /* Two warnings and a full purse need the room; Multiplayer is in the view menu from here down. */
  @media (max-width: 1120px) {
    .weather,
    .mood,
    .mp-top-btn,
    .pin {
      display: none;
    }
  }

  @media (max-width: 860px) {
    .top {
      padding: 0.3rem 0.45rem;
      padding-top: calc(0.3rem + env(safe-area-inset-top));
      gap: 0.28rem;
      min-height: var(--touch-min);
      box-shadow: 0 2px 10px rgb(0 0 0 / 0.16);
    }
    .day,
    .speed-pill,
    .weather,
    .mood,
    .pin,
    .mp-top-btn,
    .wallet {
      display: none;
    }
    .clock-trigger,
    .status-control,
    .chip,
    .pause,
    .top-pill {
      min-height: var(--touch-min);
    }
    .clock-trigger {
      padding-inline: 0.55rem;
      gap: 0.08rem;
    }
    .day-mini {
      display: block;
    }
    .clock {
      font-size: 1rem;
    }
    .clock-badge {
      font-size: 0.62rem;
      padding: 0.05rem 0.28rem;
    }
    .view-label-full {
      display: none;
    }
    .view-label-short {
      display: inline;
    }
    .view-trigger {
      padding-inline: 0.5rem;
    }
    .status-control {
      padding-inline: 0.46rem;
    }
    .chip {
      padding-inline: 0.46rem;
    }
    .end {
      gap: 0.24rem;
    }
    .pause,
    .top-pill {
      padding-inline: 0;
      min-width: var(--touch-min);
      justify-content: center;
      gap: 0;
    }
    .pause .pause-label,
    .top-pill .pause-label {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip: rect(0 0 0 0);
      white-space: nowrap;
    }
    .top-popover {
      position: fixed;
      top: calc(var(--touch-min) + 0.55rem + env(safe-area-inset-top));
      left: 0.5rem;
      right: 0.5rem;
      min-width: 0;
      max-width: calc(100vw - 1rem);
    }
    .pop-chip,
    .pop-action,
    .view-mode-item,
    .pop-select {
      min-height: var(--touch-min);
    }
  }

  @media (max-width: 480px) {
    .top.recording {
      gap: 0.16rem;
      padding-inline: 0.25rem;
    }
    .top.recording .clock-badge,
    .top.recording .caret {
      display: none;
    }
    .top.recording .clock-trigger {
      padding-inline: 0.36rem;
    }
    .top.recording .clock {
      font-size: 0.9rem;
    }
    .top.recording .status-control,
    .top.recording .view-trigger {
      padding-inline: 0.36rem;
      font-size: 0.72rem;
    }
    .top.recording .end {
      gap: 0.14rem;
    }
  }

  @media (max-height: 450px) and (orientation: landscape) {
    .top {
      min-height: 2.4rem;
      padding: 0.14rem 0.55rem;
      gap: 0.35rem;
    }
    .day-mini {
      display: none;
    }
    .wallet {
      display: inline;
      font-size: 0.82rem;
    }
    .day {
      display: inline;
      font-size: 0.72rem;
    }
    .clock-trigger,
    .status-control,
    .chip,
    .pause,
    .top-pill {
      min-height: 2.15rem;
    }
    .pause,
    .top-pill {
      min-width: 2.15rem;
    }
    .clock {
      font-size: 1rem;
    }
    .top-popover {
      top: 2.7rem;
      left: auto;
      right: 0.5rem;
      width: min(19rem, calc(100vw - 1rem));
      max-height: calc(100dvh - 3.4rem);
      overflow-y: auto;
    }
  }
  .ed-modal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 1200;
    background: rgba(8, 10, 14, 0.62);
    display: grid;
    place-items: center;
    padding: 1rem;
  }
  .ed-modal {
    width: min(44rem, 100%);
    max-height: min(85dvh, 48rem);
    display: flex;
    flex-direction: column;
    background: var(--bg, #151922);
    color: var(--ink, #f4efe8);
    border: 1px solid var(--line);
    border-radius: 12px;
    box-shadow: 0 18px 48px rgba(0, 0, 0, 0.45);
    overflow: hidden;
  }
  .ed-modal-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.75rem 1rem;
    border-bottom: 1px solid var(--line);
  }
  .ed-modal-close {
    border: 1px solid var(--line);
    border-radius: 8px;
    background: transparent;
    color: inherit;
    padding: 0.28rem 0.65rem;
    cursor: pointer;
  }
  .ed-modal-body {
    padding: 0.35rem 1rem 1rem;
    overflow-y: auto;
  }
  .topbar-vitals {
    display: inline-flex;
    align-items: center;
    gap: 0.48rem;
    min-height: 2rem;
    padding: 0.18rem 0.52rem;
    border-radius: 999px;
    border: 1px solid color-mix(in srgb, var(--line) 70%, transparent);
    background: color-mix(in srgb, var(--sunken) 82%, transparent);
    color: var(--paper);
    cursor: pointer;
    white-space: nowrap;
  }
  .topbar-vitals:hover {
    border-color: var(--sodium);
  }
  .vital-item {
    display: inline-flex;
    align-items: center;
    gap: 0.24rem;
    font-size: 0.72rem;
    font-variant-numeric: tabular-nums;
  }
  .vital-label {
    font-weight: 800;
    opacity: 0.78;
  }
  .vital-bar {
    width: 1.9rem;
    height: 0.36rem;
    border-radius: 999px;
    background: linear-gradient(90deg, #4ade80 var(--pct), color-mix(in srgb, var(--paper) 16%, transparent) var(--pct));
  }
  .vital-item.warn .vital-bar {
    background: linear-gradient(90deg, #fbbf24 var(--pct), color-mix(in srgb, var(--paper) 16%, transparent) var(--pct));
  }
  .vital-item.low .vital-bar {
    background: linear-gradient(90deg, #f87171 var(--pct), color-mix(in srgb, var(--paper) 16%, transparent) var(--pct));
  }
  .vital-item.low .vital-pct {
    color: #fca5a5;
    font-weight: 700;
  }
  .vital-pct {
    font-size: 0.68rem;
    opacity: 0.9;
  }
  @media (max-width: 1400px) {
    .vital-bar {
      display: none;
    }
    .topbar-vitals {
      gap: 0.34rem;
      padding: 0.14rem 0.42rem;
    }
  }
  @media (max-width: 1080px) {
    .topbar-vitals {
      display: none;
    }
  }
</style>
